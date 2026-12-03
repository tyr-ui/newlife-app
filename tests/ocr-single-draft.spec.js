import { readFile } from 'node:fs/promises';
import { expect, test } from '@playwright/test';
import { initializeTestEnvironment } from '@firebase/rules-unit-testing';
import { doc, setDoc } from 'firebase/firestore';
import { groupPath } from './fixtures.js';

test('別画像を選んでも未反映の個別OCR文字は無断で置き換わらない', async ({page})=>{
  await page.goto('/');
  const opened=page.waitForEvent('popup');
  await page.getByRole('button',{name:'Googleでログイン'}).click();
  const popup=await opened;
  await popup.waitForURL(/\/emulator\/auth\/handler/);
  await popup.getByRole('button',{name:'Add new account'}).click();
  await popup.locator('#email-input').fill('demo-ocr-single-protection@example.invalid');
  await popup.locator('#sign-in').click();
  await expect(page.getByText('共有ノートにアクセスできません。',{exact:false})).toBeVisible();
  await page.getByText('管理者に伝える登録用UID').click();
  const uid=await page.locator('.uid').innerText();
  const fixture=await initializeTestEnvironment({projectId:'demo-newlife',firestore:{rules:await readFile('firestore.rules','utf8')}});
  try {
    await fixture.withSecurityRulesDisabled(admin=>setDoc(doc(admin.firestore(),groupPath),{memberUids:[uid,'demo-unused-single-ocr-uid']}));
  } finally { await fixture.cleanup(); }
  await page.getByRole('button',{name:'アクセスを再確認'}).click();
  await expect(page.getByText('同期済み',{exact:true})).toBeVisible();
  await page.getByRole('navigation',{name:'主な画面'}).getByRole('button',{name:'買い物',exact:true}).click();
  await page.getByRole('button',{name:'買い物に追加',exact:true}).click();
  const dialog=page.getByRole('dialog');
  await dialog.getByText('スクリーンショットから読み取る',{exact:true}).click();
  const source=dialog.getByLabel('認識テキスト（手入力・貼り付けも可）');
  const file=dialog.getByLabel('画像を選ぶ');
  const invalid={name:'invalid.png',mimeType:'image/png',buffer:Buffer.from('not an image')};
  const original='商品名: 架空のライト\n税込価格: 1500円';
  await source.fill(original);
  let promptText='';
  page.once('dialog',p=>{promptText=p.message();return p.dismiss()});
  await file.setInputFiles(invalid);
  expect(promptText).toContain('未反映の認識テキスト');
  await expect(source).toHaveValue(original);
  await expect(dialog.getByText(/JPEG・PNG・WebP画像を選んでください/)).toHaveCount(0);
  page.once('dialog',p=>p.accept());
  await file.setInputFiles(invalid);
  await expect(dialog.getByText(/JPEG・PNG・WebP画像を選んでください/)).toBeVisible();
  await expect(source).toHaveValue(original);
});
