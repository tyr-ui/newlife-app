import {selectLegacyLayout} from './legacy-layout-fixture.js';
import { readFile } from 'node:fs/promises';
import { expect, test } from '@playwright/test';
import { initializeTestEnvironment } from '@firebase/rules-unit-testing';
import { doc, setDoc } from 'firebase/firestore';
import { groupPath } from './fixtures.js';

for(const mode of ['legacy','standard'])test('OCRの候補は価格の確認欄を見てから個別登録できる（'+mode+'）', async ({page})=>{
  if(mode==='standard')await page.setViewportSize({width:320,height:700});
  async function openBulk(){
    if(mode==='standard'){
      await page.getByRole('navigation',{name:'主な画面'}).getByRole('button',{name:'記録',exact:true}).click();
      await page.getByRole('dialog',{name:'何を記録しますか？'}).getByRole('button',{name:'画像からまとめて登録',exact:true}).click();
    }else{
      await page.getByRole('button',{name:'画像からまとめて登録',exact:true}).click();
    }
  }
  await page.goto('/');
  const opened=page.waitForEvent('popup');
  await page.getByRole('button',{name:'Googleでログイン'}).click();
  const popup=await opened;
  await popup.waitForURL(/\/emulator\/auth\/handler/);
  await popup.getByRole('button',{name:'Add new account'}).click();
  await popup.locator('#email-input').fill('demo-ocr-ui-review-'+mode+'@example.invalid');
  await popup.locator('#sign-in').click();
  await expect(page.getByText('共有ノートにアクセスできません。',{exact:false})).toBeVisible();
  await page.getByText('管理者に伝える登録用UID').click();
  const uid=await page.locator('.uid').innerText();
  const fixture=await initializeTestEnvironment({projectId:'demo-newlife',firestore:{rules:await readFile('firestore.rules','utf8')}});
  try {
    await fixture.withSecurityRulesDisabled(async admin=>{
      await setDoc(doc(admin.firestore(),groupPath),{memberUids:[uid, 'demo-unused-ocr-review-uid']});
    });
  } finally { await fixture.cleanup(); }
  await page.getByRole('button',{name:'アクセスを再確認'}).click();
  await expect(page.getByText('同期済み',{exact:true})).toBeVisible();
  if(mode==='legacy')await selectLegacyLayout(page);
  else await expect(page.locator('.daily-home-live')).toBeVisible();
  const productName='架空OCR UI照明 '+mode,model='REV-177-'+mode;
  await openBulk();
  const dialog=page.getByRole('dialog',{name:'画像からまとめて登録'});
  await dialog.getByLabel('一括認識テキスト（貼り付け可）').fill('商品名: '+productName+'\n型番: '+model+'\n税込価格: 5000円');
  await dialog.getByRole('button',{name:'候補を抽出する'}).click();
  const candidate=dialog.locator('article.bulk-candidate').filter({hasText:productName});
  const price=candidate.getByLabel('価格を直接入力（円）');
  const add=candidate.getByRole('button',{name:'この候補を登録する',exact:true});
  await expect(price).toHaveValue('5000');
  await expect(add).toBeEnabled();
  const priceNode=await price.elementHandle();
  expect(await add.evaluate((button,field)=>Boolean(field.compareDocumentPosition(button)&Node.DOCUMENT_POSITION_FOLLOWING),priceNode)).toBe(true);
  await price.fill('5200');
  const prompts=[];
  const capture=prompt=>{prompts.push(prompt.message());return prompt.dismiss()};
  page.on('dialog',capture);
  await add.click();
  await expect(dialog).toHaveCount(0);
  await expect(page.getByText('1件を共有ノートに反映しました。',{exact:true})).toBeVisible();
  expect(prompts).toEqual([]);
  await openBulk();
  await dialog.getByRole('combobox',{name:/読み取り対象/}).selectOption('price');
  await dialog.getByLabel('一括認識テキスト（貼り付け可）').fill('27,840.');
  await dialog.getByRole('button',{name:'候補を抽出する'}).click();
  await dialog.getByRole('button',{name:'27,840円を使う（数字から推定）',exact:true}).click();
  const amountOnly=dialog.locator('article.bulk-candidate');
  await amountOnly.getByLabel('品目名（新規の場合）',{exact:true}).fill('架空の単独読取 '+mode);
  await amountOnly.getByRole('button',{name:'この候補を登録する',exact:true}).click();
  await expect(dialog).toHaveCount(0);
  await expect(page.getByText('1件を共有ノートに反映しました。',{exact:true})).toBeVisible();
  expect(prompts).toEqual([]);
  if(mode==='standard'){
    await expect(page.locator('.daily-home-live')).toBeVisible();
    expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1)).toBe(true);
  }
  page.off('dialog',capture);
});
