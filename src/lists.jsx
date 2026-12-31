import {BulkTrashConfirm} from './bulk-trash-confirm.jsx';
import {planPurchasePurposeBatch,readSharedPurchaseTotals} from './shared-purpose-catalog.js';
import {WishlistCards} from './wishlist-cards.jsx';
import {ItemPhoto} from './item-thumbnail.jsx';
import {useEffect,useLayoutEffect,useMemo,useRef,useState} from 'react';
import {normalizeOrder,homeSections} from './layout-preferences.js';
import { budget, budgetBreakdown, effectiveDay, offsetLabel, sortByEffectiveDay, hasActual, hasEstimate, missingEstimateCount, includesPurchase, safeUrl, todayIn, validDay, purchaseIssues, purchaseOverview, purchaseDisplayGroup, purchaseGroupLabels, itemDisplayStatus, itemStatusPatch, ownedWithPendingPurchase, purchaseAmountPresentation, listComplete, listDefaultStatus, listMatchesStatus, taskProgressPatch } from './model.js';
import { itemStatuses, tables } from './schema.js';
import {preparationRows,preparationDeadlineMatches} from './preparation.js';
import { OfferComparison } from './offers.jsx';
import { choreOverview, restockNeededRows } from './chores.js';
import { itemComparisonUrl } from './comparison-links.js';
import {categoryNameForList,categoryEntries,categoryKinds,linkedFixedCostId} from './list-organize.js';
import {CategoryManager,LivingCostSummary,PurchaseCategoryCleanup} from './list-organize.jsx';
import {createListSearchMatcher,normalizeSearch,searchTerms} from './list-search.js';
import {isPlainGuideMemo} from './memo-entry.js';
import {contractDeadlineRows,contractCandidates} from './contract-deadlines.js';
import {telHref} from './contact-actions.js';

const amount = new Intl.NumberFormat('ja-JP', { style: 'currency', currency: 'JPY', maximumFractionDigits: 0 });
export const yen = (value) => amount.format(value);
const ja = new Intl.Collator('ja', { numeric: true });
const complete = (row, key) => key && row.data[key] === true;

const pageSize=20;
const broadStatusLabels={consider:'検討・手配中',owned:'所有・購入済み',skipped:'見送り・不要'};
const purchaseIssueLabels={buy:'未注文',receive:'受取待ち',amount:'実額未入力'};
const unplacedOrderHelp='購入対象・検討中を含む未注文の品目です。';
const listHelp={tasks:'期限・担当者のある実行作業（契約・届出・手配など）。',questions:'不明点や回答待ちを記録。ネット・防犯の確認もここから切り替えられます。',network:'通信環境・防犯設備の確認記録。一般の確認事項と同じ目的ですが、事業者・場所の専用欄があります。',measurements:'設置場所・搬入経路の寸法記録。',delivery:'配送予定・受取の記録。',contacts:'後から参照する連絡先。確認済みも通常表示します。'};

function deadline(kind, data, meta) {
  const day = effectiveDay(kind, data, meta);
  if (day) return day.replaceAll('-', '/');
  const explicit = kind === 'delivery' ? data.date : data.due;
  return explicit || offsetLabel(data.dueOffsetDays);
}

function BudgetCategory({category,items,sums,open}){
  const [expanded,setExpanded]=useState(false);
  return <details className="record" onToggle={event=>setExpanded(event.currentTarget.open)}>
    <summary>{category} ・ {items.length} 件 ・ 見込み {yen(sums.actual+sums.pending)}</summary>
    {expanded&&<>
      <p>仮予算 {yen(sums.initial)} ／ 実額 {yen(sums.actual)} ／ 残り {yen(sums.pending)}</p>
      <ul className="upcoming">{items.map(row=><li key={row.key}>
        <button onClick={()=>open('items',row)} aria-label={(row.data.name||'無題')+'の予算を編集'}>
          <span>{row.data.name||'無題'}<br/>仮予算 {hasEstimate(row.data)?yen(Number(row.data.estimatedPrice)):'未入力'}</span>
          <span>{hasActual(row.data)?'実額 '+yen(row.data.actualPrice):'実額未入力'}</span>
        </button>
      </li>)}</ul>
    </>}
  </details>;
}

function BudgetDetails({ visible, open, meta }) {
  const [expanded,setExpanded]=useState(false);
  const groups=expanded?budgetBreakdown(visible,meta):[];
  return <details className="section" onToggle={event=>setExpanded(event.currentTarget.open)}>
    <summary>予算の内訳（分類・品目別）</summary>
    {expanded&&<>
      <p className="muted">仮予算は現在登録されている品目合計です。実額を入力・保存すると、残りの仮予算から実額へ切り替わります。購入状況や完了チェックだけでは切り替わりません。今回の購入対象外・見送り・ゴミ箱は除外します。</p>
      {groups.length===0 ? <p className="empty">購入対象の品目がありません。</p> : groups.map(group=><BudgetCategory key={group.category} {...group} open={open}/>)}
    </>}
  </details>;
}

export function Home({ visible, meta, open, settings, order }) {
  const items = visible.filter((row) => row.kind === 'items').map((row) => row.data);
  const tasks = visible.filter((row) => row.kind === 'tasks');
  const measurements = visible.filter((row) => row.kind === 'measurements');
  const sums = budget(items);
  const purchaseTargets=items.filter(includesPurchase);
  const actualCount=purchaseTargets.filter(hasActual).length;
  const missingEstimate = missingEstimateCount(items);
  const purchase= purchaseOverview(visible);
  const today = todayIn(meta.timezone);
  const chores = choreOverview(visible,today);
  const restock = restockNeededRows(visible);
  const hasMove = validDay(meta.moveInDate);
  const days = hasMove ? (Date.parse(meta.moveInDate) - Date.parse(today)) / 86_400_000 : null;
  // Reuse the checklist's membership and completion rules, including feedback exclusion.
  const pendingPreparation=preparationRows(visible,meta).filter(entry=>!entry.done);
  const overdueCount=pendingPreparation.filter(entry=>preparationDeadlineMatches(entry,'overdue',today)).length;
  const urgentCount=pendingPreparation.filter(entry=>preparationDeadlineMatches(entry,'soon',today)).length;
  const nextDeadline=pendingPreparation.find(entry=>entry.day&&entry.day>=today);
  const unresolvedRelative=(!meta.moveInConfirmed||!hasMove)&&pendingPreparation.some(({row,day})=>!day&&['tasks','delivery'].includes(row.kind)&&Number.isSafeInteger(row.data.dueOffsetDays));
  const sections={
    move: <section key="move" className="move-card">
        <div>
          <p className="eyebrow">新居への入居日</p>
          <h2>{hasMove ? meta.moveInDate.replaceAll('-', ' / ') : '入居日を設定'}</h2>
          <p>{meta.moveInConfirmed && hasMove
            ? days > 0 ? `入居まであと ${days} 日` : days === 0 ? '今日が入居日です' : `入居から ${-days} 日`
            : '入居日は未確定です'}</p>
        </div>
        <button className="button on-dark" onClick={settings}>日付を編集</button>
      </section>,
    upcoming: <section key="upcoming" className="section">
        <h2>期限のある予定</h2>
        {overdueCount>0&&<button type="button" className="button secondary" onClick={()=>open('preparation',undefined,'due-overdue')}>期限超過 {overdueCount}件を確認</button>}
        {nextDeadline?<ul className="upcoming"><li><button onClick={()=>open(nextDeadline.row.kind,nextDeadline.row)}>
          <span>次の期限：{nextDeadline.row.data[tables[nextDeadline.row.kind].title]||'無題'}</span>
          <time dateTime={nextDeadline.day}>{nextDeadline.day.replaceAll('-', '/')}</time>
        </button></li></ul>:<p className="empty">今日以降の設定済み期限はありません。</p>}
        {urgentCount>0&&overdueCount===0&&<button type="button" className="button secondary" onClick={()=>open('preparation',undefined,'due-soon')}>7日以内 {urgentCount}件を確認</button>}
        <p>引っ越し準備 未完了 {pendingPreparation.length}件</p>
        {unresolvedRelative&&<p className="muted">入居日未確定のため相対期限は未計算です。</p>}
        <button type="button" className="button primary" onClick={()=>open('preparation',undefined,'all-open')}>引っ越し準備チェックリストを開く</button>
      </section>,
    budget: <section key="budget" className="section">
        <div className="section-title"><h2>買い物予算</h2><button className="button secondary" onClick={() => open('items')}>買い物を見る</button></div>
        <div className="budget">
          <div className="budget-total"><span>支出見込み</span><strong>{yen(sums.actual + sums.pending)}</strong>{missingEstimate>0&&<small>金額未入力の品目を除く</small>}<small>実額入力済み {actualCount}/{purchaseTargets.length}件（購入対象）</small><small>現在の仮予算 {yen(sums.initial)}</small></div>
          <div><span>実額</span><strong>{yen(sums.actual)}</strong></div>
          <div><span>残りの仮予算</span><strong>{yen(sums.pending)}</strong></div>
        </div>
        {missingEstimate>0&&<p className="muted" role="status">実額・仮予算が未入力の購入対象が {missingEstimate} 件あります。表示中の支出見込みには金額が含まれていません。予算の内訳から確認できます。</p>}
        {sums.missingActual > 0 && <p className="muted">注文・購入済みで実額未入力の品目が {sums.missingActual} 件あります。</p>}
        <BudgetDetails visible={visible} open={open} meta={meta}/>
      </section>,
    purchase: <section key="purchase" className="section">
        <h2>買い物の確認</h2>
        <div className="progress-grid">{Object.entries(purchaseIssueLabels).map(([key,label])=><button className="progress-card" key={key} aria-label={`${label} ${purchase[key].length} 件`} onClick={()=>open('items',undefined,key)}><span>{label}</span><strong>{purchase[key].length}<small> 件</small></strong></button>)}</div>
        <p className="muted">未注文は購入対象・検討中を含みます。受取待ちと実額未入力は重なる場合があります。</p>
      </section>,
    progress: <section key="progress" className="section">
        <h2>準備の進み具合</h2>
        <div className="progress-grid">
          {[
            ['items', '所有・購入済み', items.filter(data=>listMatchesStatus('items',data,'owned')).length, items.length,'owned'],
            ['tasks', '手続き完了', tasks.filter(({data}) => listMatchesStatus('tasks',data,'done')).length, tasks.length,'done'],
            ['measurements', '採寸確認済み', measurements.filter(({data}) => listMatchesStatus('measurements',data,'done')).length, measurements.length,'done'],
          ].map(([kind, name, done, total, filter]) => (
            <button className="progress-card" key={kind} aria-label={`${name} ${done} / ${total} 件の一覧を表示`} onClick={() => open(kind,undefined,filter)}>
              <span>{name}</span><strong>{done} <small>/ {total} 件</small></strong>
              <progress value={done} max={total || 1} aria-label={`${name} ${done} / ${total} 件`} />
            </button>
          ))}
        </div>
        <p className="muted">登録全件に対する件数です（見送り・不要も総件数に含みます）。タップすると該当する項目を表示します。</p>
      </section>,
    chores: <section key="chores" className="section">
        <div className="section-title"><h2>定期家事・メンテナンス</h2><button className="button secondary" onClick={()=>open('chores')}>定期家事を開く</button></div>
        <p>期限超過 {chores.overdue} 件 ／ 今日が期限 {chores.today} 件</p>
        {restock.length>0&&<div><p>買い足しが必要な消耗品 {restock.length} 件</p><ul className="upcoming">{restock.slice(0,5).map(row=><li key={row.key}><button onClick={()=>open('chores',undefined,'restock')}>{row.data.title}</button></li>)}</ul>{restock.length>5&&<p className="muted">ほか {restock.length-5} 件</p>}</div>}
        {chores.due.length>0?<><p className="muted">期限超過を含む7日先までの予定：{chores.due.length} 件</p><ul className="upcoming">{chores.due.slice(0,5).map(row=><li key={row.key}><button onClick={()=>open('chores',undefined,'soon')}><span>{row.data.title}</span><time dateTime={row.data.nextDue} className={row.data.nextDue<today?'overdue':''}>{row.data.nextDue.replaceAll('-','/')}</time></button></li>)}</ul>{chores.due.length>5&&<p className="muted">ほか {chores.due.length-5} 件。定期家事の一覧で確認できます。</p>}</>:<p className="empty">期限超過・7日先までの有効な家事はありません。</p>}
      </section>,
    living: <LivingCostSummary key="living" rows={visible} open={open} edit={row=>open('guides',row,'guide-cost')}/>,
  };
  return <>{normalizeOrder(order,homeSections).map(key=>sections[key])}</>;
}

function Row({ row, meta, edit, inspect=edit, change, enabled, onDelete, detailed, category, targetRef, compactPurchase=false, savedReceipt=null, dismissReceipt }) {
  const { kind, data } = row;
  const [quickIssue,setQuickIssue]=useState(false);
  const quickLock=useRef(false);
  const [quickSaving,setQuickSaving]=useState(false);
  async function quickChange(patch){
    if(!enabled||quickLock.current)return;
    quickLock.current=true;setQuickSaving(true);setQuickIssue(false);
    try{if(!await change(row,patch))setQuickIssue(true)}
    catch{setQuickIssue(true)}
    finally{quickLock.current=false;setQuickSaving(false)}
  }
  const table = tables[kind];
  const label = data[table.title] || '無題';
  const href = safeUrl(data.url);
  const phoneHref = kind==='contacts' ? telHref(data.phone) : '';
  const issues = kind==='items' ? purchaseIssues(data) : [];
  const amountView = kind==='items' ? purchaseAmountPresentation(data) : null;
  const comparisonUrl = kind==='items' ? itemComparisonUrl(data) : '';
  const thumbnail=kind==='items'?data.thumbnail:'';
  const completed = complete(row,table.completion);
  const picker = kind === 'items' && data.status && !itemStatuses.includes(data.status)
    ? [data.status, ...itemStatuses] : itemStatuses;
  const summary = {
    items: [data.manufacturer, data.product, data.store, data.qty != null && data.qty !== '' ? `${data.qty} 点` : ''],
    tasks: [deadline(kind, data, meta), data.assignee, data.phase],
    measurements: [data.answer!==''&&data.answer!=null ? `${data.answer} ${data.unit ?? ''}`.trim() : '採寸結果：未入力', data.carryIn, data.impact],
    delivery: [deadline(kind, data, meta), data.location, data.condition],
    questions: [data.current, data.answer], contacts: [data.phone, data.hours],
    network: [data.provider, data.answer], guides: linkedFixedCostId(data)?['家計簿で管理中・金額は共用固定費画面で確認',data.detail]:[isPlainGuideMemo(data)?'':data.costBasis, data.detail, Number.isSafeInteger(data.amount)&&data.amount>=0 ? yen(data.amount) : ''],
  }[kind].filter(Boolean);
  // Compact purchase rows use the same underlying actions and data, not a second status model.
  if(compactPurchase){
    return <article className={'record record-compact purchase-compact-row'+(savedReceipt?' purchase-saved-row':'')}>
      <div className="purchase-compact-top"><h3><button className={'text-button'+(targetRef?' saved-purchase-target':'')} ref={targetRef} onClick={()=>edit(row)}>{label}</button></h3><button type="button" className="button secondary purchase-edit-icon" aria-label={label+'を編集'} onClick={()=>edit(row)}><svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M12 20H4v-8L15 1l8 8-11 11zM13 3l8 8"/></svg></button></div>
      <div className="purchase-compact-meta"><div className="record-amount"><small>{amountView.label}</small><strong>{amountView.amount==null?(amountView.target?'未入力':'—'):yen(amountView.amount)}</strong></div><span className="tag" data-purchase-target={amountView.target?'in':'out'}>{amountView.target?'購入対象':'購入対象外'}</span><span className="tag purchase-group-tag">{ownedWithPendingPurchase(data)?'所有・追加分検討中':purchaseGroupLabels[purchaseDisplayGroup(data)]}</span></div>
      {savedReceipt&&<div className="purchase-inline-receipt"><span>登録済み・{savedReceipt.category}</span><button type="button" className="button secondary" onClick={dismissReceipt}>登録結果を閉じる</button></div>}
      {issues.length>0&&<p className="purchase-compact-issues">{issues.map(key=>key==='buy'&&ownedWithPendingPurchase(data)?'所有・追加購入予定（追加分は未注文）':purchaseIssueLabels[key]).join(' ・ ')}</p>}
      <details className="record-more purchase-compact-details"><summary>詳細・操作</summary>
        {data[table.group]&&<p className="record-category">{category}</p>}
        {thumbnail&&<ItemPhoto key={thumbnail} value={thumbnail} className="purchase-thumbnail" alt={label+"の登録写真"} placeholder={<p className="muted">写真を表示できません</p>}/>}
        {summary.length>0&&<p className="record-summary">{summary.join(' ・ ')}</p>}
        {data.notes&&<p className="record-note">{data.notes}</p>}
        <OfferComparison offers={data.offers}/>
        <div className="record-actions">
          <select aria-label={label+'の購入状況'} value={data.status??''} disabled={!enabled||quickSaving} onChange={event=>void quickChange(itemStatusPatch(data,'status',event.target.value))}><option value="">購入状況</option>{picker.map(option=><option key={option}>{option}</option>)}</select>
          <button className={completed?'button completed':'button secondary'} aria-label={label+'の確認作業を切り替え'} aria-pressed={Boolean(completed)} disabled={!enabled||quickSaving} onClick={()=>void quickChange({[table.completion]:!completed})}>{completed?'確認済み':'未確認'}</button>
          {comparisonUrl&&<a className="button secondary" href={comparisonUrl} target="_blank" rel="noopener noreferrer">価格.comで比較</a>}
          {href&&<a className="button secondary" href={href} target="_blank" rel="noopener noreferrer">登録済み商品ページ</a>}
          <button className="button text-danger" disabled={!enabled} onClick={()=>onDelete(row)}>削除</button>
        </div>
      </details>
      {quickIssue&&<p className="alert" role="alert">変更を確認できませんでした。現在の表示と画面上部の案内を確認して、もう一度お試しください。</p>}
    </article>;
  }
  return <article className={`record ${detailed?'record-detailed':'record-compact'}`}>
    <div className="record-main">
      <div>{thumbnail&&<ItemPhoto key={thumbnail} value={thumbnail} className="purchase-thumbnail" alt={label+"の登録写真"} placeholder={<p className="muted">写真を表示できません</p>}/> }{data[table.group] && <p className="record-category">{category}</p>}
        <h3><button className={'text-button'+(targetRef?' saved-purchase-target':'')} ref={targetRef} onClick={event => inspect(row,event.currentTarget)}>{label}</button></h3>
        {summary.length > 0 && <p className="record-summary">{summary.join(' ・ ')}</p>}
      </div>
      {kind === 'items' && <div className="record-amount">
        <small>{amountView.label}</small>
        <strong>{amountView.amount==null?(amountView.target?'未入力':'—'):yen(amountView.amount)}</strong>
        <span className="tag" data-purchase-target={amountView.target?'in':'out'}>{amountView.target?'購入対象':'購入対象外'}</span>
      </div>}
    </div>
    {issues.length>0 && <p className="muted">確認：{issues.map(key=>key==='buy'&&ownedWithPendingPurchase(data)?'追加分は未注文':purchaseIssueLabels[key]).join(' ・ ')}</p>}
    {kind === 'items' && data.notes && detailed && <p className="record-note">{data.notes}</p>}
    {kind === 'items' && <OfferComparison offers={data.offers}/>}
    <div className="record-actions">
      <button className="button secondary" aria-label={label + 'を編集'} onClick={event=>edit(row,event.currentTarget)}>編集</button>
      {kind === 'items' && <select aria-label={`${label}の購入状況`} value={data.status ?? ''} disabled={!enabled||quickSaving}
        onChange={(event) => void quickChange(itemStatusPatch(data,'status',event.target.value))}>
        <option value="">購入状況</option>
        {picker.map((option) => <option key={option}>{option}</option>)}
      </select>}
      {kind !== 'items' && data.status && <span className="tag">{kind==='tasks'&&(data.status==='完了')!==Boolean(completed)?'状態要確認':data.status}</span>}
      {table.completion && <button className={completed ? 'button completed' : 'button secondary'}
        aria-label={`${label}の${kind==='items'?'確認作業':table.completion === 'checked' ? '確認' : '完了'}を切り替え`}
        aria-pressed={Boolean(completed)} disabled={!enabled||quickSaving}
        onClick={() => void quickChange(kind==='tasks'?taskProgressPatch(data,'completed',!completed):{ [table.completion]: !completed })}>
        {kind==='items'?'確認作業：':''}{completed ? '✓ ' : ''}{kind==='items'||table.completion === 'checked' ? (completed?'確認済み':'未確認') : (completed?'完了済み':'未完了')}
      </button>}
      {kind === 'items' && <span className="tag">{ownedWithPendingPurchase(data)?'所有・追加購入予定':broadStatusLabels[itemDisplayStatus(data)]}</span>}
      {comparisonUrl&&<a className="button secondary" href={comparisonUrl} target="_blank" rel="noopener noreferrer">価格.comで比較</a>}
      {phoneHref && <a className="button secondary" href={phoneHref} aria-label={label+'に電話する（'+data.phone+'）'}>電話する</a>}
      {href && <a className="button secondary" href={href} target="_blank" rel="noopener noreferrer">{kind==='items'?'登録済み商品ページ':'リンク'}</a>}
      <details className="record-more"><summary>詳細・操作</summary>{kind==='items'&&!detailed&&data.notes&&<p className="record-note">{data.notes}</p>}<button className="button text-danger" disabled={!enabled} onClick={() => onDelete(row)}>削除</button></details>
    </div>
    {quickIssue&&<p className="alert" role="alert">変更を確認できませんでした。現在の表示と画面上部の案内を確認して、もう一度お試しください。</p>}
  </article>;
}

export function List(props){
 if(props.live&&props.kind==='items'&&props.view?.status==='wishlist')return <WishlistCards {...props}/>;
 return <StandardList {...props}/>;
}
function StandardList({ kind, rows, meta, edit, inspect=edit, add, change, enabled, onDelete, view, patchView, purchaseReview, saveCategoryLayout, saveBatch, sharedCosts, live=false, demo=false, landedItem=null, dismissReceipt, headingRef, sharedCatalog=null, openContracts=null, today='' }) {
  const [selecting,setSelecting]=useState(false),[selected,setSelected]=useState([]),[destination,setDestination]=useState(''),[moveError,setMoveError]=useState(''),[moving,setMoving]=useState(false);
  const [moveNotice,setMoveNotice]=useState(''),[purposeDestination,setPurposeDestination]=useState('');
  const canFilterPurpose=kind==='items'&&Array.isArray(sharedCatalog)&&sharedCatalog.length>0;
  const canAssignPurpose=canFilterPurpose;
  const purposeNames=useMemo(()=>new Map((canFilterPurpose?sharedCatalog:[]).map(p=>[p.id,p.name])),[canFilterPurpose,sharedCatalog]);
  const requestedPurpose=view.purposeFilter??'';
  const purposeFilter=canFilterPurpose&&(requestedPurpose==='unclassified'||purposeNames.has(requestedPurpose))?requestedPurpose:'';
  const purposeLabel=purposeFilter==='unclassified'?'未分類':purposeNames.get(purposeFilter);
  const purposeBudget=useMemo(()=>purposeFilter?readSharedPurchaseTotals(rows,sharedCatalog):null,[purposeFilter,rows,sharedCatalog]);
  const purposeSubtotal=purposeBudget?.totals?.groups.find(g=>g.id===(purposeFilter==='unclassified'?null:purposeFilter));
  const matchesPurpose=data=>!purposeFilter||(purposeFilter==='unclassified'?!purposeNames.has(data.purposeId):data.purposeId===purposeFilter);
  const [trashConfirm,setTrashConfirm]=useState(false);
  const moveLock=useRef(false);
  // Explicit category navigation should reveal the new list, not retain the old scroll offset.
  const scrollAfterCategoryAction=useRef(false),pageStatusRef=useRef(null),focusAfterPage=useRef(false);
  useLayoutEffect(()=>{if(scrollAfterCategoryAction.current){scrollAfterCategoryAction.current=false;window.scrollTo(0,0)}});
  // Page changes land on the range summary (like preparation), not on a lost focus at the page bottom.
  useLayoutEffect(()=>{if(focusAfterPage.current){focusAfterPage.current=false;pageStatusRef.current?.focus({preventScroll:true});pageStatusRef.current?.scrollIntoView({block:'center'})}});
  const movePage=next=>{focusAfterPage.current=true;patchView({page:next})};
  const [matchesSearch]=useState(createListSearchMatcher);
  const initialStatus=listDefaultStatus(kind);
  const resetFilterLabel=initialStatus!=='open'?'絞り込みを解除'
    :kind==='tasks'?'初期表示（未完了）に戻す'
    :kind==='delivery'?'初期表示（未受取）に戻す':'初期表示（未確認）に戻す';
  const {detailed=false,search='',group='',status=initialStatus,sort=kind==='tasks'||kind==='delivery'?'due':'updated',page=0,layout='auto'}=view;
  const setSearch=search=>patchView({search,page:0});
  const setGroup=group=>patchView({group,page:0});
  const returnToCategories=()=>{if(moving)return;scrollAfterCategoryAction.current=true;patchView({group:'',layout:kind==='items'&&!search.trim()?'categories':'auto',page:0})};
  // The goods entry is a scope (exclude wishlist), not just one status value:
  // status chips filter inside it instead of silently widening to all items.
  // 'owned' is the existing broad status, shown as its own chip beside the
  // plan groups; it keeps the goods scope the same way they do.
  const purchaseScopedStatuses=['plan-buy','plan-arranged','owned','plan-skipped'];
  const purchaseGroupStatus=purchaseScopedStatuses.includes(status);
  const goodsScope=live&&kind==='items'&&(status==='goods'||purchaseGroupStatus&&view.goodsScope===true);
  const setStatus=next=>patchView({status:next===''&&goodsScope?'goods':next,page:0,...(kind==='items'?{layout:'flat',goodsScope:next==='goods'||next===''&&goodsScope?true:purchaseScopedStatuses.includes(next)?goodsScope:false}:{})});
  const setSort=sort=>patchView({sort,page:0});
  const table = tables[kind];
  const categoryOf=useMemo(()=>categoryNameForList(kind,meta),[kind,meta]);
  const entries=useMemo(()=>categoryEntries(kind,rows,meta),[kind,rows,meta]);
  const groups=useMemo(()=>entries.map(e=>e.name),[entries]);
  const canComplete=kind!=='items'&&(Boolean(table.completion)||kind==='delivery');
  const doneCount=useMemo(()=>canComplete?rows.filter(({data})=>listComplete(kind,data)).length:0,[canComplete,rows,kind]);
  const query = normalizeSearch(search).trim();
  const guideCounts=useMemo(()=>kind==='guides'?{memo:rows.filter(({data})=>listMatchesStatus(kind,data,'guide-memo')).length,cost:rows.filter(({data})=>listMatchesStatus(kind,data,'guide-cost')).length}:null,[kind,rows]);
  const guideDraft=status==='guide-memo'?{costBasis:'集計対象外'}:status==='guide-cost'?{topic:'固定費'}:undefined;
  const contractRef=useMemo(()=>{if(kind!=='guides'||!live)return null;const {entries}=contractDeadlineRows(rows);const next=entries.find(e=>e.day);return {count:new Set(entries.map(e=>e.row.key)).size,next,candidates:contractCandidates(rows).length}},[kind,live,rows]);
  // Only carry an explicitly selected, valid purpose into a new editable draft.
  const itemDraft=kind==='items'?{
    ...(group&&groups.includes(group)?{category:group==='未分類'?'':group}:{}),
    ...(purposeFilter&&purposeNames.has(purposeFilter)?{purposeId:purposeFilter}:{}),
  }:undefined;
  const addDraft=kind==='guides'?guideDraft:itemDraft&&Object.keys(itemDraft).length?itemDraft:undefined;
  const fixedPage=live&&kind==='guides'&&status==='guide-cost';
  const wishlistPage=live&&kind==='items'&&status==='wishlist';
  const memoPage=live&&kind==='guides'&&status==='guide-memo';
  const goodsPage=goodsScope;
  const guideAddLabel=status==='guide-memo'?'生活メモ':status==='guide-cost'?'固定費の見積もり':'生活情報';
  // Search with no match can become a new record without retyping the name.
  // The editor accepts a draft for every kind, so contacts and questions
  // carry the search text over too; retired kinds (delivery/network) do not.
  const searchText=search.trim().slice(0,200);
  const searchAddDraft=searchText&&['items','tasks','measurements','guides','contacts','questions'].includes(kind)&&!rows.some(row=>String(row.data[table.title]??'').trim()===searchText)?{...addDraft,[table.title]:searchText}:null;
  const searchAddLabel=wishlistPage?'ほしい物':kind==='items'?'購入品':kind==='guides'?guideAddLabel:table.label;
  const searchAddButton=searchAddDraft&&<button type="button" className="button secondary" disabled={!enabled||moving} onClick={()=>add(searchAddDraft)}>「{searchText.length>60?searchText.slice(0,60)+'…':searchText}」を{searchAddLabel}として追加</button>;
  // Changes to selection, page, or save state must not repeat filtering and sorting.
  const filtered=useMemo(()=>{
    const terms=searchTerms(query);
    const matching=rows.filter(({data})=>
      (!group||group===categoryOf(data))&&listMatchesStatus(kind,data,status)&&(!goodsScope||listMatchesStatus(kind,data,'goods'))&&matchesPurpose(data)&&
      (!terms.length||matchesSearch(data,categoryOf(data),terms)));
    return sort==='due'?sortByEffectiveDay(matching,kind,meta):matching.sort((a,b)=>{
      if(sort==='updated')return (b.updatedAt?.toMillis()??0)-(a.updatedAt?.toMillis()??0);
      if(sort==='amount')return ((hasActual(b.data)?b.data.actualPrice:b.data.estimatedPrice)||0)-((hasActual(a.data)?a.data.actualPrice:a.data.estimatedPrice)||0);
      if(sort==='group')return ja.compare(categoryOf(a.data),categoryOf(b.data));
      return ja.compare(a.data[table.title]??'',b.data[table.title]??'');
    });
  },[rows,kind,meta,categoryOf,group,status,goodsScope,query,sort,matchesSearch,table.title,purposeFilter,purposeNames]);
  // Count each category under the current search/status, ignoring only the selected category.
  const categoryChipCounts=useMemo(()=>{
    if(!live||kind!=='items')return null;
    const counts=new Map(),terms=searchTerms(query);let total=0;
    for(const {data} of rows){
      const name=categoryOf(data);
      if(!listMatchesStatus(kind,data,status)||goodsScope&&!listMatchesStatus(kind,data,'goods')||!matchesPurpose(data)||terms.length&&!matchesSearch(data,name,terms))continue;
      counts.set(name,(counts.get(name)||0)+1);total++;
    }
    return {counts,total};
  },[live,kind,rows,categoryOf,status,goodsScope,query,matchesSearch,purposeFilter,purposeNames]);
  // Status chip counts ignore only the selected status, mirroring the
  // category chips: search, category, purpose and the goods scope still
  // apply, so each count is what tapping that chip would show. 'owned'
  // overlaps the plan groups (an owned item with a pending additional
  // purchase counts as both owned and 検討中), so chips need not sum up.
  const purchaseStatusCounts=useMemo(()=>{
    if(!live||kind!=='items')return null;
    const counts={'':0,'plan-buy':0,'plan-arranged':0,owned:0,'plan-skipped':0};
    const terms=searchTerms(query);
    for(const {data} of rows){
      if(group&&group!==categoryOf(data))continue;
      if(goodsScope&&!listMatchesStatus(kind,data,'goods'))continue;
      if(!matchesPurpose(data))continue;
      if(terms.length&&!matchesSearch(data,categoryOf(data),terms))continue;
      counts['']++;
      for(const key of purchaseScopedStatuses)if(listMatchesStatus(kind,data,key))counts[key]++;
    }
    return counts;
  },[live,kind,rows,categoryOf,group,goodsScope,query,matchesSearch,purposeFilter,purposeNames]);
  const showEmpty=categoryKinds.includes(kind)&&entries.some(e=>e.count===0);
  const byGroup=useMemo(()=>{
    const counts=new Map();
    for(const row of filtered){const name=categoryOf(row.data);counts.set(name,(counts.get(name)||0)+1)}
    if(showEmpty&&!query&&!group)for(const e of entries)if(e.count===0)counts.set(e.name,0);
    return counts;
  },[filtered,categoryOf,showEmpty,query,group,entries]);
  const explicitLayout=kind==='items'&&['categories','flat'].includes(layout);
  const canChooseLayout=!query&&!group&&(explicitLayout||((filtered.length>pageSize||showEmpty)&&!['buy','receive','amount'].includes(status)));
  const categoryView=canChooseLayout&&layout!=='flat'&&!selecting;
  const hasFilters=Boolean(search||group||purposeFilter||status!==initialStatus||(['tasks','delivery'].includes(kind)&&sort!=='due'));
  const resetFilters=()=>patchView({search:'',group:'',status:goodsScope?'goods':initialStatus,purposeFilter:'',page:0,...(['tasks','delivery'].includes(kind)?{sort:'due',layout:'flat'}:{})});
  const purchaseStatusName=({...purchaseGroupLabels,wishlist:'ほしい物',goods:'購入・所有品',consider:'検討・手配中',owned:'所有・購入済み',skipped:'見送り・不要',buy:'未注文',receive:'受取待ち',amount:'実額未入力'})[status]??'全状態';
  const emptyPurchase=kind==='items'&&filtered.length===0;
  // Only a truly empty simple list, in every layout (standard/portal/legacy):
  // retain controls when filters or saved categories exist, so a filtered or
  // category-managed list never loses its way back. Items/guides keep their
  // dedicated empty notices and usage controls.
  const emptyList=['contacts','tasks','delivery','measurements','questions'].includes(kind)&&rows.length===0&&!hasFilters&&!showEmpty&&!selecting;
  const emptyPurchaseNotice=emptyPurchase&&<section className="record" aria-label="買い物の検索結果"><p className="empty">{rows.length?'条件に一致する項目がありません。':'項目はまだありません。'}</p>{hasFilters&&<><p className="muted">検索：{search.trim()||'指定なし'} ／ 分類：{group||'全分類'} ／ 状態：{purchaseStatusName}{purposeLabel?' ／ 目的：'+purposeLabel:''}</p><button type="button" className="button secondary" disabled={moving} onClick={resetFilters}>{resetFilterLabel}</button><p className="muted">並び順は保持します。</p></>}{!rows.length&&<button type="button" className="button secondary" disabled={!enabled} onClick={()=>add(addDraft)}>最初の品目を追加</button>}{searchAddButton}</section>;
  const pages=Math.max(1,Math.ceil(filtered.length/pageSize));
  const currentPage=Math.max(0,Math.min(page,pages-1));
  const pageRows=filtered.slice(currentPage*pageSize,(currentPage+1)*pageSize);
  const savedTarget=useRef(null),handledLanding=useRef(null);
  // Only the explicit post-save landing may change page/focus; later filter edits remain user-controlled.
  useEffect(()=>{
    if(!landedItem){handledLanding.current=null;return;}
    if(handledLanding.current===landedItem.id)return;
    if(kind!=='items'||search!==landedItem.name||group||status||purposeFilter||layout!=='flat'||selecting){handledLanding.current=landedItem.id;return;}
    const index=filtered.findIndex(row=>row.data.id===landedItem.id);
    if(index<0)return;
    const targetPage=Math.floor(index/pageSize);
    if(targetPage!==currentPage){patchView({page:targetPage});return;}
    if(!savedTarget.current)return;
    handledLanding.current=landedItem.id;
    savedTarget.current.focus({preventScroll:true});
    savedTarget.current.scrollIntoView({block:'center'});
  },[landedItem,kind,search,group,status,purposeFilter,layout,selecting,filtered,currentPage,patchView]);
  useEffect(()=>{setSelected([]);setMoveError('')},[search,group,status,sort,page,purposeFilter]);
  const selection=selected.filter(s=>pageRows.some(r=>r.key===s.key));
  const selectionStale=selected.some(s=>!pageRows.some(r=>r.key===s.key&&r.revision===s.revision));
  const toggleRow=(row,checked)=>setSelected(old=>checked?[...old.filter(s=>s.key!==row.key),{key:row.key,revision:row.revision}]:old.filter(s=>s.key!==row.key));
  async function moveSelected(){
    if(!enabled||moving||moveLock.current||!selection.length||!destination)return;
    if(selectionStale){setMoveError('選択後に項目や表示位置が更新されました。選択し直してください。');return}
    if(destination!=='未分類'&&!groups.includes(destination)){setMoveError('移動先の分類が変わりました。選択し直してください。');return}
    const chosen=selection.map(s=>pageRows.find(r=>r.key===s.key&&r.revision===s.revision));
    if(chosen.some(r=>!r)){setMoveError('選択後に項目が更新されました。選択し直してください。');return}
    const changes=chosen.filter(r=>categoryOf(r.data)!==destination).map(r=>({record:{...r,data:{...r.data,category:destination==='未分類'?'':destination}},revision:r.revision}));
    if(!changes.length){
      setMoveError('');
      setMoveNotice('選択した項目はすべて「'+destination+'」にあります。別の分類を選べます。');
      return;
    }
    if(!window.confirm(changes.length+'件を「'+destination+'」に移動しますか？'))return;
    moveLock.current=true;setMoving(true);setMoveError('');setMoveNotice('');
    try{
      await saveBatch(changes);
      setMoveNotice(changes.length+'件を「'+destination+'」に移動しました。');
      setSelected([]);setSelecting(false);setDestination('');setPurposeDestination('');
    }catch(e){setMoveError(e.message)}finally{moveLock.current=false;setMoving(false)}
  }
  async function movePurposeSelected(){
    if(!canAssignPurpose||!enabled||moving||moveLock.current||!selection.length||!purposeDestination)return;
    if(selectionStale){setMoveError('選択後に項目や表示位置が更新されました。選択し直してください。');return}
    const purposeId=purposeDestination==='unclassified'?null:purposeDestination;
    const label=purposeId===null?'未分類':sharedCatalog.find(p=>p.id===purposeId)?.name;
    if(!label){setMoveError('目的の大分類が変更されました。選択し直してください。');return}
    let plan;
    try{plan=planPurchasePurposeBatch(pageRows,selection,purposeId,sharedCatalog)}
    catch(e){setMoveError(e.message);return}
    if(!plan.changedCount){setMoveNotice('選択した項目はすべて目的「'+label+'」にあります。');setMoveError('');return}
    if(!window.confirm(plan.changedCount+'件の目的の大分類を「'+label+'」に変更しますか？ 商品分類・金額は変更しません。'))return;
    moveLock.current=true;setMoving(true);setMoveError('');setMoveNotice('');
    try{
      await saveBatch(plan.changes);
      setMoveNotice(plan.changedCount+'件の目的の大分類を「'+label+'」に変更しました。');
      setSelected([]);setSelecting(false);setDestination('');setPurposeDestination('');
    }catch(e){setMoveError(e.message)}finally{moveLock.current=false;setMoving(false)}
  }
  // Heading count: numerator is the filtered rows; the denominator is the
  // unfiltered total for this list (guides memo/cost are scoped subsets).
  const listTotal=kind==='guides'&&status==='guide-cost'?guideCounts.cost:kind==='guides'&&status==='guide-memo'?guideCounts.memo:goodsScope?rows.filter(({data})=>listMatchesStatus(kind,data,'goods')).length:rows.length;
  const listTotalLabel=kind==='guides'&&status==='guide-cost'?'固定費・見積もり全':kind==='guides'&&status==='guide-memo'?'生活メモ全':'全';
  const listCountLabel=filtered.length===listTotal?listTotalLabel+listTotal+'件':listTotalLabel+listTotal+'件中'+filtered.length+'件表示';
  const bulkControls=saveBatch&&<div className="row bulk-controls"><button type="button" className="button secondary" aria-pressed={selecting} disabled={!enabled||moving} onClick={()=>{if(categoryView)scrollAfterCategoryAction.current=true;setSelecting(!selecting);setSelected([]);setDestination('');setPurposeDestination('');setMoveError('');setMoveNotice('')}}>{selecting?'選択モードを終了':kind==='items'?'複数選択・分類変更':'複数選択・削除'}</button></div>;
  return <section>
    <div className="section-title list-title"><h2 ref={headingRef} tabIndex={headingRef?-1:undefined}>{fixedPage?'固定費':memoPage?'生活メモ':wishlistPage?'ほしい物':goodsPage?'購入・備品':live&&kind==='network'?(status==='done'?'確認済みの住まいの記録':'住まいの確認'):table.label}</h2><span className="muted">{listCountLabel}</span><button className="button primary" onClick={()=>add(addDraft)} disabled={!enabled}>＋ {kind==='guides'?guideAddLabel:wishlistPage?'ほしい物':goodsPage?'購入・備品':live&&kind==='network'?'住まいの記録':table.label}に追加</button></div>
    {live&&purposeLabel&&<section className="data-card" aria-label="選択した目的の購入予算"><h3>{purposeLabel}の購入予算</h3>{purposeSubtotal?<><p>支出見込み <strong>{yen(purposeSubtotal.actual+purposeSubtotal.pending)}</strong> ／ 購入対象 {purposeSubtotal.count}件</p><p className="muted">実額 {yen(purposeSubtotal.actual)} ／ 残りの仮予算 {yen(purposeSubtotal.pending)}{purposeSubtotal.missingEstimate>0?' ／ 金額未入力 '+purposeSubtotal.missingEstimate+'件を除く':''}</p><p className="muted">この目的の全購入対象（商品分類・状態・検索による絞り込み前）。</p></>:<p role="status">目的別予算を確認できません。全体の購入予算をご確認ください。</p>}</section>}
    {live&&kind==='items'&&<div className="list-counts" role="group" aria-label="買い物の管理画面"><button type="button" className="button secondary" onClick={()=>patchView({status:'wishlist',goodsScope:false,group:'',search:'',purposeFilter:'',page:0,layout:'flat'})}>ほしい物を開く（{rows.filter(r=>!r.deleted&&listMatchesStatus('items',r.data,'wishlist')).length}件）</button></div>}
    {fixedPage&&<>{contractRef&&openContracts&&<section className="data-card" aria-label="契約期限の正本"><p className="muted">契約・保険・保証の期限の正本は「保険・契約・保証」です。ここでは金額だけを確認します。{contractRef.next?'直近の期限：'+contractRef.next.label+' '+(contractRef.next.day<today?'期限超過 ':contractRef.next.day===today?'今日 ':'')+contractRef.next.day.replaceAll('-','/')+'（'+(contractRef.next.row.data.title||'無題')+'）。':'登録済みの期限はありません。'}{contractRef.candidates>0?'期限未登録の候補が'+contractRef.candidates+'件あります。':''}</p><button type="button" className="button secondary" onClick={openContracts}>保険・契約・保証の期限を見る ›</button></section>}<LivingCostSummary rows={rows} edit={edit} compact/><>{sharedCosts}</></>}
    {emptyList?<p className="empty">{table.label}はまだありません。{enabled?'上の追加ボタンから登録できます。':''}</p>:!fixedPage&&listHelp[kind]&&<p className="muted">{listHelp[kind]}</p>}
    {kind==='items'&&status==='buy'&&<p className="muted">{unplacedOrderHelp}</p>}
    {kind==='guides'&&!fixedPage&&<section className="data-card" aria-label="生活情報の使い分け"><h3>暮らしの参照・見積もり</h3><p className="muted">契約・保証の期限の正本は「保険・契約・保証」、継続する固定費の金額の正本は家計簿です。ここは参照メモと入居準備の費用見積もりで、期限はここでは管理しません。{contractRef?.next?'直近の期限：'+contractRef.next.label+' '+(contractRef.next.day<today?'期限超過 ':contractRef.next.day===today?'今日 ':'')+contractRef.next.day.replaceAll('-','/')+'（'+(contractRef.next.row.data.title||'無題')+'）。':''}{contractRef?.candidates>0?'期限未登録の候補が'+contractRef.candidates+'件あります。':''}</p>{openContracts&&<button type="button" className="button secondary" onClick={openContracts}>保険・契約・保証の期限を見る ›</button>}<div className="list-counts" role="group" aria-label="用途">{[['guide-memo','生活メモ',guideCounts.memo],['guide-cost','固定費・見積もり',guideCounts.cost],['','すべて',rows.length]].map(([key,label,count])=><button type="button" key={key} className="button secondary" aria-pressed={status===key} onClick={()=>patchView({status:key,group:'',search:'',page:0})}>{label} {count}件</button>)}</div><p className="muted">{status==='guide-memo'?'設備の使い方、契約・利用のメモなど、後で見返す情報。期限付きの作業はその他の準備チェックリストへ。「すべて」は固定費・見積もり'+guideCounts.cost+'件を含む合計です。':status==='guide-cost'?'入居前後の費用見積もりを確認します。継続的な固定費は家計簿で管理します。対応付け済みの費用は旧金額を集計しません。実際の支出計上とは別です。':'生活メモは参照用、固定費は見積もり用です。連絡先・採寸・期限付き手続きはその他へ。'}</p></section>}
    {canComplete&&!emptyList&&<div className="list-counts">{kind==='measurements'&&<button type="button" className="button secondary" aria-pressed={status===''} onClick={()=>setStatus('')}>すべて {rows.length}件</button>}<button type="button" className="button secondary" aria-pressed={status==='open'} onClick={()=>setStatus('open')}>未完了・未確認 {rows.length-doneCount}件</button><button type="button" className="button secondary" aria-pressed={status==='done'} onClick={()=>setStatus('done')}>完了・確認済み {doneCount}件</button></div>}
    {kind==='items'&&group&&<div className="purchase-category-return" aria-label="現在の買い物分類"><button type="button" className="button secondary" disabled={moving} onClick={returnToCategories}>{query?'全分類で検索する':'‹ 分類一覧に戻る'}</button><span title={group}>{group}</span></div>}
    {purchaseStatusCounts&&<><div className="purchase-group-chips" role="group" aria-label="購入状態の絞り込み" aria-describedby="purchase-status-chip-help">{[['','全状態'],['plan-buy',purchaseGroupLabels['plan-buy']],['plan-arranged',purchaseGroupLabels['plan-arranged']],['plan-skipped',purchaseGroupLabels['plan-skipped']],['owned','所有・購入済み']].map(([value,label])=><button type="button" key={value} className="button secondary" aria-pressed={value===''?status===''||status==='goods':status===value} disabled={moving} onClick={()=>setStatus(value===''&&goodsScope?'goods':value)}>{label} <span className="purchase-chip-count">{purchaseStatusCounts[value]}件</span></button>)}</div><p id="purchase-status-chip-help" className="purchase-chip-help">所有・購入済みは他の状態にも含まれます。</p></>}
    {categoryChipCounts&&!categoryView&&<><p className="purchase-chip-help">商品分類（{query||status||purposeFilter?'現在の絞り込みでの件数':'全件の件数'}・横にスクロールできます）</p><div className="purchase-group-chips purchase-category-chips" role="group" aria-label="商品分類の絞り込み">{[['','全分類',categoryChipCounts.total],...Array.from(new Set([...groups,...(group?[group]:[])])).map(name=>[name,name,categoryChipCounts.counts.get(name)||0])].map(([value,label,count])=><button type="button" key={value} className="button secondary" aria-pressed={group===value} disabled={moving} onClick={()=>patchView({group:value,page:0,layout:'flat'})}>{label} <span className="purchase-chip-count">{count}</span></button>)}</div></>}
    {!emptyList&&<div className="list-controls" aria-label="一覧の表示条件">
    <div className={"filters"+(live&&kind==='items'?" purchase-search-filters":"")}>
      <input type="search" aria-label="項目を検索" placeholder={group?`${group}内を検索`:"項目名・分類・メモなど"} value={search} disabled={moving} onChange={(event) => setSearch(event.target.value)} />
      {live&&kind==='items'?<details className="purchase-advanced-filters"><summary>詳細な絞り込み・並び順 <span className="muted">（{purchaseStatusName}{purposeLabel?'・目的：'+purposeLabel:''}・{({updated:'更新順',title:'名前順',group:'分類順',amount:'金額順',due:'期限順'})[sort]??'更新順'}）</span></summary><div className="purchase-advanced-controls">
      {canFilterPurpose&&<select aria-label="購入品の大分類で絞り込む" value={purposeFilter} disabled={moving} onChange={event=>patchView({purposeFilter:event.target.value,page:0,layout:'flat'})}><option value="">全目的</option><option value="unclassified">未分類（目的）</option>{sharedCatalog.map(p=><option key={p.id} value={p.id}>{p.name}</option>)}</select>}
      <select aria-label="分類" value={group} disabled={moving} onChange={(event) => setGroup(event.target.value)}>
        <option value="">全分類</option>
        {group&&!groups.includes(group)&&<option value={group}>{group}（該当なし）</option>}
        {groups.map((value) => <option key={value}>{value}</option>)}
      </select>
      {kind!=='guides'&&<select aria-label="状態" value={status} disabled={moving} onChange={(event) => setStatus(event.target.value)}>
        <option value="">全状態</option>
        {canComplete&&<><option value="open">未完了・未確認</option><option value="done">完了・確認済み</option></>}
        {kind==='items'&&<>{live&&<><option value="goods">購入・所有品</option><option value="wishlist">ほしい物</option>{Object.entries(purchaseGroupLabels).map(([key,label])=><option key={key} value={key}>{label}</option>)}</>}<option value="consider">検討・手配中</option><option value="owned">所有・購入済み</option><option value="skipped">見送り・不要</option><optgroup label="購入の確認（詳細）"><option value="buy">未注文</option><option value="receive">受取待ち</option><option value="amount">実額未入力</option></optgroup></>}
      </select>}
      <select aria-label="並び順" value={sort} disabled={moving} onChange={(event) => setSort(event.target.value)}>
        <option value="updated">更新順</option>
        <option value="title">名前順</option>
        <option value="group">分類順</option>
        {(kind === 'tasks' || kind === 'delivery') && <option value="due">期限順</option>}
        {kind === 'items' && <option value="amount">金額順</option>}
      </select>
      </div></details>:<>      <select aria-label="分類" value={group} disabled={moving} onChange={(event) => setGroup(event.target.value)}>
        <option value="">全分類</option>
        {group&&!groups.includes(group)&&<option value={group}>{group}（該当なし）</option>}
        {groups.map((value) => <option key={value}>{value}</option>)}
      </select>
      {kind!=='guides'&&<select aria-label="状態" value={status} disabled={moving} onChange={(event) => setStatus(event.target.value)}>
        <option value="">全状態</option>
        {canComplete&&<><option value="open">未完了・未確認</option><option value="done">完了・確認済み</option></>}
        {kind==='items'&&<>{live&&<><option value="goods">購入・所有品</option><option value="wishlist">ほしい物</option>{Object.entries(purchaseGroupLabels).map(([key,label])=><option key={key} value={key}>{label}</option>)}</>}<option value="consider">検討・手配中</option><option value="owned">所有・購入済み</option><option value="skipped">見送り・不要</option><optgroup label="購入の確認（詳細）"><option value="buy">未注文</option><option value="receive">受取待ち</option><option value="amount">実額未入力</option></optgroup></>}
      </select>}
      <select aria-label="並び順" value={sort} disabled={moving} onChange={(event) => setSort(event.target.value)}>
        <option value="updated">更新順</option>
        <option value="title">名前順</option>
        <option value="group">分類順</option>
        {(kind === 'tasks' || kind === 'delivery') && <option value="due">期限順</option>}
        {kind === 'items' && <option value="amount">金額順</option>}
      </select></>}

    </div>
    <button className="button secondary display-toggle" aria-pressed={detailed} onClick={()=>patchView({detailed:!detailed})}>{detailed?'コンパクト表示にする':'詳細表示にする'}</button>
    {hasFilters&&!emptyPurchase&&<button className="button secondary" disabled={moving} onClick={resetFilters}>{resetFilterLabel}</button>}
    {canChooseLayout&&<button type="button" className="button secondary" aria-pressed={layout==='flat'} disabled={moving} onClick={()=>patchView({layout:layout==='flat'?(kind==='items'?'categories':'auto'):'flat',page:0})}>{layout==='flat'?'分類一覧を表示':'全分類の項目を表示'}</button>}
    {kind!=='items'&&group&&<button className="button secondary" disabled={moving} onClick={returnToCategories}>{query?'全分類で検索する':'‹ 分類一覧に戻る'}</button>}
    </div>}
    {kind==='guides'&&!fixedPage&&status!=='guide-memo'&&<>{sharedCosts}<LivingCostSummary rows={rows} edit={edit}/></>}
    {!emptyList&&!categoryView&&bulkControls}
    {moveNotice&&<p role="status">{moveNotice}</p>}
    {selecting&&<section className="record" aria-label={kind==='items'?'分類の一括変更':'項目の一括整理'}>
      <p className="muted">現在のページから選択します。選択した項目をまとめてゴミ箱へ移動できます。{kind==='items'?'分類変更もできます。':''}{canAssignPurpose?' 目的の大分類は商品分類とは別に変更できます。':''}</p>
      <label className="check-field"><input type="checkbox" checked={pageRows.length>0&&selection.length===pageRows.length} disabled={!enabled||moving||!pageRows.length} onChange={e=>setSelected(e.target.checked?pageRows.map(r=>({key:r.key,revision:r.revision})):[])}/>表示中の項目をすべて選択</label>
      <p>{selected.length}件選択中</p>{selectionStale&&<p role="alert" className="alert">選択した項目の内容または表示位置が変わりました。選択し直してください。</p>}{selected.length>0&&<button type="button" className="button secondary" disabled={moving} onClick={()=>{setSelected([]);setMoveError('')}}>選択をすべて解除</button>}{kind==='items'&&<><label>移動先の分類<select aria-label="移動先の分類" value={destination} disabled={!enabled||moving} onChange={e=>{setDestination(e.target.value);setMoveNotice('');setMoveError('')}}><option value="">選択してください</option>{[...new Set([...groups,'未分類'])].map(n=><option key={n} value={n}>{n}</option>)}</select></label>
      <button type="button" className="button primary" disabled={!enabled||moving||selectionStale||!selection.length||!destination} onClick={()=>void moveSelected()}>選択した{selected.length}件の分類を変更</button></>}
      {canAssignPurpose&&<><label>移動先の大分類（目的）<select aria-label="移動先の大分類（目的）" value={purposeDestination} disabled={!enabled||moving} onChange={e=>{setPurposeDestination(e.target.value);setMoveNotice('');setMoveError('')}}><option value="">選択してください</option><option value="unclassified">未分類</option>{sharedCatalog.map(p=><option key={p.id} value={p.id}>{p.name}</option>)}</select></label><button type="button" className="button secondary" disabled={!enabled||moving||selectionStale||!selection.length||!purposeDestination} onClick={()=>void movePurposeSelected()}>選択した{selected.length}件の目的を変更</button></>}
      <button type="button" className="button text-danger" disabled={!enabled||moving||selectionStale||!selection.length} onClick={()=>setTrashConfirm(true)}>選択した{selection.length}件をゴミ箱へ</button>
      {moving&&<p role="status" className="muted">分類を変更中…</p>}
      {moveError&&<p role="alert" className="alert">{moveError}</p>}
    </section>}
    {emptyPurchaseNotice}
    {categoryView?<div className={`category-overview${kind==='items'?' purchase-category-overview':''}`} aria-label="分類一覧"><p className="muted">{kind==='items'?'分類を選ぶか、上の検索欄で探す。':'分類を選んで品目を表示します。検索は全分類から探せます（分類指定時はその分類内）。'}</p>{kind==='items'&&<p className="muted">分類一覧{status?'（絞り込み中：'+purchaseStatusName+'）':''}</p>}{byGroup.size===0&&!emptyPurchase&&<p className="empty">条件に一致する項目がありません。</p>}{[...byGroup].sort(([a],[b])=>ja.compare(a,b)).map(([name,count])=><button type="button" className="category-link" key={name} onClick={()=>{scrollAfterCategoryAction.current=true;setGroup(name)}}><strong>{name}</strong><span>{count}件 ›</span></button>)}</div>:filtered.length > 0 ? <>
      {(!live||kind!=='items'||pages>1)&&<p ref={pageStatusRef} tabIndex={-1} className="muted" role="status">{currentPage*pageSize+1}〜{currentPage*pageSize+pageRows.length} / {filtered.length} 件</p>}
      <div className="record-list">{pageRows.map(row=>selecting?<div key={row.key} className="record"><label className="check-field"><input type="checkbox" aria-label={(row.data[table.title]||'無題')+'を選択'} checked={selection.some(s=>s.key===row.key)} disabled={!enabled||moving} onChange={e=>toggleRow(row,e.target.checked)}/><strong>{row.data[table.title]||'無題'}</strong></label><p className="muted">{categoryOf(row.data)}</p>{canAssignPurpose&&<p className="muted">目的：{sharedCatalog.find(p=>p.id===row.data.purposeId)?.name??'未分類'}</p>}</div>:<Row key={row.key} compactPurchase={live&&kind==='items'&&!detailed} savedReceipt={kind==='items'&&landedItem?.id===row.data.id?landedItem:null} dismissReceipt={dismissReceipt} targetRef={kind==='items'&&landedItem?.id===row.data.id?savedTarget:undefined} detailed={detailed} category={categoryOf(row.data)} row={row} meta={meta} edit={edit} inspect={inspect} change={change} enabled={enabled} onDelete={onDelete}/>)}</div>
      {pages>1&&<div className="list-pagination"><button type="button" className="button secondary" disabled={moving||currentPage===0} onClick={()=>movePage(currentPage-1)}>前の20件</button><span>{currentPage+1} / {pages}</span><button type="button" className="button secondary" disabled={moving||currentPage+1===pages} onClick={()=>movePage(currentPage+1)}>次の20件</button></div>}
    </> : !emptyPurchase&&!emptyList&&<div className="empty"><p>{rows.length ? '条件に一致する項目がありません。' : '項目はまだありません。'}</p>{searchAddButton}</div>}
    {categoryView&&kind==='items'&&<PurchaseCategoryCleanup rows={rows} meta={meta} enabled={enabled} save={saveCategoryLayout} afterSave={()=>patchView({group:'',page:0,layout:'categories'})}/>}
    {categoryView&&bulkControls}
    {trashConfirm&&<BulkTrashConfirm demo={demo} rows={pageRows} selected={selected} saveBatch={saveBatch} enabled={enabled} busy={moving} close={()=>setTrashConfirm(false)} done={n=>{setTrashConfirm(false);setSelected([]);setSelecting(false);setMoveNotice(n+'件をゴミ箱へ移動しました。')}}/>}
    {(kind==='items'||purchaseReview||categoryKinds.includes(kind)||kind==='guides')&&<section className="list-support" aria-label="一覧の管理・確認">
      <h3>管理・確認</h3>
    {purchaseReview}
    {categoryKinds.includes(kind)&&<CategoryManager kind={kind} rows={rows} meta={meta} enabled={enabled} save={saveCategoryLayout} afterSave={()=>patchView({group:'',page:0})}/>}
    
    </section>}
  </section>;
}
