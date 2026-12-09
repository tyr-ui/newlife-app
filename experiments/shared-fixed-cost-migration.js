// Read-only migration preview. A possible match never authorizes a write or deletion.
import {livingCosts,linkedFixedCostId} from '../src/list-organize.js';
const confirmed=new Map([['月額固定費（確定）','monthly'],['年額固定費（確定）','annual']]);
const normalize=value=>String(value??'').normalize('NFKC').trim().replace(/\s+/g,' ');
export function previewSharedFixedCostMigration(rows,ledger){
 if(!Array.isArray(rows)||!Array.isArray(ledger))throw Error('最新の共用固定費を取得してください。');
 const keys=new Set(),ids=new Set();
 const sources=rows.filter(r=>r.kind==='guides'&&!r.deleted&&(confirmed.has(r.data?.costBasis)||linkedFixedCostId(r.data)));
 const linkedCounts=new Map();for(const r of sources){const id=linkedFixedCostId(r.data);if(id)linkedCounts.set(id,(linkedCounts.get(id)??0)+1)}
 for(const r of sources){if(typeof r.key!=='string'||!r.key||keys.has(r.key))throw Error('生活情報のIDを確認してください。');keys.add(r.key)}
 for(const r of ledger){
  if(typeof r.id!=='string'||!r.id||ids.has(r.id)||typeof r.name!=='string'||!normalize(r.name)||typeof r.active!=='boolean'||!Number.isSafeInteger(r.amount)||r.amount<=0||r.amount>100000000||Object.hasOwn(r,'ownerUid')||Object.hasOwn(r,'visibility')||(![undefined,'monthly','annual'].includes(r.cycle))||(r.cycle==='annual'&&(!Number.isInteger(r.paymentMonth)||r.paymentMonth<1||r.paymentMonth>12)))throw Error('共用固定費の形式を確認してください。');
  ids.add(r.id);
 }
 const sourceCounts=new Map();
 for(const r of sources){const key=normalize(r.data.title);sourceCounts.set(key,(sourceCounts.get(key)??0)+1)}
 const entries=sources.map(row=>{
  const {title,amount,costBasis}=row.data,cycle=confirmed.get(costBasis),name=normalize(title);
  const linked=linkedFixedCostId(row.data);
  const candidates=ledger.filter(p=>linked?p.id===linked:normalize(p.name)===name).map(p=>({id:p.id,name:p.name,amount:p.amount,cycle:p.cycle??'monthly',active:p.active,exact:p.amount===amount&&(p.cycle??'monthly')===cycle}));
  const invalid=!name||!Number.isSafeInteger(amount)||amount<=0||amount>100000000;
  const status=linked?(linkedCounts.get(linked)>1?'linked-duplicate':candidates.length?'linked':'linked-missing'):invalid?'invalid':sourceCounts.get(name)>1||candidates.length>1?'ambiguous':candidates.length===0?'not-found':linkedCounts.has(candidates[0].id)?'already-linked':candidates[0].exact&&candidates[0].active?'possible-match':'needs-review';
  return {key:row.key,title,amount,cycle,status,candidates,linked};
 });
 const local=livingCosts(rows);
 const active=ledger.filter(r=>r.active);
 const annual=active.reduce((sum,r)=>sum+r.amount*(r.cycle==='annual'?1:12),0);
 if(!Number.isSafeInteger(annual))throw Error('共用固定費の合計が計算可能な範囲を超えています。');
 // Totals must never add local confirmed amounts to the ledger amount.
 return {entries,localConfirmedAnnual:local.confirmedAnnual,localEstimatedAnnual:local.estimatedAnnual,ledgerAnnual:annual,ledgerMonthlyAverage:Math.round(annual/12),requiresReview:entries.length>0};
}

// Link only an explicit, current exact match; retain all original guide fields.
// The caller saves the returned record with the existing notebook revision check.
export function planSharedFixedCostLink(rows,ledger,key,id){
 const entry=previewSharedFixedCostMigration(rows,ledger).entries.find(e=>e.key===key);
 const row=rows.find(r=>r.key===key);
 if(!entry||entry.status!=='possible-match'||entry.candidates[0]?.id!==id||!Number.isSafeInteger(row?.revision)||row.revision<1)throw Error('対応付け候補が変更されました。最新の内容を確認してください。');
 return {record:{...row,data:{...row.data,ledgerFixedCostLink:{version:1,id}}},revision:row.revision};
}
export function planSharedFixedCostUnlink(rows,key){
 const row=rows.find(r=>r.key===key&&r.kind==='guides'&&!r.deleted);
 if(!linkedFixedCostId(row?.data)||!Number.isSafeInteger(row?.revision)||row.revision<1)throw Error('対応付けの状態を確認してください。');
 const {ledgerFixedCostLink,...data}=row.data;
 return {record:{...row,data},revision:row.revision};
}
