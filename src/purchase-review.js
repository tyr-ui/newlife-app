import {hasActual,ownsItem,includesPurchase,pack,recordKey} from './model.js';
import {validateOffers} from './offers.js';
import {parseReplacementPlan,replacementPreview,replacementBatchSize} from './purchase-plan-replacement.js';
const object=v=>v!==null&&typeof v==='object'&&!Array.isArray(v);
const same=(a,b)=>a===b||((object(a)&&object(b))&&Object.keys(a).length===Object.keys(b).length&&Object.keys(a).every(k=>Object.hasOwn(b,k)&&same(a[k],b[k])))||(Array.isArray(a)&&Array.isArray(b)&&a.length===b.length&&a.every((v,i)=>same(v,b[i])));
const fields=['product','store','estimatedPrice','offers'];
const text=(s,max=3000)=>typeof s==='string'&&s.length<=max;
const money=v=>Number.isSafeInteger(v)&&v>=0&&v<=1_000_000_000;
const validatePlan=next=>{
  if(!object(next)||Object.keys(next).length!==fields.length||!fields.every(k=>Object.hasOwn(next,k))||!text(next.product)||!text(next.store)||!money(next.estimatedPrice))throw Error('提案の項目・金額が不正です。');
  validateOffers(next.offers);
};
export function parsePurchaseReview(raw){
  if(typeof raw!=='string'||new TextEncoder().encode(raw).length>1_000_000)throw Error('提案JSONは1 MBまでです。');
  let root;try{root=JSON.parse(raw)}catch{throw Error('提案JSONの形式を確認してください。')}
  if(root?.format==='newlife-purchase-review-v2')return parseReplacementPlan(root);
  if(!object(root)||root.format!=='newlife-purchase-review-v1'||!Array.isArray(root.items)||root.items.length>100||!Array.isArray(root.additions)||root.additions.length>10)throw Error('購入見直し提案の形式を確認してください。');
  const ids=new Set();
  for(const p of root.items){
    if(!object(p)||!object(p.expected)||!text(p.expected.id,120)||!p.expected.id||!text(p.expected.name,300)||!p.expected.name.trim()||!text(p.reason)||ids.has(p.expected.id))throw Error('品目のID・理由が不正です。');
    validatePlan(p.next);ids.add(p.expected.id);
  }
  for(const p of root.additions){
    if(!object(p)||!text(p.id,120)||!p.id||!text(p.name,300)||!p.name.trim()||!text(p.category,100)||!text(p.reason)||ids.has(p.id)||!Array.isArray(p.aliases)||p.aliases.length>10||!p.aliases.every(a=>text(a,100)&&a.trim()))throw Error('追加候補の形式を確認してください。');
    validatePlan(p.next);ids.add(p.id);
  }
  return root;
}
const normalized=s=>String(s??'').normalize('NFKC').replace(/\s/g,'').toLowerCase();
const safeStatus=new Set(['','未検討','検討中','比較中','寸法待ち']);
export function purchaseReviewPreview(rows,plan){
  if(plan.format==='newlife-purchase-review-v2')return replacementPreview(rows,plan);
  const current=new Map(rows.filter(r=>r.kind==='items').map(r=>[r.data.id,r]));
  const proposals=plan.items.map(p=>{
    const row=current.get(p.expected.id);
    const proposed={id:p.expected.id,name:p.expected.name,reason:p.reason,next:p.next,row};
    if(!row||row.deleted)return {...proposed,blocked:'現在のリストにない、またはゴミ箱にある'};
    const data=row.data;
    if(hasActual(data)||ownsItem(data)||!includesPurchase(data)||data.completed===true||!safeStatus.has(data.status??'')||data.offers?.length||data.manufacturer?.trim())return {...proposed,blocked:'購入・所有・確定候補などを保護'};
    if(!same(data,p.expected))return {...proposed,blocked:'元データから変更されているため保持'};
    const record={kind:'items',data:{...data,...p.next}};
    pack(record);
    return {...proposed,change:{record,revision:row.revision}};
  });
  for(const p of plan.additions){
    const names=[p.name,...p.aliases].map(normalized);
    const proposed={id:p.id,name:p.name,reason:p.reason,next:p.next,addition:true};
    if(current.has(p.id)||rows.some(r=>r.kind==='items'&&!r.deleted&&names.some(n=>normalized(r.data.name).includes(n)))){proposals.push({...proposed,blocked:'同じIDまたは類似品目が存在'});continue}
    const record={kind:'items',data:{id:p.id,name:p.name,category:p.category,...p.next,qty:1,status:'検討中',owned:false,completed:false,purchasePlanned:false,actualPrice:null}};
    recordKey('items',p.id);pack(record);proposals.push({...proposed,change:{record,revision:0}});
  }
  return proposals;
}
export function selectedPurchaseChanges(preview,ids){
  const selected=preview.filter(p=>ids.includes(p.id));
  if(selected.length!==ids.length||new Set(ids).size!==ids.length||selected.some(p=>!p.change))throw Error('変更対象が一致しません。最新の内容で確認し直してください。');
  if(selected.some(p=>p.intent))replacementBatchSize(preview,ids);
  return selected.map(p=>p.change);
}
