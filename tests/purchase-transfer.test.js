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
