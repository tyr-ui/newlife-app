// Private user-supplied purchase plan, no bundled personal data.
import {hasActual,ownsItem,includesPurchase,pack,safeUrl,recordKey,sizeOf} from './model.js';
import {validateOffers} from './offers.js';
const obj=v=>v!==null&&typeof v==='object'&&!Array.isArray(v);
const str=(s,max=3000)=>typeof s==='string'&&s.length<=max;
const keys=(o,names)=>obj(o)&&Object.keys(o).length===names.length&&names.every(k=>Object.hasOwn(o,k));
const key=s=>String(s??'').normalize('NFKC').replace(/\s/g,'').toLowerCase();
const intents=['planned','hold','skip','owned'];
const pending=new Set(['','未検討','検討中','比較中','寸法待ち','採寸待ち','購入予定','保留','所有確認待ち','設備確認待ち','見送り','不要','skipped']);
const evidence=d=>Object.entries(d).some(([k,v])=>/receipt|purchaseHistory|paymentHistory|orderHistory|invoice|領収書|購入履歴|支払履歴/i.test(k)&&v!=null&&v!==false&&v!==''&&(!Array.isArray(v)||v.length>0));
const protect=d=>hasActual(d)||d.actualPriceRecorded===true||ownsItem(d)||d.completed===true||!pending.has(d.status??'')||/持参|持っていく/.test(String(d.delivery??''))||evidence(d);
const append=(old,value)=>!value?old??'':!old?value:String(old).includes(value)?old:old+'\n'+value;
const money=v=>v===null||Number.isSafeInteger(v)&&v>=0&&v<=1_000_000_000;
const itemKeys=['id','name','category','aliases','intent','existingOnly','guardDelivery','reason','next'];
const nextKeys=['product','store','url','qty','estimatedPrice','offers','notes','check','phase'];
export function parseReplacementPlan(root){
 if(!keys(root,['format','items'])||root.format!=='newlife-purchase-review-v2'||!Array.isArray(root.items)||!root.items.length||root.items.length>240)throw Error('総合購入計画は240件以内です。');
 const ids=new Set(),names=new Set();
 for(const p of root.items){
  if(!keys(p,itemKeys)||!str(p.id,120)||!p.id||ids.has(p.id)||!str(p.name,300)||!key(p.name)||!str(p.category,100)||!p.category.trim()||!Array.isArray(p.aliases)||p.aliases.length>15||!p.aliases.every(a=>str(a,100)&&key(a))||!intents.includes(p.intent)||typeof p.existingOnly!=='boolean'||typeof p.guardDelivery!=='boolean'||!str(p.reason))throw Error('総合購入計画の品目・形式を確認してください。');
  recordKey('items',p.id);ids.add(p.id);
  for(const n of new Set([p.name,...p.aliases].map(key))){if(names.has(n))throw Error('提案内で品目名・別名が重複しています。');names.add(n)}
  const v=p.next;
  if(!keys(v,nextKeys)||!['product','store','url','notes','check','phase'].every(k=>str(v[k]))||v.url&&!safeUrl(v.url)||!(v.qty===null||Number.isSafeInteger(v.qty)&&v.qty>0&&v.qty<=10000)||!money(v.estimatedPrice))throw Error('数量・金額・URL・提案項目を確認してください。');
  validateOffers(v.offers);
 }
 return root;
}
const namesFor=p=>new Set([p.name,...p.aliases].map(key));
const resembles=(names,value)=>[...names].some(n=>n.length>=4&&value.length>=4&&(value.includes(n)||n.includes(value)));
const plannedPrice=d=>d&&includesPurchase(d)?Number(d.estimatedPrice)||0:0;
export function replacementPreview(rows,plan){
 const all=rows.filter(r=>r.kind==='items'),active=all.filter(r=>!r.deleted);
 const exactMap=new Map();
 for(const row of all){const n=key(row.data.name);if(!exactMap.has(n))exactMap.set(n,[]);exactMap.get(n).push(row)}
 const matches=plan.items.map(p=>{const names=namesFor(p);return {p,names,exact:[...new Set([...names].flatMap(n=>exactMap.get(n)??[]))]}});
 const claimed=new Map();for(const {exact} of matches)for(const row of exact)claimed.set(row.key,(claimed.get(row.key)??0)+1);
 return matches.map(({p,names,exact})=>{
  const existing=exact.filter(r=>!r.deleted),row=existing.length===1?existing[0]:undefined;
  const proposed={id:p.id,name:p.name,reason:p.reason,next:p.next,intent:p.intent,row,addition:!row};
  const block=blocked=>({...proposed,blocked});
  if(existing.length>1||exact.length>1||row&&claimed.get(row.key)>1)return block('同名・別名の候補が複数あります。重複を整理してから再確認してください。');
  if(!row&&exact.length)return block('ゴミ箱に同名品目があります。復元の要否を確認してください。');
  if(row&&protect(row.data))return block('所有・持参・購入済み・実額・購入履歴等を保護');
  if(!row&&all.some(r=>r.data.id===p.id))return block('同じIDの別品目が存在します。');
  if(!row){const similar=active.filter(r=>!claimed.has(r.key)&&resembles(names,key(r.data.name)));if(similar.length)return block('名称の似た既存品目：'+similar.slice(0,5).map(r=>r.data.name).join('、')+'。既存品目を確認してください。')}
  if(!row&&(p.existingOnly||p.intent==='skip'))return block('見送り対象の既存品目なし');
  if(p.guardDelivery&&(rows.some(r=>r.kind==='delivery'&&!r.deleted&&Number(r.data.cost)>0)||active.some(r=>r.key!==row?.key&&Array.isArray(r.data.offers)&&r.data.offers.some(o=>Number(o.shipping)>0||Number(o.fees)>0))))return block('既存の配送・設置費があるため、二重計上の有無を確認してください。');
  const data=row?{...row.data}:{id:p.id,name:p.name,category:p.category,actualPrice:null,actualPriceRecorded:false,completed:false,owned:false};
  const v=p.next;
  if(p.intent!=='skip'){
   if(v.product){if(data.product!==v.product)data.manufacturer='';data.product=v.product;data.offers=v.offers;data.candidates=[]}
   if(v.store)data.store=v.store;
   if(v.url||v.product)data.url=v.url;
   if(v.qty!==null)data.qty=v.qty;
   if(v.estimatedPrice!==null)data.estimatedPrice=v.estimatedPrice;
   if(v.phase)data.phase=v.phase;
   data.check=append(data.check,v.check);
  }
  data.notes=append(data.notes,v.notes);
  data.status=p.intent==='skip'?'見送り':p.intent==='owned'?'所有':'検討中';
  data.purchasePlanned=p.intent==='planned';if(p.intent==='owned')data.owned=true;
  if(row&&JSON.stringify(data)===JSON.stringify(row.data))return block('変更なし');
  const record={kind:'items',data};try{pack(record)}catch(e){return block('保存形式の確認が必要：'+e.message)}
  return {...proposed,next:data,change:{record,revision:row?.revision??0},beforeBudget:plannedPrice(row?.data),afterBudget:plannedPrice(data)};
 });
}
export function replacementSignature(p){return p.change?JSON.stringify([p.row?.key??null,p.change.revision,p.change.record.data]):null}
export function replacementBatchSize(preview,ids){
 const selected=preview.filter(p=>ids.includes(p.id));
 const bytes=selected.reduce((sum,p)=>sum+sizeOf(JSON.stringify(p.row?.data??{}))+sizeOf(JSON.stringify(p.change?.record.data??{}))+2048,0);
 if(selected.length>240||bytes>6_000_000)throw Error('選択した内容が大きいため、対象を減らして反映してください。');
}
