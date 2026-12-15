import {useLayoutEffect,useRef,useState} from 'react';
import {Modal} from './editor.jsx';
import './review-communication.css';

const initialCategories=[
 {id:'travel',name:'旅行',threads:[{id:'travel-1',title:'宿泊先の確認',messages:[{id:'travel-1-a',author:'A',time:'架空 09:00',body:'宿泊先の候補を確認したいです。予約前に条件を一緒に見ましょう。'},{id:'travel-1-b',author:'B',time:'架空 09:15',body:'キャンセル条件も確認します。'}]}]},
 {id:'insurance',name:'保険',threads:[{id:'insurance-1',title:'更新書類の確認',messages:[{id:'insurance-1-a',author:'B',time:'架空 10:00',body:'更新書類の確認が必要です。'}]}]},
 {id:'nursery',name:'保育園',threads:[{id:'nursery-1',title:'必要書類の確認',messages:[{id:'nursery-1-a',author:'A',time:'架空 11:00',body:'必要書類の一覧を一緒に確認しましょう。'}]}]}
];
const normalize=s=>s.normalize('NFKC').trim().replace(/\s+/g,' ');
export function ReviewCommunication({close}){
 const [categories,setCategories]=useState(()=>structuredClone(initialCategories));
 const [categoryId,setCategoryId]=useState(null),[threadId,setThreadId]=useState(null);
 const [actor,setActor]=useState('A'),[body,setBody]=useState(''),[categoryName,setCategoryName]=useState(''),[threadName,setThreadName]=useState(''),[error,setError]=useState('');
 const sequence=useRef(0),busy=useRef(false),viewHeading=useRef(null),mounted=useRef(false),draftField=useRef(null),history=useRef(null),warning=useRef(null);
 const focusDraft=()=>requestAnimationFrame(()=>{const field=draftField.current;if(field?.isConnected){field.focus({preventScroll:true});field.scrollIntoView({block:'nearest'})}});
 useLayoutEffect(()=>{if(mounted.current){viewHeading.current?.focus({preventScroll:true});viewHeading.current?.scrollIntoView({block:'nearest'})}else{mounted.current=true}},[categoryId,threadId]);
 const category=categories.find(c=>c.id===categoryId),thread=category?.threads.find(t=>t.id===threadId);
 const nextId=()=> 'demo-'+(++sequence.current);
 const protectDraft=message=>{setError(message);requestAnimationFrame(()=>{const target=warning.current;if(target?.isConnected){target.focus({preventScroll:true});target.scrollIntoView({block:'nearest'})}})};
 const changeView=(cid,tid=null)=>{if(body.trim()||categoryName.trim()||threadName.trim()){protectDraft('入力中の内容を送信するか、明示的に取り消してください。');return}setError('');setCategoryId(cid);setThreadId(tid)};
 const cancelDraft=()=>{setBody('');setCategoryName('');setThreadName('');setError('');focusDraft()};
 const createCategory=e=>{e.preventDefault();const name=normalize(categoryName);if(!name||name.length>40)return;if(categories.some(c=>normalize(c.name)===name)){setError('同じカテゴリ名があります。');return}if(categories.length>=30){setError('架空デモのカテゴリ上限は30件です。');return}const id=nextId();setCategories(old=>[...old,{id,name,threads:[]}]);setCategoryName('');setError('');setCategoryId(id)};
 const createThread=e=>{e.preventDefault();const name=normalize(threadName);if(!category||!name||name.length>80)return;if(category.threads.some(t=>normalize(t.title)===name)){setError('同じ件名のスレッドがあります。');return}if(category.threads.length>=30){setError('架空デモのスレッド上限は30件です。');return}const id=nextId();setCategories(old=>old.map(c=>c.id===categoryId?{...c,threads:[...c.threads,{id,title:name,messages:[]}]}:c));setThreadName('');setError('');setThreadId(id)};
 const post=e=>{e.preventDefault();const value=body.trim();if(!thread||!value||value.length>1000||busy.current)return;if(thread.messages.length>=100){setError('架空デモの投稿上限は100件です。');return}busy.current=true;const message={id:nextId(),author:actor,time:'架空・今回の投稿',body:value};setCategories(old=>old.map(c=>c.id===categoryId?{...c,threads:c.threads.map(t=>t.id===threadId?{...t,messages:[...t.messages,message]}:t)}:c));setBody('');setError('');queueMicrotask(()=>{busy.current=false});requestAnimationFrame(()=>{const log=history.current;if(log)log.scrollTop=log.scrollHeight});focusDraft()};
 const requestClose=()=>{if(body.trim()||categoryName.trim()||threadName.trim()){protectDraft('入力中の内容があります。取り消してから閉じてください。');return}close()};
 const dirty=Boolean(body.trim()||categoryName.trim()||threadName.trim());
 const firstPost=Boolean(thread&&!thread.messages.length);
 const inputName=thread?(firstPost?'本文':'返信'):category?'件名':'新しいカテゴリ';
 const actors=<div className="concept-chips" role="group" aria-label="架空の投稿者">{['A','B'].map(id=><button key={id} type="button" aria-pressed={actor===id} onClick={()=>{if(!body.trim())setActor(id)}} disabled={Boolean(body.trim())}>架空の人{id}</button>)}</div>;
 return <Modal title="連絡帳（架空比較）" close={requestClose} busy={false} initialFocusRef={viewHeading}>
 <div className="review-communication">
 <div className="communication-scroll" ref={history} tabIndex={0} aria-label="連絡帳の内容">
 <p className="muted">架空の2人・メモリ内のみ。相手への送信、実データ保存、通知、既読、同期は行いません。閉じると初期化します。</p>
 {!category?<><h3 ref={viewHeading} tabIndex={-1}>カテゴリ</h3><div className="communication-list">{categories.map(c=><button key={c.id} className="button secondary" type="button" onClick={()=>changeView(c.id)}>{c.name} <small>件名{c.threads.length}件 ›</small></button>)}</div></>:<>
 <button type="button" className="button secondary" onClick={()=>changeView(null)}>‹ カテゴリ一覧</button><h3 ref={!thread?viewHeading:undefined} tabIndex={!thread?-1:undefined}>{category.name}</h3>
 {!thread?<><div className="communication-list">{category.threads.map(t=><button key={t.id} type="button" className="button secondary" onClick={()=>changeView(category.id,t.id)}>{t.title} <small>投稿{t.messages.length}件 ›</small></button>)}{!category.threads.length&&<p>まだ連絡はありません。</p>}</div></>:<>
 <button type="button" className="button secondary" onClick={()=>changeView(category.id)}>‹ {category.name}の連絡一覧</button><h4 ref={viewHeading} tabIndex={-1}>{thread.title}</h4>
 <div className="communication-messages" role="log" aria-label="架空のやり取り">{thread.messages.map(m=><article key={m.id} className="communication-message"><p><strong>架空の人{m.author}</strong> <small>{m.time}</small></p><p>{m.body}</p></article>)}</div>{firstPost&&<p>最初の連絡を入力してください。</p>}
 </>}</>}
 </div>
 <div className="communication-compose">
 {error&&<p role="alert" ref={warning} tabIndex={-1}>{error}</p>}
 {thread&&actors}
 <form onSubmit={thread?post:category?createThread:createCategory}>
 <label>{inputName}{thread?<textarea ref={draftField} rows={2} value={body} maxLength={1000} onChange={e=>setBody(e.target.value)}/>:<input ref={draftField} value={category?threadName:categoryName} maxLength={category?80:40} onChange={e=>category?setThreadName(e.target.value):setCategoryName(e.target.value)}/>}</label>
 <div className="communication-compose-actions">
 <button type="submit" className="button primary" disabled={!dirty}>{thread?(firstPost?'架空の連絡を追加':'架空の返信を追加'):category?'連絡を作成':'カテゴリを追加'}</button>
 {dirty&&<button type="button" className="button secondary" onClick={cancelDraft}>{inputName}の入力を消す</button>}
 </div></form>
 </div>
 </div></Modal>
}
