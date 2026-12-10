import {useMemo} from 'react';
import {essentialSuggestions} from './essentials.js';
import {itemDisplayStatus} from './model.js';

const statusLabel={consider:'検討・手配中',owned:'所有・購入済み',skipped:'見送り・不要'};
function groupByCategory(suggestions){
 const groups=new Map();
 for(const s of suggestions){
  if(!groups.has(s.category))groups.set(s.category,[]);
  groups.get(s.category).push(s);
 }
 return [...groups];
}
export function EssentialCheck({rows,enabled,add,edit}){
 const {groups,registeredGroups,matched,unmatched}=useMemo(()=>{
  const suggestions=essentialSuggestions(rows);
  const registered=suggestions.filter(x=>x.matches.length);
  return {groups:groupByCategory(suggestions),registeredGroups:groupByCategory(registered),matched:registered.length,unmatched:suggestions.length-registered.length};
 },[rows]);
 return <details className="essential-check">
   <summary>生活必需品の登録確認 <span className="essential-counts">未登録候補 {unmatched} / 登録済み候補 {matched}</span></summary>
   <p className="muted">一般的な品目と登録名を照合します。未登録候補は不足・未所有とは限りません。必要なものは追加、不要なものは見送りとして記録できます。件数は品目候補数で、登録済み候補には見送りも含みます。</p>
   <div className="essential-groups" aria-label="未登録候補">
    {groups.map(([category,items])=>{
     const missing=items.filter(x=>!x.matches.length);
     return <details key={category} className="essential-group">
      <summary>{category} <span className="muted">未登録候補 {missing.length} / {items.length}</span></summary>
      {missing.length?missing.map(s=><div className="essential-row" key={s.name}><strong>{s.name}</strong><div className="essential-actions"><button type="button" className="button secondary" disabled={!enabled} onClick={()=>add({name:s.name,category:s.category,status:'見送り',purchasePlanned:false})} aria-label={s.name+'を見送りとして登録する'}>見送り</button><button type="button" className="button secondary" disabled={!enabled} onClick={()=>add({name:s.name,category:s.category})} aria-label={s.name+'を登録候補にする'}>追加</button></div></div>):<p className="muted">すべてに登録名の一致があります。</p>}
     </details>
    })}
   </div>
   <details className="essential-registered">
    <summary>登録済み候補を確認（{matched}件）</summary>
    {registeredGroups.map(([category,items])=><section key={category}><h3>{category}</h3>{items.map(s=><div className="essential-row essential-matched" key={s.name}><strong>{s.name}</strong><div>{s.matches.map(row=><button type="button" className="button secondary" key={row.key} onClick={()=>edit(row)}>{row.data.name}を確認 <span className="muted">（{statusLabel[itemDisplayStatus(row.data)]}）</span></button>)}</div></div>)}</section>)}
    {matched===0&&<p className="muted">登録名と一致する候補はありません。</p>}
   </details>
 </details>
}
