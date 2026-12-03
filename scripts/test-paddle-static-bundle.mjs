// Standalone experiment: never write into production public/dist directories.
import {writeFileSync,cpSync} from 'node:fs';
import {resolve,join} from 'node:path';
import {preview} from 'vite';
import {preparePaddleAssets} from './prepare-paddle-assets.mjs';
import {chromium} from '@playwright/test';
import {syntheticJapanesePng} from '../tests/ocr-fixture.js';
const root=resolve(process.argv[2]||'');
if(!process.argv[2]||!root.startsWith(resolve(process.env.RUNNER_TEMP||'/tmp')+'/'))throw Error('Use isolated temporary root');
const base='/paddle-ocr/v5/';
const site=join(root,'site');
await preparePaddleAssets(root,site);
cpSync('src/screenshot-ocr.js',join(site,'screenshot-ocr.js'));
cpSync('src/paddle-ocr-adapter.js',join(site,'paddle-ocr-adapter.js'));
writeFileSync(join(site,'index.html'),'<!doctype html><meta charset="utf-8"><title>OCR isolated static test</title>');
const server=await preview({root,configFile:false,build:{outDir:site},preview:{host:'127.0.0.1',port:4189,strictPort:true}});
let browser;
try{
 browser=await chromium.launch({headless:true});
 const context=await browser.newContext();
 const blocked=[],requests=[];
 await context.route('**/*',route=>{
  const req=route.request(),u=new URL(req.url());
  if(u.origin!=='http://127.0.0.1:4189'||!['GET','HEAD'].includes(req.method())){blocked.push(u.origin+u.pathname);return route.abort();}
  requests.push(u.pathname);return route.continue();
 });
 const page=await context.newPage();
 page.on('pageerror',error=>console.log('STATIC_PAGE_ERROR',error.message.slice(0,500)));
 page.on('console',msg=>{if(msg.type()==='error'||msg.type()==='warning')console.log('STATIC_BROWSER',msg.text().slice(0,500));});
 context.on('requestfailed',request=>{const u=new URL(request.url());console.log('STATIC_REQUEST_FAILED',u.origin+u.pathname.slice(0,200),request.failure()?.errorText);});
 page.on('worker',worker=>console.log('STATIC_WORKER',worker.url().slice(0,200)));
 await page.goto('http://127.0.0.1:4189/');
 if(requests.some(p=>p.startsWith(base)))throw Error('OCR unexpectedly loaded at page startup');
 let result;
 try{result=await page.evaluate(async({base64,base})=>{
  const started=performance.now();
  const {createEngine}=await import(base+'engine.js');
  const {createPaddleSession}=await import('/paddle-ocr-adapter.js');
  const session=createPaddleSession(createEngine);
  try{
   const bytes=Uint8Array.from(atob(base64),c=>c.charCodeAt(0));
   const file=new File([bytes],'fixture.png',{type:'image/png'});
   const signal=new AbortController().signal;
   const first=await session.recognize(file,signal);
   const firstMs=Math.round(performance.now()-started);
   const start=performance.now();
   const second=await session.recognize(file,signal);
   const text=second.text.normalize('NFKC').replace(/\s/g,'');
   if(first.text!==second.text||first.layout.length!==second.layout.length)throw Error('Session reuse recognition mismatch');
   return {firstMs,ms:Math.round(performance.now()-start),name:text.includes('冷蔵庫'),price:text.includes('50000'),lines:second.layout.length};
  }finally{session.close();}

 },{base64:syntheticJapanesePng,base});}catch(error){console.log('PADDLE_STATIC_FAILURE '+JSON.stringify({blocked,requests:[...new Set(requests)]}));throw error;}
 console.log('PADDLE_STATIC_RESULT '+JSON.stringify({result,blocked,requests:[...new Set(requests)]}));
 if(blocked.length||!result.name||!result.price||result.lines<2)throw Error('Static isolated inference failed');
}finally{
 await browser?.close();
 await new Promise((ok,fail)=>server.httpServer.close(err=>err?fail(err):ok()));
}
