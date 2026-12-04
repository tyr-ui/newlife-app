import assert from 'node:assert/strict';
import {test} from 'node:test';
import {canHandoff,formatPurchaseHandoff} from '../src/purchase-transfer.js';
const item={id:'secret-item-id',name:'非共有商品名',owner:'非共有所有者',notes:'非共有メモ',status:'受取済み',actualPrice:36000,estimatedPrice:40000,store:'架空店'};
test('購入情報は実額・支払日・店舗・費目だけ渡す',()=>{
 const text=formatPurchaseHandoff(item,'2026-12-02',' 架空店 ','furniture');
 assert.equal(text,'2026-12-02\n合計 36000円\nNewLife purchase v1 {"version":1,"currency":"JPY","date":"2026-12-02","store":"架空店","receiptTotal":36000,"category":"furniture"}');
 for(const key of ['secret-item-id','非共有','40000'])assert.equal(text.includes(key),false);
});
test('見送り、対象外、所有のみ、未購入、無料、仮予算を拒否する',()=>{
 for(const x of [{...item,status:'見送り'},{...item,purchasePlanned:false},{...item,status:'所有'},{...item,status:'検討中'},{...item,actualPrice:0,actualPriceRecorded:true},{...item,actualPrice:null},{...item,actualPrice:-10}])assert.equal(canHandoff(x),false);
 assert.throws(()=>formatPurchaseHandoff(item,'2026-02-30','架空店','furniture'));
 assert.throws(()=>formatPurchaseHandoff(item,'2026-12-02','架空\n店','furniture'));
 assert.throws(()=>formatPurchaseHandoff(item,'2026-12-02','架空店','food'));
});

import {confirmPurchaseReceipt,inspectPurchaseReceipt,copyConfirmedPurchaseReceipt} from '../experiments/purchase-receipt-v2.js';
import {pack,unpack,backupFiles,parseImport} from '../src/model.js';
const sampleId='12345678-1234-4123-8123-123456789abc';
test('実験v2: 明示確認で会計ID発行、再確認と再コピーでは再発行しない',()=>{
 let calls=0;
 const make=()=>{calls++;return sampleId};
 assert.equal(inspectPurchaseReceipt(item).state,'unconfirmed');
 assert.throws(()=>copyConfirmedPurchaseReceipt(item));
 const saved=confirmPurchaseReceipt(item,'2026-12-02',' 架空店 ','furniture',make);
 assert.equal(calls,1);
 assert.equal(inspectPurchaseReceipt(item).state,'unconfirmed');
 assert.equal(inspectPurchaseReceipt(saved).state,'confirmed');
 assert.equal(confirmPurchaseReceipt(saved,'2026-12-02','架空店','furniture',make),saved);
 assert.equal(calls,1);
 const text=copyConfirmedPurchaseReceipt(saved);
 assert.equal(text,'2026-12-02\n合計 36000円\nNewLife purchase v2 {"version":2,"currency":"JPY","date":"2026-12-02","store":"架空店","receiptTotal":36000,"category":"furniture","receiptId":"'+sampleId+'"}');
 for(const secret of ['secret-item-id','非共有','40000'])assert.equal(text.includes(secret),false);
 const second=confirmPurchaseReceipt({...item,id:'another'},'2026-12-02','架空店','furniture',()=>sampleId.slice(0,-1)+'d');
 assert.notEqual(copyConfirmedPurchaseReceipt(second),text);
});
test('実験v2: 保存・バックアップ・ゴミ箱の往復で会計IDを維持',()=>{
 const saved=confirmPurchaseReceipt(item,'2026-12-02','架空店','furniture',()=>sampleId);
 const record={kind:'items',data:saved};
 const packed=pack(record);
 assert.deepEqual(unpack(packed.key,{...packed,revision:1}).data,saved);
 for(const deleted of [false,true]){
  const restored=backupFiles([{...record,deleted}]).flatMap(parseImport)[0];
  assert.deepEqual(restored.data,saved);
  assert.equal(Boolean(restored.deleted),deleted);
  assert.equal(copyConfirmedPurchaseReceipt(restored.data),copyConfirmedPurchaseReceipt(saved));
 }
});
test('実験v2: 金額・状態の変化や不正保存値でコピーを停止、IDを再発行しない',()=>{
 const saved=confirmPurchaseReceipt(item,'2026-12-02','架空店','furniture',()=>sampleId);
 const fail=()=>{throw Error('must not generate')};
 for(const changed of [{...saved,actualPrice:37000},{...saved,status:'見送り'},{...saved,ledgerReceiptV2:null},{...saved,ledgerReceiptV2:{...saved.ledgerReceiptV2,receiptId:'invalid'}}]){
  assert.equal(inspectPurchaseReceipt(changed).state,'review');
  assert.throws(()=>copyConfirmedPurchaseReceipt(changed));
  assert.throws(()=>confirmPurchaseReceipt(changed,'2026-12-02','架空店','furniture',fail));
 }
 assert.throws(()=>confirmPurchaseReceipt(saved,'2026-12-03','架空店','furniture',fail),/変更/);
 assert.throws(()=>confirmPurchaseReceipt(saved,'2026-12-02','別店舗','furniture',fail),/変更/);
 assert.throws(()=>confirmPurchaseReceipt(item,'2026-12-02','架空店','furniture',()=> 'invalid'));
});
