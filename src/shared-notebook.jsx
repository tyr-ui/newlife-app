import {useEffect,useRef,useState} from 'react';
import './shared-notebook.css';

const newId=()=>crypto.randomUUID();
const stamp=value=>{const date=value?.toDate?.()??(value instanceof Date?value:null);return date&&!Number.isNaN(+date)?new Intl.DateTimeFormat('ja-JP',{month:'numeric',day:'numeric',hour:'2-digit',minute:'2-digit',timeZone:'Asia/Tokyo'}).format(date):'時刻確認中';};
// Dependency-injected view: a real authorized store can be connected after approval.
export function SharedNotebook({store,uid,onToDo,leaveGuard,disabled=false,trial=false}){
 const [topics,setTopics]=useState([]),[selected,setSelected]=useState(null),[messages,setMessages]=useState([]),[name,setName]=useState(''),[body,setBody]=useState(''),[search,setSearch]=useState(''),[busy,setBusy]=useState(false),[loading,setLoading]=useState(true),[error,setError]=useState(''),[reload,setReload]=useState(0),[cached,setCached]=useState(false);
 const pending=useRef(null),lock=useRef(false);
 useEffect(()=>{
  let current=true,stop=()=>{};
  setLoading(true);setError('');setCached(false);
  const receive=(rows,state={})=>{if(!current)return;selected?setMessages(rows):setTopics(rows);setCached(Boolean(state.cached||state.pending));setLoading(false)};
  const fail=()=>{if(current){setError('連絡帳を読み込めませんでした。再試行してください。');setLoading(false);setCached(true)}};
  try{
   if(selected&&store.subscribeMessages)stop=store.subscribeMessages(selected.id,receive,fail);
   else if(!selected&&store.subscribeTopics)stop=store.subscribeTopics(receive,fail);
   else Promise.resolve(selected?store.readMessages(selected.id):store.readTopics()).then(receive,fail);
  }catch{fail()}
  return()=>{current=false;stop()};
 },[store,selected,reload]);
 useEffect(()=>{const guard=e=>{if(name.trim()||body.trim()||lock.current){e.preventDefault();e.returnValue='';}};window.addEventListener('beforeunload',guard);return()=>window.removeEventListener('beforeunload',guard)},[name,body]);
 useEffect(()=>{if(!leaveGuard)return;const guard=()=>!lock.current&&(!(name.trim()||body.trim())||window.confirm('未送信の入力を破棄しますか？'));leaveGuard.current=guard;return()=>{if(leaveGuard.current===guard)leaveGuard.current=null}},[leaveGuard,name,body]);
 function leave(){if(lock.current)return;if(body.trim()&&!window.confirm('未送信のメッセージを破棄しますか？'))return;setSelected(null);setBody('');pending.current=null;setMessages([]);setError('');}
 async function write(kind){
  const value=(kind==='topic'?name:body).trim(),target=kind==='topic'?'topic':selected?.id;
  if(disabled||cached||loading||lock.current||!value||!target)return;
  if(!pending.current||pending.current.target!==target||pending.current.value!==value)pending.current={target,value,id:newId()};
  const {id}=pending.current;lock.current=true;setBusy(true);setError('');
  try{if(kind==='topic'){await store.createTopic(id,value);setName('')}else{await store.send(target,id,value);setBody('')};pending.current=null;if(kind==='topic'?!store.subscribeTopics:!store.subscribeMessages)setReload(n=>n+1)}
  catch{setError('保存できませんでした。入力を残しています。再試行してください。')}
  finally{lock.current=false;setBusy(false)}
 }
 const filtered=topics.filter(t=>t.name.toLocaleLowerCase().includes(search.trim().toLocaleLowerCase()));
 return <section className="notebook-view" aria-label="連絡帳">
  {trial&&<p className="muted">架空の試験画面です。投稿は本番へ送信されません。</p>}
  {selected?<><div className="notebook-heading"><button type="button" className="button secondary" disabled={busy} onClick={leave}>‹ テーマ一覧</button><h2>{selected.name}</h2></div><p className="muted">2人で相談・申し送り。実行する作業はToDoに転記できます。</p>
   <div className="notebook-messages" aria-label="会話履歴">{messages.map(row=><article key={row.id} className={'notebook-message'+(row.author===uid?' own':'')}><small>{row.author===uid?'自分':'相手'} ／ {stamp(row.createdAt)}</small><p>{row.body}</p>{onToDo&&<button type="button" className="button secondary" disabled={disabled||busy} onClick={()=>onToDo({title:row.body.slice(0,80),stage:selected.name,status:'未着手',completed:false,detail:row.body})}>ToDoに追加</button>}</article>)}{!loading&&!messages.length&&<p>まだメッセージはありません。</p>}</div>
   <form onSubmit={e=>{e.preventDefault();write('message')}}><label>メッセージ<textarea value={body} maxLength={4000} rows={3} onChange={e=>setBody(e.target.value)} disabled={disabled||busy}/></label><button className="button primary" disabled={disabled||busy||cached||loading||!body.trim()}>送信</button></form>
  </>:<><h2>連絡帳</h2><p className="muted">旅行・保険・保育園など、テーマ別に2人でやり取りします。</p><label>テーマを検索<input type="search" value={search} onChange={e=>setSearch(e.target.value)} /></label>
   <div className="notebook-topics">{filtered.map(topic=><button key={topic.id} type="button" className="button secondary notebook-topic" disabled={busy} onClick={()=>{setMessages([]);setSelected(topic);setError('');pending.current=null}}>{topic.name} <span aria-hidden="true">›</span></button>)}{!loading&&!filtered.length&&<p>テーマがありません。</p>}</div>
   <form onSubmit={e=>{e.preventDefault();write('topic')}}><label>新しいテーマ<input value={name} maxLength={80} onChange={e=>setName(e.target.value)} disabled={disabled||busy}/></label><button className="button primary" disabled={disabled||busy||cached||loading||!name.trim()}>テーマを作成</button></form>
  </>}
  {loading&&<p role="status">読み込み中…</p>}{cached&&<p role="status">同期確認中です。確定するまで送信できません。</p>}{error&&<p className="alert" role="alert">{error}</p>}<button type="button" className="button secondary" disabled={busy||loading} onClick={()=>setReload(n=>n+1)}>更新</button>
 </section>
}
