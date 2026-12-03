import {readFile} from 'node:fs/promises';
import {expect,test} from '@playwright/test';
import {initializeTestEnvironment} from '@firebase/rules-unit-testing';
import {doc,setDoc,Timestamp,writeBatch} from 'firebase/firestore';
import {groupPath,rowPath} from './fixtures.js';

test('ゴミ箱は開いたときだけ表示し、最近の項目を最初のページに出す',async({page})=>{
  await page.goto('/');
  const opened=page.waitForEvent('popup');
  await page.getByRole('button',{name:'Googleでログイン'}).click();
  const popup=await opened;
  await popup.waitForURL(/\/emulator\/auth\/handler/);
  await popup.getByRole('button',{name:'Add new account'}).click();
  await popup.locator('#email-input').fill('demo-trash-recent-order@example.invalid');
  await popup.locator('#sign-in').click();
  await expect(page.getByText('共有ノートにアクセスできません。',{exact:false})).toBeVisible();
  await page.getByText('管理者に伝える登録用UID').click();
  const uid=await page.locator('.uid').innerText();
  const fixture=await initializeTestEnvironment({projectId:'demo-newlife',firestore:{rules:await readFile('firestore.rules','utf8')}});
  try {
    await fixture.withSecurityRulesDisabled(async admin=>{
      const db=admin.firestore();
      await setDoc(doc(db,groupPath),{memberUids:[uid,'demo-unused-trash-order-uid']});
      const batch=writeBatch(db);
      const row=(id,name,ms)=>batch.set(doc(db,rowPath('items~'+id)),{kind:'items',json:JSON.stringify({id,name,status:'検討中'}),deleted:true,revision:2,updatedBy:uid,updatedAt:Timestamp.fromMillis(ms)});
      for(let i=0;i<22;i++)row('a-old-'+String(i).padStart(2,'0'),'架空ゴミ箱の照明 '+String(i).padStart(2,'0'),1700000000000+i*1000);
      row('z-recent','架空ゴミ箱の照明 最新',1700001000000);
      await batch.commit();
    });
  } finally {await fixture.cleanup();}
  await page.getByRole('button',{name:'アクセスを再確認'}).click();
  await expect(page.getByText('同期済み',{exact:true})).toBeVisible();
  await page.getByRole('button',{name:'設定・バックアップ',exact:true}).click();
  const trash=page.getByRole('button',{name:'ゴミ箱（23件）を開く',exact:true});
  await expect(page.getByText('架空ゴミ箱の照明 最新',{exact:false})).toHaveCount(0);
  await trash.click();
  const items=page.locator('ul.trash li');
  await expect(items).toHaveCount(20);
  await expect(items.first()).toContainText('架空ゴミ箱の照明 最新');
  await expect(items.nth(1)).toContainText('架空ゴミ箱の照明 21');
  await page.getByRole('searchbox',{name:'ゴミ箱内を検索'}).fill('照明');
  await expect(items.first()).toContainText('架空ゴミ箱の照明 最新');
  await page.getByRole('button',{name:'さらに3件表示',exact:true}).click();
  await expect(items).toHaveCount(23);
});
