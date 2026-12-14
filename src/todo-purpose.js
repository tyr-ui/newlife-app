// Read-only projection for the next fictional ToDo comparison.
// Caller supplies existing pending action entries and explicit purpose links.
// No inferred classification, persistence, migration, or authorization.
import {canClassifyTodo,todoClassification} from './todo-classification.js';

const dueGroups=new Set(['overdue','today','soon','later','unset']);
export function todoPurposeView(entries,purposes,assignments=new Map(),filter={}){
 if(!Array.isArray(entries)||!Array.isArray(purposes)||!(assignments instanceof Map))throw Error('ToDoの分類を確認してください。');
 const byId=new Map();
 for(const purpose of purposes){
  if(typeof purpose?.id!=='string'||!purpose.id.trim()||typeof purpose.name!=='string'||!purpose.name.trim()||byId.has(purpose.id))throw Error('目的のID・名称を確認してください。');
  byId.set(purpose.id,purpose.name);
 }
 const seen=new Set(),pending=[];
 for(const entry of entries){
  const row=entry.row;
  if(!canClassifyTodo(row)||row.deleted||entry.done)continue;
  if(typeof row.key!=='string'||!row.key||seen.has(row.key)||!dueGroups.has(entry.group))throw Error('ToDoの参照・期限区分を確認してください。');
  seen.add(row.key);
  const assigned=assignments.get(row.key),purposeId=byId.has(assigned)?assigned:null;
  pending.push({...entry,purposeId,purposeName:purposeId===null?'未分類':byId.get(purposeId),assignmentStatus:purposeId!==null?'assigned':assignments.has(row.key)?'unknown':'unset',classification:todoClassification(row)});
 }
 const inScope=pending.filter(e=>(filter.purposeId===undefined||e.purposeId===filter.purposeId)&&(!filter.classification||e.classification===filter.classification));
 const counts={total:inScope.length,dueNow:0,future:0,unset:0};
 for(const e of inScope){
  if(e.group==='overdue'||e.group==='today')counts.dueNow++;
  else if(e.group==='unset')counts.unset++;
  else counts.future++;
 }
 const visible=inScope.filter(e=>!filter.period||filter.period==='all'||filter.period===e.group||filter.period==='due-now'&&['overdue','today'].includes(e.group)||filter.period==='future'&&['soon','later'].includes(e.group));
 return {entries:visible,counts,unclassified:pending.filter(e=>e.purposeId===null).length,unknownAssignments:pending.filter(e=>e.assignmentStatus==='unknown').map(e=>e.row.key)};
}
