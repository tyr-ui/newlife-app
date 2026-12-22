// Experimental direct edit of the ledger's canonical shared fixed costs.
// No initialization, auth changes, subscriptions, local copies or production UI.
// The caller must establish a separate ledger auth context and verify annual support.
import {sharedFixedCostSnapshot} from './shared-fixed-cost-read.js';

const fields=['name','amount','day','category','active'];
const cycleFields=['cycle','paymentMonth'];
const auditFields=['createdBy','createdAt','updatedBy','updatedAt'];
const collections={monthly:'fixedCosts',annual:'annualFixedCosts'};
const validId=id=>typeof id==='string'&&id.length>0&&!id.includes('/')&&id!=='.'&&id!=='..'&&!/^__.*__$/.test(id)&&new TextEncoder().encode(id).length<=1500;
const exact=(value,keys)=>value&&typeof value==='object'&&Object.keys(value).length===keys.length&&keys.every(k=>Object.hasOwn(value,k));
const cycleOf=p=>p?.cycle==='annual'?'annual':'monthly';
function validate(id,value,annualEnabled){
 const annual=cycleOf(value)==='annual';
 if(!validId(id)||!exact(value,annual?[...fields,...cycleFields]:fields)||annual&&(!annualEnabled||!Number.isInteger(value.paymentMonth)||value.paymentMonth<1||value.paymentMonth>12))throw Error('共用固定費の形式・支払周期を確認してください。');
 sharedFixedCostSnapshot({metadata:{fromCache:false,hasPendingWrites:false},docs:[{id,data:()=>value}]});
}
function readRecord(id,data,cycle,annualEnabled){
 if(!exact(data,cycle==='annual'?[...fields,...cycleFields,...auditFields]:[...fields,...auditFields])||cycleOf(data)!==cycle||typeof data.createdBy!=='string'||!data.createdBy||typeof data.updatedBy!=='string'||!data.updatedBy||typeof data.createdAt?.isEqual!=='function'||typeof data.updatedAt?.isEqual!=='function')throw Error('固定費の保存先・更新情報を確認してください。');
 const value=Object.fromEntries((cycle==='annual'?[...fields,...cycleFields]:fields).map(k=>[k,data[k]]));
 validate(id,value,annualEnabled);
 return {id,...value,createdBy:data.createdBy,createdAt:data.createdAt,updatedBy:data.updatedBy,updatedAt:data.updatedAt};
}
// Match the ledger recurring-store guard: a version timestamp alone is not
// enough when stored content or audit metadata differs from the loaded record.
export function sameSharedFixedCostRecord(before,after){
 return Boolean(before&&after&&before.id===after.id&&
  ['createdAt','updatedAt'].every(k=>typeof before[k]?.isEqual==='function'&&typeof after[k]?.isEqual==='function'&&before[k].isEqual(after[k]))&&
  [...fields,...cycleFields,'createdBy','updatedBy'].every(k=>before[k]===after[k]));
}
function sameRows(a,b){
 if(a.length!==b.length)return false;
 const old=new Map(a.map(r=>[r.id,r]));
 return b.every(r=>sameSharedFixedCostRecord(old.get(r.id),r));
}
function summarize(rows){
 const monthly=rows.reduce((sum,r)=>sum+(r.active&&cycleOf(r)==='monthly'?r.amount:0),0);
 const annualFees=rows.reduce((sum,r)=>sum+(r.active&&cycleOf(r)==='annual'?r.amount:0),0);
 const annualTotal=monthly*12+annualFees;
 if(!Number.isSafeInteger(annualTotal))throw Error('固定費の合計が計算可能な範囲を超えています。');
 return {rows,monthly,annualFees,annualTotal,monthlyAverage:Math.round(annualTotal/12)};
}
export function sharedFixedCostStore({db,auth,collection,doc,getDocsFromServer,runTransaction,serverTimestamp,isCurrent,annualEnabled}){
 const uid=auth?.currentUser?.uid;
 if(!uid||db?.app?.options?.projectId!=='futarikakeibo-f281b'||auth.app!==db.app||typeof isCurrent!=='function'||typeof annualEnabled!=='boolean')throw Error('家計簿の本人認証・利用可能な支払周期を確認してください。');
 const cycles=annualEnabled?['monthly','annual']:['monthly'];
 function check(){
  if(auth.currentUser?.uid!==uid||!isCurrent())throw Error('家計簿の認証・接続が切り替わりました。');
 }
 const duplicate=()=>Error('同じIDの固定費が複数の保存先にあります。開き直してください。');
 async function readPair(){
  check();
  const snapshots=await Promise.all(cycles.map(c=>getDocsFromServer(collection(db,collections[c]))));
  check();
  const ids=new Set(),rows=[];
  for(let i=0;i<snapshots.length;i++){
   const snap=snapshots[i];
   if(snap?.metadata?.fromCache!==false||snap?.metadata?.hasPendingWrites!==false||!Array.isArray(snap.docs))throw Error('家計簿の最新データを取得できませんでした。');
   for(const d of snap.docs){
    if(ids.has(d.id))throw duplicate();
    ids.add(d.id);rows.push(readRecord(d.id,d.data(),cycles[i],annualEnabled));
   }
  }
  return rows;
 }
 async function load(){
  const first=await readPair();
  if(!annualEnabled)return summarize(first);
  // Same bounded two-read consistency check as ledger #164; not an atomic snapshot.
  const second=await readPair();check();
  if(!sameRows(first,second))throw Error('固定費が取得中に変更されました。時間をおいて再取得してください。');
  return summarize(second);
 }
 async function save(id,value,old=null){
  check();validate(id,value,annualEnabled);
  if(old&&old.id!==id)throw Error('固定費のIDを確認してください。');
  const target=cycleOf(value),source=old?cycleOf(old):target;
  if(old){const {id:ignored,...stored}=old;readRecord(id,stored,source,annualEnabled)}
  return runTransaction(db,async tx=>{
   check();
   const refs=Object.fromEntries(cycles.map(c=>[c,doc(db,collections[c],id)]));
   const snapshots=await Promise.all(cycles.map(c=>tx.get(refs[c])));
   check();
   const sourceIndex=cycles.indexOf(source),snap=snapshots[sourceIndex];
   if(snapshots.some((s,i)=>i!==sourceIndex&&s.exists()))throw duplicate();
   const fresh=snap.exists()?readRecord(id,snap.data(),source,annualEnabled):null;
   if(old?!sameSharedFixedCostRecord(old,fresh):fresh!==null)throw Error('他の端末で変更されました。開き直してください。');
   const stamp=serverTimestamp(),moving=source!==target;
   tx.set(refs[target],{...value,createdBy:!moving&&fresh?fresh.createdBy:uid,createdAt:!moving&&fresh?fresh.createdAt:stamp,updatedBy:uid,updatedAt:stamp});
   if(moving)tx.delete(refs[source]);
  });
 }
 return {load,save};
}
// Historical monthly-only test path. Do not connect after annual support is enabled.
export const sharedMonthlyFixedCostStore=options=>sharedFixedCostStore({...options,annualEnabled:false});
