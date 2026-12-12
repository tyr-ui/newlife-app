import {useState} from 'react';
import {BulkTrashConfirm} from './bulk-trash-confirm.jsx';
export const isRetiredKind=kind=>kind==='delivery'||kind==='network';
export function RetiredRecords({rows,enabled,busy,saveBatch,demo=false}){
 const active=rows.filter(r=>isRetiredKind(r.kind)&&!r.deleted),[selection,setSelection]=useState(null),[notice,setNotice]=useState('');
 const counts=kind=>active.filter(r=>r.kind===kind).length;
 return <section className="data-card" aria-label="廃止した記録の整理"><h3>廃止した記録の整理</h3><p>配送 {counts('delivery')}件・住まいの確認 {counts('network')}件（残り{active.length}件）。家具・家電の配送欄やその他のToDoは変更しません。</p>{active.length>0&&<><p>旧項目だけをゴミ箱へ移動します。一度に50件まで。{demo?'架空データのみです。':'共有データが対象です。先にバックアップを保存できます。'}</p><button type="button" className="button secondary" disabled={!enabled||busy} onClick={()=>{setNotice('');setSelection(active.slice(0,50).map(r=>({key:r.key,revision:r.revision})))}}>旧項目を整理する</button></>}{notice&&<p role="status">{notice}</p>}{selection&&<BulkTrashConfirm rows={rows.filter(r=>isRetiredKind(r.kind))} selected={selection} enabled={enabled} busy={busy} demo={demo} saveBatch={saveBatch} close={()=>setSelection(null)} done={n=>{setSelection(null);setNotice(n+'件をゴミ箱へ移動しました。')}} allSelectedGroups={[{label:'旧配送・住まい確認の対象項目',count:selection.length}]}/>}</section>;
}
