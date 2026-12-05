import { expect, test } from '@playwright/test'
import { syntheticJapanesePng } from './ocr-fixture.js'

test('通常のOCRが空の場合は1回だけ再試行し、分類できなくても読めた文字を残す',async({page})=>{
  await page.route('**/ocr/tesseract.min.js',route=>route.fulfill({
    contentType:'application/javascript',
    body:'window.Tesseract={createWorker:async()=>({setParameters:async(p)=>{window.ocrParams.push(p.tessedit_pageseg_mode)},recognize:async()=>{window.ocrCalls++;return {data:{text:window.ocrTexts.shift()??""}}},terminate:async()=>{}})};',
  }))
  await page.goto('/')
  const outcomes=await page.evaluate(async(base64)=>{
    const {recognizeScreenshotImage}=await import('/src/screenshot-ocr.js')
    const bytes=Uint8Array.from(atob(base64),c=>c.charCodeAt(0))
    const image=new File([bytes],'synthetic.png',{type:'image/png'})
    const run=async(texts,options={})=>{
      window.ocrTexts=texts;window.ocrCalls=0;window.ocrParams=[]
      const retry=[]
      let text,error
      try{text=await recognizeScreenshotImage(image,new AbortController().signal,()=>{},{...options,onRetry:outcome=>retry.push(outcome)})}
      catch(e){error=e.message}
      return {text,error,retry,passes:window.ocrCalls,modes:[...window.ocrParams]}
    }
    return {
      single:await run([' ','架空の値札 12,000円']),
      bulkUnclassified:await run(['','分類できない案内'],{countCandidates:()=>0}),
      bulkClassified:await run(['','候補の文字'],{countCandidates:text=>text?1:0}),
      firstText:await run(['最初の認識結果','不要な2回目']),
      priceOnlyNoise:await run(['','1','禁止された3回目'],{priceOnly:true}),
      priceOnlyValid:await run(['','8.990'],{priceOnly:true}),
      priceOnlyFirst:await run(['1950','不要な2回目'],{priceOnly:true}),
      bothEmpty:await run(['','']),
      sparseFirst:await run(['最初の認識結果','不要な2回目'],{sparseFirst:true}),
      sparseRetry:await run(['','候補の文字'],{sparseFirst:true,countCandidates:text=>text?1:0}),
      sparsePrice:await run(['1950'],{sparseFirst:true,priceOnly:true}),
    }
  },syntheticJapanesePng)
  expect(outcomes.single).toMatchObject({text:'架空の値札 12,000円',passes:2,modes:['11'],retry:['text-only']})
  expect(outcomes.bulkUnclassified).toMatchObject({text:'分類できない案内',passes:2,modes:['11'],retry:['text-only']})
  expect(outcomes.bulkClassified).toMatchObject({text:'候補の文字',passes:2,modes:['11'],retry:['used']})
  expect(outcomes.firstText).toMatchObject({text:'最初の認識結果',passes:1,modes:[],retry:[]})
  expect(outcomes.priceOnlyNoise).toMatchObject({error:'文字が認識できませんでした。',passes:2,modes:['11','7'],retry:[]})
  expect(outcomes.priceOnlyValid).toMatchObject({text:'8.990',passes:2,modes:['11','7'],retry:[]})
  expect(outcomes.priceOnlyFirst).toMatchObject({text:'1950',passes:1,modes:['11'],retry:[]})
  expect(outcomes.bothEmpty).toMatchObject({error:'文字が認識できませんでした。',passes:2,modes:['11'],retry:['kept']})
  expect(outcomes.sparseFirst).toMatchObject({text:'最初の認識結果',passes:1,modes:['11'],retry:[]})
  expect(outcomes.sparseRetry).toMatchObject({text:'候補の文字',passes:2,modes:['11','6'],retry:['used']})
  expect(outcomes.sparsePrice).toMatchObject({text:'1950',passes:1,modes:['11'],retry:[]})
})
