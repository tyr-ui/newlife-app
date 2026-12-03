import { readFile } from 'node:fs/promises';
import { expect, test } from '@playwright/test';
import { initializeTestEnvironment } from '@firebase/rules-unit-testing';
import { doc, setDoc } from 'firebase/firestore';
import { groupPath } from './fixtures.js';

test('個別OCRの確認に必須項目と読み取れた項目だけを表示する', async ({page})=>{
  await page.goto('/');
  const opened=page.waitForEvent('popup');
  await page.getByRole('button',{name:'Googleでログイン'}).click();
  const popup=await opened;
  await popup.waitForURL(/\/emulator\/auth\/handler/);
  await popup.getByRole('button',{name:'Add new account'}).click();
  await popup.locator('#email-input').fill('demo-ocr-single-summary@example.invalid');
  await popup.locator('#sign-in').click();
  await expect(page.getByText('共有ノートにアクセスできません。',{exact:false})).toBeVisible();
  await page.getByText('管理者に伝える登録用UID').click();
  const uid=await page.locator('.uid').innerText();
  const fixture=await initializeTestEnvironment({projectId:'demo-newlife',firestore:{rules:await readFile('firestore.rules','utf8')}});
  try {
    await fixture.withSecurityRulesDisabled(admin=>setDoc(doc(admin.firestore(),groupPath),{memberUids:[uid,'demo-unused-ocr-single-summary-uid']}));
  } finally { await fixture.cleanup(); }
  await page.getByRole('button',{name:'アクセスを再確認'}).click();
  await expect(page.getByText('同期済み',{exact:true})).toBeVisible();
  await page.getByRole('navigation',{name:'主な画面'}).getByRole('button',{name:'買い物',exact:true}).click();
  await page.getByRole('button',{name:/買い物に追加$/}).click();
  const dialog=page.getByRole('dialog');
  await dialog.getByText('スクリーンショットから読み取る',{exact:true}).click();
  const text=dialog.getByLabel('認識テキスト（手入力・貼り付けも可）');
  await text.fill('これは架空の案内です');
  await expect(dialog.getByText('商品名・型番：未確認',{exact:true})).toBeVisible();
  await expect(dialog.getByText('候補価格（円）：未確認',{exact:true})).toBeVisible();
  await expect(dialog.getByText(/^設置費（円）：/)).toHaveCount(0);
  await text.fill('商品名: 架空の棚 XYZ-222\n税込価格: 12000円\n送料: 0円');
  await expect(dialog.getByText('商品名・型番：架空の棚 XYZ-222',{exact:true})).toBeVisible();
  await expect(dialog.getByText('候補価格（円）：12000',{exact:true})).toBeVisible();
  await expect(dialog.getByText('送料（円）：0',{exact:true})).toBeVisible();
  await expect(dialog.getByText('商品名：架空の棚 XYZ-222',{exact:true})).toHaveCount(0);
});
