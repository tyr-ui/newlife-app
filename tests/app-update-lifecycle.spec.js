import {createServer} from 'node:http';
import {readFile} from 'node:fs/promises';
import {test,expect} from '@playwright/test';

// Exercise the generated worker's real lifecycle and fetch handlers with small synthetic shells.
// The only substitutions are the cache name and shell paths; never touch a production origin.
async function fixture(){
 const worker=await readFile(new URL('../dist/sw.js',import.meta.url),'utf8');
 if(!/const cacheName = 'newlife-shell-[^']+';/.test(worker)||!/const shell = \[[^\n]*\];/.test(worker))throw Error('Generated shell format changed; review this fixture');
 let version=1,failInstall=false;
 const server=createServer((req,res)=>{
  const path=new URL(req.url,'http://localhost').pathname;
  res.setHeader('Cache-Control','no-store');
  if(path==='/sw.js'){
   res.setHeader('Content-Type','text/javascript');
   return res.end(worker.replace(/const cacheName = 'newlife-shell-[^']+';/,"const cacheName = 'newlife-shell-fixture-"+version+"';").replace(/const shell = \[[^\n]*\];/,'const shell = ["/","/asset-v'+version+'.js"];'));
  }
  if(path==='/'){
   res.setHeader('Content-Type','text/html; charset=utf-8');
   return res.end('<!doctype html><title>架空更新試験</title><p id="version">版 '+version+'</p><input aria-label="架空の未保存入力"><script src="/asset-v'+version+'.js"></script><script>navigator.serviceWorker.register("/sw.js").catch(()=>{});</script>');
  }
  if(path==='/asset-v'+version+'.js'&&!(version===2&&failInstall)){
   res.setHeader('Content-Type','text/javascript');return res.end('window.shellVersion='+version+';');
  }
  res.statusCode=404;res.end('not found');
 });
 await new Promise((resolve,reject)=>{server.once('error',reject);server.listen(0,'127.0.0.1',resolve)});
 return {url:'http://127.0.0.1:'+server.address().port+'/',release:(fail=false)=>{version=2;failInstall=fail},close:()=>new Promise(resolve=>{server.close(resolve);server.closeAllConnections()})};
}
const controlled=page=>page.waitForFunction(()=>Boolean(navigator.serviceWorker.controller));
const cachesIn=page=>page.evaluate(()=>caches.keys());

test('生成済みSW：待機版があっても再読み込みだけでは更新できず別画面の入力は保持される',async({browser})=>{
 const f=await fixture(),context=await browser.newContext({serviceWorkers:'allow'});
 try{
  const a=await context.newPage();await a.goto(f.url);await controlled(a);
  const b=await context.newPage();await b.goto(f.url);await controlled(b);
  await expect(a.locator('#version')).toHaveText('版 1');await expect(b.locator('#version')).toHaveText('版 1');
  await b.getByLabel('架空の未保存入力').fill('別画面の架空の入力');
  f.release();await a.evaluate(async()=>{const reg=await navigator.serviceWorker.ready;await reg.update()});
  await a.waitForFunction(async()=>Boolean((await navigator.serviceWorker.getRegistration()).waiting));
  expect(await cachesIn(a)).toEqual(expect.arrayContaining(['newlife-shell-fixture-1','newlife-shell-fixture-2']));
  await a.reload();await controlled(a);await expect(a.locator('#version')).toHaveText('版 1');
  expect(await a.evaluate(()=>window.shellVersion)).toBe(1);
  await expect(b.getByLabel('架空の未保存入力')).toHaveValue('別画面の架空の入力');
  expect(await b.evaluate(()=>window.shellVersion)).toBe(1);
  expect(await a.evaluate(async()=>Boolean((await navigator.serviceWorker.getRegistration()).waiting))).toBe(true);
  // The installed pair must still work offline while an update waits on another tab.
  await context.setOffline(true);
  await a.reload();await controlled(a);
  await expect(a.locator('#version')).toHaveText('版 1');
  expect(await a.evaluate(()=>window.shellVersion)).toBe(1);
  await a.close();
  await expect(b.getByLabel('架空の未保存入力')).toHaveValue('別画面の架空の入力');
  expect(await b.evaluate(async()=>(await navigator.serviceWorker.ready).waiting?.state)).toBe('installed');
 }finally{await context.close();await f.close()}
});

test('生成済みSW：新版の資材取得失敗時は旧版を維持する',async({browser})=>{
 const f=await fixture(),context=await browser.newContext({serviceWorkers:'allow'});
 try{
  const page=await context.newPage();await page.goto(f.url);await controlled(page);
  f.release(true);
  const state=await page.evaluate(async()=>{
   const reg=await navigator.serviceWorker.ready;
   const outcome=new Promise(resolve=>{reg.addEventListener('updatefound',()=>{const w=reg.installing;if(!w)return;const check=()=>{if(['redundant','installed','activated'].includes(w.state))resolve(w.state)};w.addEventListener('statechange',check);check()},{once:true})});
   await reg.update();return outcome;
  });
  expect(state).toBe('redundant');
  expect(await page.evaluate(async()=>Boolean((await navigator.serviceWorker.getRegistration()).waiting))).toBe(false);
  await page.reload();await controlled(page);await expect(page.locator('#version')).toHaveText('版 1');
  expect(await page.evaluate(()=>window.shellVersion)).toBe(1);
  expect(await cachesIn(page)).toContain('newlife-shell-fixture-1');
  expect(await cachesIn(page)).not.toContain('newlife-shell-fixture-2');
 }finally{await context.close();await f.close()}
});
