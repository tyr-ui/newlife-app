import {selectLegacyLayout} from './legacy-layout-fixture.js';
import { readFile } from 'node:fs/promises';
import { expect, test } from '@playwright/test';
import { initializeTestEnvironment } from '@firebase/rules-unit-testing';
import { doc, setDoc } from 'firebase/firestore';
import { groupPath } from './fixtures.js';

test('最後の商品を登録した後も未分類の金額だけを提示する', async ({page})=>{
  await page.goto('/');
  const opened=page.waitForEvent('popup');
  await page.getByRole('button',{name:'Googleでログイン'}).click();
  const popup=await opened;
  await popup.waitForURL(/\/emulator\/auth\/handler/);
  await popup.getByRole('button',{name:'Add new account'}).click();
  await popup.locator('#email-input').fill('demo-ocr-unassigned-price@example.invalid');
  await popup.locator('#sign-in').click();
  await expect(page.getByText('共有ノートにアクセスできません。',{exact:false})).toBeVisible();
  await page.getByText('管理者に伝える登録用UID').click();
  const uid=await page.locator('.uid').innerText();
  const fixture=await initializeTestEnvironment({projectId:'demo-newlife',firestore:{rules:await readFile('firestore.rules','utf8')}});
  try {
    await fixture.withSecurityRulesDisabled(async admin=>{
      await setDoc(doc(admin.firestore(),groupPath),{memberUids:[uid, 'demo-unused-ocr-unassigned-price-uid']});
    });
  } finally { await fixture.cleanup(); }
  await page.getByRole('button',{name:'アクセスを再確認'}).click();
  await expect(page.getByText('同期済み',{exact:true})).toBeVisible();
  await selectLegacyLayout(page);
  await page.getByRole('button',{name:'画像からまとめて登録',exact:true}).click();
  const dialog=page.getByRole('dialog',{name:'画像からまとめて登録'});
  await dialog.getByLabel('一括認識テキスト（貼り付け可）').fill('商品名: 架空OCR 取込済み照明\n型番: REV-177\n税込価格: 5000円');
  await dialog.getByRole('button',{name:'候補を抽出する'}).click();
  await dialog.getByText('別のページの文字を追加',{exact:true}).click();
  await dialog.getByLabel('追加するページの文字').fill('8,990円');
  await dialog.getByRole('button',{name:'候補に追加する'}).click();
  const prices=dialog.getByRole('region',{name:'読み取れた金額'});
  await expect(prices.getByRole('button',{name:'8,990円を使う',exact:true})).toBeVisible();
  await dialog.locator('article.bulk-candidate').getByRole('button',{name:'この候補を登録する',exact:true}).click();
  await expect(dialog.getByText(/1件を共有ノートに反映しました/)).toBeVisible();
  await expect(prices.getByRole('button',{name:'8,990円を使う',exact:true})).toBeVisible();
  await expect(prices.getByRole('button',{name:'5,000円を使う',exact:true})).toHaveCount(0);
  // A completed candidate does not make the remaining loose price disposable.
  const mode=dialog.getByRole('combobox',{name:/読み取り対象/});
  page.once('dialog',prompt=>prompt.dismiss());
  await mode.selectOption('contacts');
  await expect(mode).toHaveValue('auto');
  await expect(prices.getByRole('button',{name:'8,990円を使う',exact:true})).toBeVisible();
  const raw=dialog.getByLabel('一括認識テキスト（貼り付け可）');
  const before=await raw.inputValue();
  await expect(raw).toHaveJSProperty('readOnly',true);
  await expect(dialog.getByRole('button',{name:'候補を抽出する'})).toBeDisabled();
  page.once('dialog',prompt=>prompt.dismiss());
  await dialog.getByRole('button',{name:'認識全文を破棄して新しい入力を始める'}).click();
  await expect(raw).toHaveValue(before);
  await expect(prices.getByRole('button',{name:'8,990円を使う',exact:true})).toBeVisible();
  await expect(dialog.locator('article.bulk-candidate')).toHaveCount(0);
  await expect(prices.getByRole('button',{name:'8,990円を使う',exact:true})).toBeVisible();
  // Genuine pending content stays protected when using the ordinary close button.
  page.once('dialog',prompt=>prompt.dismiss());
  await dialog.getByRole('button',{name:'閉じる',exact:true}).click();
  await expect(dialog).toBeVisible();
  const prompts=[];
  const capture=prompt=>{prompts.push(prompt.message());return prompt.dismiss()};
  page.on('dialog',capture);
  await dialog.getByRole('button',{name:'残りの未登録内容を破棄して終了',exact:true}).click();
  await expect(dialog).toHaveCount(0);
  await expect(page.getByText('1件を共有ノートに反映しました。',{exact:true})).toBeVisible();
  expect(prompts).toEqual([]);
  page.off('dialog',capture);
});
