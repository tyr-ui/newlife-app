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
 const initialFocus=useRef(null),sequence=useRef(0),busy=useRef(false),viewHeading=useRef(null),mounted=useRef(false);
 useLayoutEffect(()=>{if(mounted.current){viewHeading.current?.focus({preventScroll:true});viewHeading.current?.scrollIntoView({block:'nearest'})}else{mounted.current=true}},[categoryId,threadId]);
 const category=categories.find(c=>c.id===categoryId),thread=category?.threads.find(t=>t.id===threadId);
 const nextId=()=> 'demo-'+(++sequence.current);
 const changeView=(cid,tid=null)=>{if(body.trim()||categoryName.trim()||threadName.trim()){setError('入力中の内容を送信するか、明示的に取り消してください。');return}setError('');setCategoryId(cid);setThreadId(tid)};
 const cancelDraft=()=>{setBody('');setCategoryName('');setThreadName('');setError('')};
 const createCategory=e=>{e.preventDefault();const name=normalize(categoryName);if(!name||name.length>40)return;if(categories.some(c=>normalize(c.name)===name)){setError('同じカテゴリ名があります。');return}if(categories.length>=30){setError('架空デモのカテゴリ上限は30件です。');return}const id=nextId();setCategories(old=>[...old,{id,name,threads:[]}]);setCategoryName('');setError('');setCategoryId(id)};
 const createThread=e=>{e.preventDefault();const name=normalize(threadName);if(!category||!name||name.length>80)return;if(category.threads.some(t=>normalize(t.title)===name)){setError('同じ件名のスレッドがあります。');return}if(category.threads.length>=30){setError('架空デモのスレッド上限は30件です。');return}const id=nextId();setCategories(old=>old.map(c=>c.id===categoryId?{...c,threads:[...c.threads,{id,title:name,messages:[]}]}:c));setThreadName('');setError('');setThreadId(id)};
 const post=e=>{e.preventDefault();const value=body.trim();if(!thread||!value||value.length>1000||busy.current)return;if(thread.messages.length>=100){setError('架空デモの投稿上限は100件です。');return}busy.current=true;const message={id:nextId(),author:actor,time:'架空・今回の投稿',body:value};setCategories(old=>old.map(c=>c.id===categoryId?{...c,threads:c.threads.map(t=>t.id===threadId?{...t,messages:[...t.messages,message]}:t)}:c));setBody('');setError('');queueMicrotask(()=>{busy.current=false})};
 const requestClose=()=>{if(body.trim()||categoryName.trim()||threadName.trim()){setError('入力中の内容があります。取り消してから閉じてください。');return}close()};
 return <Modal title="連絡帳（架空比較）" close={requestClose} busy={false} initialFocusRef={initialFocus}>
 <div className="review-communication">
 <p className="muted">2人で事務連絡をやり取りする場所。架空の2人・メモリ内のみ。相手への送信、実データ保存、通知、既読、同期は行いません。閉じると初期化します。</p>
 <div className="concept-chips" role="group" aria-label="架空の投稿者">{['A','B'].map(id=><button ref={id==='A'?initialFocus:undefined} key={id} type="button" aria-pressed={actor===id} onClick={()=>{if(!body.trim())setActor(id)}} disabled={Boolean(body.trim())}>架空の人{id}</button>)}</div>
 {error&&<p role="alert">{error}</p>}
 {(body.trim()||categoryName.trim()||threadName.trim())&&<button type="button" className="button secondary" onClick={cancelDraft}>入力を取り消す</button>}
 {!category?<><h3 ref={viewHeading} tabIndex={-1}>カテゴリ</h3><div className="communication-list">{categories.map(c=><button key={c.id} className="button secondary" type="button" onClick={()=>changeView(c.id)}>{c.name} <small>{c.threads.length}件 ›</small></button>)}</div><form onSubmit={createCategory}><label>新しいカテゴリ<input value={categoryName} maxLength={40} onChange={e=>setCategoryName(e.target.value)}/></label><button type="submit" className="button primary" disabled={!categoryName.trim()}>カテゴリを追加</button></form></>:<>
 <button type="button" className="button secondary" onClick={()=>changeView(null)}>‹ カテゴリ一覧</button><h3 ref={!thread?viewHeading:undefined} tabIndex={!thread?-1:undefined}>{category.name}</h3>
 {!thread?<><div className="communication-list">{category.threads.map(t=><button key={t.id} type="button" className="button secondary" onClick={()=>changeView(category.id,t.id)}>{t.title} <small>{t.messages.length}件 ›</small></button>)}{!category.threads.length&&<p>まだ連絡はありません。</p>}</div><form onSubmit={createThread}><label>件名<input value={threadName} maxLength={80} onChange={e=>setThreadName(e.target.value)}/></label><button type="submit" className="button primary" disabled={!threadName.trim()}>連絡を作成</button></form></>:<>
 <button type="button" className="button secondary" onClick={()=>changeView(category.id)}>‹ {category.name}の連絡一覧</button><h4 ref={viewHeading} tabIndex={-1}>{thread.title}</h4>
 <div className="communication-messages" role="log" aria-label="架空のやり取り">{thread.messages.map(m=><article key={m.id} className="communication-message"><p><strong>架空の人{m.author}</strong> <small>{m.time}</small></p><p>{m.body}</p></article>)}</div>
 <form onSubmit={post}><label>返信<textarea rows={3} value={body} maxLength={1000} onChange={e=>setBody(e.target.value)}/></label><button type="submit" className="button primary" disabled={!body.trim()}>架空の返信を追加</button></form>
 </>}</>}
 </div></Modal>
}
