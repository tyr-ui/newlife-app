import {test,expect} from '@playwright/test';
import {readFile} from 'node:fs/promises';
import {initializeTestEnvironment} from '@firebase/rules-unit-testing';
import {doc,setDoc,getDocs,collection,writeBatch,Timestamp} from 'firebase/firestore';

test('連絡帳: 独立した2画面がエミュレーターで投稿を相互受信し第三者は拒否される',async({browser})=>{
 const base=await readFile('firestore.rules','utf8'),fragment=await readFile('experiments/notebook-trial.rules.fragment','utf8'),marker='    match /newlifeGroups/shared {';
 expect(base.split(marker)).toHaveLength(2);
 expect(process.env.FIRESTORE_EMULATOR_HOST).toBeTruthy();
 const env=await initializeTestEnvironment({projectId:'demo-newlife-notebook-ui',firestore:{rules:base.replace(marker,()=>fragment+marker)}});
 const contexts=[];
 try{
  await env.clearFirestore();
  await env.withSecurityRulesDisabled(async c=>setDoc(doc(c.firestore(),'newlifeGroups/shared'),{memberUids:['trial-a','trial-b']}));
  async function actor(uid){
   const context=await browser.newContext({viewport:{width:390,height:700}});contexts.push(context);
   await context.route('**/*',route=>{const u=new URL(route.request().url());return ['localhost','127.0.0.1'].includes(u.hostname)?route.continue():route.abort()});
   const page=await context.newPage();await page.goto('http://localhost:4173/experiments/notebook-ui-harness.html?actor='+uid);return page;
  }
  const A=await actor('trial-a'),B=await actor('trial-b');
  await A.getByLabel('新しいテーマ').fill('架空の旅行');
  await expect(A.getByRole('button',{name:'テーマを作成'})).toBeEnabled({timeout:20000});
  await A.getByRole('button',{name:'テーマを作成'}).click();
  for(const page of [A,B])await page.getByRole('button',{name:/架空の旅行/}).click();
  await A.getByLabel('メッセージ').fill('宿泊先の候補を比較');
  await B.getByLabel('メッセージ').fill('交通費を確認');
  await Promise.all([A.getByRole('button',{name:'送信'}).click(),B.getByRole('button',{name:'送信'}).click()]);
  for(const [page,own,other] of [[A,'宿泊先の候補を比較','交通費を確認'],[B,'交通費を確認','宿泊先の候補を比較']]){
   await expect(page.locator('.notebook-message.own').filter({hasText:own})).toHaveCount(1);
   await expect(page.locator('.notebook-message:not(.own)').filter({hasText:other})).toHaveCount(1);
   expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
  }
  // Backdated synthetic messages with identical timestamps exercise document-ID tie breaking.
  await env.withSecurityRulesDisabled(async c=>{
   const db=c.firestore(),snapshot=await getDocs(collection(db,'newlifeGroups/shared/notebookTrial'));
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
  const C=await actor('outsider');
  await expect(C.getByRole('alert')).toContainText('連絡帳を読み込めませんでした。');
  await expect(C.getByRole('button',{name:'テーマを作成'})).toBeDisabled();
  await expect(C.getByRole('button',{name:/架空の旅行/})).toHaveCount(0);
  await env.withSecurityRulesDisabled(async c=>{expect((await getDocs(collection(c.firestore(),'newlifeGroups/shared/records'))).size).toBe(0)});
 }finally{for(const context of contexts)await context.close();await env.cleanup();}
});
