// Experimental scope-local reference format. No storage or authorization here.
// Caller must supply independently authorized event IDs and same-scope record keys.
// Cross-scope references and allocations are deliberately unsupported in this version.
import {recordKey,sizeOf} from './model.js';
const fail=()=>{throw Error('イベント参照の保存形式・範囲を確認してください。')};
const id=x=>typeof x==='string'&&/^[a-zA-Z0-9_-]{1,128}$/.test(x);
const exact=(v,fields)=>v&&typeof v==='object'&&!Array.isArray(v)&&Object.keys(v).length===fields.length&&fields.every(k=>Object.hasOwn(v,k));
const kinds=new Set(['tasks','items']);
export function encodeReferenceEnvelope(value,context){
 const {scope,ownerUid,eventIds,recordKeys}=context??{};
 if(!['shared','personal'].includes(scope)||!(eventIds instanceof Set)||!(recordKeys instanceof Set)||(scope==='personal'?!id(ownerUid):ownerUid!==undefined))fail();
 const fields=['version','scope','links','allocations',...(scope==='personal'?['ownerUid']:[])];
 if(!exact(value,fields)||value.version!==1||value.scope!==scope||(scope==='personal'&&value.ownerUid!==ownerUid)||!Array.isArray(value.links)||!Array.isArray(value.allocations)||value.links.length>450||value.allocations.length>450)fail();
 const pairs=new Set(),allocated=new Set();
 for(const link of value.links){
  if(!exact(link,['eventId','kind','recordId'])||!id(link.eventId)||!eventIds.has(link.eventId)||!kinds.has(link.kind)||typeof link.recordId!=='string'||!link.recordId.trim())fail();
  const key=recordKey(link.kind,link.recordId),pair=JSON.stringify([link.eventId,key]);
  if(!recordKeys.has(key)||pairs.has(pair))fail();
  pairs.add(pair);
 }
 for(const a of value.allocations){
  if(!exact(a,['eventId','recordId'])||!id(a.eventId)||typeof a.recordId!=='string'||!a.recordId.trim())fail();
  const key=recordKey('items',a.recordId);
  if(allocated.has(key)||!pairs.has(JSON.stringify([a.eventId,key])))fail();
  allocated.add(key);
 }
 const json=JSON.stringify(value);
 if(sizeOf(json)>256000)fail();
 return json;
}
export function decodeReferenceEnvelope(json,context){
 if(typeof json!=='string'||sizeOf(json)>256000)fail();
 const value=JSON.parse(json);
 encodeReferenceEnvelope(value,context);
 return value;
}
