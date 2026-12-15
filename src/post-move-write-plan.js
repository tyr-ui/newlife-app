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
