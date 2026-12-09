import {useId, useState} from 'react';
import { costFields, offerTextFields, offerTotal, invalidOfferAmount, offerDiscountError, offerBudget, offerAfterPoints, summarizeOffers, MAX_OFFERS, MAX_OFFER_AMOUNT } from './offers.js';
import { safeUrl } from './model.js';
import { comparisonUrl } from './comparison-links.js';
const yen = n => new Intl.NumberFormat('ja-JP',{style:'currency',currency:'JPY',maximumFractionDigits:0}).format(n);
const knownPrice = offer => Number.isSafeInteger(offer.price) && offer.price >= 0 && offer.price <= 1_000_000_000;
export function OfferEditor({ value, set, adoptBudget, reviewTarget }) {
  const editorId = useId();
  const offers = Array.isArray(value) ? value : [];
  const update = (id, key, v) => set(offers.map(o => o.id === id ? {...o,[key]:v} : o));
  return <fieldset className="offer-editor"><legend ref={reviewTarget} tabIndex={-1}>メーカー・購入先の比較</legend>
    <p className="muted">価格は必要数量分の税込合計。送料・手数料・値引きがない場合は0、分からない場合は空欄。推奨は2人で選んだ候補の印です。</p>
    {offers.map((o,i) => {
      const total = offerTotal(o), budget = offerBudget(o);
      const discountError = offerDiscountError(o,total);
      const missing = costFields.filter(([key]) => o[key] == null).map(([,label]) => label);
      const missingId = editorId + '-missing-' + i;
      const provisional = adoptBudget && budget !== null && !budget.complete;
      return <div className="offer-card" key={o.id}>
      <h3>候補 {i+1}</h3>
      {offerTextFields.map(([key,label]) => <label key={key}>{label}{key === 'notes'
        ? <textarea rows="2" value={o[key] ?? ''} onChange={e=>update(o.id,key,e.target.value)} />
        : <input type={key === 'date'?'date':'text'} required={key === 'product'} value={o[key] ?? ''} onChange={e=>update(o.id,key,e.target.value)} />}</label>)}
      <div className="offer-costs">{[...costFields,['points','獲得予定ポイント（円相当）']].map(([key,label])=>{
        const error=invalidOfferAmount(o[key])
          ? label+'は0〜1,000,000,000の整数で入力してください。'
          : key==='discount'?discountError:'';
        const errorId=editorId+'-'+i+'-'+key;
        return <div key={key}><label>{label}<input type="number" min="0" max={MAX_OFFER_AMOUNT} step="1" inputMode="numeric"
          aria-invalid={error ? true : undefined} aria-describedby={error ? errorId : undefined}
          value={o[key] ?? ''} onChange={e=>update(o.id,key,e.target.value === '' ? null : Number(e.target.value))}/></label>
          {error&&<p className="alert" id={errorId}>{error}</p>}</div>;
      })}</div>
      <p>支払見込：{total === null ? '未確定' : yen(total)}</p>
      {missing.length>0&&<p className="muted" id={missingId}>未確定項目：{missing.join("・")}{provisional?"。暫定額には含まれません。":""}</p>}
      {adoptBudget&&budget!==null&&<button type="button" className="button secondary" aria-describedby={provisional?missingId:undefined} onClick={()=>adoptBudget(budget)}>{yen(budget.amount)}を仮予算に採用</button>}
      <label className="check-field"><input type="checkbox" checked={o.recommended === true} onChange={e=>update(o.id,'recommended',e.target.checked)} />推奨候補にする</label>
      <button type="button" className="button text-danger" onClick={()=>set(offers.filter(v=>v.id!==o.id))}>この候補を削除</button>
    </div>})}
    <button type="button" className="button secondary" disabled={offers.length>=MAX_OFFERS} onClick={()=>set([...offers,{id:crypto.randomUUID(),product:''}])}>＋ 購入候補を追加</button>
  </fieldset>;
}
export function OfferComparison({offers}) {
  const [expanded,setExpanded]=useState(false);
  if (!Array.isArray(offers) || !offers.length) return null;
  const single=offers.length===1?offers[0]:null;
  return <>
    {single&&knownPrice(single)&&offerTotal(single)===null&&<p className="offer-known-price">商品代：<strong>{yen(single.price)}</strong> <span className="muted">（総額未確定）</span></p>}
    <details className="offer-summary" onToggle={event=>setExpanded(event.currentTarget.open)}><summary>購入候補を比較（{offers.length}件）</summary>
      {expanded&&<OfferComparisonBody offers={offers}/>}
    </details>
  </>;
}
function OfferComparisonBody({offers}){
  const {ordered, minimum, completeCount, incompleteCount} = summarizeOffers(offers);
  return <>
    <p className="muted">登録された支払見込の安い順。ポイントは別表示。ポイントを全額利用できると仮定した参考額も表示します。最安順位・予算・実額は現金支払額のまま。価格は自動取得していません。</p>
    <p>総額確定 {completeCount}件 ／ 未確定 {incompleteCount}件</p>
    {minimum !== null && <p>総額確定候補の最安：<strong>{yen(minimum)}</strong></p>}
    {incompleteCount > 0 && <p className="muted">総額未確定の候補は最安判定の対象外です。送料・手数料・値引きがない場合は0を入力してください。</p>}
    {ordered.map(({offer:o,total,difference,missing})=><div className="offer-card" key={o.id}>
      <strong>{[o.manufacturer,o.product].filter(Boolean).join(' / ')} {o.recommended && <span className="tag">推奨候補</span>}</strong>
      <p>{[o.store,o.method].filter(Boolean).join(' ・ ') || '購入先未設定'}</p>
      <p>商品代：{knownPrice(o)?yen(o.price):'未確認'}</p>
      <p>支払見込：{total === null ? '未確定' : yen(total)}／ポイント：{o.points == null ? '未確認' : yen(o.points)}</p>
      {offerAfterPoints(o)!==null&&<p className="muted">ポイント考慮の参考額：{yen(offerAfterPoints(o))}</p>}
      {difference !== null && <p>{difference === 0 ? '総額確定候補内で最安' : '総額確定候補の最安との差：+'+yen(difference)}</p>}
      {total === null && <p className="muted">{missing.length ? '未確定項目：'+missing.join('・') : '総額の入力内容を確認してください。'}</p>}
      {o.date && <p className="muted">価格確認日：{o.date}</p>}
      {o.notes && <p className="record-note">{o.notes}</p>}
      {comparisonUrl(o)&&<a className="button secondary" href={comparisonUrl(o)} target="_blank" rel="noopener noreferrer">価格.comで比較</a>}
      {safeUrl(o.url) && <a className="button secondary" href={safeUrl(o.url)} target="_blank" rel="noopener noreferrer">商品ページ</a>}
    </div>)}
  </>;
}
