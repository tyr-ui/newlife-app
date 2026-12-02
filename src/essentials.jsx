import {useState} from 'react';
import {essentialSuggestions} from './essentials.js';
export function EssentialCheck({rows,enabled,add,edit}){
 const [showAll,setShowAll]=useState(false);
 const suggestions=essentialSuggestions(rows),unmatched=suggestions.filter(x=>!x.matches.length);
 return <details className="essential-check">
   <summary>生活必需品の登録確認（未一致 {unmatched.length} 件）</summary>
   <p className="muted">一般的な候補です。名前だけで照合するため、未登録・未所有とは断定しません。見送り品も登録済み候補に含めます。必要なものだけ確認し、登録は1件ずつ保存してください。</p>
   <label className="check-field"><input type="checkbox" checked={showAll} onChange={e=>setShowAll(e.target.checked)}/>登録済み候補も表示</label>
   {(showAll?suggestions:unmatched).map(s=><div className="record" key={s.name}><p><strong>{s.name}</strong> ／ {s.category}</p>
    {s.matches.length?<><p className="muted">登録済み候補（{s.matches.length}件）</p>{s.matches.map(row=><button type="button" className="button secondary" key={row.key} onClick={()=>edit(row)}>{row.data.name}を確認</button>)}</>:<button type="button" className="button secondary" disabled={!enabled} onClick={()=>add({name:s.name,category:s.category})}>{s.name}を登録候補にする</button>}
   </div>)}
   {!showAll&&!unmatched.length&&<p className="muted">すべての候補に名前の一致がありました。所有・購入状況は別途確認してください。</p>}
 </details>
}
