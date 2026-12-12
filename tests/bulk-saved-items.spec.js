import {test,expect} from '@playwright/test';
import {syntheticJapanesePng} from './ocr-fixture.js';

test('画像登録の成功結果に実際の品目・分類・購入対象を表示し、該当品目を開く',async({page})=>{
 await page.setViewportSize({width:390,height:700});
 await page.goto('/?demo=1&ui=legacy');
 const open=page.getByRole('button',{name:'画像からまとめて登録',exact:true});
 await open.click();
 const dialog=page.getByRole('dialog',{name:'画像からまとめて登録'});
 await dialog.getByLabel('一括認識テキスト（貼り付け可）').fill('商品名: 架空の登録確認ライト\n税込価格: 12345円');
 await dialog.getByRole('button',{name:'候補を抽出する'}).click();
 await dialog.getByRole('button',{name:'この候補を登録する'}).click();
 await expect(dialog).toHaveCount(0);
 const results=page.getByRole('region',{name:'画像・手入力の登録結果'});
 await expect(results).toContainText('架空の登録確認ライト');
 await expect(results).toContainText('新規登録／未分類／予算対象外');
 await results.getByRole('button',{name:'「架空の登録確認ライト」を確認',exact:true}).click();
 const editor=page.getByRole('dialog');
 await expect(editor.getByLabel('商品名',{exact:true})).toHaveValue('架空の登録確認ライト');
 await editor.getByRole('button',{name:'閉じる',exact:true}).click();
 await open.click();
 await dialog.getByLabel('一括認識テキスト（貼り付け可）').fill('商品名: 架空のダイニングテーブル\n型番: REVIEW-NEW-OFFER\n税込価格: 22222円');
 await dialog.getByRole('button',{name:'候補を抽出する'}).click();
 await dialog.getByRole('button',{name:'この候補を登録する'}).click();
 await expect(dialog).toHaveCount(0);
 await expect(results).toContainText('既存品目に反映／家具／購入対象');
 await expect(results.getByRole('button',{name:'「架空のダイニングテーブル」を確認',exact:true})).toBeEnabled();
 await results.getByRole('button',{name:'「架空のダイニングテーブル」を確認',exact:true}).click();
 await expect(editor.getByLabel('商品名',{exact:true})).toHaveValue('架空のダイニングテーブル');
});

test('部分保存では成功した品目だけを通知し、未登録内容を保持する',async({page})=>{
 await page.goto('/?demo=1&ui=legacy');
 await page.getByRole('button',{name:'画像からまとめて登録',exact:true}).click();
 const dialog=page.getByRole('dialog',{name:'画像からまとめて登録'});
 await dialog.getByLabel('一括認識テキスト（貼り付け可）').fill('商品名: 架空の登録済ライト\n税込価格: 12345円\n商品名: 架空の未登録ライト\n税込価格: 23456円');
 await dialog.getByRole('button',{name:'候補を抽出する'}).click();
 await dialog.locator('article.bulk-candidate').filter({hasText:'架空の登録済ライト'}).getByRole('button',{name:'この候補を登録する'}).click();
 const saved=dialog.getByRole('region',{name:'今回保存した品目'});
 await expect(saved).toContainText('架空の登録済ライト');
 await expect(saved).not.toContainText('架空の未登録ライト');
 await expect(dialog.locator('article.bulk-candidate')).toHaveCount(1);
 await expect(dialog.locator('article.bulk-candidate')).toContainText('架空の未登録ライト');
 page.once('dialog',prompt=>prompt.dismiss());
 await dialog.getByRole('button',{name:'閉じる',exact:true}).click();
 await expect(dialog).toBeVisible();
 page.once('dialog',prompt=>prompt.accept());
 await dialog.getByRole('button',{name:'閉じる',exact:true}).click();
 const results=page.getByRole('region',{name:'画像・手入力の登録結果'});
 await expect(results).toContainText('架空の登録済ライト');
 await expect(results).not.toContainText('架空の未登録ライト');
});


test('短縮版の購入品登録成功はホームのまま確認できる',async({page})=>{
 for(const width of [320,390]){
  await page.setViewportSize({width,height:700});
  await page.goto('/?demo=1&concept=portal&events=1&home=cards&density=compact');
  const nav=page.getByRole('navigation',{name:'主な画面'});
  const categories=page.getByRole('region',{name:'生活カテゴリ'});
  await categories.getByRole('button',{name:'すべてのカテゴリ',exact:true}).click();
  await nav.getByRole('button',{name:'記録する',exact:true}).click();
  await page.getByRole('dialog',{name:'何を記録しますか？'}).getByRole('button',{name:'購入品を登録',exact:true}).click();
  const editor=page.getByRole('dialog');
  await editor.getByLabel('商品名',{exact:true}).fill('架空のホーム登録確認品');
  await editor.getByRole('button',{name:'保存',exact:true}).click();
  await expect(editor).toHaveCount(0);
  await expect(nav.getByRole('button',{name:'ホーム',exact:true})).toHaveAttribute('aria-current','page');
  await expect(categories.locator('.portal-tile')).toHaveCount(12);
  const results=page.getByRole('region',{name:'品目の登録結果'});
  await expect(results).toContainText('架空のホーム登録確認品');
  await results.getByRole('button',{name:'登録した品目を確認',exact:true}).click();
  await expect(editor.getByLabel('商品名',{exact:true})).toHaveValue('架空のホーム登録確認品');
  await editor.getByRole('button',{name:'閉じる',exact:true}).click();
  await expect(nav.getByRole('button',{name:'ホーム',exact:true})).toHaveAttribute('aria-current','page');
 }
});

test('短縮版の画像登録で部分成功後は失敗画像だけ再試行し元画面で成功品目を確認できる',async({page})=>{
 await page.setViewportSize({width:320,height:700});
 const quote=text=>JSON.stringify(text).replace(/[^\x00-\x7f]/g,c=>'\\u'+c.charCodeAt(0).toString(16).padStart(4,'0'));
 const first=quote('商品名: 架空収納箱 BOX-101\n型番: BOX-101\n価格: 12,000円');
 const second=quote('商品名: 架空照明 LIGHT-202\n型番: LIGHT-202\n価格: 22,000円');
 await page.route('**/ocr/tesseract.min.js',route=>route.fulfill({
  contentType:'application/javascript; charset=utf-8',
  body:"window.mockOcrCalls=0;window.Tesseract={createWorker:async()=>({setParameters:async()=>{},recognize:async()=>{const n=++window.mockOcrCalls;if(n===2)throw Error('Synthetic OCR failure');return {data:{text:n===1?"+first+":"+second+"}};},terminate:async()=>{}})};"
 }));
 await page.goto('/?demo=1&concept=portal&events=1&home=cards&density=compact');
 const nav=page.getByRole('navigation',{name:'主な画面'});
 const categories=page.getByRole('region',{name:'生活カテゴリ'});
 await categories.getByRole('button',{name:'すべてのカテゴリ',exact:true}).click();
 await nav.getByRole('button',{name:'記録する',exact:true}).click();
 await page.getByRole('dialog',{name:'何を記録しますか？'}).getByRole('button',{name:'画像からまとめて登録',exact:true}).click();
 const dialog=page.getByRole('dialog',{name:'画像からまとめて登録'});
 const images=['first.png','second.png'].map(name=>({name,mimeType:'image/png',buffer:Buffer.from(syntheticJapanesePng,'base64')}));
 await dialog.getByLabel('まとめて読み取る画像',{exact:true}).setInputFiles(images);
 await expect(dialog.getByRole('alert')).toContainText('Synthetic OCR failure');
 const cards=dialog.locator('article.bulk-candidate');
 await expect(cards).toHaveCount(1);
 await expect(cards.first()).toContainText('架空収納箱 BOX-101');
 await cards.first().getByRole('button',{name:'この候補を登録する',exact:true}).click();
 await expect(cards).toHaveCount(0);
 await expect(dialog.getByRole('region',{name:'今回保存した品目'})).toContainText('架空収納箱 BOX-101');
 const retry=dialog.getByRole('button',{name:'読み取れなかった1枚を再試行',exact:true});
 await expect(retry).toBeVisible();
 page.once('dialog',prompt=>prompt.dismiss());
 await dialog.getByRole('button',{name:'閉じる',exact:true}).click();
 await expect(retry).toBeVisible();
 await retry.click();
 await expect(cards).toHaveCount(1);
 await expect(cards.first()).toContainText('架空照明 LIGHT-202');
 await expect(cards.locator('.check-field > strong')).toHaveText('購入候補：架空照明 LIGHT-202');
 await expect(cards.locator('.check-field > strong')).not.toContainText('架空収納箱 BOX-101');
 expect(await page.evaluate(()=>window.mockOcrCalls)).toBe(3);
 await cards.first().getByRole('button',{name:'この候補を登録する',exact:true}).click();
 await expect(dialog).toHaveCount(0);
 await expect(nav.getByRole('button',{name:'ホーム',exact:true})).toHaveAttribute('aria-current','page');
 await expect(categories.locator('.portal-tile')).toHaveCount(12);
 const results=page.getByRole('region',{name:'画像・手入力の登録結果'});
 await expect(results.getByRole('button',{name:'「架空収納箱 BOX-101」を確認',exact:true})).toHaveCount(1);
 await expect(results.getByRole('button',{name:'「架空照明 LIGHT-202」を確認',exact:true})).toHaveCount(1);
 await results.getByRole('button',{name:'「架空収納箱 BOX-101」を確認',exact:true}).click();
 const editor=page.getByRole('dialog');
 await expect(editor.getByLabel('商品名',{exact:true})).toHaveValue('架空収納箱 BOX-101');
 await editor.getByRole('button',{name:'閉じる',exact:true}).click();
 await expect(nav.getByRole('button',{name:'ホーム',exact:true})).toHaveAttribute('aria-current','page');
});
