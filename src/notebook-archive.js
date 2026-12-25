// Shared portable archive validation. Environment and format are explicit; no writes.
export const LIMITS=Object.freeze({topics:200,messages:5000,bytes:5*1024*1024});
export const TRIAL_FORMAT='newlife-notebook-trial',LIVE_FORMAT='newlife-notebook',ORDER='createdAt-asc-id-asc',CONSISTENCY='paged-non-atomic';
const encoder=new TextEncoder();
const validId=v=>typeof v==='string'&&/^[a-zA-Z0-9_-]{1,100}$/.test(v);
const uid=v=>typeof v==='string'&&v.length>0&&v.length<=128;
const str=(v,n)=>typeof v==='string'&&v.trim().length>0&&v.length<=n;
const keys=(o,names)=>o!==null&&typeof o==='object'&&!Array.isArray(o)&&Object.keys(o).length===names.length&&names.every(k=>Object.hasOwn(o,k));
const stamp=v=>keys(v,['seconds','nanoseconds'])&&Number.isSafeInteger(v.seconds)&&v.seconds>=-62135596800&&v.seconds<=253402300799&&Number.isInteger(v.nanoseconds)&&v.nanoseconds>=0&&v.nanoseconds<1e9;
const cmpId=(a,b)=>a<b?-1:a>b?1:0;
export const chronological=(a,b)=>a.createdAt.seconds-b.createdAt.seconds||a.createdAt.nanoseconds-b.createdAt.nanoseconds||cmpId(a.id,b.id);
const scopeValid=(s,format)=>keys(s,['projectId','groupPath','namespace'])&&typeof s.projectId==='string'&&(format===TRIAL_FORMAT?/^demo-newlife-notebook-candidate-[a-z0-9-]+$/.test(s.projectId):format===LIVE_FORMAT&&['shinseikatsu-a8922','demo-newlife'].includes(s.projectId))&&s.groupPath==='newlifeGroups/shared'&&s.namespace==='notebook';
const scopeEqual=(a,b,format)=>scopeValid(a,format)&&scopeValid(b,format)&&a.projectId===b.projectId&&a.groupPath===b.groupPath&&a.namespace===b.namespace;
const iso=v=>typeof v==='string'&&/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$/.test(v)&&Number.isFinite(Date.parse(v))&&new Date(v).toISOString()===v;
function checked(condition,message){if(!condition)throw Error(message)}
function sequence(entries,validate){const seen=new Set();let previous=null;for(const entry of entries){validate(entry);checked(!seen.has(entry.id),'重複したID');checked(!previous||chronological(previous,entry)<0,'履歴の並び順が不正です');seen.add(entry.id);previous=entry}}
export function validateNotebookArchive(json,expectedSource,format){
 checked(typeof json==='string'&&encoder.encode(json).length<=LIMITS.bytes,'バックアップ容量または形式が不正です');
 let value;try{value=JSON.parse(json)}catch{throw Error('JSON形式が不正です')}
 checked(keys(value,['format','version','consistency','order','exportedAt','exportedBy','source','topics'])&&value.format===format&&[1,2].includes(value.version)&&value.consistency===CONSISTENCY&&value.order===ORDER,'未対応のバックアップ形式です');
 checked(scopeEqual(value.source,expectedSource,format),'別のグループまたは試験環境のバックアップです');
 checked(iso(value.exportedAt)&&uid(value.exportedBy),'バックアップ来歴が不正です');
 checked(Array.isArray(value.topics)&&value.topics.length<=LIMITS.topics,'テーマ数の上限または形式が不正です');
 const v2=value.version===2,revision=v=>Number.isSafeInteger(v)&&v>=0;
 let count=0;
 sequence(value.topics,t=>{
  checked(keys(t,['id','name','createdBy','createdAt','messages',...(v2?['nameRevision','nameUpdatedBy','nameUpdatedAt']:[])])&&validId(t.id)&&str(t.name,80)&&uid(t.createdBy)&&stamp(t.createdAt)&&Array.isArray(t.messages),'テーマの形式が不正です');
  if(v2)checked(revision(t.nameRevision)&&(t.nameRevision===0?t.nameUpdatedBy===null&&t.nameUpdatedAt===null:uid(t.nameUpdatedBy)&&stamp(t.nameUpdatedAt)),'テーマ変更情報が不正です');
  count+=t.messages.length;checked(count<=LIMITS.messages,'投稿数の上限を超えています');
  sequence(t.messages,m=>{checked(keys(m,['id','body','author','createdAt',...(v2?['revision','deleted','updatedAt','recipient','readAt','handledAt']:[])])&&validId(m.id)&&str(m.body,4000)&&uid(m.author)&&stamp(m.createdAt),'投稿の形式が不正です');if(v2)checked(revision(m.revision)&&typeof m.deleted==='boolean'&&(m.revision===0?m.updatedAt===null&&!m.deleted:stamp(m.updatedAt))&&(m.recipient===null||uid(m.recipient))&&(m.readAt===null||stamp(m.readAt))&&(m.handledAt===null||stamp(m.handledAt)),'投稿変更情報が不正です')});
 });
 return value;
}
