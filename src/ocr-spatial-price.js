import {extractPriceHints,nonExactPriceContext,paymentFeeHeading,adjustmentHeading,recurringPaymentHeading,referencePriceHeading,orderTotalHeading,orderTotalTaxBreakdown} from './screenshot-intake.js';

// Suggestions only: no automatic assignment. The caller supplies lines from
// one image and the product candidates parsed from that same image.
const norm=s=>String(s??'').normalize('NFKC').replace(/\s+/g,'').toLowerCase();
const title=s=>norm(s).replace(/^(商品名|製品名|品名|商品タイトル)[:：]?/,'');
const valid=b=>b&&[b.x0,b.x1,b.y0,b.y1].every(Number.isFinite)&&b.x1>b.x0&&b.y1>b.y0;
const overlap=(a,b)=>Math.max(0,Math.min(a.x1,b.x1)-Math.max(a.x0,b.x0));
const sameColumn=(a,b)=>overlap(a,b)>=Math.min(a.x1-a.x0,b.x1-b.x0)*0.6;
const excluded=/(送料|配送料|設置|手数料|ポイント|値引|割引|クーポン|月々|分割|税抜|税別|本体価格|通常価格|参考価格|商品コード|型番|品番|サイズ|寸法|合計|小計)/i;
// Japanese OCR may insert spaces into labels such as 送 料 or ポ イ ン ト.
const isExcluded=s=>excluded.test(norm(s))||orderTotalHeading(s)||recurringPaymentHeading(s)||adjustmentHeading(s)||referencePriceHeading(s);
const netContextLabel=s=>/^(?:税抜(?:き)?(?:価格|金額)?|税別(?:価格|金額)?|本体価格):?$/.test(norm(s));
const separatePriceLabel=s=>/^(?:税込価格|税込金額|販売価格|商品価格|セット価格|価格):?$/.test(norm(s));
const feeTaxCaption=s=>/^税込:?$/.test(norm(s));
const separateGrossLabel=s=>/^(?:税込価格|税込金額):?$/.test(norm(s));
const explicitSaleLabel=s=>/^(?:販売価格|商品価格|セット価格)(?=[:¥\d]|$)/.test(norm(s));
const explicitGross=s=>/^(?:税込価格|税込金額)(?=[:¥\d])/.test(norm(s));
const productHeading=s=>/^(?:商品名|製品名|品名|商品タイトル)(?::|$)/.test(norm(s));
// Reading order is not an ownership signal when explicit product headings are side by side.
export function hasParallelProductHeadings(candidates,lines){
 if(!Array.isArray(candidates)||candidates.length<2||candidates.length>20||candidates.some(c=>c.kind!=='items')||!Array.isArray(lines)||lines.length>300)return false;
 const rows=lines.filter(l=>valid(l?.bbox)&&typeof l.text==='string'&&productHeading(l.text));
 const anchors=candidates.map(c=>rows.filter(l=>title(l.text)===norm(c.data?.name)));
 if(anchors.some(a=>a.length!==1)||new Set(anchors.map(a=>a[0])).size!==anchors.length)return false;
 const boxes=anchors.map(a=>a[0].bbox);
 return boxes.some((a,i)=>boxes.slice(i+1).some(b=>overlap(a,b)===0&&Math.min(a.y1,b.y1)-Math.max(a.y0,b.y0)>=Math.min(a.y1-a.y0,b.y1-b.y0)*0.5));
}
export function spatialPriceHints(candidates,lines){
 if(!Array.isArray(candidates)||candidates.length<2||candidates.length>20||candidates.some(c=>c.kind!=='items')||!Array.isArray(lines)||lines.length>300)return [];
 const rows=lines.filter(l=>valid(l?.bbox)&&typeof l.text==='string'&&l.text.trim());
 const anchors=candidates.map((c,index)=>{
  const name=norm(c.data?.name);
  if(!name)return null;
  const hits=rows.filter(l=>title(l.text)===name);
  return hits.length===1?{index,row:hits[0]}:null;
 });
 // Missing or duplicate headings make cross-product ownership ambiguous.
 if(anchors.some(a=>!a)||new Set(anchors.map(a=>a.row)).size!==anchors.length)return [];
 const results=[];
 for(const row of rows){
  const text=row.text.normalize('NFKC').trim();
  // Do not interpret arbitrary numbers, model numbers, or multi-price lines.
  if(isExcluded(text)||!(/^(?:(?:税込価格|税込金額|販売価格|商品価格|セット価格|価格)\s*[:：]?\s*)?(?:¥\s*)?\d[\d,.]*\s*(?:円|。)?$/.test(text)))continue;
  if(!/円|¥|価格|[,\.]/.test(text))continue;
  const hints=extractPriceHints(text);
  if(hints.length!==1)continue;
  const b=row.bbox;
  const possible=anchors.filter(a=>a.row.bbox.y1<=b.y0&&sameColumn(a.row.bbox,b)).sort((a,b)=>b.row.bbox.y1-a.row.bbox.y1);
  if(!possible.length)continue;
  const a=possible[0],h=Math.max(b.y1-b.y0,a.row.bbox.y1-a.row.bbox.y0);
  if(b.y0-a.row.bbox.y1>12*h)continue;
  // Adjacent competing columns or two headings at nearly the same height:
  // abstain rather than attaching one price to the wrong product.
  if(possible[1]&&a.row.bbox.y1-possible[1].row.bbox.y1<h)continue;
  const context=rows.filter(l=>l!==row&&l.bbox.y1<=b.y0&&sameColumn(l.bbox,b)).sort((a,b)=>b.bbox.y1-a.bbox.y1);
  const [preceding,prior]=context;
  if(preceding&&prior&&b.y0-preceding.bbox.y1<=2*h&&preceding.bbox.y0>=prior.bbox.y1
    &&preceding.bbox.y0-prior.bbox.y1<=2*h&&orderTotalTaxBreakdown(prior.text,preceding.text,text))continue;
  if(preceding&&b.y0-preceding.bbox.y1<=2*h&&nonExactPriceContext(text,preceding.text))continue;
  // An isolated price heading can sit between a fee heading and a bare amount.
  // Keep using explicit gross amounts after tax-exclusive labels only.
  if(preceding&&prior&&(separatePriceLabel(preceding.text)&&isExcluded(prior.text)||feeTaxCaption(preceding.text)&&(paymentFeeHeading(prior.text)||adjustmentHeading(prior.text)||referencePriceHeading(prior.text)||orderTotalHeading(prior.text)))
    &&b.y0-preceding.bbox.y1<=2*h&&preceding.bbox.y0>=prior.bbox.y1
    &&preceding.bbox.y0-prior.bbox.y1<=2*h
    &&!(netContextLabel(prior.text)&&separateGrossLabel(preceding.text))
    &&!((adjustmentHeading(prior.text)||referencePriceHeading(prior.text))&&explicitSaleLabel(preceding.text)))continue;
  if(preceding&&isExcluded(preceding.text)&&b.y0-preceding.bbox.y1<=2*h){
   // An explicitly marked gross amount may follow a separate net-price label.
   // Never exempt other nearby excluded context (shipping, points, etc.).
   if(!(netContextLabel(preceding.text)&&explicitGross(text))&&!((adjustmentHeading(preceding.text)||referencePriceHeading(preceding.text))&&explicitSaleLabel(text)))continue;
  }
  // An explicit heading missed by classification still begins another product.
  // Never jump over it to associate a later amount with the earlier anchor.
  if(rows.some(l=>l!==a.row&&l.bbox.y1>a.row.bbox.y1&&l.bbox.y1<=b.y0&&sameColumn(l.bbox,b)&&productHeading(l.text)))continue;
  if(candidates[a.index].data?.price!=null&&candidates[a.index].data?.price!=='')continue;
  results.push({index:a.index,amount:hints[0].amount,uncertain:true});
 }
 return results.filter((r,i)=>results.findIndex(x=>x.index===r.index&&x.amount===r.amount)===i);
}
