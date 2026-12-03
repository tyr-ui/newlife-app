// Standalone experiment: never write into production public/dist directories.
import {mkdirSync,writeFileSync,readFileSync,cpSync,readdirSync,statSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {execFileSync} from 'node:child_process';
import {resolve,join,relative} from 'node:path';
import {build,preview} from 'vite';
import {chromium} from '@playwright/test';
import {syntheticJapanesePng} from '../tests/ocr-fixture.js';
const root=resolve(process.argv[2]||'');
if(!process.argv[2]||!root.startsWith(resolve(process.env.RUNNER_TEMP||'/tmp')+'/'))throw Error('Use isolated temporary root');
const base='/paddle-ocr/v5/';
const site=join(root,'site'),out=join(site,'paddle-ocr/v5');
mkdirSync(out,{recursive:true});
const entry=join(root,'engine.js');
writeFileSync(entry,`import {PaddleOCR} from '@paddleocr/paddleocr-js';
export async function createEngine(){
 const base=new URL('/paddle-ocr/v5/',location.origin);
 return PaddleOCR.create({textDetectionModelName:'PP-OCRv5_mobile_det',textRecognitionModelName:'PP-OCRv5_mobile_rec',textDetectionModelAsset:{url:new URL('models/det.tar',base).href},textRecognitionModelAsset:{url:new URL('models/rec.tar',base).href},worker:true,ortOptions:{backend:'wasm',numThreads:1,wasmPaths:new URL('ort/',base).href}});
}
`);
await build({root,base,configFile:false,publicDir:false,worker:{format:'es'},build:{outDir:out,emptyOutDir:true,assetsInlineLimit:0,rollupOptions:{input:entry,preserveEntrySignatures:'strict',output:{entryFileNames:'engine.js',chunkFileNames:'assets/[name]-[hash].js',assetFileNames:'assets/[name]-[hash][extname]'}},sourcemap:false}});
mkdirSync(join(out,'models'),{recursive:true});
mkdirSync(join(out,'ort'),{recursive:true});
const upstream='https://paddle-model-ecology.bj.bcebos.com/paddlex/official_inference_model/paddle3.0.0/';
for(const [name,asset,size,sha256] of [['det','PP-OCRv5_mobile_det_onnx_infer.tar',4843520,'781056046c9ed77a15c94681605db6a0f62317c2e9cce6931c71da2478d4bc30'],['rec','PP-OCRv5_mobile_rec_onnx_infer.tar',16701440,'f7e792bc836f36e7ef895ad47c426d75b0b75b1650caa6d63fe9418441ffba8c']]){
 const dest=join(out,'models',name+'.tar');
 execFileSync('curl',['--fail','--silent','--show-error','--proto','=https','--max-time','120','--max-filesize',String(size),upstream+asset,'-o',dest],{stdio:'inherit'});
 if(statSync(dest).size!==size||createHash('sha256').update(readFileSync(dest)).digest('hex')!==sha256)throw Error('Unexpected model integrity: '+name);
}
for(const name of ['ort-wasm-simd-threaded.jsep.mjs','ort-wasm-simd-threaded.jsep.wasm']){
 cpSync(join(root,'node_modules/onnxruntime-web/dist',name),join(out,'ort',name));
}
function manifest(dir){
 return readdirSync(dir,{withFileTypes:true}).flatMap(d=>{
  const p=join(dir,d.name);
  if(d.isDirectory())return manifest(p);
  const buf=readFileSync(p);return [{path:relative(out,p),bytes:buf.length,sha256:createHash('sha256').update(buf).digest('hex')}];
 });
}
const assets=manifest(out);
console.log('PADDLE_STATIC_ASSETS '+JSON.stringify({totalBytes:assets.reduce((s,a)=>s+a.bytes,0),assets}));
for(const name of ['@paddleocr/paddleocr-js','onnxruntime-web']){
 const p=JSON.parse(readFileSync(join(root,'node_modules',name,'package.json'),'utf8'));
 console.log('PADDLE_PACKAGE '+JSON.stringify({name:p.name,version:p.version,license:p.license}));
}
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
  const engine=await createEngine();
  try{
   await engine.initialize();
   const initMs=Math.round(performance.now()-started);
   const bytes=Uint8Array.from(atob(base64),c=>c.charCodeAt(0));
   const start=performance.now();
   const [r]=await engine.predict(new Blob([bytes],{type:'image/png'}));
   const text=r.items.map(i=>i.text).join('\n').normalize('NFKC').replace(/\s/g,'');
   return {initMs,ms:Math.round(performance.now()-start),name:text.includes('冷蔵庫'),price:text.includes('50000'),lines:r.items.length};
  }finally{await engine.dispose();}
 },{base64:syntheticJapanesePng,base});}catch(error){console.log('PADDLE_STATIC_FAILURE '+JSON.stringify({blocked,requests:[...new Set(requests)]}));throw error;}
 console.log('PADDLE_STATIC_RESULT '+JSON.stringify({result,blocked,requests:[...new Set(requests)]}));
 if(blocked.length||!result.name||!result.price||result.lines<2)throw Error('Static isolated inference failed');
}finally{
 await browser?.close();
 await new Promise((ok,fail)=>server.httpServer.close(err=>err?fail(err):ok()));
}
