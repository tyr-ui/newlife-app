import {useEffect,useRef,useState} from 'react';
import {canHandoff,formatPurchaseHandoff,purchaseCategories,suggestedPurchaseCategory} from './purchase-transfer.js';
// Keep the write lock across component lifetimes, including an interrupted editor.
let clipboardWritePending=false;
export function PurchaseHandoff({item,dirty,onPending,onCopying}){
 const [date,setDate]=useState(''),[store,setStore]=useState(item.store??''),[category,setCategory]=useState(()=>suggestedPurchaseCategory(item.category)),[confirmedSignature,setConfirmedSignature]=useState(''),[status,setStatus]=useState(null);
 const [copiedSignature,setCopiedSignature]=useState('');
 const copyAttempt=useRef(0);
 const [copying,setCopying]=useState(false);
 const reset=()=>{copyAttempt.current++;setConfirmedSignature('');setCopiedSignature('');setStatus(null)};
 const eligible=canHandoff(item);
 let transfer='',issue='';
 if(eligible){try{transfer=formatPurchaseHandoff(item,date,store,category)}catch(err){issue=err.message}}
 const signature=transfer?JSON.stringify([item.id,transfer]):'';
 const confirmed=!dirty&&signature!==''&&confirmedSignature===signature;
 const result=confirmed&&status?.signature===signature?status:null;
 const pending=Boolean(eligible&&(date||store!==(item.store??'')||category!==suggestedPurchaseCategory(item.category))&&(!signature||copiedSignature!==signature));
 useEffect(()=>{onPending?.(pending)},[onPending,pending]);
 useEffect(()=>()=>onPending?.(false),[onPending]);
 useEffect(()=>{copyAttempt.current++;setConfirmedSignature('');setStatus(null)},[signature,dirty]);
 useEffect(()=>()=>{copyAttempt.current++},[]);
 async function copy(){
  if(!confirmed||!transfer)return;
  if(clipboardWritePending){setStatus({signature,text:'前のコピー処理が終わってから再試行してください。',failed:false});return;}
  clipboardWritePending=true;setCopying(true);onCopying?.(true);
  const attempt=++copyAttempt.current;
  setStatus(null);
  try{
   await navigator.clipboard.writeText(transfer);
   if(copyAttempt.current===attempt){setCopiedSignature(signature);setStatus({signature,text:'コピーしました。家計簿への登録はまだ確認していません。レシート欄へ貼り付けてください。',failed:false});}
  }catch{
   if(copyAttempt.current===attempt)setStatus({signature,text:'自動コピーできません。連携用データを選択してコピーしてください。',failed:true});
  }finally{
   clipboardWritePending=false;setCopying(false);onCopying?.(false);
  }
 }
 if(!eligible)return null;
 return <details><summary>家計簿に購入情報を渡す</summary>
  {dirty?<p className="muted">編集中の項目は保存して開き直してください。</p>:<>
   <p>記録済みの品目実額：{item.actualPrice.toLocaleString('ja-JP')}円。仮予算ではなく、実際の支払総額を使用します。</p>
   <p className="muted">この品目の実額が1回の会計全額の場合だけ利用してください。複数品目をまとめて決済した場合、分割払い、未払い、返金は家計簿で実際の取引を確認してください。</p>
   <label>家計簿用の実際の支払日<input type="date" value={date} onChange={e=>{setDate(e.target.value);reset()}}/></label>
   <label>家計簿用の店舗名<input value={store} maxLength={50} onChange={e=>{setStore(e.target.value);reset()}}/></label>
   <label>家計簿用の費目<select value={category} onChange={e=>{setCategory(e.target.value);reset()}}><option value="">選択してください</option>{purchaseCategories.map(([k,n])=><option value={k} key={k}>{n}</option>)}</select></label>
   {issue?<p className="muted">{issue}</p>:<label className="check-field"><input type="checkbox" checked={confirmed} onChange={e=>{copyAttempt.current++;setConfirmedSignature(e.target.checked?signature:'');setStatus(null)}}/>共通生活費の1回の支払総額・日付・店舗・費目を確認し、家計簿へ渡す</label>}
   {confirmed&&transfer&&<><button type="button" className="button primary" disabled={copying} onClick={copy}>家計簿連携データをコピー</button>{!copying&&<><p className="muted">コピー後、下のリンクで家計簿の受付を開き、レシート欄に貼り付け、「アプリ連携データを確認」を選びます。既存のカード明細を優先してください。</p><p><a className="button secondary" href="https://futarikakeibo-f281b.web.app/#receipt-import" target="_blank" rel="noopener noreferrer">家計簿のレシート受付を開く（別画面）</a></p><details open={result?.failed||undefined}><summary>連携用テキストを表示</summary><label>連携用データ（3行）<textarea readOnly rows={4} value={transfer}/></label></details></>}</>}
   <p role="status">{copying?'コピー処理中です。完了後に現在の内容をコピーしてください。':result?.text??''}</p>
   {pending&&<button type="button" className="button secondary" onClick={()=>{setDate('');setStore(item.store??'');setCategory(suggestedPurchaseCategory(item.category));reset()}}>連携用の入力を消去</button>}
  </>}
 </details>
}
