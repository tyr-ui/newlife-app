import {bounded,prepareScreenshotInput} from './screenshot-ocr.js';

// SDK-independent session. The application must supply a verified same-origin
// engine factory. No SDK import, network request or persistent state here.
export function paddleResult(result){
 if(!Array.isArray(result?.items)||result.items.length>300)throw Error('認識結果が多すぎるか不正です。画像を分けてください。');
 const lines=[],text=[];
 for(const item of result.items){
  if(typeof item?.text!=='string'||!item.text.trim())continue;
  const value=item.text.trim();text.push(value);
  if(!Array.isArray(item.poly)||item.poly.length<3)continue;
  const points=item.poly.map(p=>Array.isArray(p)?p:[p?.x,p?.y]);
  if(points.some(p=>!Number.isFinite(p[0])||!Number.isFinite(p[1])))continue;
  const x=points.map(p=>p[0]),y=points.map(p=>p[1]);
  const bbox={x0:Math.min(...x),x1:Math.max(...x),y0:Math.min(...y),y1:Math.max(...y)};
  if(bbox.x1<=bbox.x0||bbox.y1<=bbox.y0)continue;
  lines.push({text:value.slice(0,500),bbox,confidence:Number.isFinite(item.score)?item.score:null});
 }
 const raw=text.join('\n');
 if(!raw)throw Error('文字が認識できませんでした。');
 if(raw.length>20000)throw Error('認識結果が長すぎます。画像を分けてください。');
 return {text:raw,layout:lines};
}
export function createPaddleSession(createEngine,{prepareInput=prepareScreenshotInput}={}){
 let engine,active=false,closed=false;
 const dispose=value=>{if(value)void Promise.resolve().then(()=>value.dispose()).catch(()=>undefined)};
 const close=()=>{if(closed)return;closed=true;dispose(engine);engine=undefined;};
 const ensureOpen=signal=>{if(closed||signal.aborted)throw Error('読み取りを中止しました。');};
 return {close,async recognize(file,signal,onProgress=()=>{}){
  ensureOpen(signal);
  if(active)throw Error('別の画像を読み取っています。');
  active=true;
  try{
   onProgress('画像を準備しています…');
   const {input}=await prepareInput(file,signal);
   ensureOpen(signal);
   if(!engine){
    onProgress('高精度OCRを準備しています（初回は時間がかかります）…');
    const pending=Promise.resolve().then(createEngine);
    void pending.then(value=>{if(closed)dispose(value);},()=>undefined);
    engine=await bounded(pending,signal,120000);
    ensureOpen(signal);
    await bounded(Promise.resolve().then(()=>engine.initialize()),signal,120000);
   }
   ensureOpen(signal);
   onProgress('高精度OCRで読み取っています…');
   const results=await bounded(Promise.resolve().then(()=>engine.predict(input)),signal,90000);
   ensureOpen(signal);
   if(!Array.isArray(results)||results.length!==1)throw Error('OCRの応答が不正です。');
   return paddleResult(results[0]);
  }catch(error){close();throw error;}
  finally{active=false;}
 }};
}
