import { extractPriceHints } from './screenshot-intake.js';

// Same-origin OCR, reused from futari-kakeibo. No image upload.
export const maxOcrBytes = 12 * 1024 * 1024
export const screenshotImageAccept = 'image/jpeg,image/png,image/webp,.jpg,.jpeg,.png,.webp'
const supportedImageTypes = new Set(['image/jpeg', 'image/png', 'image/webp'])
const imageFormatError = () => Error('JPEG・PNG・WebP画像を選んでください。HEICなどを読み取れない場合は、写真アプリのテキスト認識表示などで読めた文字をコピーし、認識テキスト欄に貼り付けてください。')
export function checkScreenshotImage(file) {
  if (!file || (!supportedImageTypes.has(file.type) && file.type !== '' && file.type !== 'application/octet-stream')) throw imageFormatError()
  if (file.size <= 0 || file.size > maxOcrBytes) throw Error('画像は12MB以下にしてください。')
}
export function screenshotImageType(header) {
  const matches = (bytes, start=0) => bytes.every((byte, i) => header[start+i] === byte)
  if (matches([0x89,0x50,0x4e,0x47,0x0d,0x0a,0x1a,0x0a])) return 'image/png'
  if (matches([0xff,0xd8,0xff])) return 'image/jpeg'
  if (matches([0x52,0x49,0x46,0x46]) && matches([0x57,0x45,0x42,0x50],8)) return 'image/webp'
  return ''
}
async function imageWithKnownType(file,signal) {
  checkScreenshotImage(file)
  const header = new Uint8Array(await bounded(file.slice(0,12).arrayBuffer(),signal,5000))
  const type = screenshotImageType(header)
  if (!type) throw imageFormatError()
  // The iPhone Files picker may leave the type unset. Only infer it from the
  // supported file signatures, never from an arbitrary filename or suffix.
  return file.type === type ? file : file.slice(0,file.size,type)
}

export function bounded(promise, signal, ms) {
  return new Promise((resolve, reject) => {
    const cleanup = () => { clearTimeout(timer); signal.removeEventListener('abort', cancel) }
    const cancel = () => { cleanup(); reject(Error('読み取りを中止しました。')) }
    const timer = setTimeout(() => { cleanup(); reject(Error('読み取りが時間内に完了しませんでした。')) }, ms)
    signal.addEventListener('abort', cancel, { once: true })
    if (signal.aborted) cancel()
    promise.then(value => { cleanup(); resolve(value) }, error => { cleanup(); reject(error) })
  })
}

let loader
function loadApi(base) {
  if (!loader) loader = new Promise((resolve, reject) => {
    const script = document.createElement('script')
    const timeout = setTimeout(() => fail(), 20000)
    function fail() { clearTimeout(timeout); script.remove(); reject(Error('OCRエンジンを読み込めません。通信を確認してください。')) }
    script.src = new URL('tesseract.min.js', base).href
    script.onload = () => {
      clearTimeout(timeout)
      const api = window.Tesseract
      if (!api) fail()
      else resolve(api)
    }
    script.onerror = fail
    document.head.append(script)
  }).catch(error => { loader = undefined; throw error })
  return loader
}


// Keep the original resolution whenever possible; resize only when a canvas/worker
// would otherwise face excessive dimensions. Never upload the image.
export function ocrImageSize(width,height){
 if(!Number.isSafeInteger(width)||!Number.isSafeInteger(height)||width<1||height<1||width*height>64_000_000)throw Error('画像が大きすぎます。必要な範囲を切り取ってください。')
 const scale=Math.min(1,Math.sqrt(12_000_000/(width*height)),8192/Math.max(width,height))
 return {width:Math.max(1,Math.floor(width*scale)),height:Math.max(1,Math.floor(height*scale))}
}
async function decodeImage(file,signal){
 if(typeof createImageBitmap==='function'){
  let accepting=true
  const pending=Promise.resolve().then(()=>createImageBitmap(file))
  void pending.then(bitmap=>{if(!accepting)bitmap.close()},()=>undefined)
  try{
   const bitmap=await bounded(pending,signal,15000)
   return {source:bitmap,width:bitmap.width,height:bitmap.height,release:()=>bitmap.close()}
  }catch(error){accepting=false;if(signal.aborted)throw error}
 }
 const url=URL.createObjectURL(file),image=new Image()
 try{
  await bounded(new Promise((resolve,reject)=>{
   image.onload=resolve;image.onerror=()=>reject(Error('画像の形式を読み取れません。JPEGまたはPNGで保存してください。'));image.src=url
  }),signal,15000)
  return {source:image,width:image.naturalWidth,height:image.naturalHeight,release:()=>{image.onload=null;image.onerror=null;image.removeAttribute('src');URL.revokeObjectURL(url)}}
 }catch(error){image.onload=null;image.onerror=null;image.removeAttribute('src');URL.revokeObjectURL(url);throw error}
}
async function prepareImage(file,signal){
 const decoded=await decodeImage(file,signal)
 try{
  if(signal.aborted)throw Error('読み取りを中止しました。')
  const size=ocrImageSize(decoded.width,decoded.height)
  // Pass small images through unchanged. Canvas is only used for large inputs.
  if(size.width===decoded.width&&size.height===decoded.height)return {input:file,resized:false}
  const canvas=document.createElement('canvas')
  canvas.width=size.width;canvas.height=size.height
  try{
   const context=canvas.getContext('2d',{alpha:false})
   if(!context)throw Error('画像を縮小できません。必要な範囲を切り取ってください。')
   context.fillStyle='#fff';context.fillRect(0,0,size.width,size.height)
   context.drawImage(decoded.source,0,0,size.width,size.height)
   const blob=await bounded(new Promise((resolve,reject)=>canvas.toBlob(value=>value?resolve(value):reject(Error('画像を縮小できません。必要な範囲を切り取ってください。')),'image/png')),signal,15000)
   return {input:blob,resized:true}
  }finally{canvas.width=1;canvas.height=1}
 }finally{decoded.release()}
}

export async function prepareScreenshotInput(file,signal){
  const image=await imageWithKnownType(file,signal);
  return prepareImage(image,signal);
}

// Optional, bounded layout output in coordinates of the actual OCR input.
export function screenshotLayout(data){
  const lines=[];
  for(const block of data?.blocks??[]){
    for(const paragraph of block.paragraphs??[]){
      for(const line of paragraph.lines??[]){
        const b=line.bbox;
        if(typeof line.text!=='string'||!line.text.trim()||!b||![b.x0,b.y0,b.x1,b.y1].every(Number.isFinite)||b.x1<=b.x0||b.y1<=b.y0)continue;
        lines.push({text:line.text.trim().slice(0,500),bbox:{x0:b.x0,y0:b.y0,x1:b.x1,y1:b.y1},confidence:Number.isFinite(line.confidence)?line.confidence:null});
        if(lines.length>=300)return lines;
      }
    }
  }
  return lines;
}

// A one-line retry can invent one or two digits from a flat graphic.
export function plausiblePriceRetry(value){
  const line=value.normalize('NFKC').trim()
  return /^(?:¥\s*)?(?:\d{3,9}|\d{1,3}(?:,\d{3})+|\d{1,3}(?:\.\d{3})+)(?:\s*円|[.。])?$/.test(line)
    || /^(?:¥\s*\d{1,2}|\d{1,2}\s*円)$/.test(line)
}

export async function recognizeScreenshotImage(file, signal, onProgress=()=>{}, {countCandidates,needsPriceRetry,onRetry=()=>{},priceOnly=false,onLayout,sparseFirst=false}={}) {
  if (signal.aborted) throw Error('読み取りを中止しました。')
  onProgress('画像を準備しています…')
  const {input,resized}=await prepareScreenshotInput(file,signal)
  if(signal.aborted)throw Error('読み取りを中止しました。')
  onProgress(resized?'大きな画像を縮小しました。OCR資材を読み込んでいます…':'OCR資材を読み込んでいます…')
  const base = new URL('/ocr/', window.location.origin)
  if (base.origin !== window.location.origin) throw Error('同一配信元のOCR資材だけを使用します。')
  const api = await bounded(loadApi(base), signal, 25000)
  let worker
  let accepting = true
  onProgress('日本語の文字認識を準備しています…')
  const initialization = api.createWorker('jpn', 1, {
    workerPath: new URL('worker.min.js', base).href,
    corePath: new URL('core/', base).href,
    langPath: new URL('lang', base).href,
    workerBlobURL: false, cacheMethod: 'none', gzip: true,
  })
  void initialization.then(w => { if (!accepting) void w.terminate().catch(() => undefined) }, () => undefined)
  try {
    worker = await bounded(initialization, signal, 60000)
    if (signal.aborted) throw Error('読み取りを中止しました。')
    if(sparseFirst&&!priceOnly)await bounded(worker.setParameters({tessedit_pageseg_mode:'11'}),signal,5000)
    if(priceOnly){
      onProgress('金額に絞った認識を準備しています…')
      await bounded(worker.setParameters({tessedit_pageseg_mode:'11',tessedit_char_whitelist:'0123456789０１２３４５６７８９,.，．¥￥円'}),signal,5000)
    }
    onProgress(priceOnly?'画像の数字を読み取っています…':'画像の文字を読み取っています…')
    const recognize=()=>typeof onLayout==='function'?worker.recognize(input,{}, {blocks:true,text:true}):worker.recognize(input)
    const result = await bounded(recognize(), signal, 90000)
    let text = result.data.text.trim()
    // Sparse mode can miss a cropped price line or return non-price noise.
    // Retry once only if the existing price parser found no usable hint.
    if(priceOnly&&text.length<=20000&&!extractPriceHints(text,{priceOnly:true}).length){
      onProgress('1行の金額として再読み取りしています…')
      try {
        await bounded(worker.setParameters({tessedit_pageseg_mode:'7'}),signal,5000)
        const retry=(await bounded(recognize(),signal,15000)).data.text.trim()
        if(plausiblePriceRetry(retry)&&extractPriceHints(retry,{priceOnly:true}).length)text=retry
      }catch(error){if(signal.aborted)throw error}
    }
    if (text.length > 20000) throw Error('認識結果が長すぎます。画像を分けてください。')
    // At most one optional second pass. Try sparse layout even in the single-item
    // editor if the standard pass found no text. For a missing price, keep the
    // original product text and expose alternate money hints for review.
    const noText=!priceOnly&&!text;
    const noCandidates=!priceOnly&&!noText&&countCandidates&&countCandidates(text)===0;
    const missingPrice=!priceOnly&&!noText&&!noCandidates&&needsPriceRetry?.(text)===true;
    if ((noText||noCandidates||missingPrice) && typeof worker.setParameters === 'function') {
      let alternative = '',alternativeData
      onProgress(missingPrice?'価格が未認識のため別の文字配置で再読み取りしています…':'別の文字配置で再読み取りしています…')
      try {
        await bounded(worker.setParameters({tessedit_pageseg_mode:sparseFirst?'6':'11'}), signal, 5000)
        const retry = await bounded(recognize(), signal, 35000)
        alternative = retry.data.text.trim()
        alternativeData=retry.data
      } catch (error) {
        if (signal.aborted) throw error
        // An unsuccessful optional pass must not discard the ordinary result.
      }
      if (signal.aborted) throw Error('読み取りを中止しました。')
      if ((noText||noCandidates) && alternative && alternative.length <= 20000) {
        const classified=Boolean(countCandidates && countCandidates(alternative)>0)
        if(noText||classified){
          // Non-empty text is useful for manual review when nothing else was
          // recognized, but do not claim any candidate was classified.
          onRetry(classified?'used':'text-only')
          if(typeof onLayout==='function')onLayout(screenshotLayout(alternativeData))
          return alternative
        }
      }
      onRetry(missingPrice?'price-hints':'kept',alternative.length<=20000?alternative:'')
    }
    if (!text) throw Error('文字が認識できませんでした。')
    if(typeof onLayout==='function')onLayout(screenshotLayout(result.data))
    return text
  } finally {
    accepting = false
    if (worker) void worker.terminate().catch(() => undefined)
  }
}
