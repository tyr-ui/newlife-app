import {selectLegacyLayout} from './legacy-layout-fixture.js';
import {readFile} from 'node:fs/promises';
import {expect,test} from '@playwright/test';
import {initializeTestEnvironment} from '@firebase/rules-unit-testing';
import {doc,setDoc,serverTimestamp} from 'firebase/firestore';
import {groupPath,rowPath} from './fixtures.js';

test('金額だけのOCR候補で登録先を解除すると手入力へ安全に戻る',async({page})=>{
  await page.goto('/');
  const opened=page.waitForEvent('popup');
  await page.getByRole('button',{name:'Googleでログイン'}).click();
  const popup=await opened;
  await popup.waitForURL(/\/emulator\/auth\/handler/);
  await popup.getByRole('button',{name:'Add new account'}).click();
  await popup.locator('#email-input').fill('demo-ocr-price-target-reset@example.invalid');
  await popup.locator('#sign-in').click();
  await expect(page.getByText('共有ノートにアクセスできません。',{exact:false})).toBeVisible();
  await page.getByText('管理者に伝える登録用UID').click();
  const uid=await page.locator('.uid').innerText();
  const fixture=await initializeTestEnvironment({projectId:'demo-newlife',firestore:{rules:await readFile('firestore.rules','utf8')}});
  const label='架空OCR照合先';
  try {
    await fixture.withSecurityRulesDisabled(async admin=>{
      const db=admin.firestore();
      await setDoc(doc(db,groupPath),{memberUids:[uid,'demo-unused-price-target-uid']});
      await setDoc(doc(db,rowPath('items~price-target-reset')),{kind:'items',json:JSON.stringify({id:'price-target-reset',name:label,status:'検討中',purchasePlanned:true}),deleted:false,revision:1,updatedBy:uid,updatedAt:serverTimestamp()});
    });
  } finally {await fixture.cleanup();}
  await page.getByRole('button',{name:'アクセスを再確認'}).click();
  await expect(page.getByText('同期済み',{exact:true})).toBeVisible();
  await selectLegacyLayout(page);
  await page.getByRole('button',{name:'画像からまとめて登録',exact:true}).click();
  const dialog=page.getByRole('dialog',{name:'画像からまとめて登録'});
  await dialog.getByLabel('一括認識テキスト（貼り付け可）').fill('18.490\n8,990円');
  await dialog.getByRole('button',{name:'候補を抽出する'}).click();
  await dialog.getByRole('button',{name:'18,490円を使う（数字から推定）',exact:true}).click();
  const target=dialog.getByLabel('購入候補の登録先');
  const key=await target.locator('option').filter({hasText:label}).getAttribute('value');
  const name=dialog.getByLabel('品目名（新規の場合）',{exact:true});
  const model=dialog.getByLabel('商品名・型番（任意で詳細を入力）',{exact:true});
  await target.selectOption(key);
  await expect(name).toHaveValue(label);
  await target.selectOption('');
  await expect(name).toHaveValue('');
  await expect(model).toHaveValue('');
  await expect(dialog.getByRole('heading',{name:'1件の候補（登録可能 0件）'})).toBeVisible();
  await name.fill('架空の別商品');
  await model.fill('MANUAL-321');
  await target.selectOption(key);
  await target.selectOption('');
  await expect(name).toHaveValue('架空の別商品');
  await expect(model).toHaveValue('MANUAL-321');
  await expect(dialog.getByLabel('確認した金額（円）',{exact:true})).toHaveValue('18490');
});
