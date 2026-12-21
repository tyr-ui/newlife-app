import {purchasePurposeTotals} from './purchase-purpose-totals.js';
import {recordKey} from './model.js';
import {canClassifyTodo,todoClassification} from './todo-classification.js';
import {actionPeriodMatches,actionEntries,dailyActionCounts} from './todo-period.js';

// Shared purpose catalog and explicit assignment plans. Use the existing record
// revision on save; neither reading nor projecting writes or infers anything.
// All records passed here belong to the existing authorized shared notebook.
const validId=id=>typeof id==='string'&&/^[A-Za-z0-9_-]{1,64}$/.test(id)&&id!=='unclassified';
const validName=name=>typeof name==='string'&&name===name.trim()&&name.length>0&&name.length<=40&&name!=='未分類';
const invalid=()=>Error('目的の分類・参照先を確認してください。');
export function validatePurposeCatalog(catalog){
 if(!Array.isArray(catalog)||catalog.length>30)throw invalid();
 const ids=new Set(),names=new Set();
 return catalog.map(p=>{
  if(!p||Object.keys(p).length!==2||!validId(p.id)||!validName(p.name)||ids.has(p.id)||names.has(p.name))throw invalid();
  ids.add(p.id);names.add(p.name);return {id:p.id,name:p.name};
 });
}
export function readPurposeCatalog(meta){
 const stored=meta?.data?.settings?.purposeCatalog;
 return stored===undefined?[]:validatePurposeCatalog(stored);
}
export function planPurposeCatalog(meta,catalog){
 if(!meta||meta.kind!=='meta'||meta.key!=='meta'||meta.deleted||!Number.isSafeInteger(meta.revision)||meta.revision<0||!meta.data?.settings)throw invalid();
 const next=validatePurposeCatalog(catalog),ids=new Set(next.map(p=>p.id));
 // Renaming is safe; deleting an existing ID is deliberately not supported
 // until a separate reference-aware removal/restore policy is ready.
 if(readPurposeCatalog(meta).some(p=>!ids.has(p.id)))throw invalid();
 return {record:{kind:'meta',data:{...meta.data,settings:{...meta.data.settings,purposeCatalog:next}}},revision:meta.revision};
}
export const supportsPurpose=row=>Boolean(row&&(row.kind==='items'||canClassifyTodo(row)));
export function planPurposeAssignment(row,purposeId,catalog){
 const ids=new Set(validatePurposeCatalog(catalog).map(p=>p.id));
 if(!supportsPurpose(row)||row.deleted||typeof row.key!=='string'||!row.key||!Number.isSafeInteger(row.revision)||row.revision<0||typeof row.data?.id!=='string'||!row.data.id||row.key!==recordKey(row.kind,row.data.id)||(purposeId!==null&&!ids.has(purposeId)))throw invalid();
 const data={...row.data};if(purposeId===null)delete data.purposeId;else data.purposeId=purposeId;
 return {record:{kind:row.kind,data},revision:row.revision};
}
export function explicitPurposeAssignments(rows){
 const assignments=new Map();
 for(const row of rows){
  if(!supportsPurpose(row)||row.deleted||!Object.hasOwn(row.data??{},'purposeId'))continue;
  if(typeof row.key!=='string'||!row.key||assignments.has(row.key))throw invalid();
  assignments.set(row.key,row.data.purposeId);
 }
 return assignments;
}
// Normal ToDo must not use the narrower demo projection. Retain legacy action
// rows and show them unclassified even when they cannot be reassigned yet.
export function sharedPurposeActions(entries,catalog,{separateChores=true,purposeId,period='all'}={}){
 const byId=new Map(validatePurposeCatalog(catalog).map(p=>[p.id,p.name]));
 const seen=new Set();
 const pending=actionEntries(entries,separateChores).filter(e=>!e.done&&!e.row.deleted).map(e=>{
  if(typeof e.row.key!=='string'||!e.row.key||seen.has(e.row.key)||!['overdue','today','soon','later','unset'].includes(e.group))throw invalid();
  seen.add(e.row.key);
  const raw=canClassifyTodo(e.row)?e.row.data.purposeId:undefined,id=byId.has(raw)?raw:null;
  return {...e,purposeId:id,purposeName:id===null?'未分類':byId.get(id),classification:todoClassification(e.row),canAssign:canClassifyTodo(e.row)};
 });
 const selected=pending.filter(e=>purposeId===undefined||e.purposeId===purposeId);
 return {entries:selected.filter(e=>actionPeriodMatches(e,period)),counts:dailyActionCounts(selected),unclassified:pending.filter(e=>e.purposeId===null).length};
}

// Optional read-only projections must fail closed without breaking the original
// list or showing an ambiguous subtotal. The underlying strict validators stay
// in place for save/assignment and tests.
export function readSharedPurposeActions(entries,catalog,options={}){
 const original=actionEntries(entries,options.separateChores??true);
 if(!Array.isArray(catalog)||!catalog.length)return {entries:original,available:false,invalid:catalog===null};
 try{return {entries:sharedPurposeActions(entries,catalog,options).entries,available:true,invalid:false}}
 catch{return {entries:original,available:false,invalid:true}}
}
export function readSharedPurchaseTotals(rows,catalog){
 try{return {totals:purchasePurposeTotals(rows,catalog,explicitPurposeAssignments(rows)),invalid:false}}
 catch{return {totals:null,invalid:true}}
}

// All selected purchases are revision guards, including those already in
// the target purpose. Save the returned batch once using the existing
// transaction; no category, price, purchase state or other field is edited.
export function planPurchasePurposeBatch(rows,selected,purposeId,catalog){
 const ids=new Set(validatePurposeCatalog(catalog).map(p=>p.id));
 if(!Array.isArray(rows)||!Array.isArray(selected)||!selected.length||(purposeId!==null&&!ids.has(purposeId)))throw invalid();
 const byKey=new Map(),seen=new Set();
 for(const row of rows){
  if(!row||typeof row.key!=='string'||byKey.has(row.key))throw invalid();
  byKey.set(row.key,row);
 }
 let changedCount=0;
 const changes=selected.map(s=>{
  const row=byKey.get(s?.key);
  if(!row||row.kind!=='items'||row.revision!==s.revision||seen.has(s.key))throw Error('選択後に項目が更新されました。選択し直してください。');
  seen.add(s.key);
  const planned=planPurposeAssignment(row,purposeId,catalog);
  if(purposeId===null?Object.hasOwn(row.data,'purposeId'):row.data.purposeId!==purposeId)changedCount++;
  return planned;
 });
 return {changes,changedCount};
}
