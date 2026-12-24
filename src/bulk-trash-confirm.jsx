import {useRef,useState} from 'react';
import {Modal} from './editor.jsx';
import {tables} from './schema.js';
import {bulkTrashChanges} from './bulk-trash.js';
export function BulkTrashConfirm({rows,selected,saveBatch,enabled,busy,close,done,demo=false,allSelectedGroups=[],context='',describeRecord=null}){
 const lock=useRef(false),[saving,setSaving]=useState(false),[error,setError]=useState(''),[allowAll,setAllowAll]=useState('');
 const fullSignature=JSON.stringify(allSelectedGroups);
 const needsAcknowledgment=allSelectedGroups.length>0&&allowAll!==fullSignature;
 let changes=[],invalid='';try{changes=bulkTrashChanges(rows,selected)}catch(e){invalid=e.message}
 async function apply(){
  if(!enabled||busy||saving||lock.current||invalid||needsAcknowledgment)return;
  lock.current=true;setSaving(true);setError('');
  // The explicit flag lets the app shell offer an immediate undo for this move
  // only; other saveBatch writes (import, category moves) never get one.
  try{const current=bulkTrashChanges(rows,selected);if(await saveBatch(current,{bulkTrash:true}))done(current.length);else setError('更新できませんでした。再確認してください。')}catch(e){setError(e.message)}finally{lock.current=false;setSaving(false)}
 }
 return <Modal title="選択した項目をゴミ箱へ移動" busy={busy||saving} close={close}>
 <p>{selected.length}件をまとめてゴミ箱へ移動します。{demo?'移動した直後はこの画面でまとめて取り消せます。それ以外は再読み込みで初期化されます。':'完全削除はせず、移動した直後はこの画面でまとめて取り消せます。それ以外は設定のゴミ箱から復元できます（複数選択も可能）。'}</p>
 <p>{context||'同じ作業でも、必要な情報・履歴を残す項目があることを確認してください。'}</p>
 {allSelectedGroups.length>0&&<section className="alert" aria-label="全件選択の確認"><p>次の組は全件が対象です。残す項目がなくなります。</p><ul>{allSelectedGroups.map(g=><li key={g.label}>{g.label}（{g.count}件）</li>)}</ul><label className="check-field"><input type="checkbox" checked={!needsAcknowledgment} disabled={busy||saving} onChange={e=>setAllowAll(e.target.checked?fullSignature:'')}/>全件をゴミ箱へ移動してよい</label></section>}
 {invalid?<p role="alert" className="alert">{invalid}</p>:<ul>{changes.map(({record:r})=><li key={r.key}>{tables[r.kind]?.label}：{r.data[tables[r.kind]?.title]||'無題'}{describeRecord&&<div className="muted">{describeRecord(r)}</div>}</li>)}</ul>}
 {error&&<p role="alert" className="alert">{error}</p>}
 <div className="dialog-foot"><button type="button" className="button secondary" disabled={busy||saving} onClick={close}>キャンセル</button><button type="button" className="button text-danger" disabled={!enabled||busy||saving||Boolean(invalid)||needsAcknowledgment} onClick={()=>void apply()}> {selected.length}件をゴミ箱へ移動</button></div>
 </Modal>
}
