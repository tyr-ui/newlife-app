import { readFile } from 'node:fs/promises';
import { expect, test } from '@playwright/test';
import { initializeTestEnvironment } from '@firebase/rules-unit-testing';
import { doc, setDoc } from 'firebase/firestore';
import { groupPath } from './fixtures.js';
import { syntheticJapanesePng } from './ocr-fixture.js';

test('一括OCRの確認中に金額用の画像だけを追加で読める', async ({page})=>{
  await page.route('**/ocr/tesseract.min.js',route=>route.fulfill({contentType:'application/javascript',body:'window.Tesseract={createWorker:async()=>{let numeric=false;return {setParameters:async p=>{numeric=Boolean(p.tessedit_char_whitelist)},recognize:async()=>({data:{text:numeric?"22350\\n19800":""}}),terminate:async()=>{}}}};'}));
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
  const source=dialog.getByLabel('金額部分だけの追加画像（商品候補は保持）',{exact:true});
  await source.setInputFiles({name:'synthetic-price.png',mimeType:'image/png',buffer:Buffer.from(syntheticJapanesePng,'base64')});
  const amount=dialog.getByRole('button',{name:'22,350円を使う（数字から推定）',exact:true});
  await expect(amount).toBeVisible();
  await expect(amount).toBeDisabled();
  await expect(dialog.getByRole('combobox',{name:/読み取り対象/})).toHaveValue('auto');
  await expect(card).toHaveCount(1);
  await expect(card).toContainText('架空の棚 LOAD-212');
  await dialog.getByLabel('金額を反映する商品',{exact:true}).selectOption('0');
  await amount.click();
  await expect(card.getByLabel('価格を直接入力（円）',{exact:true})).toHaveValue('22350');
  await expect(card).toHaveCount(1);
  const unused=dialog.getByRole('button',{name:'19,800円を使う（数字から推定）',exact:true});
  await expect(unused).toBeVisible();
  await card.getByRole('button',{name:'この候補を登録する',exact:true}).click();
  await expect(dialog.getByText('1件を共有ノートに反映しました。',{exact:false})).toBeVisible();
  await expect(card).toHaveCount(0);
  await expect(amount).toHaveCount(0);
  await expect(unused).toBeVisible();
});
