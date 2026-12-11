// Shared event projection contract. No writes, inference or authorization.
import {recordKey,effectiveDay,hasActual,includesPurchase,hasEstimate} from './model.js';
const allowed=new Set(['tasks','items']);
const id=v=>typeof v==='string'&&v.trim()===v&&v.length>0;
function fail(){throw Error('イベントの参照先・重複を確認してください。')}
export function projectEventLinks(eventId,links,records,meta={}){
 if(!id(eventId)||!Array.isArray(links)||!Array.isArray(records)||links.length>450)fail();
 const byKey=new Map();
 for(const record of records){
  if(!allowed.has(record?.kind))continue;
  const key=recordKey(record.kind,record.data?.id);
  if(record.key!==key||byKey.has(key))fail();
  byKey.set(key,record);
 }
 const own=[],seen=new Set();
 // Single ownership: one task/item cannot contribute to two event totals.
 for(const link of links){
  if(!link||!id(link.eventId)||!allowed.has(link.kind)||!id(link.recordId))fail();
  const key=recordKey(link.kind,link.recordId);
  if(seen.has(key))fail();
  seen.add(key);
  if(link.eventId===eventId)own.push({key,kind:link.kind});
 }
 const tasks=[],costs=[],unavailable=[];
 for(const link of own){
  const row=byKey.get(link.key);
  if(!row||row.deleted===true){unavailable.push({...link,reason:row?'deleted':'missing'});continue;}
  const d=row.data;
  if(link.kind==='tasks'){
   tasks.push({key:link.key,title:d.title,completed:d.completed===true||d.status==='完了',due:effectiveDay('tasks',d,meta)||''});
  }else{
   const included=includesPurchase(d);
   // Existing purchase actual is not proof of payment from a bank account.
   const actual=included&&hasActual(d)?d.actualPrice:null;
   const estimate=included&&hasEstimate(d)&&Number.isSafeInteger(Number(d.estimatedPrice))&&Number(d.estimatedPrice)>=0?Number(d.estimatedPrice):null;
   if(actual!==null&&actual<0)fail();
   costs.push({key:link.key,name:d.name,included,recordedActual:actual,estimate,forecast:actual??estimate});
  }
 }
 const totals=costs.filter(c=>c.included);
 let forecast=0;
 for(const cost of totals){if(cost.forecast!==null)forecast+=cost.forecast;if(!Number.isSafeInteger(forecast))fail()}
 return {tasks,costs,unavailable,forecast,missingForecast:totals.filter(c=>c.forecast===null).length,complete:unavailable.length===0&&totals.every(c=>c.forecast!==null),paid:null};
}
