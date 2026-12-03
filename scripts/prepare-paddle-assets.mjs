// Shared production-candidate asset generator. Writes only to a caller supplied
// temporary directory; never deploys or enables the app feature.
import {mkdirSync,writeFileSync,readFileSync,cpSync,readdirSync,statSync,existsSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {execFileSync} from 'node:child_process';
import {resolve,join,relative} from 'node:path';
import {build} from 'vite';
export async function preparePaddleAssets(root,site){
 root=resolve(root);site=resolve(site);
 if(!site.startsWith(root+'/'))throw Error('Output must be inside isolated root');
 const base='/paddle-ocr/v5/',out=join(site,'paddle-ocr/v5');
 mkdirSync(out,{recursive:true});
const entry=join(root,'engine.js');
// The host module contains no SDK code. All OpenCV/ORT execution occurs in
// a dedicated worker with no DOM or access to the application's JS objects.
writeFileSync(entry,`export async function createEngine(){
 const worker=new Worker(new URL('./ocr-runtime.js',import.meta.url),{type:'module'});
 const pending=new Map();let seq=0,closed=false;
 function close(reason){
  if(closed)return;closed=true;worker.terminate();
  for(const p of pending.values())p.reject(Error(reason));
  pending.clear();
 }
 worker.onmessage=e=>{
  const p=pending.get(e.data?.id);if(!p)return;
  pending.delete(e.data.id);
  if(e.data.error)p.reject(Error(e.data.error));else p.resolve(e.data.result);
 };
 worker.onerror=e=>close(e.message||'OCR worker failed');
 worker.onmessageerror=()=>close('OCR worker response could not be read');
 function request(type,input){
  if(closed)return Promise.reject(Error('OCR worker closed'));
  return new Promise((resolve,reject)=>{
   const id=++seq;pending.set(id,{resolve,reject});
   try{worker.postMessage({id,type,input})}catch(error){pending.delete(id);reject(error);}
  });
 }
 return {initialize:()=>request('initialize'),predict:input=>request('predict',input),dispose:()=>close('OCR worker closed')};
}
`);
writeFileSync(join(root,'ocr-runtime.js'),`import {PaddleOCR} from '@paddleocr/paddleocr-js';
let engine;
self.onmessage=async e=>{
 const {id,type,input}=e.data;
 try{
  if(type==='initialize'){
   const base=new URL('/paddle-ocr/v5/',self.location.origin);
   engine=await PaddleOCR.create({textDetectionModelName:'PP-OCRv5_mobile_det',textRecognitionModelName:'PP-OCRv5_mobile_rec',textDetectionModelAsset:{url:new URL('models/det.tar',base).href},textRecognitionModelAsset:{url:new URL('models/rec.tar',base).href},worker:true,initialize:false,ortOptions:{backend:'wasm',numThreads:1,wasmPaths:new URL('ort/',base).href}});
   await engine.initialize();self.postMessage({id,result:null});
  }else if(type==='predict'&&engine){
   const results=await engine.predict(input);
   self.postMessage({id,result:results.map(r=>({items:r.items.map(i=>({text:i.text,poly:i.poly,score:i.score}))}))});
  }else throw Error('Invalid OCR request');
 }catch(error){self.postMessage({id,error:String(error?.message??error).slice(0,400)});}
};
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

 // Preserve upstream licensing material for the package tree and report gaps.
 // Production release must separately reject unresolved license-review entries.
 const notices=[];
 function collect(dir){
  if(!existsSync(dir))return;
  for(const d of readdirSync(dir,{withFileTypes:true})){
   if(!d.isDirectory()||d.name.startsWith('.'))continue;
   const p=join(dir,d.name);
   if(d.name.startsWith('@')){collect(p);continue;}
   if(!existsSync(join(p,'package.json')))continue;
   const meta=JSON.parse(readFileSync(join(p,'package.json'),'utf8'));
   const docs=readdirSync(p,{withFileTypes:true}).filter(f=>f.isFile()&&/^(licen[sc]e|copying|notice|third.party.notices)([._-].*)?$/i.test(f.name));
   notices.push({name:meta.name,version:meta.version,license:meta.license??null,docs:docs.map(f=>({name:f.name,text:readFileSync(join(p,f.name),'utf8')}))});
   collect(join(p,'node_modules'));
  }
 }
 collect(join(root,'node_modules'));
 // Version-specific supplemental material; retain unresolved packages until
 // their full notices (including embedded third-party code) are reviewed.
 const supplementalDir=resolve('scripts/paddle-runtime/licenses');
 for(const n of notices){
  const files=n.name==='@paddleocr/paddleocr-js'&&n.version==='0.4.2'?['paddleocr-LICENSE.txt']:
   n.name==='clipper-lib'&&n.version==='6.4.2'?['clipper-attributions.txt','boost-LICENSE.txt','jsbn-LICENSE.txt']:[];
  for(const name of files)n.docs.push({name,text:readFileSync(join(supplementalDir,name),'utf8')});
 }
 const missing=notices.filter(n=>!n.license||!n.docs.some(d=>/^(licen[sc]e|copying|paddleocr-LICENSE|boost-LICENSE)/i.test(d.name))).map(n=>({name:n.name,version:n.version,license:n.license}));
 console.log('PADDLE_LICENSE_INVENTORY '+JSON.stringify(notices.map(({name,version,license,docs})=>({name,version,license,files:docs.map(d=>d.name)}))));
 console.log('PADDLE_LICENSE_REVIEW '+JSON.stringify(missing));
 const attribution=['PaddleOCR PP-OCRv5 mobile detection / recognition models','Copyright PaddlePaddle and contributors. Apache-2.0.','https://huggingface.co/PaddlePaddle/PP-OCRv5_mobile_det','https://huggingface.co/PaddlePaddle/PP-OCRv5_mobile_rec','Original model tar files distributed without modification.','',...notices.flatMap(n=>[n.name+' '+n.version+' — '+(n.license??'unverified'),...n.docs.flatMap(d=>[d.name,d.text]),''])].join('\n');
 writeFileSync(join(out,'THIRD-PARTY-NOTICES.txt'),attribution);
 const finalAssets=manifest(out);
 const totalBytes=finalAssets.reduce((sum,a)=>sum+a.bytes,0);
 if(totalBytes>110_000_000||finalAssets.some(a=>a.bytes>32_000_000))throw Error('OCR assets exceed reviewed size budget');
 writeFileSync(join(out,'asset-manifest.json'),JSON.stringify({version:'v5',totalBytes,assets:finalAssets,licenseReview:missing},null,2));
 return {out,totalBytes,licenseReview:missing};
}
