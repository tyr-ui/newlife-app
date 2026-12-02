// Deliberately conservative OCR parsing. All results are suggestions, never payments.
const bounded=(value,max=200)=>value?.trim().slice(0,max)||'';
export function parseScreenshot(kind,raw) {
  if(!['contacts','items'].includes(kind)||typeof raw!=='string'||raw.length>20000)return {};
  const lines=raw.normalize('NFKC').split(/\r?\n/).map(line=>line.trim()).filter(Boolean);
  const find=(labels)=>{
    const matches=lines.flatMap((line,index)=>{
      const match=new RegExp('^(?:'+labels+')(?:\\s*[:：]\\s*|\\s+)(.+)$','i').exec(line);
      if(match)return [bounded(match[1])];
      if(new RegExp('^(?:'+labels+')\\s*[:：]?$','i').test(line)&&lines[index+1]&&!/[:：]/.test(lines[index+1]))return [bounded(lines[index+1])];
      return [];
    });
    const unique=[...new Set(matches.filter(Boolean))];
    return unique.length===1?unique[0]:'';
  };
  if(kind==='contacts'){
    const candidates=[...new Set(lines.flatMap(line=>line.match(/(?:\+81[- ]?)?0\d{1,4}[- ]\d{1,4}[- ]\d{3,4}\b/g)||[]).map(s=>s.replaceAll(' ','-')))];
    const phone=find('電話番号|電話|TEL')|| (candidates.length===1?candidates[0]:'');
    const name=find('連絡先名|会社名|店舗名|窓口|名称')||bounded(lines.find(line=>/(株式会社|有限会社|管理会社|管理センター|サービスセンター)/.test(line)&&!/電話|TEL|受付|https?:/i.test(line)));
    return {name,phone,hours:find('受付時間|営業時間|対応時間')};
  }
  const name=find('商品名|製品名|品名');
  const manufacturer=find('メーカー|製造元|ブランド');
  const model=find('型番|品番|モデル');
  const priceCandidates=[...new Set(lines.flatMap(line=>{
    if(/送料|ポイント|割引|値引|クーポン|税抜|月々|分割|通常価格|参考価格/.test(line))return [];
    const m=/^(?:(?:税込価格|販売価格|商品価格|価格)\s*[:：]?\s*)?(?:[¥￥]\s*([\d,]+)|([\d,]+)\s*円)(?:\s*\(?税込\)?)?$/.exec(line);
    if(!m)return [];
    const n=Number((m[1]||m[2]).replaceAll(',',''));
    return Number.isSafeInteger(n)&&n>=0&&n<=1_000_000_000?[n]:[];
  }))];
  return {name,manufacturer,product:model||name||bounded(lines.find(line=>/^[A-Z][A-Z0-9-]{3,40}$/i.test(line)&&/\d/.test(line))),store:find('販売店|店舗名|ショップ|販売元'),price:priceCandidates.length===1?priceCandidates[0]:null};
}
export function intakePatch(kind,values,parsed,id) {
  const patch={};
  if(kind==='contacts'){
    for(const key of ['name','phone','hours'])if(!String(values[key]??'').trim()&&parsed[key])patch[key]=parsed[key];
  }else if(kind==='items'){
    if(!String(values.name??'').trim()&&parsed.name)patch.name=parsed.name;
    const offers=Array.isArray(values.offers)?values.offers:[];
    if(parsed.product&&offers.length<20){
      const normalized=s=>String(s??'').normalize('NFKC').trim().toLowerCase();
      const existing=offers.some(o=>normalized(o.product)===normalized(parsed.product)&&normalized(o.manufacturer)===normalized(parsed.manufacturer)&&normalized(o.store)===normalized(parsed.store)&& (o.price??null)===(parsed.price??null));
      if(!existing)patch.offers=[...offers,{id,product:parsed.product,manufacturer:parsed.manufacturer||'',store:parsed.store||'',price:parsed.price??null}];
    }
  }
  return patch;
}
