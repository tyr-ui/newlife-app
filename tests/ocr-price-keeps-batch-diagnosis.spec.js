import { test, expect } from '@playwright/test';
import { syntheticJapanesePng } from './ocr-fixture.js';

test('追加の金額画像を読んでも未処理の商品画像と失敗理由を保持する',async({page})=>{
 await page.setViewportSize({width:320,height:568});
 await page.route('**/ocr/tesseract.min.js',route=>route.fulfill({
  contentType:'application/javascript; charset=utf-8',
  body:`window.mockOcrCalls=0;window.Tesseract={createWorker:async()=>({setParameters:async()=>{},recognize:async()=>{
    const count=++window.mockOcrCalls;
    if(count===1)throw Error('Fixture batch image read failed');
    if(count===3)throw Error('Fixture price image read failed');
    return {data:{text:'12,980円'}};
  },terminate:async()=>{}})};`,
 }));
 await page.goto('/?demo=1&ui=legacy');
 await page.getByRole('button',{name:'画像からまとめて登録',exact:true}).click();
 const dialog=page.getByRole('dialog',{name:'画像からまとめて登録'});
 await dialog.getByLabel('一括認識テキスト（貼り付け可）').fill('商品名: 架空収納箱\n型番: BOX-101');
 await dialog.getByRole('button',{name:'候補を抽出する'}).click();
 const candidate=dialog.locator('article.bulk-candidate');
 await expect(candidate).toHaveCount(1);
 const image=name=>({name,mimeType:'image/png',buffer:Buffer.from(syntheticJapanesePng,'base64')});
 await dialog.getByLabel('まとめて読み取る画像',{exact:true}).setInputFiles(image('batch.png'));
 const retry=dialog.getByRole('button',{name:'読み取れなかった1枚を再試行'});
 const reason=dialog.getByRole('alert').filter({hasText:'Fixture batch image read failed'});
 await expect(retry).toBeVisible();
 await expect(reason).toBeVisible();

 await dialog.getByLabel('金額部分だけの追加画像（商品候補は保持）',{exact:true}).setInputFiles(image('price.png'));
 await expect(dialog.getByRole('button',{name:'12,980円を使う'})).toBeVisible();
 await expect(retry).toBeVisible();
 await expect(reason).toBeVisible();
 await expect(candidate).toContainText('架空収納箱');
 expect(await page.evaluate(()=>window.mockOcrCalls)).toBe(2);

 await dialog.getByLabel('金額部分だけの追加画像（商品候補は保持）',{exact:true}).setInputFiles(image('second-price.png'));
 const priceReason=dialog.getByRole('alert').filter({hasText:'Fixture price image read failed'});
 await expect(priceReason).toBeVisible();
 await expect(reason).toBeVisible();
 page.once('dialog',prompt=>prompt.accept());
 await dialog.getByRole('button',{name:'再試行待ちの1枚を破棄'}).click();
 await expect(reason).toHaveCount(0);
 await expect(priceReason).toBeVisible();
 await expect(retry).toHaveCount(0);
 await expect(dialog.getByRole('button',{name:'12,980円を使う'})).toBeVisible();
});

test('金額画像を破棄すると同じ理由でも商品画像の失敗だけを表示する',async({page})=>{
 await page.setViewportSize({width:320,height:568});
 await page.route('**/ocr/tesseract.min.js',route=>route.fulfill({
  contentType:'application/javascript; charset=utf-8',
  body:`window.mockOcrCalls=0;window.Tesseract={createWorker:async()=>({setParameters:async()=>{},recognize:async()=>{
    ++window.mockOcrCalls;
    throw Error('Fixture common image failure');
  },terminate:async()=>{}})};`,
 }));
 await page.goto('/?demo=1&ui=legacy');
 await page.getByRole('button',{name:'画像からまとめて登録',exact:true}).click();
 const dialog=page.getByRole('dialog',{name:'画像からまとめて登録'});
 await dialog.getByLabel('一括認識テキスト（貼り付け可）').fill('商品名: 架空収納箱');
 await dialog.getByRole('button',{name:'候補を抽出する'}).click();
 const candidate=dialog.locator('article.bulk-candidate');
 await expect(candidate).toHaveCount(1);
 const sample={name:'fixture.png',mimeType:'image/png',buffer:Buffer.from(syntheticJapanesePng,'base64')};
 await dialog.getByLabel('まとめて読み取る画像',{exact:true}).setInputFiles(sample);
 const batchRetry=dialog.getByRole('button',{name:'読み取れなかった1枚を再試行'});
 await expect(batchRetry).toBeVisible();
 await dialog.getByLabel('金額部分だけの追加画像（商品候補は保持）',{exact:true}).setInputFiles(sample);
 const priceRetry=dialog.getByRole('button',{name:'同じ金額画像で再試行'});
 await expect(priceRetry).toBeVisible();
 const alert=dialog.getByRole('alert').filter({hasText:'Fixture common image failure'});
 await expect(alert).toContainText('まとめて選んだ画像');
 await expect(alert).toContainText('追加の金額画像');
 page.once('dialog',prompt=>prompt.accept());
 await dialog.getByRole('button',{name:'再試行待ちの金額画像を破棄'}).click();
 await expect(priceRetry).toHaveCount(0);
 await expect(batchRetry).toBeVisible();
 await expect(alert).toContainText('まとめて選んだ画像');
 await expect(alert).not.toContainText('追加の金額画像');
 await expect(candidate).toContainText('架空収納箱');
 expect(await page.evaluate(()=>window.mockOcrCalls)).toBe(2);
});
