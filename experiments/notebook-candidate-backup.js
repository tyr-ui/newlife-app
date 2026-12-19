import {LIMITS,TRIAL_FORMAT,ORDER,CONSISTENCY,chronological,validateNotebookArchive} from '../src/notebook-archive.js';
export {LIMITS,ORDER,CONSISTENCY,chronological};
export const FORMAT=TRIAL_FORMAT;
const checked=(condition,message)=>{if(!condition)throw Error(message)};
export const validateNotebookBackup=(json,source)=>validateNotebookArchive(json,source,FORMAT);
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
