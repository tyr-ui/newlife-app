import {selectLegacyLayout} from './legacy-layout-fixture.js';
import { readFile } from 'node:fs/promises';
import { expect, test } from '@playwright/test';
import { initializeTestEnvironment } from '@firebase/rules-unit-testing';
import { doc, setDoc } from 'firebase/firestore';
import { groupPath } from './fixtures.js';

test('一括OCRの選択後は登録ボタンへ移動でき、移動だけでは保存しない', async ({page})=>{
  await page.goto('/');
  const opened=page.waitForEvent('popup');
  await page.getByRole('button',{name:'Googleでログイン'}).click();
  const popup=await opened;
  await popup.waitForURL(/\/emulator\/auth\/handler/);
  await popup.getByRole('button',{name:'Add new account'}).click();
  await popup.locator('#email-input').fill('demo-ocr-register-jump@example.invalid');
  await popup.locator('#sign-in').click();
  await expect(page.getByText('共有ノートにアクセスできません。',{exact:false})).toBeVisible();
  await page.getByText('管理者に伝える登録用UID').click();
  const uid=await page.locator('.uid').innerText();
  const fixture=await initializeTestEnvironment({projectId:'demo-newlife',firestore:{rules:await readFile('firestore.rules','utf8')}});
  try {
    await fixture.withSecurityRulesDisabled(async admin=>{
      await setDoc(doc(admin.firestore(),groupPath),{memberUids:[uid, 'demo-unused-ocr-register-jump-uid']});
    });
  } finally { await fixture.cleanup(); }
  await page.getByRole('button',{name:'アクセスを再確認'}).click();
  await expect(page.getByText('同期済み',{exact:true})).toBeVisible();
  await selectLegacyLayout(page);
  await page.getByRole('button',{name:'画像からまとめて登録',exact:true}).click();
  const dialog=page.getByRole('dialog',{name:'画像からまとめて登録'});
  await dialog.getByLabel('一括認識テキスト（貼り付け可）').fill('商品名: 架空OCR 登録ショートカット用ライト\n型番: JUMP-294\n税込価格: 6210円');
  await dialog.getByRole('button',{name:'候補を抽出する'}).click();
  const item=dialog.locator('article.bulk-candidate');
  const amount=item.locator('.bulk-quick-price');
  await expect(amount).toContainText('6,210円');
  expect(await item.evaluate(el=>Boolean(el.querySelector('.bulk-quick-price').compareDocumentPosition(el.querySelector('select')) & Node.DOCUMENT_POSITION_FOLLOWING))).toBe(true);
  const go=dialog.getByRole('button',{name:'選択した1件の登録ボタンへ',exact:true});
  await expect(go).toHaveCount(0);
  await item.getByRole('checkbox').first().check();
  await expect(go).toBeEnabled();
  await go.click();
  const save=dialog.getByRole('button',{name:'選択した 1 件を登録',exact:true});
  await expect(save).toBeFocused();
  await expect(item).toBeVisible();
  await expect(dialog.getByText(/共有ノートに反映しました/)).toHaveCount(0);
  await save.click();
  await expect(dialog).toHaveCount(0);
  await expect(page.getByText('1件を共有ノートに反映しました。',{exact:true})).toBeVisible();
});
