import {doc,getDocFromServer,runTransaction,serverTimestamp} from 'firebase/firestore';
import {unpack,todayIn} from '../src/model.js';
import {planPostMoveWrite} from '../src/post-move-write-plan.js';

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
