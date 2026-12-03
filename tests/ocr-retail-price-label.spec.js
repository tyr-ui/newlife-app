import {expect,test} from '@playwright/test';
import {parseScreenshot} from '../src/screenshot-intake.js';

const raw="架空冷蔵庫 FQ-123\n商品コード: 12345678901\n";
test('商品コードで分類した商品も明示された税込・販売価格を候補にする',()=>{
 for(const price of ['税込価格: 22,000円','税込金額: 22000','販売価格 22,000円','税 別\n20,000円\n税込価格: 22,000円']){
  const product=parseScreenshot('items',raw+price);
  expect(product.product).toBe('架空冷蔵庫 FQ-123');
  expect(product.price).toBe(22000);
 }
});
test('税別・別費用・競合価格は商品コードがあっても採用しない',()=>{
 for(const price of ['税別\n価格: 20,000円','税込価格: 22,000円\n販売価格: 23,000円','送料\n税込金額: 800円']){
  expect(parseScreenshot('items',raw+price).price).toBeNull();
 }
});
