import {selectLegacyLayout} from './legacy-layout-fixture.js';
import {readFile} from 'node:fs/promises';
import {expect,test} from '@playwright/test';
import {initializeTestEnvironment} from '@firebase/rules-unit-testing';
import {collection,doc,getDocs,setDoc,serverTimestamp} from 'firebase/firestore';
import {groupPath,rowPath} from './fixtures.js';

test('一括OCRの新規商品は既存の分類をドロップダウンから選べる',async({page})=>{
  await page.goto('/');
  const opened=page.waitForEvent('popup');
  await page.getByRole('button',{name:'Googleでログイン'}).click();
  const popup=await opened;
  await popup.waitForURL(/\/emulator\/auth\/handler/);
  await popup.getByRole('button',{name:'Add new account'}).click();
  await popup.locator('#email-input').fill('demo-ocr-item-category@example.invalid');
  await popup.locator('#sign-in').click();
  await expect(page.getByText('共有ノートにアクセスできません。',{exact:false})).toBeVisible();
  await page.getByText('管理者に伝える登録用UID').click();
  const uid=await page.locator('.uid').innerText();
  const fixture=await initializeTestEnvironment({projectId:'demo-newlife',firestore:{rules:await readFile('firestore.rules','utf8')}});
  const label='架空OCR分類の例';
  try {
    await fixture.withSecurityRulesDisabled(async admin=>{
      const db=admin.firestore();
      await setDoc(doc(db,groupPath),{memberUids:[uid,'demo-unused-ocr-item-category-uid']});
      await setDoc(doc(db,rowPath('items~ocr-item-category-seed')),{kind:'items',json:JSON.stringify({id:'ocr-item-category-seed',name:label,category:'架空の生活家電',status:'検討中',purchasePlanned:true}),deleted:false,revision:1,updatedBy:uid,updatedAt:serverTimestamp()});
    });
  } finally {await fixture.cleanup();}
  await page.getByRole('button',{name:'アクセスを再確認'}).click();
  await expect(page.getByText('同期済み',{exact:true})).toBeVisible();
  await selectLegacyLayout(page);
  await page.getByRole('button',{name:'画像からまとめて登録',exact:true}).click();
  const dialog=page.getByRole('dialog',{name:'画像からまとめて登録'});
  await dialog.getByLabel('一括認識テキスト（貼り付け可）').fill('商品名: 架空の機器 ABC-123\n税込価格: 5000円');
  await dialog.getByRole('button',{name:'候補を抽出する'}).click();

  await dialog.getByText('別のページの文字を追加',{exact:true}).click();
  await dialog.getByLabel('追加するページの文字').fill('商品名: 架空の別機器 XY-456\n税込価格: 8000円');
  await dialog.getByRole('button',{name:'候補に追加する'}).click();
  const first=dialog.locator('article.bulk-candidate').filter({hasText:'架空の機器 ABC-123'});
  await first.getByRole('combobox',{name:'分類',exact:true}).selectOption('__new_category__');
  await first.getByRole('textbox',{name:'新しい分類名',exact:true}).fill('最初の候補の分類');
  await first.getByText('候補を修正・元の文字を確認',{exact:true}).click();
  await first.getByRole('button',{name:'この候補を除外',exact:true}).click();
  const item=dialog.locator('article.bulk-candidate').filter({hasText:'架空の別機器 XY-456'});
  await expect(item.getByRole('textbox',{name:'新しい分類名',exact:true})).toHaveCount(0);
  const selection=item.getByRole('combobox',{name:'分類',exact:true});
  await expect(selection.getByRole('option',{name:'架空の生活家電',exact:true})).toHaveCount(1);
  await selection.selectOption('__new_category__');
  await item.getByRole('textbox',{name:'新しい分類名',exact:true}).fill('架空の別分類');
  await selection.selectOption({label:'架空の生活家電'});
  await item.getByRole('button',{name:'この候補を登録する',exact:true}).click();
  await expect(dialog).toHaveCount(0);
  await expect(page.getByText('1件を共有ノートに反映しました。',{exact:true})).toBeVisible();
  const resultDb=await initializeTestEnvironment({projectId:'demo-newlife',firestore:{rules:await readFile('firestore.rules','utf8')}});
  try {
    await resultDb.withSecurityRulesDisabled(async admin=>{
      const snap=await getDocs(collection(admin.firestore(),groupPath,'records'));
      const saved=snap.docs.map(row=>JSON.parse(row.data().json)).find(row=>row.name==='架空の別機器 XY-456');
      expect(saved?.category).toBe('架空の生活家電');
    });
  } finally {await resultDb.cleanup();}
});
