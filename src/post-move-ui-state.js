import {moveInTransition} from './post-move-mode.js';
import {planPostMoveWrite,postMovePresentation} from './post-move-write-plan.js';

const present=(context)=>{
 const {uid,observation,metaRow,metaVerified}=context;
 if(typeof uid!=='string'||!uid.trim()||metaVerified!==true||observation?.state!=='verified')return null;
 if(!metaRow||metaRow.deleted||!Number.isSafeInteger(metaRow.revision)||metaRow.revision<1||
  !metaRow.data?.settings||typeof metaRow.data.settings!=='object')return null;
 return postMovePresentation(observation.value);
};

// A cached absence, denied read, or unverified household settings may not
// masquerade as the initial preparing mode. The caller may retain its last
// verified display read-only; no proposal or shared change is authorized here.
export function postMoveUiState(context={}){
 const p=present(context);
 if(!p||p.state==='invalid')return {state:p?.state??'unverified',canSwitch:false,canDefer:false,canShowProposal:false};
 const {observation,metaRow,today,deferredForDate}=context;
 const mode=p.state==='recoverable'?null:p.mode;
 const transition=moveInTransition({meta:metaRow.data.settings,today,mode,switchedForDate:p.switchedForDate,deferredForDate});
 return {
  state:p.state,mode,revision:p.revision,transition,
  canSwitch:context.canWrite===true,
  // Deferral is device-only; a shared write is not required; a verified
  // proposal is. Invalid/corrupt modes never become a deferred proposal.
  canDefer:p.state==='ready'&&transition.showProposal,
  canShowProposal:p.state==='ready'&&mode==='preparing'&&transition.eligible&&!transition.showProposal,
 };
}

const stale=()=>Error('入居日または共用モードが変更されました。最新の状態を確認してください。');
function fingerprint(context){
 const {uid,observation,metaRow}=context,current=observation.value;
 const meta=metaRow.data.settings;
 // Invalid mode recovery is allowed only if postMovePresentation validated
 // its independent fields. Capture those too; same-revision corruption is not
 // an acceptable confirmation target.
 return [
  uid,metaRow.revision,meta.moveInDate,meta.moveInConfirmed,
  meta.timezone,current?.revision??0,current===null?'preparing':current.mode,
  current?.switchedForDate??'',current?.updatedBy??'',current?.updatedAt?.toMillis()??0,
 ];
}
function requestFor(context,target,undo){
 const state=postMoveUiState(context);
 if(!state.canSwitch)throw Error('最新の共用設定を確認してから操作してください。');
 const request={
  uid:context.uid,expectedRevision:state.revision,expectedMetaRevision:context.metaRow.revision,
  target,confirmed:true,undo:undo??null,
 };
 const planned=planPostMoveWrite({
  current:context.observation.value,metaRow:context.metaRow,today:context.today,
  actor:request.uid,...request,
 });
 if(!planned)throw stale();
 return {request,planned,before:context.observation.value};
}

// Capture the exact context that the confirmation screen describes. Opening
// it is not a shared write. The returned token contains only local state.
export function beginPostMoveConfirmation(context,target,undo=null){
 const fixedUndo=undo?Object.freeze({...undo}):null;
 requestFor(context,target,fixedUndo);
 return Object.freeze({target,undo:fixedUndo,context:Object.freeze(fingerprint(context))});
}

// Confirm using the latest verified inputs, rather than silently rebasing the
// dialog on newer settings. Still pass the captured revisions to the existing
// SDK transaction; a later server race is checked there independently.
export function confirmPostMoveWrite(context,confirmation){
 if(!confirmation||!Array.isArray(confirmation.context)||!postMoveUiState(context).canSwitch)throw stale();
 const current=fingerprint(context);
 if(current.length!==confirmation.context.length||current.some((value,index)=>value!==confirmation.context[index]))throw stale();
 return requestFor(context,confirmation.target,confirmation.undo);
}
