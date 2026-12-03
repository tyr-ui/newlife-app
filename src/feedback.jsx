import { useState } from 'react';
export function Feedback({rows, enabled, edit, add, change, actor}) {
  const [notice,setNotice] = useState('');
  const sorted=[...rows].sort((a,b)=>(b.updatedAt?.toMillis()??0)-(a.updatedAt?.toMillis()??0));
  const pending=sorted.filter(r=>!r.data.checked),completed=sorted.filter(r=>r.data.checked);
  const prompt = ['新生活ノート（tyr-ui/newlife-app）の改善要望です。既存データを保護し、変更をPRで検証してください。',...pending.map((r,i)=> (i+1)+'. '+r.data.title+'\n'+(r.data.current||''))].join('\n\n');
  return <section className="section">
    <h2>アプリ改善要望</h2>
    <p className="muted">2人の要望を共有します。ここで登録してもAIへ自動送信・実装はされません。未対応の要望を確認し、個人情報や鍵を含めず開発者へ渡してください。</p>
    <button className="button primary" disabled={!enabled} onClick={add}>＋ 改善要望を追加</button>
    {rows.length===0 && <p className="empty">まだ改善要望はありません。</p>}
    <h3 className="feedback-heading">未対応 {pending.length}件</h3>
    {pending.length===0&&<p className="empty">未対応の要望はありません。</p>}
    {pending.map(r=><article className="record" key={r.key}>
      <h3>{r.data.title}</h3>
      <p className="muted">{r.data.checked?'対応済み':'未対応'}・最終編集：{r.updatedBy===actor?'自分':'共有相手'}</p>
      <p className="record-note">{r.data.current}</p>
      {r.data.answer && <p className="record-note">対応メモ：{r.data.answer}</p>}
      <div className="record-actions"><button className="button secondary" onClick={()=>edit(r)}>編集</button><button className="button secondary" disabled={!enabled} onClick={()=>change(r,{checked:!r.data.checked})}>{r.data.checked?'未対応に戻す':'対応済みにする'}</button></div>
    </article>)}
    <details className="data-card completed-feedback"><summary>対応済み（{completed.length}件）</summary>{completed.map(r=><article className="record" key={r.key}><h3>{r.data.title}</h3><p className="muted">対応済み・最終編集：{r.updatedBy===actor?'自分':'共有相手'}</p><p className="record-note">{r.data.current}</p>{r.data.answer&&<p className="record-note">対応メモ：{r.data.answer}</p>}<div className="record-actions"><button className="button secondary" onClick={()=>edit(r)}>編集</button><button className="button secondary" disabled={!enabled} onClick={()=>change(r,{checked:false})}>未対応に戻す</button></div></article>)}</details>
    {pending.length>0 && <details className="data-card"><summary>未対応の要望をChatGPTへ渡す（{pending.length}件）</summary>
      <p className="muted">以下の内容だけをコピーし、必要に応じて削除・修正してから開発用チャットに貼り付けてください。</p>
      <textarea aria-label="開発用の要望一覧" readOnly rows="7" value={prompt} onFocus={e=>e.target.select()}/>
      <button className="button secondary" onClick={async()=>{try{await navigator.clipboard.writeText(prompt);setNotice('コピーしました。');}catch{setNotice('上の文章を選択してコピーしてください。');}}}>要望をコピー</button>
      <p role="status">{notice}</p>
    </details>}
  </section>;
}
