import {contactExtraFields} from './contact-ocr-fields.js';
// Deliberately conservative OCR parsing. All results are suggestions, never payments.
const bounded=(value,max=200)=>value?.trim().slice(0,max)||'';
export const offerCostKeys=['shipping','fees','discount','points'];
const costLabels={shipping:'送料|配送料',fees:'設置費|設置料|設置手数料',discount:'値引き|値引額',points:'獲得ポイント|獲得予定ポイント'};
const netPriceLabel=/^(?:税抜(?:き)?(?:価格|金額)?|税別(?:価格|金額)?|本体価格)\s*:?\s*$/;
// A recurring payment can also be marked tax-inclusive. It is not the
// one-time purchase price, even when OCR separates its heading and amount.
const recurringWords='(?:月額|年額)(?:料金|費用|利用料|支払額)?|(?:毎月|月々|毎年)の(?:お支払い(?:額|金額)?|支払額|支払い金額)|月々|年会費|年払い|分割(?:払い|支払額|支払い金額)?';
const recurringUnit='(?:月|1(?:か|ヶ|ケ|カ|箇)月|(?:1)?年)(?:あたり|当たり|ごと)';
const recurringSuffix=new RegExp('(?:円|¥[\\d,.]+)(?:(?:\\(税込\\))?/(?:月|年)(?:額)?(?:\\(税込\\))?|(?:\\(税込\\))?(?:\\('+recurringUnit+'\\)|'+recurringUnit+'))$','u');
const recurringHeading=new RegExp('^(?:'+recurringWords+'):?$');
const recurringPrefix=new RegExp('^(?:'+recurringWords+')(?=[:¥0-9]|$)');
const compactPayment=s=>s.normalize('NFKC').replace(/[ \t]/g,'');
// A shop's minimum, maximum, or price range is not the verified price of
// the selected variant, even if one or both endpoints carry a currency sign.
const priceBandHead=/^(?:最低価格|最高価格|最安値|最高値|価格帯|価格範囲)(?=[:¥0-9]|$)/;
const priceBandTitle=/^(?:最低価格|最高価格|最安値|最高値|価格帯|価格範囲):?$/;
const openRangeEnd=/(?:円|\d)(?:\(?税込\)?)?[~〜]$/;
const rangeStart=/^[~〜][ \t]*(?:¥[ \t]*)?\d/;
const rangeAmount=/^(?:¥)?\d[\d,.]*(?:円|\(?税込\)?|$)/;
export function nonExactPriceContext(line,previous=''){
 const current=compactPayment(line),prior=compactPayment(previous);
 return priceBandHead.test(current)||rangeStart.test(current)||
  rangeAmount.test(current)&&(priceBandTitle.test(prior)||openRangeEnd.test(prior));
}

export const recurringPaymentHeading=line=>recurringHeading.test(compactPayment(line));
const recurringPaymentLine=line=>{
  const text=compactPayment(line);
  return recurringPrefix.test(text)||recurringSuffix.test(text);
};
const standalonePriceHeading=/^(?:セット価格|販売価格|税込価格|商品価格|価格|税込金額)\s*:?$/;
const recurringPaymentContext=(lines,i)=>recurringPaymentLine(lines[i])
  ||recurringPaymentHeading(lines[i-1]??'')
  ||(standalonePriceHeading.test(lines[i-1]??'')&&recurringPaymentHeading(lines[i-2]??''));
// A fee field ending in a colon or marked tax-inclusive owns the amount below it.
// A bare section heading can precede a separate explicit sale price.
const feeType='(?:決済|取扱い?|代引き?|代金引換|振込|設置)?手数料';
const feeLabel='(?:送料|配送料|設置費|設置料|'+feeType+')';
const feeHeading=new RegExp('^'+feeLabel+'(?::|\\(税込\\):?)$');
const serviceFeeHeading=new RegExp('^'+feeType+':?$');
const inlineFee=new RegExp('^'+feeLabel+'(?:\\(税込\\))?(?::|¥|[0-9]|無料)');
export const paymentFeeHeading=line=>serviceFeeHeading.test(compactPayment(line))||feeHeading.test(compactPayment(line));
const feeTaxHeading=/^(?:税込価格|税込金額|税込):?$/;
const explicitSale=/^(?:販売価格|商品価格|セット価格)(?=[:¥0-9]|$)/;
const feeAmountContext=(lines,i)=>{
  const previous=compactPayment(lines[i-1]??'');
  const current=compactPayment(lines[i]);
  if(explicitSale.test(current))return false;
  return inlineFee.test(current)||paymentFeeHeading(previous)
    ||(feeTaxHeading.test(previous)&&paymentFeeHeading(lines[i-2]??''));
};
// Rebates and trade-in credits are not the shop's one-time selling price.
const promotionLabel='(?:キャッシュバック(?:額|金額)?|下取り(?:額|金額|価格)?|還元(?:額|金額))';
const standalonePromotion=new RegExp('^'+promotionLabel+':?$');
const promotionAmount=new RegExp('^'+promotionLabel+'(?=[:¥0-9])|^(?:¥[0-9,.]+|[0-9,.]+円)(?:\\(税込\\))?'+promotionLabel+'$');
export const promotionHeading=line=>standalonePromotion.test(compactPayment(line));
const promotionAmountContext=(lines,i)=>{
 const current=compactPayment(lines[i]),previous=compactPayment(lines[i-1]??'');
 return promotionAmount.test(current)||!explicitSale.test(current)&&(
  promotionHeading(previous)||feeTaxHeading.test(previous)&&promotionHeading(lines[i-2]??''));
};
// A manufacturer's suggested price is not the price charged by the shop.
const suggestedRetailLabel='(?:メーカー)?希望小売価格(?:\\(税込\\))?';
const suggestedRetailField=new RegExp('^'+suggestedRetailLabel+'(?=[:¥0-9]|$)');
const suggestedRetailCaption=new RegExp('^'+suggestedRetailLabel+':?$');
export const suggestedRetailHeading=line=>suggestedRetailCaption.test(compactPayment(line));
const suggestedRetailContext=(lines,i)=>{
 const current=compactPayment(lines[i]),previous=compactPayment(lines[i-1]??'');
 return suggestedRetailField.test(current)||!explicitSale.test(current)&&(
  suggestedRetailHeading(previous)||feeTaxHeading.test(previous)&&suggestedRetailHeading(lines[i-2]??''));
};
const grossPriceLine=/^(?:税込価格|税込金額)(?=\s|:|¥|\d|$)|税込\s*\)?$/;
const nonProductLabel=/^(?:送料|配送料|設置費|設置料|設置手数料|値引き|値引額|ポイント|獲得ポイント|獲得予定ポイント|税抜価格|税抜き価格|税抜金額|税抜き|税抜|税別価格|税別金額|税別|本体価格|月々|分割|通常価格|参考価格|クーポン|割引|合計|小計|支払総額|税込合計|商品コード|商品番号|JANコード|型番|品番|型式|モデル|電話番号|電話|TEL|FAX|郵便番号|サイズ|寸法|備考|メモ)(?:\s*[:：]?\s*)$/i;
// Normalize only known labels at the start of an amount line. Product names,
// notes, numbers, and the original recognized text are not rewritten.
const amountLabels=[
  '税込価格','販売価格','商品価格','税込金額','価格','送料','配送料','設置費','設置料','設置手数料','値引き','値引額','ポイント','獲得ポイント','獲得予定ポイント',
  '税抜価格','税抜き価格','税抜金額','税抜き','税抜','税別価格','税別金額','税別','本体価格','月々','分割','通常価格','参考価格','クーポン','割引','合計','小計','支払総額','税込合計','商品コード','商品番号','JANコード',
  '型番','品番','型式','モデル','電話番号','電話','TEL','FAX','郵便番号','サイズ','寸法','備考','メモ',
];
const spacedAmountLabel=new RegExp('^(?:'+amountLabels.sort((a,b)=>b.length-a.length).map(label=>Array.from(label).join('[ \\t]*')).join('|')+')(?=[ \\t:¥\\d]|無料|$)','i');
const normalizeAmountLine=line=>line.replace(spacedAmountLabel,label=>label.replace(/[ \t]/g,''));
function explicitCost(lines,key){
  const label='(?:'+costLabels[key]+')';
  const field=new RegExp('^'+label+'(?:\\s*[:：]\\s*|\\s+|(?=[¥\\d]))(.+)$');
  const only=new RegExp('^'+label+'\\s*[:：]?$');
  const values=new Set();
  for(let i=0;i<lines.length;i++){
    const line=lines[i];
    if((key==='shipping'&&line==='送料無料')||(key==='fees'&&/^(設置費|設置料|設置手数料)無料$/.test(line))){values.add(0);continue}
    const match=field.exec(line);
    const value=match?match[1]:only.test(line)?lines[i+1]:'';
    if(value==null||!value)continue;
    if((key==='shipping'||key==='fees')&&value==='無料'){values.add(0);continue}
    const m=/^(?:¥\s*)?(\d+|\d{1,3}(?:,\d{3})+)\s*(円|ポイント|pt)?$/i.exec(value);
    if(!m||(key==='points'?m[2]==='円':/^(ポイント|pt)$/i.test(m[2]??'')))continue;
    const n=Number(m[1].replaceAll(',',''));
    if(Number.isSafeInteger(n)&&n<=1_000_000_000)values.add(n);
  }
  return values.size===1?[...values][0]:null;
}

// Recognize a single retail detail page by product-code evidence, or a labelled
// furniture set sign. Do not treat shipping, financing or component prices as the set price.
const retailMoney = s => {
 const m=/^(?:¥\s*)?(\d+|\d{1,3}(?:,\d{3})+)\s*(?:円)?\s*(?:\(?税込\)?)?$/.exec(s.trim());
 return m&&Number(m[1].replaceAll(',',''))<=1_000_000_000?Number(m[1].replaceAll(',','')):null;
};
const retailFurniture=/(ダイニングテーブル|ダイニングチェア|ダイニングセット|ベッド|ソファ|マットレス|収納棚|食器棚|テレビ台|冷蔵庫|冷凍庫|洗濯機|電子レンジ|オーブンレンジ|炊飯器|掃除機|エアコン|空気清浄機|除湿機|加湿器|シーリングライト|食器洗い乾燥機|電気圧力鍋|自動調理鍋)/;
// A browser may collapse a product page's line breaks when copying. Restore only
// a single clearly labelled product-code boundary and a strongly delimited price.
// Do not split arbitrary advertisements or guess which of several amounts is a price.
function restoreRetailClipboard(raw){
 const codeLabel=/(?:商品コード|商品番号|JANコード)\s*[:：]?\s*\d{8,14}(?:-\d{8,14})*(?![\d-])/g;
 const codes=[...raw.matchAll(codeLabel)];
 if(codes.length!==1)return raw;
 const match=codes[0],start=match.index;
 const rowStart=raw.lastIndexOf('\n',start-1)+1;
 const rowEnd=raw.indexOf('\n',start+match[0].length);
 const prefix=raw.slice(rowStart,start).trim();
 if(!prefix||!retailFurniture.test(prefix)||prefix.length>300||/ランキング|一覧|送料|選び方|修理|連絡先名|会社名|手続き名|商品名\s*[:：]/.test(prefix))return raw;
 const end=rowEnd<0?raw.length:rowEnd;
 const tail=raw.slice(start+match[0].length,end).trim();
 const cut=tail.search(/(?:^|\s)(?:数量を選択|受取方法|お届け先|送料(?:について)?|商品説明|仕様・サイズ)(?=\s|[:：]|$)/);
 const pricePart=(cut<0?tail:tail.slice(0,cut)).trim();
 const after=cut<0?'':tail.slice(cut).trim();
 // A flattened clipboard can put a short option label between the product
 // code and price. Split only a single, text-only color before an explicit yen
 // amount; never strip free-form notes, fees, or other numeric values.
 const color=/^((?:カラー|色)\s*[:：]?\s*[\p{Script=Katakana}ー・/()黒白赤青黄緑灰茶紫橙紺]{1,32})\s+(.+)$/u.exec(pricePart);
 // Explicit yen amount, optionally followed by a recognizable points display.
 // Anything else in the price fragment remains unclassified rather than guessed.
 const price=/^(?:(?:税込価格|販売価格|商品価格|価格)\s*[:：]?\s*)?((?:¥\s*)?(?:\d+|\d{1,3}(?:,\d{3})+)\s*円(?:\s*\(?税込\)?)?)(?:\s+(会員なら\s*[\d,]+\s*(?:pt|ポイント)))?$/i.exec(color?.[2]??pricePart);
 const lines=[prefix.replace(/^(ニトリ(?:ネット)?)\s+(?=\S)/,'$1\n'),match[0]];
 if(price){if(color)lines.push(color[1]);lines.push(price[1]+(price[2]?' '+price[2]:''));}
 else if(pricePart)lines.push(pricePart);
 if(after)lines.push(after);
 return raw.slice(0,rowStart)+lines.join('\n')+raw.slice(end);
}
export function parseRetailProduct(raw){
 if(typeof raw!=='string'||raw.length>20000)return null;
 const lines=restoreRetailClipboard(raw.normalize('NFKC')).split(/\r?\n/).map(s=>s.trim()).filter(Boolean).map(s=>s.replace(/(?<=[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}ー])[ \t]+(?=[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}ー])/gu,'')).reduce((acc,line)=>{
  if(acc.at(-1)==='セット'&&line==='価格'){acc[acc.length-1]='セット価格';return acc;}
  // Repair only a complete, explicitly labelled code broken after a separator.
  if(/^(?:商品コード|商品番号|JANコード)\s*:?\s*\d{8,14}(?:-\d{8,14})*-\s*$/.test(acc.at(-1)??'')&&/^\d{8,14}(?:-\d{8,14})*$/.test(line)){
   acc[acc.length-1]+=line;return acc;
  }
  if(/^\d[\d, ]*$/.test(acc.at(-1)??'')&&/^(?:円|\(税込\)円|円\(税込\))$/.test(line)){acc[acc.length-1]+=line;return acc;}
  acc.push(line);return acc;
 },[]);
 const codeIndices=lines.map((s,i)=>/^(?:商品コード|商品番号|JANコード)(?:\s*[:：]?\s*)(?:[0-9]{8,14}(?:-[0-9]{8,14})*)?$/.test(s)?i:-1).filter(i=>i>=0);
 const moneyLines=lines.map(s=>s.replace(/\s*円\s*[(]?税込[)]?\s*$/,'円'));
 const store=lines.some(s=>s==='ニトリ'||s==='ニトリネット')?'ニトリ':'';
 const setIndices=lines.map((s,i)=>/^セット価格(?:\s*[:：]?\s*(?:¥\s*)?[\d,]+\s*円?(?:\s*\(?税込\)?)?)?$/.test(s)?i:-1).filter(i=>i>=0);
 if(codeIndices.length===1){
  const i=codeIndices[0],code=lines[i].replace(/^(?:商品コード|商品番号|JANコード)\s*[:：]?\s*/,'')||lines[i+1]||'';
  const codeLabel=/^(商品コード|商品番号|JANコード)/.exec(lines[i])?.[1]??'商品コード';
  if(!/^\d{8,14}(?:-\d{8,14})*$/.test(code))return null;
  let title=lines[i-1]||'';
  // A narrow screenshot can wrap a heading over several lines. Look backwards
  // only through a short contiguous heading with model/parenthesis evidence.
  if(!retailFurniture.test(title)){
   const parts=[title];
   for(let j=i-2;j>=Math.max(0,i-5);j--){
    const part=lines[j];
    if(!part||/円|商品コード|商品番号|JANコード|送料|受取方法|https?:|ランキング|一覧|選び方|修理|[:：]/.test(part))break;
    parts.unshift(part);
    if(retailFurniture.test(part)){
     const joined=parts.reduce((a,b)=>a.endsWith('-')||b.startsWith('-')||/[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}]$/u.test(a)&&/^[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\d]/u.test(b)?a+b:a+' '+b,'').trim();
     if(parts.length===2||/\([^)]+\)/.test(joined)&&/[A-Z][A-Z0-9._/-]*\d/i.test(joined))title=joined;
     break;
    }
   }
  }
  if(!title||title.length>250||!retailFurniture.test(title)||/ランキング|一覧|送料|選び方|修理/.test(title))return null;
  const tail=lines.slice(i+1+(lines[i]===code?0:(/^(?:商品コード|商品番号|JANコード)\s*[:：]?$/.test(lines[i])?1:0)));
  const cut=tail.findIndex(s=>/^(?:数量を選択|受取方法|お届け先|送料(?:について)?|商品説明|仕様・サイズ)(?:$|\s|[:：])/.test(s));
  const priceArea=cut<0?tail:tail.slice(0,cut);
  const prices=[...new Set(priceArea.flatMap((s,j)=>{
   if(recurringPaymentContext(priceArea,j)||feeAmountContext(priceArea,j)||promotionAmountContext(priceArea,j)||suggestedRetailContext(priceArea,j)||nonExactPriceContext(s,priceArea[j-1]))return [];
   const before=normalizeAmountLine(priceArea[j-1]??'');
   const beforeLabel=normalizeAmountLine(priceArea[j-2]??'');
   // A standalone sale/gross label may introduce the next complete value.
   const separate=/^(?:税込価格|税込金額|販売価格|商品価格)\s*:?\s*$/.test(before);
   if(separate&&(nonProductLabel.test(beforeLabel)||paymentFeeHeading(beforeLabel))
      &&!(netPriceLabel.test(beforeLabel)&&grossPriceLine.test(before)))return [];
   const line=normalizeAmountLine(s).replace(/\s*会員なら\s*[\d,]+\s*(?:pt|ポイント).*$/i,'');
   const labelled=/^(?:税込価格|税込金額|販売価格|商品価格|価格)(?:\s*[:：]\s*|\s+|(?=[¥\d]))(.+)$/.exec(line);
   if(nonProductLabel.test(before)&&!(netPriceLabel.test(before)&&grossPriceLine.test(line)))return [];
   if(/(?:数量を選択|受取方法|お届け先|送料|設置費|月々|分割|値引|通常価格|参考価格|クーポン|割引|税抜|税別|本体価格)/.test(line))return [];
   const candidate=labelled?labelled[1]:line;
   if(!labelled&&!separate&&!/円|¥/.test(candidate)||/送料|値引|通常価格|月々|ポイント|クーポン|割引/.test(candidate))return [];
   const n=retailMoney(candidate);
   return n===null?[]:[n];
  }))];
  const points=[...new Set(priceArea.flatMap(s=>{const m=/会員なら\s*([\d,]+)\s*(?:pt|ポイント)/i.exec(s);return m?[Number(m[1].replaceAll(',',''))]:[]}))];
  // Observed on an actual retail screenshot: the 円 glyph may become 。,
  // and 会員なら may become Latin noise. Only propose a comma-grouped amount
  // next to an explicit pt token in the identified store's product price area.
  // Conflicting amounts are never resolved by guessing.
  const uncertain=store==='ニトリ'?priceArea.flatMap((s,j)=>{
   if(recurringPaymentContext(priceArea,j)||feeAmountContext(priceArea,j)||promotionAmountContext(priceArea,j)||suggestedRetailContext(priceArea,j)||nonExactPriceContext(s,priceArea[j-1])||j>0&&nonProductLabel.test(priceArea[j-1]))return [];
   const m=/^(\d{1,3}(?:,\d{3})+)\s*[。.] +(?:[a-zA-Z]{1,12}\s+)?(\d{1,6})\s*pt(?:\s*[〇○◯ⓘ①])?\s*$/i.exec(s);
   if(!m)return [];
   const price=Number(m[1].replaceAll(',','')),points=Number(m[2]);
   return price<=1e9&&points<=price?[{price,points}]:[];
  }):[];
  const uncertainPrices=[...new Set(uncertain.map(o=>o.price))];
  const allPrices=[...new Set([...prices,...uncertainPrices])];
  const allPoints=[...new Set([...points,...uncertain.map(o=>o.points)])];
  const set=/ダイニングテーブル\s*3\s*点セット/.test(title);
  const name=set?'ダイニングテーブル3点セット':title;
  // Only product specifications, not destination, account or page boilerplate.
  const specs=lines.flatMap((raw,j)=>{
   const s=raw.replaceAll('【','[').replaceAll('】',']').replace(/^サイズ\s+(?=\[(?:テーブル|チェア)\])/,'');
   if(/^(?:\[テーブル\]|\[チェア\])\s*幅[\d.]+(?:cm|mm)?[×xX]/i.test(s)&&s.length<=250)return [s];
   if(/^(座面高|保証年数|カラー)(?:\s*:?\s*)$/.test(s)){
    const next=lines[j+1]??'';
    if(s==='座面高'&&/^約?[\d.]+\s*(?:cm|mm)$/.test(next)||s==='保証年数'&&/^(?:\[テーブル\]|\[チェア\]|\d)/.test(next)&&/\d+\s*年/.test(next)||s==='カラー'&&/^[\p{Script=Katakana}ー/・\s]{2,40}$/u.test(next))return [s+': '+next];
   }
   const seat=/^座面高\s*:?\s*(約?[\d.]+\s*(?:cm|mm))$/i.exec(s);
   if(seat)return ['座面高: '+seat[1]];
   const color=/^カラー\s*:?\s*([\p{Script=Katakana}ー/・\s]{2,40})$/u.exec(s);
   if(color)return ['カラー: '+color[1]];
   if(/^(?:座面高|保証年数|カラー)(?:\s|:)/.test(s)&&s.length<=150)return [s];
   return [];
  });
  return {name,category:'家具・家電',manufacturer:'',store,product:title,price:allPrices.length===1?allPrices[0]:null,points:allPoints.length===1&&Number.isSafeInteger(allPoints[0])&&allPoints[0]<=1e9?allPoints[0]:null,notes:[codeLabel+': '+code,...specs,...(uncertain.length?['価格・ポイント：OCRの通貨表記が不鮮明なため要確認']:[])].join('\n'),shipping:null,fees:null,discount:null};
 }
 if(setIndices.length===1&&lines.some(s=>/ダイニングテーブル/.test(s))&&lines.some(s=>/ダイニングチェア/.test(s))){
  const i=setIndices[0],inline=lines[i].replace(/^セット価格\s*[:：]?\s*/,'');
  const price=retailMoney(inline||moneyLines[i+1]||'');
  if(price===null)return null;
  const models=lines.filter(s=>/^(?:DT\s|DC2テンセット\s|DC\s)/i.test(s)&&s.length<=150);
  if(!models.length)return null;
  return {name:'ダイニングテーブル3点セット',category:'家具・家電',manufacturer:'',store,product:['ダイニングテーブル3点セット',...models].join(' / '),price,notes:'セット価格（内訳の単品価格は加算しない）',shipping:null,fees:null,discount:null,points:null};
 }
 return null;
}

// A contact's fax or identifier is never a phone suggestion just because
// it is the only number in the image. Require an entire, valid phone field.
function singleContactPhone(lines){
 const label=/^(?:電話番号|電話|TEL|フリーダイヤル)(?=[\s:+0-9]|$)\s*:?\s*(.*)$/i;
 const other=/^(?:(?:F[ \t]*A[ \t]*X|ファックス)(?:番号)?|住所|所在地|郵便番号|お客様番号|契約番号|受付番号|管理番号|備考|メモ)(?=[\s:(+0-9]|$)/i;
 const phone=value=>{
  const raw=value.trim().replace(/[‐‑‒–—−]/g,'-').replace(/(?:\s+|(?<=\d))(?=(?:F[ \t]*A[ \t]*X|ファックス)(?:番号)?\s*:).*$/i,'').replace(/\s*\(代表\)\s*$/,'').trim();
  if(!/^(?:\+81[ -]*(?:\(0\)[ -]*)?|0)[\d -]+$/.test(raw))return '';
  const digits=raw.replace(/\D/g,'');
  if(raw.startsWith('+81')?!/^81(?:0)?[1-9]\d{8,9}$/.test(digits):!/^0[1-9]\d{8,9}$/.test(digits))return '';
  return raw.startsWith('+81')?raw:raw.replace(/\s*-\s*/g,'-').replace(/ +/g,'-');
 };
 const labelled=lines.map((line,index)=>({match:label.exec(line),index})).filter(({match})=>match);
 const candidates=labelled.length
  ? labelled.map(({match,index})=>phone(match[1]||lines[index+1]||''))
  : lines.flatMap((line,index)=>other.test(line)||other.test(lines[index-1]??'')?[]:[phone(line)]);
 const unique=[...new Set(candidates.filter(Boolean))];
 return unique.length===1?unique[0]:'';
}

const contactScanLabels=['連絡先名','会社名','店舗名','窓口','名称','電話番号','電話','TEL','フリーダイヤル','受付時間','営業時間','対応時間'];
const contactScanPrefix=new RegExp('^(?:'+contactScanLabels.map(label=>Array.from(label).join('[ \\t]*')).join('|')+')(?=[ \\t:+0-9]|$)','i');
const contactTime='(?:(?:[01]?\\d|2[0-3]):[0-5]\\d|24:00)';
const separatedHours=new RegExp('^(?:(?:平日|土日祝?|祝日|毎日|月[～〜~–-]金)[ \\t:]*)?'+contactTime+'[ \\t]*[-～〜~–—ー][ \\t]*'+contactTime+'(?:[ \\t]*(?:\\([^()]{1,60}\\)|まで))?$');
const isSeparatedHours=line=>separatedHours.test(line)||/^(?:24時間(?:受付|対応|営業)?|年中無休|平日のみ|土日祝?(?:休み|除く))$/.test(line);

export function parseScreenshot(kind,raw) {
  if(!['contacts','items'].includes(kind)||typeof raw!=='string'||raw.length>20000)return {};
  const lines=raw.normalize('NFKC').split(/\r?\n/).map(line=>line.trim()).filter(Boolean);
  if(kind==='contacts')for(let i=0;i<lines.length;i++)lines[i]=lines[i].replace(contactScanPrefix,label=>label.replace(/[ \t]/g,''));
  const find=(labels,allowFollowing=line=>!/[:：]/.test(line))=>{
    const labelOnly=new RegExp('^(?:'+labels+')\\s*[:：]?$','i');
    const inlineLabel=new RegExp('^(?:'+labels+')(?:\\s*[:：]\\s*|\\s+)(.+)$','i');
    const matches=lines.flatMap((line,index)=>{
      if(labelOnly.test(line)){
        const next=lines[index+1];
        return next&&allowFollowing(next)?[bounded(next)]:[];
      }
      const match=inlineLabel.exec(line);
      return match?[bounded(match[1])]:[];
    });
    const unique=[...new Set(matches.filter(Boolean))];
    return unique.length===1?unique[0]:'';
  };
  if(kind==='contacts'){
    const phone=singleContactPhone(lines);
    const name=find('連絡先名|会社名|店舗名|窓口|名称')||bounded(lines.find(line=>/(株式会社|有限会社|管理会社|管理センター|サービスセンター)/.test(line)&&!/電話|TEL|受付|https?:/i.test(line)));
    const result={name,phone,hours:find('受付時間|営業時間|対応時間',isSeparatedHours)};
    // Supplement only an identifiable single contact. Multiple explicit
    // entity headings must be processed via the bulk intake instead.
    const headings=lines.filter(line=>/^(?:連絡先名|会社名|店舗名|窓口|名称)(?:\s*[:：]|\s+|$)/i.test(line));
    if(!name||headings.length>1)return result;
    const labels='分類|参照|URL|ホームページ|住所|所在地|メールアドレス|メール|E-mail|Email|FAX番号|FAX|ファックス|定休日|担当者|備考';
    const prefix=new RegExp('^(?:'+labels.split('|').sort((a,b)=>b.length-a.length).map(label=>Array.from(label).join('[ \\t]*')).join('|')+')(?=\\s*[:：]|\\s|$)','i');
    const normalized=lines.map(line=>line.replace(prefix,label=>label.replace(/[ \t]/g,'')).replace(/^FAX番号(?=\s*[:：]|\s|$)/i,'FAX'));
    const fieldHeading=new RegExp('^(?:'+labels+'|連絡先名|会社名|店舗名|窓口|名称|電話番号|電話|TEL|フリーダイヤル|受付時間|営業時間|対応時間)(?:\\s*[:：]|\\s|$)','i');
    const valuesOf=(rows,label)=>{
      const inline=new RegExp('^(?:'+label+')(?:\\s*[:：]\\s*|\\s+)(.+)$','i'),only=new RegExp('^(?:'+label+')\\s*[:：]?$','i');
      const values=rows.flatMap((line,i)=>{const m=inline.exec(line);if(m)return [m[1].trim()];if(only.test(line)&&rows[i+1]&&!fieldHeading.test(rows[i+1]))return [rows[i+1]];return []});
      return [...new Set(values.filter(Boolean))];
    };
    const extra=contactExtraFields(normalized,valuesOf);
    for(const key of ['category','reference','url','notes']){
      const value=extra[key];if(value&&value.length<=(key==='notes'?3000:key==='url'?1000:200))result[key]=value;
    }
    return result;
  }
  const retail=parseRetailProduct(raw);
  if(retail)return retail;
  const name=find('商品名|製品名|品名|商品タイトル');
  const manufacturer=find('メーカー|製造元|ブランド');
  const model=find('型番|品番|型式|モデル');
  const identifiers=['商品コード','商品番号','JANコード'].flatMap(label=>{
    const code=find(label);
    return /^\d{8,14}(?:-\d{8,14})*$/.test(code)?[label+': '+code]:[];
  });
  // Preserve explicit product notes, including why a price is unknown.
  // Do not turn text in these fields into a price or a product identifier.
  const noteLines=[...new Set(lines.flatMap(line=>{
    const m=/^(?:備考|メモ)\s*[:：]\s*(.+)$/.exec(line);
    return m?[m[1].trim()]:[];
  }).filter(Boolean))];
  const notes=[...identifiers,...noteLines].join('\n').slice(0,3000);
  // A bare number is only a price when its field explicitly says so.
  // Keep distinct price candidates ambiguous; never coerce malformed separators.
  const priceLabel='(?:税込価格|販売価格|商品価格|価格|税込金額)';
  const priceField=new RegExp('^'+priceLabel+'(?:\\s*[:：]\\s*|\\s+|(?=[¥\\d]))(.+)$');
  const priceOnly=new RegExp('^'+priceLabel+'\\s*[:：]?$');
  const amountPattern=/^(?:(税込)\s*)?(¥\s*)?(\d+|\d{1,3}(?:,\d{3})+)\s*(円)?(?:\s*\(?税込\)?)?$/;
  const amountLines=lines.map(normalizeAmountLine);
  const priceCandidates=[...new Set(amountLines.flatMap((line,i)=>{
    if(recurringPaymentContext(amountLines,i)||feeAmountContext(amountLines,i)||promotionAmountContext(amountLines,i)||suggestedRetailContext(amountLines,i)||/送料|ポイント|割引|値引|クーポン|税抜|税別|本体価格|月々|分割|通常価格|参考価格/.test(line))return [];
    const previous=amountLines[i-1]??'';
    if(netPriceLabel.test(previous)&&!grossPriceLine.test(line))return [];
    if(nonProductLabel.test(previous)&&!priceField.test(line)&&!priceOnly.test(line)&&!grossPriceLine.test(line))return [];
    const field=priceField.exec(line);
    const separate=priceOnly.test(line)&&i+1<amountLines.length;
    if(nonExactPriceContext(line,previous)||separate&&nonExactPriceContext(amountLines[i+1],line))return [];
    const amount=(field?field[1]:separate?amountLines[i+1]:line).trim();
    const m=amountPattern.exec(amount);
    if(!m||(!field&&!separate&&!m[1]&&!m[2]&&!m[4]&&!/税込$|税込\)$/.test(amount)))return [];
    const n=Number(m[3].replaceAll(',',''));
    return Number.isSafeInteger(n)&&n>=0&&n<=1_000_000_000?[n]:[];
  }))];
  return {name,manufacturer,product:model||name||bounded(lines.find(line=>/^[A-Z][A-Z0-9-]{3,40}$/i.test(line)&&/\d/.test(line))),store:find('販売店|店舗名|ショップ|販売元'),...(notes?{notes}:{}),price:priceCandidates.length===1?priceCandidates[0]:null,...Object.fromEntries(offerCostKeys.map(key=>[key,explicitCost(amountLines,key)]))};
}
export function intakePatch(kind,values,parsed,id) {
  const patch={};
  if(kind==='contacts'){
    for(const key of ['name','phone','hours','category','reference','url','notes'])if(!String(values[key]??'').trim()&&parsed[key])patch[key]=parsed[key];
  }else if(kind==='items'){
    if(!String(values.name??'').trim()&&parsed.name)patch.name=parsed.name;
    if(!String(values.category??'').trim()&&parsed.category)patch.category=parsed.category;
    const offers=Array.isArray(values.offers)?values.offers:[];
    if(parsed.priceOnlyTarget!==undefined){
      const price=parsed.price;
      if(!Number.isSafeInteger(price)||price<0||price>1e9)return {};
      if(parsed.priceOnlyTarget==='new'){
        const product=String(values.product||values.name||'').trim();
        if(!product||offers.length>=20)return {};
        if(offers.some(o=>o.product===product&&o.price===price))return {};
        return {offers:[...offers,{id,product,manufacturer:values.manufacturer||'',store:values.store||'',price}]};
      }
      const match=offers.find(o=>o.id===parsed.priceOnlyTarget);
      if(!match||match.price!=null&&match.price!=='')return {};
      return {offers:offers.map(o=>o.id===match.id?{...o,price}:o)};
    }
    if(parsed.product){
      const normalized=s=>String(s??'').normalize('NFKC').trim().toLowerCase();
      const matches=offers.map((o,i)=>normalized(o.product)===normalized(parsed.product)&&normalized(o.manufacturer)===normalized(parsed.manufacturer)&&normalized(o.store)===normalized(parsed.store)&& (o.price??null)===(parsed.price??null)&&offerCostKeys.every(key=>(o[key]??null)===(parsed[key]??null))?i:-1).filter(i=>i>=0);
      if(matches.length===1){
        const index=matches[0],before=offers[index],oldNotes=String(before.notes??'');
        const seen=new Set(oldNotes.split(/\r?\n/).map(normalized).filter(Boolean));
        const added=[];
        for(const line of String(parsed.notes??'').split(/\r?\n/).map(s=>s.trim()).filter(Boolean)){
          if(seen.has(normalized(line)))continue;
          seen.add(normalized(line));added.push(line);
        }
        // Preserve prior notes verbatim; newly recognized information is explicitly
        // marked as unverified so conflicting specifications never silently replace it.
        const notes=[oldNotes,...(added.length?['【追加の認識情報・要確認】',...added]:[])].filter(Boolean).join('\n');
        if(added.length&&notes.length<=3000)patch.offers=offers.map((o,i)=>i===index?{...o,notes}:o);
      }else if(!matches.length&&offers.length<20){
        patch.offers=[...offers,{id,product:parsed.product,manufacturer:parsed.manufacturer||'',store:parsed.store||'',price:parsed.price??null,...(parsed.notes?{notes:parsed.notes}:{}),...Object.fromEntries(offerCostKeys.filter(key=>parsed[key]!=null).map(key=>[key,parsed[key]]))}];
      }
    }
  }
  return patch;
}


const hintLabelWords=['セット価格','販売価格','税込価格','商品価格','税込金額','送料','配送料','設置費','設置料','ポイント','値引','割引','クーポン','月々','分割','税抜','税別','本体価格','通常価格','参考価格','商品コード','商品番号','JAN','電話','TEL','FAX','郵便番号','寸法','サイズ','型番','合計','小計','支払総額','価格'];
const spacedHintLabels=new RegExp(hintLabelWords.sort((a,b)=>b.length-a.length).map(word=>Array.from(word).join('[ \\t]*')).join('|'),'gi');
// Money hints deliberately do not depend on successful product classification.
// They are never a product price until explicitly chosen by the user.
export function extractPriceHints(raw,{priceOnly=false}={}){
 if(typeof raw!=='string'||raw.length>20000)return [];
 // Tesseract sometimes inserts spaces between Japanese characters.
 // Normalize only a bounded vocabulary of price/exclusion labels; never
 // concatenate arbitrary digits or unrelated fields.
 const lines=raw.normalize('NFKC').split(/\r?\n/).map(s=>s.trim().replace(spacedHintLabels,m=>m.replace(/[ \t]/g,''))).filter(Boolean);
 const excluded=/(?:送料|配送料|設置費|設置料|ポイント|値引|割引|クーポン|月々|分割|税抜|税別|本体価格|通常価格|参考価格|商品コード|商品番号|JAN|電話|TEL|FAX|郵便番号|寸法|サイズ|型番|合計|小計|支払総額)/i;
 const label=/(?:セット価格|販売価格|税込価格|商品価格|価格|税込金額)\s*[:：]?\s*$/;
 const found=new Map();
 for(let i=0;i<lines.length;i++){
  const line=lines[i],prev=lines[i-1]??'';
  if(recurringPaymentContext(lines,i)||feeAmountContext(lines,i)||promotionAmountContext(lines,i)||suggestedRetailContext(lines,i)||nonExactPriceContext(line,prev)||excluded.test(line)||netPriceLabel.test(prev)&&!grossPriceLine.test(line)||excluded.test(prev)&&/^[^\d:：]+[:：]?\s*$/.test(prev)&&!label.test(line)&&!grossPriceLine.test(line))continue;
  // In digits-only mode, a trailing period after a complete grouped price
  // may be a misread currency glyph. Never infer it in general product text.
  const trailing=priceOnly&&/^(?:¥\s*)?(\d{1,3}(?:,\d{3})+|\d{1,3}(?:\.\d{3})+)\.$/.exec(line);
  if(trailing){
   const amount=Number(trailing[1].replace(/[,.]/g,''));
   if(Number.isSafeInteger(amount)&&amount>0&&amount<=1e9&&!found.has(amount))found.set(amount,{amount,uncertain:true,token:line.slice(0,40)});
   continue;
  }
  // A duplicated separator is a common OCR artifact, not an exact price.
  // Recover only an entire grouped-number line (optional currency/period suffix).
  const malformed=/^\s*(?:(?:セット価格|販売価格|税込価格|商品価格|価格|税込金額)\s*[:：]?\s*)?(?:¥\s*)?(\d{1,3}(?:(?:,\.|\.,|,,|\.\.|,|\.)\d{3})+)\s*(?:円|。)?\s*$/.exec(line);
  if(malformed&&/[,\.]{2}/.test(malformed[1])){
   const amount=Number(malformed[1].replace(/[,.]/g,''));
   if(Number.isSafeInteger(amount)&&amount>0&&amount<=1e9&&!found.has(amount))found.set(amount,{amount,uncertain:true,token:line.slice(0,40)});
   continue;
  }
  const pattern=/(?<![\dA-Za-z.,+\/-])(?:¥\s*)?(\d{1,3}(?:[,\.]\d{3})+|\d{1,9})(?:\s*円)?(?![\dA-Za-z.,\/-])/g;
  for(const m of line.matchAll(pattern)){
   const token=m[0],number=m[1],start=m.index,end=start+token.length;
   const before=line.slice(0,start),after=line.slice(end);
   // The numeric matcher can restart after a detached minus or a Japanese
   // negative amount marker (△ / ▲). Never turn its magnitude into a price.
   if(/[-−‐‑‒–—△▲][ \t]*(?:¥[ \t]*)?$/.test(before))continue;
   if(/[~〜][ \t]*(?:¥[ \t]*)?$/.test(before))continue;
   if(/^[ \t]*(?:\(?税込\)?[ \t]*)?(?:[~〜]|から|以上|以下|未満|[-–—][ \t]*(?:¥[ \t]*)?\d)/.test(after))continue;
   // A missing thousands separator must not turn "¥18 490円" into two
   // believable prices (18 and 490). Abstain rather than joining the digits.
   if(/^\d{3}$/.test(number)&&!token.includes('¥')&&/(?<![\d.,])\d{1,3}[ \t]+$/.test(before))continue;
   if(/^\d{1,3}$/.test(number)&&!token.includes('円')&&/^(?:[ \t]+\d{3})+[ \t]*(?:円|$|。)/.test(after))continue;
   if(/^\s*(?:pt|ポイント|%|mm|cm|kg|g|m\b|年|月|日|時|分|個|脚|台|点|倍|回)/i.test(after))continue;
   const marked=/¥|円/.test(token)||/^(?:円|\(税込\)円)$/.test(lines[i+1]??'')&&after.trim()==='';
   const labelled=label.test(before)||!before.trim()&&label.test(prev);
   const grouped=/^\d{1,3}(?:,\d{3})+$|^\d{1,3}(?:\.\d{3})+$/.test(number);
   // Grouped numbers without a currency sign are possible OCR mistakes.
   // Only accept a standalone line or a token separated by whitespace.
   const loose=grouped&&(!before.trim()||/\s$/.test(before))&&(!after.trim()||/^[\s。]/.test(after));
   const bare=priceOnly&&/^\d{1,9}$/.test(number)&&!before.trim()&&!after.trim();
   if(!marked&&!labelled&&!loose&&!bare)continue;
   if(!/^\d+$|^\d{1,3}(?:,\d{3})+$|^\d{1,3}(?:\.\d{3})+$/.test(number))continue;
   const amount=Number(number.replace(/[,.]/g,''));
   if(!Number.isSafeInteger(amount)||amount<=0||amount>1e9)continue;
   const uncertain=priceOnly||number.includes('.')||!marked&&!labelled;
   const hint={amount,uncertain,token:token.trim().slice(0,40)};
   if(!found.has(amount)||found.get(amount).uncertain&&!uncertain)found.set(amount,hint);
  }
 }
 return [...found.values()].sort((a,b)=>Number(a.uncertain)-Number(b.uncertain)).slice(0,12);
}
,'i'),only=new RegExp('^(?:'+label+')\\s*[:：]?
  }
  const retail=parseRetailProduct(raw);
  if(retail)return retail;
  const name=find('商品名|製品名|品名|商品タイトル');
  const manufacturer=find('メーカー|製造元|ブランド');
  const model=find('型番|品番|型式|モデル');
  const identifiers=['商品コード','商品番号','JANコード'].flatMap(label=>{
    const code=find(label);
    return /^\d{8,14}(?:-\d{8,14})*$/.test(code)?[label+': '+code]:[];
  });
  // Preserve explicit product notes, including why a price is unknown.
  // Do not turn text in these fields into a price or a product identifier.
  const noteLines=[...new Set(lines.flatMap(line=>{
    const m=/^(?:備考|メモ)\s*[:：]\s*(.+)$/.exec(line);
    return m?[m[1].trim()]:[];
  }).filter(Boolean))];
  const notes=[...identifiers,...noteLines].join('\n').slice(0,3000);
  // A bare number is only a price when its field explicitly says so.
  // Keep distinct price candidates ambiguous; never coerce malformed separators.
  const priceLabel='(?:税込価格|販売価格|商品価格|価格|税込金額)';
  const priceField=new RegExp('^'+priceLabel+'(?:\\s*[:：]\\s*|\\s+|(?=[¥\\d]))(.+)$');
  const priceOnly=new RegExp('^'+priceLabel+'\\s*[:：]?$');
  const amountPattern=/^(?:(税込)\s*)?(¥\s*)?(\d+|\d{1,3}(?:,\d{3})+)\s*(円)?(?:\s*\(?税込\)?)?$/;
  const amountLines=lines.map(normalizeAmountLine);
  const priceCandidates=[...new Set(amountLines.flatMap((line,i)=>{
    if(recurringPaymentContext(amountLines,i)||feeAmountContext(amountLines,i)||promotionAmountContext(amountLines,i)||suggestedRetailContext(amountLines,i)||/送料|ポイント|割引|値引|クーポン|税抜|税別|本体価格|月々|分割|通常価格|参考価格/.test(line))return [];
    const previous=amountLines[i-1]??'';
    if(netPriceLabel.test(previous)&&!grossPriceLine.test(line))return [];
    if(nonProductLabel.test(previous)&&!priceField.test(line)&&!priceOnly.test(line)&&!grossPriceLine.test(line))return [];
    const field=priceField.exec(line);
    const separate=priceOnly.test(line)&&i+1<amountLines.length;
    if(nonExactPriceContext(line,previous)||separate&&nonExactPriceContext(amountLines[i+1],line))return [];
    const amount=(field?field[1]:separate?amountLines[i+1]:line).trim();
    const m=amountPattern.exec(amount);
    if(!m||(!field&&!separate&&!m[1]&&!m[2]&&!m[4]&&!/税込$|税込\)$/.test(amount)))return [];
    const n=Number(m[3].replaceAll(',',''));
    return Number.isSafeInteger(n)&&n>=0&&n<=1_000_000_000?[n]:[];
  }))];
  return {name,manufacturer,product:model||name||bounded(lines.find(line=>/^[A-Z][A-Z0-9-]{3,40}$/i.test(line)&&/\d/.test(line))),store:find('販売店|店舗名|ショップ|販売元'),...(notes?{notes}:{}),price:priceCandidates.length===1?priceCandidates[0]:null,...Object.fromEntries(offerCostKeys.map(key=>[key,explicitCost(amountLines,key)]))};
}
export function intakePatch(kind,values,parsed,id) {
  const patch={};
  if(kind==='contacts'){
    for(const key of ['name','phone','hours','category','reference','url','notes'])if(!String(values[key]??'').trim()&&parsed[key])patch[key]=parsed[key];
  }else if(kind==='items'){
    if(!String(values.name??'').trim()&&parsed.name)patch.name=parsed.name;
    if(!String(values.category??'').trim()&&parsed.category)patch.category=parsed.category;
    const offers=Array.isArray(values.offers)?values.offers:[];
    if(parsed.priceOnlyTarget!==undefined){
      const price=parsed.price;
      if(!Number.isSafeInteger(price)||price<0||price>1e9)return {};
      if(parsed.priceOnlyTarget==='new'){
        const product=String(values.product||values.name||'').trim();
        if(!product||offers.length>=20)return {};
        if(offers.some(o=>o.product===product&&o.price===price))return {};
        return {offers:[...offers,{id,product,manufacturer:values.manufacturer||'',store:values.store||'',price}]};
      }
      const match=offers.find(o=>o.id===parsed.priceOnlyTarget);
      if(!match||match.price!=null&&match.price!=='')return {};
      return {offers:offers.map(o=>o.id===match.id?{...o,price}:o)};
    }
    if(parsed.product){
      const normalized=s=>String(s??'').normalize('NFKC').trim().toLowerCase();
      const matches=offers.map((o,i)=>normalized(o.product)===normalized(parsed.product)&&normalized(o.manufacturer)===normalized(parsed.manufacturer)&&normalized(o.store)===normalized(parsed.store)&& (o.price??null)===(parsed.price??null)&&offerCostKeys.every(key=>(o[key]??null)===(parsed[key]??null))?i:-1).filter(i=>i>=0);
      if(matches.length===1){
        const index=matches[0],before=offers[index],oldNotes=String(before.notes??'');
        const seen=new Set(oldNotes.split(/\r?\n/).map(normalized).filter(Boolean));
        const added=[];
        for(const line of String(parsed.notes??'').split(/\r?\n/).map(s=>s.trim()).filter(Boolean)){
          if(seen.has(normalized(line)))continue;
          seen.add(normalized(line));added.push(line);
        }
        // Preserve prior notes verbatim; newly recognized information is explicitly
        // marked as unverified so conflicting specifications never silently replace it.
        const notes=[oldNotes,...(added.length?['【追加の認識情報・要確認】',...added]:[])].filter(Boolean).join('\n');
        if(added.length&&notes.length<=3000)patch.offers=offers.map((o,i)=>i===index?{...o,notes}:o);
      }else if(!matches.length&&offers.length<20){
        patch.offers=[...offers,{id,product:parsed.product,manufacturer:parsed.manufacturer||'',store:parsed.store||'',price:parsed.price??null,...(parsed.notes?{notes:parsed.notes}:{}),...Object.fromEntries(offerCostKeys.filter(key=>parsed[key]!=null).map(key=>[key,parsed[key]]))}];
      }
    }
  }
  return patch;
}


const hintLabelWords=['セット価格','販売価格','税込価格','商品価格','税込金額','送料','配送料','設置費','設置料','ポイント','値引','割引','クーポン','月々','分割','税抜','税別','本体価格','通常価格','参考価格','商品コード','商品番号','JAN','電話','TEL','FAX','郵便番号','寸法','サイズ','型番','合計','小計','支払総額','価格'];
const spacedHintLabels=new RegExp(hintLabelWords.sort((a,b)=>b.length-a.length).map(word=>Array.from(word).join('[ \\t]*')).join('|'),'gi');
// Money hints deliberately do not depend on successful product classification.
// They are never a product price until explicitly chosen by the user.
export function extractPriceHints(raw,{priceOnly=false}={}){
 if(typeof raw!=='string'||raw.length>20000)return [];
 // Tesseract sometimes inserts spaces between Japanese characters.
 // Normalize only a bounded vocabulary of price/exclusion labels; never
 // concatenate arbitrary digits or unrelated fields.
 const lines=raw.normalize('NFKC').split(/\r?\n/).map(s=>s.trim().replace(spacedHintLabels,m=>m.replace(/[ \t]/g,''))).filter(Boolean);
 const excluded=/(?:送料|配送料|設置費|設置料|ポイント|値引|割引|クーポン|月々|分割|税抜|税別|本体価格|通常価格|参考価格|商品コード|商品番号|JAN|電話|TEL|FAX|郵便番号|寸法|サイズ|型番|合計|小計|支払総額)/i;
 const label=/(?:セット価格|販売価格|税込価格|商品価格|価格|税込金額)\s*[:：]?\s*$/;
 const found=new Map();
 for(let i=0;i<lines.length;i++){
  const line=lines[i],prev=lines[i-1]??'';
  if(recurringPaymentContext(lines,i)||feeAmountContext(lines,i)||promotionAmountContext(lines,i)||suggestedRetailContext(lines,i)||nonExactPriceContext(line,prev)||excluded.test(line)||netPriceLabel.test(prev)&&!grossPriceLine.test(line)||excluded.test(prev)&&/^[^\d:：]+[:：]?\s*$/.test(prev)&&!label.test(line)&&!grossPriceLine.test(line))continue;
  // In digits-only mode, a trailing period after a complete grouped price
  // may be a misread currency glyph. Never infer it in general product text.
  const trailing=priceOnly&&/^(?:¥\s*)?(\d{1,3}(?:,\d{3})+|\d{1,3}(?:\.\d{3})+)\.$/.exec(line);
  if(trailing){
   const amount=Number(trailing[1].replace(/[,.]/g,''));
   if(Number.isSafeInteger(amount)&&amount>0&&amount<=1e9&&!found.has(amount))found.set(amount,{amount,uncertain:true,token:line.slice(0,40)});
   continue;
  }
  // A duplicated separator is a common OCR artifact, not an exact price.
  // Recover only an entire grouped-number line (optional currency/period suffix).
  const malformed=/^\s*(?:(?:セット価格|販売価格|税込価格|商品価格|価格|税込金額)\s*[:：]?\s*)?(?:¥\s*)?(\d{1,3}(?:(?:,\.|\.,|,,|\.\.|,|\.)\d{3})+)\s*(?:円|。)?\s*$/.exec(line);
  if(malformed&&/[,\.]{2}/.test(malformed[1])){
   const amount=Number(malformed[1].replace(/[,.]/g,''));
   if(Number.isSafeInteger(amount)&&amount>0&&amount<=1e9&&!found.has(amount))found.set(amount,{amount,uncertain:true,token:line.slice(0,40)});
   continue;
  }
  const pattern=/(?<![\dA-Za-z.,+\/-])(?:¥\s*)?(\d{1,3}(?:[,\.]\d{3})+|\d{1,9})(?:\s*円)?(?![\dA-Za-z.,\/-])/g;
  for(const m of line.matchAll(pattern)){
   const token=m[0],number=m[1],start=m.index,end=start+token.length;
   const before=line.slice(0,start),after=line.slice(end);
   // The numeric matcher can restart after a detached minus or a Japanese
   // negative amount marker (△ / ▲). Never turn its magnitude into a price.
   if(/[-−‐‑‒–—△▲][ \t]*(?:¥[ \t]*)?$/.test(before))continue;
   if(/[~〜][ \t]*(?:¥[ \t]*)?$/.test(before))continue;
   if(/^[ \t]*(?:\(?税込\)?[ \t]*)?(?:[~〜]|から|以上|以下|未満|[-–—][ \t]*(?:¥[ \t]*)?\d)/.test(after))continue;
   // A missing thousands separator must not turn "¥18 490円" into two
   // believable prices (18 and 490). Abstain rather than joining the digits.
   if(/^\d{3}$/.test(number)&&!token.includes('¥')&&/(?<![\d.,])\d{1,3}[ \t]+$/.test(before))continue;
   if(/^\d{1,3}$/.test(number)&&!token.includes('円')&&/^(?:[ \t]+\d{3})+[ \t]*(?:円|$|。)/.test(after))continue;
   if(/^\s*(?:pt|ポイント|%|mm|cm|kg|g|m\b|年|月|日|時|分|個|脚|台|点|倍|回)/i.test(after))continue;
   const marked=/¥|円/.test(token)||/^(?:円|\(税込\)円)$/.test(lines[i+1]??'')&&after.trim()==='';
   const labelled=label.test(before)||!before.trim()&&label.test(prev);
   const grouped=/^\d{1,3}(?:,\d{3})+$|^\d{1,3}(?:\.\d{3})+$/.test(number);
   // Grouped numbers without a currency sign are possible OCR mistakes.
   // Only accept a standalone line or a token separated by whitespace.
   const loose=grouped&&(!before.trim()||/\s$/.test(before))&&(!after.trim()||/^[\s。]/.test(after));
   const bare=priceOnly&&/^\d{1,9}$/.test(number)&&!before.trim()&&!after.trim();
   if(!marked&&!labelled&&!loose&&!bare)continue;
   if(!/^\d+$|^\d{1,3}(?:,\d{3})+$|^\d{1,3}(?:\.\d{3})+$/.test(number))continue;
   const amount=Number(number.replace(/[,.]/g,''));
   if(!Number.isSafeInteger(amount)||amount<=0||amount>1e9)continue;
   const uncertain=priceOnly||number.includes('.')||!marked&&!labelled;
   const hint={amount,uncertain,token:token.trim().slice(0,40)};
   if(!found.has(amount)||found.get(amount).uncertain&&!uncertain)found.set(amount,hint);
  }
 }
 return [...found.values()].sort((a,b)=>Number(a.uncertain)-Number(b.uncertain)).slice(0,12);
}
,'i');
      const values=rows.flatMap((line,i)=>{const m=inline.exec(line);if(m)return [m[1].trim()];if(only.test(line)&&rows[i+1]&&!fieldHeading.test(rows[i+1]))return [rows[i+1]];return []});
      return [...new Set(values.filter(Boolean))];
    };
    const extra=contactExtraFields(normalized,valuesOf);
    for(const key of ['category','reference','url','notes']){
      const value=extra[key];if(value&&value.length<=(key==='notes'?3000:key==='url'?1000:200))result[key]=value;
    }
    return result;
  }
  const retail=parseRetailProduct(raw);
  if(retail)return retail;
  const name=find('商品名|製品名|品名|商品タイトル');
  const manufacturer=find('メーカー|製造元|ブランド');
  const model=find('型番|品番|型式|モデル');
  const identifiers=['商品コード','商品番号','JANコード'].flatMap(label=>{
    const code=find(label);
    return /^\d{8,14}(?:-\d{8,14})*$/.test(code)?[label+': '+code]:[];
  });
  // Preserve explicit product notes, including why a price is unknown.
  // Do not turn text in these fields into a price or a product identifier.
  const noteLines=[...new Set(lines.flatMap(line=>{
    const m=/^(?:備考|メモ)\s*[:：]\s*(.+)$/.exec(line);
    return m?[m[1].trim()]:[];
  }).filter(Boolean))];
  const notes=[...identifiers,...noteLines].join('\n').slice(0,3000);
  // A bare number is only a price when its field explicitly says so.
  // Keep distinct price candidates ambiguous; never coerce malformed separators.
  const priceLabel='(?:税込価格|販売価格|商品価格|価格|税込金額)';
  const priceField=new RegExp('^'+priceLabel+'(?:\\s*[:：]\\s*|\\s+|(?=[¥\\d]))(.+)$');
  const priceOnly=new RegExp('^'+priceLabel+'\\s*[:：]?$');
  const amountPattern=/^(?:(税込)\s*)?(¥\s*)?(\d+|\d{1,3}(?:,\d{3})+)\s*(円)?(?:\s*\(?税込\)?)?$/;
  const amountLines=lines.map(normalizeAmountLine);
  const priceCandidates=[...new Set(amountLines.flatMap((line,i)=>{
    if(recurringPaymentContext(amountLines,i)||feeAmountContext(amountLines,i)||promotionAmountContext(amountLines,i)||suggestedRetailContext(amountLines,i)||/送料|ポイント|割引|値引|クーポン|税抜|税別|本体価格|月々|分割|通常価格|参考価格/.test(line))return [];
    const previous=amountLines[i-1]??'';
    if(netPriceLabel.test(previous)&&!grossPriceLine.test(line))return [];
    if(nonProductLabel.test(previous)&&!priceField.test(line)&&!priceOnly.test(line)&&!grossPriceLine.test(line))return [];
    const field=priceField.exec(line);
    const separate=priceOnly.test(line)&&i+1<amountLines.length;
    if(nonExactPriceContext(line,previous)||separate&&nonExactPriceContext(amountLines[i+1],line))return [];
    const amount=(field?field[1]:separate?amountLines[i+1]:line).trim();
    const m=amountPattern.exec(amount);
    if(!m||(!field&&!separate&&!m[1]&&!m[2]&&!m[4]&&!/税込$|税込\)$/.test(amount)))return [];
    const n=Number(m[3].replaceAll(',',''));
    return Number.isSafeInteger(n)&&n>=0&&n<=1_000_000_000?[n]:[];
  }))];
  return {name,manufacturer,product:model||name||bounded(lines.find(line=>/^[A-Z][A-Z0-9-]{3,40}$/i.test(line)&&/\d/.test(line))),store:find('販売店|店舗名|ショップ|販売元'),...(notes?{notes}:{}),price:priceCandidates.length===1?priceCandidates[0]:null,...Object.fromEntries(offerCostKeys.map(key=>[key,explicitCost(amountLines,key)]))};
}
export function intakePatch(kind,values,parsed,id) {
  const patch={};
  if(kind==='contacts'){
    for(const key of ['name','phone','hours','category','reference','url','notes'])if(!String(values[key]??'').trim()&&parsed[key])patch[key]=parsed[key];
  }else if(kind==='items'){
    if(!String(values.name??'').trim()&&parsed.name)patch.name=parsed.name;
    if(!String(values.category??'').trim()&&parsed.category)patch.category=parsed.category;
    const offers=Array.isArray(values.offers)?values.offers:[];
    if(parsed.priceOnlyTarget!==undefined){
      const price=parsed.price;
      if(!Number.isSafeInteger(price)||price<0||price>1e9)return {};
      if(parsed.priceOnlyTarget==='new'){
        const product=String(values.product||values.name||'').trim();
        if(!product||offers.length>=20)return {};
        if(offers.some(o=>o.product===product&&o.price===price))return {};
        return {offers:[...offers,{id,product,manufacturer:values.manufacturer||'',store:values.store||'',price}]};
      }
      const match=offers.find(o=>o.id===parsed.priceOnlyTarget);
      if(!match||match.price!=null&&match.price!=='')return {};
      return {offers:offers.map(o=>o.id===match.id?{...o,price}:o)};
    }
    if(parsed.product){
      const normalized=s=>String(s??'').normalize('NFKC').trim().toLowerCase();
      const matches=offers.map((o,i)=>normalized(o.product)===normalized(parsed.product)&&normalized(o.manufacturer)===normalized(parsed.manufacturer)&&normalized(o.store)===normalized(parsed.store)&& (o.price??null)===(parsed.price??null)&&offerCostKeys.every(key=>(o[key]??null)===(parsed[key]??null))?i:-1).filter(i=>i>=0);
      if(matches.length===1){
        const index=matches[0],before=offers[index],oldNotes=String(before.notes??'');
        const seen=new Set(oldNotes.split(/\r?\n/).map(normalized).filter(Boolean));
        const added=[];
        for(const line of String(parsed.notes??'').split(/\r?\n/).map(s=>s.trim()).filter(Boolean)){
          if(seen.has(normalized(line)))continue;
          seen.add(normalized(line));added.push(line);
        }
        // Preserve prior notes verbatim; newly recognized information is explicitly
        // marked as unverified so conflicting specifications never silently replace it.
        const notes=[oldNotes,...(added.length?['【追加の認識情報・要確認】',...added]:[])].filter(Boolean).join('\n');
        if(added.length&&notes.length<=3000)patch.offers=offers.map((o,i)=>i===index?{...o,notes}:o);
      }else if(!matches.length&&offers.length<20){
        patch.offers=[...offers,{id,product:parsed.product,manufacturer:parsed.manufacturer||'',store:parsed.store||'',price:parsed.price??null,...(parsed.notes?{notes:parsed.notes}:{}),...Object.fromEntries(offerCostKeys.filter(key=>parsed[key]!=null).map(key=>[key,parsed[key]]))}];
      }
    }
  }
  return patch;
}


const hintLabelWords=['セット価格','販売価格','税込価格','商品価格','税込金額','送料','配送料','設置費','設置料','ポイント','値引','割引','クーポン','月々','分割','税抜','税別','本体価格','通常価格','参考価格','商品コード','商品番号','JAN','電話','TEL','FAX','郵便番号','寸法','サイズ','型番','合計','小計','支払総額','価格'];
const spacedHintLabels=new RegExp(hintLabelWords.sort((a,b)=>b.length-a.length).map(word=>Array.from(word).join('[ \\t]*')).join('|'),'gi');
// Money hints deliberately do not depend on successful product classification.
// They are never a product price until explicitly chosen by the user.
export function extractPriceHints(raw,{priceOnly=false}={}){
 if(typeof raw!=='string'||raw.length>20000)return [];
 // Tesseract sometimes inserts spaces between Japanese characters.
 // Normalize only a bounded vocabulary of price/exclusion labels; never
 // concatenate arbitrary digits or unrelated fields.
 const lines=raw.normalize('NFKC').split(/\r?\n/).map(s=>s.trim().replace(spacedHintLabels,m=>m.replace(/[ \t]/g,''))).filter(Boolean);
 const excluded=/(?:送料|配送料|設置費|設置料|ポイント|値引|割引|クーポン|月々|分割|税抜|税別|本体価格|通常価格|参考価格|商品コード|商品番号|JAN|電話|TEL|FAX|郵便番号|寸法|サイズ|型番|合計|小計|支払総額)/i;
 const label=/(?:セット価格|販売価格|税込価格|商品価格|価格|税込金額)\s*[:：]?\s*$/;
 const found=new Map();
 for(let i=0;i<lines.length;i++){
  const line=lines[i],prev=lines[i-1]??'';
  if(recurringPaymentContext(lines,i)||feeAmountContext(lines,i)||promotionAmountContext(lines,i)||suggestedRetailContext(lines,i)||nonExactPriceContext(line,prev)||excluded.test(line)||netPriceLabel.test(prev)&&!grossPriceLine.test(line)||excluded.test(prev)&&/^[^\d:：]+[:：]?\s*$/.test(prev)&&!label.test(line)&&!grossPriceLine.test(line))continue;
  // In digits-only mode, a trailing period after a complete grouped price
  // may be a misread currency glyph. Never infer it in general product text.
  const trailing=priceOnly&&/^(?:¥\s*)?(\d{1,3}(?:,\d{3})+|\d{1,3}(?:\.\d{3})+)\.$/.exec(line);
  if(trailing){
   const amount=Number(trailing[1].replace(/[,.]/g,''));
   if(Number.isSafeInteger(amount)&&amount>0&&amount<=1e9&&!found.has(amount))found.set(amount,{amount,uncertain:true,token:line.slice(0,40)});
   continue;
  }
  // A duplicated separator is a common OCR artifact, not an exact price.
  // Recover only an entire grouped-number line (optional currency/period suffix).
  const malformed=/^\s*(?:(?:セット価格|販売価格|税込価格|商品価格|価格|税込金額)\s*[:：]?\s*)?(?:¥\s*)?(\d{1,3}(?:(?:,\.|\.,|,,|\.\.|,|\.)\d{3})+)\s*(?:円|。)?\s*$/.exec(line);
  if(malformed&&/[,\.]{2}/.test(malformed[1])){
   const amount=Number(malformed[1].replace(/[,.]/g,''));
   if(Number.isSafeInteger(amount)&&amount>0&&amount<=1e9&&!found.has(amount))found.set(amount,{amount,uncertain:true,token:line.slice(0,40)});
   continue;
  }
  const pattern=/(?<![\dA-Za-z.,+\/-])(?:¥\s*)?(\d{1,3}(?:[,\.]\d{3})+|\d{1,9})(?:\s*円)?(?![\dA-Za-z.,\/-])/g;
  for(const m of line.matchAll(pattern)){
   const token=m[0],number=m[1],start=m.index,end=start+token.length;
   const before=line.slice(0,start),after=line.slice(end);
   // The numeric matcher can restart after a detached minus or a Japanese
   // negative amount marker (△ / ▲). Never turn its magnitude into a price.
   if(/[-−‐‑‒–—△▲][ \t]*(?:¥[ \t]*)?$/.test(before))continue;
   if(/[~〜][ \t]*(?:¥[ \t]*)?$/.test(before))continue;
   if(/^[ \t]*(?:\(?税込\)?[ \t]*)?(?:[~〜]|から|以上|以下|未満|[-–—][ \t]*(?:¥[ \t]*)?\d)/.test(after))continue;
   // A missing thousands separator must not turn "¥18 490円" into two
   // believable prices (18 and 490). Abstain rather than joining the digits.
   if(/^\d{3}$/.test(number)&&!token.includes('¥')&&/(?<![\d.,])\d{1,3}[ \t]+$/.test(before))continue;
   if(/^\d{1,3}$/.test(number)&&!token.includes('円')&&/^(?:[ \t]+\d{3})+[ \t]*(?:円|$|。)/.test(after))continue;
   if(/^\s*(?:pt|ポイント|%|mm|cm|kg|g|m\b|年|月|日|時|分|個|脚|台|点|倍|回)/i.test(after))continue;
   const marked=/¥|円/.test(token)||/^(?:円|\(税込\)円)$/.test(lines[i+1]??'')&&after.trim()==='';
   const labelled=label.test(before)||!before.trim()&&label.test(prev);
   const grouped=/^\d{1,3}(?:,\d{3})+$|^\d{1,3}(?:\.\d{3})+$/.test(number);
   // Grouped numbers without a currency sign are possible OCR mistakes.
   // Only accept a standalone line or a token separated by whitespace.
   const loose=grouped&&(!before.trim()||/\s$/.test(before))&&(!after.trim()||/^[\s。]/.test(after));
   const bare=priceOnly&&/^\d{1,9}$/.test(number)&&!before.trim()&&!after.trim();
   if(!marked&&!labelled&&!loose&&!bare)continue;
   if(!/^\d+$|^\d{1,3}(?:,\d{3})+$|^\d{1,3}(?:\.\d{3})+$/.test(number))continue;
   const amount=Number(number.replace(/[,.]/g,''));
   if(!Number.isSafeInteger(amount)||amount<=0||amount>1e9)continue;
   const uncertain=priceOnly||number.includes('.')||!marked&&!labelled;
   const hint={amount,uncertain,token:token.trim().slice(0,40)};
   if(!found.has(amount)||found.get(amount).uncertain&&!uncertain)found.set(amount,hint);
  }
 }
 return [...found.values()].sort((a,b)=>Number(a.uncertain)-Number(b.uncertain)).slice(0,12);
}
