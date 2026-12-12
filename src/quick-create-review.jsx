import {useLayoutEffect,useRef,useState} from 'react';
import {Modal,useUnsavedClose} from './editor.jsx';
import {categories,PortalIcon} from './review-portal.jsx';
import {typesFor,typeLabels,quickRecord,normalizeQuickAmount} from './quick-create-review.js';
import {todayIn} from './model.js';
import './quick-create-review.css';

// Explicit memory-only demo flag; no new record kinds, external writes or persistence.
export function QuickCreateReview({disabled,busy,close,save}){
 const [title,setTitle]=useState(''),[category,setCategory]=useState(''),[type,setType]=useState(''),[day,setDay]=useState(''),[amount,setAmount]=useState(''),[cycle,setCycle]=useState('monthly'),[error,setError]=useState(''),[saving,setSaving]=useState(false);
 const detail=useRef(null),scrollBody=useRef(null);
 useLayoutEffect(()=>{if(!category||!detail.current||!scrollBody.current)return;const body=scrollBody.current;body.scrollTop+=detail.current.getBoundingClientRect().top-body.getBoundingClientRect().top-4;},[category]);
 const lock=useRef(false),chosen=categories.find(c=>c.id===category),types=typesFor(category),priced=['wish','purchase','fixed'].includes(type),blocked=busy||disabled||saving;
 let amountValue='',amountError='';if(priced)try{amountValue=normalizeQuickAmount(amount)}catch(issue){amountError=issue.message}
 const past=type==='task'&&day&&day<todayIn('Asia/Tokyo');
 const closeGuard=useUnsavedClose(Boolean(title.trim()||category||day||amount),close);
 function select(nextCategory,nextType){
  if(blocked)return;
  if((day||amount||cycle!=='monthly')&&!window.confirm('種別を変更すると詳細欄の入力を破棄します。変更しますか？'))return;
  setCategory(nextCategory);setType(nextType);setDay('');setAmount('');setCycle('monthly');setError('');
 }
 async function submit(e){
  e.preventDefault();if(blocked||lock.current||!chosen||!title.trim()||amountError)return;
  let record;try{record=quickRecord({id:crypto.randomUUID(),category,categoryName:chosen.name,title,type,day,amount,cycle})}catch(issue){setError(issue.message);return}
  lock.current=true;setSaving(true);setError('');
  try{if(!await save(record))setError('保存できませんでした。入力は保持しています。')}catch{setError('保存できませんでした。入力は保持しています。')}finally{lock.current=false;setSaving(false)}
 }
 return <Modal title="新規追加（試作）" busy={blocked} close={closeGuard}>
  <form className="quick-create-review" onSubmit={submit}>
   <div className="quick-create-body" ref={scrollBody}>
   <p className="quick-intro">架空デモ · タイトルとカテゴリで登録</p>
   <label className="quick-title-label">タイトル（必須）<input autoComplete="off" maxLength={200} value={title} onChange={e=>setTitle(e.target.value)} disabled={blocked} required aria-describedby="quick-title-help" placeholder="例：旅行の宿泊先を決める"/></label>
   <p id="quick-title-help" className="quick-help">{title.trim()? "内容は後から編集できます。":"タイトルを入力してください。"}</p>
   <fieldset className="quick-category-field"><legend>カテゴリ（必須）</legend><div className="quick-category-tiles">{categories.map(c=><button type="button" key={c.id} aria-label={c.name} aria-pressed={category===c.id} disabled={blocked} onClick={()=>{if(category!==c.id)select(c.id,typesFor(c.id)[0])}}><span className={'quick-category-icon '+c.color} aria-hidden="true"><PortalIcon id={c.id}/></span><span className="quick-category-name">{c.name.split("・").map((word,i,parts)=><span key={i}>{word}{i<parts.length-1?"・":""}</span>)}</span>{category===c.id&&<span className="quick-selected" aria-hidden="true">✓</span>}</button>)}</div></fieldset>
   {!chosen?<p className="muted">カテゴリを選ぶと種別と詳細が表示されます。</p>:<section className="quick-detail-grid" ref={detail} aria-label="詳細"><h3>詳細 <small>任意項目</small></h3>
    <label className={type==='memo'?'quick-type-full':undefined}>種別<select value={type} disabled={blocked} onChange={e=>select(category,e.target.value)}>{types.map(key=><option key={key} value={key}>{typeLabels[key]}</option>)}</select></label>
    {type==='task'&&<label>日付・期限<input type="date" value={day} disabled={blocked} onChange={e=>setDay(e.target.value)}/>{past&&<small className="quick-warning">過去の日付です。期限超過として登録されます。</small>}</label>}
    {priced&&<label>{type==='fixed'?'期間ごとの見積額（円）':'仮予算（円）'}<input inputMode="numeric" value={amount} disabled={blocked} onChange={e=>setAmount(e.target.value)} placeholder="未入力" aria-invalid={Boolean(amountError)} aria-describedby={amountError?'quick-amount-error':undefined}/>{amountError?<small id="quick-amount-error" className="quick-warning">{amountError}</small>:amountValue!==''&&<small>{Number(amountValue).toLocaleString('ja-JP')} 円</small>}</label>}
    {type==='fixed'&&<label>繰り返し<select value={cycle} disabled={blocked} onChange={e=>setCycle(e.target.value)}><option value="monthly">毎月</option><option value="annual">毎年</option></select></label>}
    <p className="quick-detail-note muted">{type==='wish'?'購入予算には含めません。':type==='purchase'?'今回の購入予算に含めます。':type==='fixed'?'固定費の見積もりです。家計簿の明細・支払い・通知は作成しません。':type==='task'?'期限は任意です。繰り返しのToDoは未対応です。定期家事は既存の専用画面で登録してください。':'共有メモに保存します。2人で見られます。'}{['health','learning'].includes(category)&&' 個人専用の記録ではなく、共有ノートに保存されます。'}{['finance','food'].includes(category)&&type!=='fixed'&&' 家計簿・献立アプリには登録されません。'}</p>
   </section>}
   {error&&<p role="alert" className="alert">{error}</p>}
   </div>
   <div className="quick-create-save dialog-foot">{chosen&&<p className="quick-save-destination" aria-live="polite">保存先：共有ノート（架空デモ）{['health','learning'].includes(category)&&<span> · 個人専用ではありません</span>}</p>}<small className="quick-save-summary">{chosen?chosen.name+" ／ "+typeLabels[type]:"カテゴリを選択してください"}{!title.trim()?" ／ タイトル必須":""}</small><button className="button primary" type="submit" disabled={blocked||!title.trim()||!chosen||Boolean(amountError)}>保存</button></div>
  </form>
 </Modal>
}
