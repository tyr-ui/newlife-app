import {recognizeScreenshotImage} from './screenshot-ocr.js';
import {extractPriceHints} from './screenshot-intake.js';
import {syntheticJapanesePng} from './ocr-fixture.js';
const norm=s=>s.normalize('NFKC').replace(/\s+/g,'');
async function makeImage(width,height,draw){
 const canvas=document.createElement('canvas');canvas.width=width;canvas.height=height;
 try{
  const ctx=canvas.getContext('2d',{alpha:false});ctx.fillStyle='#fff';ctx.fillRect(0,0,width,height);draw(ctx);
  return await new Promise((ok,fail)=>canvas.toBlob(b=>b?ok(b):fail(Error('Canvas failed')),'image/png'));
 }finally{canvas.width=canvas.height=1;}
}
function drawText(ctx,text,x,y,size=30,color='#222'){
 ctx.font=size+'px "Noto Sans CJK JP", sans-serif';ctx.fillStyle=color;ctx.fillText(text,x,y);
}
async function fixtures(){
 const base=new Blob([Uint8Array.from(atob(syntheticJapanesePng),c=>c.charCodeAt(0))],{type:'image/png'});
 const image=await createImageBitmap(base);
 let degraded;
 try{degraded=await makeImage(Math.round(image.width*0.35),Math.round(image.height*0.35),ctx=>{
  ctx.drawImage(image,0,0,ctx.canvas.width,ctx.canvas.height);ctx.fillStyle='rgba(255,255,255,.6)';ctx.fillRect(0,0,ctx.canvas.width,ctx.canvas.height);
 })}finally{image.close();}
 return [
  {id:'baseline',blob:base,names:['冷蔵庫'],prices:[50000]},
  {id:'small_faint',blob:degraded,names:['冷蔵庫'],prices:[50000]},
  {id:'price_tag',blob:await makeImage(620,360,ctx=>{
   drawText(ctx,'ダイニングテーブル',24,50,36);drawText(ctx,'19,990円',24,150,62);drawText(ctx,'税込価格',24,190,22);
   drawText(ctx,'送料 2,750円',24,260,24);drawText(ctx,'90ポイント',24,310,20);
  }),names:['ダイニングテーブル'],prices:[19990],excluded:[2750,90]},
  {id:'two_columns',blob:await makeImage(820,440,ctx=>{
   drawText(ctx,'テーブル',25,65,34);drawText(ctx,'チェア',440,65,34);drawText(ctx,'19,990円',25,210,48);drawText(ctx,'8,990円',440,210,48);
   drawText(ctx,'商品コード 1234567890',25,270,18);drawText(ctx,'送料 2,750円',440,270,20);
  }),names:['テーブル','チェア'],prices:[19990,8990],excluded:[2750]},
  {id:'long_screenshot',blob:await makeImage(500,1800,ctx=>{
   drawText(ctx,'洗濯機',20,50,28);drawText(ctx,'型番 AB-123',20,110,20);drawText(ctx,'税込価格 39,800円',20,175,32);
   for(let y=260;y<1700;y+=100)drawText(ctx,'商品仕様・配送方法',20,y,18,'#666');
   drawText(ctx,'送料 1,100円',20,1750,22);
  }),names:['洗濯機'],prices:[39800],excluded:[1100]}
 ];
}
function score(f,text,ms){
 const s=norm(text),amounts=extractPriceHints(text).map(h=>h.amount);
 // Do not concatenate digits across lines: exact price token matching.
 const digitTokens=text.normalize('NFKC').match(/\d[\d,.]*/g)?.map(s=>s.replace(/[,\.]/g,''))??[];
 return {id:f.id,ms,namesCorrect:f.names.every(n=>s.includes(n)),amountsCorrect:f.prices.every(p=>digitTokens.includes(String(p))),candidateAmountsCorrect:f.prices.every(p=>amounts.includes(p)),excludedAmountSuggested:(f.excluded??[]).some(p=>amounts.includes(p)),candidateCount:amounts.length};
}
export async function runBenchmark(){
 const cases=await fixtures(),engines=[];
 for(const version of ['Tesseract','PP-OCRv5','PP-OCRv6']){
  let engine;
  const row={version,cases:[]};engines.push(row);
  try{
   const start=performance.now();
   if(version!=='Tesseract'){
    const {PaddleOCR}=await import('@paddleocr/paddleocr-js');
    engine=await PaddleOCR.create({lang:'japan',ocrVersion:version,ortOptions:{backend:'wasm',numThreads:1,wasmPaths:'/ort/'}});
    await engine.initialize();
   }
   row.initMs=Math.round(performance.now()-start);
   for(const f of cases){
    const start=performance.now();
    const file=new File([f.blob],f.id+'.png',{type:'image/png'});
    let text;
    if(engine){const [r]=await engine.predict(file);text=r.items.map(l=>l.text).join('\n');}
    else text=await recognizeScreenshotImage(file,new AbortController().signal);
    row.cases.push(score(f,text,Math.round(performance.now()-start)));
   }
  }catch(e){row.error=String(e?.message??e).slice(0,400)}
  finally{if(engine)await engine.dispose();}
 }
 return {caseCount:cases.length,engines};
}
