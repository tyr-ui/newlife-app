import {useEffect,useState} from 'react';
import {BulkTrashConfirm} from './bulk-trash-confirm.jsx';
export function useSpecialTrash(rows,scope){
 const [selecting,setSelecting]=useState(false),[selected,setSelected]=useState([]),[confirm,setConfirm]=useState(false),[notice,setNotice]=useState('');
 useEffect(()=>{setSelected([]);setConfirm(false)},[scope]);
 const keys=new Set(selected.map(s=>s.key));
 const stale=selected.some(s=>!rows.some(r=>r.key===s.key&&r.revision===s.revision&&!r.deleted));
 const choose=(row,checked)=>setSelected(old=>checked?[...old.filter(s=>s.key!==row.key),{key:row.key,revision:row.revision}].slice(0,50):old.filter(s=>s.key!==row.key));
 return {selecting,selected,keys,stale,confirm,notice,choose,toggle:()=>{setSelecting(v=>!v);setSelected([]);setNotice('')},clear:()=>setSelected([]),selectAll:checked=>setSelected(checked?rows.slice(0,50).map(r=>({key:r.key,revision:r.revision})):[]),open:()=>setConfirm(true),close:()=>setConfirm(false),done:n=>{setConfirm(false);setSelected([]);setSelecting(false);setNotice(n+'件をゴミ箱へ移動しました。')}};
}
export function SpecialTrashControls({state,rows,saveBatch,enabled,busy,demo}){
 if(!saveBatch)return null;
 return <section className="data-card" aria-label="項目の一括整理"><button type="button" className="button secondary" aria-pressed={state.selecting} disabled={!enabled||busy} onClick={state.toggle}>{state.selecting?'選択モードを終了':'複数選択・削除'}</button>
 {state.selecting&&<><p>{state.selected.length}件選択中（表示中の項目・最大50件）</p><label className="check-field"><input type="checkbox" checked={rows.length>0&&rows.length<=50&&state.selected.length===rows.length&&!state.stale} disabled={!enabled||busy||!rows.length||rows.length>50} onChange={e=>state.selectAll(e.target.checked)}/>表示中の項目をすべて選択</label>{rows.length>50&&<p className="muted">50件を超える場合は個別に選択するか、絞り込みを利用してください。</p>}{state.stale&&<p className="alert" role="alert">選択後に項目が更新されました。選択を解除してやり直してください。</p>}<div className="record-actions"><button type="button" className="button secondary" disabled={busy||!state.selected.length} onClick={state.clear}>選択解除</button><button type="button" className="button text-danger" disabled={!enabled||busy||state.stale||!state.selected.length} onClick={state.open}>選択した{state.selected.length}件をゴミ箱へ</button></div></>}
 {state.notice&&<p role="status">{state.notice}</p>}
 {state.confirm&&<BulkTrashConfirm rows={rows} selected={state.selected} saveBatch={saveBatch} enabled={enabled} busy={busy} demo={demo} close={state.close} done={state.done}/>}
 </section>;
}
export function SpecialTrashCheck({row,state,title,enabled,busy}){
 return <label className="check-field"><input type="checkbox" checked={state.keys.has(row.key)} aria-label={title+'を選択'} disabled={!enabled||busy||(!state.keys.has(row.key)&&state.selected.length>=50)} onChange={e=>state.choose(row,e.target.checked)}/>{title}</label>;
}
