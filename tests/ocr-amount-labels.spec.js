import {expect,test} from '@playwright/test';
import {extractPriceHints,parseScreenshot} from '../src/screenshot-intake.js';
import {parseBulkScreenshot} from '../src/bulk-screenshot.js';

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

test('金額の後ろの月額・年額表示は注記付きでも一括価格と混ぜない',()=>{
  const source='商品名: 架空冷蔵庫\n型番: AB-123\n';
  const retail='架空冷蔵庫 AB-123\n商品コード: 12345678901\n';
  const sale='\n販売価格: 18,490円';
  for(const fee of ['税込価格: 2,480円／月（初月無料）','販売価格: 2,480円 / 月 ※契約時','販売価格: 2,480円（月額）','2,480円（年額）','税込価格: 2,480円（毎月）','2,480円（税込）（月額）','2,480円（年会費）','¥2,480／年（参考）','税込価格: 2,480円（1か月あたり）※参考']){
    expect(extractPriceHints(fee),fee).toEqual([]);
    expect(extractPriceHints(fee,{priceOnly:true}),fee).toEqual([]);
    expect(parseScreenshot('items',source+fee).price,fee).toBeNull();
    expect(parseScreenshot('items',retail+fee+sale).price,fee).toBe(18490);
    expect(parseBulkScreenshot(source+fee+sale,'items').candidates[0].data.price,fee).toBe(18490);
    expect(extractPriceHints(fee+sale,{priceOnly:true}).map(h=>h.amount),fee).toEqual([18490]);
  }
  for(const sale of ['18,490円','18,490円（税込）','18,490円（セール）','18,490円（年度末セール）','18,490円（月曜限定）']){
    expect(extractPriceHints(sale).map(h=>h.amount),sale).toEqual([18490]);
  }
});
