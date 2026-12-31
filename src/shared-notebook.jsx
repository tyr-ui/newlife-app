import {useEffect,useId,useRef,useState} from 'react';
import './shared-notebook.css';

const newId=()=>crypto.randomUUID();
// Preserve history as the live window moves; older theme pages must not replace a newer name.
const nameRevision=row=>row?.nameRevision??0;
function mergeHistory(previous,next,ascending){const byId=new Map(previous.map(row=>[row.id,row]));for(const row of next){if(!byId.has(row.id)||(ascending?(row.revision??0)>=(byId.get(row.id).revision??0):nameRevision(row)>=nameRevision(byId.get(row.id))))byId.set(row.id,row)}const compare=(a,b)=>(a.createdAt?.seconds??0)-(b.createdAt?.seconds??0)||(a.createdAt?.nanoseconds??0)-(b.createdAt?.nanoseconds??0)||(a.id<b.id?-1:a.id>b.id?1:0);return [...byId.values()].sort((a,b)=>ascending?compare(a,b):-compare(a,b));}
const todoDraft=(row,theme)=>({title:row.body.slice(0,80),stage:theme,status:'未着手',completed:false,detail:row.body+'\n\n（連絡帳「'+theme+'」から転記）'});
const stamp=value=>{const date=value?.toDate?.()??(value instanceof Date?value:null);return date&&!Number.isNaN(+date)?new Intl.DateTimeFormat('ja-JP',{month:'numeric',day:'numeric',hour:'2-digit',minute:'2-digit',timeZone:'Asia/Tokyo'}).format(date):'時刻確認中';};
// Dependency-injected view: a real authorized store can be connected after approval.
export function SharedNotebook({store,uid,onToDo,leaveGuard,disabled=false,trial=false}){
 const [topics,setTopics]=useState([]),[selected,setSelected]=useState(null),[messages,setMessages]=useState([]),[name,setName]=useState(''),[body,setBody]=useState(''),[search,setSearch]=useState(''),[busy,setBusy]=useState(false),[loading,setLoading]=useState(true),[error,setError]=useState(''),[reload,setReload]=useState(0),[cached,setCached]=useState(false);
 const [rename,setRename]=useState(null),[topicReady,setTopicReady]=useState(false),[addressee,setAddressee]=useState('other');
 const [postEditor,setPostEditor]=useState(null),[postReady,setPostReady]=useState(false),[postCurrent,setPostCurrent]=useState(null);
 const selectedId=selected?.id,postId=postEditor?.id;
 const postStale=Boolean(postEditor&&postCurrent&&(postCurrent.revision??0)!==postEditor.revision);
 const postDirty=Boolean(postEditor&&postEditor.value!==postEditor.original);
 const renameDirty=Boolean(rename&&rename.value.trim()!==rename.original);
 const renameStale=Boolean(rename&&nameRevision(selected)!==rename.revision);
 const [liveIds,setLiveIds]=useState(null);
 const [historyEnd,setHistoryEnd]=useState(false),[topicEnd,setTopicEnd]=useState(false);
 const pending=useRef(null),lock=useRef(false),revoked=useRef(false);
 const messageId=useId();
 const [accessDenied,setAccessDenied]=useState(false),[leavePending,setLeavePending]=useState(false);
 useEffect(()=>{
  let current=true,stop=()=>{},stopTopic=()=>{};
  if(revoked.current)return;
  setAccessDenied(false);setLoading(true);setError('');setCached(false);setTopicReady(false);setLiveIds(null);
  const receive=(rows,state={})=>{if(!current||revoked.current)return;const unconfirmed=Boolean(state.cached||state.pending);const setter=selected?setMessages:setTopics;setter(previous=>unconfirmed?previous:mergeHistory(previous,rows,Boolean(selected)));if(selected)setLiveIds(unconfirmed?null:new Set(rows.map(row=>row.id)));setCached(unconfirmed);setLoading(false)};
  const fail=()=>{if(current){revoked.current=true;setPostEditor(null);setPostCurrent(null);setPostReady(false);setAccessDenied(true);setSelected(null);setLeavePending(false);setRename(null);setTopicReady(false);setMessages([]);setTopics([]);setLiveIds(null);setName('');setBody('');setSearch('');pending.current=null;setHistoryEnd(false);setTopicEnd(false);setError('連絡帳を読み込めませんでした。再試行してください。');setLoading(false);setCached(true)}};
  const receiveTopic=(rows,state={})=>{if(!current||revoked.current)return;const confirmed=!state.cached&&!state.pending&&rows[0]?.id===selectedId;setTopicReady(confirmed);if(confirmed){const row=rows[0];setSelected(old=>old?.id===row.id&&nameRevision(row)>=nameRevision(old)?row:old);setTopics(old=>mergeHistory(old,[row],false))}};
  try{
   if(selectedId&&store.subscribeTopic)stopTopic=store.subscribeTopic(selectedId,receiveTopic,fail);
   if(selected&&store.subscribeMessages)stop=store.subscribeMessages(selected.id,receive,fail);
   else if(!selected&&store.subscribeTopics)stop=store.subscribeTopics(receive,fail);
   else Promise.resolve(selected?store.readMessages(selected.id):store.readTopics()).then(receive,fail);
  }catch{fail()}
  return()=>{current=false;stop();stopTopic()};
 },[store,selectedId,reload]);
 useEffect(()=>{
  if(!selectedId||!postId||!store.subscribeMessage)return;
  let active=true;setPostReady(false);setPostCurrent(null);
  const stop=store.subscribeMessage(selectedId,postId,(rows,state={})=>{if(!active||revoked.current)return;const row=rows[0];const confirmed=!state.cached&&!state.pending&&row?.id===postId;setPostReady(confirmed);if(confirmed){setPostCurrent(old=>old&&(old.revision??0)>(row.revision??0)?old:row);setMessages(old=>mergeHistory(old,[row],true));setPostEditor(old=>old?.awaitRestore!==undefined&&(row.revision??0)>=old.awaitRestore?null:old)}},()=>{if(active&&!revoked.current){setPostEditor(null);setPostCurrent(null);setPostReady(false);setError('投稿を読み込めません。最新状態を確認してください。');}});
  return()=>{active=false;stop()};
 },[store,selectedId,postId,reload]);
 useEffect(()=>{const guard=e=>{if(name.trim()||body.trim()||renameDirty||postDirty||lock.current){e.preventDefault();e.returnValue='';}};window.addEventListener('beforeunload',guard);return()=>window.removeEventListener('beforeunload',guard)},[name,body,renameDirty,postDirty]);
 useEffect(()=>{if(!leaveGuard)return;const guard=()=>!lock.current&&(!(name.trim()||body.trim()||renameDirty||postDirty)||window.confirm('未送信の入力を破棄しますか？'));leaveGuard.current=guard;return()=>{if(leaveGuard.current===guard)leaveGuard.current=null}},[leaveGuard,name,body,renameDirty,postDirty]);
 async function refresh(){
  if(lock.current)return;
  if(!revoked.current){setReload(n=>n+1);return}
  lock.current=true;setBusy(true);setError('');
  try{await (store.refreshAccess?.()??store.checkAccess?.());revoked.current=false;setAccessDenied(false);setSelected(null);setTopics([]);setMessages([]);setReload(n=>n+1)}
  catch{setError('連絡帳へのアクセス権を確認できませんでした。再試行してください。')}
  finally{lock.current=false;setBusy(false)}
 }
 function finishLeave(){if(lock.current)return;setPostEditor(null);setPostCurrent(null);setPostReady(false);setLeavePending(false);setRename(null);setTopicReady(false);setSelected(null);setLiveIds(null);setBody('');pending.current=null;setMessages([]);setHistoryEnd(false);setError('');}
 function leave(){if(lock.current)return;if(renameDirty&&!window.confirm('変更中のテーマ名を破棄しますか？'))return;if(postDirty&&!window.confirm('編集中の投稿を破棄しますか？'))return;if(body.trim()){setLeavePending(true);return;}finishLeave();}
 function openTopic(topic){setName('');setRename(null);setTopicReady(false);setMessages([]);setLiveIds(null);setHistoryEnd(false);setSelected(topic);setError('');pending.current=null}
 async function write(kind){
  const value=(kind==='topic'?name:body).trim(),target=kind==='topic'?'topic':selected?.id;
  if(disabled||cached||loading||lock.current||revoked.current||!value||!target)return;
  if(!pending.current||pending.current.target!==target||pending.current.value!==value)pending.current={target,value,id:newId()};
  const {id}=pending.current;lock.current=true;setBusy(true);setError('');
  try{if(kind==='topic'){await store.createTopic(id,value);pending.current=null;if(!revoked.current)openTopic({id,name:value})}else{await store.send(target,id,value,addressee==='other'?'other':null);setBody('');pending.current=null;if(!store.subscribeMessages)setReload(n=>n+1)}}
  catch{if(!revoked.current)setError('保存できませんでした。入力を残しています。再試行してください。')}
  finally{lock.current=false;setBusy(false)}
 }
 async function ack(row,field){
  if(disabled||busy||cached||loading||lock.current||!selectedId)return;
  lock.current=true;setBusy(true);setError('');
  try{await store.acknowledge(selectedId,row.id,field);if(!revoked.current)setMessages(previous=>mergeHistory(previous,[{...row,[field==='read'?'readAt':'handledAt']:new Date()}],true));if(!store.subscribeMessages)setReload(n=>n+1)}
  catch{if(!revoked.current)setError('確認状態を保存できませんでした。再試行してください。')}
  finally{lock.current=false;setBusy(false)}
 }
 async function saveName(event){
  event.preventDefault();if(!rename||renameStale||!topicReady||disabled||cached||loading||lock.current||leavePending||!rename.value.trim())return;
  const target=selectedId;lock.current=true;setBusy(true);setError('');
  try{await store.renameTopic(target,rename.value,rename.revision);if(!revoked.current)setRename(null)}
  catch{if(!revoked.current)setError('テーマ名を保存できませんでした。現在の名称を確認してください。入力は保持しています。')}
  finally{lock.current=false;setBusy(false)}
 }
 function openPost(row){
  if(disabled||busy||cached||loading||lock.current||postEditor||row.author!==uid)return;
  setError('');setPostReady(false);setPostCurrent(null);setPostEditor({id:row.id,revision:row.revision??0,original:row.body,value:row.body,deleted:Boolean(row.deleted)});
 }
 async function changePost(action){
  if(!postEditor||!postCurrent||!postReady||postStale||postCurrent.author!==uid||disabled||busy||cached||loading||lock.current||leavePending)return;
  if(action==='edit'&&(!postDirty||!postEditor.value.trim()||postCurrent.deleted))return;
  if(action==='delete'&&!window.confirm('投稿を削除しますか？ 本文は保存され、本人が復元できます。'))return;
  if(action==='restore'&&!postCurrent.deleted)return;
  lock.current=true;setBusy(true);setError('');
  try{
   const revision=await store.changeMessage(selectedId,postEditor.id,postEditor.revision,action,postEditor.value);
   if(!revoked.current){
    // The latest window may no longer include this older post; update the confirmed local mutation
    // while the dedicated listener supplies its server timestamp and any newer revision.
    if(action!=='restore')setMessages(previous=>mergeHistory(previous,[{...postCurrent,revision,deleted:action==='delete',body:action==='delete'?'':postEditor.value.trim()}],true));
    // Restore needs the original body from the confirmed individual listener, not a fabricated value.
    if(action==='restore'){setPostReady(false);setPostEditor(old=>old?{...old,awaitRestore:revision}:old);setReload(n=>n+1)}
    else {setPostEditor(null);setPostCurrent(null);setPostReady(false)}
   }
  }catch{if(!revoked.current)setError('投稿を変更できませんでした。最新状態を確認してください。入力は保持しています。')}
  finally{lock.current=false;setBusy(false)}
 }
 async function checkOldPost(row,transfer=false){
  if(!store.readMessage||!selectedId||disabled||busy||cached||loading||lock.current||leavePending||revoked.current||(transfer&&(postEditor||rename)))return;
  lock.current=true;setBusy(true);setError('');
  try{
   const fresh=await store.readMessage(selectedId,row.id);
   if(revoked.current)return;
   setMessages(previous=>mergeHistory(previous,[fresh],true));
   if(transfer){
    if(fresh.deleted||(fresh.revision??0)!==(row.revision??0)||fresh.body!==row.body){setError('投稿が変更されました。最新の内容を確認してからToDoに追加してください。');return}
    onToDo?.(todoDraft(fresh,selected.name));
   }
  }catch{if(!revoked.current)setError('投稿の最新状態を確認できません。通信とアクセス権限を確認してください。')}
  finally{lock.current=false;setBusy(false)}
 }
 async function loadOlder(){
  const target=selected?.id,read=target?store.readOlderMessages:store.readOlderTopics,before=target?messages[0]:topics.at(-1);
  if(!read||!before||disabled||cached||loading||lock.current)return;
  lock.current=true;setBusy(true);setError('');
  try{const page=target?await read(target,before):await read(before);if(revoked.current)return;(target?setMessages:setTopics)(previous=>mergeHistory(previous,page.rows,Boolean(target)));(target?setHistoryEnd:setTopicEnd)(!page.hasMore)}
  catch{if(!revoked.current)setError('以前の履歴を取得できませんでした。表示中の履歴は保持しています。')}
  finally{lock.current=false;setBusy(false)}
 }
 const filtered=topics.filter(t=>t.name.toLocaleLowerCase().includes(search.trim().toLocaleLowerCase()));
 return <section className="notebook-view" aria-label="連絡帳">
  {trial&&<p className="muted">架空の試験画面です。投稿は本番へ送信されません。</p>}
  {accessDenied?<p>アクセスできません。更新して権限を確認してください。</p>:selected?<><div className="notebook-heading"><button type="button" className="button secondary" disabled={busy} onClick={leave}>‹ テーマ一覧</button><h2>{selected.name}</h2></div>{store.renameTopic&&store.subscribeTopic&&!leavePending&&(!rename?<button type="button" className="button secondary" disabled={disabled||busy||cached||loading||!topicReady} onClick={()=>{setError('');setRename({original:selected.name,value:selected.name,revision:nameRevision(selected)})}}>テーマ名を変更</button>:<form className="data-card" aria-label="テーマ名称変更" onSubmit={saveName}><label>変更後のテーマ名<input value={rename.value} maxLength={80} disabled={busy||disabled} onChange={e=>setRename(old=>({...old,value:e.target.value}))}/></label>{renameStale&&<p role="status">相手の端末でテーマ名が変更されました。変更を取り消し、最新の名前から開き直してください。</p>}<div className="record-actions"><button type="submit" className="button primary" disabled={busy||disabled||cached||loading||!topicReady||renameStale||!rename.value.trim()||!renameDirty}>名称を保存</button><button type="button" className="button secondary" disabled={busy} onClick={()=>{if(!renameDirty||window.confirm('変更中のテーマ名を破棄しますか？')){setRename(null);setError('')}}}>名称変更を取り消す</button></div></form>)}{leavePending&&<section className="data-card" aria-label="未送信メッセージの確認"><p>未送信のメッセージを破棄しますか？</p><div className="record-actions"><button type="button" className="button secondary" onClick={()=>setLeavePending(false)}>入力を続ける</button><button type="button" className="button text-danger" disabled={busy} onClick={finishLeave}>破棄してテーマ一覧へ</button></div></section>}<p className="muted">2人で相談・申し送り。実行する作業はToDoに転記できます。</p>
   {store.readOlderMessages&&messages.length>=100&&!historyEnd&&<button type="button" className="button secondary" disabled={disabled||busy||cached||loading} onClick={loadOlder}>以前の投稿を表示</button>}
   <div className="notebook-messages" aria-label="会話履歴">{messages.map(row=><article key={row.id} className={'notebook-message'+(row.author===uid?' own':'')}><small>{row.author===uid?'自分':'相手'} ／ {stamp(row.createdAt)}</small><p>{row.deleted?'削除済みの投稿':row.body}</p>{store.readMessage&&!liveIds?.has(row.id)&&<><small>取得時点の履歴・自動更新対象外</small><button type="button" className="button secondary" disabled={disabled||busy||cached||loading||leavePending} onClick={()=>void checkOldPost(row)}>最新の投稿を確認</button></>}{row.author===uid&&store.changeMessage&&store.subscribeMessage&&<button type="button" className="button secondary" disabled={disabled||busy||cached||loading||Boolean(postEditor)||leavePending} onClick={()=>openPost(row)}>{row.deleted?'削除を取り消す':'投稿を編集・削除'}</button>}{!row.deleted&&row.recipient===uid&&store.acknowledge&&<span className="record-actions">{!row.readAt&&<button type="button" className="button secondary" disabled={disabled||busy||cached||loading} onClick={()=>void ack(row,'read')}>既読にする</button>}{!row.handledAt&&<button type="button" className="button secondary" disabled={disabled||busy||cached||loading} onClick={()=>void ack(row,'handled')}>対応済みにする</button>}</span>}{!row.deleted&&row.author===uid&&row.recipient&&<small>相手宛・{row.readAt?'既読':'未読'}・{row.handledAt?'対応済み':'未対応'}</small>}{!row.deleted&&onToDo&&<button type="button" className="button secondary" disabled={disabled||busy||cached||loading||leavePending||Boolean(postEditor)||Boolean(rename)} onClick={()=>{if(store.readMessage)void checkOldPost(row,true);else onToDo(todoDraft(row,selected.name))}}>ToDoに追加</button>}</article>)}{!loading&&!messages.length&&<p>まだメッセージはありません。</p>}</div>{postEditor&&!leavePending&&<section className="data-card" aria-label="投稿の編集・削除"><h3>投稿の編集・削除</h3>{!postReady&&<p role="status">最新の投稿を確認中…</p>}{postStale&&<p role="alert">別の端末で投稿が変更されました。編集を取り消して最新状態を確認してください。</p>}{!postEditor.deleted&&<label>編集する本文<textarea rows={4} maxLength={4000} value={postEditor.value} disabled={busy||disabled} onChange={e=>setPostEditor(old=>({...old,value:e.target.value}))}/></label>}<div className="record-actions">{postEditor.deleted?<button type="button" className="button primary" disabled={busy||disabled||!postReady||postStale||cached||loading} onClick={()=>void changePost('restore')}>投稿を復元</button>:<><button type="button" className="button primary" disabled={busy||disabled||!postReady||postStale||cached||loading||!postDirty||!postEditor.value.trim()} onClick={()=>void changePost('edit')}>編集を保存</button><button type="button" className="button text-danger" disabled={busy||disabled||!postReady||postStale||cached||loading} onClick={()=>void changePost('delete')}>投稿を削除</button></>}<button type="button" className="button secondary" disabled={busy} onClick={()=>{if(!postDirty||window.confirm('編集中の投稿を破棄しますか？')){setPostEditor(null);setPostCurrent(null);setPostReady(false);setError('')}}}>編集を取り消す</button></div></section>}
   <form onSubmit={e=>{e.preventDefault();write('message')}}><label>宛先<select aria-label="宛先" value={addressee} disabled={disabled||busy||leavePending} onChange={e=>setAddressee(e.target.value)}><option value="other">相手宛（既読・対応の確認あり）</option><option value="general">全体への共有</option></select></label><label htmlFor={messageId}>メッセージ</label><textarea id={messageId} value={body} maxLength={4000} rows={3} onChange={e=>setBody(e.target.value)} disabled={disabled||busy||leavePending}/><button className="button primary" disabled={disabled||busy||leavePending||cached||loading||!body.trim()}>送信</button></form>
  </>:<><h2>連絡帳</h2><p className="muted">旅行・保険・保育園など、テーマ別に2人でやり取りします。</p><label>テーマを検索<input type="search" value={search} onChange={e=>setSearch(e.target.value)} /></label>
   <div className="notebook-topics">{filtered.map(topic=><button key={topic.id} type="button" className="button secondary notebook-topic" disabled={busy} onClick={()=>{if(lock.current)return;if(name.trim()&&!window.confirm('入力中のテーマ名を破棄して、別のテーマを開きますか？'))return;openTopic(topic)}}>{topic.name} <span aria-hidden="true">›</span></button>)}{!loading&&!filtered.length&&<p>テーマがありません。</p>}</div>
   {store.readOlderTopics&&topics.length>=100&&!topicEnd&&<><p className="muted">検索対象は読み込み済みのテーマです。</p><button type="button" className="button secondary" disabled={disabled||busy||cached||loading} onClick={loadOlder}>以前のテーマを表示</button></>}
   <form onSubmit={e=>{e.preventDefault();write('topic')}}><label>新しいテーマ<input value={name} maxLength={80} onChange={e=>setName(e.target.value)} disabled={disabled||busy}/></label><button className="button primary" disabled={disabled||busy||cached||loading||!name.trim()}>テーマを作成</button></form>
  </>}
  {loading&&<p role="status">読み込み中…</p>}{cached&&<p role="status">同期確認中です。確定するまで送信できません。</p>}{error&&<p className="alert" role="alert">{error}</p>}<button type="button" className="button secondary" disabled={busy||loading} onClick={()=>void refresh()}>更新</button>
 </section>
}
