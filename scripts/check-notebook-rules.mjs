import {createHash} from 'node:crypto';
import {spawnSync} from 'node:child_process';
import {pathToFileURL} from 'node:url';
import {resolve} from 'node:path';
const project='shinseikatsu-a8922',projectNumber='648692031563';
const origin='https://firebaserules.googleapis.com/v1/';
const baseline='5add92e3094c3fd399857244ac2dc9a33a376c4c';
const candidate='6b11632f05fda1a4cde674c8999bb603e8da68b6';
const hash=text=>createHash('sha256').update(text,'utf8').digest('hex');
const projects=[project,projectNumber];
const releaseNames=projects.flatMap(p=>['cloud.firestore','cloud.firestore/(default)'].map(n=>'projects/'+p+'/releases/'+n));
const validRuleset=name=>typeof name==='string'&&projects.some(p=>name.startsWith('projects/'+p+'/rulesets/')&&/^[a-zA-Z0-9_-]+$/.test(name.slice(('projects/'+p+'/rulesets/').length)));
export async function verifyRules({token,expected,fetcher=fetch}){
 if(typeof token!=='string'||!token.trim()||/\s/.test(token)||typeof expected!=='string'||!expected.length)throw Error('認証または比較元が不正です');
 async function get(path,optional=false){
  let response;
  try{response=await fetcher(origin+path,{method:'GET',headers:{Authorization:'Bearer '+token,Accept:'application/json'},redirect:'error',cache:'no-store',signal:AbortSignal.timeout(15000)})}catch{throw Error('Rules APIへの接続に失敗しました')}
  if(optional&&response.status===404)return null;
  if(!response.ok)throw Error('Rules APIの読み取りに失敗しました (HTTP '+response.status+')');
  try{return await response.json()}catch{throw Error('Rules APIの応答形式が不正です')}
 }
 async function resolveRelease(){
  const prefix='projects/'+project+'/releases/';
  const results=await Promise.all(['cloud.firestore','cloud.firestore/(default)'].map(n=>get(prefix+n,true)));
  const releases=results.filter(Boolean);
  if(!releases.length||releases.some(v=>!releaseNames.includes(v.name)||!validRuleset(v.rulesetName)))throw Error('既定Firestoreの公開Rulesを特定できません');
  if(new Set(releases.map(v=>v.rulesetName.split('/').at(-1))).size!==1)throw Error('既定Firestoreの公開Rulesが一意ではありません');
  return releases[0].rulesetName;
 }
 const name=await resolveRelease();
 const ruleset=await get(name);
 if(!validRuleset(ruleset?.name)||ruleset.name.split('/').at(-1)!==name.split('/').at(-1))throw Error('Rulesetの応答が一致しません');
 const files=ruleset.source?.files;
 if(!Array.isArray(files)||files.length!==1||files[0].name!=='firestore.rules'||typeof files[0].content!=='string')throw Error('公開Rulesのファイル構成が一致しません');
 const actual=files[0].content;
 if((await resolveRelease()).split('/').at(-1)!==name.split('/').at(-1))throw Error('照合中に公開Rulesが変化しました');
 // No whitespace normalization: a mismatch is a blocker, not automatic approval.
 return {match:actual===expected,expectedSha256:hash(expected),deployedSha256:hash(actual),rulesetId:name.split('/').at(-1)};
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
  if(process.argv.length!==3||!['--before','--after'].includes(mode)||process.stdin.isTTY)throw Error('Use an authenticated access token via stdin and --before or --after');
  const expected=readExpected(mode==='--before'?baseline:candidate);
  const token=await readToken();
  const result=await verifyRules({token,expected});
  console.log(JSON.stringify({mode,project,...result}));
  if(!result.match)process.exitCode=2;
 }catch(error){console.error(error.message);process.exitCode=1}
}

