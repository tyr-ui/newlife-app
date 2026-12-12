import {pack,recordKey,IMPORT_BYTES,sizeOf} from './model.js';
import {tables} from './schema.js';
import {linkedFixedCostId} from './list-organize.js';
import {feedbackMarker} from './offers.js';
export const cleanupPlanType='newlife-cleanup-plan';
const obj=v=>v!==null&&typeof v==='object'&&!Array.isArray(v);
function equal(a,b){
 if(a===b)return true;
 if(Array.isArray(a)||Array.isArray(b))return Array.isArray(a)&&Array.isArray(b)&&a.length===b.length&&a.every((x,i)=>equal(x,b[i]));
 if(!obj(a)||!obj(b))return false;
 const keys=Object.keys(a);
 return keys.length===Object.keys(b).length&&keys.every(k=>Object.hasOwn(b,k)&&equal(a[k],b[k]));
}
const protectedData=(kind,data)=>kind==='guides'&&Boolean(data?.ledgerFixedCostLink||linkedFixedCostId(data))||kind==='questions'&&data?.to===feedbackMarker;
export function cleanupPlanChanges(root,rows){
 if(!obj(root)||root.type!==cleanupPlanType||root.version!==1||!Array.isArray(root.operations)||!root.operations.length||root.operations.length>100||sizeOf(JSON.stringify(root))>IMPORT_BYTES)throw Error('整理計画はv1・1〜100件・5MB以内で指定してください。');
 const current=new Map(rows.map(r=>[r.key,r])),seen=new Set(),changes=[],entries=[],conflicts=[];
 for(const op of root.operations){
  if(!obj(op)||!Object.hasOwn(tables,op.kind)||!obj(op.after)||!(op.before===null||obj(op.before))||typeof op.deleted!=='boolean'||typeof op.reason!=='string'||!op.reason.trim()||op.reason.length>500)throw Error('整理計画の項目形式を確認してください。');
  const {kind,before,after,deleted,reason}=op,key=recordKey(kind,after.id),title=tables[kind].title;
  if(seen.has(key)||before!==null&&before.id!==after.id||before===null&&deleted||deleted&&!equal(before,after)||protectedData(kind,before)||protectedData(kind,after))throw Error('同じID・削除内容・連携済み項目・改善要望を確認してください。');
  seen.add(key);pack({kind,data:after,deleted});if(before!==null)pack({kind,data:before});
  const existing=current.get(key);
  const label=tables[kind].label+'：'+(before?.[title]||after[title]||'無題');
  if(before===null?Boolean(existing):!existing||existing.deleted||!equal(existing.data,before)||!Number.isSafeInteger(existing.revision)||existing.revision<1){conflicts.push(label);continue}
  if(before!==null&&!deleted&&equal(before,after))throw Error('変更のない項目が含まれています。');
  changes.push({record:{kind,data:after,deleted},revision:existing?.revision??0});
  entries.push({key,label,action:deleted?'ゴミ箱':before===null?'追加':'修正',reason,fields:before===null||deleted?[]:[...new Set([...Object.keys(before),...Object.keys(after)])].filter(k=>!equal(before[k],after[k])).map(k=>tables[kind].fields[k]?.label??(typeof tables[kind].fields[k]==='string'?tables[kind].fields[k]:k))});
 }
 if(conflicts.length)throw Error('バックアップ取得後に変更された項目、または既存IDがあります。全件を中止しました。対象：'+conflicts.join('、'));
 return {changes,entries};
}
