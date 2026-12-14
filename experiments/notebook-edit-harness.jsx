import {useEffect,useRef,useState} from 'react';
import {createRoot} from 'react-dom/client';
import {initializeApp} from 'firebase/app';
import {initializeFirestore,connectFirestoreEmulator,memoryLocalCache} from 'firebase/firestore';
import {createNotebookEditTrial} from './notebook-edit-trial.js';
import '../src/style.css';

function EditTrial({store,uid,id}){
 const [row,setRow]=useState(null),[confirmed,setConfirmed]=useState(false),[draft,setDraft]=useState(null),[busy,setBusy]=useState(false),[error,setError]=useState(''),[reload,setReload]=useState(0);
 const lock=useRef(false);
 useEffect(()=>{
  setRow(null);setConfirmed(false);setError('');
  return store.subscribe(id,(value,state)=>{setRow(value);setConfirmed(state.confirmed)},()=>{setRow(null);setConfirmed(false);setDraft(null);setError('投稿を読み込めません。')});
 },[store,id,reload]);
 useEffect(()=>{const warn=e=>{if(draft||lock.current){e.preventDefault();e.returnValue=''}};window.addEventListener('beforeunload',warn);return()=>window.removeEventListener('beforeunload',warn)},[draft]);
 const owner=confirmed&&row?.author===uid,stale=Boolean(draft&&confirmed&&(!row||row.deleted||row.revision!==draft.revision));
 async function change(action){
  if(lock.current||!owner||!row||stale)return;
  if(action==='edit'&&(!draft||!draft.body.trim()||row.deleted))return;
  if(action==='delete'&&!window.confirm('投稿を非表示にしますか？ 本文は保存され、本人が戻せます。'))return;
  lock.current=true;setBusy(true);setError('');
  try{await store.change(id,action==='edit'?draft.revision:row.revision,action,draft?.body);setDraft(null)}
  catch{setError('変更できませんでした。最新の状態を確認してください。入力中の本文は保持します。')}
  finally{lock.current=false;setBusy(false)}
 }
 return <section className="section" aria-label="連絡帳の編集試作">
  <h1>投稿の編集（隔離試験）</h1><p className="muted">架空の投稿1件のみ。本番への接続はありません。</p>
  {!confirmed?<p role="status">同期確認中</p>:!row?<p>投稿がありません。</p>:<article className="record">
   <small>{owner?'自分':'相手'} ／ 更新番号 {row.revision}</small>
   {row.deleted?<p>削除された投稿</p>:<p style={{whiteSpace:'pre-wrap',overflowWrap:'anywhere'}}>{row.body}</p>}
   {owner&&(!row.deleted?<div className="button-row"><button className="button secondary" type="button" disabled={busy||Boolean(draft)} onClick={()=>setDraft({revision:row.revision,body:row.body})}>編集</button><button className="button secondary" type="button" disabled={busy||Boolean(draft)} onClick={()=>change('delete')}>削除</button></div>:<button className="button secondary" type="button" disabled={busy||Boolean(draft)} onClick={()=>change('restore')}>削除を取り消す</button>)}
  </article>}
  {draft&&<section aria-label="編集中の本文"><label>編集本文<textarea maxLength={4000} rows={4} value={draft.body} disabled={busy} onChange={e=>setDraft(prev=>({...prev,body:e.target.value}))}/></label>
   {stale&&<><p role="alert">別の端末で変更されました。最新内容を確認して編集をやり直してください。</p><button type="button" className="button secondary" disabled={busy||!owner} onClick={async()=>{try{await navigator.clipboard.writeText(draft.body);setError('下書きをコピーしました。')}catch{setError('コピーできませんでした。本文を選択してコピーしてください。')}}}>下書きをコピー</button><button type="button" className="button secondary" disabled={busy} onClick={()=>{if(window.confirm('下書きを破棄して最新状態を確認しますか？')){setDraft(null);setReload(n=>n+1)}}}>下書きを破棄して最新を確認</button></>}
   <button className="button primary" type="button" disabled={busy||!owner||stale||!draft.body.trim()} onClick={()=>change('edit')}>編集を保存</button>
   <button className="button secondary" type="button" disabled={busy} onClick={()=>setDraft(null)}>編集を取り消す</button>
  </section>}
  {error&&<p role="alert" className="alert">{error}</p>}
  <button type="button" className="button secondary" disabled={busy} onClick={()=>setReload(n=>n+1)}>最新状態を確認</button>
 </section>
}
const root=createRoot(document.getElementById('root')),params=new URLSearchParams(location.search),uid=params.get('actor'),id=params.get('post');
const allowed=import.meta.env.DEV&&import.meta.env.VITE_USE_EMULATORS==='true'&&['localhost','127.0.0.1'].includes(location.hostname);
if(!allowed||!['trial-a','trial-b','outsider'].includes(uid)||!id||!/^[a-zA-Z0-9_-]{1,100}$/.test(id)){root.render(<p>隔離試験専用です。</p>)}
else{
 const app=initializeApp({apiKey:'demo-notebook-edit',projectId:'demo-newlife-notebook-edit'});
 const db=initializeFirestore(app,{localCache:memoryLocalCache()});
 connectFirestoreEmulator(db,'127.0.0.1',8088,{mockUserToken:{sub:uid,user_id:uid,firebase:{sign_in_provider:'google.com'}}});
 root.render(<EditTrial store={createNotebookEditTrial(db,uid)} uid={uid} id={id}/>);
}
