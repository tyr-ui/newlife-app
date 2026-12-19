import {test,expect} from '@playwright/test';
import {createServer} from 'node:http';
import {readFile} from 'node:fs/promises';

// Exercise the actual generated worker and production activation module, changing
// only shell asset paths and cache version to serve two synthetic releases.
test('実Service Worker: 別画面の入力を保護し、単一画面で新版へ切り替える',async({browser})=>{
 const generated=await readFile('dist/sw.js','utf8'),activation=await readFile('src/app-update.js','utf8');
 expect(generated.match(/const cacheName = 'newlife-shell-[a-f0-9]{16}';/g)).toHaveLength(1);
 expect(generated.match(/const shell = \[[^\n]*\];/g)).toHaveLength(1);
 let version='v1';
 const server=createServer((req,res)=>{
  const path=new URL(req.url,'http://localhost').pathname;
  let body,type='text/javascript';
  if(path==='/sw.js')body=generated.replace(/const cacheName = 'newlife-shell-[a-f0-9]{16}';/,"const cacheName = 'newlife-shell-"+version+"';").replace(/const shell = \[[^\n]*\];/,'const shell = '+JSON.stringify(['/','/activation.js','/asset-'+version+'.js'])+';');
  else if(path==='/activation.js')body=activation;
  else if(path==='/asset-'+version+'.js')body='window.loadedAsset='+JSON.stringify(version)+';';
  else if(path==='/'){type='text/html';body='<!doctype html><html lang="ja"><body><p id="version">'+version+'</p><textarea id="draft"></textarea><script type="module">import {activateAppUpdate,appUpdateFailure,appUpdateAction} from "/activation.js";window.activate=()=>activateAppUpdate(navigator.serviceWorker,{timeout:5000});window.describeFailure=e=>({failure:appUpdateFailure(e),action:appUpdateAction(appUpdateFailure(e))});window.reg=await navigator.serviceWorker.register("/sw.js");window.readyShell=()=>navigator.serviceWorker.controller.postMessage({type:"newlife-shell-ready-v1"});</script><script src="/asset-'+version+'.js"></script></body></html>'}
  else{res.writeHead(404);res.end();return}
  res.writeHead(200,{'Content-Type':type,'Cache-Control':'no-store'});res.end(body);
 });
 await new Promise((resolve,reject)=>{server.once('error',reject);server.listen(0,'127.0.0.1',resolve)});
 let context;
 try{
  const url='http://127.0.0.1:'+server.address().port+'/';
  context=await browser.newContext({serviceWorkers:'allow'});
  const a=await context.newPage();await a.goto(url);await a.waitForFunction(()=>window.reg&&navigator.serviceWorker.controller);
  expect(await a.evaluate(()=>window.loadedAsset)).toBe('v1');
  const b=await context.newPage();await b.goto(url);await b.waitForFunction(()=>window.reg&&navigator.serviceWorker.controller);await b.locator('#draft').fill('架空の未保存入力');
  version='v2';await a.evaluate(()=>window.reg.update());await a.waitForFunction(()=>window.reg.waiting?.state==='installed');
  expect(await a.evaluate(()=>window.loadedAsset)).toBe('v1');
  expect(await b.evaluate(()=>window.loadedAsset)).toBe('v1');
  const blocked=await a.evaluate(()=>window.activate().then(()=> 'unexpected',window.describeFailure));
  expect(blocked.failure.blocked).toBe(true);expect(blocked.failure.message).toContain('Safariのタブ');expect(blocked.action).toEqual({label:'別の画面を閉じたので再試行',needsConfirmation:false});await expect(b.locator('#draft')).toHaveValue('架空の未保存入力');
  const stillBlocked=await a.evaluate(()=>window.activate().then(()=> 'unexpected',window.describeFailure));expect(stillBlocked).toEqual(blocked);await expect(b.locator('#draft')).toHaveValue('架空の未保存入力');
  expect(await a.evaluate(()=>window.reg.waiting?.state)).toBe('installed');
  await b.close();
  const success=await a.evaluate(()=>window.activate().then(()=> 'ok',e=>e.message));
  expect(success).toBe('ok');
  await a.reload();await a.waitForFunction(()=>window.loadedAsset==='v2'&&window.reg);
  await expect(a.locator('#version')).toHaveText('v2');
  await expect.poll(async()=>{await a.evaluate(()=>window.readyShell());return a.evaluate(()=>caches.keys())}).toEqual(['newlife-shell-v2']);
 }finally{
  await context?.close();server.closeAllConnections();await new Promise(resolve=>server.close(resolve));
 }
});
