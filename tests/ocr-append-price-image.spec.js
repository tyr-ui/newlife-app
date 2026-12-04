import { readFile } from 'node:fs/promises';
import { expect, test } from '@playwright/test';
import { initializeTestEnvironment } from '@firebase/rules-unit-testing';
import { doc, setDoc } from 'firebase/firestore';
import { groupPath } from './fixtures.js';
import { syntheticJapanesePng } from './ocr-fixture.js';

test('一括OCRの確認中に金額用の画像だけを追加で読める', async ({page})=>{
  await page.route('**/ocr/tesseract.min.js',route=>route.fulfill({contentType:'application/javascript',body:'let priceAttempts=0;window.numericModes=[];window.Tesseract={createWorker:async()=>{let mode="";return {setParameters:async p=>{mode=p.tessedit_pageseg_mode;},recognize:async()=>{window.numericModes.push(mode);const n=++priceAttempts;if(n===1)throw Error("架空の一時エラー");return {data:{text:n===2?"12.5":n===3?"22350":"19800"}}},terminate:async()=>{}}}};'}));
  await page.goto('/');
  const opened=page.waitForEvent('popup');
  await page.getByRole('button',{name:'Googleでログイン'}).click();
  const popup=await opened;
  await popup.waitForURL(/\/emulator\/auth\/handler/);
  await popup.getByRole('button',{name:'Add new account'}).click();
  await popup.locator('#email-input').fill('demo-ocr-append-price-image@example.invalid');
  await popup.locator('#sign-in').click();
  await expect(page.getByText('共有ノートにアクセスできません。',{exact:false})).toBeVisible();
  await page.getByText('管理者に伝える登録用UID').click();
  const uid=await page.locator('.uid').innerText();
  const fixture=await initializeTestEnvironment({projectId:'demo-newlife',firestore:{rules:await readFile('firestore.rules','utf8')}});
  try {
    await fixture.withSecurityRulesDisabled(async admin=>{
      await setDoc(doc(admin.firestore(),groupPath),{memberUids:[uid, 'demo-unused-ocr-append-price-image-uid']});
    });
  } finally { await fixture.cleanup(); }
  await page.getByRole('button',{name:'アクセスを再確認'}).click();
  await expect(page.getByText('同期済み',{exact:true})).toBeVisible();
  await page.getByRole('button',{name:'画像からまとめて登録',exact:true}).click();
  const dialog=page.getByRole('dialog',{name:'画像からまとめて登録'});
  await dialog.getByLabel('一括認識テキスト（貼り付け可）').fill('商品名: 架空の棚 LOAD-212\n型番: LOAD-212');
  await dialog.getByRole('button',{name:'候補を抽出する'}).click();
  const card=dialog.locator('article.bulk-candidate');
  await expect(card).toHaveCount(1);
  const checked=card.getByRole('checkbox',{name:/購入候補：架空の棚/});
  await checked.check();
  const source=dialog.getByLabel('金額部分だけの追加画像（商品候補は保持）',{exact:true});
  await source.setInputFiles({name:'synthetic-price.png',mimeType:'image/png',buffer:Buffer.from(syntheticJapanesePng,'base64')});
  await expect(dialog.getByRole('alert')).toContainText('架空の一時エラー');
  await expect(checked).toBeChecked();
  const retry=dialog.getByRole('button',{name:'同じ金額画像で再試行',exact:true});
  await retry.click();
  await expect(retry).toHaveCount(0);
  const amount=dialog.getByRole('button',{name:'22,350円を使う（数字から推定）',exact:true});
  await expect(amount).toBeVisible();
  await expect(amount).toBeDisabled();
  const priceSummary=dialog.getByTestId('ocr-price-summary');
  await expect(priceSummary).toHaveText('22,350円');
  await expect(priceSummary).toBeInViewport({ratio:1});
  const productSummary=dialog.getByTestId('ocr-price-products');
  await expect(productSummary).toContainText('架空の棚');
  await expect(productSummary).toBeInViewport({ratio:1});
  await expect(dialog.getByText('選択中の候補に未反映の金額があります。',{exact:true})).toBeVisible();
  // Capture the current viewport, not a scrolled or stitched full-page image.
  // This test uses only the demo-newlife emulator and a synthetic OCR result.
  const viewport=page.viewportSize();
  const bounds=await priceSummary.boundingBox();
  console.log('OCR_UI_EVIDENCE '+JSON.stringify({viewport,amount:bounds&&{x:Math.round(bounds.x),y:Math.round(bounds.y),width:Math.round(bounds.width),height:Math.round(bounds.height)}}));
  await page.screenshot({path:'test-results/ui-review/ocr-price-first-screen.png',animations:'disabled'});

  const imageSettings=dialog.locator('details').filter({has:page.locator('summary').filter({hasText:'別の画像を追加・読み取り設定'})});
  await expect(imageSettings).not.toHaveAttribute('open','');
  await imageSettings.locator('summary').click();
  await expect(imageSettings).toHaveAttribute('open','');
  await imageSettings.locator('summary').click();
  await expect(imageSettings).not.toHaveAttribute('open','');
  await expect(checked).toBeChecked();
  await expect(dialog.getByRole('combobox',{name:/読み取り対象/})).toHaveValue('auto');
  await expect(card).toHaveCount(1);
  await expect(card).toContainText('架空の棚 LOAD-212');
  // Nonempty decimal noise must trigger exactly one single-line fallback.
  expect(await page.evaluate(()=>window.numericModes)).toEqual(['11','11','7']);
  // A valid sparse-mode amount must not trigger an additional pass.
  await source.setInputFiles({name:'synthetic-price-2.png',mimeType:'image/png',buffer:Buffer.from(syntheticJapanesePng,'base64')});
  await expect(dialog.getByRole('button',{name:'19,800円を使う（数字から推定）',exact:true})).toBeVisible();
  expect(await page.evaluate(()=>window.numericModes)).toEqual(['11','11','7','11']);
  await expect(checked).toBeChecked();
  await dialog.getByLabel('金額を反映する商品',{exact:true}).selectOption('0');
  await amount.click();
  await expect(checked).not.toBeChecked();
  await expect(card.getByLabel('価格を直接入力（円）',{exact:true})).toHaveValue('22350');
  await expect(card).toHaveCount(1);
  const unused=dialog.getByRole('button',{name:'19,800円を使う（数字から推定）',exact:true});
  await expect(unused).toBeVisible();
  await card.getByRole('button',{name:'この候補を登録する',exact:true}).click();
  await expect(dialog.getByText('1件を共有ノートに反映しました。',{exact:false})).toBeVisible();
  await expect(card).toHaveCount(0);
  await expect(amount).toHaveCount(0);
  await expect(unused).toBeVisible();
  const mode=dialog.getByRole('combobox',{name:/読み取り対象/});
  page.once('dialog',prompt=>prompt.dismiss());
  await mode.selectOption('contacts');
  await expect(mode).toHaveValue('auto');
  await expect(unused).toBeVisible();
  page.once('dialog',prompt=>prompt.accept());
  await mode.selectOption('contacts');
  await expect(mode).toHaveValue('contacts');
  await expect(unused).toHaveCount(0);
  // The only record created in this emulator test is the synthetic OCR item above.
  page.once('dialog',prompt=>prompt.accept());
  await dialog.getByRole('button',{name:'閉じる',exact:true}).click();
  await expect(dialog).toHaveCount(0);
  const nav=page.getByRole('navigation',{name:'主な画面'});
  await nav.getByRole('button',{name:'ホーム',exact:true}).click();
  await expect(page.getByRole('heading',{name:'買い物予算',exact:true})).toBeVisible();
  await page.evaluate(()=>window.scrollTo(0,0));
  await page.screenshot({path:'test-results/ui-review/home-synthetic.png',animations:'disabled'});
  await nav.getByRole('button',{name:'買い物',exact:true}).click();
  const search=page.getByRole('searchbox',{name:'項目を検索'});
  await expect(search).toBeVisible();
  await page.evaluate(()=>window.scrollTo(0,0));
  await page.screenshot({path:'test-results/ui-review/shopping-list-synthetic.png',animations:'disabled'});
  // Other synthetic records in the shared emulator may occupy the first page.
  // Search by the saved model, then verify the actual persisted candidate.
  await search.fill('LOAD-212');
  const registered=page.locator('article.record').filter({hasText:/架空の棚/});
  await expect(registered).toHaveCount(1);
  await expect(registered.locator('.offer-known-price')).toContainText(/商品代：.*22,350.*総額未確定/);
  await expect(registered.locator('.offer-summary')).not.toHaveAttribute('open','');
  await registered.locator('.offer-summary summary').click();
  await expect(registered.locator('.offer-card')).toContainText(/商品代：.*22,350/);
  await expect(registered.locator('.offer-card')).toContainText('支払見込：未確定');
  await expect(registered.locator('.offer-summary')).not.toContainText('総額確定候補の最安：');
  await registered.locator('.offer-summary summary').click();
  await registered.getByRole('button',{name:/架空の棚.*を編集/}).click();
  const editor=page.getByRole('dialog',{name:'項目を編集'});
  await editor.getByRole('button',{name:'購入候補の金額を確認する',exact:true}).click();
  await expect(editor.getByLabel('商品代（税込・必要数量分）',{exact:true})).toHaveValue('22350');
  await editor.getByRole('button',{name:'閉じる',exact:true}).click();
  await expect(editor).toHaveCount(0);
});
