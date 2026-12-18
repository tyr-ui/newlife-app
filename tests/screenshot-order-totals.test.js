import test from 'node:test';
import assert from 'node:assert/strict';
import {parseScreenshot,extractPriceHints} from '../src/screenshot-intake.js';
import {spatialPriceHints} from '../src/ocr-spatial-price.js';
import {parseBulkScreenshot} from '../src/bulk-screenshot.js';

test('注文全体の支払金額を個別商品の価格に誤認しない',()=>{
 const totals=['支払総額\n税込価格\n¥1,280','支払金額\n税込価格\n¥1,280','支払金額：￥1,280','お支払い金額（税込）\n￥1,280','支 払 合 計 金 額\n税 込 価 格\n￥1,280','支払額\n税込価格\n¥1,280','お支払い額\n税込価格\n¥1,280','支払合計額\n税込価格\n¥1,280','お支払い合計額（税込）：￥1,280'];
 for(const total of totals)for(const sale of [null,980]){
  const input='商品名：架空の棚\n'+(sale===null?'':'販売価格 ¥980\n')+total;
  assert.equal(parseScreenshot('items',input).price,sale,input);
  assert.deepEqual(extractPriceHints(input).map(h=>h.amount),sale===null?[]:[sale],input);
 }
});

test('並列の商品で支払金額の列を除外し、隣の販売価格は残す',()=>{
 const line=(text,x,y)=>({text,bbox:{x0:x,x1:x+100,y0:y,y1:y+12}});
 const candidates=['架空A','架空B'].map(name=>({kind:'items',data:{name}}));
 for(const total of ['支払金額','お支払い金額','支払合計金額','支払総額','支払額','お支払い額','支払合計額','お支払い合計額']){
  const lines=[line('商品名:架空A',0,0),line('商品名:架空B',140,0),line(total,0,18),
   line('税込価格',0,36),line('¥1,280',0,54),line('販売価格 ¥980',140,54)];
  assert.deepEqual(spatialPriceHints(candidates,lines),[{index:1,amount:980,uncertain:true}],total);
 }
});

test('商品コード付き通販ページで注文全体の支払額を商品価格にしない',()=>{
 const page='冷蔵庫 RT-125\n商品コード 1234567890123\n';
 for(const label of ['支払金額','お支払い額','支払合計額'])for(const sale of [null,49800]){
  const total=label+'\n税込価格\n59,800円';
  const raw=page+(sale===null?'':sale.toLocaleString('en-US')+'円\n')+total;
  assert.equal(parseScreenshot('items',raw).price,sale);
  assert.equal(parseBulkScreenshot(raw).candidates[0].data.price,sale);
 }
});

test('今回のお支払い額と請求額も買い物全体の金額として価格候補に混ぜない',()=>{
 for(const basket of ['今回のお支払い額\n税込価格\n￥1,280','今回のお支払総額（税込）：￥1,280','ご請求額 ¥1,280','ご請求金額\n税込価格\n￥1,280'])for(const sale of [null,980]){
  const input='商品名：架空の棚\n'+basket+(sale===null?'':'\n販売価格 ¥980');
  assert.equal(parseScreenshot('items',input).price,sale,input);
  assert.deepEqual(extractPriceHints(input).map(h=>h.amount),sale===null?[]:[sale],input);
 }
 const product='商品名：架空の棚\n請求書対応モデル\n税込価格\n￥980';
 assert.equal(parseScreenshot('items',product).price,980);
 assert.deepEqual(extractPriceHints(product).map(h=>h.amount),[980]);
});

test('注文合計ラベルと金額の間に税内訳があっても商品価格に混ぜない',()=>{
 const total='お支払い合計額\nうち消費税 ¥116\n¥1,280';
 const item='商品名：架空の棚\n';
 for(const sale of ['', '\n販売価格 ¥980']){
  const expected=sale?980:null;
  assert.equal(parseScreenshot('items',item+total+sale).price,expected);
  assert.deepEqual(extractPriceHints(item+total+sale).map(x=>x.amount),sale?[980]:[]);
 }
 const withAnotherProduct='商品名：架空の照明\n¥980';
 assert.deepEqual(extractPriceHints(item+total+'\n'+withAnotherProduct).map(x=>x.amount),[980]);
 const line=(text,x,y)=>({text,bbox:{x0:x,x1:x+100,y0:y,y1:y+12}});
 const candidates=['架空A','架空B'].map(name=>({kind:'items',data:{name}}));
 const lines=[line('商品名:架空A',0,0),line('商品名:架空B',140,0),line('お支払い合計額',0,18),
  line('うち消費税 ¥116',0,36),line('¥1,280',0,54),line('販売価格 ¥980',140,54)];
 assert.deepEqual(spatialPriceHints(candidates,lines),[{index:1,amount:980,uncertain:true}]);
});

test('税内訳直後の通貨記号脱落・税込注記・区切り誤読でも注文合計を除外する',()=>{
 const line=(text,x,y)=>({text,bbox:{x0:x,x1:x+100,y0:y,y1:y+12}});
 const candidates=['架空A','架空B'].map(name=>({kind:'items',data:{name}}));
 for(const detail of ['うち消費税 ¥116','うち消費税 ¥116円','うち消費税116円','内消費税額：116','うち消費税：116円']){
  for(const amount of ['¥1,280','1,280','1.280','1,280円(税込)','¥1,280円','1280','1280円']){
   const total=['お支払い合計額',detail,amount].join('\n');
   for(const sale of [null,980]){
    const raw=['商品名：架空の棚',total,sale===null?'':'販売価格 ¥980'].filter(Boolean).join('\n');
    assert.equal(parseScreenshot('items',raw).price,sale,raw);
    for(const priceOnly of [false,true])assert.deepEqual(extractPriceHints(raw,{priceOnly}).map(x=>x.amount),sale===null?[]:[sale],raw);
    const retail=['冷蔵庫 RT-125','商品コード 1234567890123',sale===null?'':'980円',total].filter(Boolean).join('\n');
    assert.equal(parseScreenshot('items',retail).price,sale,retail);
   }
   const rows=[line('商品名:架空A',0,0),line('商品名:架空B',140,0),line('お支払い合計額',0,18),
    line(detail,0,36),line(amount,0,54),line('販売価格 ¥980',140,54)];
   assert.deepEqual(spatialPriceHints(candidates,rows),[{index:1,amount:980,uncertain:true}],total);
  }
 }
 const nextProduct='商品名：架空の棚\nお支払い合計額\nうち消費税 ¥116\n1,280\n商品名：架空の照明\n¥980';
 assert.deepEqual(extractPriceHints(nextProduct).map(x=>x.amount),[980]);
 const explicitSale='商品名：架空の棚\nお支払い合計額\nうち消費税 ¥116\n販売価格 ¥980';
 assert.deepEqual(extractPriceHints(explicitSale).map(x=>x.amount),[980]);
});
