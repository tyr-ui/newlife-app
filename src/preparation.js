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
export function preparationRows(rows,meta={}){
  return rows.filter(row=>!row.deleted&&preparationKinds.includes(row.kind)&&!(row.kind==='questions'&&row.data.to===feedbackMarker))
    .map(row=>({row,done:listComplete(row.kind,row.data),day:['tasks','delivery'].includes(row.kind)?effectiveDay(row.kind,row.data,meta):''}))
    .map(entry=>({...entry,stage:preparationStage(entry.row,meta,entry.day)}))
    .sort((a,b)=>Number(!a.day)-Number(!b.day)||a.day.localeCompare(b.day)||preparationKinds.indexOf(a.row.kind)-preparationKinds.indexOf(b.row.kind));
}
export function filterPreparation(entries,{kind='',status='open',search='',stage=''}={}){
  const terms=searchTerms(normalizeSearch(search));
  return entries.filter(({row,done,stage:rowStage})=>{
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
