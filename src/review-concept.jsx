import {budget,hasActual,includesPurchase,missingEstimateCount,purchaseOverview,todayIn,validDay,listMatchesStatus,budgetBreakdown} from './model.js';
import {preparationRows} from './preparation.js';
import {restockNeededRows} from './chores.js';
import {LivingCostSummary} from './list-organize.jsx';
import {categoryNameForList} from './list-organize.js';
import {normalizeSearch,searchTerms,createListSearchMatcher} from './list-search.js';
import {tables} from './schema.js';
import {feedbackMarker} from './offers.js';
import './review-concept.css';

export const conceptTabs=()=>[['home','⌂','ホーム'],['actions','☷','やること'],['other','⌕','探す'],['money','¥','お金']];
export function conceptActiveTab(screen,status){
 if(screen==='home')return 'home';
 if(screen==='money'||screen==='guides'&&status==='guide-cost')return 'money';
 if(['actions','preparation','chores','tasks'].includes(screen))return 'actions';
 return 'other';
}
const yen=n=>new Intl.NumberFormat('ja-JP',{style:'currency',currency:'JPY',maximumFractionDigits:0}).format(n);
const title=row=>row.data[tables[row.kind]?.title??'title']||'無題';
const type=row=>row.kind==='chores'?'家事':row.kind==='delivery'?'配送':row.kind==='tasks'?'手続き':tables[row.kind]?.label??row.kind;
const matcher=createListSearchMatcher();
const addDays=(today,n)=>new Date(Date.parse(today+'T00:00:00Z')+n*86400000).toISOString().slice(0,10);
export function conceptActions(rows,meta,today){
 return [...preparationRows(rows,meta).filter(e=>!e.done),...rows.filter(r=>r.kind==='chores'&&!r.deleted&&r.data.active).map(row=>({row,day:validDay(row.data.nextDue)?row.data.nextDue:'',done:false}))]
 .map(e=>({...e,group:!e.day?'unset':e.day<today?'overdue':e.day===today?'today':e.day<=addDays(today,7)?'soon':'later'}))
 .sort((a,b)=>Number(!a.day)-Number(!b.day)||a.day.localeCompare(b.day)||a.row.key.localeCompare(b.row.key));
}
const groups={overdue:'期限超過',today:'今日',soon:'近日（7日以内）',later:'それ以降',unset:'期限なし・未確定'};
function ActionLine({entry,open,extra=false}){
 const {row,day,group}=entry;
 return <button className={'concept-line'+(group==='overdue'?' concept-urgent':'')+(extra?' concept-next-extra':'')} onClick={()=>row.kind==='chores'?open('chores',undefined,['overdue','today'].includes(group)?'due':group==='soon'?'soon':''):open(row.kind,row)}>
 <span><small>{type(row)} ／ {groups[group]}</small>{title(row)}</span><strong>{day?day.slice(5).replace('-','/'):'未設定'} ›</strong></button>;
}
function AppLinks(){return <div className="concept-links"><a href="https://meallife.web.app/" target="_blank" rel="noreferrer">献立アプリ ↗</a><a href="https://futarikakeibo-f281b.web.app/" target="_blank" rel="noreferrer">家計簿 ↗</a></div>}
function PurchaseSummary({rows,open}){
 const purchase=purchaseOverview(rows);
 return <div className="concept-counts">{[['buy','未注文'],['receive','受取待ち'],['amount','実額未入力']].map(([key,label])=><button key={key} onClick={()=>open('items',undefined,key)}><strong>{purchase[key].length}</strong><span>{label}</span></button>)}</div>;
}
export function ConceptHome({stage,setStage,rows,meta,disabled,open,onImage,onManual,onDate}){
 const today=todayIn(meta.timezone),entries=conceptActions(rows,meta,today),count=g=>entries.filter(e=>e.group===g).length;
 const urgent=entries.filter(e=>['overdue','today','soon'].includes(e.group)),prep=preparationRows(rows,meta).filter(e=>!e.done),restock=restockNeededRows(rows),sums=budget(rows.filter(r=>r.kind==='items').map(r=>r.data));
 return <div className="concept-home">
 <div className="concept-intro"><p>{today.replaceAll('-','/')} ／ 共有ノートの試作</p><h2>今日、何をする？</h2></div>
 <section className="concept-card" aria-label="要対応">
 <div className="concept-heading"><h2>要対応</h2><button onClick={()=>open('actions',undefined,'all')}>全件 ›</button></div>
 <p className="concept-count-inline">期限超過 <strong>{count('overdue')}</strong> ／ 今日 <strong>{count('today')}</strong> ／ 近日 <strong>{count('soon')}</strong></p>
 {urgent.length?urgent.slice(0,3).map((e,index)=><ActionLine key={e.row.key} entry={e} open={open} extra={index>0}/>):<p>直近の期限付き予定はありません。</p>}
 {entries.some(e=>e.group==='unset')&&<p className="concept-muted">期限なし・未確定 {count('unset')}件（全件から確認）</p>}
 </section>
 <section className="concept-entry" aria-label="主登録入口"><button disabled={disabled} onClick={onImage}>商品を画像から登録</button><button disabled={disabled} onClick={onManual}>商品を手入力</button></section>
 <section className="concept-card" aria-label="準備と買い物">
 <div className="concept-heading"><h2>{stage==='prep'?'引っ越し準備':'暮らしの管理'}</h2><button onClick={()=>setStage(stage==='prep'?'daily':'prep')}>{stage==='prep'?'日常重視に切替':'準備重視に切替'}</button></div>
 <p className="concept-muted">表示：{stage==='prep'?'準備重視':'日常重視'}。このデモだけの設定で、共有データは変更しません。</p>
 {stage==='prep'&&<p>入居日：{validDay(meta.moveInDate)?meta.moveInDate.replaceAll('-','/'):'未設定'}{!meta.moveInConfirmed?'（未確定）':''} <button onClick={onDate} disabled={disabled}>編集</button></p>}
 <button className="concept-line" onClick={()=>open('preparation',undefined,'all-open')}>準備チェックリスト <strong>未完了 {prep.length}件 ›</strong></button>
 <button className="concept-line" onClick={()=>open('items')}>購入品・比較・注文管理 ›</button>
 {stage==='prep'&&<PurchaseSummary rows={rows} open={open}/>}
 <button className="concept-line" onClick={()=>open('chores',undefined,'restock')}>消耗品の買い足し <strong>{restock.length}件 ›</strong></button>
 </section>
 <section className="concept-card"><button className="concept-line" onClick={()=>open('money')}><span>予算・固定費<small>{rows.some(r=>r.kind==='items')?'残りの仮予算 '+yen(sums.pending):'購入品未登録'}</small></span><strong>›</strong></button><AppLinks/><p className="concept-muted">他アプリの情報は未取得。リンクのみです。</p></section>
 </div>;
}
export function ConceptActions({rows,meta,view,patch,open}){
 const entries=conceptActions(rows,meta,todayIn(meta.timezone)),period=view.period??'soon',kind=view.kind??'';
 const matches=e=>(period==='all'||period==='soon'&&['overdue','today','soon'].includes(e.group)||period===e.group)&&(!kind||e.row.kind===kind);
 return <div className="concept-home"><h2>やること</h2><p className="concept-muted">期限の昇順、同日は記録ID順（時刻は未管理）。完了・受取・家事の実施は既存画面で記録します。</p>
 <div className="concept-chips">{[['soon','今日・7日以内'],['overdue','期限超過'],['today','今日'],['unset','期限なし・未確定'],['all','全件']].map(([key,label])=><button key={key} aria-pressed={period===key} onClick={()=>patch({period:key})}>{label}</button>)}</div>
 <div className="concept-chips">{[['','全種類'],['tasks','手続き'],['chores','家事'],['delivery','配送'],['measurements','採寸'],['questions','確認事項'],['network','ネット・防犯']].map(([key,label])=><button key={key} aria-pressed={kind===key} onClick={()=>patch({kind:key})}>{label}</button>)}</div>
 {Object.entries(groups).map(([key,label])=>{const selected=entries.filter(e=>e.group===key&&matches(e));return selected.length>0&&<section className="concept-card" key={key}><h3>{label} {selected.length}件</h3>{selected.map(e=><ActionLine key={e.row.key} entry={e} open={open}/>)}</section>})}
 {!entries.some(matches)&&<section className="concept-card"><p>該当する予定はありません。</p><button className="button secondary" onClick={()=>patch({period:'all',kind:''})}>全件を見る</button></section>}
 <button className="button secondary" onClick={()=>open('preparation')}>準備の追加・確認・完了履歴</button><button className="button secondary" onClick={()=>open('chores')}>家事の追加・実施履歴</button>
 </div>;
}
const destinations=[['items','購入品・比較・注文管理',''],['guides','契約・設備メモ','guide-memo'],['contacts','連絡先',''],['measurements','採寸',''],['delivery','配送',''],['questions','確認事項',''],['network','ネット・防犯',''],['floorplan','間取り','']];
export function ConceptDirectory({rows,meta,stage,query,setQuery,open,disabled,add}){
 const terms=searchTerms(normalizeSearch(query)),results=terms.length?rows.filter(r=>destinations.some(([kind])=>kind===r.kind)&&!(r.kind==='questions'&&r.data.to===feedbackMarker)&&!(r.kind==='guides'&&!listMatchesStatus('guides',r.data,'guide-memo'))&&matcher(r.data,categoryNameForList(r.kind,meta)(r.data),terms)):[];
 return <div className="concept-home"><h2>探す</h2>
 <input aria-label="暮らしの項目を検索" type="search" value={query} onChange={e=>setQuery(e.target.value)} placeholder="品目・契約・設備・連絡先など"/>
 {stage==='prep'&&!terms.length&&<button className="concept-line" onClick={()=>open('items')}>購入品・比較・注文管理 ›</button>}
 {terms.length>0&&<section className="concept-card" aria-label="横断検索結果"><h3>検索結果 {results.length}件</h3>{results.slice(0,20).map(row=><button className="concept-line" key={row.key} onClick={()=>open(row.kind,row,row.kind==='guides'?'guide-memo':'')}><span><small>{type(row)}</small>{title(row)}</span>›</button>)}{results.length>20&&<p>先頭20件。検索語を追加してください。</p>}{!results.length&&<><p>見つかりませんでした。</p><button className="button secondary" disabled={disabled} onClick={add}>商品を新規登録</button><button className="button secondary" onClick={()=>setQuery('')}>検索を解除・登録先を選ぶ</button></>}</section>}
 <section className="concept-card"><h3>管理する</h3>{destinations.filter(([kind])=>!(kind==='items'&&stage==='prep'&&!terms.length)).map(([kind,label,filter])=><button className="concept-line" key={kind} onClick={()=>open(kind,undefined,filter)}>{label} ›</button>)}</section>
 <section className="concept-card"><h3>その他の管理機能</h3><button className="concept-line" onClick={()=>open('preparation')}>引っ越し準備</button><button className="concept-line" onClick={()=>open('chores')}>定期家事・消耗品</button><button className="concept-line" onClick={()=>open('feedback')}>改善要望</button><button className="concept-line" onClick={()=>open('settings')}>設定・バックアップ・ゴミ箱</button></section>
 </div>;
}
export function ConceptMoney({rows,meta,open}){
 const items=rows.filter(r=>r.kind==='items').map(r=>r.data),sums=budget(items),targets=items.filter(includesPurchase),missing=missingEstimateCount(items);
 return <div className="concept-home"><h2>お金</h2>
 <section className="concept-card" aria-label="買い物予算"><h3>家具・家電などの購入予算</h3><p>支出見込み</p><strong className="concept-total">{yen(sums.actual+sums.pending)}</strong><div className="concept-split"><div>実額<strong>{yen(sums.actual)}</strong></div><div>残りの仮予算<strong>{yen(sums.pending)}</strong></div></div><p>実額入力済み {targets.filter(hasActual).length}/{targets.length}件（購入対象）{missing?' ／ 金額未入力 '+missing+'件を除く':''}</p><details><summary>分類別の内訳</summary>{budgetBreakdown(rows,meta).map(g=><p key={g.category}>{g.category}：{yen(g.sums.actual+g.sums.pending)}</p>)}</details><button className="button secondary" onClick={()=>open('items')}>購入管理を開く</button></section>
 <LivingCostSummary rows={rows} open={open} edit={row=>open('guides',row,'guide-cost')}/><section className="concept-card"><h3>献立・家計簿</h3><AppLinks/><p className="concept-muted">家計簿の支出・固定費の最新値はここでは取得しません。購入予算と固定費は合算しません。</p></section></div>;
}
