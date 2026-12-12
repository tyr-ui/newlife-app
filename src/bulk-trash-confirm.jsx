import {useRef,useState} from 'react';
import {Modal} from './editor.jsx';
import {tables} from './schema.js';
import {bulkTrashChanges} from './bulk-trash.js';
export function BulkTrashConfirm({rows,selected,saveBatch,enabled,busy,close,done,demo=false}){
 const lock=useRef(false),[saving,setSaving]=useState(false),[error,setError]=useState('');
 let changes=[],invalid='';try{changes=bulkTrashChanges(rows,selected)}catch(e){invalid=e.message}
 async function apply(){
  if(!enabled||busy||saving||lock.current||invalid)return;
  lock.current=true;setSaving(true);setError('');
  try{const current=bulkTrashChanges(rows,selected);if(await saveBatch(current))done(current.length);else setError('更新できませんでした。再確認してください。')}catch(e){setError(e.message)}finally{lock.current=false;setSaving(false)}
 }
 return <Modal title="選択した項目をゴミ箱へ移動" busy={busy||saving} close={close}>
 <p>{selected.length}件をまとめてゴミ箱へ移動します。{demo?'デモは再読み込みで初期化されます。':'完全削除はせず、設定のゴミ箱から復元できます。'}</p>
 <p>同じ作業でも、必要な情報・履歴を残す項目があることを確認してください。</p>
 {invalid?<p role="alert" className="alert">{invalid}</p>:<ul>{changes.map(({record:r})=><li key={r.key}>{tables[r.kind]?.label}：{r.data[tables[r.kind]?.title]||'無題'}</li>)}</ul>}
 {error&&<p role="alert" className="alert">{error}</p>}
 <div className="dialog-foot"><button type="button" className="button secondary" disabled={busy||saving} onClick={close}>キャンセル</button><button type="button" className="button text-danger" disabled={!enabled||busy||saving||Boolean(invalid)} onClick={()=>void apply()}> {selected.length}件をゴミ箱へ移動</button></div>
 </Modal>
}
