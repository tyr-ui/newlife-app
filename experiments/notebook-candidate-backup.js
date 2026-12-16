// Trial-only portable format. Validation and comparison never write to Firestore.
export const LIMITS=Object.freeze({topics:200,messages:5000,bytes:5*1024*1024});
export const FORMAT='newlife-notebook-trial',ORDER='createdAt-asc-id-asc',CONSISTENCY='paged-non-atomic';
const encoder=new TextEncoder();
const validId=v=>typeof v==='string'&&/^[a-zA-Z0-9_-]{1,100}$/.test(v);
const uid=v=>typeof v==='string'&&v.length>0&&v.length<=128;
const str=(v,n)=>typeof v==='string'&&v.trim().length>0&&v.length<=n;
const keys=(o,names)=>o!==null&&typeof o==='object'&&!Array.isArray(o)&&Object.keys(o).length===names.length&&names.every(k=>Object.hasOwn(o,k));
const stamp=v=>keys(v,['seconds','nanoseconds'])&&Number.isSafeInteger(v.seconds)&&v.seconds>=-62135596800&&v.seconds<=253402300799&&Number.isInteger(v.nanoseconds)&&v.nanoseconds>=0&&v.nanoseconds<1e9;
const cmpId=(a,b)=>a<b?-1:a>b?1:0;
export const chronological=(a,b)=>a.createdAt.seconds-b.createdAt.seconds||a.createdAt.nanoseconds-b.createdAt.nanoseconds||cmpId(a.id,b.id);
const scopeValid=s=>keys(s,['projectId','groupPath','namespace'])&&typeof s.projectId==='string'&&/^demo-newlife-notebook-candidate-[a-z0-9-]+$/.test(s.projectId)&&s.groupPath==='newlifeGroups/shared'&&s.namespace==='notebook';
const scopeEqual=(a,b)=>scopeValid(a)&&scopeValid(b)&&a.projectId===b.projectId&&a.groupPath===b.groupPath&&a.namespace===b.namespace;
const iso=v=>typeof v==='string'&&/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$/.test(v)&&Number.isFinite(Date.parse(v))&&new Date(v).toISOString()===v;
function checked(condition,message){if(!condition)throw Error(message)}
function sequence(entries,validate){const seen=new Set();let previous=null;for(const entry of entries){validate(entry);checked(!seen.has(entry.id),'重複したID');checked(!previous||chronological(previous,entry)<0,'履歴の並び順が不正です');seen.add(entry.id);previous=entry}}
export function validateNotebookBackup(json,expectedSource){
 checked(typeof json==='string'&&encoder.encode(json).length<=LIMITS.bytes,'バックアップ容量または形式が不正です');
 let value;try{value=JSON.parse(json)}catch{throw Error('JSON形式が不正です')}
 checked(keys(value,['format','version','consistency','order','exportedAt','exportedBy','source','topics'])&&value.format===FORMAT&&[1,2].includes(value.version)&&value.consistency===CONSISTENCY&&value.order===ORDER,'未対応のバックアップ形式です');
 checked(scopeEqual(value.source,expectedSource),'別のグループまたは試験環境のバックアップです');
 checked(iso(value.exportedAt)&&uid(value.exportedBy),'バックアップ来歴が不正です');
 checked(Array.isArray(value.topics)&&value.topics.length<=LIMITS.topics,'テーマ数の上限または形式が不正です');
 const v2=value.version===2,revision=v=>Number.isSafeInteger(v)&&v>=0;
 let count=0;
 sequence(value.topics,t=>{
  checked(keys(t,['id','name','createdBy','createdAt','messages',...(v2?['nameRevision','nameUpdatedBy','nameUpdatedAt']:[])])&&validId(t.id)&&str(t.name,80)&&uid(t.createdBy)&&stamp(t.createdAt)&&Array.isArray(t.messages),'テーマの形式が不正です');
  if(v2)checked(revision(t.nameRevision)&&(t.nameRevision===0?t.nameUpdatedBy===null&&t.nameUpdatedAt===null:uid(t.nameUpdatedBy)&&stamp(t.nameUpdatedAt)),'テーマ変更情報が不正です');
  count+=t.messages.length;checked(count<=LIMITS.messages,'投稿数の上限を超えています');
  sequence(t.messages,m=>{checked(keys(m,['id','body','author','createdAt',...(v2?['revision','deleted','updatedAt']:[])])&&validId(m.id)&&str(m.body,4000)&&uid(m.author)&&stamp(m.createdAt),'投稿の形式が不正です');if(v2)checked(revision(m.revision)&&typeof m.deleted==='boolean'&&(m.revision===0?m.updatedAt===null&&!m.deleted:stamp(m.updatedAt)),'投稿変更情報が不正です')});
 });
 return value;
}
const timeEqual=(a,b)=>a.seconds===b.seconds&&a.nanoseconds===b.nanoseconds;
const optionalTimeEqual=(a,b)=>a==null||b==null?a===b:timeEqual(a,b);
const sameTopic=(a,b)=>a.name===b.name&&a.createdBy===b.createdBy&&timeEqual(a.createdAt,b.createdAt)&&a.nameRevision===b.nameRevision&&a.nameUpdatedBy===b.nameUpdatedBy&&optionalTimeEqual(a.nameUpdatedAt,b.nameUpdatedAt);
const sameMessage=(a,b)=>a.body===b.body&&a.author===b.author&&timeEqual(a.createdAt,b.createdAt)&&a.revision===b.revision&&a.deleted===b.deleted&&optionalTimeEqual(a.updatedAt,b.updatedAt);
// Missing records can only be candidates for an eventual explicit restore; conflicts are never overwritten.
export function planNotebookRestore(backupJson,currentJson,expectedSource){
 const source=validateNotebookBackup(backupJson,expectedSource),current=validateNotebookBackup(currentJson,expectedSource);
 checked(source.version===current.version,'異なるバックアップ形式は比較できません');
 const existing=new Map(current.topics.map(t=>[t.id,t]));
 const result={topics:{missing:0,identical:0,conflict:0},messages:{missing:0,identical:0,conflict:0},blocked:false,writeCount:0};
 for(const t of source.topics){
  const prior=existing.get(t.id);
  const topicStatus=!prior?'missing':sameTopic(t,prior)?'identical':'conflict';result.topics[topicStatus]++;
  const messages=new Map((prior?.messages??[]).map(m=>[m.id,m]));
  for(const m of t.messages){const p=messages.get(m.id);const status=!p?'missing':sameMessage(m,p)?'identical':'conflict';result.messages[status]++}
 }
 result.blocked=Boolean(result.topics.conflict||result.messages.conflict);
 // No write authorization: this comparison is a preview, even for a conflict-free plan.
 return result;
}

// Compare data only: independent exports have different exportedAt/exportedBy values.
// Both inputs have passed strict shape, ordering and duplicate validation.
function equalArchiveData(a,b){
 if(a.version!==b.version||a.topics.length!==b.topics.length)return false;
 return a.topics.every((t,i)=>{
  const p=b.topics[i];return t.id===p.id&&sameTopic(t,p)&&t.messages.length===p.messages.length&&t.messages.every((m,j)=>m.id===p.messages[j].id&&sameMessage(m,p.messages[j]));
 });
}
// Pure staging only. No Firestore client or write capability is accepted.
// Reject stale comparisons, preserve all current records, add missing IDs only.
export function stageNotebookRestore(backupJson,reviewedCurrentJson,freshCurrentJson,expectedSource){
 const backup=validateNotebookBackup(backupJson,expectedSource),reviewed=validateNotebookBackup(reviewedCurrentJson,expectedSource),fresh=validateNotebookBackup(freshCurrentJson,expectedSource);
 checked(equalArchiveData(reviewed,fresh),'比較後に連絡帳が変化しました。再比較してください');
 const comparison=planNotebookRestore(backupJson,freshCurrentJson,expectedSource);
 checked(!comparison.blocked,'競合があるため復元候補を作成できません');
 const topics=new Map(fresh.topics.map(t=>[t.id,t]));
 for(const topic of backup.topics){
  const target=topics.get(topic.id);
  if(!target){topics.set(topic.id,topic);continue}
  const messages=new Map(target.messages.map(m=>[m.id,m]));
  for(const m of topic.messages)if(!messages.has(m.id))messages.set(m.id,m);
  target.messages=[...messages.values()].sort(chronological);
 }
 const staged=[...topics.values()].sort(chronological);
 // Validate the combined size and shape before returning anything, including
 // retained current-only rows. A failure leaves both JSON inputs untouched.
 validateNotebookBackup(JSON.stringify({...fresh,topics:staged}),expectedSource);
 return {topics:staged,addedTopics:comparison.topics.missing,addedMessages:comparison.messages.missing,writeCount:0};
}
