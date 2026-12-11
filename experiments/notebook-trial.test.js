import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {test} from 'node:test';
import {assertFails,assertSucceeds,initializeTestEnvironment} from '@firebase/rules-unit-testing';
import {collection,doc,getDoc,getDocs,setDoc,deleteDoc,serverTimestamp} from 'firebase/firestore';
import {createTrialNotebook} from './notebook-trial.js';

test('連絡帳試験: 2人の独立した投稿・重複再試行・第三者拒否・旧記録分離',async()=>{
 const base=await readFile('firestore.rules','utf8'),fragment=await readFile('experiments/notebook-trial.rules.fragment','utf8'),marker='    match /newlifeGroups/shared {';
 assert.equal(base.split(marker).length,2);
 const env=await initializeTestEnvironment({projectId:'demo-newlife-notebook',firestore:{rules:base.replace(marker,()=>fragment+marker)}});
 const group='newlifeGroups/shared',topics=group+'/notebookTrial',a='trial-a',b='trial-b',google={firebase:{sign_in_provider:'google.com'}};
 try{
  await env.clearFirestore();
  await env.withSecurityRulesDisabled(async c=>setDoc(doc(c.firestore(),group),{memberUids:[a,b]}));
  const dbA=env.authenticatedContext(a,google).firestore(),dbB=env.authenticatedContext(b,google).firestore();
  const A=createTrialNotebook(dbA,a),B=createTrialNotebook(dbB,b);
  await assertSucceeds(A.createTopic('travel','旅行'));
  await assertSucceeds(B.createTopic('insurance','保険'));
  await Promise.all([A.send('travel','a-1','宿の候補'),B.send('travel','b-1','交通を確認')]);
  await A.send('travel','a-1','宿の候補');
  await assert.rejects(A.send('travel','a-1','別本文'));
  await assert.rejects(B.send('travel','a-1','宿の候補'));
  const rows=await B.readMessages('travel');
  assert.equal(rows.length,2);assert.deepEqual(new Set(rows.map(r=>r.author)),new Set([a,b]));
  assert.ok(rows.every(r=>r.createdAt?.toMillis()>0));
  assert.equal((await A.readMessages('insurance')).length,0);
  let stop=()=>{},timer;
  try{
   const received=new Promise((resolve,reject)=>{
    timer=setTimeout(()=>reject(Error('相手の投稿の購読がタイムアウト')),15000);
    stop=B.subscribeMessages('travel',(entries,state)=>{if(!state.cached&&!state.pending&&entries.some(r=>r.id==='live-1'&&r.author===a&&r.body==='リアルタイム試験'))resolve(entries)},reject);
   });
   await A.send('travel','live-1','リアルタイム試験');
   const updated=await received;assert.equal(updated.length,3);assert.ok(updated.some(r=>r.id==='b-1'));
  }finally{clearTimeout(timer);stop();}
  assert.equal((await B.readMessages('travel')).length,3);
  assert.equal((await A.readTopics()).length,2);
  assert.equal((await getDocs(collection(dbA,group+'/records'))).size,0);
  for(const db of [env.unauthenticatedContext().firestore(),env.authenticatedContext('outsider',google).firestore(),env.authenticatedContext(a,{firebase:{sign_in_provider:'password'}}).firestore()]){
   await assertFails(getDocs(collection(db,topics)));
   await assertFails(getDoc(doc(db,topics+'/travel/messages/a-1')));
   await assertFails(setDoc(doc(db,topics+'/travel/messages/forged'),{body:'偽装',author:a,createdAt:serverTimestamp()}));
  }
  await assertFails(setDoc(doc(dbA,topics+'/travel/messages/forged'),{body:'偽装',author:b,createdAt:serverTimestamp()}));
  await assertFails(setDoc(doc(dbA,topics+'/travel/messages/time'),{body:'時刻',author:a,createdAt:new Date(0)}));
  await assertFails(setDoc(doc(dbA,topics+'/missing/messages/orphan'),{body:'孤立',author:a,createdAt:serverTimestamp()}));
  await assertFails(deleteDoc(doc(dbA,topics+'/travel/messages/a-1')));
  await assertFails(setDoc(doc(dbA,topics+'/travel/messages/a-1'),{body:'上書き',author:a,createdAt:serverTimestamp()}));
  await assert.rejects(async()=>A.send('travel','blank','  '));
  await assert.rejects(async()=>A.send('travel','large','x'.repeat(4001)));
 }finally{await env.cleanup();}
});
