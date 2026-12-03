import { readFile } from 'node:fs/promises';
import { expect, test } from '@playwright/test';
import { initializeTestEnvironment } from '@firebase/rules-unit-testing';
import { doc, setDoc } from 'firebase/firestore';
import { groupPath } from './fixtures.js';
import {syntheticJapanesePng} from './ocr-fixture.js';

test('個別OCRで文字は読めても候補がない場合は別の配置を一度試す', async ({page})=>{
  await page.route('**/ocr/tesseract.min.js',route=>route.fulfill({contentType:'application/javascript',body:'window.Tesseract={createWorker:async()=>({setParameters:async()=>{},recognize:async()=>{window.ocrReads++;return {data:{text:window.ocrResponses.shift()??""}}},terminate:async()=>{}})};'}));
  await page.goto('/');
  const opened=page.waitForEvent('popup');
  await page.getByRole('button',{name:'Googleでログイン'}).click();
  const popup=await opened;
  await popup.waitForURL(/\/emulator\/auth\/handler/);
  await popup.getByRole('button',{name:'Add new account'}).click();
  await popup.locator('#email-input').fill('demo-ocr-single-no-candidate@example.invalid');
  await popup.locator('#sign-in').click();
  await expect(page.getByText('共有ノートにアクセスできません。',{exact:false})).toBeVisible();
  await page.getByText('管理者に伝える登録用UID').click();
  const uid=await page.locator('.uid').innerText();
  const fixture=await initializeTestEnvironment({projectId:'demo-newlife',firestore:{rules:await readFile('firestore.rules','utf8')}});
  try {
    await fixture.withSecurityRulesDisabled(admin=>setDoc(doc(admin.firestore(),groupPath),{memberUids:[uid,'demo-unused-ocr-single-no-candidate-uid']}));
  } finally { await fixture.cleanup(); }
  await page.getByRole('button',{name:'アクセスを再確認'}).click();
  await expect(page.getByText('同期済み',{exact:true})).toBeVisible();
  await page.getByRole('navigation',{name:'主な画面'}).getByRole('button',{name:'買い物',exact:true}).click();
  await page.getByRole('button',{name:/買い物に追加$/}).click();
  const dialog=page.getByRole('dialog');
  await dialog.getByText('スクリーンショットから読み取る',{exact:true}).click();
  const source=dialog.getByLabel('認識テキスト（手入力・貼り付けも可）');
  const setMock=results=>page.evaluate(results=>{window.ocrReads=0;window.ocrResponses=results},results);
  const pick=()=>dialog.getByLabel('画像を選ぶ').setInputFiles({name:'synthetic.png',mimeType:'image/png',buffer:Buffer.from(syntheticJapanesePng,'base64')});
  await setMock(['これは案内の文章です','商品名: 架空の棚 ABC-123\n税込価格: 12000円']);
  await pick();
  await expect(source).toHaveValue(/架空の棚 ABC-123/);
  expect(await page.evaluate(()=>window.ocrReads)).toBe(2);
  await setMock(['商品名: 架空の別棚 XYZ-456\n税込価格: 13000円','使用されない結果']);
  page.once('dialog',dialog=>dialog.accept());
  await pick();
  await expect(source).toHaveValue(/架空の別棚 XYZ-456/);
  expect(await page.evaluate(()=>window.ocrReads)).toBe(1);
});
