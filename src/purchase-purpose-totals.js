import {budget,includesPurchase,missingEstimateCount,recordKey} from './model.js';

// Read-only purchase budget partition. The caller provides explicit primary purpose
// links; no inferred purpose, persistence, additional expenditure, or authorization.
export function purchasePurposeTotals(rows,purposes,primary=new Map()){
 if(!Array.isArray(rows)||!Array.isArray(purposes)||!(primary instanceof Map))throw Error('目的別予算の参照先を確認してください。');
 const groups=new Map();
 for(const p of purposes){
  if(typeof p?.id!=='string'||!p.id.trim()||typeof p.name!=='string'||!p.name.trim()||groups.has(p.id))throw Error('目的のID・名称を確認してください。');
  groups.set(p.id,{id:p.id,name:p.name,items:[]});
 }
 const unclassified={id:null,name:'未分類',items:[]},seen=new Set(),all=[],unknownAssignments=[];
 for(const row of rows){
  if(row?.kind!=='items'||row.deleted)continue;
  if(typeof row.data?.id!=='string'||!row.data.id||row.key!==recordKey('items',row.data.id)||seen.has(row.key))throw Error('購入品の参照・重複を確認してください。');
  seen.add(row.key);
  if(!includesPurchase(row.data))continue;
  all.push(row.data);
  const purpose=groups.get(primary.get(row.key));
  if(!purpose&&primary.has(row.key))unknownAssignments.push(row.key);
  (purpose??unclassified).items.push(row.data);
 }
 const summarize=items=>({count:items.length,...budget(items),missingEstimate:missingEstimateCount(items)});
 return {total:summarize(all),groups:[...groups.values(),unclassified].map(({id,name,items})=>({id,name,...summarize(items)})),unknownAssignments};
}

// Display the action needed first, without changing the accounting totals or
// catalog's stored order. A missing/zero (or incompatible signed) denominator
// cannot establish a meaningful amount percentage.
export function purchasePurposeDisplay(totals){
 const unclassified=totals.groups.find(g=>g.id===null);
 const knownTotal=totals.total.actual+totals.total.pending;
 const knownUnclassified=unclassified.actual+unclassified.pending;
 const unclassifiedShare=Number.isFinite(knownTotal)&&Number.isFinite(knownUnclassified)&&knownTotal>0&&knownUnclassified>=0&&knownUnclassified<=knownTotal?knownUnclassified/knownTotal:null;
 return {groups:[unclassified,...totals.groups.filter(g=>g.id!==null)],unclassifiedShare};
}
