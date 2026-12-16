import {cleanupPlanType,cleanupPlanChanges} from './cleanup-plan.js';
import {BulkRestoreConfirm} from './bulk-restore-confirm.jsx';
import {trashRetentionPreview,trashUpdatedMillis} from './trash-retention.js';
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Modal } from './editor.jsx';
import { errorMessage } from './firebase.js';
import { backupFiles, checkImageDecodes, IMAGE_BYTES, IMPORT_BYTES, parseImport, recordKey, sizeOf } from './model.js';
import { tables } from './schema.js';
import { listComplete } from './model.js';
import { feedbackMarker } from './offers.js';
import { normalizeSearch, searchTerms } from './list-search.js';

const otherGroups = [
  ['引っ越し・入居準備',['preparation','floorplan']],
  ['住まいの管理',['contacts']],
  ['アプリ管理',['feedback','settings']],
];
const otherLabels = { preparation: '引っ越し準備チェックリスト', feedback: 'アプリ改善要望', floorplan: '間取り', settings: '設定・バックアップ' };
export function OtherNav({ section, select, rows=[], disabled=false }) {
  const pending=kind=>rows.filter(row=>row.kind===kind&&!(kind==='questions'&&row.data.to===feedbackMarker)&&!listComplete(kind,row.data)).length;
  const preparationPending=['tasks','measurements','delivery','questions','network'].reduce((sum,kind)=>sum+pending(kind),0);
  const pendingFeedback=rows.filter(row=>row.kind==='questions'&&row.data.to===feedbackMarker&&!row.data.checked).length;
  if(section!=='menu')return <><nav className="subnav" aria-label="その他の項目"><button disabled={disabled} onClick={()=>select('other')}>‹ その他の一覧</button>{['tasks','measurements','delivery','questions','network'].includes(section)&&<button disabled={disabled} onClick={()=>select('preparation')}>‹ 準備チェックリスト</button>}</nav>{['questions','network'].includes(section)&&<nav className="list-counts" aria-label="確認事項の種類"><button disabled={disabled} className="button secondary" aria-current={section==='questions'?'page':undefined} onClick={()=>select('questions')}>一般の確認 ({pending('questions')})</button><button disabled={disabled} className="button secondary" aria-current={section==='network'?'page':undefined} onClick={()=>select('network')}>ネット・防犯 ({pending('network')})</button></nav>}</>;
  return <nav className="other-menu" aria-label="その他の項目">
    <h2>その他</h2>
    {otherGroups.map(([label,kinds])=><section key={label} className="data-card"><h3>{label}</h3>{kinds.map(kind=>{const title=otherLabels[kind]??tables[kind].label;const count=kind==='preparation'?preparationPending:kind==='questions'?pending('questions')+pending('network'):kind==='feedback'?pendingFeedback:['tasks','measurements','delivery'].includes(kind)?pending(kind):null;return <button disabled={disabled} key={kind} className="button secondary" aria-label={title} onClick={()=>select(kind)}><span>{title}{kind==='preparation'&&<small className="menu-description">手続き・採寸・配送・確認事項</small>}{kind==='questions'&&<small className="menu-description">一般・ネット防犯</small>}{kind==='tasks'&&<small className="menu-description">期限・担当のある作業</small>}</span><span>{count!==null?count+'件 未完了 ':''}›</span></button>})}</section>)}
  </nav>;
}

export function Floorplan({ store, canWrite, save }) {
  const [state, setState] = useState({ loading: true, cached: true, row: null, error: '' });
  const [decoded, setDecoded] = useState(null);
  const [reading, setReading] = useState(false);
  const [error, setError] = useState('');
  const mounted=useRef(false);
  useLayoutEffect(()=>{mounted.current=true;return ()=>{mounted.current=false}},[]);
  useEffect(() => store.subscribeImage(
    (row, cached) => setState((previous) => cached && previous.loading ? previous : { row, loading: false, cached, error: '' }),
    (issue) => setState({ row: null, loading: false, cached: true, error: errorMessage(issue) }),
  ), [store]);
  const image = state.row?.data.value;
  useEffect(() => {
    let active = true;
    checkImageDecodes(image).then(
      () => { if (active) setDecoded({image,error:''}); },
      () => { if (active) setDecoded({image,error:'保存済みの間取り画像を表示できません。'}); },
    );
    return () => { active = false; };
  }, [image]);

  async function choose(event) {
    const file = event.target.files[0];
    event.target.value = '';
    if (!file) return;
    setReading(true);
    setError('');
    try {
      if (file.size > IMAGE_BYTES) throw new Error('画像は450 KiBまでです。');
      const data = await new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(reader.result);
        reader.onerror = () => reject(new Error('画像ファイルを読めません。'));
        reader.readAsDataURL(file);
      });
      if(!mounted.current)return;
      await checkImageDecodes(data);
      if(!mounted.current)return;
      if (!await save({ kind: 'floorplan', data: { value: data } }, state.row?.revision ?? 0) && mounted.current) {
        setError('間取り画像を保存できませんでした。同期状態を確認し、変更されていなければ画像を選び直してください。');
      }
    } catch (issue) {
      if(mounted.current)setError(errorMessage(issue));
    } finally {
      if(mounted.current)setReading(false);
    }
  }

  const enabled = canWrite && !state.cached && !reading;
  const decoding=Boolean(image)&&(!decoded||decoded.image!==image);
  const displayError=decoded?.image===image?decoded?.error:'';
  return <section className="section">
    <h2>間取り</h2>
    {!state.error&&(state.loading||decoding ? <p className="empty" role="status">間取り画像を読み込み中…</p> : displayError ? null : image
      ? <img className="floorplan" src={image} alt="共有の間取り図" />
      : <p className="empty">間取り画像がありません。</p>)}
    {(state.error || displayError) && <p className="alert" role="alert">{state.error || displayError}</p>}
    <div className="data-card">
      <label>間取り画像を追加・差し替え<input type="file" accept="image/png,image/jpeg,image/webp" onChange={choose} disabled={!enabled} /></label>
      <p className="muted">PNG・JPEG・WebP、450 KiBまで。共有相手も画像を閲覧・保存できます。</p>
      {reading&&<p role="status">画像を確認中です。保存開始前に別画面へ移動すると、差し替えを中止します。</p>}
      {image && <button className="button text-danger" type="button" disabled={!enabled} onClick={async () => {
        if (!window.confirm('間取り画像を削除しますか？ 必要なら先にJSONを保存してください。')) return;
        setError('');
        if (!await save({ kind: 'floorplan', data: { value: '' } }, state.row.revision) && mounted.current) {
          setError('間取り画像を削除できませんでした。同期状態と現在の画像を確認してください。');
        }
      }}>間取り画像を削除</button>}
      {error && <p className="alert" role="alert">{error}</p>}
    </div>
  </section>;
}

function downloadFile(contents, index, total) {
  const href = URL.createObjectURL(new Blob([contents], { type: 'application/json' }));
  const link = document.createElement('a');
  const date = new Date().toISOString().slice(0, 10);
  try {
    link.href = href;
    link.download = `newlife-backup-${date}${total > 1 ? `-${index + 1}-of-${total}` : ''}.json`;
    link.click();
  } finally {
    window.setTimeout(() => URL.revokeObjectURL(href), 60_000);
  }
}

export function Settings({ homeMode, homeModeNotice, switchHomeMode, homeModeBlocked, online, busy, saveBatch, store, rows, editMeta, restore, logout, actor }) {
  const [working, setWorking] = useState(false);
  const [preview, setPreview] = useState(null);
  const [planAcknowledged,setPlanAcknowledged]=useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [downloadStatus,setDownloadStatus]=useState(null);
  const [showUid, setShowUid] = useState(false);
  const [files, setFiles] = useState([]);
  const [backupCheck, setBackupCheck] = useState(null);
  const [trashOpen,setTrashOpen]=useState(false);
  const [trashLimit,setTrashLimit]=useState(20);
  const [trashSearch,setTrashSearch]=useState('');
  const [trashRestore,setTrashRestore]=useState(null);
  const trashRestoreOrigin=useRef(null),trashRestoreResult=useRef(null);
  useLayoutEffect(()=>{
    if(!trashRestore||trashRestore.pending||!trashRestoreOrigin.current)return;
    const origin=trashRestoreOrigin.current;
    trashRestoreOrigin.current=null;
    const active=document.activeElement;
    if(!trashOpen||(active!==origin&&active!==document.body))return;
    const target=trashRestore.failed&&origin.isConnected&&!origin.disabled?origin:trashRestoreResult.current;
    if(!target)return;
    target.focus({preventScroll:true});
    target.scrollIntoView({block:'nearest'});
  },[trashOpen,trashRestore]);
  const handledBulkLanding=useRef(null);
  useEffect(()=>{
    if(!trashOpen||!trashRestore?.bulkKeyboard||handledBulkLanding.current===trashRestore)return;
    handledBulkLanding.current=trashRestore;
    // Wait for the native dialog to close before focusing the result behind it.
    const frame=requestAnimationFrame(()=>{
      if(document.activeElement!==document.body)return;
      const result=trashRestoreResult.current;
      result?.focus({preventScroll:true});
      result?.scrollIntoView({block:'nearest'});
    });
    return ()=>cancelAnimationFrame(frame);
  },[trashOpen,trashRestore]);
  const [restoreSelecting,setRestoreSelecting]=useState(false),[restoreSelected,setRestoreSelected]=useState([]),[restoreConfirm,setRestoreConfirm]=useState(false);
  const mounted=useRef(false);
  useLayoutEffect(()=>{mounted.current=true;return ()=>{mounted.current=false}},[]);
  const trash = useMemo(()=>rows.filter(row=>row.deleted),[rows]);
  // Sort only when opening or receiving new rows. Searching and showing
  // more results can reuse the same order and avoid repeated timestamp work.
  const trashTimes=useMemo(()=>trashOpen?trash.map(row=>({row,updated:trashUpdatedMillis(row)})):[],[trashOpen,trash]);
  const sortedTrash=useMemo(()=>trashTimes.slice().sort((a,b)=>(b.updated??0)-(a.updated??0)).map(({row})=>row),[trashTimes]);
  const visibleTrash=useMemo(()=>{
    const terms=searchTerms(normalizeSearch(trashSearch));
    if(!terms.length)return sortedTrash;
    return sortedTrash.filter(row=>{
      const table=tables[row.kind];
      const text=normalizeSearch(table.label+' '+(row.data[table.title]||'無題'));
      return terms.every(term=>text.includes(term));
    });
  },[sortedTrash,trashSearch]);

  const trashBytes=useMemo(()=>trashOpen?trash.reduce((n,row)=>n+sizeOf(JSON.stringify(row.data)),0):0,[trashOpen,trash]);
  const retention=useMemo(()=>trashOpen?trashRetentionPreview(trash,Date.now(),new Map(trashTimes.map(({row,updated})=>[row,updated]))):null,[trashOpen,trash,trashTimes]);
  const shownTrash=visibleTrash.slice(0,trashLimit);
  const restoreStale=restoreSelected.some(s=>!trash.some(r=>r.key===s.key&&r.revision===s.revision));
  const restoreKeys=new Set(restoreSelected.map(s=>s.key));
  const selectedVisible=shownTrash.filter(r=>restoreKeys.has(r.key)).length;
  const chooseRestore=(row,checked)=>setRestoreSelected(old=>checked?[...old.filter(s=>s.key!==row.key),{key:row.key,revision:row.revision}]:old.filter(s=>s.key!==row.key));
  const toggleShown=checked=>setRestoreSelected(old=>checked?[...old.filter(s=>!shownTrash.some(r=>r.key===s.key)),...shownTrash.map(r=>({key:r.key,revision:r.revision}))]:old.filter(s=>!shownTrash.some(r=>r.key===s.key)));
  const inlineTrashFailure=trashRestore?.failed&&shownTrash.some(row=>row.key===trashRestore.key);

  async function restoreFromTrash(row,trigger,keyboard) {
    if(!online||working||trashRestore?.pending)return;
    trashRestoreOrigin.current=keyboard&&document.activeElement===trigger?trigger:null;
    const name=row.data[tables[row.kind].title]||'無題';
    setTrashRestore({pending:true,text:'「'+name+'」を復元中です。'});
    try {
      if(!await restore(row))throw Error('同期を確認して、もう一度お試しください。');
      setTrashRestore({text:'「'+name+'」を復元しました。'+(['delivery','network'].includes(row.kind)?'旧記録は設定の「廃止した記録の整理」で確認できます。':'')});
    } catch(issue) {
      setTrashRestore({failed:true,key:row.key,text:'「'+name+'」を復元できませんでした。'+errorMessage(issue)});
    }
  }

  async function prepare(event) {
    const file = event.target.files[0];
    event.target.value = '';
    if (!file) return;
    setWorking(true);
    setError('');
    setNotice('');
    try {
      if (file.size > IMPORT_BYTES) throw new Error('JSONは5 MBまでです。');
      const text = await file.text();
      if(!mounted.current)return;
      let root;try{root=JSON.parse(text)}catch{throw Error('JSONの書式を確認してください。')}
      const plan=root?.type===cleanupPlanType;
      const records=plan?null:parseImport(text);
      if(!plan)await checkImageDecodes(records.find((record) => record.kind === 'floorplan')?.data.value);
      // Leaving Settings abandons this preview. Don't start an unnecessary shared read.
      if(!mounted.current)return;
      const rows = await store.readAll();
      if(!mounted.current)return;
      if(plan){const {changes,entries,alreadyApplied}=cleanupPlanChanges(root,rows);setPlanAcknowledged(false);if(!changes.length){setNotice(file.name+'：全'+alreadyApplied.length+'件が反映済みです。再取り込みは不要です。');return}setPreview({changes,entries,alreadyApplied,fileName:file.name,plan:true,counts:Object.entries(tables).map(([kind,{label}])=>[label,changes.filter(c=>c.record.kind===kind).length]),existing:changes.filter(c=>c.revision>0).length,trash:changes.filter(c=>c.record.deleted).length,hasFloorplan:false});return}
      const current = new Map(rows.map((row) => [row.key, row]));
      const changes = records.map((record) => {
        const existing = current.get(recordKey(record.kind, record.data.id));
        return { record, revision: existing?.revision ?? 0 };
      });
      const counts = Object.entries(tables).map(([kind, { label }]) =>
        [label, records.filter((record) => record.kind === kind).length]);
      setPreview({
        changes, counts, existing: changes.filter((change) => change.revision > 0).length,
        trash: records.filter((record) => record.deleted).length,
        hasFloorplan: records.some((record) => record.kind === 'floorplan'),
      });
    } catch (issue) {
      if(mounted.current)setError(errorMessage(issue));
    } finally {
      if(mounted.current)setWorking(false);
    }
  }

  async function verifyBackup(event) {
    const file = event.target.files[0];
    event.target.value = '';
    if (!file) return;
    setWorking(true);
    setBackupCheck(null);
    try {
      if (file.size > IMPORT_BYTES) throw new Error('JSONは5 MBまでです。');
      const text=await file.text();
      let root;try{root=JSON.parse(text)}catch{/* parseImport provides the existing format error */}
      if(root?.type===cleanupPlanType)throw Error('これは整理用JSONです。上の「取り込むJSONを選ぶ」から選択してください。この欄では取り込みません。');
      const records = parseImport(text);
      await checkImageDecodes(records.find(record => record.kind === 'floorplan')?.data.value);
      setBackupCheck({ message: '形式確認済み：項目・設定 ' + records.length + ' 件（ゴミ箱 ' + records.filter(record => record.deleted).length + ' 件）。共有データは変更していません。' });
    } catch (issue) {
      setBackupCheck({ error: errorMessage(issue) });
    } finally {
      setWorking(false);
    }
  }

  async function download() {
    setWorking(true);
    setDownloadStatus(null);
    try {
      const parts = backupFiles(await store.readAll());
      if (parts.length === 1) {
        setFiles([]);
        downloadFile(parts[0], 0, 1);
        setDownloadStatus({message:'JSONの保存を開始しました。保存先を確認してください。'});
      } else {
        setFiles(parts);
        setDownloadStatus({message:'バックアップが複数のファイルに分かれています。すべて保存してください。'});
      }
    } catch (issue) {
      setDownloadStatus({error:errorMessage(issue)});
    } finally {
      setWorking(false);
    }
  }

  async function importPreview() {
    if(!preview||working||!online||!preview.changes.length||preview.plan&&!planAcknowledged)return;
    setWorking(true);
    setError('');
    try {
      await saveBatch(preview.changes);
      setPreview(null);
      setNotice('共有ノートに取り込みました。'+(preview.plan?' '+preview.fileName+'：今回'+preview.changes.length+'件、反映済み'+preview.alreadyApplied.length+'件。':''));
    } catch (issue) {
      setError(errorMessage(issue));
    } finally {
      setWorking(false);
    }
  }

  return <section className="section">
    <h2>設定・バックアップ</h2>
    {switchHomeMode&&<div className="data-card" aria-label="ホームの画面構成"><h3>ホームの画面構成</h3><p>この端末だけ変更します。共有データと従来の表示順はそのままです。</p><p className="small">現在：{homeMode==='split'?'ホーム・暮らし分離':homeMode==='portal'?'新しいホーム':'従来の画面'}</p>{homeMode!=='legacy'&&<button type="button" className="button secondary" disabled={working||busy||Boolean(preview)||Boolean(trashRestore?.pending)||homeModeBlocked} onClick={()=>switchHomeMode('legacy')}>従来の画面に戻す</button>}{homeMode!=='portal'&&<button type="button" className="button secondary" disabled={working||busy||Boolean(preview)||Boolean(trashRestore?.pending)||homeModeBlocked} onClick={()=>switchHomeMode('portal')}>{homeMode==='split'?'ホームに機能一覧を表示する':'新しいホームを使う'}</button>}{homeMode!=='split'&&<button type="button" className="button secondary" disabled={working||busy||Boolean(preview)||Boolean(trashRestore?.pending)||homeModeBlocked} onClick={()=>switchHomeMode('split')}>ホームと暮らしを分ける（標準）</button>}{homeModeNotice&&<p role="status">{homeModeNotice}</p>}</div>}
    <div className="data-card">
      <h3>共有ノート</h3>
      <button className="button secondary" disabled={working||busy} onClick={editMeta}>入居日・ノート名を編集</button>
    </div>
    <div className="data-card">
      <h3>JSONの取り込み</h3>
      <p>初期データ v1、バックアップ v2、変更前照合付きの整理計画 v1 に対応しています。JSONには個人情報が含まれます。保存先と共有範囲を確認してください。</p>
      <label>取り込むJSONを選ぶ<input type="file" accept=".json,application/json" disabled={working || busy || !online} onChange={prepare} /></label>
      <p className="muted">整理用JSONもここから選びます。確認画面で内容を確認して反映します。</p>
      {notice && <p role="status">{notice}</p>}
      {!preview && error && <p className="alert" role="alert">{error}</p>}
    </div>
    <div className="data-card">
      <h3>バックアップの保存・確認</h3>
      <button className="button secondary" onClick={download} disabled={working || busy || !online}>バックアップを保存</button>
      {downloadStatus?.message&&<p role="status">{downloadStatus.message}</p>}
      {downloadStatus?.error&&<p className="alert" role="alert">{downloadStatus.error}</p>}
      {files.map((contents, index) => <button key={index} className="button secondary" onClick={() => downloadFile(contents, index, files.length)}>
        バックアップ {index + 1} / {files.length} を保存
      </button>)}
      <details>
        <summary>バックアップの形式確認（取り込みしない）</summary>
        <p className="muted">端末内で初期データ・バックアップの形式と画像を確認するだけの機能です。整理用JSONは上の取り込み欄へ。共有データは読み書きしません。分割ファイル全体の完全性・作成元・復元成功は保証しません。</p>
        <label>保存したJSONの形式を確認<input type="file" accept=".json,application/json" disabled={working||busy} onChange={verifyBackup} /></label>
        {backupCheck?.message && <p role="status">{backupCheck.message}</p>}
        {backupCheck?.error && <p className="alert" role="alert">{backupCheck.error}</p>}
      </details>
    </div>
    <div className="data-card">
      <h3><button type="button" className="button secondary" aria-expanded={trashOpen} onClick={()=>{setTrashOpen(v=>!v);setTrashLimit(20);setTrashSearch('');setRestoreSelected([]);setRestoreSelecting(false)}}>ゴミ箱（{trash.length}件）{trashOpen?'を閉じる':'を開く'}</button></h3>
      {trashOpen&&trashRestore&&!inlineTrashFailure&&<p ref={trashRestoreResult} tabIndex={-1} role={trashRestore.failed?'alert':'status'} className={trashRestore.failed?'alert':undefined}>{trashRestore.text}</p>}
      {trashOpen&&(trash.length === 0 ? <p className="muted">削除した項目はありません。</p> : <>
        <label>ゴミ箱内を検索<input type="search" value={trashSearch} onChange={e=>{setTrashSearch(e.target.value);setTrashLimit(20)}} placeholder="項目名・種類"/></label>
        <p className="muted" aria-label="ゴミ箱の概算容量">保存データ本体の概算：{(trashBytes/1024).toLocaleString('ja-JP',{maximumFractionDigits:1})} KiB（全{trash.length}件）。Firestoreの索引・メタデータ等は含まないため実際の使用容量ではありません。</p><p className="muted">自動完全削除は行いません。復元できるよう保持しています。更新日時の新しい順に表示します。</p>{retention&&<section aria-label="30日保持の確認" className="data-card"><h4>30日保持の確認（試算）</h4><p>最終更新から30日以上：{retention.eligible}件 ／ 30日未満：{retention.retained}件 ／ 時刻不明：{retention.unknown}件</p><p className="muted">端末時刻と最終更新日時による参考値です。この表示で削除は行いません。</p></section>}
        <p className="muted" role="status">{visibleTrash.length?Math.min(trashLimit,visibleTrash.length)+' / '+visibleTrash.length+'件を表示':'検索条件に一致する項目はありません。'}</p>
        {saveBatch&&<section aria-label="ゴミ箱の一括復元" className="data-card"><button type="button" className="button secondary" aria-pressed={restoreSelecting} disabled={!online||busy||working||trashRestore?.pending} onClick={()=>{setRestoreSelecting(v=>!v);setRestoreSelected([])}}>{restoreSelecting?'選択モードを終了':'複数選択・復元'}</button>
          {restoreSelecting&&<><p>{restoreSelected.length}件選択中（うち非表示 {restoreSelected.length-selectedVisible}件・最大50件）</p><label className="check-field"><input type="checkbox" checked={shownTrash.length>0&&selectedVisible===shownTrash.length&&!restoreStale} disabled={!online||busy||working||!shownTrash.length||restoreSelected.length-selectedVisible+shownTrash.length>50} onChange={e=>toggleShown(e.target.checked)}/>表示中の項目をすべて選択</label>
          {restoreStale&&<p role="alert" className="alert">選択後に項目が更新されました。選択解除してやり直してください。</p>}
          <div className="record-actions"><button type="button" className="button secondary" disabled={busy||working||!restoreSelected.length} onClick={()=>setRestoreSelected([])}>選択解除</button><button type="button" className="button primary" disabled={!online||busy||working||restoreStale||!restoreSelected.length||restoreSelected.length>50} onClick={()=>setRestoreConfirm(true)}>選択した{restoreSelected.length}件を復元</button></div></>}
        </section>}
        {!!visibleTrash.length&&<ul className="trash">
          {shownTrash.map((row) => <li key={row.key}>
            {restoreSelecting?<label className="check-field"><input type="checkbox" checked={restoreKeys.has(row.key)} disabled={!online||busy||working||(!restoreKeys.has(row.key)&&restoreSelected.length>=50)} onChange={e=>chooseRestore(row,e.target.checked)}/><span>{tables[row.kind].label} ・ {row.data[tables[row.kind].title]||'無題'}</span></label>:<><span>{tables[row.kind].label} ・ {row.data[tables[row.kind].title] || '無題'}{['delivery','network'].includes(row.kind)&&<small>（復元先：廃止した記録の整理）</small>}</span>
            <button className="button secondary" disabled={!online||working||trashRestore?.pending} onClick={event => void restoreFromTrash(row,event.currentTarget,event.detail===0)}>復元</button></>}
            {inlineTrashFailure&&trashRestore.key===row.key&&<p role="alert" className="alert trash-restore-error">{trashRestore.text}</p>}
          </li>)}
        </ul>}
        {trashLimit<visibleTrash.length&&<button type="button" className="button secondary" onClick={()=>setTrashLimit(v=>v+20)}>さらに{Math.min(20,visibleTrash.length-trashLimit)}件表示</button>}
      </>)}
    </div>
    <div className="data-card">
      <h3>アカウント</h3>
      <button className="button secondary" onClick={() => setShowUid(!showUid)} aria-expanded={showUid}>登録用UID</button>
      {showUid && <p className="uid">{actor}</p>}
      <button className="button secondary" onClick={logout} disabled={working||busy||trashRestore?.pending}>ログアウト</button>
    </div>
    {restoreConfirm&&<BulkRestoreConfirm rows={rows} selection={restoreSelected} saveBatch={saveBatch} enabled={online&&!working} busy={busy} close={()=>setRestoreConfirm(false)} done={(n,keyboard)=>{setRestoreConfirm(false);setRestoreSelected([]);setRestoreSelecting(false);setTrashRestore({text:n+'件を復元しました。',bulkKeyboard:keyboard})}}/>}
    {preview && <Modal title="取り込む内容を確認" busy={working} close={() => { setPreview(null); setError(''); }}>
      {preview.plan?<p>整理計画の変更前データを現在の登録内容と照合しました。対象外の項目は保持し、変更競合があれば全件を中止します。</p>:<p>同じIDの項目を置き換え、新しいIDを追加します。JSONに含まれない既存項目は保持します。通常のバックアップは取得後の変更を上書きする可能性があります。</p>}
      {preview.plan&&<><p>ファイル：{preview.fileName} ／ 今回反映 {preview.changes.length}件 ／ 反映済み {preview.alreadyApplied.length}件</p>{preview.alreadyApplied.length>0&&<details><summary>反映済みの項目（{preview.alreadyApplied.length}件・変更しない）</summary><ul>{preview.alreadyApplied.map(e=><li key={e.key}>{e.label}</li>)}</ul></details>}</>}
      {preview.changes.some(c=>['delivery','network'].includes(c.record.kind)&&!c.record.deleted)&&<p className="muted">旧配送・住まいの確認を含むJSONです。反映後も新版の通常一覧には表示されず、設定の「廃止した記録の整理」で確認・再整理できます。</p>}
      <dl className="import-counts">{preview.counts.map(([label, count]) => <div key={label}><dt>{label}</dt><dd>{count} 件</dd></div>)}</dl>
      <p>置き換え {preview.existing} 件（設定を含む）・ゴミ箱 {preview.trash} 件・間取り {preview.hasFloorplan ? '更新対象' : '変更なし'}</p>
      {preview.plan&&<><p>追加 {preview.entries.filter(e=>e.action==='追加').length}件 ／ 修正 {preview.entries.filter(e=>e.action==='修正').length}件 ／ ゴミ箱 {preview.trash}件。ゴミ箱に移動した項目は設定から復元できます。</p><details open><summary>変更する項目（{preview.entries.length}件）</summary><ul>{preview.entries.map(e=><li key={e.key}><strong>{e.action}：{e.label}</strong><p>{e.reason}</p>{e.fields.length>0&&<p className="muted">変更欄：{e.fields.join('、')}</p>}</li>)}</ul></details><label className="check-field"><input type="checkbox" checked={planAcknowledged} disabled={working} onChange={e=>setPlanAcknowledged(e.target.checked)}/>対象と変更理由を確認し、共有ノートに反映する</label></>}
      {error && <p className="alert" role="alert">{error}</p>}
      <div className="dialog-foot"><button className="button primary" onClick={importPreview} disabled={working || !online || preview.plan&&!planAcknowledged}>{working ? '取り込み中…' : '共有ノートに取り込む'}</button></div>
    </Modal>}
  </section>;
}
