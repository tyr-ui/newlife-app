import {useState,useRef} from 'react';
import {Modal,useUnsavedClose} from './editor.jsx';
import {planPurposeCatalog,readPurposeCatalog} from './shared-purpose-catalog.js';

function CatalogDialog({snapshot,close,save,disabled}){
 const [original]=useState(()=>readPurposeCatalog(snapshot));
 const [draft,setDraft]=useState(()=>original.map(p=>({...p})));
 const [name,setName]=useState(''),[error,setError]=useState(''),[saving,setSaving]=useState(false);
 const input=useRef(null);
 const dirty=JSON.stringify(draft)!==JSON.stringify(original)||name.trim()!=='';
 const requestClose=useUnsavedClose(dirty,close);
 const append=()=>{if(!name.trim()||draft.length>=30||disabled||saving)return;setDraft(prev=>[...prev,{id:crypto.randomUUID(),name:name.trim()}]);setName('');setError('')};
 async function submit(event){
  event.preventDefault();if(disabled||saving)return;
  try{
   const next=draft.map(p=>({...p,name:p.name.trim()}));
   if(name.trim())next.push({id:crypto.randomUUID(),name:name.trim()});
   const plan=planPurposeCatalog(snapshot,next);
   setSaving(true);setError('');
   if(await save(plan.record,plan.revision))close();
   else setError('保存できませんでした。入力は保持しています。最新の分類を確認してください。');
  }catch(issue){setError(issue.message)}finally{setSaving(false)}
 }
 return <Modal title="目的の大分類を管理" close={requestClose} busy={saving} initialFocusRef={input}><form onSubmit={submit}>
 <p className="muted">ToDo・購入品で共通の分類です。2人の共有ノートに保存します。名称を変更しても関連記録は維持されます。</p>
 <fieldset disabled={disabled||saving}><label>新しい大分類<input ref={input} maxLength={40} value={name} onChange={event=>setName(event.target.value)} placeholder="例：引っ越し"/></label><button type="button" className="button secondary" disabled={!name.trim()||draft.length>=30} onClick={append}>分類を追加</button>
 {draft.map((p,i)=><label key={p.id}>分類 {i+1} の名称<input aria-label={'分類 '+(i+1)+' の名称'} maxLength={40} value={p.name} required onChange={event=>setDraft(prev=>prev.map(x=>x.id===p.id?{...x,name:event.target.value}:x))}/></label>)}
 <p className="muted">最大30件。削除は関連記録の保護のため未対応です。</p>
 {error&&<p role="alert" className="alert">{error}</p>}
 <button type="submit" className="button primary" disabled={!dirty}>保存する</button>
 </fieldset></form></Modal>;
}
export function PurposeCatalogPanel({meta,save,disabled}){
 const [snapshot,setSnapshot]=useState(null);
 let catalog;try{catalog=readPurposeCatalog(meta)}catch{return <p role="status">目的分類を読み取れません。元の記録は保持されています。</p>}
 return <><button className="button secondary" type="button" disabled={disabled} onClick={()=>setSnapshot(meta??{kind:'meta',key:'meta',revision:0,data:{settings:{},extras:{}}})}>目的の大分類を管理（{catalog.length}件）</button>{snapshot&&<CatalogDialog snapshot={snapshot} save={save} close={()=>setSnapshot(null)} disabled={disabled}/>}</>;
}
