import {selectLegacyLayout} from './legacy-layout-fixture.js';
import { readFile } from 'node:fs/promises';
import { expect, test } from '@playwright/test';
import { initializeTestEnvironment } from '@firebase/rules-unit-testing';
import { doc, setDoc } from 'firebase/firestore';
import { groupPath } from './fixtures.js';
import {syntheticJapanesePng} from './ocr-fixture.js';
import {extractPriceHints} from '../src/screenshot-intake.js';
import {plausiblePriceRetry} from '../src/screenshot-ocr.js';

test('個別OCRの金額モードで数字を推定値として提示し明示反映する', async ({page})=>{
  await page.route('**/ocr/tesseract.min.js',route=>route.fulfill({contentType:'application/javascript',body:'window.Tesseract={createWorker:async()=>{let numeric=false,psm;return {setParameters:async o=>{numeric||=Boolean(o.tessedit_char_whitelist);psm=o.tessedit_pageseg_mode},recognize:async()=>({data:{text:numeric?(psm==="7"?"19,990.":""):"商品名: 架空のライト"}}),terminate:async()=>{}}}};'}));
  await page.goto('/');
  const opened=page.waitForEvent('popup');
  await page.getByRole('button',{name:'Googleでログイン'}).click();
  const popup=await opened;
  await popup.waitForURL(/\/emulator\/auth\/handler/);
  await popup.getByRole('button',{name:'Add new account'}).click();
  await popup.locator('#email-input').fill('demo-ocr-single-price-mode@example.invalid');
  await popup.locator('#sign-in').click();
  await expect(page.getByText('共有ノートにアクセスできません。',{exact:false})).toBeVisible();
  await page.getByText('管理者に伝える登録用UID').click();
  const uid=await page.locator('.uid').innerText();
  const fixture=await initializeTestEnvironment({projectId:'demo-newlife',firestore:{rules:await readFile('firestore.rules','utf8')}});
  try {
    await fixture.withSecurityRulesDisabled(admin=>setDoc(doc(admin.firestore(),groupPath),{memberUids:[uid,'demo-unused-single-price-mode-uid']}));
  } finally { await fixture.cleanup(); }
  await page.getByRole('button',{name:'アクセスを再確認'}).click();
  await expect(page.getByText('同期済み',{exact:true})).toBeVisible();
  await selectLegacyLayout(page);
  await page.getByRole('navigation',{name:'主な画面'}).getByRole('button',{name:'買い物',exact:true}).click();
  await page.getByRole('button',{name:/買い物に追加$/}).click();
  const dialog=page.getByRole('dialog');
  await dialog.getByText('スクリーンショットから読み取る',{exact:true}).click();
  await dialog.getByLabel('商品名',{exact:true}).fill('架空の買い足し品');
  await dialog.getByRole('checkbox',{name:'金額だけ読み取る（次に選ぶ画像）'}).check();
  await dialog.getByLabel('画像を選ぶ').setInputFiles({name:'synthetic.png',mimeType:'image/png',buffer:Buffer.from(syntheticJapanesePng,'base64')});
  const source=dialog.getByLabel('認識テキスト（手入力・貼り付けも可）');
  await expect(source).toHaveValue('19,990.');
  const result=dialog.locator('.ocr-result-first');
  await expect(result.locator('.bulk-quick-price')).toContainText('19,990円');
  await expect(result.locator('.bulk-quick-price')).toBeInViewport();
  expect(await source.evaluate(el=>Boolean(el.compareDocumentPosition(el.closest('details').querySelector('.ocr-result-first')) & Node.DOCUMENT_POSITION_PRECEDING))).toBe(true);
  const price=dialog.getByLabel('商品に反映する価格（原本を確認）');
  await expect(price.locator('option[value="19990"]')).toHaveText('19,990円（推定）');
  const apply=dialog.getByRole('button',{name:'購入候補へ取り込む'});
  await expect(apply).toBeDisabled();
  await price.selectOption('19990');
  await expect(apply).toBeDisabled();
  const target=dialog.getByLabel('金額の反映先');
  await target.selectOption('new');
  await expect(apply).toBeEnabled();
  // Another image can produce identical recognized text. It still requires
  // a new destination; the text value alone cannot identify the last review.
  page.once('dialog',confirm=>confirm.accept());
  await dialog.getByLabel('画像を選ぶ').setInputFiles({name:'synthetic-reread.png',mimeType:'image/png',buffer:Buffer.from(syntheticJapanesePng,'base64')});
  await expect(source).toHaveValue('19,990.');
  await expect(price).toHaveValue('');
  await expect(target).toHaveValue('');
  await expect(dialog.getByLabel('商品名',{exact:true})).toHaveValue('架空の買い足し品');
  await price.selectOption('19990');
  await expect(apply).toBeDisabled();
  await target.selectOption('new');
  await expect(apply).toBeEnabled();
  await apply.click();
  await expect(dialog.getByText('編集欄に反映しました。内容を確認して保存してください。')).toBeVisible();
  // Reusing already applied text still creates a pending selection; it must not vanish on save.
  const save=dialog.getByRole('button',{name:'保存',exact:true});
  await expect(save).toBeEnabled();
  await price.selectOption('19990');
  await target.selectOption('new');
  await expect(save).toBeDisabled();
  let replacementPrompt='';
  page.once('dialog',confirm=>{replacementPrompt=confirm.message();return confirm.dismiss()});
  await dialog.getByLabel('画像を選ぶ').setInputFiles({name:'second-choice.png',mimeType:'image/png',buffer:Buffer.from(syntheticJapanesePng,'base64')});
  expect(replacementPrompt).toContain('選んだ金額・反映先');
  await expect(price).toHaveValue('19990');
  await expect(target).toHaveValue('new');
  await dialog.getByRole('button',{name:'選んだ金額・反映先を取り消す',exact:true}).click();
  await expect(price).toHaveValue('');
  await expect(target).toHaveValue('');
  await expect(source).toHaveValue('19,990.');
  await expect(save).toBeEnabled();
  // A zero with its currency is selectable, but not automatically applied.
  await source.fill('−500円\n¥18 490円\n12,345円');
  await expect(price.locator('option[value="500"], option[value="18"], option[value="490"]')).toHaveCount(0);
  await expect(price.locator('option[value="12345"]')).toBeAttached();
  await source.fill('0');
  await expect(price).toHaveCount(0);
  await source.fill('0円');
  await expect(price.locator('option[value="0"]')).toHaveText('0円（推定）');
  await expect(apply).toBeDisabled();
  await price.selectOption('0');
  await expect(apply).toBeDisabled();
  await target.selectOption('new');
  await apply.click();
  await expect(dialog.getByText('編集欄に反映しました。内容を確認して保存してください。')).toBeVisible();
  // Pasted product text can switch to standard parsing without choosing another image.
  await source.fill('商品名: 架空のデスク A-901\n販売価格: 22000円');
  await expect(dialog.getByText('編集欄に反映しました。内容を確認して保存してください。')).toHaveCount(0);
  await expect(apply).toBeDisabled();
  await dialog.getByRole('button',{name:'入力した文字から商品も読み取る',exact:true}).click();
  await expect(source).toHaveValue(/架空のデスク A-901/);
  await expect(dialog.getByText('商品名・型番：架空のデスク A-901',{exact:true})).toBeVisible();
  await expect(dialog.getByLabel('金額の反映先')).toHaveCount(0);
  await expect(apply).toBeEnabled();
});

test('末尾ピリオドのある金額を数字限定モードでだけ推定し、曖昧な数値は拾わない',()=>{
  expect(extractPriceHints('19,990.')).toEqual([]);
  for(const text of ['2.5.','モデル19,990.','送料 19,990.'])expect(extractPriceHints(text,{priceOnly:true})).toEqual([]);
  expect(extractPriceHints('19,990.',{priceOnly:true})).toEqual([{amount:19990,uncertain:true,token:'19,990.'}]);
});

test('1行再試行では通貨表記のない単独1桁と画像ノイズを候補にしない',()=>{
  for(const text of ['..','0','1','36','110\n300','2.5'])expect(plausiblePriceRetry(text)).toBe(false);
  for(const text of ['8.990','9500','19,990.','50円','¥50'])expect(plausiblePriceRetry(text)).toBe(true);
});
