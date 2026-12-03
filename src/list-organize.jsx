import {useState} from 'react';
import {categoryEntries,categoryKinds,changeCategoryLayout,administrativeGroups,livingCosts} from './list-organize.js';
const yen=n=>new Intl.NumberFormat('ja-JP',{style:'currency',currency:'JPY',maximumFractionDigits:0}).format(n);
export function CategoryManager({kind,rows,meta,enabled,save,afterSave}){
 const [from,setFrom]=useState(''),[to,setTo]=useState(''),[error,setError]=useState('');
 if(!categoryKinds.includes(kind))return null;
 const entries=categoryEntries(kind,rows,meta);
 const source=entries.find(e=>e.name===from);
 const suggestions=kind==='tasks'?administrativeGroups(entries):[];
 async function apply(action){
  setError('');
  try{
   const next=changeCategoryLayout(meta,kind,rows,action,from,to);
   if(action==='merge'&&!window.confirm('「'+from+'」を「'+to.trim()+'」へまとめます。元の項目・内容は削除しません。よろしいですか？'))return;
   if(await save(next)){setFrom('');setTo('');afterSave()}
  }catch(e){setError(e.message)}
 }
 return <details className="data-card category-manager"><summary>分類を編集</summary>
 <p className="muted">分類名の追加・統合・空の分類の削除ができます。分類の統合は表示上のみで、元の項目と入力内容は残ります。</p>
 {suggestions.length>1&&<p className="muted">事務・行政手続きの統合候補：{suggestions.join(' ／ ')}。内容が異なる分類は無理に統合しないでください。</p>}
 <label>現在の分類<select value={from} onChange={e=>setFrom(e.target.value)}><option value="">選択してください</option>{entries.map(e=><option key={e.name} value={e.name}>{e.name}（{e.count}件）</option>)}</select></label>
 <label>新しい分類名・統合先<input maxLength={80} value={to} onChange={e=>setTo(e.target.value)} list="category-merge-targets"/></label>
 <datalist id="category-merge-targets">{entries.filter(e=>e.name!=='未分類').map(e=><option key={e.name} value={e.name}/>)}</datalist>
 <div className="record-actions"><button className="button secondary" disabled={!enabled||!to.trim()} onClick={()=>void apply('add')}>分類を追加</button><button className="button secondary" disabled={!enabled||!source||from==='未分類'||!to.trim()} onClick={()=>void apply('merge')}>名称変更・統合</button><button className="button text-danger" disabled={!enabled||!source||source.count!==0} onClick={()=>void apply('delete')}>空の分類を削除</button></div>
 {error&&<p role="alert" className="alert">{error}</p>}
 </details>
}
export function LivingCostSummary({rows,open}){
 const c=livingCosts(rows);
 return <section className="section living-costs" aria-label="生活固定費の集計"><div className="section-title"><h2>毎月の生活固定費</h2>{open&&<button className="button secondary" onClick={()=>open('guides')}>生活情報を見る</button>}</div>
 <div className="living-cost-grid"><div><span>確定分（月換算）</span><strong>{c.confirmedCount?yen(c.confirmedMonthly):'未登録'}</strong><small>{c.confirmedCount}件</small></div><div><span>見込み分（月換算）</span><strong>{c.estimatedCount?yen(c.estimatedMonthly):'未登録'}</strong><small>{c.estimatedCount}件</small></div></div>
 <p className="muted">生活情報で月額・年額固定費の区分を選んだ項目だけ集計します。確定と見込みは別表示（合算しません）。同じ費用を複数登録しないでください。実際の支払履歴は家計簿で管理します。</p>
 {(c.unclassified>0||c.missing>0)&&<p className="muted">集計区分未設定 {c.unclassified}件 ／ 金額未入力・不正 {c.missing}件</p>}
 </section>
}
