import { pack, recordKey, safeUrl, canAdoptOfferBudget, includesPurchase } from './model.js';
import {offerBudget} from './offers.js';
import {contactExtraFields,faxLabels} from './contact-ocr-fields.js';
import { parseScreenshot, parseRetailProduct, intakePatch, offerCostKeys } from './screenshot-intake.js';
import {extraKinds,extraFields,extraData,validateExtra,extraPatch,newExtra} from './bulk-extra.js';

export const BULK_LIMIT = 20;
const norm = value => String(value ?? '').normalize('NFKC').trim();
const keyName = value => norm(value).replace(/\s+/g,'').toLowerCase();
const phonePattern = /(?<![\d+\-])(?:\+81[\s-]?(?:\(0\)[\s-]?)?\d{1,4}[\s-]\d{1,4}[\s-]\d{3,4}|0\d{1,4}[\s-]\d{1,4}[\s-]\d{3,4}|0\d{9,10})(?![\d-])/g;
const numbers = value => [...new Set((norm(value).match(phonePattern) ?? []).map(v=>v.replace(/\s+/g,'-')).filter(v=>{const digits=v.replace(/\D/g,'');return v.startsWith('+81')?digits.length>=11&&digits.length<=13:digits.length===10||digits.length===11;}))];
const phoneKey = value => {const s=norm(value);return s.startsWith('+81')?'0'+s.replace(/^\+81[\s-]*(?:\(0\))?/,'').replace(/\D/g,''):s.replace(/\D/g,'');};
const phoneKeys = value => numbers(value).map(phoneKey);
const unique = values => [...new Set(values.filter(Boolean))];
const contactStart = /^(連絡先名|会社名|窓口名|名称|管理会社|事業者名|担当窓口)(?:\s*[:：]\s*|\s+)(.+)$/i;
// A name label without a readable value still separates contact entries.
const emptyContactStart = /^(?:(?:連絡先名|会社名|窓口名|名称|事業者名|担当窓口)\s*[:：]?|管理会社\s*[:：])$/i;
const itemStart = /^(商品名|製品名|品名|商品タイトル)(?:\s*[:：]\s*|\s+)(.+)$/i;
const taskStart = /^(手続き名)(?:\s*[:：]\s*|\s+)(.+)$/i;
const measurementStart = /^(採寸箇所)(?:\s*[:：]\s*|\s+)(.+)$/i;
const deliveryStart = /^(配送品)(?:\s*[:：]\s*|\s+)(.+)$/i;
const guideStart = /^(生活情報名)(?:\s*[:：]\s*|\s+)(.+)$/i;
const nonPhoneNumberLabels=faxLabels+'|郵便番号|お客様番号|契約番号|受付番号|管理番号';
const labels = nonPhoneNumberLabels+'|配送品|生活情報名|配送日|日付|受取方法|受取条件|配送料|詳細|金額|手続き名|採寸箇所|固定の期限|期限|分類|時期|担当|窓口|場所|採寸結果|単位|測る時期|搬入・設置の確認事項|メモ|連絡先名|会社名|窓口名|名称|管理会社|事業者名|担当窓口|商品名|製品名|品名|商品タイトル|電話番号|電話|TEL|フリーダイヤル|受付時間|営業時間|対応時間|メールアドレス|メール|E-mail|Email|住所|所在地|定休日|担当者|備考|分類|参照|URL|ホームページ|メーカー|製造元|ブランド|型番|品番|型式|モデル|販売店|店舗名|ショップ|販売元|税込価格|販売価格|商品価格|税込金額|価格|送料|設置費|設置料|設置手数料|値引き|値引額|獲得ポイント|獲得予定ポイント|ポイント';
const labelLine = new RegExp('^(?:'+labels+')(?:\\s*[:：]|\\s+|$)','i');
const labelOnly = new RegExp('^(?:'+labels+')\\s*[:：]?$','i');
const inlineLabel = new RegExp('\\s+(?=(?:'+labels+')\\s*[:：])','gi');
const valuesOf = (lines, label) => unique(lines.flatMap(line=>{
  const match=new RegExp('^(?:'+label+')(?:\\s*[:：]\\s*|\\s+)(.+)$','i').exec(line);
  return match?[match[1].trim()]:[];
}));
const nameLike = line => line.length<=150 && /[^\d\s:：\-\/]/.test(line) && !labelLine.test(line)
  && !/https?:\/\/|@|〒|円|[¥￥]|\d{1,2}[:：]\d{2}|^\d{3}-\d{4}$|^(連絡先一覧|連絡先|お問い合わせ|各種窓口|緊急連絡先|電話番号一覧|商品一覧|一覧|連絡先リスト)$/.test(line);
const nonPhoneLine=new RegExp('^(?:'+nonPhoneNumberLabels+'|住所|所在地|メールアドレス|メール|E-mail|Email|URL|ホームページ|備考|メモ|価格|税込価格|型番|品番|商品名|製品名|品名|商品タイトル)(?:\\s|[:：(]|$)','i');
const phoneLine = line => !nonPhoneLine.test(line) && numbers(line).length>0;
const inlineNumberField=new RegExp('(?<=\\d)\\s+(?=(?:'+nonPhoneNumberLabels+')[ \t]+(?:\\+?\\d))','gi');

function splitLines(raw) {
  const spacedLabels=new RegExp('(?:'+labels.split('|').sort((a,b)=>b.length-a.length).map(label=>Array.from(label).join('[ ]?')).join('|')+')(?=\\s*[:：])','gi');
  const lines=raw.normalize('NFKC').split(/\r?\n/).flatMap(line=>line.trim()
    .replace(/((?:F[ \t]*A[ \t]*X|ファックス)(?:[ \t]*番[ \t]*号)?)\s*\(代表\)(?=\s*[:：]|\s*$)/gi,'$1')
    .replace(spacedLabels,match=>match.replaceAll(' ',''))
    .replace(/(?<=\d)[ \t]*[-‐‑‒–—−][ \t]*(?=\d)/g,'-')
    .split(inlineLabel).flatMap(part=>part.split(inlineNumberField))).map(s=>s.trim()).filter(Boolean);
  const joined=[];
  for(let i=0;i<lines.length;i++){
    if(labelOnly.test(lines[i])&&lines[i+1]&&!labelLine.test(lines[i+1])&&(!/^(連絡先名|会社名|窓口名|名称|管理会社|事業者名|担当窓口|商品名|製品名|品名|商品タイトル|手続き名|採寸箇所|配送品|生活情報名)\s*[:：]?$/i.test(lines[i])||!phoneLine(lines[i+1])))joined.push(lines[i].replace(/[:：]$/,'')+': '+lines[++i]);
    else joined.push(lines[i]);
  }
  return joined;
}
// Recognize an unlabelled household-product heading only with adjacent explicit
// model evidence. Do not guess from prices, advertising text or bare numbers.
const householdProduct=/(冷蔵庫|冷凍庫|洗濯機|電子レンジ|オーブンレンジ|炊飯器|掃除機|エアコン|空気清浄機|除湿機|加湿器|マットレス|照明器具|シーリングライト|食器洗い乾燥機|電気圧力鍋|自動調理鍋)/;
const explicitModel=/^(?:型番|品番|型式|モデル)(?:\s*[:：]\s*|\s+)([A-Z0-9][A-Z0-9._/-]{2,40})$/i;
const explicitBrand=/^(?:メーカー|製造元|ブランド)(?:\s*[:：]\s*|\s+)\S/;
function likelyProductHeading(line,next,after){
  if(!nameLike(line)||!householdProduct.test(line)||line.length>100||phoneLine(line)||/一覧|比較|ランキング|特集|おすすめ|選び方|送料|設置|在庫|店舗|売り場|買い替え|修理|説明書|問い合わせ/.test(line))return false;
  const model=explicitModel.exec(next)||(explicitBrand.test(next)?explicitModel.exec(after):null);
  return !!model&&/[A-Z]/i.test(model[1])&&/\d/.test(model[1]);
}
function contactData(name, lines) {
  const phone=unique(lines.filter(phoneLine).flatMap(numbers)).join(' / ');
  const explicitHours=valuesOf(lines,'受付時間|営業時間|対応時間');
  const hours=unique([...explicitHours,...(explicitHours.length?[]:lines.filter(line=>/^(?:平日|土日祝?|毎日)?\s*\d{1,2}:\d{2}\s*[-~〜～–ー]\s*\d{1,2}:\d{2}(?:\s*\(.*\))?$/.test(line)))]).join(' / ');
  return {name,phone,hours,...contactExtraFields(lines,valuesOf)};
}

// Split only on recognizable entity boundaries. Ambiguous lines remain available
// in the raw text and the evidence, never guessed into a different record.
export function parseBulkScreenshot(raw, mode='auto') {
  if(typeof raw!=='string'||raw.length>20000)throw Error('認識テキストは20,000文字までです。');
  if(!['auto','contacts','items',...extraKinds].includes(mode))throw Error('読み取り対象が不正です。');
  // Retail detail pages and explicit set signs are parsed before generic splitting.
  // Mixed explicitly labelled records retain the usual independent block handling.
  if(['auto','items'].includes(mode)&&!raw.normalize('NFKC').split(/\r?\n/).some(line=>/^(?:連絡先名|会社名|窓口名|手続き名|採寸箇所|配送品|生活情報名|商品名|製品名|品名|商品タイトル)\s*[:：]/.test(line.trim()))){
    const retail=parseRetailProduct(raw);
    if(retail)return {candidates:[{kind:'items',data:retail,evidence:raw}],unassigned:[]};
  }
  const lines=splitLines(raw);
  const blocks=[],unassigned=[];
  let current=null;
  const finish=()=>{if(current){blocks.push(current);current=null;}};
  function start(kind,name,line){finish();current={kind,name:norm(name),lines:[line]};}
  for(let i=0;i<lines.length;i++){
    const line=lines[i],next=lines[i+1]??'';
    const item=itemStart.exec(line),contact=contactStart.exec(line),task=taskStart.exec(line),measurement=measurementStart.exec(line),delivery=deliveryStart.exec(line),guide=guideStart.exec(line);
    if(delivery){start('delivery',delivery[2],line);continue;}
    if(guide){start('guides',guide[2],line);continue;}
    if(task){start('tasks',task[2],line);continue;}
    if(measurement){start('measurements',measurement[2],line);continue;}
    if(item){start('items',item[2],line);continue;}
    if(contact){
      const value=contact[2],phoneAt=phoneLine(value)?value.search(phonePattern):-1;
      const heading=(phoneAt>=0?value.slice(0,phoneAt):value).replace(/(?:TEL|電話番号|電話)\s*[:：]?\s*$/i,'').trim();
      if(heading){start('contacts',heading,line);continue;}
      if(contact[1]==='管理会社'){start('contacts',contact[1],line);continue;}
    }
    // Within an explicitly labelled task or measurement, only explicit entity boundaries split records.
    if(current&&extraKinds.includes(current.kind)){current.lines.push(line);continue;}
    if(emptyContactStart.test(line)){start('contacts','',line);continue;}
    if(mode!=='contacts'&&(!current||current.kind==='items'||current.kind==='contacts')&&likelyProductHeading(line,next,lines[i+2]??'')){start('items',line,line);continue;}
    if(mode!=='items'&&/^(管理会社|管理窓口|電気|ガス|水道|インターネット|緊急窓口)$/.test(line)&&phoneLine(next)){start('contacts',line,line);continue;}
    if(current?.kind==='contacts'&&!current.name){current.lines.push(line);continue;}
    const inline=phoneLine(line)?numbers(line)[0]:'';
    if(inline&&!labelLine.test(line)){
      const first=line.search(phonePattern);
      const prefix=line.slice(0,first).replace(/(?:TEL|電話番号|電話|フリーダイヤル)\s*[:：]?\s*$/i,'').replace(/[\s:：|・]+$/,'').trim();
      if(first>0&&nameLike(prefix)){start('contacts',prefix,line);continue;}
    }
    if(mode!=='items'&&nameLike(line)&&!phoneLine(line)&&phoneLine(next)&&(!current||current.kind==='contacts'||/^(TEL|電話番号|電話|フリーダイヤル)(?:\s|[:：])/i.test(next))){
      start('contacts',line,line);continue;
    }
    if(current){current.lines.push(line);continue;}
    unassigned.push(line);
  }
  finish();
  const candidates=[];
  for(const block of blocks){
    if(mode!=='auto'&&block.kind!==mode){unassigned.push(...block.lines);continue;}
    let data;
    if(block.kind==='contacts')data=contactData(block.name,block.lines);
    else if(extraKinds.includes(block.kind))data=extraData(block.kind,block.name,label=>valuesOf(block.lines,label));
    else {
      const parsed=parseScreenshot('items',block.lines.join('\n'));
      data={name:block.name,manufacturer:parsed.manufacturer||'',product:parsed.product||block.name,store:parsed.store||'',...(parsed.notes?{notes:parsed.notes}:{}),price:parsed.price??null,...Object.fromEntries(offerCostKeys.map(key=>[key,parsed[key]??null]))};
    }
    if(!data.name||data.name.length>300){unassigned.push(...block.lines);continue;}
    // A contact title alone is not enough to infer a contact record.
    if(block.kind==='contacts'&&!['phone','hours','url','notes','reference'].some(k=>data[k])){unassigned.push(...block.lines);continue;}
    candidates.push({kind:block.kind,data,evidence:block.lines.join('\n')});
  }
  if(candidates.length>BULK_LIMIT)throw Error('一度に確認できる候補は20件までです。画像または認識テキストを分けてください。');
  return {candidates,unassigned};
}

const contactFields=['name','category','phone','hours','reference','url','notes'];
const itemFields=['name','category','manufacturer','product','store','price',...offerCostKeys,'notes'];
function manualAmount(raw,points){
  if(raw==null)return null;
  if(typeof raw==='number')return raw;
  if(typeof raw!=='string')return NaN;
  let text=raw.normalize('NFKC').trim();
  if(!text)return null;
  if(points)text=text.replace(/\s*(?:pt|ポイント)$/i,'');
  else if(text.startsWith('¥'))text=text.slice(1).trimStart();
  else text=text.replace(/\s*円$/,'');
  // Do not interpret scientific notation or an ambiguous punctuation sequence.
  if(!/^(?:\d+|\d{1,3}(?:,\d{3})+)$/.test(text))return NaN;
  return Number(text.replaceAll(',',''));
}
export function cleanBulkCandidate(candidate) {
  if(!candidate||!['contacts','items',...extraKinds].includes(candidate.kind))throw Error('候補の分類が不正です。');
  const data={};
  for(const key of candidate.kind==='contacts'?contactFields:candidate.kind==='items'?itemFields:extraFields[candidate.kind]){
    if(key==='price'||candidate.kind==='items'&&offerCostKeys.includes(key)){
      const raw=candidate.data?.[key];
      const n=manualAmount(raw,key==='points');
      if(n!==null&&(!Number.isSafeInteger(n)||n<0||n>1_000_000_000))throw Error('金額・ポイントは0以上の整数で入力してください。');
      data[key]=n;
    }else{
      const s=norm(candidate.data?.[key]);
      if(s.length>(['notes','detail','impact'].includes(key)?3000:300))throw Error('候補の入力文字数が長すぎます。');
      data[key]=s;
    }
  }
  if(!data.name)throw Error('名前を入力してください。');
  if(data.url&&!safeUrl(data.url))throw Error('URLを確認してください。');
  if(candidate.kind==='contacts'&&!['phone','hours','url','notes','reference'].some(k=>data[k]))throw Error('連絡先の情報を1つ以上入力してください。');
  if(candidate.kind==='contacts'&&data.phone&&numbers(data.phone).length===0)throw Error('電話番号を確認してください。');
  if(candidate.kind==='items'&&!data.product){
    if(candidate.manualItem===true)data.product=data.name;
    else throw Error('商品名・型番を入力してください。');
  }
  if(extraKinds.includes(candidate.kind))validateExtra(candidate.kind,data);
  return data;
}

const matchesPhone=(a,b)=>phoneKeys(a).some(n=>phoneKeys(b).includes(n));
const valuesEqual=(key,a,b)=>key==='phone'?phoneKeys(a).length>0&&phoneKeys(a).length===phoneKeys(b).length&&phoneKeys(a).every(n=>phoneKeys(b).includes(n)):keyName(a)===keyName(b);
// Unplanned items are eligible only when they already have comparison offers.
// This includes the candidate-only records created by the OCR flow itself.
export function canAttachOffer(row){
 return row?.kind==='items'&&!row.deleted&&canAdoptOfferBudget(row.data)&&(includesPurchase(row.data)||Array.isArray(row.data.offers)&&row.data.offers.length>0);
}
// Match complete, explicitly labelled product codes (including all set components).
// Numeric codes are store-specific unless explicitly labelled JAN. Never match
// individual component codes, dimensions, or prices as a product identity.
function productCodes(data){
 const lines=norm(data?.notes).split(/\r?\n/);
 return unique(lines.flatMap(line=>{
  const m=/^(商品コード|商品番号|JANコード)\s*:\s*(\d{8,14}(?:-\d{8,14})*)$/i.exec(line.trim());
  if(!m)return [];
  const jan=m[1].toUpperCase()==='JANコード';
  if(jan&&!/^(?:\d{8}|\d{13})$/.test(m[2]))return [];
  const scope=jan?'jan':keyName(data.store);
  return scope?[scope+':'+m[2]]:[];
 }));
}
function exactModel(data){
 const model=norm(data?.product).toUpperCase();
 return /^[A-Z0-9][A-Z0-9._/-]{3,39}$/.test(model)&&/[A-Z]/.test(model)&&/\d/.test(model)?model:'';
}
export function purchaseMatchReason(row,data){
 if(!data||typeof data!=='object')return '';
 const sources=[row.data,...(Array.isArray(row.data.offers)?row.data.offers:[])];
 const codes=productCodes(data);
 if(codes.length&&sources.some(source=>productCodes(source).some(code=>codes.includes(code))))return '商品コード一致';
 const model=exactModel(data);
 if(model&&sources.some(source=>exactModel(source)===model&&(!keyName(data.manufacturer)||!keyName(source.manufacturer)||keyName(data.manufacturer)===keyName(source.manufacturer))))return '型番一致';
 return '';
}
export function purchaseTargetChoices(rows,input){
 const data=typeof input==='string'?{name:input}:input??{};
 const key=keyName(data.name);
 return rows.filter(canAttachOffer).map(row=>{
  const reason=purchaseMatchReason(row,data);
  const n=keyName(row.data.name);
  const score=reason==='商品コード一致'?0:reason==='型番一致'?1:n&&key===n?2:n&&key&&(n.includes(key)||key.includes(n))?3:4;
  return {row,reason,score};
 }).sort((a,b)=>a.score-b.score||String(a.row.data.name).localeCompare(String(b.row.data.name),'ja'));
}
export function purchaseTargets(rows,input){
 return purchaseTargetChoices(rows,input).map(({row})=>row);
}
// Offer explicit live targets for conflicts without bypassing the save guard.
export function purchaseConflictTargets(rows,data){
 if(!data||!keyName(data.name))return [];
 const name=keyName(data.name);
 return purchaseTargetChoices(rows,data).filter(({row,reason})=>keyName(row.data.name)===name||reason==='商品コード一致').map(({row})=>row);
}
export function previewBulk(candidates, rows) {
  const results=candidates.map((candidate,index)=>{
    const result={index,kind:candidate.kind,candidate};
    let data;
    try{data=cleanBulkCandidate(candidate);}catch(e){return {...result,blocked:e.message};}
    const sameName=rows.filter(r=>r.kind===candidate.kind&&keyName(candidate.kind==='delivery'?r.data.target:extraKinds.includes(candidate.kind)?r.data.title:r.data.name)===keyName(data.name));
    const samePhone=candidate.kind==='contacts'?rows.filter(r=>r.kind==='contacts'&&data.phone&&matchesPhone(data.phone,r.data.phone)):[];
    const explicit=candidate.kind==='items'&&typeof candidate.targetKey==='string'&&candidate.targetKey!=='';
    const target=explicit?rows.find(r=>r.key===candidate.targetKey&&r.kind==='items'):null;
    if(explicit&&!target)return {...result,blocked:'選んだ登録先が見つかりません。登録先を選び直してください。'};
    if(candidate.kind==='items'&&!explicit){
      const codeMatches=rows.filter(r=>r.kind==='items'&&purchaseMatchReason(r,data)==='商品コード一致');
      if(codeMatches.some(r=>!sameName.some(n=>n.key===r.key)))return {...result,data,blocked:'商品コードが一致する別名の品目があります。登録先を選択してください。'};
    }
    const matches=explicit?[target]:[...new Map([...sameName,...samePhone].map(r=>[r.key,r])).values()];
    if(matches.length>1||matches.some(r=>r.deleted)){
      if(candidate.kind==='items'&&!explicit){
        const live=matches.filter(r=>!r.deleted),trash=matches.length-live.length;
        const targets=purchaseConflictTargets(rows,data);
        return {...result,data,conflict:{live:live.length,trash,targetKeys:targets.map(r=>r.key)},blocked:targets.length?'同名の品目やゴミ箱に一致しました。下の登録先を選んでください。':trash&&!live.length?'ゴミ箱に同名の品目があります。復元するか、別の登録先を明示してください。':'一致する品目は購入済み・対象外などで登録できません。別の登録先を確認してください。'};
      }
      return {...result,blocked:'複数の登録先またはゴミ箱に一致。個別に確認してください。'};
    }
    const row=matches[0];
    if(row&&candidate.kind==='contacts'&&sameName.length===0)return {...result,blocked:'同じ電話番号の別名の連絡先があります。名前を確認してください。'};
    if(extraKinds.includes(candidate.kind)){
      if(candidate.kind==='measurements'&&row&&norm(row.data.area)&&data.area&&keyName(row.data.area)!==keyName(data.area))return {...result,row,blocked:'同名の採寸で場所が異なります。個別に確認してください。'};
      return {...result,row,data,...extraPatch(candidate.kind,data,row)};
    }
    if(candidate.kind==='contacts'){
      const patch={},kept=[],differences=[];
      for(const key of contactFields){
        if(key==='name'||!data[key])continue;
        const before=row?.data[key]??'';
        if(!row||!norm(before)){patch[key]=data[key];continue;}
        if(valuesEqual(key,before,data[key]))continue;
        // Preserve free-form notes, appending only lines not already present.
        const after=key==='notes'
          ? [before,...data[key].split('\n').filter(line=>!String(before).split('\n').some(old=>keyName(old)===keyName(line)))].join('\n')
          : data[key];
        if(after===before)continue;
        const apply=candidate.keepFields?.includes(key)!==true;
        differences.push({key,before,after,apply});
        if(apply)patch[key]=after;else kept.push(key);
      }
      if(row&&!Object.keys(patch).length)return {...result,row,data,patch,kept,differences,blocked:differences.length?'変更を選択していません':'登録済み'};
      return {...result,row,data,patch,kept,differences,action:row?(differences.some(d=>d.apply)?'update':'fill'):'create'};
    }
    if(row&&!canAttachOffer(row))return {...result,row,blocked:'確定・所有・購入済み、または対象外の商品を保護'};
    const patch=intakePatch('items',row?.data??{},data,'bulk-offer-'+index);
    // Attaching a different title must not rename or reclassify an existing item.
    if(row){delete patch.name;delete patch.category;}
    if(!patch.offers?.length)return {...result,row,blocked:'登録済みの購入候補、または候補数上限'};
    const estimate=candidate.adoptBudget===true?offerBudget(data):null;
    if(candidate.adoptBudget===true&&!estimate)return {...result,row,data,blocked:'仮予算に採用する金額を確認してください。'};
    // Explicit purchase membership is independent of the candidate price, and only
    // applies to new items. Existing item membership is preserved unless the
    // existing explicit budget adoption action is used.
    if(!row&&typeof candidate.purchasePlanned==='boolean'){
      if(candidate.purchasePlanned===false&&estimate)return {...result,row,data,blocked:'比較候補のみと仮予算への採用は同時に選択できません。'};
      patch.purchasePlanned=candidate.purchasePlanned;
    }
    if(estimate){patch.estimatedPrice=estimate.amount;patch.purchasePlanned=true;}
    return {...result,row,data,patch,kept:[],action:row?(patch.offers.length===(row.data.offers?.length??0)?'supplement':'offer'):'create'};
  });
  // Distinct offers for the same purchase item may be saved together. Other
  // duplicate record updates remain blocked, as do duplicate offers.
  const groups=new Map();
  for(const p of results){if(p.blocked)continue;const key=bulkTargetKey(p);groups.set(key,[...(groups.get(key)??[]),p]);}
  const blocked=new Set();
  for(const group of groups.values()){
    if(group.length<2)continue;
    let valid=group.every(p=>p.kind==='items');
    if(valid){
      const categories=new Set(group.map(p=>keyName(p.data.category)).filter(Boolean));
      if(!group[0].row&&categories.size>1)valid=false;
      let offers=group[0].row?.data.offers??[];
      for(const p of group){
        const patch=intakePatch('items',{offers},p.data,'bulk-offer-'+p.index);
        if(!patch.offers){valid=false;break;}
        offers=patch.offers;
      }
    }
    if(!valid)for(const p of group)blocked.add(p.index);
  }
  return results.map(p=>{
    if(p.blocked)return p;
    if(blocked.has(p.index)||p.kind==='contacts'&&p.data.phone&&results.some(q=>q.index!==p.index&&!q.blocked&&q.kind==='contacts'&&matchesPhone(q.data.phone,p.data.phone)))return {...p,blocked:'同じ登録先・電話番号・購入候補の重複、または候補数上限です。候補を整理してください。'};
    return p;
  });
}

const bulkTargetKey=p=>p.row?.key??p.kind+':'+keyName(p.data.name);
// Only advance the comparison baseline for the writes this batch confirmed.
// A snapshot that arrived during the write may include another member's edits.
export function savedBulkBaseline(rows,changes){
  const byKey=new Map(rows.map(row=>[row.key,row]));
  for(const {record,revision} of changes){
    const key=recordKey(record.kind,record.data.id),before=byKey.get(key);
    const deleted=record.deleted??false;
    // The store does not increment the revision if the serialized data is unchanged.
    if(before&&deleted===(before.deleted??false)&&JSON.stringify(before.data)===JSON.stringify(record.data))continue;
    byKey.set(key,{key,kind:record.kind,data:record.data,deleted,revision:revision+1});
  }
  return [...byKey.values()];
}

export function bulkSignature(plan) {
  return JSON.stringify(plan.map(p=>[p.index,p.blocked??'',p.row?.key??'',p.row?.revision??0,p.action??'',p.conflict??null,p.data??{},p.patch??{},p.kept??[],p.differences??[]]));
}
async function hashedId(kind,name){
  const digest=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(kind+':'+keyName(name)));
  return 'ocr-'+Array.from(new Uint8Array(digest)).map(b=>b.toString(16).padStart(2,'0')).join('');
}
export async function bulkChanges(plan, selected) {
  if(!Array.isArray(selected)||!selected.length||selected.length>BULK_LIMIT||new Set(selected).size!==selected.length)throw Error('登録する候補を選択してください。');
  const chosen=plan.filter(p=>selected.includes(p.index));
  if(chosen.length!==selected.length||chosen.some(p=>p.blocked||!p.action))throw Error('登録対象を確認してください。');
  const changes=[];
  const grouped=new Map();
  for(const p of chosen){const key=bulkTargetKey(p);grouped.set(key,[...(grouped.get(key)??[]),p]);}
  for(const group of grouped.values()){
    const p=group[0];
    if(group.length>1&&group.some(q=>q.kind!=='items'))throw Error('重複する登録先があります。');
    const estimates=group.filter(q=>q.kind==='items'&&Object.hasOwn(q.patch,'estimatedPrice'));
    if(estimates.length>1)throw Error('同じ品目の仮予算に採用する購入候補は1件にしてください。');
    let next;
    if(p.row)next={...p.row.data,...p.patch};
    else {
      const id=await hashedId(p.kind,p.data.name);
      next=extraKinds.includes(p.kind)?newExtra(p.kind,id,p.data,p.patch):p.kind==='contacts'?{id,name:p.data.name,...p.patch,checked:false}:{id,name:p.data.name,...(p.data.category?{category:p.data.category}:{}),offers:p.patch.offers,qty:1,status:'検討中',purchasePlanned:false,owned:false,completed:false,actualPrice:null};
    }
    if(p.kind==='items'&&group.length>1){
      if(!p.row){
        const categories=[...new Set(group.map(q=>q.data.category).filter(Boolean))];
        if(new Set(categories.map(keyName)).size>1)throw Error('分類が一致しません。');
        if(categories.length)next.category=categories[0];
      }
      let offers=p.row?.data.offers??[];
      for(const q of group){
        const patch=intakePatch('items',{offers},q.data,'bulk-offer-'+q.index);
        if(!patch.offers)throw Error('購入候補の重複または上限を確認してください。');
        offers=patch.offers;
      }
      next.offers=offers;
    }
    if(p.kind==='items'&&!p.row){
      const choices=new Set(group.flatMap(q=>typeof q.patch.purchasePlanned==='boolean'?[q.patch.purchasePlanned]:[]));
      if(choices.size>1)throw Error('同じ品目の購入対象の選択が一致しません。');
      if(choices.size)next.purchasePlanned=[...choices][0];
    }
    if(estimates.length){next.estimatedPrice=estimates[0].patch.estimatedPrice;next.purchasePlanned=true;}
    // Stable offer IDs avoid collisions with offers added by earlier imports.
    if(p.kind==='items'&&Array.isArray(next.offers)){
      const old=p.row?.data.offers??[];
      next.offers=next.offers.map((o,index)=>index<old.length?o:{...o,id:crypto.randomUUID()});
    }
    const record={kind:p.kind,data:next};
    pack(record);
    changes.push({record,revision:p.row?.revision??0});
  }
  if(new Set(changes.map(c=>recordKey(c.record.kind,c.record.data.id))).size!==changes.length)throw Error('重複する登録先があります。');
  return changes;
}
