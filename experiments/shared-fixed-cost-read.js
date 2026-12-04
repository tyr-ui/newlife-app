// Read-only experiment: no app startup, auth changes, local storage or writes.
import {livingCosts} from '../src/list-organize.js';
const categories=new Set(['housing','food','daily','utilities','communication','dining','furniture','moving','transport','leisure','other','unknown']);
export function sharedFixedCostSnapshot(snapshot){
 if(!snapshot||snapshot.metadata?.fromCache!==false||snapshot.metadata?.hasPendingWrites!==false||!Array.isArray(snapshot.docs))throw Error('家計簿の最新データを取得できませんでした。');
 const ids=new Set(),active=[];
 for(const doc of snapshot.docs){
  const id=doc.id,p=doc.data();
  if(typeof id!=='string'||!id||id.includes('/')||ids.has(id)||!p||typeof p.active!=='boolean'||typeof p.name!=='string'||!p.name.trim()||p.name.length>120||!Number.isSafeInteger(p.amount)||p.amount<1||p.amount>100000000||!Number.isInteger(p.day)||p.day<1||p.day>31||!categories.has(p.category)||Object.hasOwn(p,'ownerUid')||Object.hasOwn(p,'visibility'))throw Error('共用固定費の形式を確認してください。');
  ids.add(id);if(p.active)active.push({id,name:p.name,amount:p.amount,day:p.day,category:p.category});
 }
 return {source:'ledger-shared-fixedCosts',items:active.sort((a,b)=>a.day-b.day||a.name.localeCompare(b.name,'ja')||a.id.localeCompare(b.id)),monthly:active.reduce((sum,p)=>sum+p.amount,0)};
}
// No cross-project credentials passed through the newlife user session. Require a
// separately authenticated ledger context and use only the shared collection.
export async function readSharedFixedCosts({db,auth,collection,getDocsFromServer}){
 if(db?.app?.options?.projectId!=='futarikakeibo-f281b'||auth?.app!==db.app||!auth.currentUser)throw Error('家計簿の本人認証が必要です。');
 const uid=auth.currentUser.uid;
 const snapshot=await getDocsFromServer(collection(db,'fixedCosts'));
 if(auth.currentUser?.uid!==uid)throw Error('認証が切り替わりました。');
 return sharedFixedCostSnapshot(snapshot);
}
// Do not auto-match names or add confirmed totals together. The local month
// value is shown as a comparison until the owner resolves old duplicate plans.
export function compareSharedFixedCosts(rows,linked){
 const local=livingCosts(rows),localMonthly=livingCosts(rows.filter(r=>r.kind==='guides'&&r.data?.costBasis==='月額固定費（確定）'));
 const localAnnual=livingCosts(rows.filter(r=>r.kind==='guides'&&r.data?.costBasis==='年額固定費（確定）'));
 return {ledgerMonthly:linked?.monthly??null,ledgerCount:linked?.items.length??null,localMonthly:localMonthly.confirmedMonthly,localMonthlyCount:localMonthly.confirmedCount,localAnnual:localAnnual.confirmedAnnual,estimatedMonthly:local.estimatedMonthly,estimatedCount:local.estimatedCount};
}
