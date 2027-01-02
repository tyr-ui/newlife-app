import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { after, before, test } from 'node:test';
import { assertFails, assertSucceeds, initializeTestEnvironment } from '@firebase/rules-unit-testing';
import { collection, deleteDoc, doc, getDoc, getDocs, query, serverTimestamp, setDoc, setLogLevel, updateDoc, where } from 'firebase/firestore';
import { createStore, EditConflict } from '../src/store.js';
import { parseImport } from '../src/model.js';
import {parsePurchaseReview,purchaseReviewPreview,selectedPurchaseChanges} from '../src/purchase-review.js';
import { groupPath, legacyFixture, rowPath, uidA, uidB, uidOutsider } from './fixtures.js';

setLogLevel('silent');
const rules = await readFile('firestore.rules', 'utf8');
let environment;
const projectId = 'demo-newlife';
const google = { firebase: { sign_in_provider: 'google.com' } };
const user = (uid) => environment.authenticatedContext(uid, google).firestore();
const envelope = (uid, revision = 1) => ({
  kind: 'items', json: '{"id":"test","name":"架空の商品"}', deleted: false, revision,
  updatedBy: uid, updatedAt: serverTimestamp(),
});
const original = firestoreFixtureRules();

function firestoreFixtureRules() {
  const house = "    match /household/{path=**} { allow read, write: if request.auth.token.kakeibo == true; }";
  return rules.replace('    match /newlifeGroups/shared {', house + '\n    match /newlifeGroups/shared {');
}

before(async () => {
  assert.ok(process.env.FIRESTORE_EMULATOR_HOST, 'Firestore Emulatorが必要です');
  environment = await initializeTestEnvironment({ projectId, firestore: { rules: original } });
  await environment.withSecurityRulesDisabled(async (context) => {
    const db = context.firestore();
    await setDoc(doc(db, groupPath), { memberUids: [uidA, uidB] });
    await setDoc(doc(db, rowPath('items~test')), envelope(uidA));
    await setDoc(doc(db, 'household/example'), { sample: true });
  });
});

after(async () => { await environment?.cleanup(); });

test('未認証・第三者・別の認証方式の同じUIDは読めず書けない', async () => {
  const actors = [environment.unauthenticatedContext().firestore(), user(uidOutsider),
    environment.authenticatedContext(uidA, { firebase: { sign_in_provider: 'password' } }).firestore()];
  for (const db of actors) {
    await assertFails(getDoc(doc(db, groupPath)));
    await assertFails(getDoc(doc(db, rowPath('items~test'))));
    await assertFails(getDocs(collection(db, groupPath + '/records')));
    await assertFails(setDoc(doc(db, rowPath('items~test')), envelope(uidOutsider, 2)));
  }
});

test('登録された2人は相互に閲覧・編集でき、更新者と改訂番号を偽装できない', async () => {
  const alice = user(uidA);
  const bob = user(uidB);
  for (const db of [alice, bob]) {
    await assertSucceeds(getDoc(doc(db, groupPath)));
    await assertSucceeds(getDocs(query(collection(db, groupPath + '/records'), where('kind', '!=', 'floorplan'))));
    await assertSucceeds(getDoc(doc(db, rowPath('items~test'))));
    await assertFails(getDocs(collection(db, 'newlifeGroups')));
    await assertFails(getDocs(collection(db, 'newlifeGroups/different/records')));
  }
  await assertSucceeds(setDoc(doc(bob, rowPath('items~test')), envelope(uidB, 2)));
  await assertFails(setDoc(doc(alice, rowPath('items~test')), envelope(uidB, 3)));
  await assertFails(setDoc(doc(alice, rowPath('items~test')), envelope(uidA, 2)));
  await assertFails(setDoc(doc(alice, rowPath('items~test')), { ...envelope(uidA, 3), updatedAt: new Date(0) }));
  await assertFails(setDoc(doc(alice, rowPath('items~test')), { ...envelope(uidA, 3), admin: true }));
  await assertFails(setDoc(doc(alice, rowPath('items~test')), { ...envelope(uidA, 3), kind: 'meta' }));
  await assertFails(setDoc(doc(alice, rowPath('items~test')), { ...envelope(uidA, 3), json: 'x'.repeat(64_001) }));
  await assertSucceeds(setDoc(doc(alice, rowPath('items~test')), { ...envelope(uidA, 3), deleted: true }));
  await assertFails(deleteDoc(doc(alice, rowPath('items~test'))));
  await assertSucceeds(setDoc(doc(bob, rowPath('items~test')), envelope(uidB, 4)));
});

test('メンバーの自己登録・追加・権限昇格・家計簿への越境ができない', async () => {
  for (const uid of [uidA, uidB, uidOutsider]) {
    const db = user(uid);
    await assertFails(setDoc(doc(db, groupPath), { memberUids: [uidA, uid] }));
    await assertFails(setDoc(doc(db, 'newlifeGroups/third'), { memberUids: [uidA, uid] }));
    await assertFails(setDoc(doc(db, groupPath + '/members/' + uid), { role: 'admin' }));
    await assertFails(getDoc(doc(db, 'household/example')));
    await assertFails(setDoc(doc(db, 'household/example'), { sample: false }));
  }
  const kakeibo = environment.authenticatedContext(uidOutsider, { ...google, kakeibo: true }).firestore();
  await assertSucceeds(getDoc(doc(kakeibo, 'household/example')));
  await assertFails(getDoc(doc(kakeibo, rowPath('items~test'))));
});

test('265件の移行・競合検知・別項目の同時保存と取り込みの原子性が動く', async () => {
  const alice = createStore(user(uidA), uidA);
  const bob = createStore(user(uidB), uidB);
  const changes = parseImport(JSON.stringify(legacyFixture())).map((record) => ({ record, revision: 0 }));
  await alice.save(changes);
  const records = await bob.readAll();
  assert.equal(records.length, 266);
  const [first, second] = records.filter((row) => row.kind === 'tasks');
  const change = (row, title) => ({ revision: row.revision, record: { ...row, data: { ...row.data, title } } });
  const result = await Promise.allSettled([alice.save([change(first, '改訂A')]), bob.save([change(first, '改訂B')])]);
  assert.equal(result.filter((entry) => entry.status === 'fulfilled').length, 1);
  assert.ok(result.find((entry) => entry.status === 'rejected').reason instanceof EditConflict);
  await assert.rejects(alice.save([change(second, '保持テスト'), change(first, '古い変更')]), EditConflict);
  assert.equal((await alice.readAll()).find((entry) => entry.key === second.key).data.title, second.data.title);
  const latest = (await alice.readAll()).find((entry) => entry.key === first.key);
  await Promise.all([alice.save([change(latest, '別々の変更A')]), bob.save([change(second, '別々の変更B')])]);
});

test('旧ルールの認証済み全許可が残ると新生活の制限も破られる', async () => {
  const broad = "    match /{path=**} { allow read: if request.auth != null; }";
  const widened = rules.replace('    match /newlifeGroups/shared {', broad + '\n    match /newlifeGroups/shared {');
  const integration = await initializeTestEnvironment({ projectId, firestore: { rules: widened } });
  try {
    const db = integration.authenticatedContext(uidOutsider, google).firestore();
    const snapshot = await assertSucceeds(getDoc(doc(db, rowPath('items~test'))));
    assert.ok(snapshot.exists(), '広範な旧ルールが新しい制限を無効にすることを確認');
  } finally {
    await initializeTestEnvironment({ projectId, firestore: { rules: original } }).then((context) => context.cleanup());
    await integration.cleanup();
  }
});

test('定期家事は2人で共有され第三者は不可、完了競合を検知',async()=>{
 const alice=createStore(user(uidA),uidA),bob=createStore(user(uidB),uidB);
 const data={id:'chore-test',title:'架空掃除',category:'掃除',interval:7,mode:'fixed',nextDue:'2026-12-01',active:true,assignee:'',notes:'',url:'',history:[]};
 await alice.save([{record:{kind:'chores',data},revision:0}]);
 const row=(await bob.readAll()).find(r=>r.key==='chores~chore-test');assert.ok(row);
 await assertFails(getDoc(doc(user(uidOutsider),rowPath('chores~chore-test'))));
 const next={...row,data:{...row.data,nextDue:'2026-12-08',history:[['2026-12-01','2026-12-01',uidB]]}};
 await bob.save([{record:next,revision:row.revision}]);
 await assert.rejects(alice.save([{record:next,revision:row.revision}]),EditConflict);
});

import {saveConfirmedPurchaseReceipt} from '../experiments/purchase-receipt-shared-save.js';
import {copyConfirmedPurchaseReceipt} from '../experiments/purchase-receipt-v2.js';
test('会計ID実験: 実際の共有ストアで同時確定・再読込・削除復元を検証',async()=>{
 const alice=createStore(user(uidA),uidA),bob=createStore(user(uidB),uidB);
 const data={id:'receipt-shared-test',name:'架空家具',status:'購入済み',actualPrice:36000};
 const key='items~'+data.id;
 await alice.save([{record:{kind:'items',data},revision:0}]);
 const read=async store=>(await store.readAll()).find(row=>row.key===key);
 const [a,b]=await Promise.all([read(alice),read(bob)]);
 const idA='12345678-1234-4123-8123-123456789abc',idB='12345678-1234-4123-8123-123456789abd';
 const date='2026-12-02',merchant='架空店',category='furniture';
 const results=await Promise.allSettled([
  saveConfirmedPurchaseReceipt(alice,a,date,merchant,category,()=>idA),
  saveConfirmedPurchaseReceipt(bob,b,date,merchant,category,()=>idB),
 ]);
 assert.equal(results.filter(r=>r.status==='fulfilled').length,1);
 assert.ok(results.find(r=>r.status==='rejected').reason instanceof EditConflict);
 const winner=results.find(r=>r.status==='fulfilled').value;
 const current=await read(bob);
 assert.equal(current.revision,2);
 assert.equal(copyConfirmedPurchaseReceipt(current.data),winner);
 assert.equal(await saveConfirmedPurchaseReceipt(bob,current,date,merchant,category,()=>{throw Error('must not generate')}),winner);
 assert.equal((await read(alice)).revision,2);
 await assert.rejects(saveConfirmedPurchaseReceipt(alice,a,date,merchant,category,()=>idA),EditConflict);
 await alice.save([{record:{...current,deleted:true},revision:current.revision}]);
 const deleted=await read(bob);
 await assert.rejects(saveConfirmedPurchaseReceipt(bob,deleted,date,merchant,category,()=>idB),/開き直/);
 await bob.save([{record:{...deleted,deleted:false},revision:deleted.revision}]);
 assert.equal(copyConfirmedPurchaseReceipt((await read(alice)).data),winner);
 await assertFails(getDoc(doc(user(uidOutsider),rowPath(key))));
});

test('216件規模の総合購入計画を既存のトランザクションで反映し、再取り込みでも重複を作らない',async()=>{
 const alice=createStore(user(uidA),uidA),bob=createStore(user(uidB),uidB);
 const existing={kind:'items',data:{id:'plan-test-existing',name:'架空総合計画A',category:'既存分類',qty:1,estimatedPrice:1000,status:'検討中',owned:false,completed:false,purchasePlanned:true,actualPrice:null}};
 const protectedRecord={kind:'items',data:{...existing.data,id:'plan-test-owned',name:'架空総合計画B',status:'所有',owned:true,actualPrice:700}};
 await alice.save([existing,protectedRecord].map(record=>({record,revision:0})));
 const proposal=(i,name,intent='planned')=>({id:'plan-test-'+i,name,category:'架空分類',aliases:[],intent,existingOnly:intent==='skip',guardDelivery:false,reason:'架空',next:{product:'架空候補',store:'架空店',url:'',qty:2,estimatedPrice:2000,offers:[],notes:'試験',check:'',phase:''}});
 const items=[proposal(0,existing.data.name),proposal(1,protectedRecord.data.name),...Array.from({length:214},(_,i)=>proposal(i+2,'架空総合計画C'+String(i).padStart(3,'0'),i===0?'hold':'planned'))];
 const plan=parsePurchaseReview(JSON.stringify({format:'newlife-purchase-review-v2',items}));
 const preview=purchaseReviewPreview(await bob.readAll(),plan),selected=preview.filter(p=>p.change).map(p=>p.id);
 assert.equal(selected.length,215);assert.ok(preview[1].blocked);
 await alice.save(selectedPurchaseChanges(preview,selected));
 const latest=await bob.readAll(),replaced=latest.find(r=>r.data.id===existing.data.id),preserved=latest.find(r=>r.data.id===protectedRecord.data.id);
 assert.equal(replaced.data.qty,2);assert.equal(replaced.data.estimatedPrice,2000);assert.equal(replaced.data.category,'既存分類');
 assert.deepEqual(preserved.data,protectedRecord.data);
 assert.equal(latest.find(r=>r.data.id==='plan-test-2').data.purchasePlanned,false);
 assert.equal(latest.filter(r=>r.kind==='items'&&r.data.name.startsWith('架空総合計画')).length,216);
 assert.equal(purchaseReviewPreview(latest,plan).filter(p=>p.change).length,0);
});

test('イベント保存の形式・個人共用分離・競合（試験用Rulesのみ）',async()=>{
 const {encodeEvent,decodeEvent}=await import('../src/event-storage-contract.js');
 const {saveTrialEvent}=await import('../experiments/event-storage-transaction.js');
 const fragment=await readFile('experiments/event-storage.rules.fragment','utf8'),marker='    match /newlifeGroups/shared {';
 assert.equal(rules.split(marker).length,2);
 const trial=await initializeTestEnvironment({projectId:'demo-newlife-events',firestore:{rules:rules.replace(marker,()=>fragment+marker)}});
 try{
  await trial.clearFirestore();
  await trial.withSecurityRulesDisabled(async c=>setDoc(doc(c.firestore(),groupPath),{memberUids:[uidA,uidB]}));
  const db=uid=>trial.authenticatedContext(uid,google).firestore(),a=db(uidA),b=db(uidB),out=db(uidOutsider);
  const event={id:'fixture-event',name:'架空イベント',budgetGoal:10000,anchors:[{id:'date',name:'実施日',day:'',confirmed:false}],tasks:[{id:'task',name:'確認',anchorId:'date',offsetDays:null,completed:false}],costs:[{id:'cost',eventId:'fixture-event',name:'費用',included:true,budget:0,quote:null,contract:null}]};
  assert.deepEqual(decodeEvent(event.id,encodeEvent(event)),event);
  assert.throws(()=>encodeEvent({...event,costs:[{...event.costs[0],eventId:'other'}]}));
  assert.throws(()=>encodeEvent({...event,tasks:[{...event.tasks[0],anchorId:'missing'}]}));
  assert.throws(()=>encodeEvent({...event,anchors:[{...event.anchors[0],confirmed:true}]}));
  assert.throws(()=>encodeEvent({...event,costs:[{...event.costs[0],budget:-1,included:false}]}));
  const save=(db,uid,scope,event,expectedRevision,isCurrent=()=>true)=>saveTrialEvent(db,{uid,scope,event,expectedRevision,isCurrent});
  const shared=db=>doc(db,groupPath+'/eventTrial/'+event.id),personal=db=>doc(db,groupPath+'/privateEventTrial/'+uidA+'/events/'+event.id);
  await assertSucceeds(save(a,uidA,'shared',event,0));
  await assertSucceeds(save(a,uidA,'personal',{...event,name:'架空の個人イベント'},0));
  await assertFails(getDoc(personal(b)));await assertFails(getDoc(shared(out)));
  await assertFails(getDocs(collection(b,groupPath+'/privateEventTrial/'+uidA+'/events')));
  await assertFails(getDoc(shared(trial.unauthenticatedContext().firestore())));
  const result=await Promise.allSettled([save(a,uidA,'shared',{...event,name:'改訂A'},1),save(b,uidB,'shared',{...event,name:'改訂B'},1)]);
  assert.equal(result.filter(x=>x.status==='fulfilled').length,1);
  assert.equal((await getDoc(shared(b))).data().revision,2);
  assert.equal(decodeEvent(event.id,(await getDoc(personal(a))).data().json).name,'架空の個人イベント');
  await assertFails(deleteDoc(shared(a)));
  await assert.rejects(save(a,uidA,'shared',event,2,()=>false),/context-changed/);
  assert.equal((await getDocs(collection(a,groupPath+'/records'))).size,0);
  // The unmodified production rules do not grant access to the trial paths.
  await assertFails(getDoc(doc(user(uidA),groupPath+'/eventTrial/'+event.id)));
 }finally{await trial.cleanup()}
});


test('一括復元は2人の更新競合で部分反映せず、最新revisionで元内容を保つ',async()=>{
 const {bulkRestoreChanges}=await import('../src/bulk-restore.js');
 const alice=createStore(user(uidA),uidA),bob=createStore(user(uidB),uidB);
 const records=[{kind:'tasks',data:{id:'bulk-restore-a',title:'架空手続き',completed:true}},{kind:'items',data:{id:'bulk-restore-b',name:'架空品',actualPrice:500}}];
 await alice.save(records.map(record=>({record:{...record,deleted:true},revision:0})));
 const read=async store=>(await store.readAll()).filter(row=>records.some(r=>r.data.id===row.data.id));
 const before=await read(alice),selection=before.map(({key,revision})=>({key,revision}));assert.equal(before.length,2);
 const changed=before.find(r=>r.kind==='tasks');await bob.save([{record:{...changed,data:{...changed.data,detail:'架空の追記'}},revision:changed.revision}]);
 await assert.rejects(alice.save(bulkRestoreChanges(before,selection)),EditConflict);
 const latest=await read(bob);assert.ok(latest.every(r=>r.deleted));
 await alice.save(bulkRestoreChanges(latest,latest.map(({key,revision})=>({key,revision}))));
 const restored=await read(bob);assert.ok(restored.every(r=>!r.deleted));for(const row of restored){assert.deepEqual(row.data,latest.find(r=>r.key===row.key).data);assert.equal(row.revision,latest.find(r=>r.key===row.key).revision+1);}
});


test('整理計画の確認後に他端末が編集すると追加・修正・ゴミ箱を全件拒否する',async()=>{
 const {cleanupPlanChanges,cleanupPlanType}=await import('../src/cleanup-plan.js');
 const alice=createStore(user(uidA),uidA),bob=createStore(user(uidB),uidB);
 const a={id:'cleanup-fixture-task',title:'架空手続き',detail:'原文',completed:true,status:'完了'};
 const b={id:'cleanup-fixture-question',title:'架空確認',checked:false};
 const c={id:'cleanup-fixture-item',name:'架空追加品',qty:1};
 const unrelated={id:'cleanup-fixture-unrelated',name:'対象外'};
 await alice.save([{record:{kind:'tasks',data:a},revision:0},{record:{kind:'questions',data:b},revision:0},{record:{kind:'items',data:unrelated},revision:0}]);
 const plan={type:cleanupPlanType,version:1,operations:[{kind:'tasks',before:a,after:{...a,completed:false,status:'未着手'},deleted:false,reason:'架空の訂正'},{kind:'questions',before:b,after:b,deleted:true,reason:'架空の重複'},{kind:'items',before:null,after:c,deleted:false,reason:'架空の追加'}]};
 const rows=await alice.readAll(),pending=cleanupPlanChanges(plan,rows);
 const task=rows.find(r=>r.data.id===a.id),question=rows.find(r=>r.data.id===b.id);
 await bob.save([{record:{...task,data:{...a,detail:'別端末の追記'}},revision:task.revision}]);
 await assert.rejects(alice.save(pending.changes),EditConflict);
 const latest=await alice.readAll();
 assert.equal(latest.find(r=>r.key===question.key).revision,question.revision);
 assert.equal(latest.find(r=>r.key===question.key).deleted,false);
 assert.equal(latest.some(r=>r.data.id===c.id),false);
 assert.throws(()=>cleanupPlanChanges(plan,latest),/全件を中止/);
 const changed=latest.find(r=>r.key===task.key);
 const revised={...plan,operations:[{...plan.operations[0],before:changed.data,after:{...changed.data,completed:false,status:'未着手'}},...plan.operations.slice(1)]};
 await alice.save(cleanupPlanChanges(revised,latest).changes);
 const result=await bob.readAll();
 assert.equal(result.find(r=>r.key===task.key).data.detail,'別端末の追記');
 assert.equal(result.find(r=>r.key===task.key).data.completed,false);
 assert.equal(result.find(r=>r.key===question.key).deleted,true);
 assert.deepEqual(result.find(r=>r.data.id===c.id).data,c);
 assert.equal(result.find(r=>r.data.id===unrelated.id).revision,1);
 await assert.rejects(createStore(user(uidOutsider),uidOutsider).readAll());
});


test('入居後モード専用保存の2人競合・メタ変更・undo・権限（試験用Rulesのみ）',async()=>{
 const {readTrialPostMove,saveTrialPostMove,subscribeTrialPostMove,reconcileTrialPostMove,trialPostMoveSnapshot}=await import('../experiments/post-move-storage-transaction.js');
 const fragment=await readFile('experiments/post-move-storage.rules.fragment','utf8'),marker='    match /newlifeGroups/shared {';
 assert.equal(rules.split(marker).length,2);
 const trial=await initializeTestEnvironment({projectId:'demo-newlife-post-move',firestore:{rules:rules.replace(marker,()=>fragment+marker)}});
 try{
  await trial.clearFirestore();
  await trial.withSecurityRulesDisabled(async c=>setDoc(doc(c.firestore(),groupPath),{memberUids:[uidA,uidB]}));
  const db=uid=>trial.authenticatedContext(uid,google).firestore(),a=db(uidA),b=db(uidB),out=db(uidOutsider);
  const alice=createStore(a,uidA),bob=createStore(b,uidB);
  const meta={kind:'meta',data:{settings:{title:'架空ノート',moveInDate:'2028-02-29',moveInConfirmed:true,timezone:'Asia/Tokyo'},extras:{}}};
  const pref=db=>doc(db,groupPath+'/preferences/postMove');
  const isCurrent=()=>true,read=db=>readTrialPostMove(db,isCurrent);
  const save=(db,uid,options={})=>saveTrialPostMove(db,{uid,isCurrent,target:'daily',confirmed:true,expectedRevision:0,expectedMetaRevision:1,todayForTimezone:()=> '2028-03-01',...options});
  assert.equal(await read(a),null);
  const cachedMissing={metadata:{fromCache:true,hasPendingWrites:false},exists:()=>false};
  assert.deepEqual(trialPostMoveSnapshot(cachedMissing),{state:'unverified'});
  assert.deepEqual(trialPostMoveSnapshot({...cachedMissing,metadata:{fromCache:false,hasPendingWrites:true}}),{state:'unverified'});
  assert.deepEqual(trialPostMoveSnapshot({...cachedMissing,metadata:{fromCache:false,hasPendingWrites:false}}),{state:'verified',value:null});
  await assertFails(read(out));
  await assertFails(read(trial.unauthenticatedContext().firestore()));
  await alice.save([{record:meta,revision:0}]);
  await assert.rejects(save(a,uidA,{confirmed:false}),/明示/);
  await assert.rejects(save(a,uidA,{todayForTimezone:()=> '2028-02-29'}),/翌日/);
  const results=await Promise.allSettled([save(a,uidA),save(b,uidB)]);
  assert.equal(results.filter(x=>x.status==='fulfilled').length,1);
  const first=await read(a);assert.equal(first.revision,1);assert.equal(first.mode,'daily');assert.equal(first.switchedForDate,'2028-02-29');
  assert.ok(first.updatedAt?.toMillis()>0);
  assert.deepEqual(await read(b),first);
  const winner=first.updatedBy===uidA?a:b,loser=first.updatedBy===uidA?b:a,loserUid=first.updatedBy===uidA?uidB:uidA;
  assert.ok([uidA,uidB].includes(first.updatedBy));
  const undo={actor:first.updatedBy,revision:1,metaRevision:1,beforeMode:'preparing'};
  await assert.rejects(save(loser,loserUid,{target:'preparing',expectedRevision:1,undo}),/最新/);
  await assert.rejects(save(winner,first.updatedBy,{target:'preparing',expectedRevision:1,isCurrent:()=>false}),/画面/);
  await assertFails(setDoc(pref(winner),{...first,mode:'preparing',switchedForDate:'',revision:2,updatedBy:loserUid,updatedAt:serverTimestamp()}));
  await assertFails(setDoc(pref(winner),{...first,mode:'preparing',switchedForDate:'',revision:3,updatedAt:serverTimestamp()}));
  await assertFails(setDoc(pref(winner),{...first,mode:'preparing',switchedForDate:'',revision:2,updatedAt:new Date(0)}));
  await assertFails(setDoc(pref(winner),{...first,switchedForDate:'2028-03-01',revision:2,updatedAt:serverTimestamp()}));
  await assertFails(deleteDoc(pref(winner)));
  await assertSucceeds(save(winner,first.updatedBy,{target:'preparing',expectedRevision:1,undo}));
  const reverted=await read(b);assert.equal(reverted.mode,'preparing');assert.equal(reverted.revision,2);assert.equal(reverted.updatedBy,first.updatedBy);
  await assertFails(setDoc(pref(winner),{...reverted,mode:'daily',switchedForDate:'2028-13-01',revision:3,updatedAt:serverTimestamp()}));
  await bob.save([{record:{...meta,data:{...meta.data,settings:{...meta.data.settings,title:'架空の追記'}}},revision:1}]);
  assert.deepEqual(await read(a),reverted);
  await assert.rejects(save(a,uidA,{expectedRevision:2}),/最新/);
  // Observe the other member's server-confirmed change via a real listener.
  let listening=true,stop=()=>{},timer;
  const received=new Promise((resolve,reject)=>{
   timer=setTimeout(()=>reject(Error('共有購読の確認がタイムアウトしました。')),10000);
   stop=subscribeTrialPostMove(b,{isCurrent:()=>listening,onState:state=>{if(state.state==='verified'&&state.value?.revision===3)resolve(state.value);if(state.state==='unavailable')reject(Error('購読失敗'))}});
  });
  try{
   await assertSucceeds(save(a,uidA,{expectedRevision:2,expectedMetaRevision:2}));
   const observed=await received;assert.equal(observed.mode,'daily');assert.equal(observed.updatedBy,uidA);
  }finally{listening=false;stop();clearTimeout(timer)}
  assert.equal((await read(b)).revision,3);
  const planned={mode:'daily',switchedForDate:'2028-02-29',revision:3,updatedBy:uidA};
  const check={isCurrent,expectedRevision:2,expectedMetaRevision:2,planned,before:reverted};
  assert.equal((await reconcileTrialPostMove(b,check)).state,'matching-observed');
  assert.equal((await reconcileTrialPostMove(b,{...check,planned:{...planned,updatedBy:uidB}})).state,'changed');
  assert.equal((await reconcileTrialPostMove(out,check)).state,'unavailable');
  assert.equal((await read(b)).revision,3);
  assert.equal((await alice.readAll()).length,1);
  assert.equal((await alice.readAll())[0].data.settings.title,'架空の追記');
  // Production Rules still deny the experimental path.
  await assertFails(getDoc(doc(user(uidA),groupPath+'/preferences/postMove')));
 }finally{await trial.cleanup()}
});


// Compose the comparison's shared confirmation boundary with the existing
// emulator-only SDK transaction. No real device, date, UID or record is used.
test('入居提案から専用保存までの確認境界は採寸・未完了・予算・バックアップを変更しない（試験用Rulesのみ）',async()=>{
 const {postMoveUiState,beginPostMoveConfirmation,confirmPostMoveWrite}=await import('../src/post-move-ui-state.js');
 const {readTrialPostMove,saveTrialPostMove,reconcileTrialPostMove}=await import('../experiments/post-move-storage-transaction.js');
 const {remainingMoveInBudget}=await import('../src/post-move-mode.js');
 const {createBackup}=await import('../src/model.js');
 const marker='    match /newlifeGroups/shared {';
 const fragment=await readFile('experiments/post-move-storage.rules.fragment','utf8');
 assert.equal(rules.split(marker).length,2);
 const trial=await initializeTestEnvironment({projectId:'demo-newlife-post-move-ui',firestore:{rules:rules.replace(marker,()=>fragment+marker)}});
 try{
  await trial.clearFirestore();
  await trial.withSecurityRulesDisabled(async c=>setDoc(doc(c.firestore(),groupPath),{memberUids:[uidA,uidB]}));
  const db=uid=>trial.authenticatedContext(uid,google).firestore();
  const a=db(uidA),b=db(uidB),alice=createStore(a,uidA),bob=createStore(b,uidB),isCurrent=()=>true;
  const read=db=>readTrialPostMove(db,isCurrent);
  const meta={kind:'meta',data:{settings:{title:'架空ノート',moveInDate:'2028-02-29',moveInConfirmed:false,timezone:'Asia/Tokyo'},extras:{}}};
  const records=[
   meta,
   {kind:'measurements',data:{id:'sample-measurement',title:'架空採寸',answer:'80',unit:'cm',checked:true,notes:'確認済みの寸法'}},
   {kind:'tasks',data:{id:'sample-pending',title:'架空手続き',status:'未着手',completed:false}},
   {kind:'tasks',data:{id:'sample-complete',title:'架空の完了手続き',status:'完了',completed:true}},
   {kind:'items',data:{id:'sample-budget',name:'架空購入予定',qty:1,status:'検討中',purchasePlanned:true,estimatedPrice:1000}},
   {kind:'items',data:{id:'sample-actual',name:'架空購入済',qty:1,status:'購入済み',purchasePlanned:true,actualPrice:500}},
   {kind:'items',data:{id:'sample-trash',name:'架空ゴミ箱',status:'検討中'},deleted:true},
  ];
  await alice.save(records.map(record=>({record,revision:0})));
  const context=async (store,db,uid,today)=>({
   uid,today,metaVerified:true,canWrite:true,metaRow:(await store.readAll()).find(row=>row.key==='meta'),
   observation:{state:'verified',value:await read(db)},
  });
  const aContext=today=>context(alice,a,uidA,today);
  const bContext=today=>context(bob,b,uidB,today);
  const setMeta=async(store,change)=>{
   const row=(await store.readAll()).find(r=>r.key==='meta');
   await store.save([{record:{...row,data:{...row.data,settings:{...row.data.settings,...change}}},revision:row.revision}]);
  };
  const save=(db,confirmed,today)=>saveTrialPostMove(db,{...confirmed.request,isCurrent,todayForTimezone:()=>today});
  const unconfirmed=await aContext('2028-03-01');
  assert.equal(postMoveUiState(unconfirmed).transition.eligible,false);
  assert.throws(()=>beginPostMoveConfirmation(unconfirmed,'daily'),/翌日/);
  assert.equal(await read(a),null);
  await setMeta(alice,{moveInConfirmed:true});
  for(const today of ['2028-02-28','2028-02-29']){
   const tooEarly=await aContext(today);
   assert.equal(postMoveUiState(tooEarly).transition.showProposal,false);
   assert.throws(()=>beginPostMoveConfirmation(tooEarly,'daily'),/翌日/);
  }
  assert.equal(await read(a),null);
  const first=await aContext('2028-03-01'),pending=beginPostMoveConfirmation(first,'daily');
  assert.equal(postMoveUiState(first).transition.showProposal,true);
  const request=confirmPostMoveWrite(first,pending);
  // Opening and confirming locally do not persist. A settings update between
  // local confirmation and the actual server transaction must still reject.
  assert.equal(await read(b),null);
  await setMeta(bob,{title:'架空の追記'});
  const fresh=await aContext('2028-03-01');
  assert.throws(()=>confirmPostMoveWrite(fresh,pending),/最新/);
  await assert.rejects(save(a,request,'2028-03-01'),/最新/);
  assert.equal(await read(a),null);
  const baseline=await alice.readAll();
  const baselineBudget=remainingMoveInBudget(baseline),baselineBackup=createBackup(baseline);
  const confirmed=confirmPostMoveWrite(fresh,beginPostMoveConfirmation(fresh,'daily'));
  await assertSucceeds(save(a,confirmed,'2028-03-01'));
  const observed=await bContext('2028-03-01');
  assert.equal(postMoveUiState(observed).mode,'daily');
  assert.equal(observed.observation.value.updatedBy,uidA);
  assert.equal(observed.observation.value.switchedForDate,'2028-02-29');
  const reconciled=await reconcileTrialPostMove(b,{isCurrent,...confirmed.request,planned:confirmed.planned,before:confirmed.before});
  assert.equal(reconciled.state,'matching-observed');
  assert.deepEqual(await bob.readAll(),baseline);
  assert.deepEqual(remainingMoveInBudget(await bob.readAll()),baselineBudget);
  assert.deepEqual(createBackup(await bob.readAll()),baselineBackup);
  const undo={actor:uidA,revision:observed.observation.value.revision,metaRevision:observed.metaRow.revision,beforeMode:'preparing'};
  assert.throws(()=>beginPostMoveConfirmation(observed,'preparing',undo),/最新/);
  const daily=await aContext('2028-03-01');
  await assertSucceeds(save(a,confirmPostMoveWrite(daily,beginPostMoveConfirmation(daily,'preparing',undo)),'2028-03-01'));
  assert.equal(postMoveUiState(await bContext('2028-03-01')).mode,'preparing');
  assert.deepEqual(await alice.readAll(),baseline);
  assert.deepEqual(createBackup(await alice.readAll()),baselineBackup);
  // The fragment permits only the single document, never collection listing,
  // sibling preferences or a member authenticated with another provider.
  await assertFails(getDocs(collection(a,groupPath+'/preferences')));
  await assertFails(getDoc(doc(a,groupPath+'/preferences/other')));
  const passwordDb=trial.authenticatedContext(uidA,{firebase:{sign_in_provider:'password'}}).firestore();
  await assertFails(read(passwordDb));
  // Production Rules remain unchanged.
  await assertFails(getDoc(doc(user(uidA),groupPath+'/preferences/postMove')));
 }finally{await trial.cleanup()}
});


// Test the proposed purpose fields through the unchanged production Rules and
// existing transaction store, rather than a separate experimental collection.
test('共用目的分類は2人で共有・競合拒否・旧編集・予算とバックアップを維持する',async()=>{
 const {planPurposeCatalog,planPurposeAssignment,readPurposeCatalog,explicitPurposeAssignments,planPurchasePurposeBatch}=await import('../src/shared-purpose-catalog.js');
 const {purchasePurposeTotals}=await import('../src/purchase-purpose-totals.js');
 const {createBackup}=await import('../src/model.js');
 const alice=createStore(user(uidA),uidA),bob=createStore(user(uidB),uidB);
 const read=async(store,key)=>(await store.readAll()).find(r=>r.key===key);
 const initial=await read(alice,'meta');
 assert.ok(initial);
 const existing=readPurposeCatalog(initial);
 const first={id:'purpose-acceptance-move',name:'架空の新居準備テスト'};
 const second={id:'purpose-acceptance-daily',name:'架空の日常生活テスト'};
 const catalog=[...existing,first,second];
 await alice.save([planPurposeCatalog(initial,catalog)]);
 const shared=await read(bob,'meta');
 assert.deepEqual(readPurposeCatalog(shared),catalog);
 assert.deepEqual(shared.data.extras,initial.data.extras);
 const {purposeCatalog,...remaining}=shared.data.settings;
 const {purposeCatalog:oldCatalog,...originalSettings}=initial.data.settings;
 assert.deepEqual(remaining,originalSettings);
 const item={kind:'items',data:{id:'purpose-acceptance-item',name:'架空の家具',estimatedPrice:32000,purchasePlanned:true,notes:'既存メモ'}};
 const task={kind:'tasks',data:{id:'purpose-acceptance-task',title:'架空の手続き',stage:'契約',completed:false}};
 await alice.save([{record:item,revision:0},{record:task,revision:0}]);
 const itemRow=await read(bob,'items~purpose-acceptance-item'),taskRow=await read(alice,'tasks~purpose-acceptance-task');
 await Promise.all([alice.save([planPurposeAssignment(taskRow,first.id,catalog)]),bob.save([planPurposeAssignment(itemRow,first.id,catalog)])]);
 const assignedItem=await read(alice,itemRow.key),assignedTask=await read(bob,taskRow.key);
 assert.equal(assignedItem.data.purposeId,first.id);assert.equal(assignedTask.data.purposeId,first.id);
 const renamedA=catalog.map(p=>p.id===first.id?{...p,name:'架空の新居準備A'}:p);
 const renamedB=catalog.map(p=>p.id===first.id?{...p,name:'架空の新居準備B'}:p);
 const race=await Promise.allSettled([alice.save([planPurposeCatalog(shared,renamedA)]),bob.save([planPurposeCatalog(shared,renamedB)])]);
 assert.equal(race.filter(x=>x.status==='fulfilled').length,1);
 assert.ok(race.find(x=>x.status==='rejected').reason instanceof EditConflict);
 const latest=await read(alice,'meta'),current=readPurposeCatalog(latest);
 assert.ok(['架空の新居準備A','架空の新居準備B'].includes(current.find(p=>p.id===first.id).name));
 assert.equal((await read(bob,taskRow.key)).data.purposeId,first.id);
 // Existing ordinary editor pattern: spread the original data, change only the old field.
 await bob.save([{record:{kind:'items',data:{...assignedItem.data,notes:'旧画面から変更'}},revision:assignedItem.revision}]);
 await assert.rejects(alice.save([planPurposeAssignment(assignedItem,second.id,current)]),EditConflict);
 const afterItem=await read(alice,itemRow.key),afterTask=await read(alice,taskRow.key);
 assert.equal(afterItem.data.purposeId,first.id);assert.equal(afterItem.data.notes,'旧画面から変更');
 const totals=purchasePurposeTotals([afterItem,afterTask],current,explicitPurposeAssignments([afterItem,afterTask]));
 assert.equal(totals.total.pending,32000);
 assert.equal(totals.groups.find(p=>p.id===first.id).pending,32000);
 assert.equal(totals.groups.reduce((sum,p)=>sum+p.pending,0),totals.total.pending);
 const restored=parseImport(JSON.stringify(createBackup([latest,afterItem,afterTask])));
 assert.deepEqual(restored.find(r=>r.kind==='meta').data.settings.purposeCatalog,current);
 assert.equal(restored.find(r=>r.kind==='items').data.purposeId,first.id);
 assert.equal(restored.find(r=>r.kind==='tasks').data.stage,'契約');
 // Purpose bulk assignment uses existing transaction and includes no-op rows
 // as revision guards. A stale second device update must not partially move A.
 const extra={kind:'items',data:{id:'purpose-acceptance-bulk',name:'架空の家電',category:'家電',actualPrice:700,purchasePlanned:true,purposeId:second.id,notes:'確認前'}};
 await alice.save([{record:extra,revision:0}]);
 const bulkRow=await read(bob,'items~purpose-acceptance-bulk');
 const choose=rows=>rows.map(r=>({key:r.key,revision:r.revision}));
 const bulk=[afterItem,bulkRow],planned=planPurchasePurposeBatch(bulk,choose(bulk),second.id,current);
 assert.equal(planned.changedCount,1);assert.equal(planned.changes.length,2);
 const beforeBulk=purchasePurposeTotals(bulk,current,explicitPurposeAssignments(bulk)).total;
 await bob.save([{record:{...bulkRow,data:{...bulkRow.data,notes:'他端末の変更'}},revision:bulkRow.revision}]);
 await assert.rejects(alice.save(planned.changes),EditConflict);
 assert.deepEqual(await read(alice,afterItem.key),afterItem);
 const newer=await read(alice,bulkRow.key),fresh=[afterItem,newer];
 await alice.save(planPurchasePurposeBatch(fresh,choose(fresh),second.id,current).changes);
 const moved=await read(bob,afterItem.key),kept=await read(bob,bulkRow.key);
 assert.deepEqual(moved.data,{...afterItem.data,purposeId:second.id});
 assert.deepEqual(kept,newer);
 assert.deepEqual(purchasePurposeTotals([moved,kept],current,explicitPurposeAssignments([moved,kept])).total,beforeBulk);
 await assert.rejects(createStore(user(uidOutsider),uidOutsider).save(planPurchasePurposeBatch([moved],choose([moved]),first.id,current).changes));
 assert.deepEqual(await read(alice,moved.key),moved);
 for(const key of ['meta',itemRow.key,taskRow.key,bulkRow.key])await assertFails(getDoc(doc(user(uidOutsider),rowPath(key))));
});


// Use the existing records collection and Rules; no new permissions or store.
test('契約と保証の共有・競合・備品参照・旧画面編集・バックアップを保護する',async()=>{
 const {applyContractInfo,contractDeadlineRows}=await import('../src/contract-deadlines.js');
 const {createBackup}=await import('../src/model.js');
 const alice=createStore(user(uidA),uidA),bob=createStore(user(uidB),uidB);
 const read=async(store,key)=>(await store.readAll()).find(r=>r.key===key);
 const item={kind:'items',data:{id:'contract-acceptance-item',name:'架空の洗濯機',estimatedPrice:40000,purchasePlanned:true}};
 const original={id:'contract-acceptance-guide',title:'架空の保守契約',topic:'契約',detail:'保持するメモ',amount:3000,costBasis:'年額固定費（確定）'};
 const warranty={id:'contract-acceptance-warranty',title:'架空の製品保証',costBasis:'集計対象外'};
 const info={kind:'contract',endDate:'2028-03-31',cancelBy:'2028-02-29',itemId:''};
 const warrantyInfo={kind:'warranty',endDate:'2029-03-31',cancelBy:'',itemId:item.data.id};
 await alice.save([item,{kind:'guides',data:applyContractInfo(original,info)},{kind:'guides',data:applyContractInfo(warranty,warrantyInfo)}].map(record=>({record,revision:0})));
 const contract=await read(bob,'guides~contract-acceptance-guide'),guarantee=await read(bob,'guides~contract-acceptance-warranty'),product=await read(bob,'items~contract-acceptance-item');
 assert.deepEqual(contract.data.contractInfo,info);
 assert.equal(contract.data.amount,original.amount);assert.equal(contract.data.costBasis,original.costBasis);
 const first=contractDeadlineRows([contract,guarantee,product]);
 assert.deepEqual(first.entries.map(e=>e.day),['2028-02-29','2028-03-31','2029-03-31']);
 assert.equal(first.entries[2].item.data.id,item.data.id);
 const revised=endDate=>({record:{...contract,data:applyContractInfo(contract.data,{...info,endDate})},revision:contract.revision});
 const race=await Promise.allSettled([alice.save([revised('2028-04-30')]),bob.save([revised('2028-05-31')])]);
 assert.equal(race.filter(x=>x.status==='fulfilled').length,1);
 assert.ok(race.find(x=>x.status==='rejected').reason instanceof EditConflict);
 const winner=await read(alice,contract.key);
 assert.ok(['2028-04-30','2028-05-31'].includes(winner.data.contractInfo.endDate));
 // Ordinary old editor changes only a known field and retains the new metadata.
 await bob.save([{record:{...winner,data:{...winner.data,detail:'旧画面から編集'}},revision:winner.revision}]);
 const latest=await read(alice,contract.key);
 assert.deepEqual(latest.data.contractInfo,winner.data.contractInfo);
 assert.equal(latest.data.amount,original.amount);assert.equal(latest.data.costBasis,original.costBasis);
 await assert.rejects(alice.save([revised('2028-06-30')]),EditConflict);
 await alice.save([{record:{...product,deleted:true},revision:product.revision}]);
 const trashed=await read(bob,product.key);
 assert.equal(contractDeadlineRows([latest,guarantee,trashed]).entries.find(e=>e.kind==='warranty').itemMissing,true);
 await bob.save([{record:{...trashed,deleted:false},revision:trashed.revision}]);
 const restoredProduct=await read(alice,product.key);
 assert.equal(contractDeadlineRows([latest,guarantee,restoredProduct]).entries.find(e=>e.kind==='warranty').item.data.id,item.data.id);
 const restored=parseImport(JSON.stringify(createBackup([latest,guarantee,restoredProduct])));
 assert.deepEqual(restored.find(r=>r.data.id===original.id).data,latest.data);
 assert.deepEqual(restored.find(r=>r.data.id===warranty.id).data.contractInfo,warrantyInfo);
 for(const key of [contract.key,guarantee.key,product.key])await assertFails(getDoc(doc(user(uidOutsider),rowPath(key))));
});


// Exercise the exact proposed production Rules and then the exact previous Rules.
test('連絡帳の本番候補パスを隔離Rulesで検証し、既存records権限を維持する',async()=>{
 const fragment=await readFile('experiments/notebook-production.rules.fragment','utf8');
 const marker='    match /newlifeGroups/shared {';
 assert.equal(rules.split(marker).length,2);
 const productionFragment=fragment.replace('    // Test fixture only: firestore.rules is canonical; never deploy this fragment.','    // Shared notebook: reuse the existing two-member authorization boundary.');
 assert.equal(rules.split(productionFragment).length,2);
 const previousRules=rules.replace(productionFragment,'');
 assert.equal(previousRules.replace(marker,()=>productionFragment+marker),rules);
 const candidate=rules;
 const trial=await initializeTestEnvironment({projectId:'demo-newlife-notebook-candidate',firestore:{rules:candidate}});
 try{
  await trial.withSecurityRulesDisabled(async ctx=>{
   const db=ctx.firestore();
   await setDoc(doc(db,groupPath),{memberUids:[uidA,uidB]});
   await setDoc(doc(db,rowPath('items~candidate')),envelope(uidA));
  });
  const member=uid=>trial.authenticatedContext(uid,google).firestore();
  const a=member(uidA),b=member(uidB),out=member(uidOutsider),anon=trial.unauthenticatedContext().firestore();
  const password=trial.authenticatedContext(uidA,{firebase:{sign_in_provider:'password'}}).firestore();
  const topic=(db,id='travel')=>doc(db,groupPath+'/notebook/'+id);
  const message=(db,id='first',topicId='travel')=>doc(db,groupPath+'/notebook/'+topicId+'/messages/'+id);
  const topicData=(uid,name='架空の旅行')=>({name,createdBy:uid,createdAt:serverTimestamp()});
  const post=(uid,body='架空の予約確認')=>({body,author:uid,createdAt:serverTimestamp()});
  for(const db of [out,anon,password]){
   await assertFails(getDoc(topic(db)));await assertFails(setDoc(topic(db),topicData(uidA)));
   await assertFails(getDoc(doc(db,rowPath('items~candidate'))));
  }
  await assertSucceeds(setDoc(topic(a),topicData(uidA)));
  await assertSucceeds(getDoc(topic(b)));
  await assertFails(setDoc(topic(a,'bad.id'),topicData(uidA)));
  await assertFails(setDoc(topic(a,'blank'),topicData(uidA,'　\u00a0\n')));
  await assertFails(setDoc(message(a,'orphan','missing'),post(uidA)));
  await assertFails(setDoc(message(a,'bad.id'),post(uidA)));
  await assertFails(setDoc(message(a,'blank'),post(uidA,'　\u00a0\n')));
  await assertFails(setDoc(message(a,'spoof'),post(uidB)));
  await assertSucceeds(setDoc(message(a),post(uidA)));
  await assertSucceeds(setDoc(message(b,'reply'),post(uidB,'架空の返信')));
  const original=(await getDoc(message(b))).data();
  const edited={...original,body:'架空の更新',revision:1,updatedAt:serverTimestamp(),deleted:false};
  await assertFails(setDoc(message(b),edited));
  await assertSucceeds(setDoc(message(a),edited));
  await assertFails(setDoc(message(a),{...edited,body:'競合',updatedAt:serverTimestamp()}));
  await assertFails(setDoc(message(a),{...edited,revision:2,author:uidB,updatedAt:serverTimestamp()}));
  await assertFails(setDoc(message(a),{...edited,revision:2,deleted:true,body:'削除時の変更',updatedAt:serverTimestamp()}));
  await assertSucceeds(setDoc(message(a),{...edited,revision:2,deleted:true,updatedAt:serverTimestamp()}));
  await assertFails(deleteDoc(message(a)));
  await assertSucceeds(setDoc(message(a),{...edited,revision:3,deleted:false,updatedAt:serverTimestamp()}));
  const name=(await getDoc(topic(b))).data();
  await assertSucceeds(setDoc(topic(b),{...name,name:'架空の変更',nameRevision:1,nameUpdatedBy:uidB,nameUpdatedAt:serverTimestamp()}));
  await assertFails(deleteDoc(topic(b)));
  await assertSucceeds(getDoc(doc(b,rowPath('items~candidate'))));
  await assertSucceeds(setDoc(doc(b,rowPath('items~candidate')),envelope(uidB,2)));
  for(const db of [out,anon,password]){
   await assertFails(getDoc(message(db)));
   await assertFails(getDocs(collection(db,groupPath+'/notebook')));
   await assertFails(getDocs(collection(db,groupPath+'/notebook/travel/messages')));
   await assertFails(setDoc(message(db,'unauthorized'),post(uidA)));
   await assertFails(setDoc(message(db),{...edited,revision:4,updatedAt:serverTimestamp()}));
   await assertFails(deleteDoc(message(db)));
   await assertFails(setDoc(topic(db,'another'),topicData(uidA)));
  }
  for(const db of [a,b]){
   await assertFails(getDoc(doc(db,'newlifeGroups/different/notebook/travel')));
   await assertFails(setDoc(doc(db,'newlifeGroups/different/notebook/travel'),topicData(uidA)));
   await assertFails(setDoc(doc(db,groupPath),{memberUids:[uidA,uidOutsider]}));
  }
  // Recipient acknowledgement: only the addressed member adds readAt/handledAt.
  await assertSucceeds(setDoc(message(a,'addressed'),{...post(uidA,'架空の確認依頼'),recipient:uidB}));
  await assertFails(setDoc(message(a,'self-addressed'),{...post(uidA),recipient:uidA}));
  await assertFails(setDoc(message(a,'outsider-addressed'),{...post(uidA),recipient:uidOutsider}));
  await assertFails(updateDoc(message(a,'addressed'),{readAt:serverTimestamp()}));
  await assertFails(updateDoc(message(b,'addressed'),{body:'架空の改変'}));
  await assertSucceeds(updateDoc(message(b,'addressed'),{readAt:serverTimestamp()}));
  await assertFails(updateDoc(message(b,'addressed'),{readAt:serverTimestamp()}));
  await assertSucceeds(updateDoc(message(b,'addressed'),{handledAt:serverTimestamp()}));
  // Counters records use the shared records path with the new kind.
  const counter={kind:'counters',json:'{"id":"c1","title":"運動","active":true,"days":[]}',deleted:false,revision:1,updatedBy:uidA,updatedAt:serverTimestamp()};
  await assertSucceeds(setDoc(doc(a,rowPath('counters~c1')),counter));
  await assertSucceeds(getDoc(doc(b,rowPath('counters~c1'))));
  await assertFails(getDoc(doc(out,rowPath('counters~c1'))));
  // Revocation also applies to new reads/writes on the candidate path.
  await trial.withSecurityRulesDisabled(async ctx=>setDoc(doc(ctx.firestore(),groupPath),{memberUids:[uidA,uidOutsider]}));
  const revoked=member(uidB);
  await assertFails(getDoc(message(revoked)));await assertFails(setDoc(message(revoked,'late'),post(uidB)));
  await assertSucceeds(getDoc(message(a)));
  // Fail closed for invalid allowlists, including three members and duplicate UIDs.
  for(const memberUids of [[uidA],[uidA,uidB,uidOutsider],[uidA,uidA],[uidA,123]]){
   await trial.withSecurityRulesDisabled(async ctx=>setDoc(doc(ctx.firestore(),groupPath),{memberUids}));
   await assertFails(getDoc(topic(a)));await assertFails(getDocs(collection(a,groupPath+'/notebook/travel/messages')));
   await assertFails(setDoc(message(a,'invalid-members'),post(uidA)));
  }
  await trial.withSecurityRulesDisabled(async ctx=>setDoc(doc(ctx.firestore(),groupPath),{memberUids:[uidA,uidB]}));
  await assertSucceeds(getDoc(message(a)));
  // The exact proposed Rules are applied to this isolated project; rollback is verified below.
 }finally{await trial.cleanup()}
 // Reapply the previous Rules on the SAME isolated project. No document deletion.
 // The notebook is inaccessible while existing records remain usable and data stays intact.
 const rollback=await initializeTestEnvironment({projectId:'demo-newlife-notebook-candidate',firestore:{rules:previousRules}});
 try{
  const db=rollback.authenticatedContext(uidA,google).firestore();
  await assertFails(getDoc(doc(db,groupPath+'/notebook/travel')));
  await assertFails(getDoc(doc(db,groupPath+'/notebook/travel/messages/first')));
  await assertFails(setDoc(doc(db,groupPath+'/notebook/travel/messages/after-rollback'),{body:'架空',author:uidA,createdAt:serverTimestamp()}));
  await assertSucceeds(getDoc(doc(db,rowPath('items~candidate'))));
  await assertSucceeds(setDoc(doc(db,rowPath('items~candidate')),envelope(uidA,3)));
  await rollback.withSecurityRulesDisabled(async ctx=>{
   const snap=await getDoc(doc(ctx.firestore(),groupPath+'/notebook/travel/messages/first'));
   assert.equal(snap.data().body,'架空の更新');assert.equal(snap.data().revision,3);
  });
 }finally{await rollback.cleanup()}
});

test('通知購読は本人だけが読み書きでき、相手・第三者・通知ログには触れない', async () => {
  const alice = user(uidA);
  const bob = user(uidB);
  const outsider = user(uidOutsider);
  const device = (db, id) => doc(db, 'pushDevices/' + id);
  const own = { uid: uidA, token: 'fictional-token-a-1234567890', updatedAt: serverTimestamp() };
  await assertSucceeds(setDoc(device(alice, 'device-a1'), own));
  await assertSucceeds(getDoc(device(alice, 'device-a1')));
  await assertSucceeds(getDocs(query(collection(alice, 'pushDevices'), where('uid', '==', uidA))));
  // Partner and outsider cannot read, list, overwrite, or delete it.
  await assertFails(getDoc(device(bob, 'device-a1')));
  await assertFails(getDocs(collection(bob, 'pushDevices')));
  await assertFails(getDocs(query(collection(bob, 'pushDevices'), where('uid', '==', uidA))));
  await assertFails(setDoc(device(bob, 'device-a1'), { uid: uidB, token: 'fictional-token-b-1234567890', updatedAt: serverTimestamp() }));
  await assertFails(deleteDoc(device(bob, 'device-a1')));
  await assertFails(getDoc(device(outsider, 'device-a1')));
  await assertFails(setDoc(device(outsider, 'device-x1'), { uid: uidOutsider, token: 'fictional-token-x-1234567890', updatedAt: serverTimestamp() }));
  // Cannot register a device for the partner or smuggle extra fields.
  await assertFails(setDoc(device(alice, 'device-a2'), { uid: uidB, token: 'fictional-token-a-1234567890', updatedAt: serverTimestamp() }));
  await assertFails(setDoc(device(alice, 'device-a2'), { ...own, admin: true }));
  await assertFails(setDoc(device(alice, 'device-a2'), { ...own, token: 'short' }));
  // Notification log is sender-only: no client access at all.
  await assertFails(getDoc(doc(alice, 'pushNotificationLog/abc')));
  await assertFails(setDoc(doc(alice, 'pushNotificationLog/abc'), { date: '2027-01-16' }));
  await assertSucceeds(deleteDoc(device(alice, 'device-a1')));
});
