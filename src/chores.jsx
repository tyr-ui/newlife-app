import {useSpecialTrash,SpecialTrashControls,SpecialTrashCheck} from './special-trash-selection.jsx';
import {useId,useLayoutEffect,useRef,useState} from 'react';
import {Modal,useUnsavedClose} from './editor.jsx';
import {choreModes,choreTemplates,validateChore,completeChore,choreStatus,choreOverview,consumableCategory,consumableTemplates,templateMatches,restockNeededRows,setRestockNeeded} from './chores.js';
import {safeUrl} from './model.js';
import {normalizeSearch} from './list-search.js';
import {existingRestockPurchase,restockPurchaseData} from './restock-purchase.js';
const blank=today=>({title:'',category:'',interval:7,mode:'done',nextDue:today,active:true,assignee:'',notes:'',url:'',history:[]});
function ChoreHistory({history,actor}){
 const [expanded,setExpanded]=useState(false),[limit,setLimit]=useState(20);
 return <details className="chore-history" onToggle={event=>{setExpanded(event.currentTarget.open);if(!event.currentTarget.open)setLimit(20)}}>
  <summary>完了履歴（{history.length}件）</summary>
  {expanded&&<>
   <p className="muted">1項目365件まで。上限に達したら停止し、新しい項目を作成してください。履歴は自動削除しません。</p>
   {[...history].reverse().slice(0,limit).map(([date,due,uid])=><p className="chore-history-entry" key={date}>{date} ／ 予定 {due} ／ {uid===actor?'自分':'共有相手'}</p>)}
   {history.length>limit&&<button type="button" className="button secondary" onClick={()=>setLimit(n=>n+20)}>古い履歴をさらに表示（残り{history.length-limit}件）</button>}
  </>}
 </details>;
}
function ChoreTemplateRows({templates,rows,enabled,open}){
 return templates.map(t=>{const matches=templateMatches(rows,t);return <div className="row" key={t.title}><span>{t.title}（{t.interval}日）</span>{matches.length?matches.map(r=><button key={r.key} type="button" className="button secondary" disabled={!enabled} onClick={event=>open(r,undefined,event.currentTarget)}>{r.data.active?'登録済みを確認':'停止中の項目を確認'}</button>):<button type="button" className="button secondary" disabled={!enabled} onClick={event=>open(null,t,event.currentTarget)}>{t.title}を追加</button>}</div>})
}
export function Chores({rows,purchaseRows=[],today,actor,enabled,busy,save,remove,removeWithUndo,filter,setFilter,assignee='',setAssignee=()=>{},saveBatch,demo=false,headingRef}){
 const [editing,setEditing]=useState(null),[error,setError]=useState(''),[notice,setNotice]=useState('');
 const [actionError,setActionError]=useState(null),[completionReceipt,setCompletionReceipt]=useState(null);
 const [noticeId,setNoticeId]=useState(null),[revealId,setRevealId]=useState(null);
 const revealedHeading=useRef(null),resultNotice=useRef(null),filterSelect=useRef(null),resultFocus=useRef(null),editorResultFocus=useRef(false),choreTitle=useRef(null),editorTrigger=useRef(null);
 const [highlightId,setHighlightId]=useState(null),[returnFilter,setReturnFilter]=useState(null);
 const filterNames={due:'期限超過・今日',soon:'期限超過・7日先まで',stopped:'停止中',consumables:'消耗品の残量確認',restock:'買い足しが必要'};
 function changeFilter(next){resultFocus.current=null;setReturnFilter(null);setHighlightId(null);setFilter(next)}
 function changeAssignee(next){resultFocus.current=null;setReturnFilter(null);setHighlightId(null);setAssignee(next)}
 useLayoutEffect(()=>{if(!revealId||!revealedHeading.current)return;resultFocus.current=null;setHighlightId(revealId);setRevealId(null);setNotice('');setNoticeId(null);setCompletionReceipt(null)},[revealId,filter,rows]);
 // Scroll after removing the old result notice, and keep the return control beside the target.
 useLayoutEffect(()=>{if(!highlightId||!revealedHeading.current)return;const heading=revealedHeading.current;heading.focus({preventScroll:true});(heading.parentElement??heading).scrollIntoView({block:'center'})},[highlightId]);
 const [editTrash,setEditTrash]=useState(false),[discard,setDiscard]=useState(false);
 const discardWarning=useRef(null),lastEditorField=useRef(null);
 useLayoutEffect(()=>{if(discard){discardWarning.current?.focus({preventScroll:true});discardWarning.current?.scrollIntoView({block:'nearest'})}},[discard]);
 const edited=editing?.row,latest=edited?rows.find(row=>row.key===edited.key):null;
 const stale=!!edited&&(!latest||latest.revision!==edited.revision);
 function open(row,template,trigger){editorTrigger.current=trigger;lastEditorField.current=null;setDiscard(false);setCompletionReceipt(null);setEditTrash(false);setError('');setNotice('');setNoticeId(null);setActionError(null);const values=row?{...row.data}:{...blank(today),...template,id:crypto.randomUUID()};values.interval=String(values.interval);setEditing({row,values,original:JSON.stringify(values)})}
 function closeEditing(){
  const trigger=editorTrigger.current;editorTrigger.current=null;
  setDiscard(false);setEditing(null);setError('');
  requestAnimationFrame(()=>{
   if(!trigger?.isConnected||trigger.disabled||!trigger.getClientRects().length)return;
   if(document.activeElement!==document.body&&document.activeElement!==trigger)return;
   trigger.focus({preventScroll:true});trigger.scrollIntoView({block:'nearest'});
  });
 }
 const cancelDiscard=()=>{
  const field=lastEditorField.current??choreTitle.current;
  setDiscard(false);
  requestAnimationFrame(()=>{if(field?.isConnected&&!field.disabled){field.focus({preventScroll:true});field.scrollIntoView({block:'nearest'})}});
 };
 const requestClose=useUnsavedClose(Boolean(editing&&JSON.stringify(editing.values)!==editing.original),closeEditing,()=>{
  if(discard){discardWarning.current?.focus({preventScroll:true});discardWarning.current?.scrollIntoView({block:'nearest'})}
  else setDiscard(true);
 });
 const set=(k,v)=>setEditing(e=>({...e,values:{...e.values,[k]:v}}));
 async function submit(e){
  e.preventDefault();if(!enabled||busy||!editing||stale||editTrash||discard)return;
  if(editing.row&&JSON.stringify(editing.values)===editing.original){closeEditing();return}
  setError('');
  try{
   const data={...editing.values,title:editing.values.title.trim(),interval:Number(editing.values.interval)};
   if(data.category!==consumableCategory)delete data.restockNeeded;
   validateChore(data);
   if(await save({kind:'chores',data},editing.row?.revision??0)){
    editorTrigger.current=null;editorResultFocus.current=true;
    setNotice('「'+data.title+'」を'+(editing.row?'更新':'追加')+'しました。次回予定：'+data.nextDue+'。');setNoticeId(data.id);
    setEditing(null);
   }else setError('家事を保存できませんでした。入力は保持しています。同期状態を確認して、もう一度お試しください。');
  }catch(issue){setError(issue.message)}
 }
 async function saveAction(row,change,verb,success,trigger,completion=false){
  if(!enabled||busy)return;
  resultFocus.current=null;setActionError(null);setNotice('');setNoticeId(null);setCompletionReceipt(null);
  const fromAction=document.activeElement===trigger||document.activeElement===document.body;
  try{
   const data=change(row.data);
   if(await save({...row,data},row.revision)){if(fromAction)resultFocus.current={id:data.id,revision:row.revision,filter,trigger};setNotice('「'+data.title+'」の'+success(data));setNoticeId(data.id);if(completion)setCompletionReceipt({before:row,day:today,nextDue:data.nextDue});}
   else setActionError({key:row.key,text:'「'+data.title+'」の'+verb+'できませんでした。同期状態を確認して、もう一度お試しください。'});
  }catch(issue){setActionError({key:row.key,text:issue.message})}
 }
 function done(row,trigger){
  const action=row.data.category===consumableCategory?'残量確認':'完了';
  return saveAction(row,data=>completeChore(data,today,actor),action+'を記録',data=>action+'を記録しました。次回予定：'+data.nextDue+'。',trigger,true);
 }
 function restock(row,trigger){
  return saveAction(row,data=>setRestockNeeded(data,!data.restockNeeded),'買い足しの印を更新',data=>'買い足しの印を'+(data.restockNeeded?'付けました。':'解除しました。'),trigger);
 }
 const [addingPurchase,setAddingPurchase]=useState(null);
 async function addRestockPurchase(row){
  if(!enabled||busy||addingPurchase)return;
  if(existingRestockPurchase(purchaseRows,row.data.title))return;
  setAddingPurchase(row.key);setActionError(null);
  try{
   if(await save({kind:'items',data:restockPurchaseData(row.data,crypto.randomUUID())},0)){
    setNotice('「'+row.data.title+'」を購入・備品の未注文に追加しました。金額は未入力です。買い足しの印は購入後に解除してください。');setNoticeId(null);setCompletionReceipt(null);
   }else setActionError({key:row.key,text:'「'+row.data.title+'」を購入品に追加できませんでした。同期状態を確認して、もう一度お試しください。'});
  }catch(issue){setActionError({key:row.key,text:issue.message})}
  finally{setAddingPurchase(null)}
 }
 // Only undo a completion just confirmed by this screen, never a historical or peer action.
 const undoCurrent=completionReceipt?rows.find(row=>row.key===completionReceipt.before.key):null;
 const undoReady=Boolean(undoCurrent&&!undoCurrent.deleted&&undoCurrent.revision===completionReceipt.before.revision+1&&undoCurrent.data.nextDue===completionReceipt.nextDue&&undoCurrent.data.history.length===completionReceipt.before.data.history.length+1&&undoCurrent.data.history.at(-1)?.[0]===completionReceipt.day&&undoCurrent.data.history.at(-1)?.[1]===completionReceipt.before.data.nextDue&&undoCurrent.data.history.at(-1)?.[2]===actor);
 const undoStale=Boolean(completionReceipt&&(!undoCurrent||undoCurrent.deleted||undoCurrent.revision>completionReceipt.before.revision+1||undoCurrent.revision===completionReceipt.before.revision+1&&!undoReady));
 async function undoCompletion(){
  if(!enabled||busy||!undoReady)return;
  const before=completionReceipt.before,action=before.data.category===consumableCategory?'残量確認':'完了';
  const trigger=document.activeElement;
  try{
   if(await save({...undoCurrent,data:before.data},undoCurrent.revision)){
    setCompletionReceipt(null);setActionError(null);setNotice('「'+before.data.title+'」の'+action+'を取り消しました。次回予定：'+before.data.nextDue+'。');setNoticeId(before.data.id);
   }else{setCompletionReceipt(null);setNotice('取り消せませんでした。最新の家事と履歴を確認してください。');}
  }catch{setCompletionReceipt(null);setNotice('取り消せませんでした。最新の家事と履歴を確認してください。');}
  finally{
   if(document.activeElement===document.body||document.activeElement===trigger)resultNotice.current?.focus({preventScroll:true});
  }
 }
 const assignees=[...new Set(rows.map(row=>String(row.data.assignee??'').trim()).filter(Boolean))].sort((a,b)=>a.localeCompare(b,'ja'));
 const scopedRows=assignee==='unset'?rows.filter(row=>!String(row.data.assignee??'').trim()):assignee.startsWith('person:')?rows.filter(row=>String(row.data.assignee??'').trim()===assignee.slice(7)):rows;
 const needed=new Set(restockNeededRows(scopedRows).map(row=>row.key));
 const soon=new Set(choreOverview(scopedRows,today).due.map(row=>row.key));
 const ordered=scopedRows.filter(row=>filter==='all'||(filter==='restock'?needed.has(row.key):filter==='consumables'?row.data.category===consumableCategory:filter==='soon'?soon.has(row.key):filter==='due'?row.data.active&&row.data.nextDue<=today:!row.data.active)).sort((a,b)=>Number(b.data.active)-Number(a.data.active)||a.data.nextDue.localeCompare(b.data.nextDue)||a.data.title.localeCompare(b.data.title,'ja'));
 const trash=useSpecialTrash(ordered,filter+'|'+assignee);
 // A successful editor save closes the modal; focus its result after the modal is removed.
 useLayoutEffect(()=>{if(editing||!editorResultFocus.current||!resultNotice.current)return;editorResultFocus.current=false;const target=resultNotice.current;const frame=requestAnimationFrame(()=>{if(target.isConnected){target.focus({preventScroll:true});target.scrollIntoView({block:'nearest'})}});return()=>cancelAnimationFrame(frame)},[editing,noticeId]);
 // When an action removes its own row, keep the result reachable without clearing the filter.
 useLayoutEffect(()=>{
  const pending=resultFocus.current,section=resultNotice.current;
  if(!pending||!section||noticeId!==pending.id)return;
  const focused=document.activeElement;
  if(filter!==pending.filter||trash.selecting||focused!==document.body&&focused!==pending.trigger){
   resultFocus.current=null;
   return;
  }
  const visible=ordered.find(row=>row.data.id===pending.id);
  if(visible){if(visible.revision!==pending.revision)resultFocus.current=null;return}
  resultFocus.current=null;
  section.focus({preventScroll:true});
  section.scrollIntoView({block:'center'});
 },[filter,noticeId,ordered,trash.selecting]);
 function dismissNotice(){
  setCompletionReceipt(null);resultFocus.current=null;setNotice('');setNoticeId(null);setRevealId(null);
  filterSelect.current?.focus({preventScroll:true});
  filterSelect.current?.scrollIntoView({block:'nearest'});
 }
 const returnControl=returnFilter&&filter==='all'&&!assignee?<section className="data-card" aria-label="家事の表示条件の変更"><p>対象を確認するため、表示を「すべて」に切り替えました。</p><button type="button" className="button secondary" onClick={()=>{changeFilter(returnFilter.key);if(returnFilter.assignee)setAssignee(returnFilter.assignee);filterSelect.current?.focus({preventScroll:true});filterSelect.current?.scrollIntoView({block:'nearest'})}}>元の表示（{filterNames[returnFilter.key]??returnFilter.key}）に戻る</button></section>:null;
 const dueCount=scopedRows.filter(row=>row.data.active&&row.data.nextDue<=today).length;
 const v=editing?.values;
 // A mistyped year/month in the next due date silently becomes an overdue
 // chore (and inflates the home count) on save; warn inline without
 // blocking a deliberately overdue registration. Stopped chores are not
 // shown as overdue, so they need no warning.
 const pastNextDueId=useId();
 const pastNextDue=Boolean(v?.active&&typeof v.nextDue==='string'&&v.nextDue&&v.nextDue<today);
 // Mirror of the past-date warning: a next due date far beyond the
 // interval (a mistyped year) keeps the chore out of every due count
 // until then, so the partner reads it as not needed for a long time.
 // Seasonal chores deliberately set far ahead stay saveable.
 const farNextDueId=useId();
 const choreInterval=Number(v?.interval);
 const daysUntilDue=v&&typeof v.nextDue==='string'&&v.nextDue?Math.round((Date.parse(v.nextDue+'T00:00:00Z')-Date.parse(today+'T00:00:00Z'))/86400000):NaN;
 const farNextDue=Boolean(v?.active&&Number.isFinite(daysUntilDue)&&Number.isInteger(choreInterval)&&choreInterval>=1&&daysUntilDue>choreInterval+31);
 // Setting the next due date on/before the last completed day (typically
 // today, right after recording completion) puts the chore back in the
 // due count while the completion button stays disabled as already done,
 // so neither person can clear it that day. The past-date warning above
 // covers earlier dates; this covers the not-yet-past remainder.
 const lastDoneDay=Array.isArray(v?.history)?v.history.at(-1)?.[0]:undefined;
 const doneDayNextDueId=useId();
 const doneDayNextDue=Boolean(v?.active&&typeof v.nextDue==='string'&&v.nextDue&&typeof lastDoneDay==='string'&&v.nextDue<=lastDoneDay&&v.nextDue>=today);
 // Chores use their own dialog, so the duplicate-title warning other kinds
 // get in the editor never fired here: two people adding the same chore
 // silently doubled the due count on home. Warn without blocking (the same
 // chore in two rooms is legitimate).
 const duplicateChoreId=useId();
 const duplicateChoreCount=v&&String(v.title??'').trim()?rows.filter(row=>row.data.id!==v.id&&normalizeSearch(row.data.title)===normalizeSearch(v.title)).length:0;
 // Stopping a consumable that still carries the restock flag drops it from
 // the restock count, yet the card keeps reading 買い足し：必要（共有中）
 // with the clear button disabled, so the partner sees a shared need that
 // no count includes and nobody can clear without reactivating. Warn
 // before saving, without blocking a deliberate pause.
 const stoppedRestockId=useId();
 const stoppedRestock=Boolean(v&&!v.active&&v.category===consumableCategory&&v.restockNeeded===true);
 // Renaming the category away from 消耗品 deletes the shared restock flag
 // on save (see submit), so a typo silently erases the partner's 買い足し
 // need and its count. Warn before saving, without blocking a deliberate
 // reclassification.
 const categoryRestockId=useId();
 const categoryRestock=Boolean(v&&v.category!==consumableCategory&&v.restockNeeded===true);
 // A manual URL without http(s):// only failed at save time with a generic
 // message at the foot of the form, and never becomes a link in the list.
 // Warn under the field while typing, like the editor's URL fields.
 const invalidUrlId=useId();
 const invalidUrl=Boolean(v&&String(v.url??'').trim()&&!safeUrl(String(v.url).trim()));
 // An interval over a year (an extra digit, 365 -> 3650) passes silently
 // while the next due date is near; only after completion does the chore
 // vanish from every due count for years. Warn without blocking a genuine
 // multi-year maintenance cycle.
 const longIntervalId=useId();
 const longInterval=Boolean(v&&Number.isInteger(choreInterval)&&choreInterval>366);
 async function trashEdited(){if(!edited||!enabled||busy||stale||!editTrash)return;setError('');try{const done=removeWithUndo?await removeWithUndo(edited):await save({...edited,deleted:true},edited.revision);if(done){setEditing(null);setEditTrash(false);setNoticeId(null);setNotice(removeWithUndo?'':'「'+edited.data.title+'」をゴミ箱へ移動しました。')}else setError('ゴミ箱へ移動できませんでした。')}catch(e){setError(e.message)}}
 return <section className="section">
 <h2 ref={headingRef} tabIndex={-1}>定期家事・メンテナンス</h2><p className="muted">掃除・ごみ出しなどの定期家事の実施日と履歴をここで管理します。担当は任意。追加したテンプレートだけ有効です。周期は日数で設定します。通知はまだありません。</p>
 <button className="button primary" disabled={!enabled} onClick={event=>open(null,undefined,event.currentTarget)}>＋ 家事を追加</button>
 <div className="chore-shortcuts" role="group" aria-label="家事の簡単絞り込み">{[['due','今日・期限超過',dueCount],['restock','買い足し',needed.size],['all','すべて',scopedRows.length]].map(([key,label,count])=><button type="button" key={key} className="button secondary" aria-pressed={filter===key} onClick={()=>changeFilter(key)}><span>{label}</span><strong>{count}件</strong></button>)}</div>
 <label>表示する家事<select ref={filterSelect} value={filter} onChange={e=>changeFilter(e.target.value)}><option value="all">すべて</option><option value="due">期限超過・今日</option><option value="soon">期限超過・7日先まで</option><option value="stopped">停止中</option><option value="consumables">消耗品の残量確認</option><option value="restock">買い足しが必要</option></select></label>{(assignees.length>0||assignee)&&<label>担当で絞り込む<select aria-label="家事の担当" value={assignee} onChange={e=>changeAssignee(e.target.value)}><option value="">担当すべて</option><option value="unset">担当未設定</option>{assignees.map(name=><option key={name} value={'person:'+name}>{name}の担当</option>)}{assignee.startsWith('person:')&&!assignees.includes(assignee.slice(7))&&<option value={assignee}>{assignee.slice(7)}の担当（該当なし）</option>}</select></label>}
 {returnControl&&(trash.selecting||!ordered.some(row=>row.data.id===returnFilter.id))&&returnControl}
 {!editing&&actionError&&!ordered.some(row=>row.key===actionError.key)&&<p role="alert" className="alert">{actionError.text}</p>}{!editing&&notice&&<section className="notice chore-result" aria-label="家事の保存結果" tabIndex={-1} ref={resultNotice}><p role="status" data-testid="chore-action-notice">{notice}{undoStale?" 記録が変更されたため取り消せません。":""}</p><div className="record-actions">{completionReceipt&&!trash.selecting&&<button type="button" className="button secondary" disabled={!enabled||busy||!undoReady} onClick={()=>void undoCompletion()}>元に戻す</button>}{noticeId&&rows.some(row=>row.data.id===noticeId)&&!trash.selecting&&<button type="button" className="button secondary" disabled={busy} onClick={()=>{setRevealId(noticeId);if(!ordered.some(row=>row.data.id===noticeId)){setReturnFilter({key:filter,assignee,id:noticeId});setFilter('all');setAssignee('')}}}>対象の家事を確認</button>}<button type="button" className="button secondary" onClick={dismissNotice}>通知を閉じる</button></div></section>}{!ordered.length&&<div className="empty"><p>{rows.length?(!assignee&&filterNames[filter]?filterNames[filter]+'に合う家事はありません（すべて'+rows.length+'件）。':'表示条件に合う家事はありません（すべて'+rows.length+'件）。'):'家事はまだ登録されていません。'}</p>{rows.length>0&&(filter!=='all'||assignee)&&<button type="button" className="button secondary" onClick={()=>{changeFilter('all');changeAssignee('');filterSelect.current?.focus({preventScroll:true});filterSelect.current?.scrollIntoView({block:'nearest'})}}>すべての家事を見る（{rows.length}件）</button>}</div>}
 <SpecialTrashControls state={trash} rows={ordered} saveBatch={saveBatch} enabled={enabled} busy={busy} demo={demo}/>
 {ordered.map(row=>{const d=row.data,last=d.history.at(-1);if(trash.selecting)return <article className="record" key={row.key}><SpecialTrashCheck row={row} state={trash} title={d.title} enabled={enabled} busy={busy}/><p className="muted">{d.category||'分類なし'} ／ 履歴 {d.history.length}件 ／ 次回 {d.nextDue}</p></article>;return <article className="record" key={row.key}><div><h3 className={highlightId===d.id?'chore-target-heading':undefined} tabIndex={-1} onBlur={()=>setHighlightId(id=>id===d.id?null:id)} ref={revealId===d.id||highlightId===d.id?revealedHeading:null}>{d.title}</h3>{returnFilter?.id===d.id&&returnControl}</div><p className="muted">{d.category||'分類なし'} ・ {choreStatus(d,today)} ・ {d.interval}日ごと（{choreModes[d.mode]}）</p><p>次回：<time dateTime={d.nextDue}>{d.nextDue}</time> ／ 最終実施：{last?.[0]??'未実施'}</p><p className="muted">担当：{d.assignee||'指定なし'}</p>{d.category===consumableCategory&&<p className="muted">買い足し：{d.restockNeeded?'必要（共有中）':'必要の印なし（残量未保証）'}</p>}{d.notes&&<p className="record-note">{d.notes}</p>}{safeUrl(d.url)&&<a className="button secondary" href={safeUrl(d.url)} target="_blank" rel="noopener noreferrer">説明書・参照先</a>}
 <div className="record-actions">{d.category===consumableCategory&&<button type="button" className="button secondary" disabled={!enabled||busy||!d.active} onClick={event=>restock(row,event.currentTarget)}>{d.restockNeeded?'買い足しの印を解除':'買い足しが必要'}</button>}{d.category===consumableCategory&&d.restockNeeded&&d.active&&(existingRestockPurchase(purchaseRows,d.title)?<span className="tag">購入品に登録済み（未注文）</span>:<button type="button" className="button secondary" disabled={!enabled||busy||addingPurchase===row.key} onClick={()=>void addRestockPurchase(row)}>{addingPurchase===row.key?'購入品に追加中…':'購入品に追加'}</button>)}<button type="button" className="button primary" disabled={!enabled||busy||!d.active||last?.[0]>=today||d.history.length>=365} onClick={event=>done(row,event.currentTarget)}>{d.history.length>=365?'履歴上限に到達':last?.[0]===today?(d.category===consumableCategory?'今日は残量確認済み':'今日は完了済み'):d.category===consumableCategory?'今日の残量確認を記録':'今日の完了を記録'}</button><button type="button" className="button secondary" disabled={!enabled} onClick={event=>open(row,undefined,event.currentTarget)}>編集</button><button className="button text-danger" disabled={!enabled} onClick={()=>remove(row)}>ゴミ箱へ移動</button></div>
 {actionError?.key===row.key&&<p role="alert" className="alert">{actionError.text}</p>}
 {d.active&&d.history.length>=365&&<p className="notice">完了履歴が365件に達しました。履歴を残すため、この項目を停止し、新しい項目を追加してください。</p>}
 <ChoreHistory history={d.history} actor={actor}/></article>})}
 <section className="chore-management" aria-label="家事・消耗品の追加テンプレート"><h3>追加・設定</h3>
 <details className="data-card"><summary>消耗品の残量確認を追加</summary><p className="muted">残量を確認する周期の目安です。必要なものだけ追加し、買い足しの必要性は本人が判断します。購入や家計簿への支出は自動登録しません。</p><button className="button primary" disabled={!enabled} onClick={event=>open(null,{category:consumableCategory,interval:7},event.currentTarget)}>＋ 自由に消耗品を追加</button>{rows.filter(r=>r.data.category===consumableCategory&&!consumableTemplates.some(t=>templateMatches([r],t).length)).map(r=><div className="row" key={r.key}><span>{r.data.title}</span><button type="button" className="button secondary" disabled={!enabled} onClick={event=>open(r,undefined,event.currentTarget)}>{r.data.active?'登録済みを確認':'停止中の項目を確認'}</button></div>)}<ChoreTemplateRows templates={consumableTemplates} rows={rows} enabled={enabled} open={open}/></details>
 <details className="data-card"><summary>家事テンプレートから追加</summary><p className="muted">目安の周期です。説明書や使用状況に応じて変更してください。</p><ChoreTemplateRows templates={choreTemplates} rows={rows} enabled={enabled} open={open}/></details>
 </section>
 {v&&<Modal title={editing.row?'家事を編集':'家事を追加'} busy={busy} close={requestClose} initialFocusRef={editing.row?undefined:choreTitle}><form onSubmit={submit} onFocusCapture={event=>{if(event.target.matches("input,select,textarea"))lastEditorField.current=event.target}}>
 {discard&&<section className="data-card" aria-label="家事の未保存入力の確認"><p className="alert" role="alert" tabIndex={-1} ref={discardWarning}>未保存の入力があります。破棄して閉じると今回の変更は保存されません。</p><div className="record-actions"><button type="button" className="button secondary" disabled={busy} onClick={cancelDiscard}>入力を続ける</button><button type="button" className="button text-danger" disabled={busy} onClick={closeEditing}>入力を破棄して閉じる</button></div></section>}
 {stale&&<p className="alert" role="alert">別の編集が先に保存されました。入力内容は保持しています。必要な内容を控え、閉じて最新の家事を開き直してください。</p>}
 <fieldset className="editor-fields" disabled={busy||discard}>
 <div><label>家事名<input ref={choreTitle} required maxLength={120} aria-describedby={duplicateChoreCount>0?duplicateChoreId:undefined} value={v.title} onChange={e=>set('title',e.target.value)}/></label>{duplicateChoreCount>0&&<p className="notice" id={duplicateChoreId} role="status">同じ名前の家事が既に{duplicateChoreCount}件あります。2人で別々に登録した二重登録でないか確認してください。保存すると期限・ホームの家事件数にも別々に数えられます。場所違いなど別の家事として必要な場合は、そのまま保存できます。</p>}</div>
 <div><label>分類<input maxLength={80} aria-describedby={categoryRestock?categoryRestockId:undefined} value={v.category} onChange={e=>set('category',e.target.value)}/></label>{categoryRestock&&<p className="notice" id={categoryRestockId} role="status">分類が「消耗品」でなくなったため、このまま保存すると買い足しの印が削除され、買い足しの件数からも外れます。共有相手が付けた印かもしれません。分類の入力間違いなら「消耗品」に戻してください。消耗品でなくなった意図した変更なら、そのまま保存できます。</p>}</div>
 <div><label>周期（日）<input type="number" min={1} max={3650} step={1} required aria-describedby={longInterval?longIntervalId:undefined} value={v.interval} onChange={e=>set('interval',e.currentTarget.value)}/></label>{longInterval&&<p className="notice" id={longIntervalId} role="status">周期が{choreInterval}日（約{Math.round(choreInterval/365)}年）です。完了を記録すると次回予定が約{Math.round(choreInterval/365)}年先になり、その間は期限の件数に入りません。桁の入力間違いでないか確認してください。数年に一度のメンテナンスとして意図している場合は、そのまま保存できます。</p>}</div>
 <label>周期の基準<select value={v.mode} onChange={e=>set('mode',e.target.value)}>{Object.entries(choreModes).map(([k,n])=><option key={k} value={k}>{n}</option>)}</select></label>
 <div><label>次回予定日<input type="date" required aria-describedby={pastNextDue?pastNextDueId:farNextDue?farNextDueId:doneDayNextDue?doneDayNextDueId:undefined} value={v.nextDue} onChange={e=>set('nextDue',e.target.value)}/></label>{pastNextDue&&<p className="notice" id={pastNextDueId} role="status">次回予定日（{v.nextDue.replaceAll('-','/')}）が過去の日付です。保存すると期限超過として表示され、ホームの家事件数にも入ります。年・月の入力間違いでないか確認してください。すでに期限を過ぎた家事として登録する場合は、そのまま保存できます。</p>}{farNextDue&&<p className="notice" id={farNextDueId} role="status">次回予定日（{v.nextDue.replaceAll('-','/')}）は周期{choreInterval}日に対して約{daysUntilDue}日先です。保存するとその日まで期限の件数に入らず、共有相手には当面やらなくてよい家事に見えます。年・月の入力間違いでないか確認してください。季節ものなど意図して先に設定する場合は、そのまま保存できます。</p>}{doneDayNextDue&&<p className="notice" id={doneDayNextDueId} role="status">次回予定日（{v.nextDue.replaceAll('-','/')}）が最終実施日（{lastDoneDay.replaceAll('-','/')}）以前です。保存すると期限の件数に入りますが、実施済みのため完了を記録できず、共有相手にもやることが残っているように見えます。日付の入力間違いでないか確認してください。意図した日付なら、そのまま保存できます。</p>}</div>
 <label>担当（任意）<input maxLength={80} value={v.assignee} onChange={e=>set('assignee',e.target.value)}/></label>
 <label>メモ・型番・消耗品<textarea maxLength={2000} value={v.notes} onChange={e=>set('notes',e.target.value)}/></label>
 <div><label>説明書URL<input maxLength={2000} aria-describedby={invalidUrl?invalidUrlId:undefined} value={v.url} onChange={e=>set('url',e.target.value)}/></label>{invalidUrl&&<p className="notice" id={invalidUrlId} role="status">この説明書URLはリンクとして開けません。http:// または https:// から始まるURLに直すと、一覧から開けるようになります。</p>}</div>
 <div><label className="check-field"><input type="checkbox" aria-describedby={stoppedRestock?stoppedRestockId:undefined} checked={v.active} onChange={e=>set('active',e.target.checked)}/> 有効</label>{stoppedRestock&&<p className="notice" id={stoppedRestockId} role="status">買い足しの印が付いたまま停止します。保存すると買い足しの件数から外れますが、一覧では「買い足し：必要（共有中）」と表示され続け、印を解除するボタンも使えなくなります。買い足しが済んでいるなら有効のまま先に印を解除してください。一時停止として意図している場合は、そのまま保存できます。</p>}</div>
 </fieldset>{error&&<p className="alert" role="alert">{error}</p>}{edited&&editTrash&&!discard&&<section className="data-card" aria-label="家事のゴミ箱移動確認"><p>「{edited.data.title}」を履歴ごとゴミ箱へ移動します。{demo?'移動した直後はこの画面で取り消せます。それ以外は再読み込みで初期化されます。':'移動した直後はこの画面で取り消せます。それ以外は設定のゴミ箱から復元できます。'}</p>{JSON.stringify(editing.values)!==editing.original&&<p className="alert">未保存の入力は反映されません。</p>}<div className="record-actions"><button type="button" className="button secondary" disabled={busy} onClick={()=>setEditTrash(false)}>キャンセル</button><button type="button" className="button text-danger" disabled={!enabled||busy||stale} onClick={()=>void trashEdited()}>ゴミ箱へ移動する</button></div></section>}<div className="dialog-foot">{edited&&!editTrash&&!discard&&<button type="button" className="button text-danger" disabled={!enabled||busy||stale} onClick={()=>setEditTrash(true)}>ゴミ箱へ移動</button>}<button className="button primary" disabled={!enabled||busy||stale||editTrash||discard}>保存</button></div></form></Modal>}
 </section>
}
