// Experimental: no production UI or persistence changes.
import {formatPurchaseHandoff} from '../src/purchase-transfer.js';
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
const field='ledgerReceiptV2';
const keys=['version','currency','date','store','receiptTotal','category','receiptId'];
function payload(item,date,store,category){
 const text=formatPurchaseHandoff(item,date,store,category);
 return {...JSON.parse(text.split('\n')[2].slice('NewLife purchase v1 '.length)),version:2};
}
function validateSaved(value){
 if(!value||typeof value!=='object'||Array.isArray(value)||Object.keys(value).length!==keys.length||!keys.every(k=>Object.hasOwn(value,k))||value.version!==2||value.currency!=='JPY'||typeof value.receiptId!=='string'||!uuid.test(value.receiptId))throw Error('保存済み会計ID・形式を確認してください。');
 // Reuse v1 constraints without reading or changing the actual item.
 const p=payload({status:'購入済み',actualPrice:value.receiptTotal},value.date,value.store,value.category);
 if(p.store!==value.store)throw Error('保存済み店舗名を確認してください。');
 return {...p,receiptId:value.receiptId};
}
export function inspectPurchaseReceipt(item){
 if(!Object.hasOwn(item,field))return {state:'unconfirmed'};
 try{
  const saved=validateSaved(item[field]);
  const current=payload(item,saved.date,saved.store,saved.category);
  return current.receiptTotal===saved.receiptTotal?{state:'confirmed',receipt:saved}:{state:'review'};
 }catch{return {state:'review'}}
}
// Call only after explicit user confirmation. Persistence must use the current item revision.
export function confirmPurchaseReceipt(item,date,store,category,createId=()=>globalThis.crypto.randomUUID()){
 const current=payload(item,date,store,category);
 if(Object.hasOwn(item,field)){
  const saved=validateSaved(item[field]);
  if(!keys.filter(k=>k!=='receiptId').every(k=>current[k]===saved[k]))throw Error('会計内容が変更されています。新しいIDを自動発行しません。');
  return item;
 }
 const receiptId=createId();
 if(typeof receiptId!=='string'||!uuid.test(receiptId))throw Error('会計IDの生成に失敗しました。');
 return {...item,[field]:{...current,receiptId}};
}
export function copyConfirmedPurchaseReceipt(item){
 const result=inspectPurchaseReceipt(item);
 if(result.state!=='confirmed')throw Error('確定済み会計を確認してください。');
 const p=result.receipt;
 return p.date+'\n合計 '+p.receiptTotal+'円\nNewLife purchase v2 '+JSON.stringify(p);
}
