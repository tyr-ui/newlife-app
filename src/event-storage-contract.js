// Strict client-side event envelope. No actual storage or authorization.
import {validDay,sizeOf} from './model.js';
import {summarizeEventBudget} from './event-budget.js';
const fail=()=>{throw Error('イベントの保存形式を確認してください。')};
const id=v=>typeof v==='string'&&/^[a-zA-Z0-9_-]{1,128}$/.test(v);
const name=v=>typeof v==='string'&&v===v.trim()&&v.length>0&&v.length<=80;
const keys=(v,fields)=>v&&typeof v==='object'&&!Array.isArray(v)&&Object.keys(v).every(k=>fields.includes(k));
const money=v=>v===null||v===undefined||Number.isSafeInteger(v)&&v>=0&&v<=100000000;
const date=v=>v===''||validDay(v);
const bool=v=>typeof v==='boolean';
function rows(values,check){
 if(!Array.isArray(values)||values.length>100)fail();
 const ids=new Set();
 for(const row of values){
  if(!row||!id(row.id)||ids.has(row.id)||!name(row.name)||!check(row))fail();
  ids.add(row.id);
 }
 return ids;
}
export function encodeEvent(event){
 if(!keys(event,['id','name','budgetGoal','anchors','tasks','costs'])||!id(event.id)||!name(event.name)||!money(event.budgetGoal))fail();
 const anchors=rows(event.anchors,a=>keys(a,['id','name','day','confirmed'])&&date(a.day)&&bool(a.confirmed)&&(!a.confirmed||validDay(a.day)));
 rows(event.tasks,t=>keys(t,['id','name','anchorId','offsetDays','completed','excluded','manualDue','completedDue'])&&
  (t.anchorId===''||anchors.has(t.anchorId))&&(t.offsetDays===null||Number.isSafeInteger(t.offsetDays)&&Math.abs(t.offsetDays)<=3650)&&
  bool(t.completed)&&(t.excluded===undefined||bool(t.excluded))&&!(t.completed&&t.excluded)&&
  (t.manualDue===undefined||date(t.manualDue))&&(t.completedDue===undefined||date(t.completedDue))&&
  (t.completed||!t.completedDue));
 rows(event.costs,c=>keys(c,['id','eventId','name','included','budget','quote','contract','referenceLow','referenceHigh','undecided'])&&c.eventId===event.id&&bool(c.included)&&
  (c.undecided===undefined||bool(c.undecided))&&(c.undecided!==true||['budget','quote','contract'].every(k=>c[k]==null))&&
  ['budget','quote','contract','referenceLow','referenceHigh'].every(k=>money(c[k]))&&(c.referenceLow==null||c.referenceHigh==null||c.referenceLow<=c.referenceHigh));
 summarizeEventBudget(event,event.costs);
 const json=JSON.stringify(event);
 if(sizeOf(json)>64000)fail();
 return json;
}
export function decodeEvent(eventId,json){
 if(typeof json!=='string'||sizeOf(json)>64000)fail();
 const event=JSON.parse(json);
 if(event?.id!==eventId)fail();
 encodeEvent(event);
 return event;
}
