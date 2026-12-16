import {selectLegacyLayout} from './legacy-layout-fixture.js';
import { readFile } from 'node:fs/promises';
import { expect, test } from '@playwright/test';
import { initializeTestEnvironment } from '@firebase/rules-unit-testing';
import { doc, setDoc } from 'firebase/firestore';
import { groupPath } from './fixtures.js';

test('金額だけ拾えたときも、抽出と追記の結果を正しく伝える', async ({page})=>{
  await page.goto('/');
  const opened=page.waitForEvent('popup');
  await page.getByRole('button',{name:'Googleでログイン'}).click();
  const popup=await opened;
  await popup.waitForURL(/\/emulator\/auth\/handler/);
  await popup.getByRole('button',{name:'Add new account'}).click();
  await popup.locator('#email-input').fill('demo-ocr-loose-price-notice@example.invalid');
  await popup.locator('#sign-in').click();
  await expect(page.getByText('共有ノートにアクセスできません。',{exact:false})).toBeVisible();
  await page.getByText('管理者に伝える登録用UID').click();
  const uid=await page.locator('.uid').innerText();
  const fixture=await initializeTestEnvironment({projectId:'demo-newlife',firestore:{rules:await readFile('firestore.rules','utf8')}});
  try {
    await fixture.withSecurityRulesDisabled(async admin=>{
      await setDoc(doc(admin.firestore(),groupPath),{memberUids:[uid, 'demo-unused-ocr-loose-price-notice-uid']});
    });
  } finally { await fixture.cleanup(); }
  await page.getByRole('button',{name:'アクセスを再確認'}).click();
  await expect(page.getByText('同期済み',{exact:true})).toBeVisible();
  await selectLegacyLayout(page);
  await page.getByRole('button',{name:'画像からまとめて登録',exact:true}).click();
  const dialog=page.getByRole('dialog',{name:'画像からまとめて登録'});
  const notice=dialog.getByText('金額候補があります。元の画像・ページと照合して、使う金額を選んでください。',{exact:true});
  await dialog.getByLabel('一括認識テキスト（貼り付け可）').fill('19,.990。');
  await dialog.getByRole('button',{name:'候補を抽出する'}).click();
  await expect(notice).toBeVisible();
  await expect(dialog.getByRole('button',{name:'19,990円を使う（数字から推定）',exact:true})).toBeVisible();
  expect(await dialog.getByRole('region',{name:'読み取れた金額'}).evaluate(el=>Boolean(el.compareDocumentPosition(el.closest('dialog').querySelector('textarea')) & Node.DOCUMENT_POSITION_FOLLOWING))).toBe(true);
  await dialog.getByText('別のページの文字を追加',{exact:true}).click();
  const additional=dialog.getByLabel('追加するページの文字');
  await additional.fill('架空の案内だけです');
  await dialog.getByRole('button',{name:'候補に追加する'}).click();
  await expect(dialog.getByText('候補を追加できませんでした。',{exact:false})).toBeVisible();
  await additional.fill('12,340円');
  await dialog.getByRole('button',{name:'候補に追加する'}).click();
  await expect(notice).toBeVisible();
  await expect(dialog.getByRole('button',{name:'12,340円を使う',exact:true})).toBeVisible();
});
