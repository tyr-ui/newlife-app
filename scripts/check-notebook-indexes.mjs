import {readFileSync} from 'node:fs';
import {pathToFileURL} from 'node:url';
import {resolve} from 'node:path';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {readToken} from './check-notebook-rules.mjs';

const project='shinseikatsu-a8922', number='648692031563';
const database='(default)';
const root=`projects/${project}/databases/${database}`;
const prefix= root+'/collectionGroups/';
const defaultField='__default__/fields/*';
const expectedFields=['deleted','json','revision','updatedAt','updatedBy'].map(f=>'records/fields/'+f);
const origin='https://firestore.googleapis.com/v1/';
const isRecord=value=>value!==null&&typeof value==='object'&&!Array.isArray(value);
const explicit=config=>isRecord(config)&&(config.usesAncestorConfig===false||config.usesAncestorConfig===undefined)&&(config.reverting===false||config.reverting===undefined);
const list=value=>value===undefined?[]:Array.isArray(value)?value:null;
// Only locally constructed diagnostic text may reach the logs.
class ReadbackError extends Error {
 constructor(message,httpStatus){super(message);this.httpStatus=httpStatus}
}
const cliCommands=Object.freeze({
 composite:Object.freeze(['firestore','indexes','composite','list']),
 overrides:Object.freeze(['firestore','indexes','fields','list']),
 ttl:Object.freeze(['firestore','fields','ttls','list'])
});
const cliLimit=10001;
const gcloudExec=promisify(execFile);
export async function gcloudList(stage,runner=gcloudExec){
 if(!Object.hasOwn(cliCommands,stage))throw new ReadbackError('許可されていない一覧操作です');
 let result;
 try{
  result=await runner('gcloud',[...cliCommands[stage],'--project='+project,'--database='+database,'--limit='+cliLimit,'--format=json','--quiet'],
   {timeout:45000,maxBuffer:4*1024*1024,encoding:'utf8',shell:false,windowsHide:true});
 }catch{throw new ReadbackError('gcloud一覧の読取に失敗しました')}
 // JSON array only; a limit hit or incomplete/unknown output is not evidence.
 let rows;
 try{rows=JSON.parse(result.stdout)}catch{throw new ReadbackError('gcloud一覧の応答形式が不正です')}
 if(!Array.isArray(rows)||rows.length>=cliLimit||rows.some(r=>!isRecord(r)))throw new ReadbackError('gcloud一覧が不完全または不正です');
 return rows;
}
const relative=name=>{
 if(typeof name!=='string')return null;
 for(const p of [project,number]){
  const start=`projects/${p}/databases/${database}/collectionGroups/`;
  if(name.startsWith(start))return name.slice(start.length);
 }
 return null;
};

function defaultModes(field){
 if(relative(field?.name)!==defaultField||!explicit(field.indexConfig)||field.ttlConfig!==undefined)return null;
 const indexes=list(field.indexConfig.indexes);
 if(!indexes)return null;
 const modes=[];
 for(const index of indexes){
  if(!isRecord(index)||index.queryScope!=='COLLECTION'||(index.state!==undefined&&index.state!=='READY')||(index.apiScope!==undefined&&index.apiScope!=='ANY_API'))return null;
  const fields=list(index.fields);
  if(!fields||fields.length<1||fields.length>2||fields[0]?.fieldPath!=='*')return null;
  if(fields.length===2&&(fields[1]?.fieldPath!=='__name__'||fields[1]?.order!==(fields[0].order==='DESCENDING'?'DESCENDING':'ASCENDING')))return null;
  const f=fields[0];
  const mode=f.order==='ASCENDING'&&f.arrayConfig===undefined&&f.vectorConfig===undefined?'ASCENDING':
   f.order==='DESCENDING'&&f.arrayConfig===undefined&&f.vectorConfig===undefined?'DESCENDING':
   f.arrayConfig==='CONTAINS'&&f.order===undefined&&f.vectorConfig===undefined?'CONTAINS':null;
  if(!mode)return null;
  modes.push(mode);
 }
 return modes.sort();
}
const standardDefault=field=>JSON.stringify(defaultModes(field))===JSON.stringify(['ASCENDING','CONTAINS','DESCENDING']);

function expectedConfig(config){
 return isRecord(config)&&Array.isArray(config.indexes)&&config.indexes.length===0&&Array.isArray(config.fieldOverrides)&&
 config.fieldOverrides.length===expectedFields.length&&
 JSON.stringify(config.fieldOverrides.map(f=>isRecord(f)&&Array.isArray(f.indexes)&&f.indexes.length===0&&Object.keys(f).sort().join(',')==='collectionGroup,fieldPath,indexes'?f.collectionGroup+'/fields/'+f.fieldPath:null).sort())===JSON.stringify([...expectedFields].sort());
}

export async function checkIndexes({token,config,fetcher=fetch,cliList}){
 if(typeof token!=='string'||!/^[^\s]+$/.test(token)||!expectedConfig(config))throw Error('認証または固定インデックス定義が不正です');
 async function get(path,params={}){
  const url=new URL(origin+path);
  for(const [key,value] of Object.entries(params))url.searchParams.set(key,value);
  let response;
  try{response=await fetcher(url.href,{method:'GET',headers:{Authorization:'Bearer '+token,Accept:'application/json'},redirect:'error',cache:'no-store',signal:AbortSignal.timeout(15000)})}catch{throw new ReadbackError('Firestore管理APIに接続できません')}
  if(!response.ok){
   const status=Number.isInteger(response.status)&&response.status>=100&&response.status<=599?response.status:'unknown';
   throw new ReadbackError('Firestore管理API読み取り失敗 (HTTP '+status+')',status);
  }
  let body;
  try{body=await response.json()}catch{throw new ReadbackError('Firestore管理APIの応答形式が不正です')}
  if(!isRecord(body))throw new ReadbackError('Firestore管理APIの応答形式が不正です');
  return body;
 }
 async function getAll(path,key,params={},pageSize){
  const result=[],seen=new Set();
  let pageToken='';
  for(let i=0;i<100;i++){
   const body=await get(path,{...params,...(pageSize?{pageSize}:{}),...(pageToken?{pageToken}:{})});
   if(Object.keys(body).some(k=>k!==key&&k!=='nextPageToken'))throw new ReadbackError('一覧応答に未知の項目があります');
   const rows=list(body[key]);
   if(!rows||rows.some(v=>!isRecord(v)))throw new ReadbackError('一覧応答の形式が不正です');
   result.push(...rows);
   if(body.nextPageToken===undefined||body.nextPageToken==='')return result;
   if(typeof body.nextPageToken!=='string'||seen.has(body.nextPageToken))throw new ReadbackError('一覧のページ継続が不正です');
   seen.add(body.nextPageToken);pageToken=body.nextPageToken;
  }
  throw new ReadbackError('一覧の確認上限に達しました');
 }
 // Identify every failed read in this run without printing response bodies or URLs.
 const names=['composite','overrides','ttl','operations'];
 const sources={composite:'rest',overrides:'rest',ttl:'rest',operations:'rest'};
 async function listAdmin(stage,path,key,params){
  try{return await getAll(path,key,params)}
  catch(error){
   // Retry only the observed bad-request failure via the official read-only
   // command, using the same pre-existing WIF identity. Never retry denied access.
   if(!(error instanceof ReadbackError)||error.httpStatus!==400||!cliList)throw error;
   let rows;
   try{rows=await cliList(stage)}catch{throw new ReadbackError('Firestore管理API読み取り失敗 (HTTP 400); gcloud一覧も失敗')}
   if(!Array.isArray(rows)||rows.length>=cliLimit||rows.some(r=>!isRecord(r)))throw new ReadbackError('gcloud一覧が不完全または不正です');
   sources[stage]='gcloud';
   return rows;
  }
 }
 const reads=await Promise.allSettled([
  listAdmin('composite',prefix+'-/indexes','indexes'),
  listAdmin('overrides',prefix+'-/fields','fields',{filter:'indexConfig.usesAncestorConfig:false'}),
  listAdmin('ttl',prefix+'-/fields','fields',{filter:'ttlConfig:*'}),
  getAll(root+'/operations','operations',{},'100')
 ]);
 // The documented database-wide override list includes the special default field.
 // When it contains that field, the same complete list is sufficient evidence;
 // otherwise require the dedicated GET, never infer defaults from absence.
 const defaultsInList=reads[1].status==='fulfilled'?
  reads[1].value.filter(f=>relative(f.name)===defaultField):[];
 names.push('defaults');
 reads.push(defaultsInList.length?
  {status:'fulfilled',value:defaultsInList[0]}:
  (await Promise.allSettled([get(prefix+defaultField)]))[0]);
 const failures=reads.map((r,i)=>r.status==='rejected'?
  names[i]+': '+(r.reason instanceof ReadbackError?r.reason.message:'予期しない読取エラー'):
  names[i]+': read-ok');
 if(reads.some(r=>r.status==='rejected'))throw Error(failures.join('; '));
 const [indexes,fields,ttls,operations,defaults]=reads.map(r=>r.value);
 const known=fields.filter(f=>expectedFields.includes(relative(f.name)));
 const empty=known.filter(f=>explicit(f.indexConfig)&&list(f.indexConfig.indexes)?.length===0&&f.ttlConfig===undefined);
 const fieldNames=known.map(f=>relative(f.name));
 const defaultRows=fields.filter(f=>relative(f.name)===defaultField);
 const unexpected=fields.length-known.length-defaultRows.length;
 const defaultMatch=standardDefault(defaults)&&defaultRows.length<=1&&defaultRows.every(standardDefault);
 const pending=operations.filter(o=>o.done!==true).length;
 const operationNamesValid=operations.every(o=>typeof o.name==='string'&&[project,number].some(p=>o.name.startsWith(`projects/${p}/databases/${database}/operations/`)));
 const match=indexes.length===0&&ttls.length===0&&pending===0&&operationNamesValid&&unexpected===0&&known.length===expectedFields.length&&new Set(fieldNames).size===expectedFields.length&&empty.length===expectedFields.length&&defaultMatch;
 // Never print resource bodies, page tokens, unknown field names, credentials, or document data.
 return {match,compositeCount:indexes.length,expectedOverrideCount:known.length,emptyExplicitCount:empty.length,unexpectedOverrides:unexpected,ttlCount:ttls.length,defaultMatch,pendingOperationCount:pending,operationNamesValid,collectionListSources:sources};
}

if(process.argv[1]&&pathToFileURL(resolve(process.argv[1])).href===import.meta.url){
 try{
  if(process.argv.length!==2||process.stdin.isTTY)throw Error('Use a short-lived authenticated access token via stdin only');
  const config=JSON.parse(readFileSync(new URL('../firestore.indexes.json',import.meta.url),'utf8'));
  const result=await checkIndexes({token:await readToken(),config,cliList:gcloudList});
  console.log(JSON.stringify({project,database,...result}));
  if(!result.match)process.exitCode=2;
 }catch(error){console.error(error.message);process.exitCode=1}
}
