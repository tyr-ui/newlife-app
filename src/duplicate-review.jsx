import {useLayoutEffect,useMemo,useRef,useState} from 'react';
import {tables,fieldSpec} from './schema.js';
import {BulkTrashConfirm} from './bulk-trash-confirm.jsx';
import {duplicateReview} from './duplicate-review.js';
import './duplicate-review.css';
const title=row=>row.data[tables[row.kind].title]||'無題';
export function DuplicateReview({rows,edit,remove,enabled,busy,close,open,saveBatch,demo}){
 const audit=useMemo(()=>duplicateReview(rows),[rows]);
 const [filter,setFilter]=useState('all'),[selected,setSelected]=useState([]),[confirm,setConfirm]=useState(false),[notice,setNotice]=useState('');
 const choose=(row,checked)=>setSelected(old=>checked?[...old.filter(s=>s.key!==row.key),{key:row.key,revision:row.revision}]:old.filter(s=>s.key!==row.key));
 const barRef=useRef(null),[barSize,setBarSize]=useState({height:0,bottom:0});
 useLayoutEffect(()=>{
  if(!selected.length||!barRef.current)return;
  const bar=barRef.current,nav=document.querySelector('.bottom-nav');
  const measure=()=>setBarSize({height:Math.ceil(bar.getBoundingClientRect().height),bottom:Math.ceil(nav?.getBoundingClientRect().height??0)});
  measure();const observer=new ResizeObserver(measure);observer.observe(bar);if(nav)observer.observe(nav);return()=>observer.disconnect();
 },[Boolean(selected.length)]);
 const selectedKeys=new Set(selected.map(s=>s.key));
 const fullySelected=audit.groups.filter(g=>g.items.every(r=>selectedKeys.has(r.key)));
 const stale=selected.some(s=>!rows.some(r=>r.key===s.key&&r.revision===s.revision&&!r.deleted));
 const groups=audit.groups.filter(g=>filter==='all'||g.type===filter||filter==='exact'&&g.exactSubset).sort((a,b)=>Number(b.type==='exact')-Number(a.type==='exact'));
 const exact=audit.groups.filter(g=>g.type==='exact'||g.exactSubset).length,related=audit.groups.filter(g=>g.type==='related').length;
 return <section className="section duplicate-review" style={selected.length?{paddingBottom:barSize.height+16}:undefined} aria-label="登録データ全体の重複整理">
 <h2>登録データ全体の重複整理</h2><button type="button" className="button secondary" onClick={close}>引っ越し準備に戻る</button>
 <p role="status">確認対象 {audit.scanned}件 ／ 同一内容候補 {exact}組 ／ 関連・要確認 {related}組</p>
 <p className="muted">現在読み込まれている登録データを対象に、同じ内容と関連する記録を分けて表示します。一部だけ一致する組は両方の件数に含みます。同名でも買い物・配送・採寸などは役割が異なります。自動削除・統合は行いません。</p>
 <div className="list-counts">{[['all','すべて'],['exact','同一内容候補'],['related','関連・要確認']].map(([key,label])=><button key={key} type="button" className="button secondary" aria-pressed={filter===key} onClick={()=>setFilter(key)}>{label}</button>)}</div>
 {saveBatch&&<section ref={barRef} className={'data-card duplicate-selection'+(selected.length?' duplicate-selection-active':'')} style={selected.length?{bottom:barSize.bottom}:undefined} aria-label="重複候補の一括整理"><p>{selected.length}件選択中（最大50件）</p>{fullySelected.length>0&&<p className="muted">全件選択 {fullySelected.length}組・確認が必要です。</p>}{stale&&<p role="alert">選択後に記録が変わりました。選択解除してやり直してください。</p>}<div className="record-actions"><button type="button" className="button secondary" disabled={busy||!selected.length} onClick={()=>setSelected([])}>選択解除</button><button type="button" className="button text-danger" disabled={!enabled||busy||stale||!selected.length||selected.length>50} onClick={()=>setConfirm(true)}>選択した{selected.length}件をゴミ箱へ</button></div></section>}{notice&&<p role="status">{notice}</p>}
 {!groups.length&&<p>該当する候補はありません。</p>}
 {groups.map(g=><section className="data-card duplicate-group" key={g.type+g.label+g.items[0].key}><h3>{g.label}（{g.items.length}件）</h3><p className="muted">{g.type==='exact'?'ID以外の記録内容が一致しています。履歴・関連先も確認してから整理してください。':'情報や役割が異なる可能性があります。残すべき内容・期限・担当・金額を比較し、同じ作業だけを整理してください。'}{g.exactSubset&&' 一部に同一内容の組が含まれています。'}</p>{fullySelected.includes(g)&&<p className="alert">この組は全件が選択されています。残す項目がないか確認してください。</p>}
 {g.items.map(row=><article className="record" key={row.key}><p className="record-category">{tables[row.kind].label}{row.data[tables[row.kind].group]?' ／ '+row.data[tables[row.kind].group]:''}</p><h4>{title(row)}</h4>{saveBatch&&<label className="check-field"><input type="checkbox" aria-label={title(row)+'をゴミ箱移動の候補に選択'} checked={selected.some(s=>s.key===row.key)} disabled={!enabled||busy} onChange={e=>choose(row,e.target.checked)}/>ゴミ箱へ移動する候補に選択</label>}<dl>{Object.entries(tables[row.kind].fields).filter(([k])=>k!=='thumbnail'&&k!==tables[row.kind].title&&k!==tables[row.kind].group&&typeof row.data[k]!=='object'&&row.data[k]!==undefined&&row.data[k]!==''&&row.data[k]!==null).map(([k,v])=><div key={k}><dt>{fieldSpec(v).label}</dt><dd>{typeof row.data[k]==='boolean'?(row.data[k]?'はい':'いいえ'):String(row.data[k])}</dd></div>)}</dl>{Object.entries(row.data).some(([key,value])=>key==='thumbnail'&&value||value!==null&&typeof value==='object')&&<p className="muted">写真・候補・履歴などの詳細は元の画面で確認してください。</p>}
 <div className="record-actions"><button type="button" className="button secondary" disabled={busy} onClick={()=>row.kind==='chores'?open('chores','all'):edit(row)}>{row.kind==='chores'?'家事の管理':'詳細・編集'}</button><button type="button" className="button text-danger" disabled={!enabled||busy||!remove} onClick={()=>remove(row)}>ゴミ箱へ移動</button></div></article>)}</section>)}
 {confirm&&<BulkTrashConfirm allSelectedGroups={fullySelected.map(g=>({label:g.label,count:g.items.length}))} rows={rows} selected={selected} saveBatch={saveBatch} enabled={enabled} busy={busy} demo={demo} close={()=>setConfirm(false)} done={n=>{setConfirm(false);setSelected([]);setNotice(n+'件をゴミ箱へ移動しました。')}}/>}
 </section>
}
