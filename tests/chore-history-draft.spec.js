import {selectLegacyLayout} from './legacy-layout-fixture.js';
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
 const firestore={rules:await readFile('firestore.rules','utf8')};
 const fixture=await initializeTestEnvironment({projectId:'demo-newlife',firestore});
 const id='chore-history-demo',fixtureHistory=Array.from({length:25},(_,n)=>{const day='2026-01-'+String(n+1).padStart(2,'0');return [day,day,uid]});
 const data={id,title:'架空の履歴確認家事',category:'掃除',interval:7,mode:'done',nextDue:'2027-01-01',active:true,assignee:'',notes:'',url:'',history:fixtureHistory};
 try{
  await fixture.withSecurityRulesDisabled(async admin=>{
   const db=admin.firestore();
   await setDoc(doc(db,groupPath),{memberUids:[uid,'demo-unused-chore-history-uid']});
   await setDoc(doc(db,rowPath('chores~'+id)),{kind:'chores',json:JSON.stringify(data),deleted:false,revision:1,updatedBy:uid,updatedAt:serverTimestamp()});
   const fullHistory=Array.from({length:365},(_,n)=>{const day=new Date(Date.UTC(2025,0,1+n)).toISOString().slice(0,10);return [day,day,uid]});
   await setDoc(doc(db,rowPath('chores~chore-full-history')),{kind:'chores',json:JSON.stringify({...data,id:'chore-full-history',title:'架空の履歴上限家事',history:fullHistory}),deleted:false,revision:1,updatedBy:uid,updatedAt:serverTimestamp()});
  });
 }finally{await fixture.cleanup()}
 await page.getByRole('button',{name:'アクセスを再確認'}).click();
 await expect(page.getByText('同期済み',{exact:true})).toBeVisible();
 await selectLegacyLayout(page);
 await page.getByRole('navigation',{name:'主な画面'}).getByRole('button',{name:'家事',exact:true}).click();
 const fullCard=page.locator('article').filter({has:page.getByRole('heading',{name:'架空の履歴上限家事',exact:true})});
 await expect(fullCard.getByRole('button',{name:'履歴上限に到達',exact:true})).toBeDisabled();
 await expect(fullCard.getByText('完了履歴が365件に達しました。履歴を残すため、この項目を停止し、新しい項目を追加してください。',{exact:true})).toBeVisible();
 await expect(fullCard.locator('.chore-history-entry')).toHaveCount(0);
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
 await dialog.getByRole('button',{name:'閉じる',exact:true}).click();
 const discard=dialog.getByRole('region',{name:'家事の未保存入力の確認'});
 await expect(discard.getByRole('alert')).toContainText('未保存の入力');
 await discard.getByRole('button',{name:'入力を続ける'}).click();
 await expect(title).toHaveValue('架空の未保存変更');await expect(title).toBeFocused();
 await dialog.getByRole('button',{name:'閉じる',exact:true}).click();
 await discard.getByRole('button',{name:'入力を破棄して閉じる'}).click();
 await expect(dialog).toHaveCount(0);
 await expect(card.getByRole('heading',{name:'架空の履歴確認家事'})).toBeVisible();
 await card.getByRole('button',{name:'編集',exact:true}).click();
 await expect(title).toHaveValue('架空の履歴確認家事');
 await title.fill('架空の同期中の下書き');
 const peer=await initializeTestEnvironment({projectId:'demo-newlife',firestore});
 try{
  await peer.withSecurityRulesDisabled(admin=>setDoc(doc(admin.firestore(),rowPath('chores~'+id)),{
   kind:'chores',json:JSON.stringify({...data,title:'架空の別端末の変更'}),revision:2,deleted:false,updatedBy:'demo-unused-chore-history-uid',updatedAt:serverTimestamp()
  }));
 }finally{await peer.cleanup()}
 await expect(dialog.getByRole('alert')).toContainText('入力内容は保持しています');
 await expect(dialog.getByRole('button',{name:'保存',exact:true})).toBeDisabled();
 await expect(title).toHaveValue('架空の同期中の下書き');
 await dialog.getByRole('button',{name:'閉じる',exact:true}).click();
 await discard.getByRole('button',{name:'入力を破棄して閉じる'}).click();
 const latestCard=page.locator('article').filter({has:page.getByRole('heading',{name:'架空の別端末の変更'})});
 await latestCard.getByRole('button',{name:'編集',exact:true}).click();
 await expect(title).toHaveValue('架空の別端末の変更');
 const interval=dialog.getByLabel('周期（日）');
 const save=dialog.getByRole('button',{name:'保存',exact:true});
 await expect(interval).toHaveValue('7');
 await interval.clear();
 await expect(interval).toHaveValue('');
 await save.click();
 await expect(dialog).toBeVisible();
 await expect(interval).toHaveValue('');
 await interval.fill('14');
 await save.click();
 await expect(dialog).toHaveCount(0);
 await expect(latestCard).toContainText('14日ごと');
 await expect(latestCard).toContainText('2027-01-01');
 // The store already suppresses identical writes after a transaction read.
 // Observe the actual transaction RPC for an edited save, then require that
 // an unchanged save never starts that same RPC.
 await latestCard.getByRole('button',{name:'編集',exact:true}).click();
 await interval.fill('15');
 const isTransactionRequest=request=>/\/(?:[^/?]*:)?(?:beginTransaction|batchGet|commit)(?:[/?]|$)/i.test(new URL(request.url()).pathname);
 let transactionRequests=0;
 const observe=request=>{if(isTransactionRequest(request))transactionRequests++};
 page.on('request',observe);
 try{
  await save.click();
  await expect(dialog).toHaveCount(0);
  await expect(latestCard).toContainText('15日ごと');
  expect(transactionRequests).toBeGreaterThan(0);
  await latestCard.getByRole('button',{name:'編集',exact:true}).click();
  await expect(interval).toHaveValue('15');
  transactionRequests=0;
  await save.click();
  await expect(dialog).toHaveCount(0);
  expect(transactionRequests).toBe(0);
  await expect(latestCard).toContainText('15日ごと');
 }finally{page.off('request',observe)}
 // The regular chore templates should behave like the consumable templates.
 const templates=page.locator('.chore-management details').filter({hasText:'家事テンプレートから追加'});
 await templates.getByText('家事テンプレートから追加',{exact:true}).click();
 const template=templates.locator('.row').filter({hasText:'洗濯槽の洗浄'});
 await template.getByRole('button',{name:'洗濯槽の洗浄を追加'}).click();
 await dialog.getByRole('button',{name:'保存',exact:true}).click();
 await expect(dialog).toHaveCount(0);
 await expect(template.getByRole('button',{name:'洗濯槽の洗浄を追加'})).toHaveCount(0);
 await template.getByRole('button',{name:'登録済みを確認',exact:true}).click();
 await expect(title).toHaveValue('洗濯槽の洗浄');
 await expect(dialog.getByRole('heading',{name:'家事を編集'})).toBeVisible();
 await dialog.getByLabel('有効',{exact:true}).uncheck();
 await dialog.getByRole('button',{name:'保存',exact:true}).click();
 await expect(dialog).toHaveCount(0);
 await template.getByRole('button',{name:'停止中の項目を確認',exact:true}).click();
 await expect(dialog.getByLabel('有効',{exact:true})).not.toBeChecked();
 await dialog.getByRole('button',{name:'閉じる',exact:true}).click();
 await expect(page.getByRole('heading',{name:'洗濯槽の洗浄',exact:true})).toHaveCount(1);
 // A successful action may remove its row from the current filtered list.
 await page.getByRole('button',{name:'＋ 家事を追加',exact:true}).click();
 await title.fill('架空の期限確認家事');
 const due=await dialog.getByLabel('次回予定日').inputValue();
 const next=new Date(Date.parse(due+'T00:00:00Z')+7*86400000).toISOString().slice(0,10);
 await save.click();await expect(dialog).toHaveCount(0);
 const dueCard=page.locator('article').filter({has:page.getByRole('heading',{name:'架空の期限確認家事',exact:true})});
 const filter=page.getByLabel('表示する家事');
 await filter.selectOption('due');
 await dueCard.getByRole('button',{name:'今日の完了を記録',exact:true}).click();
 await expect(dueCard).toHaveCount(0);
 const notice=page.getByTestId('chore-action-notice');
 await expect(notice).toContainText('「架空の期限確認家事」の完了を記録しました。次回予定：'+next);
 await filter.selectOption('all');await expect(dueCard).toContainText(next);
 await page.getByRole('button',{name:'＋ 家事を追加',exact:true}).click();
 await title.fill('架空の消耗品');await dialog.getByLabel('分類',{exact:true}).fill('消耗品');await save.click();await expect(dialog).toHaveCount(0);
 const supply=page.locator('article').filter({has:page.getByRole('heading',{name:'架空の消耗品',exact:true})});
 await supply.getByRole('button',{name:'買い足しが必要',exact:true}).click();await expect(notice).toContainText('買い足しの印を付けました');
 await filter.selectOption('restock');await supply.getByRole('button',{name:'買い足しの印を解除',exact:true}).click();await expect(supply).toHaveCount(0);await expect(notice).toContainText('「架空の消耗品」の買い足しの印を解除しました。');
 await filter.selectOption('all');
 await supply.getByRole('button',{name:'今日の残量確認を記録',exact:true}).click();
 await expect(supply.getByRole('button',{name:'今日は残量確認済み',exact:true})).toBeDisabled();
 await expect(dueCard.getByRole('button',{name:'今日は完了済み',exact:true})).toBeDisabled();
 await supply.getByRole('button',{name:'編集',exact:true}).click();
 await dialog.getByLabel('有効',{exact:true}).uncheck();
 await save.click();
 await expect(dialog).toHaveCount(0);
 const consumables=page.locator('.chore-management details').filter({hasText:'消耗品の残量確認を追加'});
 await consumables.locator('summary').click();
 const stopped=consumables.locator('.row').filter({hasText:'架空の消耗品'});
 await stopped.getByRole('button',{name:'停止中の項目を確認',exact:true}).click();
 await expect(title).toHaveValue('架空の消耗品');
 await expect(dialog.getByLabel('有効',{exact:true})).not.toBeChecked();

});
