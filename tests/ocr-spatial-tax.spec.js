import {expect,test} from '@playwright/test';
import {spatialPriceHints} from '../src/ocr-spatial-price.js';

const line=(text,x0,x1,y0,y1)=>({text,bbox:{x0,x1,y0,y1}});
const candidates=['架空冷蔵庫','架空洗濯機'].map(name=>({kind:'items',data:{name}}));
const headings=[line('商品名：架空冷蔵庫',0,100,0,20),line('商品名：架空洗濯機',150,250,0,20)];
const other=line('24,000円',165,230,80,100);
const otherHint={index:1,amount:24000,uncertain:true};
const amount=text=>line(text,20,82,80,100);
const label=text=>line(text,20,95,55,75);

test('座標OCRで税別の別行金額を候補にせず、別列の価格を保持する',()=>{
  for(const net of ['税 別','税　抜き 価 格','本 体 価 格：','税別金額']){
    expect(spatialPriceHints(candidates,[...headings,label(net),amount('12,000円'),other])).toEqual([otherHint]);
  }
});

test('座標OCRで明示された税込価格と金額は維持し、送料の直下は除外する',()=>{
  for(const gross of ['税込価格: 13,200円','税込金額: 13,200円']){
    expect(spatialPriceHints(candidates,[...headings,label('税別価格'),amount(gross),other]))
      .toEqual([{index:0,amount:13200,uncertain:true},otherHint]);
    expect(spatialPriceHints(candidates,[...headings,label('送料'),amount(gross),other])).toEqual([otherHint]);
  }
});
