import {test,expect} from '@playwright/test';
import {readFile} from 'node:fs/promises';
import {initializeTestEnvironment} from '@firebase/rules-unit-testing';
import {doc,setDoc} from 'firebase/firestore';
import {createNotebookEditTrial} from '../experiments/notebook-edit-trial.js';

test('投稿編集画面: 別端末の編集を反映し古い下書きを上書きせず削除復元を同期',async({browser})=>{
 const base=await readFile('firestore.rules','utf8'),fragment=await readFile('experiments/notebook-edit-trial.rules.fragment','utf8'),marker='    match /newlifeGroups/shared {';
 expect(base.split(marker)).toHaveLength(2);expect(process.env.FIRESTORE_EMULATOR_HOST).toBeTruthy();
 const env=await initializeTestEnvironment({projectId:'demo-newlife-notebook-edit',firestore:{rules:base.replace(marker,()=>fragment+marker)}}),contexts=[];
 try{
  await env.clearFirestore();
  await env.withSecurityRulesDisabled(c=>setDoc(doc(c.firestore(),'newlifeGroups/shared'),{memberUids:['trial-a','trial-b']}));
  const actor=env.authenticatedContext('trial-a',{firebase:{sign_in_provider:'google.com'}}).firestore();
  await createNotebookEditTrial(actor,'trial-a').create('ui-post','架空の初期投稿');
  async function open(uid){
   const context=await browser.newContext({viewport:{width:320,height:700}});contexts.push(context);
   await context.route('**/*',route=>['localhost','127.0.0.1'].includes(new URL(route.request().url()).hostname)?route.continue():route.abort());
   const page=await context.newPage();await page.goto('/experiments/notebook-edit-harness.html?actor='+uid+'&post=ui-post');return page;
  }
  const a=await open('trial-a'),a2=await open('trial-a'),b=await open('trial-b');
  for(const p of [a,a2,b])await expect(p.getByText('架空の初期投稿',{exact:true})).toBeVisible();
  await expect(b.getByRole('button',{name:'編集',exact:true})).toHaveCount(0);
  await a.getByRole('button',{name:'編集',exact:true}).click();await a.getByLabel('編集本文').fill('別端末より古い入力');
  await a2.getByRole('button',{name:'編集',exact:true}).click();await a2.getByLabel('編集本文').fill('先に保存した投稿');await a2.getByRole('button',{name:'編集を保存'}).click();
  await expect(b.getByText('先に保存した投稿',{exact:true})).toBeVisible();
  await expect(a.getByRole('alert')).toContainText('別の端末で変更');await expect(a.getByLabel('編集本文')).toHaveValue('別端末より古い入力');await expect(a.getByRole('button',{name:'編集を保存'})).toBeDisabled();
  await expect(a.getByRole('button',{name:'下書きをコピー'})).toBeEnabled();
  a.once('dialog',dialog=>dialog.accept());await a.getByRole('button',{name:'下書きを破棄して最新を確認'}).click();await expect(a.getByLabel('編集本文')).toHaveCount(0);await expect(a.getByText('先に保存した投稿',{exact:true})).toBeVisible();
  a.once('dialog',dialog=>dialog.dismiss());await a.getByRole('button',{name:'削除',exact:true}).click();await expect(b.getByText('先に保存した投稿',{exact:true})).toBeVisible();
  a.once('dialog',dialog=>dialog.accept());await a.getByRole('button',{name:'削除',exact:true}).click();
  for(const p of [a,a2,b]){await expect(p.getByText('削除された投稿',{exact:true})).toBeVisible();await expect(p.getByText('先に保存した投稿',{exact:true})).toHaveCount(0)}
  await expect(b.getByRole('button',{name:'削除を取り消す'})).toHaveCount(0);
  await a.getByRole('button',{name:'削除を取り消す'}).click();await expect(b.getByText('先に保存した投稿',{exact:true})).toBeVisible();
  const c=await open('outsider');await expect(c.getByRole('alert')).toContainText('投稿を読み込めません');await expect(c.getByText('先に保存した投稿',{exact:true})).toHaveCount(0);
  await a.getByRole('button',{name:'編集',exact:true}).click();await a.getByLabel('編集本文').fill('権限失効前の下書き');
  await env.withSecurityRulesDisabled(ctx=>setDoc(doc(ctx.firestore(),'newlifeGroups/shared'),{memberUids:['trial-b','trial-c']}));
  for(const p of [a,a2]){await expect(p.getByRole('alert')).toContainText('投稿を読み込めません');await expect(p.getByText('先に保存した投稿',{exact:true})).toHaveCount(0);await expect(p.getByLabel('編集本文')).toHaveCount(0)}
  await expect(b.getByText('先に保存した投稿',{exact:true})).toBeVisible();
  // Rejoining requires explicit resubscription; never restore a revoked draft.
  await env.withSecurityRulesDisabled(ctx=>setDoc(doc(ctx.firestore(),'newlifeGroups/shared'),{memberUids:['trial-a','trial-b']}));
  await a.getByRole('button',{name:'最新状態を確認'}).click();
  await expect(a.getByText('先に保存した投稿',{exact:true})).toBeVisible();await expect(a.getByLabel('編集本文')).toHaveCount(0);
  expect(await a.evaluate(()=>JSON.stringify([Object.entries(localStorage),Object.entries(sessionStorage)]).includes('権限失効前の下書き'))).toBe(false);
  for(const p of [a,a2,b,c])expect(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
 }finally{for(const context of contexts)await context.close();await env.cleanup()}
});
