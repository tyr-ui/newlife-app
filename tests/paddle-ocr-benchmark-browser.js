import {recognizeScreenshotImage} from './screenshot-ocr.js';
import {extractPriceHints} from './screenshot-intake.js';
import {spatialPriceHints} from './ocr-spatial-price.js';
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
 const list=[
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
 const products=[
  ['電子レンジ',24800,1100],['炊飯器',16800,550],['掃除機',12980,880],
  ['マットレス',34900,2200],['照明器具',5980,660]
 ];
 for(let i=0;i<products.length;i++){
  const [name,price,fee]=products[i];
  const money=price.toLocaleString('ja-JP')+'円';
  list.push({id:'tag_variant_'+i,blob:await makeImage(650,380,ctx=>{
   const size=[22,28,32,20,34][i],color=['#777','#333','#222','#999','#444'][i];
   ctx.save();ctx.translate(35,55);ctx.rotate([0.03,-0.055,0,0.07,-0.025][i]);
   drawText(ctx,name,0,0,size,color);
   drawText(ctx,money,0,92,[42,36,54,34,45][i],color);
   drawText(ctx,'送料 '+fee.toLocaleString('ja-JP')+'円',0,150,20);
   drawText(ctx,'通常価格 '+(price+2000).toLocaleString('ja-JP')+'円',0,190,18);
   ctx.restore();
  }),names:[name],prices:[price],excluded:[fee,price+2000]});
  list.push({id:'detail_variant_'+i,blob:await makeImage(450,1100+160*i,ctx=>{
   drawText(ctx,'商品名: '+name,18,46,[21,24,18,25,22][i]);
   drawText(ctx,'型番 ZX-'+(120+i),18,89,18);
   drawText(ctx,'税込価格 '+money,18,148,26);
   for(let y=220;y<ctx.canvas.height-90;y+=92)drawText(ctx,'商品仕様　幅 60cm　保証 1年',18,y,17,'#777');
   drawText(ctx,'配送料 '+fee.toLocaleString('ja-JP')+'円',18,ctx.canvas.height-40,18);
  }),names:[name],prices:[price],excluded:[fee]});
  const [other,otherPrice]=products[(i+1)%products.length];
  list.push({id:'pair_variant_'+i,blob:await makeImage(900,420,ctx=>{
   ctx.fillStyle='#f1f1f1';ctx.fillRect(8,8,425,400);ctx.fillRect(460,8,425,400);
   drawText(ctx,'商品名: '+name,22,55,24);drawText(ctx,'商品名: '+other,475,55,24);
   drawText(ctx,money,22,158,40);drawText(ctx,otherPrice.toLocaleString('ja-JP')+'円',475,158,40);
   drawText(ctx,'送料 '+fee.toLocaleString('ja-JP')+'円',22,232,20);
   drawText(ctx,'商品コード 1234567890',475,232,18);
  }),names:[name,other],prices:[price,otherPrice],excluded:[fee],pairs:[[name,price],[other,otherPrice]]});
 }
 return list;
}
function paddleLayout(items){
 return items.flatMap(l=>{
  const p=l.poly;
  if(!Array.isArray(p)||p.length<3)return [];
  const xy=p.map(v=>Array.isArray(v)?v:[v?.x,v?.y]);
  if(xy.some(v=>v.length<2||!Number.isFinite(v[0])||!Number.isFinite(v[1])))return [];
  return [{text:l.text,bbox:{x0:Math.min(...xy.map(v=>v[0])),x1:Math.max(...xy.map(v=>v[0])),y0:Math.min(...xy.map(v=>v[1])),y1:Math.max(...xy.map(v=>v[1]))},confidence:l.score}];
 });
}
// Measure spatial suggestion accuracy, not automatic registration. Product
// headings are extracted from OCR itself, not supplied from the answer key.
function pairScore(f,layout){
 if(!f.pairs)return null;
 const candidates=layout.flatMap(l=>{
  const m=/^(?:商品名|製品名|品名)[:：](.+)$/.exec(norm(l.text));
  return m?[{kind:'items',data:{name:m[1],price:null}}]:[];
 });
 const hints=spatialPriceHints(candidates,layout);
 const predicted=hints.map(h=>[norm(candidates[h.index].data.name),h.amount]);
 const expected=f.pairs.map(([name,amount])=>[norm(name),amount]);
 const match=(a,b)=>a[0]===b[0]&&a[1]===b[1];
 return {expected:expected.length,correct:expected.filter(e=>predicted.some(p=>match(e,p))).length,wrong:predicted.filter(p=>!expected.some(e=>match(e,p))).length,predicted:predicted.length};
}
function score(f,text,ms,layout){
 const s=norm(text),amounts=extractPriceHints(text).map(h=>h.amount);
 // Do not concatenate digits across lines: exact price token matching.
 const digitTokens=text.normalize('NFKC').match(/\d[\d,.]*/g)?.map(s=>s.replace(/[,\.]/g,''))??[];
 return {id:f.id,ms,namesCorrect:f.names.every(n=>s.includes(n)),amountsCorrect:f.prices.every(p=>digitTokens.includes(String(p))),candidateAmountsCorrect:f.prices.every(p=>amounts.includes(p)),excludedAmountSuggested:(f.excluded??[]).some(p=>amounts.includes(p)),candidateCount:amounts.length,unexpectedAmounts:amounts.filter(p=>!f.prices.includes(p)).length,layoutCount:layout.length,pairs:pairScore(f,layout)};
}
export async function runBenchmark(onlyVersion,loadPaddle,loadSparse){
 const cases=await fixtures(),engines=[];
 for(const version of (onlyVersion==='Tesseract-PSM11'?[onlyVersion]:['Tesseract','PP-OCRv5','PP-OCRv6','PP-OCRv5-worker'].filter(v=>!onlyVersion||v===onlyVersion))){
  let engine;
  const row={version,cases:[]};engines.push(row);
  try{
   const start=performance.now();
   let recognize=recognizeScreenshotImage;
   if(version==='Tesseract-PSM11'){
    if(typeof loadSparse!=='function')throw Error('Sparse experiment loader unavailable');
    recognize=(await loadSparse()).recognizeScreenshotImage;
   }else if(version!=='Tesseract'){
    if(typeof loadPaddle!=='function')throw Error('Experimental SDK loader unavailable');
    const {PaddleOCR}=await loadPaddle();
    engine=await PaddleOCR.create({lang:'japan',ocrVersion:version==='PP-OCRv5-worker'?'PP-OCRv5':version,worker:version==='PP-OCRv5-worker',ortOptions:{backend:'wasm',numThreads:1,wasmPaths:'/ort/'}});
    await engine.initialize();
   }
   row.initMs=Math.round(performance.now()-start);
   for(const f of cases){
    const start=performance.now();
    const file=new File([f.blob],f.id+'.png',{type:'image/png'});
    let text,layout=[];
    if(engine){const [r]=await engine.predict(file);text=r.items.map(l=>l.text).join('\n');layout=paddleLayout(r.items);}
    else text=await recognize(file,new AbortController().signal,()=>{},{onLayout:l=>{layout=l}});
    row.cases.push(score(f,text,Math.round(performance.now()-start),layout));
   }
  }catch(e){row.error=String(e?.message??e).slice(0,400)}
  finally{if(engine)await engine.dispose();}
 }
 return {caseCount:cases.length,engines};
}
