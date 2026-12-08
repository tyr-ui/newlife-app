import {useEffect,useMemo,useRef,useState} from 'react';
import {preparationKinds,preparationStages,preparationAreas,preparationDuplicateNames,preparationSuggestions,preparationRows,filterPreparation,preparationPatch} from './preparation.js';
import {tables} from './schema.js';
import {todayIn} from './model.js';

const pageSize=20;
export function Preparation({rows,meta,view,patchView,open,add,edit,remove,change,enabled,busy}){
  const {kind='',status='open',search='',stage='',area='',duplicates=false,page=0}=view??{};
  const [notice,setNotice]=useState('');
  const [failedKey,setFailedKey]=useState(null);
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
  const areas=useMemo(()=>preparationAreas(entries),[entries]);
  const groups=useMemo(()=>preparationDuplicateNames(entries),[entries]);
  const candidateEntries=useMemo(()=>groups.flat(),[groups]);
  const candidateSizes=useMemo(()=>new Map(groups.flatMap(group=>group.map(entry=>[entry.row.key,group.length]))),[groups]);
  const filtered=useMemo(()=>filterPreparation(duplicates?candidateEntries:entries,{kind,status,search,stage,area}),[entries,candidateEntries,duplicates,kind,status,search,stage,area]);
  const unknownCount=useMemo(()=>stage&&stage!=='unknown'&&!filtered.length
    ?filterPreparation(duplicates?candidateEntries:entries,{kind,status,search,stage:'unknown',area}).length
    :0,[entries,candidateEntries,duplicates,kind,status,search,stage,area,filtered.length]);
  const remaining=entries.filter(e=>!e.done).length;
  const pages=Math.max(1,Math.ceil(filtered.length/pageSize));
  const current=Math.min(Math.max(0,page),pages-1);
  const today=todayIn(meta.timezone);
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
  const filter=next=>{setNotice('');setFailedKey(null);patchView({...next,page:0})};
  async function toggle(entry){
    if(!enabled||busy)return;
    const {row}=entry,patch=preparationPatch(row.kind,row.data);
    if(!patch)return;
    setNotice('');setFailedKey(null);
    if(await change(row,patch))setNotice('「'+(row.data[tables[row.kind].title]||'無題')+'」を'+(entry.done?'未完了・未確認':'完了・確認済み')+'に更新しました。');
    else setFailedKey(row.key);
  }
  return <section className="section" aria-label="引っ越し準備チェックリスト">
    <h2>引っ越し準備チェックリスト</h2>
    <p>手続き・採寸・配送・確認事項をまとめて確認できます。元の項目と同じデータを表示し、二重登録はしません。</p>
    <p role="status">未完了・未確認 {remaining}件 ／ 完了・確認済み {entries.length-remaining}件</p>
    <progress value={entries.length-remaining} max={entries.length||1} aria-label="引っ越し準備の進捗"/>
    <div className="list-counts">{[['open','残りの準備'],['done','完了・確認済み'],['','すべて']].map(([key,label])=><button key={key} type="button" className="button secondary" aria-pressed={status===key} onClick={()=>filter({status:key})}>{label}</button>)}</div>
    <div className="filters">
      <input type="search" aria-label="準備項目を検索" value={search} placeholder="項目名・場所・担当など" onChange={e=>filter({search:e.target.value})}/>
      <select aria-label="準備の種類" value={kind} onChange={e=>filter({kind:e.target.value})}><option value="">すべての種類</option>{preparationKinds.map(k=><option key={k} value={k}>{tables[k].label}</option>)}</select>
    </div>
    <div className="filters"><select aria-label="準備の時期" value={stage} onChange={e=>filter({stage:e.target.value})}><option value="">すべての時期</option>{preparationStages.map(([key,label])=><option key={key} value={key}>{label}</option>)}</select><button type="button" className="button secondary" onClick={()=>filter({kind:'',status:'open',search:'',stage:'',area:'',duplicates:false})}>絞り込みをリセット</button></div>
    <div className="filters"><select aria-label="準備の場所" value={area} onChange={e=>filter({area:e.target.value})}><option value="">すべての場所</option><option value="unset">場所未設定・対象外</option>{areas.map(name=><option key={name} value={'place:'+name}>{name}</option>)}{area.startsWith('place:')&&!areas.includes(area.slice(6))&&<option value={area}>{area.slice(6)}（該当なし）</option>}</select></div>
    <button type="button" className="button secondary" aria-pressed={duplicates} onClick={()=>filter({kind:'',status:duplicates?'open':'',search:'',stage:'',area:'',duplicates:!duplicates})}>{duplicates?'同名候補の表示を解除':'同名の重複候補を確認（'+groups.length+'組・'+candidateEntries.length+'件）'}</button>
    {duplicates&&<p className="muted">名称が一致する候補のみをまとめています。場所・期限・確認内容が違う場合は別項目です。自動削除・統合はしません。詳細を確認して、不要と判断した項目だけゴミ箱へ移動できます。</p>}
    <details className="data-card"><summary>＋ 準備項目を追加</summary><div className="filters"><select aria-label="追加する準備の種類" value={addKind} onChange={e=>setAddKind(e.target.value)}>{preparationKinds.map(k=><option key={k} value={k}>{tables[k].label}</option>)}</select><button type="button" className="button primary" disabled={!enabled||busy} onClick={()=>add(addKind)}>追加する</button></div></details>
    <details className="data-card"><summary>不足しやすい準備項目から追加</summary><p className="muted">必要な項目だけ選び、内容を確認して保存してください。同名・代表的な別名で登録済みの候補は追加できません。名称が違う既存項目は検索で確認してください。</p>{suggestions.map(s=><div key={s.id} className="row"><div><strong>{s.data.title}</strong><p className="muted">{tables[s.kind].label} ／ {s.data.phase||s.data.when}</p></div><button type="button" className="button secondary" disabled={!enabled||busy||s.registered} aria-label={s.data.title+'を追加候補として開く'} onClick={()=>add(s.kind,s.data)}>{s.registered?'登録候補あり':'内容を確認'}</button></div>)}</details>
    {notice&&<p role="status">{notice}</p>}
    <p className="muted" ref={resultsSummary} tabIndex={-1}>{filtered.length}件 ／ 期限が確定した項目を先に表示。時期は登録内容・確定日付に基づき、判断できないものは時期未整理にします。</p>
    {pages>1&&<p className="muted" aria-live="polite">{filtered.length}件中 {current*pageSize+1}〜{Math.min((current+1)*pageSize,filtered.length)}件を表示</p>}
    {!filtered.length&&<p className="empty">表示条件に一致する準備項目はありません。</p>}
    {unknownCount>0&&<button type="button" className="button secondary" onClick={()=>{focusResults.current=true;filter({stage:'unknown'});}}>時期未整理の{unknownCount}件を見る</button>}
    {filtered.slice(current*pageSize,(current+1)*pageSize).map(entry=>{
      const {row,done,day}=entry,{kind:k,data}=row,table=tables[k],name=data[table.title]||'無題';
      const context=[data[table.group],k==='delivery'?entry.area:'',data.assignee,data.phase||data.when,k==='measurements'&&data.answer?[data.answer,data.unit].filter(Boolean).join(' '):'',k==='delivery'?data.status:'',data.carryIn].filter(Boolean).join(' ・ ');
      return <article className="record" key={row.key}>
        <p className="record-category">{table.label} ／ {preparationStages.find(([key])=>key===entry.stage)?.[1]}{day?' ／ '+day.replaceAll('-','/')+(!done&&day<today?'（期限超過）':''):''}</p>
        <h3><button className="text-button" disabled={busy} onClick={()=>edit(row)}>{name}</button></h3>
        {context&&<p className="record-summary">{context}</p>}
        {duplicates&&<><p className="muted">同名候補 {candidateSizes.get(row.key)}件（本人確認が必要） ／ {done?'完了・確認済み':'未完了・未確認'}</p><div className="record-actions"><button type="button" className="button secondary" disabled={busy} onClick={()=>edit(row)}>内容を確認</button><button type="button" className="button text-danger" disabled={!enabled||busy} onClick={()=>remove(row)}>ゴミ箱へ移動</button></div></>}
        {failedKey===row.key&&<p className="alert" role="alert">この項目を更新できませんでした。最新の状態と通信を確認し、もう一度操作してください。</p>}
        <div className="record-actions">{k==='delivery'?<button type="button" className="button secondary" disabled={busy} onClick={()=>edit(row)}>{done?'受取済み・詳細':'配送・受取状況を確認'}</button>:<button type="button" className={done?'button completed':'button secondary'} aria-label={name+'の準備チェック'} aria-pressed={done} disabled={!enabled||busy} onClick={()=>void toggle(entry)}>{done?'✓ '+(k==='tasks'?'完了済み':'確認済み'):k==='tasks'?'完了にする':'確認済みにする'}</button>}</div>
      </article>
    })}
    {pages>1&&<div className="row"><button type="button" className="button secondary" disabled={current===0} onClick={()=>movePage(current-1)}>前の20件</button><span>{current+1} / {pages}</span><button type="button" className="button secondary" disabled={current+1>=pages} onClick={()=>movePage(current+1)}>次の20件</button></div>}
    <details className="data-card"><summary>種類別の詳細管理</summary><p className="muted">詳細の一覧表示や削除は種類別の管理画面を利用します。</p><div className="record-actions">{preparationKinds.map(k=><button type="button" className="button secondary" key={k} disabled={busy} onClick={()=>open(k)}>{tables[k].label}を管理</button>)}<button type="button" className="button secondary" disabled={busy} onClick={()=>open('floorplan')}>間取りを見る</button></div></details>
  </section>
}
