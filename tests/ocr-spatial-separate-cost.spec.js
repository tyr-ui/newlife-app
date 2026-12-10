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

test('税込・税別の注記がある通常価格や参考価格は商品価格にしない',()=>{
 for(const label of ['通常価格（税込）','参 考 価 格 (税抜)','メーカー希望小売価格（税別）']){
  for(const prior of [label+'\n12,980円',label+'\n税込価格\n12,980円',label+': 12,980円']){
   const direct='商品名: 架空冷蔵庫\n'+prior;
   const retail='架空冷蔵庫\n商品コード: 12345678\n'+prior;
   expect(parseScreenshot('items',direct).price,prior).toBeNull();
   expect(parseRetailProduct(retail)?.price,prior).toBeNull();
   expect(extractPriceHints(direct,{priceOnly:true}),prior).toEqual([]);
   const sale='\n販売価格\n9,990円';
   expect(parseScreenshot('items',direct+sale).price,prior).toBe(9990);
   expect(parseRetailProduct(retail+sale)?.price,prior).toBe(9990);
   expect(extractPriceHints(direct+sale,{priceOnly:true}).map(h=>h.amount),prior).toEqual([9990]);
  }
  expect(spatialPriceHints(candidates,at(label,'税込価格')),label).toEqual([]);
  expect(spatialPriceHints(candidates,at(label,'販売価格')),label).toEqual(expected);
  expect(spatialPriceHints(candidates,at(label,'税込価格',150)),label).toEqual(expected);
 }
});

test('一括取り込みに参考価格しかなければ、購入候補の価格は未認識と表示する',async({page})=>{
 await page.goto('/tests/ocr-bulk-append-selection-fixture.html');
 const dialog=page.getByRole('dialog',{name:'画像からまとめて登録'});
 await dialog.getByLabel('一括認識テキスト（貼り付け可）').fill([
  '商品名: 架空冷蔵庫\n通常価格（税込）\n税込価格\n12,980円',
  '商品名: 架空照明\n参考価格（税込）\n8,980円\n販売価格\n6,990円',
 ].join('\n\n'));
 await dialog.getByRole('button',{name:'候補を抽出する'}).click();
 const noPrice=dialog.locator('article.bulk-candidate').filter({hasText:'架空冷蔵庫'});
 const hasPrice=dialog.locator('article.bulk-candidate').filter({hasText:'架空照明'});
 await expect(noPrice.getByText(/価格未認識/)).toBeVisible({timeout:2500});
 await expect(noPrice.locator('.bulk-quick-price')).toHaveCount(0);
 await expect(hasPrice.locator('.bulk-quick-price')).toContainText('6,990円');
});
