import {useMemo,useRef,useState} from 'react';
import {categoryEntries,categoryKinds,changeCategoryLayout,administrativeGroups,livingCostTotals,livingCostEntries,purchaseCategoryCleanup} from './list-organize.js';
const yen=n=>new Intl.NumberFormat('ja-JP',{style:'currency',currency:'JPY',maximumFractionDigits:0}).format(n);
export function CategoryManager({kind,rows,meta,enabled,save,afterSave,summaryLabel='分類を編集'}){
 const [from,setFrom]=useState(''),[to,setTo]=useState(''),[error,setError]=useState(''),[pending,setPending]=useState(false);
 if(!categoryKinds.includes(kind))return null;
 const entries=categoryEntries(kind,rows,meta);
 const source=entries.find(e=>e.name===from);
 const suggestions=kind==='tasks'?administrativeGroups(entries):[];
 async function apply(action){
  if(!enabled||pending)return;
  setError('');
  try{
   const next=changeCategoryLayout(meta,kind,rows,action,from,to);
   if(action==='merge'&&!window.confirm('「'+from+'」を「'+to.trim()+'」へまとめます。元の項目・内容は削除しません。よろしいですか？'))return;
   setPending(true);
   if(await save(next)){setFrom('');setTo('');afterSave()}
   else setError('分類の保存を確認できませんでした。入力は保持しています。同期状態を確認し、表示が変わっていなければ再度お試しください。');
  }catch(e){setError(e.message)}finally{setPending(false)}
 }
 return <details className="data-card category-manager"><summary>{summaryLabel}</summary>
 <p className="muted">分類名の追加・統合・空の分類の削除ができます。分類の統合は表示上のみで、元の項目と入力内容は残ります。</p>
 {suggestions.length>1&&<p className="muted">事務・行政手続きの統合候補：{suggestions.join(' ／ ')}。内容が異なる分類は無理に統合しないでください。</p>}
 <label>現在の分類<select value={from} disabled={pending} onChange={e=>{setFrom(e.target.value);setError('')}}><option value="">選択してください</option>{entries.map(e=><option key={e.name} value={e.name}>{e.name}（{e.count}件）</option>)}</select></label>
 <label>新しい分類名・統合先<input maxLength={80} value={to} disabled={pending} onChange={e=>{setTo(e.target.value);setError('')}} list="category-merge-targets"/></label>
 <datalist id="category-merge-targets">{entries.filter(e=>e.name!=='未分類').map(e=><option key={e.name} value={e.name}/>)}</datalist>
 <div className="record-actions"><button className="button secondary" disabled={pending||!enabled||!to.trim()} onClick={()=>void apply('add')}>分類を追加</button><button className="button secondary" disabled={pending||!enabled||!source||from==='未分類'||!to.trim()} onClick={()=>void apply('merge')}>名称変更・統合</button><button className="button text-danger" disabled={pending||!enabled||!source||source.count!==0} onClick={()=>void apply('delete')}>空の分類を削除</button></div>
 {pending&&<p role="status" className="muted">分類を保存中…</p>}
 {error&&<p role="alert" className="alert">{error}</p>}
 </details>
}
export function LivingCostSummary({rows,open,edit,compact=false}){
 const entries=livingCostEntries(rows),c=livingCostTotals(entries);
 const entryList=(items,period)=><ul className="upcoming">{items.map(({row})=><li key={row.key}><button type="button" onClick={()=>edit(row)}><span>{row.data.title||'無題'}</span><span>{yen(row.data.amount)}{period}</span></button></li>)}</ul>;
 const breakdown=items=>{
  const monthly=items.filter(({row})=>row.data.costBasis.startsWith('月額'));
  const annual=items.filter(({row})=>row.data.costBasis.startsWith('年額'));
  return <>{monthly.length>0&&<><h4>月ごとに支払う費用</h4>{entryList(monthly,'/月')}</>}{annual.length>0&&<><h4>年ごとに支払う費用</h4>{entryList(annual,'/年')}</>}</>;
 };
 return <section className="section living-costs" aria-label="生活固定費の集計"><div className="section-title"><h2>毎月の生活固定費</h2>{open&&<button className="button secondary" onClick={()=>open('guides',undefined,'guide-cost')}>固定費を確認</button>}</div>
 <div className="living-cost-grid"><div><span>ノート内の確定分（月換算）</span><strong>{c.confirmedCount?yen(c.confirmedMonthly):c.linkedCount?'家計簿で管理':'未登録'}</strong><small>{c.confirmedCount}件</small></div><div><span>見込み分（月換算）</span><strong>{c.estimatedCount?yen(c.estimatedMonthly):'未登録'}</strong><small>{c.estimatedCount}件</small></div></div>
 {compact?<details><summary>集計方法</summary><p className="muted">年払いは月換算。確定と見込みは別集計。家計簿に対応付けた費用は除外します。</p></details>:<p className="muted">入居・生活費の見積もり用です。このノートの登録内容だけを集計し、年払いは12で割って月換算します。確定と見込みは合算しません。家計簿に対応付けた費用はこのノートの独立集計に含めません。</p>}
 {c.linkedCount>0&&<p className="muted">家計簿で管理する固定費：{c.linkedCount}件（家計簿の最新金額は共用固定費画面で確認してください。）</p>}
 {edit&&<details className="data-card"><summary>固定費の内訳・年間合計</summary>{entries.confirmed.length>0&&<><h3>確定分：年 {yen(c.confirmedAnnual)}</h3>{breakdown(entries.confirmed)}</>}{entries.estimated.length>0&&<><h3>見込み分：年 {yen(c.estimatedAnnual)}</h3>{breakdown(entries.estimated)}</>}{!c.confirmedCount&&!c.estimatedCount&&<p className="empty">{c.linkedCount?'対応付け済みの費用は家計簿で管理しています。':'集計対象の固定費がありません。'}</p>}<p className="muted">内訳は登録時の金額と支払周期です。</p></details>}
 {(c.unclassified>0||c.missing>0)&&<details className="data-card"><summary>集計区分未設定 {c.unclassified}件 ／ 金額未入力・不正 {c.missing}件</summary><p className="muted">月額・年額と確定・見込みを確認し、必要な項目だけ集計してください。</p>{edit&&<ul className="upcoming">{[...entries.unclassified,...entries.missing].map(row=><li key={row.key}><button type="button" onClick={()=>edit(row)}><span>{row.data.title||'無題'}</span><span>{entries.unclassified.includes(row)?'区分未設定':'金額要確認'}</span></button></li>)}</ul>}</details>}
 </section>
}

export function PurchaseCategoryCleanup({rows,meta,enabled,save,afterSave}){
 const [pending,setPending]=useState(false),[error,setError]=useState(''),[notice,setNotice]=useState('');
 const lock=useRef(false);
 const {plan,issue}=useMemo(()=>{try{return {plan:purchaseCategoryCleanup(rows,meta),issue:''}}catch(e){return {plan:null,issue:e.message}}},[rows,meta]);
 if(!plan?.changes.length&&!issue&&!notice)return null;
 async function apply(){
  if(!enabled||lock.current||!plan?.changes.length)return;
  if(!window.confirm('表示上の分類を'+plan.before.length+'分類から'+plan.after.length+'分類に整理します。品目・金額・購入状況は変更しません。よろしいですか？'))return;
  lock.current=true;setPending(true);setError('');setNotice('');
  try{
   if(await save(plan.next)){setNotice('分類を整理しました。品目の内容は変更していません。');afterSave()}
   else setError('分類の保存を確認できませんでした。画面上部の案内を確認して再試行してください。');
  }catch(e){setError(e.message)}finally{lock.current=false;setPending(false)}
 }
 return <details className="data-card"><summary>重複する買い物分類を整理</summary>
 <p className="muted">用途が重なる既知の分類だけをまとめます。独自分類や品目の内容は変更しません。</p>
 {plan?.changes.length>0&&<><p>{plan.before.length}分類 → {plan.after.length}分類（全状態の品目 {plan.before.reduce((s,e)=>s+e.count,0)}件）</p>
 <ul>{plan.changes.map(({from,to,count})=><li key={from}>{from}（{count}件） → {to}</li>)}</ul>
 <button type="button" className="button primary" disabled={!enabled||pending} onClick={()=>void apply()}>この内容で分類を整理</button></>}
 {issue&&<p role="alert" className="alert">既存の分類設定と競合するため、自動整理できません。分類を編集してください。{issue}</p>}
 {pending&&<p role="status" className="muted">分類を保存中…</p>}{error&&<p role="alert" className="alert">{error}</p>}{notice&&<p role="status">{notice}</p>}
 </details>
}
