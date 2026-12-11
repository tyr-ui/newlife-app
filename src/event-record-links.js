// Fictional prototype projection. Only authorized records, links and events
// may be passed in by a future storage boundary; this is not authorization.
import {recordKey,effectiveDay,hasActual,includesPurchase,hasEstimate} from './model.js';
const allowed=new Set(['tasks','items']);
const id=v=>typeof v==='string'&&v.trim()===v&&v.length>0;
function fail(){throw Error('イベントの参照先・重複を確認してください。')}
export function projectEventLinks(eventId,links,records,meta={},primary=new Map(),visibleEvents=[]){
 if(!id(eventId)||!Array.isArray(links)||!Array.isArray(records)||links.length>450||!(primary instanceof Map)||!Array.isArray(visibleEvents))fail();
 const byKey=new Map();
 for(const record of records){
  if(!allowed.has(record?.kind))continue;
  const key=recordKey(record.kind,record.data?.id);
  if(record.key!==key||byKey.has(key))fail();
  byKey.set(key,record);
 }
 const eventIds=new Set(visibleEvents.map(e=>e.id)),own=[],seen=new Set(),related=new Map();
 for(const link of links){
  if(!link||!id(link.eventId)||!allowed.has(link.kind)||!id(link.recordId))fail();
  const key=recordKey(link.kind,link.recordId),pair=JSON.stringify([link.eventId,key]);
  if(seen.has(pair))fail();
  seen.add(pair);
  if(!eventIds.has(link.eventId))continue;
  if(!related.has(key))related.set(key,new Set());
  related.get(key).add(link.eventId);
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
   const actual=included&&hasActual(d)?d.actualPrice:null;
   const estimate=included&&hasEstimate(d)&&Number.isSafeInteger(Number(d.estimatedPrice))&&Number(d.estimatedPrice)>=0?Number(d.estimatedPrice):null;
   if(actual!==null&&actual<0)fail();
   const selected=primary.get(link.key);
   const owner=included&&related.get(link.key)?.has(selected)?selected:null;
   costs.push({key:link.key,name:d.name,included,recordedActual:actual,estimate,forecast:actual??estimate,primaryEventId:owner,allocation:!included?'excluded':owner===eventId?'here':owner?'elsewhere':'review'});
  }
 }
 const totals=costs.filter(c=>c.allocation==='here');
 let forecast=0;
 for(const cost of totals){if(cost.forecast!==null)forecast+=cost.forecast;if(!Number.isSafeInteger(forecast))fail()}
 const missingForecast=totals.filter(c=>c.forecast===null).length,unassigned=costs.filter(c=>c.allocation==='review').length;
 const uniquePending=[...related.keys()].filter(key=>{const row=byKey.get(key);return row?.kind==='tasks'&&!row.deleted&&row.data.completed!==true&&row.data.status!=='完了'}).length;
 return {tasks,costs,unavailable,forecast,missingForecast,unassigned,uniquePending,complete:unavailable.length===0&&missingForecast===0&&unassigned===0,paid:null};
}
