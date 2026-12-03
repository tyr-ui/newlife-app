import {expect,test} from '@playwright/test';
import {spatialPriceHints} from '../src/ocr-spatial-price.js';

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
