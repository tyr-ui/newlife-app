import { tables } from './schema.js';
export const categoryKinds=['items','tasks','guides','contacts'];
export const categoryLayoutKey='listCategoryLayoutV1';
const clean=value=>String(value??'').trim();
const rawName=value=>clean(value)||'未分類';
function layout(meta,kind){
 const v=meta?.[categoryLayoutKey]?.[kind];
 const names=Array.isArray(v?.names)?v.names.filter(n=>typeof n==='string'&&n===clean(n)&&n&&n.length<=80).slice(0,200):[];
 const aliases=Array.isArray(v?.aliases)?v.aliases.filter(a=>a&&typeof a.from==='string'&&typeof a.to==='string'&&a.from&&a.to&&a.from.length<=80&&a.to.length<=80).slice(0,200):[];
 return {names:[...new Set(names)],aliases};
}
export function categoryName(kind,data,meta){
 const raw=rawName(data[tables[kind].group]);
 if(!categoryKinds.includes(kind))return raw;
 return layout(meta,kind).aliases.find(a=>a.from===raw)?.to??raw;
}
function categoryResolver(kind,aliases){
 const byFrom=new Map();
 // Legacy records may contain duplicate aliases: categoryName used the first.
 for(const {from,to} of aliases)if(!byFrom.has(from))byFrom.set(from,to);
 const group=tables[kind].group;
 return data=>{const raw=rawName(data[group]);return byFrom.get(raw)??raw};
}
export function categoryNameForList(kind,meta){
 return categoryResolver(kind,categoryKinds.includes(kind)?layout(meta,kind).aliases:[]);
}
export function categoryEntries(kind,rows,meta){
 const {names,aliases}=categoryKinds.includes(kind)?layout(meta,kind):{names:[],aliases:[]};
 const counts=new Map(names.map(name=>[name,0])), categoryOf=categoryResolver(kind,aliases);
 for(const row of rows)if(!row.deleted&&row.kind===kind){const name=categoryOf(row.data);counts.set(name,(counts.get(name)||0)+1)}
 return [...counts].map(([name,count])=>({name,count})).sort((a,b)=>a.name.localeCompare(b.name,'ja'));
}
export function changeCategoryLayout(meta,kind,rows,action,from,to){
 if(!categoryKinds.includes(kind))throw Error('分類編集の対象外です。');
 const current=layout(meta,kind), entries=categoryEntries(kind,rows,meta), source=entries.find(e=>e.name===from);
 const target=clean(to);
 if(action!=='delete'&&(!target||target==='未分類'||target.length>80))throw Error('80文字以内の分類名を入力してください（未分類は予約名）。');
 const existing=entries.some(e=>e.name===target);
 if(action==='add'){
  if(existing||current.aliases.some(a=>a.from===target))throw Error('同じ分類名または統合前の分類名があります。');
  current.names.push(target);
 }else if(action==='delete'){
  if(!source||source.count!==0)throw Error('品目がある分類は削除せず、別の分類へ統合してください。');
  current.names=current.names.filter(n=>n!==from);
  current.aliases=current.aliases.filter(a=>a.to!==from);
 }else if(action==='merge'){
  if(!source||from===target||from==='未分類'||current.aliases.some(a=>a.from===target))throw Error('移動元・移動先を確認してください。未分類や統合前の名称は移動先にできません。');
  current.names=current.names.filter(n=>n!==from);
  if(!current.names.includes(target))current.names.push(target);
  current.aliases=current.aliases.map(a=>a.to===from?{...a,to:target}:a).filter(a=>a.from!==from);
  current.aliases.push({from,to:target});
 }else throw Error('操作が正しくありません。');
 if(current.names.length>200||current.aliases.length>200)throw Error('分類設定の上限（各200件）です。');
 return {...meta,[categoryLayoutKey]:{...meta?.[categoryLayoutKey],[kind]:current}};
}
export function administrativeGroups(entries){
 return entries.filter(e=>/(事務手続|行政手続|役所手続|公的手続|官公庁|届出手続)/.test(e.name)).map(e=>e.name);
}
export const costBasisOptions=['月額固定費（確定）','月額固定費（見込み）','年額固定費（確定）','年額固定費（見込み）','集計対象外'];
export function linkedFixedCostId(data){
 const link=data?.ledgerFixedCostLink;
 return link?.version===1&&typeof link.id==='string'&&link.id.trim()&&link.id.length<=1500&&!link.id.includes('/')?link.id:null;
}
export function livingCostEntries(rows){
 const entries={confirmed:[],estimated:[],unclassified:[],missing:[],linked:[]};
 for(const row of rows){
  if(row.kind!=='guides'||row.deleted)continue;
  const d=row.data,basis=d.costBasis;
  if(linkedFixedCostId(d)){entries.linked.push(row);continue}
  if(!costBasisOptions.slice(0,4).includes(basis)){
   if(!basis&&/生活費|固定費/.test(String(d.topic??'')))entries.unclassified.push(row);
   continue;
  }
  if(!Number.isSafeInteger(d.amount)||d.amount<0||d.amount>1000000000){entries.missing.push(row);continue}
  const annual=d.amount*(basis.startsWith('月額')?12:1);
  entries[basis.endsWith('（確定）')?'confirmed':'estimated'].push({row,annual});
 }
 return entries;
}
export function livingCosts(rows){
 return livingCostTotals(livingCostEntries(rows));
}
export function livingCostTotals(entries){
 const totals={confirmedAnnual:entries.confirmed.reduce((sum,e)=>sum+e.annual,0),estimatedAnnual:entries.estimated.reduce((sum,e)=>sum+e.annual,0),confirmedCount:entries.confirmed.length,estimatedCount:entries.estimated.length,missing:entries.missing.length,unclassified:entries.unclassified.length,linkedCount:entries.linked?.length??0};
 return {...totals,confirmedMonthly:Math.round(totals.confirmedAnnual/12),estimatedMonthly:Math.round(totals.estimatedAnnual/12)};
}

// Exact, optional display-only cleanup; custom categories and product data stay intact.
const purchaseCleanupGroups=[
 ['住宅・家具保護',['床・家具・住宅保護用品']],
 ['キッチン・調理・食器',['食器・キッチン収納用品','調理・食器']],
 ['洗濯・掃除・ゴミ処理',['洗濯・掃除','掃除・ゴミ処理用品']],
 ['水回り・衛生用品',['水回り','浴室・洗面所・トイレ']],
 ['生活小物・電源・工具',['生活']]
];
export function purchaseCategoryCleanup(rows,meta){
 let next=meta;
 const changes=[];
 for(const [to,sources] of purchaseCleanupGroups){
  for(const from of sources){
   const entry=categoryEntries('items',rows,next).find(e=>e.name===from);
   if(!entry)continue;
   next=changeCategoryLayout(next,'items',rows,'merge',from,to);
   changes.push({from,to,count:entry.count});
  }
 }
 return {next,changes,before:categoryEntries('items',rows,meta),after:categoryEntries('items',rows,next)};
}
