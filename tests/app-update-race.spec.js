import {test,expect} from '@playwright/test';
import {createServer} from 'node:http';
import {readFile} from 'node:fs/promises';

// The #582 controlled race, now asserting the safe production behavior. Only
// the synthetic shell and barrier substitutions differ from the generated worker.
test('更新照合後に開いた旧画面の未保存入力・ハッシュ資材を保護し、新版のHTMLだけ配信する',async({browser})=>{
 test.setTimeout(30000);
 const generated=await readFile('dist/sw.js','utf8'),activation=await readFile('src/app-update.js','utf8');
 expect(generated.match(/const cacheName = 'newlife-shell-[a-f0-9]{16}';/g)).toHaveLength(1);
 expect(generated.match(/const shell = \[[^\n]*\];/g)).toHaveLength(1);
 expect(generated.match(/await self\.skipWaiting\(\);/g)).toHaveLength(1);
 const asset=v=>'/assets/lazy-'+(v===1?'oldhash1':'newhash2')+'.js';
 const css=v=>'/assets/style-'+(v===1?'oldhash1':'newhash2')+'.css';
 const cache=v=>'newlife-shell-'+String(v).padStart(16,'0');
 let version=1,releaseHold,enteredHold;
 const held=new Promise(resolve=>{enteredHold=resolve});
 const server=createServer((req,res)=>{
  const path=new URL(req.url,'http://localhost').pathname;
  res.setHeader('Cache-Control','no-store');
  if(path==='/fixture-hold'){
   releaseHold=()=>{if(!res.writableEnded)res.end('continue')};enteredHold();return;
  }
  if(path==='/sw.js'){
   res.setHeader('Content-Type','text/javascript');
   return res.end(generated.replace(/const cacheName = 'newlife-shell-[a-f0-9]{16}';/,"const cacheName = '"+cache(version)+"';")
     .replace(/const shell = \[[^\n]*\];/,'const shell = '+JSON.stringify(['/','/activation.js',asset(version),css(version),...(version===1?['/legacy-plain.js']:[])])+';')
     .replace('await self.skipWaiting();',"await fetch('/fixture-hold'); await self.skipWaiting();"));
  }
  if(path==='/activation.js'){res.setHeader('Content-Type','text/javascript');return res.end(activation)}
  if(path===asset(version)){res.setHeader('Content-Type','text/javascript');return res.end('export const version='+version+';')}
  if(path===css(version)){res.setHeader('Content-Type','text/css');return res.end('/* version '+version+' */')}
  if(path==='/legacy-plain.js'&&version===1){res.setHeader('Content-Type','text/javascript');return res.end('/* legacy */')}
  if(path==='/'){
   res.setHeader('Content-Type','text/html; charset=utf-8');
   return res.end('<!doctype html><p id="version">'+version+'</p><input id="draft" aria-label="未保存の架空入力"><script type="module">import {activateAppUpdate} from "/activation.js";window.activate=()=>activateAppUpdate(navigator.serviceWorker,{timeout:15000});window.reg=await navigator.serviceWorker.register("/sw.js");window.readyShell=()=>navigator.serviceWorker.controller.postMessage({type:"newlife-shell-ready-v1"});</script>');
  }
  res.statusCode=404;res.end('not found');
 });
 await new Promise((resolve,reject)=>{server.once('error',reject);server.listen(0,'127.0.0.1',resolve)});
 const url='http://127.0.0.1:'+server.address().port+'/';
 let context,timer,activationOutcome;
 try{
  context=await browser.newContext({serviceWorkers:'allow'});
  const a=await context.newPage();await a.goto(url);await a.waitForFunction(()=>window.reg&&navigator.serviceWorker.controller);
  await expect(a.locator('#version')).toHaveText('1');
  expect(await a.evaluate(async([name,path])=>!!(await (await caches.open(name)).match(path)),[cache(1),asset(1)])).toBe(true);
  version=2;await a.evaluate(()=>window.reg.update());await a.waitForFunction(()=>window.reg.waiting?.state==='installed');
  activationOutcome=a.evaluate(()=>window.activate().then(()=> 'ok',e=>e.message));activationOutcome.catch(()=>{});
  await Promise.race([held,new Promise((_,reject)=>{timer=setTimeout(()=>reject(Error('skipWaiting直前の待機を確認できません')),10000)})]);
  clearTimeout(timer);
  const b=await context.newPage();await b.goto(url);await b.waitForFunction(()=>window.reg&&navigator.serviceWorker.controller);
  await expect(b.locator('#version')).toHaveText('1');
  await b.locator('#draft').fill('競合中の架空入力');
  await b.evaluate(()=>{window.beforeUpdateController=navigator.serviceWorker.controller});
  expect(await b.evaluate(()=>caches.keys())).toEqual(expect.arrayContaining([cache(1),cache(2)]));
  releaseHold();expect(await activationOutcome).toBe('ok');
  await b.waitForFunction(()=>navigator.serviceWorker.controller?.state==='activated'&&navigator.serviceWorker.controller!==window.beforeUpdateController);
  // The late old screen must not be reloaded; its exact old cache responses
  // remain available even though the fixture server now returns 404 for them.
  await expect(b.locator('#version')).toHaveText('1');
  await expect(b.locator('#draft')).toHaveValue('競合中の架空入力');
  expect(await b.evaluate(async path=>{const r=await fetch(path);return [r.status,await r.text()]},asset(1))).toEqual([200,'export const version=1;']);
  expect(await b.evaluate(async path=>{const r=await fetch(path);return [r.status,await r.text()]},css(1))).toEqual([200,'/* version 1 */']);
  expect(await b.evaluate(async()=> (await fetch('/legacy-plain.js')).status)).toBe(404);
  expect(await b.evaluate(async path=>(await fetch(path+'?other=1')).status,asset(1))).toBe(404);

  // A new navigation gets only the current HTML. Its ready signal cannot
  // authorize deletion while an unknown old document still exists.
  await a.reload();await a.waitForFunction(()=>window.readyShell&&navigator.serviceWorker.controller);
  await expect(a.locator('#version')).toHaveText('2');
  await a.evaluate(()=>window.readyShell());await b.evaluate(()=>window.readyShell());
  expect(await b.evaluate(async path=>(await fetch(path)).status,asset(1))).toBe(200);
  expect(await b.evaluate(()=>caches.keys())).toEqual(expect.arrayContaining([cache(1),cache(2)]));
  await expect(b.locator('#draft')).toHaveValue('競合中の架空入力');
  await b.close();
  // A repeating ready signal covers the case where the prior cleanup was in flight.
  await expect.poll(async()=>{await a.evaluate(()=>window.readyShell());return a.evaluate(()=>caches.keys())}).toEqual([cache(2)]);
  await expect(a.locator('#version')).toHaveText('2');
 }finally{
  clearTimeout(timer);releaseHold?.();
  await context?.close();
  if(activationOutcome)await activationOutcome.catch(()=>{});
  server.closeAllConnections();await new Promise(resolve=>server.close(resolve));
 }
});
