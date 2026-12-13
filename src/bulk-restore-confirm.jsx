import {useRef,useState} from 'react';
import {Modal} from './editor.jsx';
import {tables} from './schema.js';
import {bulkRestoreChanges} from './bulk-restore.js';
export function BulkRestoreConfirm({rows,selection,saveBatch,enabled,busy,close,done}){
 const lock=useRef(false),[saving,setSaving]=useState(false),[error,setError]=useState('');
 let changes=[],invalid='';try{changes=bulkRestoreChanges(rows,selection)}catch(e){invalid=e.message}
 async function apply(keyboard){
  if(!enabled||busy||saving||lock.current||invalid)return;
  lock.current=true;setSaving(true);setError('');
  try{const current=bulkRestoreChanges(rows,selection);if(await saveBatch(current))done(current.length,keyboard);else setError('復元できませんでした。通信状態を確認してください。')}
  catch(e){setError(e.message)}finally{lock.current=false;setSaving(false)}
 }
 return <Modal title="選択した項目をまとめて復元" busy={busy||saving} close={close}>
 <p>{selection.length}件を元の分類と内容のまま復元します。購入予算・未完了件数などにも再反映されます。整理済みの重複項目が再び表示される場合があります。</p>{changes.some(c=>['delivery','network'].includes(c.record.kind))&&<p className="muted">旧配送・住まいの確認は復元後も新版の通常一覧には表示されません。設定の「廃止した記録の整理」から内容確認・再整理ができます。</p>}
 {invalid?<p role="alert" className="alert">{invalid}</p>:<ul>{changes.map(({record:r})=><li key={r.key}>{tables[r.kind].label}：{r.data[tables[r.kind].title]||'無題'}</li>)}</ul>}
 {error&&<p role="alert" className="alert">{error}</p>}
 <div className="dialog-foot"><button type="button" className="button secondary" disabled={busy||saving} onClick={close}>キャンセル</button><button type="button" className="button primary" disabled={!enabled||busy||saving||Boolean(invalid)} onClick={event=>void apply(event.detail===0)}>{selection.length}件を復元</button></div>
 </Modal>
}
