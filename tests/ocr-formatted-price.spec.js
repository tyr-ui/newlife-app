import {selectLegacyLayout} from './legacy-layout-fixture.js';
import { readFile } from 'node:fs/promises';
import { expect, test } from '@playwright/test';
import { initializeTestEnvironment } from '@firebase/rules-unit-testing';
import { doc, setDoc } from 'firebase/firestore';
import { groupPath } from './fixtures.js';
import { cleanBulkCandidate } from '../src/bulk-screenshot.js';

test('OCR候補の価格は円記号や桁区切りのある貼り付けでも登録できる', async ({page})=>{
  await page.goto('/');
  const opened=page.waitForEvent('popup');
  await page.getByRole('button',{name:'Googleでログイン'}).click();
  const popup=await opened;
  await popup.waitForURL(/\/emulator\/auth\/handler/);
  await popup.getByRole('button',{name:'Add new account'}).click();
  await popup.locator('#email-input').fill('demo-ocr-formatted-yen@example.invalid');
  await popup.locator('#sign-in').click();
  await expect(page.getByText('共有ノートにアクセスできません。',{exact:false})).toBeVisible();
  await page.getByText('管理者に伝える登録用UID').click();
  const uid=await page.locator('.uid').innerText();
  const fixture=await initializeTestEnvironment({projectId:'demo-newlife',firestore:{rules:await readFile('firestore.rules','utf8')}});
  try {
    await fixture.withSecurityRulesDisabled(async admin=>{
      await setDoc(doc(admin.firestore(),groupPath),{memberUids:[uid, 'demo-unused-ocr-formatted-yen-uid']});
    });
  } finally { await fixture.cleanup(); }
  await page.getByRole('button',{name:'アクセスを再確認'}).click();
  await expect(page.getByText('同期済み',{exact:true})).toBeVisible();
  await selectLegacyLayout(page);
  await page.getByRole('button',{name:'画像からまとめて登録',exact:true}).click();
  const dialog=page.getByRole('dialog',{name:'画像からまとめて登録'});
  await dialog.getByLabel('一括認識テキスト（貼り付け可）').fill('商品名: 架空OCR 桁区切り用照明\n型番: YEN-481\n税込価格: 2660円');
  await dialog.getByRole('button',{name:'候補を抽出する'}).click();
  const candidate=dialog.locator('article.bulk-candidate');
  const price=candidate.getByLabel('価格を直接入力（円）');
  await price.fill('19,99円');
  await expect(candidate.getByText(/金額・ポイントは0以上の整数/)).toBeVisible();
  await price.fill('１９，９９０円');
  await expect(candidate.locator('.bulk-quick-price')).toContainText('19,990円');
  await candidate.getByRole('button',{name:'この候補を登録する',exact:true}).click();
  await expect(dialog).toHaveCount(0);
  await expect(page.getByText('1件を共有ノートに反映しました。',{exact:true})).toBeVisible();
});
test('日本語の金額・ポイントだけを安全に正規化する',()=>{
  const clean=(price,points)=>cleanBulkCandidate({kind:'items',data:{name:'架空の取込品',product:'架空の取込品',price,points}});
  for(const raw of ['19,990','¥19,990','１９，９９０円','￥ １９，９９０','19990',19990])expect(clean(raw,'１，２３４ポイント')).toMatchObject({price:19990,points:1234});
  expect(clean('  ',null).price).toBeNull();
  expect(clean(0,'0pt')).toMatchObject({price:0,points:0});
  for(const raw of ['19,99','19,.990。','-100','1e5','0x11','100円〜','19 990','19,990円500円'])expect(()=>clean(raw,null),raw).toThrow(/金額/);
  expect(()=>clean('0','120円')).toThrow(/ポイント/);
});
