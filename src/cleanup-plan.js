import {pack,recordKey,IMPORT_BYTES,sizeOf,validDay,safeUrl} from './model.js';
import {tables,fieldSpec} from './schema.js';
import {linkedFixedCostId} from './list-organize.js';
import {feedbackMarker,costFields,offerTextFields} from './offers.js';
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
// Legacy fields may remain byte-for-byte equivalent, but cannot be introduced,
// changed or removed by a plan. In particular, no scope/creator/ownership metadata.
const extraFields={items:{actualPriceRecorded:{type:'checkbox'}},tasks:{dailyTask:{type:'checkbox'}},chores:{title:'家事名',category:'分類',interval:{type:'number',min:1,max:3650},mode:{type:'choice',options:['fixed','done']},nextDue:{type:'date'},active:{type:'checkbox'},assignee:'担当',notes:'メモ',url:'URL',restockNeeded:{type:'checkbox'}}};
const allowedOfferKeys=new Set(['id','recommended','points',...costFields.map(([k])=>k),...offerTextFields.map(([k])=>k)]);
const exactKeys=(value,keys)=>Object.keys(value).every(k=>keys.includes(k));
function validateChangeFields(kind,before,after,deleted){
 if(deleted)return; // exact original content is already required for trash moves.
 const known={...tables[kind].fields,...extraFields[kind]};
 const changed=[...new Set([...Object.keys(before??{}),...Object.keys(after)])].filter(k=>!equal(before?.[k],after[k]));
 for(const key of changed){
  if(key==='id'&&before===null)continue;
  // Legacy opaque candidate objects, photo blobs and chore history are not editable through this route.
  if(key==='history'&&kind==='chores'&&before===null&&Array.isArray(after.history)&&!after.history.length)continue;
  if(!Object.hasOwn(known,key)||['thumbnail','candidates','history'].includes(key))throw Error('整理計画から変更できない欄です：'+key);
  const value=after[key],spec=fieldSpec(known[key]);
  if(value===undefined)continue;
  if(value===null){if(spec.nullable===true)continue;throw Error('空欄の形式が無効です：'+key)}
  if(spec.type==='offers'){
   if(!Array.isArray(value)||value.some(o=>!obj(o)||Object.keys(o).some(k=>!allowedOfferKeys.has(k))))throw Error('購入候補に未対応の欄があります。');
  }else if(spec.type==='number'){
   if(!Number.isSafeInteger(value)||value<(spec.min??0)||value>(spec.max??1_000_000_000))throw Error('数値の範囲が無効です：'+key);
  }else if(spec.type==='checkbox'){
   if(typeof value!=='boolean')throw Error('真偽値の形式が無効です：'+key);
  }else if(typeof value!=='string'||spec.type==='choice'&&value!==''&&!spec.options.includes(value)||spec.type==='date'&&value!==''&&!validDay(value)||key==='url'&&value!==''&&!safeUrl(value)){
   throw Error('入力形式が無効です：'+key);
  }
 }
 const title=after[tables[kind].title];if(typeof title!=='string'||!title.trim())throw Error('名称を入力してください。');
}
export function cleanupPlanChanges(root,rows){
 if(!obj(root)||!exactKeys(root,['type','version','operations'])||root.type!==cleanupPlanType||root.version!==1||!Array.isArray(root.operations)||!root.operations.length||root.operations.length>100||sizeOf(JSON.stringify(root))>IMPORT_BYTES)throw Error('整理計画はv1・1〜100件・5MB以内で指定してください。');
 const current=new Map(rows.map(r=>[r.key,r])),seen=new Set(),changes=[],entries=[],alreadyApplied=[],conflicts=[];
 for(const op of root.operations){
  if(!obj(op)||!exactKeys(op,['kind','before','after','deleted','reason'])||!Object.hasOwn(tables,op.kind)||!obj(op.after)||!(op.before===null||obj(op.before))||typeof op.deleted!=='boolean'||typeof op.reason!=='string'||!op.reason.trim()||op.reason.length>500)throw Error('整理計画の項目形式を確認してください。');
  const {kind,before,after,deleted,reason}=op,key=recordKey(kind,after.id),title=tables[kind].title;
  if(seen.has(key)||before!==null&&before.id!==after.id||before===null&&deleted||deleted&&!equal(before,after)||protectedData(kind,before)||protectedData(kind,after))throw Error('同じID・削除内容・連携済み項目・改善要望を確認してください。');
  validateChangeFields(kind,before,after,deleted);seen.add(key);pack({kind,data:after,deleted});if(before!==null)pack({kind,data:before});
  const existing=current.get(key);
  const label=tables[kind].label+'：'+(before?.[title]||after[title]||'無題');
  if(before!==null&&!deleted&&equal(before,after))throw Error('変更のない項目が含まれています。');
  const validRevision=existing&&Number.isSafeInteger(existing.revision)&&existing.revision>=1;
  // Only an exact match of the intended final content AND trash state is a no-op.
  // Never silently merge edits, restore trash, or overwrite a colliding ID.
  if(validRevision&&existing.deleted===deleted&&equal(existing.data,after)){alreadyApplied.push({key,label});continue}
  if(before===null?Boolean(existing):!validRevision||existing.deleted||!equal(existing.data,before)){conflicts.push(label);continue}
  changes.push({record:{kind,data:after,deleted},revision:existing?.revision??0});
  entries.push({key,label,action:deleted?'ゴミ箱':before===null?'追加':'修正',reason,fields:before===null||deleted?[]:[...new Set([...Object.keys(before),...Object.keys(after)])].filter(k=>!equal(before[k],after[k])).map(k=>tables[kind].fields[k]?.label??(typeof tables[kind].fields[k]==='string'?tables[kind].fields[k]:k))});
 }
 if(conflicts.length)throw Error('バックアップ取得後に変更された項目、または既存IDがあります。全件を中止しました。対象：'+conflicts.join('、'));
 return {changes,entries,alreadyApplied};
}
