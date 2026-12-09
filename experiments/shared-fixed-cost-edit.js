// Experimental direct edit of the ledger's canonical shared monthly fixed costs.
// No initialization, auth changes, subscriptions, local record copies or production UI.
// The separate ledger auth context must be established and verified by the caller.
import {sharedFixedCostSnapshot} from './shared-fixed-cost-read.js';

const fields=['name','amount','day','category','active'];
const storedFields=[...fields,'createdBy','createdAt','updatedBy','updatedAt'];
const validId=id=>typeof id==='string'&&id.length>0&&!id.includes('/')&&id!=='.'&&id!=='..'&&!/^__.*__$/.test(id)&&new TextEncoder().encode(id).length<=1500;
const exact=(value,keys)=>value&&typeof value==='object'&&Object.keys(value).length===keys.length&&keys.every(k=>Object.hasOwn(value,k));
function validate(id,value){
 if(!validId(id)||!exact(value,fields))throw Error('共用月払い固定費の形式を確認してください。');
 sharedFixedCostSnapshot({metadata:{fromCache:false,hasPendingWrites:false},docs:[{id,data:()=>value}]});
}
function readRecord(id,data){
 if(!exact(data,storedFields)||typeof data.createdBy!=='string'||!data.createdBy||typeof data.updatedBy!=='string'||!data.updatedBy||typeof data.createdAt?.isEqual!=='function'||typeof data.updatedAt?.isEqual!=='function')throw Error('固定費の更新情報を確認してください。');
 const value=Object.fromEntries(fields.map(k=>[k,data[k]]));validate(id,value);
 return {id,...value,createdBy:data.createdBy,createdAt:data.createdAt,updatedBy:data.updatedBy,updatedAt:data.updatedAt};
}
export function sharedMonthlyFixedCostStore({db,auth,collection,doc,getDocsFromServer,runTransaction,serverTimestamp,isCurrent}){
 const uid=auth?.currentUser?.uid;
 if(!uid||db?.app?.options?.projectId!=='futarikakeibo-f281b'||auth.app!==db.app||typeof isCurrent!=='function')throw Error('家計簿の本人認証が必要です。');
 function check(){
  if(auth.currentUser?.uid!==uid||!isCurrent())throw Error('家計簿の認証・接続が切り替わりました。');
 }
 async function load(){
  check();
  const snap=await getDocsFromServer(collection(db,'fixedCosts'));
  check();
  sharedFixedCostSnapshot(snap);
  // Include stopped plans for editing; totals only count active plans.
  const rows=snap.docs.map(d=>readRecord(d.id,d.data()));
  return {rows,monthly:rows.reduce((sum,r)=>sum+(r.active?r.amount:0),0)};
 }
 async function save(id,value,old=null){
  check();validate(id,value);
  if(old&&old.id!==id)throw Error('固定費のIDを確認してください。');
  if(old){const {id:ignored,...stored}=old;readRecord(id,stored)}
  // Same optimistic updatedAt contract and audit fields as the ledger UI.
  // No automatic retry outside Firestore's transaction machinery.
  return runTransaction(db,async tx=>{
   check();
   const ref=doc(db,'fixedCosts',id),snap=await tx.get(ref);
   check();
   const fresh=snap.exists()?readRecord(id,snap.data()):null;
   if(old?!fresh||!fresh.updatedAt.isEqual(old.updatedAt):fresh!==null)throw Error('他の端末で変更されました。開き直してください。');
   const stamp=serverTimestamp();
   tx.set(ref,{...value,createdBy:fresh?.createdBy??uid,createdAt:fresh?.createdAt??stamp,updatedBy:uid,updatedAt:stamp});
  });
 }
 return {load,save};
}
