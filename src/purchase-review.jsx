import {useEffect,useMemo,useRef,useState} from 'react';
import {replacementSignature} from './purchase-plan-replacement.js';
import {backupFiles} from './model.js';
import {parsePurchaseReview,purchaseReviewPreview,selectedPurchaseChanges} from './purchase-review.js';
import {Modal} from './editor.jsx';
const yen=n=>Number(n??0).toLocaleString('ja-JP')+'円';
function download(contents,i){
  const href=URL.createObjectURL(new Blob([contents],{type:'application/json'}));
  const a=document.createElement('a');a.href=href;a.download='newlife-purchase-before-'+(i+1)+'.json';a.click();setTimeout(()=>URL.revokeObjectURL(href),60000);
}
export function PurchaseReview({rows,enabled,busy,saveBatch}){
  const [plan,setPlan]=useState(null),[ids,setIds]=useState([]),[error,setError]=useState(''),[notice,setNotice]=useState(''),[backup,setBackup]=useState(''),[reading,setReading]=useState(false);
  const [readCancelled,setReadCancelled]=useState(false);
  const activeRead=useRef(null),reviewDetails=useRef(null);
  useEffect(()=>()=>{activeRead.current=null},[]);
  function cancelRead(){
    if(!activeRead.current)return;
    // File.text itself is not abortable. Ignore its late result or error.
    activeRead.current=null;setReading(false);setReadCancelled(true);
  }
  const [initial,setInitial]=useState(null);
  const [filter,setFilter]=useState('all'),[query,setQuery]=useState('');
  const replacement=plan?.format==='newlife-purchase-review-v2';
  const preview=useMemo(()=>plan?purchaseReviewPreview(rows,plan).map(p=>initial&&p.change&&initial.get(p.id)!==replacementSignature(p)?{...p,change:undefined,blocked:'読み込み後に対象・内容が変わりました。再読み込みしてください。'}:p):[],[rows,plan,initial]);
  const eligible=preview.filter(p=>p.change);
  const picked=preview.filter(p=>ids.includes(p.id)&&p.change);
  const selectedIds=new Set(picked.map(p=>p.id));
  const normalized=s=>String(s??'').normalize('NFKC').replace(/\s/g,'').toLowerCase();
  const search=normalized(query);
  const shown=replacement?preview.filter(p=>(filter==='all'||filter==='eligible'&&p.change||filter==='blocked'&&!p.change||filter==='selected'&&selectedIds.has(p.id))&&(!search||[p.name,p.row?.data.name,p.next?.product].some(v=>normalized(v).includes(search)))):preview;
  const hiddenSelected=picked.length-shown.filter(p=>selectedIds.has(p.id)).length;
  const signature=JSON.stringify(picked.map(p=>[p.id,replacementSignature(p)]));
  const blockedCount=ids.length-picked.length;
  const valid=picked.length>0&&blockedCount===0;
  const select=next=>{setIds(next);setBackup('');setError('')};
  async function load(event){
    const file=event.currentTarget.files?.[0];event.currentTarget.value='';if(!file||activeRead.current)return;
    const attempt={};activeRead.current=attempt;setReadCancelled(false);
    setReading(true);setError('');setNotice('');setPlan(null);setInitial(null);setFilter('all');setQuery('');select([]);
    try{
      if(file.size>1_000_000)throw Error('提案JSONは1 MBまでです。');
      const text=await file.text();
      if(activeRead.current!==attempt)return;
      if(!reviewDetails.current?.open){cancelRead();return}
      const p=parsePurchaseReview(text),first=purchaseReviewPreview(rows,p);
      setInitial(p.format==='newlife-purchase-review-v2'?new Map(first.map(v=>[v.id,replacementSignature(v)])):null);setPlan(p);
    }catch(e){if(activeRead.current===attempt&&reviewDetails.current?.open)setError(e.message)}
    finally{if(activeRead.current===attempt){activeRead.current=null;setReading(false)}}
  }
  function close(){setPlan(null);setInitial(null);select([])}
  function saveBackup(){try{const previous=picked.filter(p=>p.row).map(p=>p.row);if(previous.length)backupFiles(previous).forEach(download);setBackup(signature);setError('')}catch(e){setError(e.message)}}
  async function apply(){
    if(!enabled||busy||!valid||backup!==signature)return;
    setError('');
    try{
      const changes=selectedPurchaseChanges(preview,ids);
      if(await saveBatch(changes)){setNotice(replacement?'購入計画 '+changes.length+'件を反映しました（新規 '+picked.filter(p=>p.addition).length+'件、既存 '+picked.filter(p=>!p.addition).length+'件、見送り '+picked.filter(p=>p.intent==='skip').length+'件、保留 '+picked.filter(p=>p.intent==='hold').length+'件、保護・除外 '+(preview.length-eligible.length)+'件）。選択分の購入予算 '+yen(picked.reduce((sum,p)=>sum+p.afterBudget,0))+'。':changes.length+'件の購入計画を更新しました。');close()}
      else setError('購入計画を反映できませんでした。通信や最新の項目を確認してから、もう一度お試しください。');
    }
    catch(e){setError(e.message)}
  }
  return <details ref={reviewDetails} className="essential-check" onToggle={event=>{if(event.target===event.currentTarget&&!event.currentTarget.open)cancelRead()}}><summary>購入候補・仮予算の見直し</summary>
    <p className="muted">専用の提案JSONを読み込み、変更前後を比較します。購入・所有・実額・購入履歴を保護し、選択した未確定項目だけ更新。総合購入計画は名前・別名で照合し、複数候補や変更競合を保護します。参考予算は見積もりです。</p>
    <label>購入見直し提案JSON<input type="file" accept=".json,application/json" disabled={!enabled||busy||reading} onChange={load}/></label>
    {reading&&<div className="record-actions"><p role="status">提案JSONを読み取っています。</p><button type="button" className="button secondary" onClick={cancelRead}>提案JSONの読み取りを中止</button></div>}
    {readCancelled&&<p role="status">提案JSONの読み取りを中止しました。品目は変更していません。</p>}
    {notice&&<p role="status">{notice}</p>}
    {!plan&&error&&<p role="alert" className="alert">{error}</p>}
    {plan&&<Modal title="購入計画の変更を確認" busy={busy} close={close}>
      <p>{eligible.length}件が更新候補、{preview.length-eligible.length}件は保護・除外。初期状態のままでも口頭などで確定したものは選ばないでください。</p>
      <div className="row">{replacement&&<button className="button secondary" disabled={busy} onClick={()=>select(eligible.map(p=>p.id))}>反映可能な全品目を選択</button>}<button className="button secondary" disabled={busy} onClick={()=>select(eligible.filter(p=>!p.addition).map(p=>p.id))}>更新可能な既存品目を選択</button><button className="button secondary" disabled={busy} onClick={()=>select([])}>選択解除</button></div>
      <p className="muted">選択 {picked.length}件 ／ {replacement?<>購入対象の仮予算 {yen(picked.reduce((sum,p)=>sum+p.beforeBudget,0))} → {yen(picked.reduce((sum,p)=>sum+p.afterBudget,0))}（選択分のみ）。保留・見送りは購入対象外です。</>:<>仮予算差額 {yen(picked.filter(p=>p.row).reduce((sum,p)=>sum+p.next.estimatedPrice-(p.row.data.estimatedPrice??0),0))}。追加候補は購入対象外で登録します。</>}</p>
      {blockedCount>0&&<div className="record"><p role="status">変更できなくなった選択が{blockedCount}件あります。対象外になった選択だけ解除して、残りの内容を確認できます。</p><button type="button" className="button secondary" disabled={busy} onClick={()=>select(picked.map(p=>p.id))}>変更できなくなった選択だけ解除</button></div>}
      {replacement&&<div className="record">
        <label>品目・商品名で検索<input type="search" value={query} onChange={e=>setQuery(e.target.value)} /></label>
        <label>表示対象<select value={filter} onChange={e=>setFilter(e.target.value)}><option value="all">すべて</option><option value="eligible">反映可能</option><option value="blocked">保護・除外</option><option value="selected">選択中</option></select></label>
        <p className="muted" role="status">表示 {shown.length} / {preview.length}件。{hiddenSelected>0?'非表示の選択 '+hiddenSelected+'件も反映対象です。':''} 一括選択・選択解除・反映は検索や表示対象にかかわらず全品目が対象です。</p>
        {!shown.length&&<p>該当する品目がありません。</p>}
      </div>}
      {shown.map(p=><article className="record" key={p.id}>
        <label className="check-field"><input type="checkbox" checked={ids.includes(p.id)&&Boolean(p.change)} disabled={!p.change||busy} onChange={e=>select(e.target.checked?[...ids,p.id]:ids.filter(id=>id!==p.id))}/><strong>{p.name}{p.addition&&!p.blocked?'（新規）':''}{replacement?' ／ '+({planned:'購入候補',hold:'保留',skip:'見送り',owned:'所有'})[p.intent]:''}</strong></label>
        {p.blocked?<p className="muted">{p.blocked}</p>:<><p>{p.reason}</p><p>仮予算：{p.row?yen(p.row.data.estimatedPrice)+' → ':''}{p.next.estimatedPrice==null?'未確定':yen(p.next.estimatedPrice)}{replacement?' ／ 数量 '+(p.next.qty??'未確定'):''}</p>
        <details><summary>変更内容・購入先・候補</summary>{p.row&&<p className="muted">現在：{p.row.data.product} ／ {p.row.data.store||'未設定'}</p>}<p>提案：{p.next.product} ／ 購入先 {p.next.store||'未確定'}</p>{replacement&&<p>{p.next.notes}</p>}{(p.next.offers??[]).map(o=><p key={o.id}>{o.manufacturer} {o.product} ／ {o.store||'購入先未確定'}{o.price!=null?' ／ 掲載例 '+yen(o.price):''}{o.notes?' ／ '+o.notes:''}</p>)}</details></>}
      </article>)}
      {error&&<p role="alert" className="alert">{error}</p>}
      <div className="dialog-foot">{replacement&&<p className="muted" aria-label="反映直前の選択確認">反映対象 {picked.length}件{hiddenSelected>0?"（うち非表示 "+hiddenSelected+"件）":""} ／ 購入対象の仮予算 {yen(picked.reduce((sum,p)=>sum+p.afterBudget,0))}。{blockedCount>0?"変更できなくなった選択 "+blockedCount+"件を解除してください。":""}</p>}<button type="button" className="button secondary" disabled={!valid||busy} onClick={saveBackup}>{backup===signature?(picked.some(p=>p.row)?'バックアップ開始済み':'新規品のみ・確認済み'):'変更前の対象品目をバックアップ（新規のみは確認）'}</button>
        <p className="muted">ファイルの保存を確認してから反映してください。競合時は一括更新されません。</p>
        <button type="button" className="button primary" disabled={!valid||backup!==signature||!enabled||busy} onClick={()=>void apply()}>選択した提案を反映</button></div>
    </Modal>}
  </details>
}
