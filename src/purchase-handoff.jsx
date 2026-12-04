import {useState} from 'react';
import {canHandoff,formatPurchaseHandoff,purchaseCategories,suggestedPurchaseCategory} from './purchase-transfer.js';
export function PurchaseHandoff({item,dirty}){
 const [date,setDate]=useState(''),[store,setStore]=useState(item.store??''),[category,setCategory]=useState(()=>suggestedPurchaseCategory(item.category)),[confirmed,setConfirmed]=useState(false),[status,setStatus]=useState(''),[fallback,setFallback]=useState(false);
 const reset=()=>{setConfirmed(false);setStatus('');setFallback(false)};
 if(!canHandoff(item))return null;
 let transfer='',issue='';
 try{transfer=formatPurchaseHandoff(item,date,store,category)}catch(err){issue=err.message}
 return <details><summary>家計簿に購入情報を渡す</summary>
  {dirty?<p className="muted">編集中の項目は保存して開き直してください。</p>:<>
   <p>記録済みの品目実額：{item.actualPrice.toLocaleString('ja-JP')}円。仮予算ではなく、実際の支払総額を使用します。</p>
   <p className="muted">この品目の実額が1回の会計全額の場合だけ利用してください。複数品目をまとめて決済した場合、分割払い、未払い、返金は家計簿で実際の取引を確認してください。</p>
   <label>家計簿用の実際の支払日<input type="date" value={date} onChange={e=>{setDate(e.target.value);reset()}}/></label>
   <label>家計簿用の店舗名<input value={store} maxLength={50} onChange={e=>{setStore(e.target.value);reset()}}/></label>
   <label>家計簿用の費目<select value={category} onChange={e=>{setCategory(e.target.value);reset()}}><option value="">選択してください</option>{purchaseCategories.map(([k,n])=><option value={k} key={k}>{n}</option>)}</select></label>
   {issue?<p className="muted">{issue}</p>:<label className="check-field"><input type="checkbox" checked={confirmed} onChange={e=>{setConfirmed(e.target.checked);setStatus('')}}/>共通生活費の1回の支払総額・日付・店舗・費目を確認し、家計簿へ渡す</label>}
   {confirmed&&transfer&&<><button type="button" className="button primary" onClick={async()=>{try{await navigator.clipboard.writeText(transfer);setStatus('コピーしました。家計簿のレシート欄へ貼り付けてください。')}catch{setFallback(true);setStatus('自動コピーできません。連携用データを選択してコピーしてください。')}}}>家計簿連携データをコピー</button><p className="muted">共用家計簿のレシート欄に貼り付け、「アプリ連携データを確認」を選びます。既存のカード明細を優先してください。</p><p><a className="button secondary" href="https://futarikakeibo-f281b.web.app/" target="_blank" rel="noopener noreferrer">共用家計簿を開く（別画面）</a></p><details open={fallback||undefined}><summary>連携用テキストを表示</summary><label>連携用データ（3行）<textarea readOnly rows={4} value={transfer}/></label></details></>}
   <p role="status">{status}</p>
  </>}
 </details>
}
