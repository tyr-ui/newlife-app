import {expect,test} from '@playwright/test';
import {parseScreenshot} from '../src/screenshot-intake.js';

const base="架空冷蔵庫 FQ-123\n商品コード: 12345678901\n";
test('商品コードのあるOCRで、別行になった税込・販売価格を保持する',()=>{
 for(const raw of ["税込価格\n22000","販 売 価 格：\n22,000","税別\n20000\n税込金額\n22,000","税 別\n税込価格\n22,000"]){
  expect(parseScreenshot('items',base+raw).price,raw).toBe(22000);
 }
});
test('金額だけの行・税別・金額競合・別料金は採用しない',()=>{
 for(const raw of ["22000","税別価格\n22,000","手数料\n販売価格\n22,000","設置料\n販売価格\n22,000円","税込価格\n22,000\n販売価格\n23,000","税込価格\n商品説明\n22000","税込価格\n22,00"]){
  expect(parseScreenshot('items',base+raw).price,raw).toBeNull();
 }
});
