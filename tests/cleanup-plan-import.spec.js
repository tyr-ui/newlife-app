import {readFile} from 'node:fs/promises';
import {test,expect} from '@playwright/test';
import {initializeTestEnvironment} from '@firebase/rules-unit-testing';
import {doc,getDoc,setDoc,deleteDoc} from 'firebase/firestore';
import {groupPath,rowPath} from './fixtures.js';
import {pack} from '../src/model.js';

test('整理計画の確認・取消・競合拒否・反映をエミュレーター画面から検証',async({page})=>{
 test.setTimeout(120000);
 const fixture=await initializeTestEnvironment({projectId:'demo-newlife',firestore:{rules:await readFile('firestore.rules','utf8')}});
 const a={id:'cleanup-ui-task',title:'架空の訂正',completed:true,status:'完了'},b={id:'cleanup-ui-question',title:'架空の重複',checked:false},c={id:'cleanup-ui-item',name:'架空の不足'};
 const operations=[{kind:'tasks',before:a,after:{...a,completed:false,status:'未着手'},deleted:false,reason:'架空の完了訂正'},{kind:'questions',before:b,after:b,deleted:true,reason:'架空の重複整理'},{kind:'items',before:null,after:c,deleted:false,reason:'架空の追加'}];
 const keys=['tasks~'+a.id,'questions~'+b.id,'items~'+c.id],admin=async fn=>{let value;await fixture.withSecurityRulesDisabled(async ctx=>{value=await fn(ctx.firestore())});return value};
 let originalGroup,seeded=false;
 try{
  await page.goto('/');const popupEvent=page.waitForEvent('popup');await page.getByRole('button',{name:'Googleでログイン'}).click();const popup=await popupEvent;
  await popup.waitForURL(/\/emulator\/auth\/handler/,{waitUntil:'load'});await popup.getByRole('button',{name:'Add new account'}).click();await popup.locator('#email-input').fill('demo-cleanup-ui@example.invalid');await popup.locator('#sign-in').click();
  await expect(page.getByText('共有ノートにアクセスできません。',{exact:false})).toBeVisible();await page.getByText('管理者に伝える登録用UID').click();const uid=await page.locator('.uid').innerText();
  await admin(async db=>{originalGroup=await getDoc(doc(db,groupPath));for(const key of keys)expect((await getDoc(doc(db,rowPath(key)))).exists()).toBe(false);seeded=true;await setDoc(doc(db,groupPath),{memberUids:[uid,'demo-cleanup-ui-partner']});for(const [kind,data] of [['tasks',a],['questions',b]]){const {key,...payload}=pack({kind,data});await setDoc(doc(db,rowPath(key)),{...payload,revision:1,updatedBy:uid,updatedAt:new Date()})}});
  await page.getByRole('button',{name:'アクセスを再確認'}).click();await expect(page.getByText('同期済み',{exact:true})).toBeVisible({timeout:15000});
  await page.getByRole('button',{name:'設定・バックアップ',exact:true}).first().click();
  const file=page.getByLabel('取り込むJSONを選ぶ'),dialog=page.getByRole('dialog',{name:'取り込む内容を確認'});
  const upload=ops=>file.setInputFiles({name:'synthetic-cleanup.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify({type:'newlife-cleanup-plan',version:1,operations:ops}))});
  const read=()=>admin(async db=>Promise.all(keys.map(async key=>(await getDoc(doc(db,rowPath(key)))).data())));
  const ack=dialog.getByLabel('対象と変更理由を確認し、共有ノートに反映する'),apply=dialog.getByRole('button',{name:'共有ノートに取り込む'});
  await expect(page.getByLabel('保存したJSONの形式を確認')).not.toBeVisible();
  await page.getByText('バックアップの形式確認（取り込みしない）',{exact:true}).click();
  await page.getByLabel('保存したJSONの形式を確認').setInputFiles({name:'synthetic-cleanup.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify({type:'newlife-cleanup-plan',version:1,operations}))});
  await expect(page.getByRole('alert')).toContainText('上の「取り込むJSONを選ぶ」');
  await expect(dialog).toHaveCount(0);
  await page.getByText('バックアップの形式確認（取り込みしない）',{exact:true}).click();
  await upload(operations);await expect(dialog).toContainText('追加 1件');await expect(dialog).toContainText('ゴミ箱 1件');await expect(dialog).toContainText('架空の完了訂正');await expect(apply).toBeDisabled();
  await ack.check();await expect(apply).toBeEnabled();await dialog.getByRole('button',{name:'閉じる',exact:true}).click();await expect(dialog).toHaveCount(0);let [task,question,item]=await read();expect(task.revision).toBe(1);expect(question.deleted).toBe(false);expect(item).toBeUndefined();
  await upload(operations);await expect(ack).not.toBeChecked();await ack.check();
  const changed={...a,title:'架空の別端末追記'};
  await admin(async db=>{const {key,...payload}=pack({kind:'tasks',data:changed});await setDoc(doc(db,rowPath(key)),{...payload,revision:2,updatedBy:uid,updatedAt:new Date()})});
  await apply.click();await expect(dialog.getByRole('alert')).toBeVisible();[task,question,item]=await read();expect(task.revision).toBe(2);expect(question.deleted).toBe(false);expect(item).toBeUndefined();
  await dialog.getByRole('button',{name:'閉じる',exact:true}).click();await upload(operations);await expect(page.getByRole('alert')).toContainText('全件を中止');await expect(dialog).toHaveCount(0);
  await upload([{...operations[0],before:changed,after:{...changed,completed:false,status:'未着手'}},...operations.slice(1)]);await expect(ack).not.toBeChecked();await ack.check();await apply.click();await expect(page.getByText('共有ノートに取り込みました。')).toBeVisible();
  [task,question,item]=await read();expect(JSON.parse(task.json).title).toBe(changed.title);expect(JSON.parse(task.json).completed).toBe(false);expect(question.deleted).toBe(true);expect(JSON.parse(item.json).name).toBe(c.name);
  const revised=[{...operations[0],before:changed,after:{...changed,completed:false,status:'未着手'}},...operations.slice(1)];
  const revisions=[task.revision,question.revision,item.revision];
  await upload(revised);await expect(page.getByText(/全3件が反映済みです。再取り込みは不要です。/)).toBeVisible();await expect(dialog).toHaveCount(0);
  expect((await read()).map(r=>r.revision)).toEqual(revisions);
  const extra={...revised[0],before:revised[0].after,after:{...revised[0].after,detail:'架空の追加変更'}};
  await upload([extra,...revised.slice(1)]);await expect(dialog).toContainText('今回反映 1件 ／ 反映済み 2件');await expect(ack).not.toBeChecked();await ack.check();await apply.click();
  await expect(page.getByText(/今回1件、反映済み2件/)).toBeVisible();
  [task,question,item]=await read();expect(task.revision).toBe(revisions[0]+1);expect(question.revision).toBe(revisions[1]);expect(item.revision).toBe(revisions[2]);
 }finally{
  try{if(seeded)await admin(async db=>{for(const key of keys)await deleteDoc(doc(db,rowPath(key)));if(originalGroup.exists())await setDoc(doc(db,groupPath),originalGroup.data());else await deleteDoc(doc(db,groupPath))})}finally{await fixture.cleanup()}
 }
});
