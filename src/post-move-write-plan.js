import {validDay} from './model.js';
import {moveInTransition} from './post-move-mode.js';

// Candidate shared document, not part of the records query or backup import.
// The adapter and Rules must independently enforce the actor and server time.
const modes=['preparing','daily'];
const validUid=uid=>typeof uid==='string'&&uid.trim().length>0;
const revision=value=>Number.isSafeInteger(value)&&value>=0;
const changed=()=>new Error('入居日または共用モードが変更されました。最新の状態を確認してください。');

export function planPostMoveWrite({current=null,metaRow,expectedRevision,expectedMetaRevision,target,today,actor,confirmed=false,undo=null}={}){
 if(!confirmed||!validUid(actor)||!modes.includes(target))throw Error('切替内容を明示的に確認してください。');
 const rev=current===null?0:current.revision;
 const metaRev=metaRow?.revision??0;
 if(!revision(rev)||!revision(metaRev)||rev!==expectedRevision||metaRev!==expectedMetaRevision||rev===Number.MAX_SAFE_INTEGER)throw changed();
 const meta=metaRow?.data?.settings??{};
 const mode=current===null?'preparing':current.mode;
 const known=modes.includes(mode);
 // Undo is a NEW switch, never restoration of old actor or timestamp.
 // A same-date reversal may restore preparing; daily still requires eligibility.
 if(undo!==null){
  if(!known||undo.actor!==actor||undo.revision!==rev||undo.metaRevision!==metaRev||
   current?.updatedBy!==actor||undo.beforeMode!==target||mode===target)throw changed();
 }
 if(target==='daily'&&!moveInTransition({meta,today}).eligible)throw Error('確定した入居日の翌日以降に切り替えられます。');
 if(known&&mode===target)return null;
 return {mode:target,switchedForDate:target==='daily'?meta.moveInDate:'',revision:rev+1,updatedBy:actor};
}

const deferKey=uid=>'newlife-post-move-defer-v1:'+uid;
export function readPostMoveDefer(uid,storage){
 if(!validUid(uid))return '';
 try{const date=(storage??globalThis.localStorage).getItem(deferKey(uid));return validDay(date)?date:''}catch{return ''}
}
export function writePostMoveDefer(uid,date,storage){
 if(!validUid(uid)||!validDay(date))return false;
 try{const target=storage??globalThis.localStorage;target.setItem(deferKey(uid),date);return target.getItem(deferKey(uid))===date}catch{return false}
}
export function clearPostMoveDefer(uid,storage){
 if(!validUid(uid))return false;
 try{const target=storage??globalThis.localStorage;target.removeItem(deferKey(uid));return target.getItem(deferKey(uid))===null}catch{return false}
}

// This classifier consumes a verified server observation only. It does not
// authorize another write or establish causality for a matching observation.
export function reconcilePostMoveObservation({current,metaRevision,expectedRevision,expectedMetaRevision,planned,before}={}){
 if(current===undefined||!revision(metaRevision)||!revision(expectedRevision)||!revision(expectedMetaRevision)||
  !planned||!modes.includes(planned.mode)||!validUid(planned.updatedBy)||planned.revision!==expectedRevision+1||
  (current!==null&&(!revision(current.revision)||current.revision===0)))return {state:'unavailable'};
 const observedRevision=current===null?0:current.revision;
 if(metaRevision!==expectedMetaRevision)return {state:'changed',value:current};
 if(observedRevision===expectedRevision){
  if(before===undefined)return {state:'unavailable'};
  const same=current===null?before===null:before!==null&&before.revision===current.revision&&before.mode===current.mode&&before.switchedForDate===current.switchedForDate&&before.updatedBy===current.updatedBy;
  return {state:same?'unchanged-observed':'changed',value:current};
 }
 if(current&&observedRevision===planned.revision&&current.mode===planned.mode&&current.switchedForDate===planned.switchedForDate&&current.updatedBy===planned.updatedBy)return {state:'matching-observed',value:current};
 return {state:'changed',value:current};
}

// Validate data before presenting it. A malformed mode is recoverable only
// when the independent revision, actor, date field and server timestamp are sound.
export function postMovePresentation(value){
 if(value===null)return {state:'ready',mode:'preparing',revision:0,switchedForDate:''};
 if(!value||!revision(value.revision)||value.revision===0||!validUid(value.updatedBy)||typeof value.switchedForDate!=='string')return {state:'invalid'};
 let time;
 try{time=value.updatedAt?.toMillis()}catch{return {state:'invalid'}}
 if(!Number.isFinite(time)||time<=0)return {state:'invalid'};
 if(!modes.includes(value.mode))return {state:'recoverable',revision:value.revision};
 if(value.mode==='daily'?!validDay(value.switchedForDate):value.switchedForDate!=='')return {state:'invalid'};
 return {state:'ready',mode:value.mode,revision:value.revision,switchedForDate:value.switchedForDate,updatedBy:value.updatedBy,updatedAtMillis:time};
}
