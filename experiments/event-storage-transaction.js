// Emulator-only. Never connect these paths from the production UI.
import {doc,runTransaction,serverTimestamp} from 'firebase/firestore';
import {encodeEvent,decodeEvent} from '../src/event-storage-contract.js';
const current=fn=>{if(typeof fn!=='function'||!fn())throw Error('context-changed')};
export async function saveTrialEvent(db,{scope,uid,event,expectedRevision,isCurrent}){
 current(isCurrent);
 if(!['shared','personal'].includes(scope)||typeof uid!=='string'||!uid||uid.includes('/')||!Number.isSafeInteger(expectedRevision)||expectedRevision<0||expectedRevision>=Number.MAX_SAFE_INTEGER)throw Error('invalid-context');
 const json=encodeEvent(event),ref=doc(db,scope==='shared'?'newlifeGroups/shared/eventTrial/'+event.id:'newlifeGroups/shared/privateEventTrial/'+uid+'/events/'+event.id);
 return runTransaction(db,async tx=>{
  current(isCurrent);
  const existing=await tx.get(ref);
  current(isCurrent);
  const old=existing.data();
  if((old?.revision??0)!==expectedRevision)throw Error('event-changed');
  if(old){
   if(old.scope!==scope||(scope==='personal'?old.ownerUid!==uid:Object.hasOwn(old,'ownerUid')))throw Error('scope-changed');
   decodeEvent(event.id,old.json);
  }
  tx.set(ref,{scope,...(scope==='personal'?{ownerUid:uid}:{}),json,revision:expectedRevision+1,updatedBy:uid,updatedAt:serverTimestamp()});
  return expectedRevision+1;
 });
}
