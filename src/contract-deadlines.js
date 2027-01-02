import {validDay,recordKey} from './model.js';

export const contractKinds=[['insurance','保険'],['contract','契約'],['warranty','保証']];
export const emptyContract=()=>({kind:'',endDate:'',cancelBy:'',itemId:''});
const supported=new Set(contractKinds.map(([id])=>id));
const invalid=()=>Error('保険・契約・保証の分類と期限を確認してください。');
const date=value=>typeof value==='string'&&(value===''||validDay(value));
export function validateContractInfo(value){
 if(!value||Array.isArray(value)||Object.keys(value).length!==4||!supported.has(value.kind)||!date(value.endDate)||!date(value.cancelBy)||typeof value.itemId!=='string'||value.itemId.length>400||value.itemId!==value.itemId.trim()||value.kind==='warranty'&&value.cancelBy||value.kind!=='warranty'&&value.itemId)throw invalid();
 if(value.cancelBy&&value.endDate&&value.cancelBy>value.endDate)throw Error('解約申出期限は満了日以前に設定してください。');
 return {kind:value.kind,endDate:value.endDate,cancelBy:value.cancelBy,itemId:value.itemId};
}
export function readContractInfo(data){
 if(!Object.hasOwn(data??{},'contractInfo'))return {value:emptyContract(),invalid:false};
 try{return {value:validateContractInfo(data.contractInfo),invalid:false}}catch{return {value:emptyContract(),invalid:true}}
}
export function applyContractInfo(data,value){
 const next={...data};
 if(value.kind===''){
  if(value.endDate||value.cancelBy||value.itemId)throw invalid();
  delete next.contractInfo;
 }else next.contractInfo=validateContractInfo(value);
 return next;
}
export function contractDeadlineRows(rows){
 const items=new Map(),duplicateItems=new Set(),guideKeys=new Set(),duplicateGuides=new Set();
 for(const r of rows){if(r?.deleted)continue;if(r?.kind==='items'){const id=r.data?.id;if(typeof id!=='string'||!id)continue;if(items.has(id))duplicateItems.add(id);else items.set(id,r)}else if(r?.kind==='guides'){if(guideKeys.has(r.key))duplicateGuides.add(r.key);else guideKeys.add(r.key)}}
 for(const id of duplicateItems)items.delete(id);
 const entries=[],invalidRows=[];
 for(const row of rows){
  if(row.kind!=='guides'||row.deleted)continue;
  const {value,invalid}=readContractInfo(row.data);
  if(invalid){invalidRows.push(row);continue}
  if(!value.kind)continue;
  try{if(duplicateGuides.has(row.key)||row.key!==recordKey('guides',row.data.id))throw Error('契約の参照先を確認してください。')}catch{invalidRows.push(row);continue}
  const item=value.itemId?items.get(value.itemId):undefined;
  const endLabel=value.kind==='insurance'?'保険満了日':value.kind==='warranty'?'保証終了日':'契約満了日';
  const base={row,kind:value.kind,item,itemMissing:Boolean(value.itemId&&!item)};
  entries.push({...base,key:row.key+':end',label:endLabel,day:value.endDate});
  if(value.cancelBy)entries.push({...base,key:row.key+':cancel',label:'解約申出期限',day:value.cancelBy});
 }
 entries.sort((a,b)=>Number(!a.day)-Number(!b.day)||a.day.localeCompare(b.day)||a.key.localeCompare(b.key));
 return {entries,invalidRows};
}

// Guides that look like contracts but carry no explicit contractInfo yet.
// They are only surfaced as candidates in the canonical deadline list; no
// deadline is inferred and the original memo/fixed-cost record is untouched.
const candidatePattern=/保険|契約|保証|固定費|サブスク|更新/;
export function contractCandidates(rows){
 const seen=new Set(),out=[];
 for(const row of rows){
  if(row?.kind!=='guides'||row.deleted||seen.has(row.key))continue;
  seen.add(row.key);
  const {value,invalid}=readContractInfo(row.data);
  if(invalid||value.kind)continue;
  if(candidatePattern.test(String(row.data?.topic??''))||candidatePattern.test(String(row.data?.title??'')))out.push(row);
 }
 return out;
}
// A suggestion is only a draft for an explicitly opened deadline candidate.
 // Never infer a date, use details/amount, or override an existing classification.
export function suggestedContractKind(data){
 const {value,invalid}=readContractInfo(data);
 if(invalid||value.kind)return '';
 const title=String(data?.title??'').trim(),topic=String(data?.topic??'').trim();
 const specific=[['insurance',/保険/],['warranty',/保証/]].filter(([,pattern])=>pattern.test(title));
 if(specific.length>1)return '';
 if(specific.length===1){
  const kind=specific[0][0];
  if(kind==='insurance'&&topic==='保証'||kind==='warranty'&&topic==='保険')return '';
  return kind;
 }
 if(topic==='保険')return 'insurance';
 if(topic==='保証')return 'warranty';
 if(/契約|サブスク/.test(title)||topic==='契約'||topic==='サブスク')return 'contract';
 return '';
}
// Earliest dated deadline (overdue first), for cross-references from the memo
// and fixed-cost screens back to this canonical list.
export function nearestContractDeadline(rows){
 return contractDeadlineRows(rows).entries.find(e=>e.day)??null;
}
