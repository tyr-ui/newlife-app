import {BulkTrashConfirm} from './bulk-trash-confirm.jsx';
import {DuplicateReview} from './duplicate-review.jsx';
import {networkCheckGroups} from './network-check-groups.js';
import {useEffect,useMemo,useRef,useState} from 'react';
import {preparationKinds,preparationStages,preparationAreas,preparationAssignees,preparationOverlapGroups,preparationSuggestions,preparationStage,preparationRows,filterPreparation,preparationPatch} from './preparation.js';
import {tables} from './schema.js';
import {todayIn,offsetLabel} from './model.js';

const pageSize=20;
function entryDeadline(entry){
  if(entry.day)return entry.day.replaceAll('-','/');
  if(!['tasks','delivery'].includes(entry.row.kind))return '';
  const offset=entry.row.data.dueOffsetDays;
  return Number.isSafeInteger(offset)?offsetLabel(offset)+'（期限未確定）':'';
}
function entryContext(entry){
  const {row}=entry,{kind:k,data}=row,table=tables[k];
  return [data[table.group],k==='delivery'?entry.area:'',data.assignee,data.phase||data.when,k==='measurements'&&data.answer?[data.answer,data.unit].filter(Boolean).join(' '):'',k==='delivery'?data.status:'',data.carryIn].filter(Boolean).join(' ・ ');
}
export function Preparation({rows,meta,view,patchView,open,add,edit,remove,change,enabled,busy,live=false,saveBatch,demo=false}){
  const {kind='',status='open',search='',stage='',area='',assignee='',deadline='',duplicates=false,page=0}=view??{};
  const [auditOpen,setAuditOpen]=useState(false);
  const [selecting,setSelecting]=useState(false),[selected,setSelected]=useState([]),[trashConfirm,setTrashConfirm]=useState(false);
  const [notice,setNotice]=useState('');
  const [failure,setFailure]=useState(null);
  const resultsSummary=useRef(null);
  const focusResults=useRef(false);
  useEffect(()=>{
    if(!focusResults.current)return;
    focusResults.current=false;
    if(stage==='unknown')resultsSummary.current?.focus();
  },[stage]);
  const [addKind,setAddKind]=useState('tasks');
  const entries=useMemo(()=>preparationRows(rows,meta),[rows,meta]);
  const suggestions=useMemo(()=>preparationSuggestions(entries),[entries]);
  const [suggestionStage,setSuggestionStage]=useState('');
  const [hideRegistered,setHideRegistered]=useState(false);
  const candidateGroups=preparationStages.map(([key,label])=>({key,label,items:suggestions.filter(s=>preparationStage({kind:s.kind,data:s.data})===key)})).filter(g=>g.items.length>0);
  const candidateCount=suggestions.filter(s=>!s.registered).length;
  const shownGroups=candidateGroups.filter(g=>!suggestionStage||g.key===suggestionStage).map(g=>({...g,items:g.items.filter(s=>!hideRegistered||!s.registered)})).filter(g=>g.items.length>0);
  const areas=useMemo(()=>preparationAreas(entries),[entries]);
  const assignees=useMemo(()=>preparationAssignees(entries),[entries]);
  const groups=useMemo(()=>preparationOverlapGroups(entries),[entries]);
  const candidateEntries=useMemo(()=>{const keys=new Set(groups.flatMap(group=>group.items.map(entry=>entry.row.key)));return entries.filter(entry=>keys.has(entry.row.key))},[entries,groups]);
  const related=useMemo(()=>{const map=new Map();for(const group of groups)for(const entry of group.items){const key=entry.row.key,info=map.get(key)??{labels:new Set(),items:new Map()};info.labels.add(group.label);for(const other of group.items)if(other.row.key!==key)info.items.set(other.row.key,other);map.set(key,info)}return map},[groups]);
  const today=todayIn(meta.timezone);
  const filtered=useMemo(()=>filterPreparation(duplicates?candidateEntries:entries,{kind,status,search,stage,area,assignee,deadline,today}),[entries,candidateEntries,duplicates,kind,status,search,stage,area,assignee,deadline,today]);
  const unknownCount=useMemo(()=>stage&&stage!=='unknown'&&!filtered.length
    ?filterPreparation(duplicates?candidateEntries:entries,{kind,status,search,stage:'unknown',area,assignee,deadline,today}).length
    :0,[entries,candidateEntries,duplicates,kind,status,search,stage,area,assignee,deadline,today,filtered.length]);
  const remaining=entries.filter(e=>!e.done).length;
  const pages=Math.max(1,Math.ceil(filtered.length/pageSize));
  const current=Math.min(Math.max(0,page),pages-1);
  const displayed=filtered.slice(current*pageSize,(current+1)*pageSize);
  const selectionStale=selected.some(s=>!displayed.some(e=>e.row.key===s.key&&e.row.revision===s.revision));
  const choose=(row,checked)=>setSelected(old=>checked?[...old.filter(s=>s.key!==row.key),{key:row.key,revision:row.revision}]:old.filter(s=>s.key!==row.key));
  useEffect(()=>{setSelected([])},[kind,status,search,stage,area,assignee,deadline,duplicates,page]);
  const focusPage=useRef(false);
  useEffect(()=>{
    if(!focusPage.current)return;
    focusPage.current=false;
    resultsSummary.current?.focus();
    resultsSummary.current?.scrollIntoView({block:'center'});
  },[page]);
  function movePage(next){
    focusPage.current=true;
    patchView({page:next});
  }
  const detailCount=[kind,stage,area,assignee,deadline].filter(Boolean).length;
  const reset=()=>filter({kind:'',status:'open',search:'',stage:'',area:'',assignee:'',deadline:'',duplicates:false});
  const filter=next=>{setNotice('');setFailure(null);patchView({...next,page:0})};
  async function toggle(entry){
    if(!enabled||busy)return;
    const {row}=entry,patch=preparationPatch(row.kind,row.data);
    if(!patch)return;
    setNotice('');setFailure(null);
    if(await change(row,patch))setNotice('「'+(row.data[tables[row.kind].title]||'無題')+'」を'+(entry.done?'未完了・未確認':'完了・確認済み')+'に更新しました。');
    else setFailure({key:row.key,name:row.data[tables[row.kind].title]||'無題'});
  }
  if(auditOpen)return <DuplicateReview saveBatch={saveBatch} demo={demo} rows={rows} edit={edit} remove={remove} enabled={enabled} busy={busy} open={open} close={()=>setAuditOpen(false)}/>;
  return <section className="section" aria-label="引っ越し準備チェックリスト">
    <h2>引っ越し準備チェックリスト</h2>
    <button type="button" className="button secondary" onClick={()=>setAuditOpen(true)}>登録データ全体の重複整理</button>
    {!live&&<p>手続き・採寸・配送・確認事項をまとめて確認できます。元の項目と同じデータを表示し、二重登録はしません。</p>}
    <p role="status">未完了・未確認 {remaining}件 ／ 完了・確認済み {entries.length-remaining}件</p>
    <progress value={entries.length-remaining} max={entries.length||1} aria-label="引っ越し準備の進捗"/>
    <div className="list-counts">{[['open','残りの準備'],['done','完了・確認済み'],['','すべて']].map(([key,label])=><button key={key} type="button" className="button secondary" aria-pressed={status===key} onClick={()=>filter({status:key})}>{label}</button>)}</div>
    <div className="filters preparation-filters" role="group" aria-label="準備項目の絞り込み">
      <input type="search" aria-label="準備項目を検索" value={search} placeholder="項目名・場所・担当など" onChange={e=>filter({search:e.target.value})}/>
      {live?<details className="compact-filter-details"><summary>詳細フィルター{detailCount?'（'+detailCount+'件指定中）':''}</summary><div className="filters">      <select aria-label="準備の種類" value={kind} onChange={e=>filter({kind:e.target.value})}><option value="">すべての種類</option>{preparationKinds.map(k=><option key={k} value={k}>{tables[k].label}</option>)}</select>
      <select aria-label="準備の時期" value={stage} onChange={e=>filter({stage:e.target.value})}><option value="">すべての時期</option>{preparationStages.map(([key,label])=><option key={key} value={key}>{label}</option>)}</select> 
      <select aria-label="準備の場所" value={area} onChange={e=>filter({area:e.target.value})}><option value="">すべての場所</option><option value="unset">場所未設定・対象外</option>{areas.map(name=><option key={name} value={'place:'+name}>{name}</option>)}{area.startsWith('place:')&&!areas.includes(area.slice(6))&&<option value={area}>{area.slice(6)}（該当なし）</option>}</select>
      {(assignees.length>0||assignee||entries.some(e=>e.row.kind==='tasks'))&&<select aria-label="手続きの担当" value={assignee} onChange={e=>filter({assignee:e.target.value})}><option value="">担当すべて</option><option value="unset">担当未設定の手続き</option>{assignees.map(name=><option key={name} value={'person:'+name}>{name}の手続き</option>)}{assignee.startsWith('person:')&&!assignees.includes(assignee.slice(7))&&<option value={assignee}>{assignee.slice(7)}（該当なし）</option>}</select>}
      <select className="preparation-deadline-filter" aria-label="準備の期限" value={deadline} onChange={e=>filter({deadline:e.target.value})}><option value="">すべての期限</option><option value="soon">期限超過・7日以内</option><option value="overdue">期限超過のみ</option><option value="unset">期限未設定・未確定</option></select>
      <button type="button" className="button secondary" onClick={reset}>絞り込みをリセット</button>
</div></details>:<>      <select aria-label="準備の種類" value={kind} onChange={e=>filter({kind:e.target.value})}><option value="">すべての種類</option>{preparationKinds.map(k=><option key={k} value={k}>{tables[k].label}</option>)}</select>
      <select aria-label="準備の時期" value={stage} onChange={e=>filter({stage:e.target.value})}><option value="">すべての時期</option>{preparationStages.map(([key,label])=><option key={key} value={key}>{label}</option>)}</select> 
      <select aria-label="準備の場所" value={area} onChange={e=>filter({area:e.target.value})}><option value="">すべての場所</option><option value="unset">場所未設定・対象外</option>{areas.map(name=><option key={name} value={'place:'+name}>{name}</option>)}{area.startsWith('place:')&&!areas.includes(area.slice(6))&&<option value={area}>{area.slice(6)}（該当なし）</option>}</select>
      {(assignees.length>0||assignee||entries.some(e=>e.row.kind==='tasks'))&&<select aria-label="手続きの担当" value={assignee} onChange={e=>filter({assignee:e.target.value})}><option value="">担当すべて</option><option value="unset">担当未設定の手続き</option>{assignees.map(name=><option key={name} value={'person:'+name}>{name}の手続き</option>)}{assignee.startsWith('person:')&&!assignees.includes(assignee.slice(7))&&<option value={assignee}>{assignee.slice(7)}（該当なし）</option>}</select>}
      <select className="preparation-deadline-filter" aria-label="準備の期限" value={deadline} onChange={e=>filter({deadline:e.target.value})}><option value="">すべての期限</option><option value="soon">期限超過・7日以内</option><option value="overdue">期限超過のみ</option><option value="unset">期限未設定・未確定</option></select>
      <button type="button" className="button secondary" onClick={()=>filter({kind:'',status:'open',search:'',stage:'',area:'',assignee:'',deadline:'',duplicates:false})}>絞り込みをリセット</button>
</>}
    </div>
    {!live&&<button type="button" className="button secondary" aria-pressed={duplicates} onClick={()=>filter({kind:'',status:duplicates?'open':'',search:'',stage:'',area:'',assignee:'',deadline:'',duplicates:!duplicates})}>{duplicates?'重複候補の表示を解除':'重複・関連候補を確認（'+groups.length+'組・'+candidateEntries.length+'件）'}</button>}
    {duplicates&&<p className="muted">同名の項目と、手続き・採寸で内容が重なる可能性がある項目を表示します。場所・期限・担当・採寸内容が異なる場合は別項目です。自動削除・統合はしません。必要な情報を残して、不要と判断した項目だけゴミ箱へ移動してください。</p>}
    {live&&<details className="data-card" aria-label="住まいの未確認項目"><summary>住まいの確認</summary>{networkCheckGroups(rows).map(group=><details key={group.id} className="network-check-group"><summary>{group.name} {group.rows.length}件</summary>{group.rows.length?group.rows.map(row=><button key={row.key} type="button" className="concept-line" onClick={()=>edit(row)}><span>{row.data.title||'無題'}</span>›</button>):<p className="concept-muted">未確認の項目なし</p>}</details>)}<button className="button secondary" onClick={()=>open('network','open')}>すべての住まい確認</button></details>}
    <details className="data-card"><summary>＋ 準備項目を追加</summary><div className="filters"><select aria-label="追加する準備の種類" value={addKind} onChange={e=>setAddKind(e.target.value)}>{preparationKinds.map(k=><option key={k} value={k}>{tables[k].label}</option>)}</select><button type="button" className="button primary" disabled={!enabled||busy} onClick={()=>add(addKind)}>追加する</button></div></details>
    <details className="data-card"><summary>不足しやすい準備項目から追加</summary><p className="muted">必要な項目だけ選び、内容を確認して保存してください。同名・代表的な別名で登録済みの候補は追加できません。名称が違う既存項目は検索で確認してください。</p>
      <p role="status">追加候補 {candidateCount}件 ／ 登録候補あり {suggestions.length-candidateCount}件</p>
      <label>追加候補の時期<select aria-label="追加候補の時期" value={suggestionStage} onChange={e=>setSuggestionStage(e.target.value)}><option value="">すべての時期</option>{candidateGroups.map(g=><option key={g.key} value={g.key}>{g.label}</option>)}</select></label>
      <label className="check-field"><input type="checkbox" checked={hideRegistered} onChange={e=>setHideRegistered(e.target.checked)}/>未登録候補だけ表示</label>
      {shownGroups.map(g=><section key={g.key} aria-label={'追加候補：'+g.label}><h3>{g.label}（{g.items.length}件）</h3>{g.items.map(s=><div key={s.id} className="row"><div><strong>{s.data.title}</strong><p className="muted">{tables[s.kind].label} ／ {s.data.phase||s.data.when}</p></div><button type="button" className="button secondary" disabled={!enabled||busy||s.registered} aria-label={s.data.title+'を追加候補として開く'} onClick={()=>add(s.kind,s.data)}>{s.registered?'登録候補あり':'内容を確認'}</button></div>)}</section>)}
      {!shownGroups.length&&<p>条件に一致する追加候補はありません。</p>}
    </details>
    {notice&&<p role="status">{notice}</p>}
    {failure&&!displayed.some(entry=>entry.row.key===failure.key)&&<p className="alert" role="alert">「{failure.name}」の更新を確認できませんでした。別の端末で変更された可能性があります。完了・確認済みなど、最新の一覧を確認してください。</p>}
    <p className="muted" ref={resultsSummary} tabIndex={-1}>{filtered.length}件{live?' ／ 期限順':' ／ 期限が確定した項目を先に表示。時期は登録内容・確定日付に基づき、判断できないものは時期未整理にします。'}</p>
    {pages>1&&<p className="muted" aria-live="polite">{filtered.length}件中 {current*pageSize+1}〜{Math.min((current+1)*pageSize,filtered.length)}件を表示</p>}
    {!filtered.length&&<div><p className="empty">表示条件に一致する準備項目はありません。</p>{live&&<button type="button" className="button secondary" onClick={reset}>条件をリセット</button>}</div>}
    {unknownCount>0&&<button type="button" className="button secondary" onClick={()=>{focusResults.current=true;filter({stage:'unknown'});}}>時期未整理の{unknownCount}件を見る</button>}
    {saveBatch&&<section className="data-card" aria-label="準備項目の一括整理"><button type="button" className="button secondary" disabled={busy||!enabled} aria-pressed={selecting} onClick={()=>{setSelecting(v=>!v);setSelected([])}}>{selecting?'選択モードを終了':'複数選択・削除'}</button>{selecting&&<><p>現在のページの{selected.length}件を選択中</p><label className="check-field"><input type="checkbox" disabled={busy||!enabled||!displayed.length} checked={displayed.length>0&&selected.length===displayed.length&&!selectionStale} onChange={e=>setSelected(e.target.checked?displayed.map(({row})=>({key:row.key,revision:row.revision})):[])}/>表示中の項目をすべて選択</label>{selectionStale&&<p role="alert">項目が更新されています。選択し直してください。</p>}<button type="button" className="button text-danger" disabled={!enabled||busy||selectionStale||!selected.length} onClick={()=>setTrashConfirm(true)}>選択した{selected.length}件をゴミ箱へ</button></>}</section>}
    {displayed.map(entry=>{
      const {row,done,day}=entry,{kind:k,data}=row,table=tables[k],name=data[table.title]||'無題';
      const context=entryContext(entry),deadlineLabel=entryDeadline(entry);
      if(selecting)return <article className="record" key={row.key}><label className="check-field"><input type="checkbox" disabled={!enabled||busy} aria-label={name+'を選択'} checked={selected.some(s=>s.key===row.key)} onChange={e=>choose(row,e.target.checked)}/><strong>{name}</strong></label><p className="muted">{table.label} ／ {done?'完了・確認済み':'未完了・未確認'}{context?' ／ '+context:''}{deadlineLabel?' ／ '+deadlineLabel:''}</p></article>;
      return <article className="record" key={row.key}>
        <p className="record-category">{table.label} ／ {preparationStages.find(([key])=>key===entry.stage)?.[1]}{deadlineLabel?' ／ '+deadlineLabel+(day&&!done&&day<today?'（期限超過）':''):''}</p>
        <h3><button className="text-button" disabled={busy} onClick={()=>edit(row)}>{name}</button></h3>
        {context&&<p className="record-summary">{context}</p>}
        {related.has(row.key)&&<details className="record-more" open={duplicates?true:undefined}><summary>重複・関連候補 {related.get(row.key).items.size}件</summary><p className="muted">{[...related.get(row.key).labels].join(' ／ ')}。同じ項目とは限りません。</p><ul>{[...related.get(row.key).items.values()].map(other=><li key={other.row.key}><button type="button" className="text-button" disabled={busy} onClick={()=>edit(other.row)}>{tables[other.row.kind].label}：{other.row.data[tables[other.row.kind].title]||'無題'}</button> <small>{other.done?'確認・完了済み':'未確認・未完了'}</small>{(entryContext(other)||entryDeadline(other))&&<p className="muted">{[entryDeadline(other)?'期限 '+entryDeadline(other):'',entryContext(other)].filter(Boolean).join(' ／ ')}</p>}</li>)}</ul></details>}
        {failure?.key===row.key&&<p className="alert" role="alert">この項目を更新できませんでした。最新の状態と通信を確認し、もう一度操作してください。</p>}
        <div className="record-actions">{k==='delivery'?<button type="button" className="button secondary" disabled={busy} onClick={()=>edit(row)}>{done?'受取済み・詳細':'配送・受取状況を確認'}</button>:<button type="button" className={done?'button completed':'button secondary'} aria-label={name+'の準備チェック'} aria-pressed={done} disabled={!enabled||busy} onClick={()=>void toggle(entry)}>{done?'✓ '+(k==='tasks'?'完了済み':'確認済み'):k==='tasks'?'完了にする':'確認済みにする'}</button>}</div>
        <details className="record-more"><summary>詳細・整理</summary><div className="record-actions"><button type="button" className="button secondary" disabled={busy} onClick={()=>edit(row)}>内容を確認・編集</button><button type="button" className="button text-danger" disabled={!enabled||busy||!remove} onClick={()=>remove(row)}>ゴミ箱へ移動</button></div><p className="muted">不要な項目は完了扱いにせず、ゴミ箱へ移動できます。</p></details>
      </article>
    })}
    {trashConfirm&&<BulkTrashConfirm demo={demo} rows={displayed.map(e=>e.row)} selected={selected} saveBatch={saveBatch} enabled={enabled} busy={busy} close={()=>setTrashConfirm(false)} done={n=>{setTrashConfirm(false);setSelected([]);setSelecting(false);setNotice(n+'件をゴミ箱へ移動しました。')}}/>}
    {pages>1&&<div className="row"><button type="button" className="button secondary" disabled={current===0} onClick={()=>movePage(current-1)}>前の20件</button><span>{current+1} / {pages}</span><button type="button" className="button secondary" disabled={current+1>=pages} onClick={()=>movePage(current+1)}>次の20件</button></div>}
    <details className="data-card"><summary>種類別の詳細管理</summary><p className="muted">種類別の一覧や詳細を確認できます。不要な項目は上の各カードの「詳細・整理」からもゴミ箱へ移動できます。</p><div className="record-actions">{preparationKinds.map(k=><button type="button" className="button secondary" key={k} disabled={busy} onClick={()=>open(k)}>{tables[k].label}を管理</button>)}<button type="button" className="button secondary" disabled={busy} onClick={()=>open('floorplan')}>間取りを見る</button></div></details>
  </section>
}
