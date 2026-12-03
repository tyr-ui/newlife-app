import { readFile } from 'node:fs/promises';
import { expect, test } from '@playwright/test';
import { initializeTestEnvironment } from '@firebase/rules-unit-testing';
import { doc, setDoc } from 'firebase/firestore';
import { groupPath } from './fixtures.js';
import {syntheticJapanesePng} from './ocr-fixture.js';

test('個別OCRの金額モードで数字を推定値として提示し明示反映する', async ({page})=>{
  await page.route('**/ocr/tesseract.min.js',route=>route.fulfill({contentType:'application/javascript',body:'window.Tesseract={createWorker:async()=>{let numeric=false;return {setParameters:async o=>{numeric=Boolean(o.tessedit_char_whitelist)},recognize:async()=>({data:{text:numeric?"18490":"商品名: 架空のライト"}}),terminate:async()=>{}}}};'}));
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
  await page.getByRole('navigation',{name:'主な画面'}).getByRole('button',{name:'買い物',exact:true}).click();
  await page.getByRole('button',{name:/買い物に追加$/}).click();
  const dialog=page.getByRole('dialog');
  await dialog.getByText('スクリーンショットから読み取る',{exact:true}).click();
  await dialog.getByLabel('商品名',{exact:true}).fill('架空の買い足し品');
  await dialog.getByRole('checkbox',{name:'金額だけ読み取る（次に選ぶ画像）'}).check();
  await dialog.getByLabel('画像を選ぶ').setInputFiles({name:'synthetic.png',mimeType:'image/png',buffer:Buffer.from(syntheticJapanesePng,'base64')});
  const source=dialog.getByLabel('認識テキスト（手入力・貼り付けも可）');
  await expect(source).toHaveValue('18490');
  const price=dialog.getByLabel('商品に反映する価格（原本を確認）');
  await expect(price.locator('option[value="18490"]')).toHaveText('18,490円（推定）');
  const apply=dialog.getByRole('button',{name:'購入候補へ取り込む'});
  await expect(apply).toBeDisabled();
  await price.selectOption('18490');
  await expect(apply).toBeDisabled();
  await dialog.getByLabel('金額の反映先').selectOption('new');
  await expect(apply).toBeEnabled();
  await apply.click();
  await expect(dialog.getByText('編集欄に反映しました。内容を確認して保存してください。')).toBeVisible();
  // Pasted product text can switch to standard parsing without choosing another image.
  await source.fill('商品名: 架空のデスク A-901\n販売価格: 22000円');
  await expect(apply).toBeDisabled();
  await dialog.getByRole('button',{name:'入力した文字から商品も読み取る',exact:true}).click();
  await expect(source).toHaveValue(/架空のデスク A-901/);
  await expect(dialog.getByText('商品名・型番：架空のデスク A-901',{exact:true})).toBeVisible();
  await expect(dialog.getByLabel('金額の反映先')).toHaveCount(0);
  await expect(apply).toBeEnabled();
});
