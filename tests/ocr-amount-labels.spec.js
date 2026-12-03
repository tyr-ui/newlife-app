import {expect,test} from '@playwright/test';
import {extractPriceHints,parseScreenshot} from '../src/screenshot-intake.js';

const product='商品名: 架空 冷蔵庫\n型番: AB-123\n備考: 説明の価格と送料は手動確認';

test('文字間が空いた送料や設置費を商品価格へ誤認せず別費用で保持',()=>{
  const text=product+'\n送 料\n2,750円\n設　置　費: 3,300円';
  const parsed=parseScreenshot('items',text);
  expect([parsed.price,parsed.shipping,parsed.fees]).toEqual([null,2750,3300]);
  expect(extractPriceHints(text).map(h=>h.amount)).toEqual([]);
  expect([parsed.name,parsed.product,parsed.notes]).toEqual(['架空 冷蔵庫','AB-123','説明の価格と送料は手動確認']);
  const withPrice=parseScreenshot('items',text+'\n税 込 価 格\n125,000 円');
  expect([withPrice.price,withPrice.shipping,withPrice.fees]).toEqual([125000,2750,3300]);
});

test('送料以外の価格・識別子・電話も、項目単独行に続く商品価格として誤認しない',()=>{
  for(const label of ['通 常 価 格','小 計','商 品 コ ー ド','電 話 番 号','型 番']){
    const text='商品名: 架空冷蔵庫\n'+label+'\n19,990円';
    expect(parseScreenshot('items',text).price).toBe(null);
    expect(parseScreenshot('items',text+'\n販売価格: 17,990円').price).toBe(17990);
  }
});
