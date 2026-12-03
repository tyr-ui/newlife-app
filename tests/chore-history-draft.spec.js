import {readFile} from 'node:fs/promises';
import {expect,test} from '@playwright/test';
import {initializeTestEnvironment} from '@firebase/rules-unit-testing';
import {doc,setDoc,serverTimestamp} from 'firebase/firestore';
import {groupPath,rowPath} from './fixtures.js';

test('家事履歴は開いたときだけ20件ずつ表示し、編集破棄の取消で入力を保護する',async({page})=>{
 await page.goto('/');
 const opened=page.waitForEvent('popup');
 await page.getByRole('button',{name:'Googleでログイン'}).click();
 const popup=await opened;
 await popup.waitForURL(/\/emulator\/auth\/handler/);
 await popup.getByRole('button',{name:'Add new account'}).click();
 await popup.locator('#email-input').fill('demo-chore-history-draft@example.invalid');
 await popup.locator('#sign-in').click();
 await expect(page.getByText('共有ノートにアクセスできません。',{exact:false})).toBeVisible();
 await page.getByText('管理者に伝える登録用UID').click();
 const uid=await page.locator('.uid').innerText();
 const fixture=await initializeTestEnvironment({projectId:'demo-newlife',firestore:{rules:await readFile('firestore.rules','utf8')}});
 try{
  await fixture.withSecurityRulesDisabled(async admin=>{
   const db=admin.firestore();
   await setDoc(doc(db,groupPath),{memberUids:[uid,'demo-unused-chore-history-uid']});
   const id='chore-history-demo',history=Array.from({length:25},(_,n)=>{const day='2026-01-'+String(n+1).padStart(2,'0');return [day,day,uid]});
   await setDoc(doc(db,rowPath('chores~'+id)),{kind:'chores',json:JSON.stringify({id,title:'架空の履歴確認家事',category:'掃除',interval:7,mode:'done',nextDue:'2027-01-01',active:true,assignee:'',notes:'',url:'',history}),deleted:false,revision:1,updatedBy:uid,updatedAt:serverTimestamp()});
  });
 }finally{await fixture.cleanup()}
 await page.getByRole('button',{name:'アクセスを再確認'}).click();
 await expect(page.getByText('同期済み',{exact:true})).toBeVisible();
 await page.getByRole('navigation',{name:'主な画面'}).getByRole('button',{name:'家事',exact:true}).click();
 const card=page.locator('article').filter({has:page.getByRole('heading',{name:'架空の履歴確認家事'})});
 const history=card.locator('.chore-history'),entries=history.locator('.chore-history-entry');
 await expect(entries).toHaveCount(0);
 await history.getByText('完了履歴（25件）',{exact:true}).click();
 await expect(entries).toHaveCount(20);
 await expect(entries.first()).toContainText('2026-01-25');
 await expect(entries.last()).toContainText('2026-01-06');
 await history.getByRole('button',{name:'古い履歴をさらに表示（残り5件）'}).click();
 await expect(entries).toHaveCount(25);
 await expect(entries.last()).toContainText('2026-01-01');
 await history.getByText('完了履歴（25件）',{exact:true}).click();
 await expect(entries).toHaveCount(0);
 await card.getByRole('button',{name:'編集',exact:true}).click();
 const dialog=page.getByRole('dialog'),title=dialog.getByLabel('家事名');
 await title.fill('架空の未保存変更');
 page.once('dialog',async prompt=>{expect(prompt.message()).toContain('未保存の入力');await prompt.dismiss()});
 await dialog.getByRole('button',{name:'閉じる',exact:true}).click();
 await expect(title).toHaveValue('架空の未保存変更');
 page.once('dialog',prompt=>prompt.accept());
 await dialog.getByRole('button',{name:'閉じる',exact:true}).click();
 await expect(dialog).toHaveCount(0);
 await expect(card.getByRole('heading',{name:'架空の履歴確認家事'})).toBeVisible();
 await card.getByRole('button',{name:'編集',exact:true}).click();
 await expect(title).toHaveValue('架空の履歴確認家事');
 await dialog.getByRole('button',{name:'閉じる',exact:true}).click();
});
