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

test('対応外の追加画像は以前の金額画像を置き換えず、再試行で選択エラーも解消する',async({page})=>{
 await page.setViewportSize({width:320,height:568});
 await page.route('**/ocr/tesseract.min.js',route=>route.fulfill({
  contentType:'application/javascript; charset=utf-8',
  body:`window.mockOcrCalls=0;window.Tesseract={createWorker:async()=>({setParameters:async()=>{},recognize:async()=>{
    if(++window.mockOcrCalls===1)throw Error('架空の一時エラー');
    return {data:{text:'12,980円'}};
  },terminate:async()=>{}})};`,
 }));
 await page.goto('/?demo=1&ui=legacy');
 await page.getByRole('button',{name:'画像からまとめて登録',exact:true}).click();
 const dialog=page.getByRole('dialog',{name:'画像からまとめて登録'});
 await dialog.getByLabel('一括認識テキスト（貼り付け可）').fill('商品名: 架空収納箱');
 await dialog.getByRole('button',{name:'候補を抽出する'}).click();
 const file=dialog.getByLabel('金額部分だけの追加画像（商品候補は保持）',{exact:true});
 await file.setInputFiles({name:'original.png',mimeType:'image/png',buffer:Buffer.from(syntheticJapanesePng,'base64')});
 const retry=dialog.getByRole('button',{name:'同じ金額画像で再試行'});
 const alert=dialog.getByRole('alert');
 await expect(retry).toBeVisible();
 const prompts=[];
 page.on('dialog',async prompt=>{prompts.push(prompt.message());await prompt.dismiss()});
 await file.setInputFiles({name:'unsupported.heic',mimeType:'image/heic',buffer:Buffer.from('fixture')});
 await expect(alert).toContainText('新しく選んだ金額画像：JPEG・PNG・WebP画像を選んでください');
 await expect(alert).toContainText('前の金額画像は再試行できます');
 await expect(alert).toContainText('架空の一時エラー');
 expect(prompts).toEqual([]);
 expect(await page.evaluate(()=>window.mockOcrCalls)).toBe(1);
 await retry.click();
 await expect(dialog.getByRole('button',{name:'12,980円を使う'})).toBeVisible();
 await expect(retry).toHaveCount(0);
 await expect(alert).toHaveCount(0);
 await expect(dialog.locator('article.bulk-candidate')).toContainText('架空収納箱');
 expect(await page.evaluate(()=>window.mockOcrCalls)).toBe(2);
});

test('金額が読み取れず画像を破棄しても買い物から手入力に切り替えられる',async({page})=>{
 await page.setViewportSize({width:320,height:568});
 await page.route('**/ocr/tesseract.min.js',route=>route.fulfill({
  contentType:'application/javascript; charset=utf-8',
  body:`window.Tesseract={createWorker:async()=>({setParameters:async()=>{},recognize:async()=>({data:{text:'価格不明'}}),terminate:async()=>{}})};`,
 }));
 await page.goto('/?demo=1&ui=legacy');
 await page.getByRole('navigation',{name:'主な画面'}).getByRole('button',{name:'買い物',exact:true}).click();
 await page.getByRole('button',{name:'画像からまとめて登録',exact:true}).click();
 const dialog=page.getByRole('dialog',{name:'画像からまとめて登録'});
 await dialog.getByLabel('一括認識テキスト（貼り付け可）').fill('商品名: 架空収納箱');
 await dialog.getByRole('button',{name:'候補を抽出する'}).click();
 const manual=dialog.getByRole('button',{name:'この商品の価格を手入力する'});
 await expect(manual).toHaveCount(0);
 const file=dialog.getByLabel('金額部分だけの追加画像（商品候補は保持）',{exact:true});
 await file.setInputFiles({name:'missing-price.png',mimeType:'image/png',buffer:Buffer.from(syntheticJapanesePng,'base64')});
 const reason=dialog.getByText('金額を判別できませんでした。商品候補は保持しています。',{exact:true});
 await expect(reason).toBeVisible();
 await expect(manual).toBeVisible();
 page.once('dialog',prompt=>prompt.accept());
 await dialog.getByRole('button',{name:'再試行待ちの金額画像を破棄'}).click();
 await expect(reason).toHaveCount(0);
 await dialog.getByRole('button',{name:'この商品の価格を手入力する'}).click({timeout:2500});
 const input=dialog.getByLabel('価格を直接入力（円）',{exact:true});
 await expect(input).toBeFocused();
 await input.fill('3190');
 await expect(input).toHaveValue('3190');
});

test('前の商品の金額画像を破棄しても、追加した別商品には手入力ショートカットが出ない',async({page})=>{
 await page.setViewportSize({width:320,height:568});
 await page.route('**/ocr/tesseract.min.js',route=>route.fulfill({
  contentType:'application/javascript; charset=utf-8',
  body:"window.Tesseract={createWorker:async()=>({setParameters:async()=>{},recognize:async()=>({data:{text:'価格不明'}}),terminate:async()=>{}})};",
 }));
 await page.goto('/?demo=1&ui=legacy');
 await page.getByRole('navigation',{name:'主な画面'}).getByRole('button',{name:'買い物',exact:true}).click();
 await page.getByRole('button',{name:'画像からまとめて登録',exact:true}).click();
 const dialog=page.getByRole('dialog',{name:'画像からまとめて登録'});
 await dialog.getByLabel('一括認識テキスト（貼り付け可）').fill('商品名: 架空収納箱');
 await dialog.getByRole('button',{name:'候補を抽出する'}).click();
 const file=dialog.getByLabel('金額部分だけの追加画像（商品候補は保持）',{exact:true});
 const manual=dialog.getByRole('button',{name:'この商品の価格を手入力する'});
 const sample={name:'fixture.png',mimeType:'image/png',buffer:Buffer.from(syntheticJapanesePng,'base64')};
 await file.setInputFiles(sample);
 await expect(manual).toBeVisible();
 page.once('dialog',prompt=>prompt.accept());
 await dialog.getByRole('button',{name:'再試行待ちの金額画像を破棄'}).click();
 await manual.click();
 await dialog.getByLabel('価格を直接入力（円）',{exact:true}).fill('3190');
 await dialog.getByText('別のページの文字を追加',{exact:true}).click();
 await dialog.getByLabel('追加するページの文字').fill('商品名: 架空キッチン棚');
 await dialog.getByRole('button',{name:'候補に追加する',exact:true}).click();
 await expect(dialog.locator('article.bulk-candidate')).toHaveCount(2);
 await expect(dialog.getByLabel('価格を直接入力（円）',{exact:true}).first()).toHaveValue('3190');
 await expect(manual).toHaveCount(0);
 await file.setInputFiles(sample);
 await expect(manual).toBeVisible();
 await manual.click();
 await expect(dialog.getByLabel('価格を直接入力（円）',{exact:true}).last()).toBeFocused();
});


test('金額画像の手入力導線は同じ候補の名称訂正で残り、除外して追加し直すと引き継がない',async({page})=>{
 await page.setViewportSize({width:320,height:568});
 await page.route('**/ocr/tesseract.min.js',route=>route.fulfill({
  contentType:'application/javascript; charset=utf-8',
  body:"window.Tesseract={createWorker:async()=>({setParameters:async()=>{},recognize:async()=>({data:{text:'価格不明'}}),terminate:async()=>{}})};",
 }));
 await page.goto('/?demo=1&ui=legacy');
 await page.getByRole('navigation',{name:'主な画面'}).getByRole('button',{name:'買い物',exact:true}).click();
 await page.getByRole('button',{name:'画像からまとめて登録',exact:true}).click();
 const dialog=page.getByRole('dialog',{name:'画像からまとめて登録'});
 await dialog.getByLabel('一括認識テキスト（貼り付け可）').fill('商品名: 架空収納箱\n型番: BOX-101');
 await dialog.getByRole('button',{name:'候補を抽出する'}).click();
 const sample={name:'fixture.png',mimeType:'image/png',buffer:Buffer.from(syntheticJapanesePng,'base64')};
 await dialog.getByLabel('金額部分だけの追加画像（商品候補は保持）',{exact:true}).setInputFiles(sample);
 const manual=dialog.getByRole('button',{name:'この商品の価格を手入力する'});
 await expect(manual).toBeVisible();
 page.once('dialog',prompt=>prompt.accept());
 await dialog.getByRole('button',{name:'再試行待ちの金額画像を破棄'}).click();
 const candidate=dialog.locator('article.bulk-candidate');
 await candidate.getByText('候補を修正・元の文字を確認',{exact:true}).click();
 await candidate.getByLabel('名前',{exact:true}).fill('架空収納箱 改');
 await candidate.getByLabel('商品名・型番',{exact:true}).fill('BOX-102');
 await expect(manual).toBeVisible();
 await manual.click();
 await expect(candidate.getByLabel('価格を直接入力（円）',{exact:true})).toBeFocused();
 await candidate.getByRole('button',{name:'この候補を除外'}).click();
 await expect(candidate).toHaveCount(0);
 // The append control is intentionally absent with zero candidates. Add the
 // same name manually, without resetting the entire review or retry state.
 await dialog.getByText('候補を手動で追加',{exact:true}).click();
 await dialog.getByRole('button',{name:'商品候補を手動追加',exact:true}).click();
 await candidate.getByLabel('品目名（必須）',{exact:true}).fill('架空収納箱');
 await candidate.getByLabel('商品名・型番（任意）',{exact:true}).fill('BOX-101');
 await expect(candidate).toHaveCount(1);
 await expect(manual).toHaveCount(0);
 await expect(candidate.getByLabel('価格を直接入力（円）',{exact:true})).toBeVisible();
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1)).toBe(true);
});
