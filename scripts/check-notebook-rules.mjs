import {createHash} from 'node:crypto';
import {spawnSync} from 'node:child_process';
import {pathToFileURL} from 'node:url';
import {resolve} from 'node:path';
const project='shinseikatsu-a8922',projectNumber='648692031563';
const origin='https://firebaserules.googleapis.com/v1/';
const baseline='5add92e3094c3fd399857244ac2dc9a33a376c4c';
// After deployment the expected Rules are the current main checkout's firestore.rules.
const candidate='HEAD';
const hash=text=>createHash('sha256').update(text,'utf8').digest('hex');
const projects=[project,projectNumber];
const releaseNames=projects.flatMap(p=>['cloud.firestore','cloud.firestore/(default)'].map(n=>'projects/'+p+'/releases/'+n));
const validRuleset=name=>typeof name==='string'&&projects.some(p=>name.startsWith('projects/'+p+'/rulesets/')&&/^[a-zA-Z0-9_-]+$/.test(name.slice(('projects/'+p+'/rulesets/').length)));
const requiredRecoveryPermissions=Object.freeze(['firebaserules.releases.get','firebaserules.releases.update','firebaserules.rulesets.get','firebaserules.rulesets.create']);
export async function verifyRules({token,expected,fetcher=fetch,strict=false}){
 if(typeof token!=='string'||!token.trim()||/\s/.test(token)||typeof expected!=='string'||!expected.length)throw Error('認証または比較元が不正です');
 async function get(path,optional=false){
  let response;
  try{response=await fetcher(origin+path,{method:'GET',headers:{Authorization:'Bearer '+token,Accept:'application/json'},redirect:'error',cache:'no-store',signal:AbortSignal.timeout(15000)})}catch{throw Error('Rules APIへの接続に失敗しました')}
  if(optional&&response.status===404)return null;
  if(!response.ok)throw Error('Rules APIの読み取りに失敗しました (HTTP '+response.status+')');
  try{
   const value=await response.json();
   if(strict&&(!value||typeof value!=='object'||Array.isArray(value)))throw Error('invalid object');
   return value;
  }catch{throw Error('Rules APIの応答形式が不正です')}
 }
 async function resolveRelease(){
  const prefix='projects/'+project+'/releases/';
  const results=await Promise.all(['cloud.firestore','cloud.firestore/(default)'].map(n=>get(prefix+n,true)));
  const releases=results.filter(Boolean);
  if(!releases.length||releases.some(v=>!releaseNames.includes(v.name)||!validRuleset(v.rulesetName)))throw Error('既定Firestoreの公開Rulesを特定できません');
  if(new Set(releases.map(v=>v.rulesetName.split('/').at(-1))).size!==1)throw Error('既定Firestoreの公開Rulesが一意ではありません');
  if(strict){
   // Firebase documents the two release paths as aliases of the default database:
   // https://firebase.google.com/docs/rules/manage-deploy
   // Accept dual responses only as stable, matching evidence; never authorize a write.
   const suffixes=['cloud.firestore','cloud.firestore/(default)'];
   const observed=results.flatMap((r,i)=>r?[{r,i,suffix:r.name.split('/releases/')[1]}]:[]);
   if(observed.length===1&&observed[0].suffix!==suffixes[observed[0].i])throw Error('復旧照合停止: 問い合わせの公開名と応答名が一致しません');
   if(observed.length===2&&observed[0].suffix!==observed[1].suffix&&observed.some(({suffix,i})=>suffix!==suffixes[i]))throw Error('復旧照合停止: 問い合わせの公開名と応答名が一致しません');
   for(const {r} of observed){
    if(typeof r.updateTime!=='string')throw Error('復旧照合停止: 公開Rulesの更新時刻が未提供です');
    if(!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d{1,9})?Z$/.test(r.updateTime)||!Number.isFinite(Date.parse(r.updateTime)))throw Error('復旧照合停止: 公開Rulesの更新時刻形式が不正です');
   }
   if(observed.length===2&&observed[0].r.updateTime!==observed[1].r.updateTime)throw Error('復旧照合停止: 既定Firestoreの別名で更新時刻が一致しません');
   const {r,i}=observed[0];
   // Compare the complete minimal readback evidence across both GET rounds,
   // including alias availability, raw response names, ruleset and timestamps.
   const snapshot=JSON.stringify(results.map(v=>v?[v.name,v.rulesetName,v.updateTime]:null));
   return {name:r.rulesetName,suffix:suffixes[i],releaseName:r.name,updateTime:r.updateTime,aliasCount:observed.length,snapshot};
  }
  return {name:releases[0].rulesetName};
 }
 const first=await resolveRelease(),name=first.name;
 const ruleset=await get(name);
 if(!validRuleset(ruleset?.name)||ruleset.name.split('/').at(-1)!==name.split('/').at(-1))throw Error('Rulesetの応答が一致しません');
 const files=ruleset.source?.files;
 if(!Array.isArray(files)||files.length!==1||files[0].name!=='firestore.rules'||typeof files[0].content!=='string')throw Error('公開Rulesのファイル構成が一致しません');
 const actual=files[0].content;
 const last=await resolveRelease();
 if(last.name.split('/').at(-1)!==name.split('/').at(-1)||(strict&&(first.name!==last.name||first.releaseName!==last.releaseName||first.updateTime!==last.updateTime||first.snapshot!==last.snapshot)))throw Error('照合中に公開Rulesが変化しました');
 // No whitespace normalization: a mismatch is a blocker, not automatic approval.
 return {match:actual===expected,expectedSha256:hash(expected),deployedSha256:hash(actual),rulesetId:name.split('/').at(-1),...(strict?{releaseTarget:first.suffix,releaseUpdateTime:first.updateTime,releaseAliasCount:first.aliasCount}:{})};
}
// Resource Manager testIamPermissions is a query of the caller's current
// permissions, not setIamPolicy. No permissions are granted and no Rules
// create/update/test is performed. Even a full match cannot authorize writes.
export async function verifyRecovery({token,expected,fetcher=fetch}){
 const rules=await verifyRules({token,expected,fetcher,strict:true});
 if(!rules.match)return {...rules,permissionsChecked:false,permissionMatch:false,writeAuthorized:false};
 let response;
 try{response=await fetcher('https://cloudresourcemanager.googleapis.com/v3/projects/'+projectNumber+':testIamPermissions',{method:'POST',headers:{Authorization:'Bearer '+token,Accept:'application/json','Content-Type':'application/json'},body:JSON.stringify({permissions:requiredRecoveryPermissions}),redirect:'error',cache:'no-store',signal:AbortSignal.timeout(15000)})}catch{throw Error('権限照会への接続に失敗しました')}
 if(!response.ok)throw Error('権限照会に失敗しました (HTTP '+response.status+')');
 let result;
 try{result=await response.json()}catch{throw Error('権限照会の応答形式が不正です')}
 if(!result||typeof result!=='object'||Array.isArray(result)||Object.keys(result).some(k=>k!=='permissions'))throw Error('権限照会の応答形式が不正です');
 const returned=Object.hasOwn(result,'permissions')?result.permissions:[];
 if(!Array.isArray(returned)||new Set(returned).size!==returned.length||returned.some(p=>!requiredRecoveryPermissions.includes(p)))throw Error('権限照会の応答形式が不正です');
 const permissions=Object.fromEntries(requiredRecoveryPermissions.map(p=>[p,returned.includes(p)]));
 return {...rules,permissionsChecked:true,permissionMatch:returned.length===requiredRecoveryPermissions.length,permissions,writeAuthorized:false};
}
// gcloud may not write until several seconds after this process starts.
// Async stream iteration waits on a nonblocking pipe instead of failing with EAGAIN.
export async function readToken(stream=process.stdin){
 let token='';
 for await(const chunk of stream){
  token+=chunk.toString('utf8');
  if(token.length>16384)throw Error('認証入力が長すぎます');
 }
 return token.trim();
}
function readExpected(ref){
 const result=spawnSync('git',['show',ref+':firestore.rules'],{encoding:'utf8',stdio:['ignore','pipe','pipe'],maxBuffer:1024*1024});
 if(result.error||result.status!==0)throw Error('固定された比較元コミットを取得できません');
 return result.stdout;
}
if(process.argv[1]&&pathToFileURL(resolve(process.argv[1])).href===import.meta.url){
 try{
  const mode=process.argv[2];
  if(process.argv.length!==3||!['--before','--after','--recovery'].includes(mode)||process.stdin.isTTY)throw Error('Use an authenticated access token via stdin and --before, --after or --recovery');
  const expected=readExpected(mode==='--after'?candidate:baseline);
  const token=await readToken();
  const result=await (mode==='--recovery'?verifyRecovery:verifyRules)({token,expected});
  console.log(JSON.stringify({mode,project,...result}));
  if(!result.match||(mode==='--recovery'&&!result.permissionMatch))process.exitCode=2;
 }catch(error){console.error(error.message);process.exitCode=1}
}

