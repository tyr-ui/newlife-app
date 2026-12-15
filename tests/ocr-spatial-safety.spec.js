import {expect,test} from '@playwright/test';
import {extractPriceHints} from '../src/screenshot-intake.js';
import {hasParallelProductHeadings,spatialPriceHints} from '../src/ocr-spatial-price.js';

const line=(text,x0,x1,y0,y1)=>({text,bbox:{x0,x1,y0,y1}});
const item=name=>({kind:'items',data:{name}});
const candidates=[item('架空冷蔵庫'),item('架空洗濯機')];
const headings=[line('商品名：架空冷蔵庫',0,100,0,20),line('商品名：架空洗濯機',150,250,0,20)];
const priceA=line('12,000円',20,82,80,100);
const priceB=line('24,000円',165,230,80,100);
const both=[{index:0,amount:12000,uncertain:true},{index:1,amount:24000,uncertain:true}];

test('OCR座標で送料等の分割ラベルを除外し、別列の商品価格を保持する',()=>{
  expect(spatialPriceHints(candidates,[...headings,priceA,priceB])).toEqual(both);
  for(const label of ['送 料','設　置　費','ポ イ ン ト','小 計']){
    expect(spatialPriceHints(candidates,[...headings,line(label,20,95,55,75),priceA,priceB])).toEqual(both.slice(1));
  }
});

test('未分類の明示見出しを飛び越えて価格を先の商品に結び付けない',()=>{
  // An intermediate unrelated line cannot hide this unclassified heading.
  const missed=line('商 品 名 ： 架空電子レンジ',0,100,32,48);
  const unrelated=line('白色・標準モデル',12,98,54,70);
  expect(spatialPriceHints(candidates,[...headings,unrelated,priceA,priceB])).toEqual(both);
  expect(spatialPriceHints(candidates,[...headings,missed,unrelated,priceA,priceB])).toEqual(both.slice(1));
  const outside=line('製品名：架空エアコン',260,370,32,48);
  expect(spatialPriceHints(candidates,[...headings,outside,unrelated,priceA,priceB])).toEqual(both);
});


test('横並びの明示商品見出しのみを検出し、縦並び・不明・重複見出しには適用しない',()=>{
 const side=[line('商品名：架空冷蔵庫',0,100,0,20),line('商品名：架空洗濯機',150,250,2,22)];
 expect(hasParallelProductHeadings(candidates,side)).toBe(true);
 expect(hasParallelProductHeadings(candidates,[side[0],line('商品名：架空洗濯機',0,100,120,140)])).toBe(false);
 expect(hasParallelProductHeadings(candidates,[side[0],line('別の案内',150,250,2,22)])).toBe(false);
 expect(hasParallelProductHeadings(candidates,[...side,side[0]])).toBe(false);
 expect(hasParallelProductHeadings([...candidates,{kind:'contacts',data:{name:'窓口'}}],side)).toBe(false);
});

test('座標補完でも支払総額を商品価格にせず、隣の正規価格を残す',()=>{
 for(const labels of [
  [line('支払総額',20,95,55,75)],
  [line('支 払 総 額',20,95,35,51),line('価格',20,95,54,73)],
 ]){
  expect(spatialPriceHints(candidates,[...headings,...labels,priceA,priceB])).toEqual(both.slice(1));
 }
 expect(spatialPriceHints(candidates,[...headings,line('販売価格',20,95,55,75),priceA,priceB])).toEqual(both);
});

test('支払総額の直下の税込表示を価格にせず、次の商品と明示税込は残す',()=>{
 for(const raw of [
  '支払総額\n税込価格 12,000円',
  '支 払 総 額\n税込価格\n12,000円',
  'お支払い合計（税込）\n税込\n12,000円',
 ]){
  expect(extractPriceHints(raw)).toEqual([]);
  expect(extractPriceHints(raw+'\n商品名：架空照明\n販売価格 6,990円').map(v=>v.amount)).toEqual([6990]);
 }
 expect(extractPriceHints('税抜価格\n税込価格 12,000円').map(v=>v.amount)).toEqual([12000]);
 expect(spatialPriceHints(candidates,[...headings,line('お支払い合計（税込）',20,95,35,51),line('税込',20,95,54,73),priceA,priceB])).toEqual(both.slice(1));
});
