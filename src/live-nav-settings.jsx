import {fixedNavKeys,liveNavEntries,normalizeLiveNav} from './live-nav-preference.js';
import {moveItem} from './layout-preferences.js';
export function LiveNavSettings({value,apply,notice}){
 const n=normalizeLiveNav(value);
 return <details className="data-card live-nav-settings"><summary>下部タブの表示・並び順</summary><p className="muted">表示するタブを選びます。ホームと暮らしは移動先を確保するため常に表示します。非表示の機能も暮らしの「すべての機能」から開けます。</p>
 {n.order.map((key,i)=>{const [,icon,label]=liveNavEntries.find(e=>e[0]===key);return <div key={key} className="portal-setting"><label><input type="checkbox" checked={n.visible.includes(key)} disabled={fixedNavKeys.includes(key)} onChange={e=>apply({...n,visible:e.target.checked?[...n.visible,key]:n.visible.filter(k=>k!==key)})}/>{label}</label><button type="button" aria-label={label+'を上へ'} disabled={i===0} onClick={()=>apply({...n,order:moveItem(n.order,key,-1)})}>↑</button><button type="button" aria-label={label+'を下へ'} disabled={i===n.order.length-1} onClick={()=>apply({...n,order:moveItem(n.order,key,1)})}>↓</button></div>})}
 <button className="button secondary" onClick={()=>apply(normalizeLiveNav(null))}>下部タブを初期表示に戻す</button>{notice&&<p role="status">{notice}</p>}</details>
}
export function LiveFeatureDirectory({open,disabled}){
 return <details className="data-card"><summary>すべての機能</summary><div className="concept-add-grid">{liveNavEntries.filter(([key])=>key!=='other').map(([key,icon,label])=><button key={key} className="button secondary" disabled={disabled} onClick={()=>open(key)}>{icon} {label}</button>)}</div></details>
}
