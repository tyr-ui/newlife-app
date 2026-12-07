import {effectiveDay,listComplete} from './model.js';
import {tables} from './schema.js';
import {feedbackMarker} from './offers.js';
import {normalizeSearch,searchTerms} from './list-search.js';

export const preparationKinds=['tasks','measurements','delivery','questions','network'];
export function preparationRows(rows,meta={}){
  return rows.filter(row=>!row.deleted&&preparationKinds.includes(row.kind)&&!(row.kind==='questions'&&row.data.to===feedbackMarker))
    .map(row=>({row,done:listComplete(row.kind,row.data),day:['tasks','delivery'].includes(row.kind)?effectiveDay(row.kind,row.data,meta):''}))
    .sort((a,b)=>Number(!a.day)-Number(!b.day)||a.day.localeCompare(b.day)||preparationKinds.indexOf(a.row.kind)-preparationKinds.indexOf(b.row.kind));
}
export function filterPreparation(entries,{kind='',status='open',search=''}={}){
  const terms=searchTerms(normalizeSearch(search));
  return entries.filter(({row,done})=>{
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
