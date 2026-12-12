import {useState} from 'react';
import {BulkTrashConfirm} from './bulk-trash-confirm.jsx';
import {tables,fieldSpec} from './schema.js';
import {validDay,offsetLabel} from './model.js';
export const isRetiredKind=kind=>kind==='delivery'||kind==='network';
function RecordDetails({row}){
 const data=row.data;
 const fields=Object.entries(tables[row.kind].fields).filter(([key])=>key!==tables[row.kind].title&&key!=='date'&&key!=='dueOffsetDays'&&key!=='cost'&&data[key]!==undefined&&data[key]!==null&&data[key]!=='');
 return <>{row.kind==='delivery'&&<><p>日付：{validDay(data.date)?data.date:Number.isSafeInteger(data.dueOffsetDays)?offsetLabel(data.dueOffsetDays)+'（入居日基準）':'未設定'} ／ 配送料：{Number.isFinite(data.cost)?data.cost.toLocaleString('ja-JP')+'円':'未入力'}</p></>}{fields.length>0&&<dl>{fields.map(([key,spec])=><div key={key}><dt>{fieldSpec(spec).label}</dt><dd>{typeof data[key]==='boolean'?(data[key]?'はい':'いいえ'):String(data[key])}</dd></div>)}</dl>}</>;
}
export function RetiredRecords({rows,enabled,busy,saveBatch,demo=false}){
 const active=rows.filter(r=>isRetiredKind(r.kind)&&!r.deleted),[selection,setSelection]=useState(null),[notice,setNotice]=useState(''),[limit,setLimit]=useState(50);
 const counts=kind=>active.filter(r=>r.kind===kind).length;
 return <section className="data-card" aria-label="廃止した記録の整理"><h3>廃止した記録の整理</h3><p>配送 {counts('delivery')}件・住まいの確認 {counts('network')}件（残り{active.length}件）。家具・家電の配送欄やその他のToDoは変更しません。</p>{active.length>0&&<><p>旧項目だけをゴミ箱へ移動します。一度に50件まで。{demo?'架空データのみです。':'共有データが対象です。先にバックアップを保存できます。'}</p><details><summary>旧記録の内容（{active.length}件）</summary>{active.slice(0,limit).map(row=><article key={row.key} className="record"><strong>{tables[row.kind].label}：{row.data[tables[row.kind].title]||'無題'}</strong><RecordDetails row={row}/></article>)}{limit<active.length&&<button type="button" className="button secondary" onClick={()=>setLimit(v=>v+50)}>さらに{Math.min(50,active.length-limit)}件表示</button>}</details><button type="button" className="button secondary" disabled={!enabled||busy} onClick={()=>{setNotice('');setSelection(active.slice(0,50).map(r=>({key:r.key,revision:r.revision})))}}>旧項目を整理する</button></>}{notice&&<p role="status">{notice}</p>}{selection&&<BulkTrashConfirm rows={rows.filter(r=>isRetiredKind(r.kind))} selected={selection} enabled={enabled} busy={busy} demo={demo} saveBatch={saveBatch} close={()=>setSelection(null)} done={n=>{setSelection(null);setNotice(n+'件をゴミ箱へ移動しました。')}} context={'家具・家電の配送予定は消えません。対象 '+selection.length+'件。今回の処理対象外の旧記録 '+active.filter(r=>!selection.some(s=>s.key===r.key)).length+'件。復元した旧記録はこの設定欄から確認でき、通常の一覧には戻りません。'} describeRecord={row=><RecordDetails row={row}/>} allSelectedGroups={[{label:'今回選択した旧配送・住まい確認',count:selection.length}]}/>}</section>;
}
