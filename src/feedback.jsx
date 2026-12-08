import { useState } from 'react';
function FeedbackCard({row:r,enabled,edit,change,actor,failure}){
  const checked=r.data.checked;
  return <article className="record">
    <h3>{r.data.title}</h3>
    <p className="muted feedback-state"><strong className={checked?'feedback-done':'feedback-pending'}>{checked?'対応済み':'未対応'}</strong>・最終編集：{r.updatedBy===actor?'自分':'共有相手'}</p>
    <p className="record-note">{r.data.current}</p>
    {r.data.answer&&<p className="record-note">対応メモ：{r.data.answer}</p>}
    <div className="record-actions"><button className="button secondary" onClick={()=>edit(r)}>編集</button><button className="button secondary" disabled={!enabled} onClick={()=>change(r,{checked:!checked})}>{checked?'未対応に戻す':'対応済みにする'}</button></div>
    {failure&&<p className="alert" role="alert">{failure}</p>}
  </article>;
}
export function Feedback({rows, enabled, edit, add, change, actor}) {
  const [notice,setNotice] = useState(null);
  const [result,setResult]=useState(null);
  const [changing,setChanging]=useState(false);
  const [failure,setFailure]=useState(null);
  const [completedOpen,setCompletedOpen]=useState(false),[completedLimit,setCompletedLimit]=useState(20);
  const sorted=[...rows].sort((a,b)=>(b.updatedAt?.toMillis()??0)-(a.updatedAt?.toMillis()??0));
  const pending=sorted.filter(r=>!r.data.checked),completed=sorted.filter(r=>r.data.checked);
  const prompt = ['新生活ノート（tyr-ui/newlife-app）の改善要望です。既存データを保護し、変更をPRで検証してください。',...pending.map((r,i)=> (i+1)+'. '+r.data.title+'\n'+(r.data.current||''))].join('\n\n');
  async function changeStatus(row,patch,undo=false){
    if(!enabled||changing)return;
    setChanging(true);setFailure(null);if(!undo)setResult(null);
    try{
      if(!await change(row,patch))throw Error();
      setResult({key:row.key,title:row.data.title,checked:patch.checked,revision:row.revision+1});
    }catch{
      setFailure({key:row.key,undo,text:'「'+row.data.title+'」の'+(undo?'直前の変更を取り消せませんでした。':'対応状況を更新できませんでした。')+'同期・最新の一覧を確認してください。'});
    }finally{setChanging(false)}
  }
  // Only offer undo against the exact revision just saved by this user.
  const resultRow=result&&rows.find(r=>r.key===result.key);
  const undoRow=resultRow&&resultRow.revision===result.revision&&resultRow.updatedBy===actor&&Boolean(resultRow.data.checked)===result.checked?resultRow:null;
  const resultSuperseded=result&&(!resultRow||resultRow.revision>result.revision);
  const failureByUndo=failure?.undo&&failure.key===result?.key;
  const failureByCard=failure&&!failure.undo&&[...pending,...(completedOpen?completed.slice(0,completedLimit):[])].some(r=>r.key===failure.key);
  const cardFailure=r=>!failure?.undo&&failure?.key===r.key?failure.text:'';
  return <section className="section">
    <h2>アプリ改善要望</h2>
    <p className="muted">2人の要望を共有します。ここで登録してもAIへ自動送信・実装はされません。未対応の要望を確認し、個人情報や鍵を含めず開発者へ渡してください。</p>
    <button className="button primary" disabled={!enabled} onClick={add}>＋ 改善要望を追加</button>
    {failure&&!failureByUndo&&!failureByCard&&<p className="alert" role="alert">{failure.text}</p>}
    {result&&<div className="data-card feedback-result"><p role="status">「{result.title}」を{result.checked?'対応済み':'未対応'}にしました。</p>{failureByUndo&&<p className="alert" role="alert">{failure.text}</p>}{resultSuperseded&&<p className="muted">その後、項目が更新されたため、取り消しはできません。現在の一覧を確認してください。</p>}<div className="record-actions">{undoRow&&<button type="button" className="button secondary" disabled={!enabled||changing} onClick={()=>void changeStatus(undoRow,{checked:!result.checked},true)}>直前の変更を元に戻す</button>}<button type="button" className="button secondary" onClick={()=>{setResult(null);if(failureByUndo)setFailure(null)}}>通知を閉じる</button></div></div>}
    <h3 className="feedback-heading">未対応 {pending.length}件</h3>
    {pending.length===0&&<p className="empty">{rows.length===0?'まだ改善要望はありません。':'未対応の要望はありません。'}</p>}
    {pending.map(r=><FeedbackCard key={r.key} row={r} enabled={enabled&&!changing} edit={edit} change={changeStatus} actor={actor} failure={cardFailure(r)}/>)}
    <details className="data-card completed-feedback" onToggle={e=>{setCompletedOpen(e.currentTarget.open);if(!e.currentTarget.open)setCompletedLimit(20)}}>
      <summary>対応済み（{completed.length}件）</summary>
      {completedOpen&&<>
        {completed.length===0?<p className="empty">対応済みの要望はありません。</p>:<p className="muted">更新日時の新しい順に {Math.min(completedLimit,completed.length)} / {completed.length}件を表示</p>}
        {completed.slice(0,completedLimit).map(r=><FeedbackCard key={r.key} row={r} enabled={enabled&&!changing} edit={edit} change={changeStatus} actor={actor} failure={cardFailure(r)}/>)}
        {completed.length>completedLimit&&<button type="button" className="button secondary" onClick={()=>setCompletedLimit(n=>n+20)}>さらに{Math.min(20,completed.length-completedLimit)}件表示</button>}
      </>}
    </details>
    {pending.length>0 && <details className="data-card"><summary>未対応の要望をChatGPTへ渡す（{pending.length}件）</summary>
      <p className="muted">以下の内容だけをコピーし、必要に応じて削除・修正してから開発用チャットに貼り付けてください。</p>
      <textarea aria-label="開発用の要望一覧" readOnly rows="7" value={prompt} onFocus={e=>e.target.select()}/>
      <button className="button secondary" onClick={async()=>{try{await navigator.clipboard.writeText(prompt);setNotice({prompt,text:'コピーしました。'});}catch{setNotice({prompt,text:'上の文章を選択してコピーしてください。'});}}}>要望をコピー</button>
      <p role="status">{notice?.prompt===prompt?notice.text:''}</p>
    </details>}
  </section>;
}
