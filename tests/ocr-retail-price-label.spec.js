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

test('Webの貼り付けが1行になっても、色に続く円価格と送料を分ける',()=>{
 const prefix='架空冷蔵庫 QL-901 商品コード: 16273849506 ';
 const scenarios=[
   ['カラー グレー/ブラック 27,450円 数量を選択 送料 900円',27450],
   ['色: ホワイト 販売価格 31,250円 会員なら 45pt 受取方法 送料 1200円',31250],
   ['カラー レッド 送料 900円',null],
   ['カラー グレー 税抜価格 31,250円',null],
   ['カラー グレー 通常価格 31,250円',null],
   ['カラー グレー 31,250円 32,250円 送料 900円',null],
   ['カラー グレー 商品説明 31,250円',null],
   ['カラー 小計 31,250円',null],
   ['カラー 総額 31,250円',null],
   ['色: 黒/白 31,250円',31250],
 ];
 for(const [body,price] of scenarios){
  const product=parseScreenshot('items',prefix+body);
  expect(product.name).toBe('架空冷蔵庫 QL-901');
  expect(product.price,body).toBe(price);
  expect(product.shipping).toBeNull();
 }
});
