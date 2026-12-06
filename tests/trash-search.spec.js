import {readFile} from 'node:fs/promises';
import {expect,test} from '@playwright/test';
import {initializeTestEnvironment} from '@firebase/rules-unit-testing';
import {doc,setDoc,serverTimestamp,writeBatch} from 'firebase/firestore';
import {groupPath,rowPath} from './fixtures.js';
test('ゴミ箱の表示対象すべてから絞り込み、元の20件に戻せる',async({page})=>{
  await page.goto('/');
  const opened=page.waitForEvent('popup');
  await page.getByRole('button',{name:'Googleでログイン'}).click();
  const popup=await opened;
  await popup.waitForURL(/\/emulator\/auth\/handler/);
  await popup.getByRole('button',{name:'Add new account'}).click();
  await popup.locator('#email-input').fill('demo-ocr-trash-search@example.invalid');
  await popup.locator('#sign-in').click();
  await expect(page.getByText('共有ノートにアクセスできません。',{exact:false})).toBeVisible();
  await page.getByText('管理者に伝える登録用UID').click();
  const uid=await page.locator('.uid').innerText();
  const fixture=await initializeTestEnvironment({projectId:'demo-newlife',firestore:{rules:await readFile('firestore.rules','utf8')}});
  try {
    await fixture.withSecurityRulesDisabled(async admin=>{
      const db=admin.firestore();
      await setDoc(doc(db,groupPath),{memberUids:[uid,'demo-unused-trash-search-uid']});
      const batch=writeBatch(db);
      for(let n=0;n<24;n++){
        const id='search-trash-'+String(n).padStart(2,'0');
        batch.set(doc(db,rowPath('items~'+id)),{kind:'items',json:JSON.stringify({id,name:'架空の廃棄品 '+n+(n===23?' ＡＢＣ９９':'')}),deleted:true,revision:1,updatedBy:uid,updatedAt:serverTimestamp()});
      }
      await batch.commit();
    });
  } finally {await fixture.cleanup();}
  await page.getByRole('button',{name:'アクセスを再確認'}).click();
  await expect(page.getByText('同期済み',{exact:true})).toBeVisible();
  await page.getByRole('button',{name:'設定・バックアップ',exact:true}).first().click();
  await expect(page.getByRole('searchbox',{name:'ゴミ箱内を検索'})).toHaveCount(0);
  await page.getByRole('button',{name:/ゴミ箱（\d+件）を開く/}).click();
  await expect(page.getByRole('button',{name:'復元',exact:true})).toHaveCount(20);
  const search=page.getByRole('searchbox',{name:'ゴミ箱内を検索'});
  await search.fill('abc99');
  await expect(page.getByText(/ＡＢＣ９９/)).toBeVisible();
  await expect(page.getByRole('button',{name:'復元',exact:true})).toHaveCount(1);
  await search.fill('abc99　買い物　廃棄品');
  await expect(page.getByText(/ＡＢＣ９９/)).toBeVisible();
  await expect(page.getByRole('button',{name:'復元',exact:true})).toHaveCount(1);
  await search.fill('abc99　手続き');
  await expect(page.getByRole('button',{name:'復元',exact:true})).toHaveCount(0);
  await search.fill('存在しない削除品');
  await expect(page.getByText('検索条件に一致する項目はありません。')).toBeVisible();
  await page.getByRole('button',{name:/ゴミ箱（\d+件）を閉じる/}).click();
  await expect(search).toHaveCount(0);
  await page.getByRole('button',{name:/ゴミ箱（\d+件）を開く/}).click();
  await expect(search).toHaveValue('');
  await expect(page.getByRole('button',{name:'復元',exact:true})).toHaveCount(20);
});
