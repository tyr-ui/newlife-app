import {effectiveDay,listComplete,validDay} from './model.js';
import {tables} from './schema.js';
import {feedbackMarker} from './offers.js';
import {normalizeSearch,searchTerms} from './list-search.js';

export const preparationKinds=['tasks','measurements','delivery','questions','network'];
export const preparationStages=[['purchase','購入・手配前'],['before','入居前'],['day','入居当日'],['after','入居後'],['unknown','時期未整理']];
export function preparationStage(row,meta={},day=''){
  const {kind,data}=row;
  const raw=String(kind==='tasks'?data.phase??'':['measurements','questions'].includes(kind)?data.when??'':'').normalize('NFKC').trim();
  const stated=preparationStages.find(([key,label])=>key!=='unknown'&&raw===label)?.[0]??({
    '購入前':'purchase','注文前':'purchase','手配前':'purchase','引越し前':'before','引っ越し前':'before','入居日':'day','引越し当日':'day','引っ越し当日':'day','引越し後':'after','引っ越し後':'after'
  })[raw];
  if(stated)return stated;
  if(raw)return 'unknown'; // Do not guess from ambiguous free-text timing.
  if(day&&meta.moveInConfirmed&&validDay(meta.moveInDate))return day<meta.moveInDate?'before':day===meta.moveInDate?'day':'after';
  return 'unknown';
}
// Use only the existing explicit location field; never infer a room from a title or contact.
export function preparationArea(row){
  const {kind,data}=row;
  const raw=kind==='delivery'?data.location:['measurements','network'].includes(kind)?data.area:'';
  return typeof raw==='string'?raw.normalize('NFKC').trim().replace(/\s+/g,' '):'';
}
export function preparationAreas(entries){
  const names=new Set(entries.map(entry=>entry.area).filter(Boolean));
  return [...names].sort((a,b)=>a.localeCompare(b,'ja'));
}
export function preparationRows(rows,meta={}){
  return rows.filter(row=>!row.deleted&&preparationKinds.includes(row.kind)&&!(row.kind==='questions'&&row.data.to===feedbackMarker))
    .map(row=>({row,done:listComplete(row.kind,row.data),day:['tasks','delivery'].includes(row.kind)?effectiveDay(row.kind,row.data,meta):''}))
    .map(entry=>({...entry,stage:preparationStage(entry.row,meta,entry.day),area:preparationArea(entry.row)}))
    .sort((a,b)=>Number(!a.day)-Number(!b.day)||a.day.localeCompare(b.day)||preparationKinds.indexOf(a.row.kind)-preparationKinds.indexOf(b.row.kind));
}
// Same-name candidates are only an inspection aid; different rooms, dates,
 // kinds, or completion states may be intentional. No writes or merging.
export function preparationDuplicateNames(entries){
  const groups=new Map();
  for(const entry of entries){
    const raw=entry.row.data[tables[entry.row.kind].title];
    const key=typeof raw==='string'?raw.normalize('NFKC').trim().replace(/\s+/g,' ').toLowerCase():'';
    if(!key)continue;
    if(!groups.has(key))groups.set(key,[]);
    groups.get(key).push(entry);
  }
  return [...groups.values()].filter(group=>group.length>1);
}
export function filterPreparation(entries,{kind='',status='open',search='',stage='',area=''}={}){
  const terms=searchTerms(normalizeSearch(search));
  return entries.filter(({row,done,stage:rowStage,area:rowArea})=>{
    if(area==='unset'?rowArea:area&&area!==('place:'+rowArea))return false;
    if(stage&&rowStage!==stage)return false;
    if(kind&&row.kind!==kind)return false;
    if(status==='open'&&done||status==='done'&&!done)return false;
    if(!terms.length)return true;
    const haystack=normalizeSearch(tables[row.kind].label+' '+Object.values(row.data).filter(value=>typeof value==='string'||typeof value==='number').join(' '));
    return terms.every(term=>haystack.includes(term));
  });
}
export function preparationPatch(kind,data){
  if(!preparationKinds.includes(kind)||kind==='delivery')return null;
  return {[tables[kind].completion]:!listComplete(kind,data)};
}
