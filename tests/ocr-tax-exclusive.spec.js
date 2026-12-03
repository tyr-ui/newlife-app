import { expect, test } from '@playwright/test';
import { extractPriceHints, parseScreenshot } from '../src/screenshot-intake.js';

test('税別・本体の金額を商品価格や金額候補に使わない',()=>{
  for(const label of ['税 別','税 抜','税 抜 き 価 格','本 体 価 格','税別金額:']){
    const raw='商品名: 架空冷蔵庫\n'+label+'\n19,990円';
    expect(parseScreenshot('items',raw).price).toBeNull();
    expect(extractPriceHints(raw)).toEqual([]);
    expect(extractPriceHints(raw,{priceOnly:true})).toEqual([]);
  }
  const raw='商品名: 架空冷蔵庫\n税別\n価格: 19,990円';
  expect(parseScreenshot('items',raw).price).toBeNull();
  expect(extractPriceHints(raw)).toEqual([]);
});

test('税別と併記の明示された税込金額だけは保持する',()=>{
  const raw='商品名: 架空冷蔵庫\n税 別\n19,990円\n税込価格: 21,989円';
  expect(parseScreenshot('items',raw).price).toBe(21989);
  expect(extractPriceHints(raw).map(x=>x.amount)).toEqual([21989]);
  const separate='商品名: 架空冷蔵庫\n税別\n税込金額: 21,989円';
  expect(parseScreenshot('items',separate).price).toBe(21989);
  expect(extractPriceHints(separate).map(x=>x.amount)).toEqual([21989]);
});
