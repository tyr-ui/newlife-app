// Isolated browser benchmark. Only synthetic images. No application, credentials,
// Firebase, real user data, or production dependencies are loaded.
import { cpSync, mkdirSync, writeFileSync, readFileSync, existsSync, createReadStream, statSync } from 'node:fs';
import { resolve, join } from 'node:path';
import { createServer } from 'vite';
import { chromium } from '@playwright/test';
const root=resolve(process.argv[2]||'');
const layoutComparison=process.argv.includes('--layout');
const standardOnly=process.argv.includes('--standard')||layoutComparison;
if((standardOnly&&process.argv.includes('--full'))||(layoutComparison&&process.argv.includes('--standard')))throw Error('Choose one comparison mode');
if(!process.argv[2]||!root.startsWith(resolve(process.env.RUNNER_TEMP||'/tmp')+'/'))throw Error('Use an isolated temporary directory');
mkdirSync(join(root,'public'),{recursive:true});
cpSync('public/ocr',join(root,'public/ocr'),{recursive:true});
cpSync('src/screenshot-ocr.js',join(root,'screenshot-ocr.js'));
if(layoutComparison){
 // Isolated experiment: keep production code unchanged and vary only initial PSM.
 const source=readFileSync('src/screenshot-ocr.js','utf8');
 const anchor='    if(priceOnly){';
 if(source.split(anchor).length!==2)throw Error('OCR layout experiment insertion point changed; review before comparing');
 writeFileSync(join(root,'screenshot-ocr-sparse.js'),source.replace(anchor,"    await bounded(worker.setParameters({tessedit_pageseg_mode:'11'}),signal,5000)\n"+anchor));
}
cpSync('src/screenshot-intake.js',join(root,'screenshot-intake.js'));
cpSync('src/ocr-spatial-price.js',join(root,'ocr-spatial-price.js'));
cpSync('tests/ocr-fixture.js',join(root,'ocr-fixture.js'));
if(!standardOnly){
 cpSync(join(root,'node_modules/onnxruntime-web/dist'),join(root,'public/ort'),{recursive:true});
 writeFileSync(join(root,'paddle-sdk.js'),"export {PaddleOCR} from '@paddleocr/paddleocr-js';");
}
writeFileSync(join(root,'index.html'),'<!doctype html><html lang="ja"><meta charset="utf-8"><title>Synthetic OCR benchmark</title><body>Isolated benchmark</body></html>');
writeFileSync(join(root,'bench.js'),readFileSync('tests/paddle-ocr-benchmark-browser.js'));
// ORT dynamically imports its own .mjs files. Serve them verbatim before
// Vite's source transform middleware (which rejects public-dir imports).
const rawOrtAssets={name:'raw-ort-assets',configureServer(server){
 server.middlewares.use((req,res,next)=>{
  const pathname=new URL(req.url,'http://localhost').pathname;
  if(!pathname.startsWith('/ort/'))return next();
  const name=pathname.slice('/ort/'.length);
  if(!['GET','HEAD'].includes(req.method)||!/^[-a-zA-Z0-9_.]+\.(mjs|js|wasm)$/.test(name)){res.statusCode=404;return res.end();}
  const file=join(root,'public/ort',name);
  if(!existsSync(file)||!statSync(file).isFile()){res.statusCode=404;return res.end();}
  res.setHeader('Content-Type',name.endsWith('.wasm')?'application/wasm':'text/javascript; charset=utf-8');
  res.setHeader('Content-Length',statSync(file).size);
  if(req.method==='HEAD')return res.end();
  createReadStream(file).on('error',()=>res.destroy()).pipe(res);
 });
}};
const server=await createServer({root,configFile:false,plugins:[rawOrtAssets],server:{host:'127.0.0.1',port:4188,strictPort:true}});
let browser;
try{
 await server.listen();
 browser=await chromium.launch({headless:true});
 const result={caseCount:20,engines:[]};
 const versions=layoutComparison?['Tesseract','Tesseract-PSM11']:standardOnly?['Tesseract']:process.argv.includes('--full')?['Tesseract','PP-OCRv5','PP-OCRv6']:['PP-OCRv5','PP-OCRv5-worker'];
 for(const version of versions){
  // Separate browser contexts isolate storage and page/module state.
  const context=await browser.newContext();
  try{
   const page=await context.newPage();
   const assets=[],pending=[];
   context.on('requestfinished',request=>{pending.push((async()=>{try{const u=new URL(request.url());if(!['http:','https:'].includes(u.protocol))return;const sizes=await request.sizes();assets.push({url:u.origin+u.pathname,bodyBytes:sizes.responseBodySize});}catch{}})())});
   await context.route('**/*',route=>['GET','HEAD'].includes(route.request().method())&&(!standardOnly||new URL(route.request().url()).origin==='http://127.0.0.1:4188')?route.continue():route.abort());
   page.on('requestfailed',r=>console.log('BENCHMARK_REQUEST_FAILED',new URL(r.url()).hostname,r.failure()?.errorText));
   await page.goto('http://127.0.0.1:4188/');
   const measured=await page.evaluate(async version=>{const m=await import('/bench.js');return m.runBenchmark(version,()=>import('/paddle-sdk.js'),()=>import('/screenshot-ocr-sparse.js'))},version);
   if(measured.caseCount!==result.caseCount)throw Error('Unexpected fixture count');
   await Promise.all(pending);
   const total=assets.reduce((s,a)=>s+a.bodyBytes,0);
   const external=assets.filter(a=>!a.url.startsWith('http://127.0.0.1:4188/'));
   measured.engines[0].network={totalResponseBodyBytes:total,externalResponseBodyBytes:external.reduce((s,a)=>s+a.bodyBytes,0),assets:assets.filter(a=>a.bodyBytes>=100000||!a.url.startsWith('http://127.0.0.1:4188/')).sort((a,b)=>b.bodyBytes-a.bodyBytes)};
   result.engines.push(...measured.engines);
   console.log('OCR_ENGINE_RESULT '+JSON.stringify(measured));
  }finally{await context.close();}
 }
 console.log('PADDLE_OCR_BENCHMARK '+JSON.stringify(result));
 if(result.engines.some(e=>e.error))throw Error('One or more benchmark engines failed; no production change approved.');
 if(result.engines.length!==versions.length||result.engines.some(e=>e.cases?.length!==result.caseCount))throw Error('Incomplete comparison');
 if(result.engines.filter(e=>!layoutComparison||e.version==='Tesseract').some(e=>!e.cases[0].namesCorrect||!e.cases[0].amountsCorrect))throw Error('Baseline fixture regression');
 if(!standardOnly&&!process.argv.includes('--full')){
  const [direct,worker]=result.engines;
  for(let i=0;i<result.caseCount;i++){
   const a=direct.cases[i],b=worker.cases[i];
   if(a.id!==b.id||a.namesCorrect!==b.namesCorrect||a.amountsCorrect!==b.amountsCorrect||a.unexpectedAmounts!==b.unexpectedAmounts||JSON.stringify(a.pairs)!==JSON.stringify(b.pairs))throw Error('Worker/direct result mismatch: '+a.id);
  }
 }
}finally{
 await browser?.close();
 await server.close();
}
