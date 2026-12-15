import {doc,getDocFromServer,onSnapshot,runTransaction,serverTimestamp} from 'firebase/firestore';
import {unpack,todayIn} from '../src/model.js';
import {planPostMoveWrite,reconcilePostMoveObservation} from '../src/post-move-write-plan.js';

// Emulator-only candidate. Not imported by the application.
const preference=db=>doc(db,'newlifeGroups/shared/preferences/postMove');
const meta=db=>doc(db,'newlifeGroups/shared/records/meta');
function requireCurrent(isCurrent){
 if(typeof isCurrent!=='function'||!isCurrent())throw Error('操作する画面や利用者が変わりました。');
}
export async function readTrialPostMove(db,isCurrent){
 requireCurrent(isCurrent);
 const snapshot=await getDocFromServer(preference(db));
 requireCurrent(isCurrent);
 if(snapshot.metadata.fromCache||snapshot.metadata.hasPendingWrites)throw Error('最新の共用設定を確認できません。');
 return snapshot.exists()?snapshot.data():null;
}
export async function saveTrialPostMove(db,{uid,isCurrent,expectedRevision,expectedMetaRevision,target,confirmed,undo=null,todayForTimezone=todayIn}){
 requireCurrent(isCurrent);
 return runTransaction(db,async tx=>{
  requireCurrent(isCurrent);
  const [pref,settings]=await Promise.all([tx.get(preference(db)),tx.get(meta(db))]);
  requireCurrent(isCurrent);
  const current=pref.exists()?pref.data():null;
  const metaRow=settings.exists()?unpack('meta',settings.data()):null;
  const today=todayForTimezone(metaRow?.data?.settings?.timezone);
  const next=planPostMoveWrite({current,metaRow,expectedRevision,expectedMetaRevision,target,today,actor:uid,confirmed,undo});
  if(!next)return {changed:false,revision:current?.revision??0};
  tx.set(preference(db),{...next,updatedAt:serverTimestamp()});
  return {changed:true,revision:next.revision};
 });
}

// Never interpret a cached missing document as the initial mode. No optimistic
// mode is delivered to callers. The last verified state belongs to the UI.
export function trialPostMoveSnapshot(snapshot){
 if(snapshot.metadata.fromCache||snapshot.metadata.hasPendingWrites)return {state:'unverified'};
 return {state:'verified',value:snapshot.exists()?snapshot.data():null};
}
export function subscribeTrialPostMove(db,{isCurrent,onState}){
 requireCurrent(isCurrent);
 let active=true;
 const emit=value=>{if(active&&isCurrent())onState(value)};
 const stop=onSnapshot(preference(db),{includeMetadataChanges:true},snapshot=>emit(trialPostMoveSnapshot(snapshot)),()=>emit({state:'unavailable'}));
 return ()=>{active=false;stop()};
}
// Re-read only, never retry a write. Match is an observation, not proof that
// the original request committed (another device of the same actor may match).
export async function reconcileTrialPostMove(db,{isCurrent,expectedRevision,expectedMetaRevision,planned,before}){
 requireCurrent(isCurrent);
 try{
  const [current,settings]=await Promise.all([readTrialPostMove(db,isCurrent),getDocFromServer(meta(db))]);
  requireCurrent(isCurrent);
  if(settings.metadata.fromCache||settings.metadata.hasPendingWrites)return {state:'unavailable'};
  const metaRevision=settings.exists()?unpack('meta',settings.data()).revision:0;
  return reconcilePostMoveObservation({current,metaRevision,expectedRevision,expectedMetaRevision,planned,before});
 }catch{
  return isCurrent()?{state:'unavailable'}:{state:'context-changed'};
 }
}
