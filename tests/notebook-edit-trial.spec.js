import {test,expect} from '@playwright/test';
import {readFile} from 'node:fs/promises';
import {initializeTestEnvironment,assertFails} from '@firebase/rules-unit-testing';
import {doc,setDoc,updateDoc,deleteDoc,serverTimestamp,Timestamp,collection,getDocs,getDocFromServer,onSnapshot,disableNetwork,enableNetwork} from 'firebase/firestore';
import {createNotebookEditTrial} from '../experiments/notebook-edit-trial.js';

test('連絡帳編集試作: 自分のみ変更、同時更新の競合、論理削除と復元、作者・作成時刻の保護',async()=>{
 const base=await readFile('firestore.rules','utf8'),fragment=await readFile('experiments/notebook-edit-trial.rules.fragment','utf8'),marker='    match /newlifeGroups/shared {';
 expect(base.split(marker)).toHaveLength(2);expect(process.env.FIRESTORE_EMULATOR_HOST).toBeTruthy();
 const env=await initializeTestEnvironment({projectId:'demo-newlife-notebook-edit',firestore:{rules:base.replace(marker,()=>fragment+marker)}});
 const group='newlifeGroups/shared',root=group+'/notebookEditTrial',unsub=[];
 try{
  await env.clearFirestore();
  const members=memberUids=>env.withSecurityRulesDisabled(c=>setDoc(doc(c.firestore(),group),{memberUids}));
  await members(['trial-a','trial-b']);
  const actor=(uid,provider='google.com')=>env.authenticatedContext(uid,{firebase:{sign_in_provider:provider}}).firestore();
  const a=actor('trial-a'),a2=actor('trial-a'),b=actor('trial-b'),c=actor('outsider'),nonGoogle=actor('trial-a','password');
  const A=createNotebookEditTrial(a,'trial-a'),A2=createNotebookEditTrial(a2,'trial-a'),B=createNotebookEditTrial(b,'trial-b'),C=createNotebookEditTrial(c,'outsider');
  await A.create('m1','架空の投稿');const original=await B.read('m1');expect(original).toMatchObject({author:'trial-a',body:'架空の投稿',revision:1,deleted:false});
  const watches=[{row:null,confirmed:false},{row:null,confirmed:false}];
  for(const [i,actor] of [A,B].entries())unsub.push(actor.subscribe('m1',(row,state)=>Object.assign(watches[i],{row,confirmed:state.confirmed}),()=>Object.assign(watches[i],{row:null,confirmed:false})));
  const waitRevision=async(revision,deleted,body)=>{for(const w of watches)await expect.poll(()=>w.confirmed&&w.row?{revision:w.row.revision,deleted:w.row.deleted,body:w.row.body}:null).toEqual({revision,deleted,body})};
  await waitRevision(1,false,'架空の投稿');
  // Multiple details share the membership state, and unsubscribing one must not stop another.
  await A.create('m2','別の投稿');let second=null;
  const stopSecond=A.subscribe('m2',(row,state)=>{second=state.confirmed?row:null},()=>{second=null});
  unsub.push(stopSecond);await expect.poll(()=>second?.body).toBe('別の投稿');stopSecond();
  await disableNetwork(a);await expect.poll(()=>watches[0].confirmed).toBe(false);
  await enableNetwork(a);await waitRevision(1,false,'架空の投稿');
  await expect(B.change('m1',1,'edit','相手の改変')).rejects.toThrow();
  await expect(C.read('m1')).rejects.toThrow();await expect(createNotebookEditTrial(nonGoogle,'trial-a').read('m1')).rejects.toThrow();
  await expect(A.create('m1','重複')).rejects.toThrow();
  const result=await Promise.allSettled([A.change('m1',1,'edit','端末A'),A2.change('m1',1,'edit','端末B')]);
  expect(result.filter(x=>x.status==='fulfilled')).toHaveLength(1);expect(result.filter(x=>x.status==='rejected')).toHaveLength(1);
  const edited=await B.read('m1');expect(edited.revision).toBe(2);expect(edited.author).toBe(original.author);expect(edited.createdAt.isEqual(original.createdAt)).toBe(true);
  await waitRevision(2,false,edited.body);
  await expect(A.change('m1',1,'delete')).rejects.toThrow('再読み込み');
  const ref=doc(a,root,'m1'),other=doc(b,root,'m1');
  for(const patch of [{revision:4,body:'飛越'},{revision:3,author:'trial-b',body:'偽装'},{revision:3,createdAt:Timestamp.fromMillis(1),body:'偽装'},{revision:3,body:'改変と削除',deleted:true},{revision:3,body:''},{revision:3,body:'x'.repeat(4001)},{revision:3,body:'余分',extra:true}])await assertFails(updateDoc(ref,{...patch,updatedAt:serverTimestamp()}));
  await assertFails(updateDoc(other,{revision:3,deleted:true,updatedAt:serverTimestamp()}));await assertFails(deleteDoc(ref));
  await A.change('m1',2,'delete');const deleted=await B.read('m1');expect(deleted).toMatchObject({revision:3,deleted:true,body:edited.body,author:original.author});expect(deleted.createdAt.isEqual(original.createdAt)).toBe(true);
  await waitRevision(3,true,'');
  await expect(A.change('m1',3,'edit','削除中の改変')).rejects.toThrow();
  await assertFails(updateDoc(ref,{revision:4,deleted:false,body:'復元時の改変',updatedAt:serverTimestamp()}));
  await A.change('m1',3,'restore');const restored=await B.read('m1');expect(restored).toMatchObject({revision:4,deleted:false,body:edited.body});
  await waitRevision(4,false,edited.body);
  // Reproduce the former read path independently on a separate active listener.
  // The old path is diagnostic only: do not use its result in the application.
  let oldReady=false;const oldRef=doc(a2,root,'m1');
  const oldStop=onSnapshot(oldRef,{includeMetadataChanges:true},snap=>{if(!snap.metadata.fromCache&&!snap.metadata.hasPendingWrites)oldReady=true},()=>{});unsub.push(oldStop);
  await expect.poll(()=>oldReady).toBe(true);
  await members(['trial-b','trial-c']);
  let legacyOutcome='denied';
  try{const old=await getDocFromServer(oldRef);legacyOutcome=old.exists()?'returned-existing':'missing'}catch(error){legacyOutcome=error.code==='permission-denied'?'denied':'other-error'}
  const fresh=actor('trial-a');let freshOutcome='allowed';
  try{await getDocFromServer(doc(fresh,root,'m1'))}catch(error){freshOutcome=error.code==='permission-denied'?'denied':'other-error'}
  console.log('NOTEBOOK_REVOCATION_EVIDENCE '+JSON.stringify({legacyOutcome,freshOutcome,activeListener:true}));
  expect(freshOutcome).toBe('denied');
  await expect(A.change('m1',4,'delete')).rejects.toThrow();await expect(A.read('m1')).rejects.toThrow();
  await expect.poll(()=>watches[0]).toEqual({row:null,confirmed:false});
  await expect.poll(()=>watches[1].confirmed&&watches[1].row?.revision).toBe(4);
  expect((await B.read('m1')).revision).toBe(4);
  await env.withSecurityRulesDisabled(async ctx=>{const db=ctx.firestore();expect((await getDocs(collection(db,group,'records'))).size).toBe(0);expect((await getDocs(collection(db,group,'notebookTrial'))).size).toBe(0);expect((await getDocs(collection(db,root))).size).toBe(2)});
 }finally{for(const stop of unsub)stop();await env.cleanup()}
});
