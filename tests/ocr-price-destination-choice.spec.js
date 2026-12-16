import {selectLegacyLayout} from './legacy-layout-fixture.js';
import { readFile } from 'node:fs/promises';
import { expect, test } from '@playwright/test';
import { initializeTestEnvironment } from '@firebase/rules-unit-testing';
import { doc, setDoc } from 'firebase/firestore';
import { groupPath } from './fixtures.js';

test('商品名と金額が分かれたときは反映先を選んでから金額を反映する', async ({page})=>{
  await page.goto('/');
  const opened=page.waitForEvent('popup');
  await page.getByRole('button',{name:'Googleでログイン'}).click();
  const popup=await opened;
  await popup.waitForURL(/\/emulator\/auth\/handler/);
  await popup.getByRole('button',{name:'Add new account'}).click();
  await popup.locator('#email-input').fill('demo-ocr-price-destination-choose@example.invalid');
  await popup.locator('#sign-in').click();
  await expect(page.getByText('共有ノートにアクセスできません。',{exact:false})).toBeVisible();
  await page.getByText('管理者に伝える登録用UID').click();
  const uid=await page.locator('.uid').innerText();
  const fixture=await initializeTestEnvironment({projectId:'demo-newlife',firestore:{rules:await readFile('firestore.rules','utf8')}});
  try {
    await fixture.withSecurityRulesDisabled(async admin=>{
      await setDoc(doc(admin.firestore(),groupPath),{memberUids:[uid, 'demo-unused-ocr-price-destination-choose-uid']});
    });
  } finally { await fixture.cleanup(); }
  await page.getByRole('button',{name:'アクセスを再確認'}).click();
  await expect(page.getByText('同期済み',{exact:true})).toBeVisible();
  await selectLegacyLayout(page);
  await page.getByRole('button',{name:'画像からまとめて登録',exact:true}).click();
  const dialog=page.getByRole('dialog',{name:'画像からまとめて登録'});
  await dialog.getByLabel('一括認識テキスト（貼り付け可）').fill('商品名: 架空の机 RX-100\n型番: RX-100');
  await dialog.getByRole('button',{name:'候補を抽出する'}).click();
  await dialog.getByText('別のページの文字を追加',{exact:true}).click();
  await dialog.getByLabel('追加するページの文字').fill('19,.990。');
  await dialog.getByRole('button',{name:'候補に追加する'}).click();
  const amount=dialog.getByRole('button',{name:'19,990円を使う（数字から推定）',exact:true});
  const to=dialog.getByLabel('金額を反映する商品',{exact:true});
  await expect(to).toHaveValue('');
  await expect(amount).toBeDisabled();
  await to.selectOption('new');
  await expect(amount).toBeEnabled();
  await to.selectOption('0');
  await amount.click();
  const items=dialog.locator('article.bulk-candidate');
  await expect(items).toHaveCount(1);
  await expect(items.first().getByLabel('価格を直接入力（円）',{exact:true})).toHaveValue('19990');
  await expect(items.first()).toContainText('架空の机 RX-100');
});
