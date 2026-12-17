import test from 'node:test';
import assert from 'node:assert/strict';
import {parseScreenshot,extractPriceHints} from '../src/screenshot-intake.js';
import {spatialPriceHints} from '../src/ocr-spatial-price.js';
import {parseBulkScreenshot} from '../src/bulk-screenshot.js';

test('注文全体の支払金額を個別商品の価格に誤認しない',()=>{
 const totals=['支払総額\n税込価格\n¥1,280','支払金額\n税込価格\n¥1,280','支払金額：￥1,280','お支払い金額（税込）\n￥1,280','支 払 合 計 金 額\n税 込 価 格\n￥1,280'];
 for(const total of totals)for(const sale of [null,980]){
  const input='商品名：架空の棚\n'+(sale===null?'':'販売価格 ¥980\n')+total;
  assert.equal(parseScreenshot('items',input).price,sale,input);
  assert.deepEqual(extractPriceHints(input).map(h=>h.amount),sale===null?[]:[sale],input);
 }
});

test('並列の商品で支払金額の列を除外し、隣の販売価格は残す',()=>{
 const line=(text,x,y)=>({text,bbox:{x0:x,x1:x+100,y0:y,y1:y+12}});
 const candidates=['架空A','架空B'].map(name=>({kind:'items',data:{name}}));
 for(const total of ['支払金額','お支払い金額','支払合計金額','支払総額']){
  const lines=[line('商品名:架空A',0,0),line('商品名:架空B',140,0),line(total,0,18),
   line('税込価格',0,36),line('¥1,280',0,54),line('販売価格 ¥980',140,54)];
  assert.deepEqual(spatialPriceHints(candidates,lines),[{index:1,amount:980,uncertain:true}],total);
 }
});

test('商品コード付き通販ページで注文全体の支払額を商品価格にしない',()=>{
 const page='冷蔵庫 RT-125\n商品コード 1234567890123\n';
 const total='支払金額\n税込価格\n59,800円';
 for(const sale of [null,49800]){
  const raw=page+(sale===null?'':sale.toLocaleString('en-US')+'円\n')+total;
  assert.equal(parseScreenshot('items',raw).price,sale);
  assert.equal(parseBulkScreenshot(raw).candidates[0].data.price,sale);
 }
});
