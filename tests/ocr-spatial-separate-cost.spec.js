import {expect,test} from '@playwright/test';
import {spatialPriceHints} from '../src/ocr-spatial-price.js';
import {extractPriceHints,parseScreenshot,parseRetailProduct} from '../src/screenshot-intake.js';

const candidates=['架空照明','架空冷蔵庫'].map(name=>({kind:'items',data:{name,price:null}}));
const line=(text,x,y)=>({text,bbox:{x0:x,y0:y,x1:x+80,y1:y+9}});
const at=(context,label,x=0)=>[
 line('架空照明',0,0),line('架空冷蔵庫',150,0),
 ...(context?[line(context,x,13)]:[]),line(label,0,25),line('22,000円',0,37)
];
const expected=[{index:0,amount:22000,uncertain:true}];
test('別行の価格ラベルから別費用を商品価格として提案しない',()=>{
 for(const [context,label] of [['設 置 費','税込価格'],['手数料','販売価格'],['送料','価格'],['税 別','販売価格']])
  expect(spatialPriceHints(candidates,at(context,label)),context).toEqual([]);
});
test('明示税込と別列の費用は正しい商品に残す',()=>{
 expect(spatialPriceHints(candidates,at('税別価格','税込価格'))).toEqual(expected);
 expect(spatialPriceHints(candidates,at('手数料','販売価格',150))).toEqual(expected);
 expect(spatialPriceHints(candidates,at('','価格'))).toEqual(expected);
});

test('メーカー希望小売価格を販売価格に混ぜず、販売額がなければ推測しない',()=>{
 for(const list of [
  'メーカー希望小売価格: 12,980円',
  'メーカー 希望 小売 価格\n12,980円',
  '希望小売価格（税込）\n税込価格\n12,980円',
 ]){
  const sale='販売価格\n9,990円';
  for(const prices of [list+'\n'+sale,sale+'\n'+list]){
   const text='商品名: 架空冷蔵庫\n'+prices;
   expect(parseScreenshot('items',text).price,text).toBe(9990);
   expect(parseRetailProduct('架空冷蔵庫\n商品コード: 12345678\n'+prices)?.price,text).toBe(9990);
   for(const priceOnly of [true,false])expect(extractPriceHints(text,{priceOnly}).map(h=>h.amount),text).toEqual([9990]);
  }
  expect(parseScreenshot('items',list).price,list).toBeNull();
  expect(extractPriceHints(list,{priceOnly:true}),list).toEqual([]);
 }
 expect(extractPriceHints('12,980円',{priceOnly:true}).map(h=>h.amount)).toEqual([12980]);
});
test('希望小売価格に近い金額だけを除外し、別列や明示販売額は残す',()=>{
 expect(spatialPriceHints(candidates,at('メーカー 希望 小売 価格','税込価格'))).toEqual([]);
 expect(spatialPriceHints(candidates,at('メーカー希望小売価格','税込価格',150))).toEqual(expected);
 expect(spatialPriceHints(candidates,at('メーカー希望小売価格','販売価格'))).toEqual(expected);
});
