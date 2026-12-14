import {fixedNavKeys,liveNavEntries,normalizeLiveNav,defaultLiveNav} from './live-nav-preference.js';
import {moveItem} from './layout-preferences.js';
export function LiveNavSettings({unifiedLivingDemo=false,splitHome=false,value,apply,notice,disabled}){
 const n=normalizeLiveNav(value);
 return <details className="data-card live-nav-settings"><summary>下部タブの表示・並び順</summary><p className="muted">ホームと{splitHome?'暮らし':'メモ'}は常に表示します。非表示の機能は{splitHome?'暮らし':'メモ'}{unifiedLivingDemo?'の機能一覧（非表示の機能は「すべての機能を見る」）':'の「下部タブに表示していない機能」'}から開けます。5つ以上のタブは横にスクロールできます。設定はこの端末の本人用です。</p>
 {n.order.map((key,i)=>{const [,,originalLabel]=liveNavEntries.find(e=>e[0]===key),label=splitHome&&key==='other'?'暮らし':originalLabel;return <div key={key} className="portal-setting"><label><input type="checkbox" checked={n.visible.includes(key)} disabled={disabled||fixedNavKeys.includes(key)} onChange={e=>apply({...n,visible:e.target.checked?[...n.visible,key]:n.visible.filter(k=>k!==key)})}/>{label}</label><button type="button" aria-label={label+'を上へ'} disabled={disabled||i===0} onClick={()=>apply({...n,order:moveItem(n.order,key,-1)})}>↑</button><button type="button" aria-label={label+'を下へ'} disabled={disabled||i===n.order.length-1} onClick={()=>apply({...n,order:moveItem(n.order,key,1)})}>↓</button></div>})}
 <button type="button" className="button secondary" disabled={disabled} onClick={()=>apply(defaultLiveNav(splitHome))}>下部タブを初期表示に戻す</button>{notice&&<p role="status">{notice}</p>}</details>
}
export function LiveFeatureDirectory({value,open,disabled,canWrite}){
 const hidden=liveNavEntries.filter(([key])=>!normalizeLiveNav(value).visible.includes(key));
 if(!hidden.length)return null;
 return <details className="data-card live-feature-directory"><summary>下部タブに表示していない機能</summary><div className="concept-add-grid">{hidden.map(([key,icon,label])=><button type="button" key={key} className="button secondary" disabled={disabled||key==='quick-add'&&!canWrite} onClick={()=>open(key)}><span aria-hidden="true">{icon} </span>{label}</button>)}</div></details>
}
