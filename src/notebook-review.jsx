import {SharedNotebook} from './shared-notebook.jsx';
import {notebookReviewUid} from './notebook-review-store.js';

// Review-only presentation. Attention metadata exists solely in the in-memory fixture.
export function NotebookReview({store,attention,disabled,leaveGuard,onToDo}){
 return <>
  <p className="muted">連絡帳の架空比較：投稿・既読・対応状況はこの画面内のメモリだけに保存し、再読み込みで初期化されます。</p>
  {attention.length>0&&<section className="data-card" aria-label="本人宛の未読・未対応">
   <h2>自分宛の確認</h2>
   {attention.map(row=><article key={row.topic+':'+row.id}>
    <p><strong>{row.theme}</strong> ／ {row.body}</p>
    <div className="record-actions">
     {row.unread&&<button type="button" className="button secondary" disabled={disabled} onClick={()=>store.acknowledge(row.topic,row.id,'unread')}>既読にする</button>}
     {row.unhandled&&<button type="button" className="button secondary" disabled={disabled} onClick={()=>store.acknowledge(row.topic,row.id,'unhandled')}>対応済みにする</button>}
    </div>
   </article>)}
  </section>}
  <SharedNotebook store={store} uid={notebookReviewUid} trial disabled={disabled} leaveGuard={leaveGuard} onToDo={onToDo}/>
 </>;
}
