import {test,expect} from '@playwright/test';
import {readFile} from 'node:fs/promises';
import {initializeTestEnvironment,assertFails,assertSucceeds} from '@firebase/rules-unit-testing';
import {doc,setDoc,getDocs,collection,writeBatch,Timestamp,getDoc,updateDoc,deleteDoc,serverTimestamp} from 'firebase/firestore';
import {createCandidateNotebook} from '../experiments/notebook-candidate.js';
import {planNotebookRestore,stageNotebookRestore} from '../experiments/notebook-candidate-backup.js';

test('連絡帳: 独立した2画面がエミュレーターで投稿を相互受信し第三者は拒否される',async({browser})=>{
 const base=await readFile('firestore.rules','utf8'),fragment=await readFile('experiments/notebook-production.rules.fragment','utf8'),marker='    match /newlifeGroups/shared {';
 expect(base.split(marker)).toHaveLength(2);
 expect(process.env.FIRESTORE_EMULATOR_HOST).toBeTruthy();
 const env=await initializeTestEnvironment({projectId:'demo-newlife-notebook-candidate-ui',firestore:{rules:base.replace(marker,()=>fragment+marker)}});
 const contexts=[];
 try{
  await env.clearFirestore();
  await env.withSecurityRulesDisabled(async c=>setDoc(doc(c.firestore(),'newlifeGroups/shared'),{memberUids:['trial-a','trial-b']}));
  async function actor(uid){
   const narrow=uid==='trial-b';
   const context=await browser.newContext({viewport:{width:narrow?320:390,height:700},colorScheme:narrow?'dark':'light'});contexts.push(context);
   await context.route('**/*',route=>{const u=new URL(route.request().url());return ['localhost','127.0.0.1'].includes(u.hostname)?route.continue():route.abort()});
   const page=await context.newPage();await page.goto('http://localhost:4173/experiments/notebook-candidate-harness.html?actor='+uid+'&theme='+(narrow?'dark':'light'));if(narrow)await page.evaluate(()=>document.documentElement.style.fontSize='125%');return page;
  }
  const A=await actor('trial-a'),B=await actor('trial-b');
  await A.getByLabel('新しいテーマ').fill('架空の旅行');
  await expect(A.getByRole('button',{name:'テーマを作成'})).toBeEnabled({timeout:20000});
  await A.getByRole('button',{name:'テーマを作成'}).click();
  for(const page of [A,B])await page.getByRole('button',{name:/架空の旅行/}).click();
  await A.getByLabel('メッセージ').fill('宿泊先の候補を比較');
  await B.getByLabel('メッセージ').fill('交通費を確認 '+ '架空の長い本文'.repeat(24));
  await Promise.all([A.getByRole('button',{name:'送信'}).click(),B.getByRole('button',{name:'送信'}).click()]);
  for(const [page,own,other] of [[A,'宿泊先の候補を比較','交通費を確認'],[B,'交通費を確認','宿泊先の候補を比較']]){
   await expect(page.locator('.notebook-message.own').filter({hasText:own})).toHaveCount(1);
   await expect(page.locator('.notebook-message:not(.own)').filter({hasText:other})).toHaveCount(1);
   expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
   const send=page.getByRole('button',{name:'送信',exact:true});
   expect((await send.boundingBox()).height).toBeGreaterThanOrEqual(44);
  }
  // Backdated synthetic messages with identical timestamps exercise document-ID tie breaking.
  await env.withSecurityRulesDisabled(async c=>{
   const db=c.firestore(),snapshot=await getDocs(collection(db,'newlifeGroups/shared/notebook'));
   expect(snapshot.size).toBe(1);
   const batch=writeBatch(db),parent=snapshot.docs[0].ref;
   for(let i=0;i<105;i++)batch.set(doc(collection(parent,'messages'),'history-'+String(i).padStart(3,'0')),{author:'trial-a',body:'架空履歴 '+String(i).padStart(3,'0'),createdAt:Timestamp.fromMillis(1700000000000)});
   await batch.commit();
  });
  const history=A.getByRole('button',{name:'以前の投稿を表示',exact:true});
  await expect(history).toBeEnabled({timeout:20000});
  await expect(A.locator('.notebook-message')).toHaveCount(100);
  await history.click();
  await expect(A.locator('.notebook-message')).toHaveCount(107);
  await expect(A.getByText('架空履歴 000',{exact:true})).toHaveCount(1);
  await expect(A.getByText('架空履歴 104',{exact:true})).toHaveCount(1);
  await expect(history).toHaveCount(0);
  await B.getByLabel('メッセージ').fill('履歴を開いた後の新着');
  await B.getByRole('button',{name:'送信'}).click();
  await expect(A.locator('.notebook-message')).toHaveCount(108);
  await expect(A.getByText('架空履歴 000',{exact:true})).toHaveCount(1);
  await expect(A.getByText('履歴を開いた後の新着',{exact:true})).toHaveCount(1);
  // A server-read backup must include older messages, not only the 100-row live window.
  const member=env.authenticatedContext('trial-a',{firebase:{sign_in_provider:'google.com'}}).firestore();
  const notebook=createCandidateNotebook(member,'trial-a'),backup=JSON.parse(await notebook.exportBackup(1));
  expect(backup).toMatchObject({format:'newlife-notebook-trial',version:1,consistency:'paged-non-atomic'});
  expect(backup).toMatchObject({order:'createdAt-asc-id-asc',exportedBy:'trial-a',source:{projectId:'demo-newlife-notebook-candidate-ui',groupPath:'newlifeGroups/shared',namespace:'notebook'}});
  expect(backup.topics).toHaveLength(1);expect(backup.topics[0].name).toBe('架空の旅行');
  const entries=backup.topics[0].messages;expect(entries).toHaveLength(108);expect(new Set(entries.map(r=>r.id)).size).toBe(108);
  expect(entries[0].id).toBe('history-000');expect(entries[104].id).toBe('history-104');
  expect(planNotebookRestore(JSON.stringify(backup),await notebook.exportBackup(1),backup.source)).toEqual({topics:{missing:0,identical:1,conflict:0},messages:{missing:0,identical:108,conflict:0},blocked:false,writeCount:0});
  // Stage against a synthetic missing-row copy, not against changed Firestore data.
  const missing=JSON.parse(JSON.stringify(backup));missing.topics[0].messages=missing.topics[0].messages.filter(r=>r.id!=='history-000');
  const missingJson=JSON.stringify(missing);
  const staged=stageNotebookRestore(JSON.stringify(backup),missingJson,missingJson,backup.source);
  expect(staged.addedMessages).toBe(1);expect(staged.writeCount).toBe(0);expect(staged.topics).toEqual(backup.topics);
  expect(()=>stageNotebookRestore(JSON.stringify(backup),missingJson,JSON.stringify(backup),backup.source)).toThrow('再比較');
  const after=JSON.parse(await notebook.exportBackup(1));expect(after.topics).toEqual(backup.topics);
  expect(entries.find(r=>r.id==='history-000')).toMatchObject({body:'架空履歴 000',author:'trial-a',createdAt:{seconds:1700000000,nanoseconds:0}});
  // Explicit consent before read, separate consent before saving; cooldown also covers failed reads.
  const panel=A.getByRole('region',{name:'連絡帳のバックアップ試作'}),start=panel.getByRole('button',{name:'バックアップを取得',exact:true});
  await expect(start).toBeDisabled();
  await panel.getByLabel('全件読み取りと保存内容を確認した').check();await start.click();
  const result=panel.getByRole('group',{name:'バックアップ取得結果'});await expect(result).toContainText('1テーマ・108投稿');
  await expect(panel.getByRole('alert')).toHaveCount(0);
  await expect(start).toBeDisabled();await expect(panel.getByText(/60秒間は再取得/)).toBeVisible();
  const save=result.getByRole('button',{name:'JSONを保存',exact:true});await expect(save).toBeDisabled();
  await result.getByLabel('平文のファイルを端末に保存することを確認した').check();
  const [download]=await Promise.all([A.waitForEvent('download'),save.click()]);
  expect(download.suggestedFilename()).toMatch(/^newlife-notebook-trial-\d{4}-\d\d-\d\dT.*\.json$/);
  const saved=JSON.parse(await readFile(await download.path(),'utf8'));expect(saved.version).toBe(2);expect(saved.source).toEqual(backup.source);expect(saved.topics).toEqual(JSON.parse(await notebook.exportBackup(2)).topics);
  await expect(result).toHaveCount(0);await expect(start).toBeDisabled();
  await expect(panel.getByText(/前回取得：1テーマ・108投稿/)).toBeVisible();
  await A.reload();await expect(panel.getByText(/60秒間は再取得/)).toBeVisible();await expect(panel.getByLabel('全件読み取りと保存内容を確認した')).toBeDisabled();await expect(start).toBeDisabled();
  const outsider=env.authenticatedContext('outsider',{firebase:{sign_in_provider:'google.com'}}).firestore();
  await expect(createCandidateNotebook(outsider,'outsider').exportBackup()).rejects.toThrow();
  const C=await actor('outsider');
  await expect(C.getByRole('region',{name:'連絡帳',exact:true}).getByRole('alert')).toContainText('連絡帳を読み込めませんでした。');
  await expect(C.getByRole('button',{name:'テーマを作成'})).toHaveCount(0);
  await expect(C.getByRole('button',{name:/架空の旅行/})).toHaveCount(0);
  const denied=C.getByRole('region',{name:'連絡帳のバックアップ試作'});await expect(denied.getByRole('alert')).toContainText('アクセス権がありません');await expect(denied.getByLabel('全件読み取りと保存内容を確認した')).toBeDisabled();await expect(denied.getByRole('button',{name:'JSONを保存'})).toHaveCount(0);await expect(denied.getByRole('button',{name:'バックアップを取得'})).toBeDisabled();
  await A.getByRole('button',{name:/架空の旅行/}).click();
  await A.getByRole('button',{name:'テーマ名を変更',exact:true}).click();await A.getByLabel('変更後のテーマ名').fill('架空の古い案');
  await B.getByRole('button',{name:'テーマ名を変更',exact:true}).click();await B.getByLabel('変更後のテーマ名').fill('架空の旅行計画');await B.getByRole('button',{name:'名称を保存',exact:true}).click();
  for(const page of [A,B])await expect(page.getByRole('heading',{name:'架空の旅行計画',exact:true})).toBeVisible();
  await expect(A.getByLabel('変更後のテーマ名')).toHaveValue('架空の古い案');await expect(A.getByRole('button',{name:'名称を保存',exact:true})).toBeDisabled();
  A.once('dialog',d=>d.accept());await A.getByRole('button',{name:'名称変更を取り消す',exact:true}).click();
  const own=A.locator('.notebook-message.own').filter({hasText:'宿泊先の候補を比較'}),other=B.locator('.notebook-message:not(.own)').filter({hasText:'宿泊先の候補を比較'});
  await own.getByRole('button',{name:'投稿を編集・削除'}).click();const editPanel=A.getByRole('region',{name:'投稿の編集・削除'});
  await editPanel.getByLabel('編集する本文').fill('宿泊先を予約済み');await editPanel.getByRole('button',{name:'編集を保存'}).click();
  await expect(B.locator('.notebook-message:not(.own)').filter({hasText:'宿泊先を予約済み'})).toHaveCount(1);await expect(other).toHaveCount(0);
  const edited=A.locator('.notebook-message.own').filter({hasText:'宿泊先を予約済み'});await edited.getByRole('button',{name:'投稿を編集・削除'}).click();A.once('dialog',d=>d.accept());await editPanel.getByRole('button',{name:'投稿を削除',exact:true}).click();
  await expect(B.locator('.notebook-message:not(.own)').filter({hasText:'削除済みの投稿'})).toHaveCount(1);await expect(edited).toHaveCount(0);
  await A.locator('.notebook-message.own').filter({hasText:'削除済みの投稿'}).getByRole('button',{name:'削除を取り消す'}).click();await editPanel.getByRole('button',{name:'投稿を復元'}).click();await expect(B.locator('.notebook-message:not(.own)').filter({hasText:'宿泊先を予約済み'})).toHaveCount(1);await expect(editPanel).toHaveCount(0);
  await A.getByRole('button',{name:'以前の投稿を表示',exact:true}).click();
  const oldRow=A.locator('.notebook-message').filter({hasText:'架空履歴 000'});
  await expect(oldRow).toContainText('取得時点の履歴・自動更新対象外');
  const preview=A.getByRole('region',{name:'ToDo転記プレビュー'});
  await oldRow.getByRole('button',{name:'ToDoに追加'}).click();await expect(preview).toContainText('架空履歴 000');await preview.getByRole('button',{name:'転記プレビューを閉じる'}).click();
  await notebook.changeMessage(backup.topics[0].id,'history-000',0,'delete');
  await expect(oldRow).toBeVisible();
  await oldRow.getByRole('button',{name:'ToDoに追加'}).click();
  await expect(A.getByRole('region',{name:'連絡帳',exact:true}).getByRole('alert')).toContainText('投稿が変更されました');await expect(preview).toHaveCount(0);
  await expect(oldRow).toHaveCount(0);
  const historicalDeleted=A.locator('.notebook-message.own').filter({hasText:'削除済みの投稿'});
  await expect(historicalDeleted).toHaveCount(1);
  await expect(historicalDeleted).toContainText('取得時点の履歴・自動更新対象外');
  await expect(historicalDeleted).not.toContainText('架空履歴 000');
  await expect(historicalDeleted.getByRole('button',{name:'ToDoに追加'})).toHaveCount(0);
  const oldEdit=A.locator('.notebook-message').filter({hasText:'架空履歴 001'});
  await notebook.changeMessage(backup.topics[0].id,'history-001',0,'edit','変更後の架空履歴 001');
  await oldEdit.getByRole('button',{name:'ToDoに追加'}).click();await expect(preview).toHaveCount(0);await expect(A.getByText('変更後の架空履歴 001',{exact:true})).toBeVisible();
  await oldEdit.getByRole('button',{name:'ToDoに追加'}).click();await expect(preview).toContainText('変更後の架空履歴 001');await preview.getByRole('button',{name:'転記プレビューを閉じる'}).click();
  await A.getByLabel('メッセージ').fill('破棄される架空の下書き');
  await env.withSecurityRulesDisabled(ctx=>setDoc(doc(ctx.firestore(),'newlifeGroups/shared'),{memberUids:['trial-b','trial-c']}));
  await expect(A.getByRole('region',{name:'連絡帳',exact:true})).toContainText('アクセスできません');await expect(A.locator('.notebook-message')).toHaveCount(0);await expect(A.getByLabel('メッセージ')).toHaveCount(0);await expect(panel.getByRole('button',{name:'バックアップを取得'})).toBeDisabled();await expect(B.getByText('履歴を開いた後の新着',{exact:true})).toBeVisible();
  await expect(notebook.exportBackup()).rejects.toThrow();
  await expect(A.getByText('架空の旅行',{exact:true})).toHaveCount(0);
  const refresh=A.getByRole('region',{name:'連絡帳',exact:true}).getByRole('button',{name:'更新',exact:true});
  await refresh.click();
  await expect(A.getByRole('region',{name:'連絡帳',exact:true}).getByRole('alert')).toContainText('アクセス権を確認できませんでした');
  await expect(A.locator('.notebook-message')).toHaveCount(0);
  await env.withSecurityRulesDisabled(ctx=>setDoc(doc(ctx.firestore(),'newlifeGroups/shared'),{memberUids:['trial-a','trial-b']}));
  await refresh.click();
  await A.getByRole('button',{name:/架空の旅行/}).click();
  await expect(A.getByLabel('メッセージ')).toHaveValue('');
  await env.withSecurityRulesDisabled(async c=>{expect((await getDocs(collection(c.firestore(),'newlifeGroups/shared/records'))).size).toBe(0)});
 }finally{for(const context of contexts)await context.close();await env.cleanup();}
});

test('連絡帳の権限: なりすまし・親のない投稿・編集削除・退会後の操作を拒否',async()=>{
 const base=await readFile('firestore.rules','utf8'),fragment=await readFile('experiments/notebook-production.rules.fragment','utf8'),marker='    match /newlifeGroups/shared {';
 expect(base.split(marker)).toHaveLength(2);
 expect(process.env.FIRESTORE_EMULATOR_HOST).toBeTruthy();
 const env=await initializeTestEnvironment({projectId:'demo-newlife-notebook-candidate-authz',firestore:{rules:base.replace(marker,()=>fragment+marker)}});
 try{
  await env.clearFirestore();
  const group='newlifeGroups/shared',root=group+'/notebook';
  const members=memberUids=>env.withSecurityRulesDisabled(c=>setDoc(doc(c.firestore(),group),{memberUids}));
  await members(['trial-a','trial-b']);
  const actor=(uid,provider='google.com')=>env.authenticatedContext(uid,{firebase:{sign_in_provider:provider}}).firestore();
  const A=actor('trial-a'),B=actor('trial-b'),C=actor('outsider'),other=actor('trial-a','password'),anon=env.unauthenticatedContext().firestore();
  const topic=(db,id='topic')=>doc(db,root,id),message=(db,id='m1',parent='topic')=>doc(db,root,parent,'messages',id);
  const topicData=(createdBy='trial-a',name='架空のテーマ')=>({name,createdBy,createdAt:serverTimestamp()});
  const body=(author='trial-a',value='架空の投稿')=>({body:value,author,createdAt:serverTimestamp()});
  // Fail before constructing a Firestore reference, even for a production-like fake object.
  for(const projectId of ['shinseikatsu-a8922','futarikakeibo-f281b','demo-other','demo-newlife-notebook-',undefined])expect(()=>createCandidateNotebook({app:{options:{projectId}}},'trial-a')).toThrow('隔離試験専用');
  await assertSucceeds(setDoc(topic(A),topicData()));
  // Direct writes obey the same nonblank constraint as String.trim(), including Japanese full-width space.
  for(const blank of [' ','\t\n','\u00a0','\u3000','\u2000\ufeff','\u2028\u2029']){
   await assertFails(setDoc(topic(A,'blank'),topicData('trial-a',blank)));
   await assertFails(setDoc(message(A,'blank'),body('trial-a',blank)));
  }
  await assertSucceeds(setDoc(message(A,'multiline'),body('trial-a','架空の本文\n追記')));
  await assertSucceeds(setDoc(topic(A,'unicode'),topicData('trial-a','架空の予定')));
  await assertFails(updateDoc(topic(A),{name:'\u3000',nameRevision:1,nameUpdatedBy:'trial-a',nameUpdatedAt:serverTimestamp()}));
  await env.withSecurityRulesDisabled(async c=>{await deleteDoc(message(c.firestore(),'multiline'));await deleteDoc(topic(c.firestore(),'unicode'))});
  // Direct SDK writes must not introduce IDs that paging/backup cannot process.
  for(const id of ['架空のID','bad.id','x'.repeat(101)]){
   await assertFails(setDoc(topic(A,id),topicData()));
   await assertFails(setDoc(message(A,id),body()));
  }
  await assertFails(setDoc(topic(B,'fake'),topicData()));
  await assertFails(setDoc(topic(A,'long'),topicData('trial-a','a'.repeat(81))));
  await assertFails(setDoc(message(A,'orphan','missing'),body()));
  await assertFails(setDoc(message(B,'fake'),body()));
  await assertFails(setDoc(message(A,'long'),body('trial-a','a'.repeat(4001))));
  await assertFails(setDoc(message(A,'extra'),{...body(),unrecognized:true}));
  await assertFails(setDoc(message(A,'timestamp'),{...body(),createdAt:Timestamp.fromMillis(1)}));
  await assertSucceeds(setDoc(message(A),body()));
  await assertSucceeds(setDoc(message(B,'m2'),body('trial-b')));
  for(const db of [A,B]){await assertSucceeds(getDoc(topic(db)));await assertSucceeds(getDoc(message(db)));await assertSucceeds(getDocs(collection(db,root,'topic','messages')));await assertFails(updateDoc(message(db),{body:'変更'}));await assertFails(deleteDoc(message(db)));await assertFails(updateDoc(topic(db),{name:'変更'}));await assertFails(deleteDoc(topic(db)))}
  for(const db of [C,other,anon]){await assertFails(getDoc(topic(db)));await assertFails(getDocs(collection(db,root)));await assertFails(getDoc(message(db)));await assertFails(setDoc(message(db,'forbidden'),body()))}
  // Preserve the old #384 adapter-level idempotency and topic-isolation coverage.
  const storeA=createCandidateNotebook(A,'trial-a'),storeB=createCandidateNotebook(B,'trial-b');
  const before=(await storeA.readMessages('topic')).find(row=>row.id==='m1');
  expect(await storeA.send('topic','m1','架空の投稿')).toBe('m1');
  await expect(storeA.send('topic','m1','別本文')).rejects.toThrow();
  await expect(storeB.send('topic','m1','架空の投稿')).rejects.toThrow();
  const after=await storeB.readMessages('topic');
  expect(after).toHaveLength(2);
  expect(after.find(row=>row.id==='m1')).toEqual(before);
  expect(await storeA.createTopic('topic','架空のテーマ')).toBe('topic');
  await expect(storeA.createTopic('topic','別テーマ')).rejects.toThrow();
  await expect(storeB.createTopic('topic','架空のテーマ')).rejects.toThrow();
  await storeB.createTopic('insurance','架空の保険');
  expect((await storeA.readTopics()).map(row=>row.id).sort()).toEqual(['insurance','topic']);
  expect(await storeA.readMessages('insurance')).toEqual([]);
  const backedUp=JSON.parse(await storeA.exportBackup());
  expect(backedUp.topics.map(row=>row.id).sort()).toEqual(['insurance','topic']);
  expect(backedUp.topics.find(row=>row.id==='topic').messages).toHaveLength(2);
  expect(()=>storeA.send('topic','blank','  ')).toThrow();
  expect(()=>storeA.send('topic','large','x'.repeat(4001))).toThrow();
  expect(()=>storeA.createTopic('blank','  ')).toThrow();
  expect(()=>storeA.createTopic('long','x'.repeat(81))).toThrow();
  await members(['trial-a','trial-c']);
  await assertFails(getDoc(message(B)));await assertFails(getDocs(collection(B,root)));await assertFails(setDoc(message(B,'after-removal'),body('trial-b')));
  await expect(createCandidateNotebook(B,'trial-b').exportBackup()).rejects.toThrow();
  await assertSucceeds(getDoc(message(A)));
  await env.withSecurityRulesDisabled(async c=>{const db=c.firestore();expect((await getDocs(collection(db,root,'topic','messages'))).size).toBe(2);expect((await getDocs(collection(db,group,'records'))).size).toBe(0)});
 }finally{await env.cleanup()}
});


test('連絡帳のテーマ名称変更は2人に許可し、古い版・権限喪失・作成情報の改変を拒否する',async()=>{
 const base=await readFile('firestore.rules','utf8'),fragment=await readFile('experiments/notebook-production.rules.fragment','utf8'),marker='    match /newlifeGroups/shared {';
 expect(base.split(marker)).toHaveLength(2);expect(process.env.FIRESTORE_EMULATOR_HOST).toBeTruthy();
 const env=await initializeTestEnvironment({projectId:'demo-newlife-notebook-candidate-rename',firestore:{rules:base.replace(marker,()=>fragment+marker)}});
 try{
  await env.clearFirestore();const group='newlifeGroups/shared',root=group+'/notebook';
  const members=memberUids=>env.withSecurityRulesDisabled(c=>setDoc(doc(c.firestore(),group),{memberUids}));await members(['trial-a','trial-b']);
  const actor=uid=>env.authenticatedContext(uid,{firebase:{sign_in_provider:'google.com'}}).firestore();
  const A=actor('trial-a'),B=actor('trial-b'),C=actor('outsider'),a=createCandidateNotebook(A,'trial-a'),b=createCandidateNotebook(B,'trial-b');
  await a.createTopic('travel','架空の旅行');await a.send('travel','m1','架空の予約');
  const original=(await a.readTopics())[0],message=(await a.readMessages('travel'))[0];
  expect(await b.renameTopic('travel','架空の旅行',0)).toBe(0);
  expect(await b.renameTopic('travel','架空の旅行計画',0)).toBe(1);
  const renamed=(await a.readTopics())[0];expect(renamed).toMatchObject({id:'travel',name:'架空の旅行計画',nameRevision:1,nameUpdatedBy:'trial-b',createdBy:original.createdBy,createdAt:original.createdAt});
  await expect(a.renameTopic('travel','古い名称',0)).rejects.toThrow('他の端末');
  const result=await Promise.allSettled([a.renameTopic('travel','架空の候補A',1),b.renameTopic('travel','架空の候補B',1)]);
  expect(result.filter(r=>r.status==='fulfilled')).toHaveLength(1);expect(result.filter(r=>r.status==='rejected')).toHaveLength(1);
  const current=(await a.readTopics())[0];expect(current.nameRevision).toBe(2);expect(current.createdAt).toEqual(original.createdAt);expect(current.createdBy).toBe(original.createdBy);
  expect((await b.readMessages('travel'))[0]).toEqual(message);
  const patch={name:'架空の改変',nameRevision:3,nameUpdatedBy:'trial-a',nameUpdatedAt:serverTimestamp()};
  await assertFails(updateDoc(doc(A,root,'travel'),{...patch,createdBy:'trial-b'}));
  await assertFails(updateDoc(doc(A,root,'travel'),{...patch,nameRevision:4}));
  await assertFails(updateDoc(doc(A,root,'travel'),{...patch,nameUpdatedBy:'trial-b'}));
  await assertFails(updateDoc(doc(A,root,'travel'),{...patch,name:'   '}));
  await assertFails(updateDoc(doc(C,root,'travel'),{...patch,nameUpdatedBy:'outsider'}));
  await expect(createCandidateNotebook(C,'outsider').renameTopic('travel','拒否',2)).rejects.toThrow();
  await expect(a.renameTopic('travel','   ',2)).rejects.toThrow();
  await expect(a.renameTopic('travel','x'.repeat(81),2)).rejects.toThrow();
  await expect(a.exportBackup(1)).rejects.toThrow('旧形式のバックアップ');
  const backup=JSON.parse(await a.exportBackup(2));expect(backup.topics[0]).toMatchObject({name:current.name,nameRevision:current.nameRevision,nameUpdatedBy:current.nameUpdatedBy});expect(backup.topics[0].messages).toHaveLength(1);
  await members(['trial-a','trial-c']);await expect(b.renameTopic('travel','退会後の変更',2)).rejects.toThrow();
  await assertFails(updateDoc(doc(B,root,'travel'),{...patch,nameUpdatedBy:'trial-b'}));
  expect((await a.readTopics())[0].nameRevision).toBe(2);
  await env.withSecurityRulesDisabled(async c=>{expect((await getDocs(collection(c.firestore(),group,'records'))).size).toBe(0)});
 }finally{await env.cleanup()}
});


test('連絡帳の既存投稿を本人だけが編集・論理削除・復元でき、旧バックアップに削除状態を落とさない',async()=>{
 const base=await readFile('firestore.rules','utf8'),fragment=await readFile('experiments/notebook-production.rules.fragment','utf8'),marker='    match /newlifeGroups/shared {';
 expect(base.split(marker)).toHaveLength(2);expect(process.env.FIRESTORE_EMULATOR_HOST).toBeTruthy();
 const env=await initializeTestEnvironment({projectId:'demo-newlife-notebook-candidate-message-change',firestore:{rules:base.replace(marker,()=>fragment+marker)}});
 try{
  await env.clearFirestore();const group='newlifeGroups/shared',root=group+'/notebook';
  const members=memberUids=>env.withSecurityRulesDisabled(c=>setDoc(doc(c.firestore(),group),{memberUids}));await members(['trial-a','trial-b']);
  const actor=uid=>env.authenticatedContext(uid,{firebase:{sign_in_provider:'google.com'}}).firestore();
  const A=actor('trial-a'),B=actor('trial-b'),C=actor('outsider'),a=createCandidateNotebook(A,'trial-a'),b=createCandidateNotebook(B,'trial-b');
  await a.createTopic('travel','架空の旅行');await a.send('travel','m1','架空の予約');await b.send('travel','m2','架空の返信');
  const original=(await a.readMessages('travel')).find(x=>x.id==='m1');
  expect(await a.changeMessage('travel','m1',0,'edit','架空の予約')).toBe(0);
  await expect(b.changeMessage('travel','m1',0,'delete')).rejects.toThrow('自分の投稿');
  await expect(createCandidateNotebook(C,'outsider').changeMessage('travel','m1',0,'edit','拒否')).rejects.toThrow();
  expect(await a.changeMessage('travel','m1',0,'edit','変更した予約\\n追記')).toBe(1);
  let row=(await b.readMessages('travel')).find(x=>x.id==='m1');expect(row).toMatchObject({body:'変更した予約\\n追記',revision:1,deleted:false,author:original.author,createdAt:original.createdAt});
  await expect(a.changeMessage('travel','m1',0,'delete')).rejects.toThrow('他の端末');
  const results=await Promise.allSettled([a.changeMessage('travel','m1',1,'edit','架空の新案'),a.changeMessage('travel','m1',1,'delete')]);
  expect(results.filter(x=>x.status==='fulfilled')).toHaveLength(1);expect(results.filter(x=>x.status==='rejected')).toHaveLength(1);
  row=(await b.readMessages('travel')).find(x=>x.id==='m1');expect(row.revision).toBe(2);
  if(!row.deleted)await a.changeMessage('travel','m1',2,'delete');
  row=(await b.readMessages('travel')).find(x=>x.id==='m1');expect(row.deleted).toBe(true);expect(row.body).toBe('');
  const raw=(await getDoc(doc(A,root,'travel','messages','m1'))).data();expect(raw.body).not.toBe('');expect(raw.createdAt).toEqual(original.createdAt);
  await expect(a.exportBackup(1)).rejects.toThrow('旧形式のバックアップ');
  const archive=JSON.parse(await a.exportBackup(2)),archived=archive.topics[0].messages.find(x=>x.id==='m1');expect(archive.version).toBe(2);expect(archived).toMatchObject({body:raw.body,revision:row.revision,deleted:true,author:original.author});
  expect(archived.updatedAt).toEqual({seconds:raw.updatedAt.seconds,nanoseconds:raw.updatedAt.nanoseconds});
  await expect(a.changeMessage('travel','m1',row.revision,'edit','削除中の変更')).rejects.toThrow('状態');
  const patch={revision:row.revision+1,updatedAt:serverTimestamp(),deleted:false};
  await assertFails(updateDoc(doc(A,root,'travel','messages','m1'),{...patch,body:'復元時の改変'}));
  await assertFails(updateDoc(doc(B,root,'travel','messages','m1'),patch));
  await assertFails(deleteDoc(doc(A,root,'travel','messages','m1')));
  expect(await a.changeMessage('travel','m1',row.revision,'restore')).toBe(row.revision+1);
  const restored=(await b.readMessages('travel')).find(x=>x.id==='m1');expect(restored).toMatchObject({body:raw.body,deleted:false,author:original.author,createdAt:original.createdAt});
  expect((await b.readMessages('travel')).find(x=>x.id==='m2').body).toBe('架空の返信');
  await members(['trial-b','trial-c']);await expect(a.changeMessage('travel','m1',restored.revision,'delete')).rejects.toThrow();
  await env.withSecurityRulesDisabled(async c=>{expect((await getDocs(collection(c.firestore(),group,'records'))).size).toBe(0)});
 }finally{await env.cleanup()}
});
