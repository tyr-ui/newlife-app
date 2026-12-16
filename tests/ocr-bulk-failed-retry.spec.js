import {selectLegacyLayout} from './legacy-layout-fixture.js';
import { readFile } from 'node:fs/promises';
import { expect, test } from '@playwright/test';
import { initializeTestEnvironment } from '@firebase/rules-unit-testing';
import { doc, setDoc } from 'firebase/firestore';
import { groupPath } from './fixtures.js';
import { syntheticJapanesePng } from './ocr-fixture.js';

for(const scenario of ['failure','save-first','cancel'])test('未処理分だけ再試行する（'+scenario+'）', async ({page})=>{
  const saveFirst=scenario==='save-first',cancel=scenario==='cancel';
  const quote=text=>JSON.stringify(text).replace(/[^\x00-\x7f]/g,c=>'\\u'+c.charCodeAt(0).toString(16).padStart(4,'0'));
  const firstName=saveFirst?'架空の棚 SAVE-101':'架空の棚 FIRST-101';
  const first=quote('商品名: '+firstName+'\n型番: '+(saveFirst?'SAVE-101':'FIRST-101')+'\n価格: 12,000円');
  const second=quote('商品名: 架空の机 NEXT-202\n型番: NEXT-202\n価格: 22,000円');
  await page.route('**/ocr/tesseract.min.js',route=>route.fulfill({
    contentType:'application/javascript; charset=utf-8',
    body:`window.mockOcrCalls=0;window.Tesseract={createWorker:async()=>({setParameters:async()=>{},recognize:async()=>{
      const n=++window.mockOcrCalls;if(n===2){if(${cancel})return new Promise(()=>{});throw Error('OCR fixture failure');}
      return {data:{text:n===1?${first}:${second}}};
    },terminate:async()=>{}})};`,
  }));
  await page.goto('/');
  const opened=page.waitForEvent('popup');
  await page.getByRole('button',{name:'Googleでログイン'}).click();
  const popup=await opened;
  await popup.waitForURL(/\/emulator\/auth\/handler/);
  await popup.getByRole('button',{name:'Add new account'}).click();
  await popup.locator('#email-input').fill('demo-ocr-bulk-failed-retry-'+scenario+'@example.invalid');
  await popup.locator('#sign-in').click();
  await expect(page.getByText('共有ノートにアクセスできません。',{exact:false})).toBeVisible();
  await page.getByText('管理者に伝える登録用UID').click();
  const uid=await page.locator('.uid').innerText();
  const fixture=await initializeTestEnvironment({projectId:'demo-newlife',firestore:{rules:await readFile('firestore.rules','utf8')}});
  try {
    await fixture.withSecurityRulesDisabled(async admin=>{
      await setDoc(doc(admin.firestore(),groupPath),{memberUids:[uid, 'demo-unused-ocr-bulk-failed-retry-uid']});
    });
  } finally { await fixture.cleanup(); }
  await page.getByRole('button',{name:'アクセスを再確認'}).click();
  await expect(page.getByText('同期済み',{exact:true})).toBeVisible();
  await selectLegacyLayout(page);
  await page.getByRole('button',{name:'画像からまとめて登録',exact:true}).click();
  const dialog=page.getByRole('dialog',{name:'画像からまとめて登録'});
  const images=['first.png','second.png'].map(name=>({name,mimeType:'image/png',buffer:Buffer.from(syntheticJapanesePng,'base64')}));
  await dialog.getByLabel('まとめて読み取る画像',{exact:true}).setInputFiles(images);
  if(cancel){
    await expect.poll(()=>page.evaluate(()=>window.mockOcrCalls)).toBe(2);
    await dialog.getByRole('button',{name:'読み取りを中止',exact:true}).click();
    await expect(dialog.getByRole('alert')).toContainText('読み取りを中止しました');
  }else await expect(dialog.getByRole('alert')).toContainText('OCR fixture failure');
  const cards=dialog.locator('article.bulk-candidate');
  await expect(cards).toHaveCount(1);
  await expect(cards.first()).toContainText(firstName);
  const retry=dialog.getByRole('button',{name:'読み取れなかった1枚を再試行',exact:true});
  if(saveFirst){
    await cards.first().getByRole('button',{name:'この候補を登録する',exact:true}).click();
    await expect(cards).toHaveCount(0);
    await expect(dialog).toBeVisible();
    await expect(retry).toBeVisible();
    await expect(dialog.getByText(/再試行待ちの画像が1枚あります/)).toBeVisible();
    await expect(dialog.getByRole('button',{name:'残りの未登録内容を破棄して終了'})).toHaveCount(0);
    page.once('dialog',d=>d.dismiss());
    await dialog.getByRole('button',{name:'閉じる',exact:true}).click();
    await expect(retry).toBeVisible();
  }
  await retry.click();
  await expect(cards).toHaveCount(saveFirst?1:2);
  if(!saveFirst)await expect(cards.first()).toContainText(firstName);
  await expect(cards.last()).toContainText('架空の机 NEXT-202');
  await expect(retry).toHaveCount(0);
  expect(await page.evaluate(()=>window.mockOcrCalls)).toBe(3);
});
