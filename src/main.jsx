import {PurposeCatalogPanel} from './purpose-catalog-panel.jsx';
import {readPurposeCatalog} from './shared-purpose-catalog.js';
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { Editor, Modal } from './editor.jsx';
import { duplicateDraft } from './duplicate-draft.js';
import { emulator, errorMessage, setupFirebase } from './firebase.js';
import { Home, List } from './lists.jsx';
import { defaultStores, tables } from './schema.js';
import { Floorplan, OtherNav, Settings } from './settings.jsx';
import { createStore } from './store.js';
import {subscribeInitialRows} from './initial-snapshot-retry.js';
import { Feedback } from './feedback.jsx';
import { feedbackMarker } from './offers.js';
import {Chores} from './chores.jsx';
import {bulkTrashUndoPlan} from './bulk-trash.js';
import {Preparation} from './preparation.jsx';
import {RetiredRecords,isRetiredKind} from './retired-records.jsx';
import {PurchaseReview} from './purchase-review.jsx';
import {BulkScreenshot} from './bulk-screenshot.jsx';
import {todayIn,includesPurchase,wishlistDraft,taskProgressPatch,purchaseDisplayGroup,purchaseGroupLabels,listMatchesStatus,listComplete,validDay} from './model.js';
import {canClassifyTodo,todoClassification,todoClassificationLabel} from './todo-classification.js';
import {categoryEntries,categoryKinds,categoryLayoutKey,categoryName} from './list-organize.js';
import {defaultTabs,homeSections,readLayout,writeLayout,normalizeLayout,moveItem} from './layout-preferences.js';
import {watchAppUpdates,appBuildLabel,activateAppUpdate,appUpdateFailure,appUpdateAction} from './app-update.js';
import {SharedFixedCosts} from './shared-fixed-costs.jsx';
import {sharedCostsEnabled,sharedCostsReadOnly,connectSharedFixedCosts} from './shared-fixed-cost-connection.js';
import {createReviewStore} from './review-demo.js';
import {createNotebookReviewStore,notebookReviewEnabled,notebookReviewCounts} from './notebook-review-store.js';
import {NotebookReview} from './notebook-review.jsx';
import {createLiveNotebook} from './live-notebook-store.js';
import {SharedNotebook} from './shared-notebook.jsx';
import {Counters} from './counters.jsx';
import {QuickCreateReview} from './quick-create-review.jsx';
import {ConceptHome,ConceptDirectory,ConceptActions,ConceptMoney,PurchaseBudgetOverview,conceptTabs,conceptActiveTab} from './review-concept.jsx';
import {PortalCategories,PortalLayoutSettings,LivingModeSettings} from './review-portal.jsx';
import {readHomeMode,writeHomeMode,readLiveTheme,writeLiveTheme,resolveLiveTheme,readSystemDark,watchSystemTheme,readDailyHome,writeDailyHome} from './home-mode-preference.js';
import {normalizeLiveNav,readLiveNav,writeLiveNav,visibleLiveNav,defaultLiveNav,standardNavForScreen,retiredStandardDestination} from './live-nav-preference.js';
import {LiveNavSettings,LiveFeatureDirectory} from './live-nav-settings.jsx';
import {PushSettings} from './push-settings.jsx';
import './style.css';
import './review-dark.css';
import './compact-screens-demo.css';

// Review mode is selected before authentication or production store initialization.
const reviewParams=new URLSearchParams(location.search);
const reviewDemo = reviewParams.get('demo') === '1';
// Default to the normal modern UI; legacy and comparison designs require an explicit URL.
const parityDemo=reviewDemo&&(reviewParams.get('ui')==='live'||(!reviewParams.has('ui')&&!reviewParams.has('concept')));
// A bare demo follows the current standard; explicit comparison URLs keep their old behavior.
const notebookDemo=notebookReviewEnabled(reviewParams);
const standardDemo=parityDemo&&(notebookDemo||!reviewParams.has('ui')&&[...reviewParams.keys()].every(key=>(['demo','theme','empty'].includes(key)||(key==='rail'&&reviewParams.get('rail')==='live'))));
const splitDemo=parityDemo&&(standardDemo||reviewParams.get('home-layout')==='split');
const firebase = reviewDemo ? null : setupFirebase();
const tabs=defaultTabs;
const quickRecordPaths={image:'M4 4h16v16H4z M4 16l5-5 4 4 3-3 4 4 M15 8h.01',items:'M3 4h18v16H3z M3 9h18 M9 4v5 M15 4v5 M9 14h6', 'free-task':'M5 5h14v15H5z M8 10l2 2 4-4 M8 16h8',guides:'M5 3h10l4 4v14H5z M14 3v5h5 M8 12h8 M8 16h8',measurements:'M3 8h18v8H3z M7 8v4 M11 8v3 M15 8v4 M19 8v3',questions:'M4 4h16v13H9l-5 4z M9 9a3 3 0 1 1 4 3v1 M12 15h.01',contacts:'M4 4h16v16H4z M12 11a3 3 0 1 0 0-6 3 3 0 0 0 0 6 M7 17a5 5 0 0 1 10 0',chores:'M4 10l8-7 8 7v10H4z M9 14l2 2 4-4'};
function QuickRecordIcon({kind}){return <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={quickRecordPaths[kind==='memo-guide'?'guides':kind]}/></svg>}


function useNetwork() {
  const [connected, setConnected] = useState(navigator.onLine);
  useEffect(() => {
    const update = () => setConnected(navigator.onLine);
    window.addEventListener('online', update);
    window.addEventListener('offline', update);
    return () => {
      window.removeEventListener('online', update);
      window.removeEventListener('offline', update);
    };
  }, []);
  return connected;
}

function Uid({ uid }) {
  return <details><summary>管理者に伝える登録用UID</summary><p className="uid">{uid}</p></details>;
}

function Gate({ login, error, working, loading, online }) {
  return <main className="gate">
    <img src="/icon-192.png" alt="" width="70" height="70" />
    <h1>新生活ノート</h1>
    <p>買い物、手続き、採寸。入居までの準備を2人で管理できます。</p>
    {loading ? <p role="status">ログインを確認中…</p> : login && <div className="login-actions">
      <button className="button primary" disabled={working || !online} onClick={() => login(firebase.redirectAvailable)}>
        {working ? 'ログイン中…' : 'Googleでログイン'}
      </button>
      {firebase.redirectAvailable && <button className="button secondary" disabled={working || !online} onClick={() => login(false)}>別ウインドウでログイン</button>}
      {!firebase.localAvailable && <p className="muted">端末の保存制限により、開き直すと再ログインが必要な場合があります。</p>}
      {!online && <p role="status">オフラインです。ログインには通信が必要です。</p>}
      {emulator && <p className="muted">エミュレーター用の架空アカウントを使用してください。</p>}
    </div>}
    {error && <p className="alert" role="alert">{error}</p>}
  </main>;
}

function LayoutSettings({layout,apply,notice}){
 const groups=[['tabs','下部タブ',defaultTabs],['home','ホームの表示順',homeSections]];
 return <details className="section"><summary>表示の並べ替え（この端末のみ）</summary>
  <p className="muted">上下ボタンで移動します。共有相手の画面やデータには影響しません。</p>
  {groups.map(([key,title,entries])=><section key={key}><h3>{title}</h3>
   <ol className="layout-order">{layout[key].map((id,index)=>{
    const label=entries.find(entry=>entry[0]===id).at(-1);
    return <li key={id}><span>{label}</span><button type="button" className="button secondary" aria-label={label+'を上へ'} disabled={index===0} onClick={()=>apply({...layout,[key]:moveItem(layout[key],id,-1)})}>↑</button><button type="button" className="button secondary" aria-label={label+'を下へ'} disabled={index===layout[key].length-1} onClick={()=>apply({...layout,[key]:moveItem(layout[key],id,1)})}>↓</button></li>
   })}</ol>
  </section>)}
  <button type="button" className="button secondary" onClick={()=>apply(normalizeLayout(null))}>表示順を初期状態に戻す</button>
  {notice&&<p role="status">{notice}</p>}
 </details>
}

function Notebook({ user, logout, online, updateAvailable, ledgerResume, onLedgerResume, reviewStore }) {
  const demo = Boolean(reviewStore);
  const [homeMode,setHomeMode]=useState(()=>demo?'legacy':readHomeMode(user.uid));
  const [homeModeNotice,setHomeModeNotice]=useState('');
  const livePortal=demo?parityDemo:['portal','split'].includes(homeMode);
  const splitHomeReview=demo?splitDemo:homeMode==='split';
  const [dailyHome,setDailyHome]=useState(()=>!demo&&readDailyHome(user.uid));
  const [dailyHomeNotice,setDailyHomeNotice]=useState('');
  const normalDailyHome=!demo&&splitHomeReview&&dailyHome;
  const standardPurposeDemo=standardDemo&&reviewParams.get('empty')!=='1';
  const sharedPurposeEnabled=normalDailyHome||standardPurposeDemo;
  const switchDailyHome=()=>{
    if(demo||!splitHomeReview||busy||writing.current||editor||deleteRow||bulkOpen||quickAdd||kind!=='settings'||!canLeaveLedger())return;
    if(!writeDailyHome(user.uid,!dailyHome)){setDailyHomeNotice('端末に保存できませんでした。画面は変更していません。');return}
    patchList('actions',{period:'all',kind:'',category:'',purpose:''});setDailyHome(!dailyHome);setDailyHomeNotice(dailyHome?'前のホームに戻しました。':'標準ホームに変更しました。');
  };
  const requestedConcept=livePortal?'portal':demo?new URLSearchParams(location.search).get('concept'):null;
  const portal=requestedConcept==='portal';
  const concept=requestedConcept==='plan'||portal;
  // Review URL and live device preference are independent. An explicit review theme
  // remains pinned, while an unpinned demo reflects the device just like a fresh live device.
  const [reviewTheme,setReviewTheme]=useState(()=>{const theme=new URLSearchParams(location.search).get('theme');return theme===null||theme==='system'?'system':theme==='dark'?'dark':'light'});
  const [liveTheme,setLiveTheme]=useState(()=>demo?'light':readLiveTheme(user.uid));
  const [themeNotice,setThemeNotice]=useState('');
  const [systemDark,setSystemDark]=useState(readSystemDark);
  useEffect(()=>watchSystemTheme(setSystemDark),[]);
  const darkReview=resolveLiveTheme(reviewTheme,systemDark)==='dark';
  const darkTheme=demo?darkReview:livePortal&&resolveLiveTheme(liveTheme,systemDark)==='dark';
  const saveTheme=next=>{if(!livePortal||demo||busy||writing.current)return;if(!writeLiveTheme(user.uid,next)){setThemeNotice('端末に保存できませんでした。');return;}setLiveTheme(next);setThemeNotice('この端末の配色を保存しました。');};
  const changeTheme=()=>{if(!livePortal||busy||writing.current)return;if(demo){toggleReviewTheme();return;}saveTheme(darkTheme?'light':'dark');};
  const toggleReviewTheme=()=>{
    if(!demo||busy||writing.current)return;
    const next=!darkReview,url=new URL(location.href);
    url.searchParams.set('theme',next?'dark':'light');
    history.replaceState(history.state,'',url);
    setReviewTheme(next?'dark':'light');
  };
  useLayoutEffect(()=>{
    if(!darkTheme)return;
    const root=document.documentElement;
    root.dataset.reviewTheme='dark';
    return ()=>{delete root.dataset.reviewTheme};
  },[darkTheme]);
  const [conceptStage,setConceptStage]=useState('prep');
  const cards=livePortal||portal&&new URLSearchParams(location.search).get('home')==='cards';
  const compactCards=livePortal||cards&&new URLSearchParams(location.search).get('density')==='compact';
  const [quickAdd,setQuickAdd]=useState(false);
  const quickAddTrigger=useRef(null);
  const openQuickAdd=()=>{quickAddTrigger.current=document.activeElement;setQuickAdd(true)};
  const dismissQuickAdd=()=>{const trigger=quickAddTrigger.current;quickAddTrigger.current=null;setQuickAdd(false);requestAnimationFrame(()=>{if(trigger?.isConnected&&(document.activeElement===document.body||document.activeElement===trigger))trigger.focus({preventScroll:true})})};
  const uid = demo ? parityDemo?'review-live-ui':'review-demo' : user.uid;
  const [liveNav,setLiveNav]=useState(()=>demo?defaultLiveNav(splitHomeReview):readLiveNav(uid,undefined,splitHomeReview));
  const [liveNavNotice,setLiveNavNotice]=useState('');
  // Standard screens use exactly four entries; keep stored legacy preferences untouched.
  const fixedStandardNav=standardDemo||normalDailyHome;
  const liveTabs=useMemo(()=>visibleLiveNav(fixedStandardNav?defaultLiveNav(true):liveNav),[fixedStandardNav,liveNav]);
  const navTabs=concept?(livePortal?(splitHomeReview?liveTabs.map(([id,icon,label])=>[id,icon,id==='other'?'暮らし':label]):liveTabs):conceptTabs(cards,livePortal)):null;
  const navRef=useRef(null);
  const applyLiveNav=next=>{if(busy||writing.current)return;if(!demo&&!writeLiveNav(uid,next)){setLiveNavNotice('端末に保存できませんでした。');return;}setLiveNav(normalizeLiveNav(next));setLiveNavNotice(demo?'デモ内のタブ設定を変更しました。':'この端末のタブ設定を保存しました。');};
  const [layout,setLayout]=useState(()=>demo ? normalizeLayout(null) : readLayout(uid));
  const [layoutNotice,setLayoutNotice]=useState('');
  const applyLayout=next=>{setLayout(next);setLayoutNotice(demo ? 'デモの表示順を変更しました。' : writeLayout(uid,next)?'この端末の表示順を保存しました。':'端末に保存できないため、今回の表示だけ変更しました。')};
  const store = useMemo(() => reviewStore ?? createStore(firebase.db, uid), [uid, reviewStore]);
  const [view, setView] = useState({ rows: [], ready: false, cached: true, error: '' });
  const [reload, retry] = useState(0);
  const [tab, setTab] = useState(ledgerResume?'guides':'home');
  const compactScreens=demo&&livePortal&&tab!=='home'&&reviewParams.get('screens-density')==='compact';
  useEffect(()=>{if(ledgerResume){setTab('guides');setListViews(old=>({...old,guides:{...old.guides,status:'guide-cost',group:'',search:'',page:0}}))}},[ledgerResume]);
  // Keep each list's presentation state within the signed-in notebook.
  const [listViews,setListViews]=useState({});
  const ledgerLeaveGuard=useRef(null);
  const notebookStore=useMemo(()=>demo?(notebookDemo?createNotebookReviewStore({empty:reviewParams.get('empty')==='1'}):null):(()=>{try{return createLiveNotebook(firebase.db,uid,{emulator})}catch{return null}})(),[demo,uid]);
  const [notebookAttention,setNotebookAttention]=useState(()=>notebookStore?.getAttention?.()??[]);
  useEffect(()=>notebookStore?.subscribeAttention(setNotebookAttention,()=>setNotebookAttention([])),[notebookStore]);
  const notebookCounts=notebookReviewCounts(notebookAttention);
  const canLeaveLedger=()=>ledgerLeaveGuard.current?.()!==false;
  const patchList=(kind,patch)=>{
    if(kind==='guides'&&patch.status==='guide-memo'&&!canLeaveLedger())return;
    setListViews(previous=>({...previous,[kind]:{...previous[kind],...patch}}));
  };
  const [other, setOther] = useState('menu');
  const scrollPositions=useRef({});
  const pendingScroll=useRef(null),contactHeading=useRef(null),pendingContactFocus=useRef(false);
  const settingsTrigger=useRef(null),pendingSettingsFocus=useRef(false),settingsOrigin=useRef('home'),choresOrigin=useRef('home'),guidesCostOrigin=useRef('home');
  const feedbackTrigger=useRef(null),pendingFeedbackFocus=useRef(false);
  const [retiredNotice,setRetiredNotice]=useState('');
  const choresHeading=useRef(null),pendingChoresFocus=useRef(null);
  const [directoryFocus,setDirectoryFocus]=useState(false);
  const housingMeasurementOrigin=useRef(false);
  const [reopenHousing,setReopenHousing]=useState(false);
  const [directoryEntry,setDirectoryEntry]=useState(null);
  const [actionLanding,setActionLanding]=useState(0);
  const consumeActionLanding=()=>setActionLanding(0);
  const screen=tab==='other'?other:tab;
  const liveRoot=screen==='menu'||screen==='guides'&&listViews.guides?.status!=='guide-cost'?'other':screen;
  const fallbackNav=conceptActiveTab(screen,listViews.guides?.status,listViews.network?.status,true);
  const standardCurrentNav=(notebookStore&&screen==='notebook')||screen==='counters'?'other':standardNavForScreen(screen);
  const currentNav=fixedStandardNav?standardCurrentNav:screen==='settings'?'settings':liveTabs.some(([id])=>id===liveRoot)?liveRoot:liveTabs.some(([id])=>id===fallbackNav)?fallbackNav:'other';
  useLayoutEffect(()=>{if(screen==='settings'&&pendingFeedbackFocus.current){pendingFeedbackFocus.current=false;feedbackTrigger.current?.focus({preventScroll:true});feedbackTrigger.current?.scrollIntoView({block:'nearest'});}},[screen]);
  useLayoutEffect(()=>{if(!livePortal||liveTabs.length<=4)return;const nav=navRef.current,active=nav?.querySelector('[aria-current="page"]');if(!active)return;const n=nav.getBoundingClientRect(),a=active.getBoundingClientRect();if(a.left<n.left)nav.scrollLeft-=n.left-a.left;else if(a.right>n.right)nav.scrollLeft+=a.right-n.right;},[livePortal,liveTabs,currentNav]);
  useLayoutEffect(()=>{if(pendingScroll.current!==null){window.scrollTo(0,pendingScroll.current);pendingScroll.current=null}if(screen==='contacts'&&pendingContactFocus.current){pendingContactFocus.current=false;const heading=contactHeading.current;if(heading){heading.focus({preventScroll:true});heading.scrollIntoView({block:'nearest'})}}if(screen!=='settings'&&pendingSettingsFocus.current){pendingSettingsFocus.current=false;settingsTrigger.current?.focus({preventScroll:true})}},[screen]);
  useLayoutEffect(()=>{
    if(!pendingChoresFocus.current)return;
    const phase=pendingChoresFocus.current;pendingChoresFocus.current=null;
    const target=phase==='entry'&&screen==='chores'?choresHeading.current:phase==='return'&&screen!=='chores'?document.querySelector('[data-chores-entry]')??navRef.current?.querySelector('[aria-current="page"]'):null;
    if(target){target.focus({preventScroll:true});target.scrollIntoView({block:'nearest'})}
  },[screen]);
  const [editor, setEditor] = useState(null);
  const [deleteRow, setDeleteRow] = useState(null);
  const [bulkOpen,setBulkOpen]=useState(false);
  const [bulkOriginMode,setBulkOriginMode]=useState(null);
  const [bulkNotice,setBulkNotice]=useState('');
  const [bulkSavedItems,setBulkSavedItems]=useState([]);
  const rememberBulkItems=items=>setBulkSavedItems(previous=>{
    const byId=new Map(previous.map(item=>[item.id,item]));
    for(const item of items)byId.set(item.id,{...item,created:item.created||Boolean(byId.get(item.id)?.created)});
    return [...byId.values()];
  });
  const [savedItem,setSavedItem]=useState(null);
  const [editorNotice,setEditorNotice]=useState('');
  const [purchaseReceipt,setPurchaseReceipt]=useState(null);
  const [trashReceipt,setTrashReceipt]=useState(null);
  const trashReceiptRef=useRef(null);
  useLayoutEffect(()=>{
    if(!trashReceipt||!trashReceiptRef.current)return;
    if(document.activeElement===document.body||!document.activeElement?.isConnected){trashReceiptRef.current.focus({preventScroll:true});trashReceiptRef.current.scrollIntoView({block:'nearest'});}
  },[trashReceipt]);
  // Most recent bulk trash move only: [{key,revision}] from before the move.
  const [bulkTrashReceipt,setBulkTrashReceipt]=useState(null);
  const bulkTrashReceiptRef=useRef(null);
  useLayoutEffect(()=>{
    if(!bulkTrashReceipt||!bulkTrashReceiptRef.current)return;
    if(document.activeElement===document.body||!document.activeElement?.isConnected){bulkTrashReceiptRef.current.focus({preventScroll:true});bulkTrashReceiptRef.current.scrollIntoView({block:'nearest'});}
  },[bulkTrashReceipt]);
  const purchaseReceiptRef=useRef(null);
  useLayoutEffect(()=>{
    if(!purchaseReceipt?.focus||!purchaseReceiptRef.current)return;
    if(document.activeElement===document.body||document.activeElement===purchaseReceipt.trigger){purchaseReceiptRef.current.focus({preventScroll:true});purchaseReceiptRef.current.scrollIntoView({block:'nearest'});}
  },[purchaseReceipt]);
  const [busy, setBusy] = useState(false);
  const [updating,setUpdating]=useState(false),[updateError,setUpdateError]=useState(null);
  const updateLock=useRef(false);
  const writing=useRef(false);
  useEffect(()=>{
    if(!busy)return;
    const warn=event=>{event.preventDefault();event.returnValue=''};
    window.addEventListener('beforeunload',warn);
    return ()=>window.removeEventListener('beforeunload',warn);
  },[busy]);
  const [error, setError] = useState('');
  useEffect(() => {
    let active = true;
    const timeout = window.setTimeout(() => {
      if (active) setView(current => current.ready || current.error ? current : {
        ...current, error: '共有ノートへの接続に時間がかかっています。通信を確認して再試行してください。',
      });
    }, 12000);
    const unsubscribe = subscribeInitialRows(store.subscribeRows,(rows, cached) => {
      if (!active) return;
      if (!cached) window.clearTimeout(timeout);
      setView(current => cached && !current.ready ? current : { rows, cached, ready: true, error: '' });
    }, (issue) => {
      if (!active) return;
      window.clearTimeout(timeout);
      setEditor(null);
      setDeleteRow(null);
      setBulkOpen(false);setBulkOriginMode(null);
      setView({ rows: [], ready: false, cached: true, error: errorMessage(issue) });
    });
    return () => {
      active = false;
      window.clearTimeout(timeout);
      unsubscribe();
    };
  }, [store, reload]);

  const canWrite = online && view.ready && !view.cached;
  // Snapshot rows are immutable and reused for metadata-only events.
  const meta = useMemo(()=>view.rows.find(row=>row.kind==='meta'),[view.rows]);
  const visible = useMemo(()=>view.rows.filter(row=>!row.deleted&&(!livePortal||!isRetiredKind(row.kind))),[view.rows,livePortal]);
  const purposeDemo=Boolean(demo&&livePortal&&new URLSearchParams(location.search).get('todo-purpose')==='compare');
  const unifiedLivingDemo=Boolean(demo&&splitHomeReview&&livePortal&&new URLSearchParams(location.search).get('living-layout')==='custom'&&new URLSearchParams(location.search).get('living-directory')==='unified');
  const [purposeAssignments,setPurposeAssignments]=useState(()=>new Map(purposeDemo?[
   ['tasks~review-task-overdue','move'],['tasks~review-task-next','move'],['tasks~review-task-relative','move'],['measurements~review-measure','move'],['questions~review-question','move']
  ]:[]));
  const setPurpose=(key,id)=>setPurposeAssignments(previous=>{const next=new Map(previous);if(id)next.set(key,id);else next.delete(key);return next});

  const settings = useMemo(()=>({timezone:'Asia/Tokyo',...meta?.data.settings}),[meta]);
  const purposeCatalog=useMemo(()=>{try{return readPurposeCatalog(meta)}catch{return null}},[meta]);
  const purposeControls=sharedPurposeEnabled?<PurposeCatalogPanel meta={meta} save={save} disabled={busy||!canWrite} demo={standardPurposeDemo}/>:null;
  const kind = tab === 'other' ? other : tab;
  const listRows = useMemo(()=>visible.filter(row=>row.kind===kind&&!(kind==='questions'&&row.data.to===feedbackMarker)),[visible,kind]);
  const switchHomeMode=requested=>{
    if(demo||busy||writing.current||editor||deleteRow||bulkOpen||quickAdd||kind!=='settings'||!canLeaveLedger())return;
    const next=['legacy','portal','split'].includes(requested)?requested:livePortal?'legacy':'portal';
    if(next===homeMode)return;
    if(!writeHomeMode(uid,next)){setHomeModeNotice('端末に保存できません。画面は変更していません。');return;}
    setLiveNav(readLiveNav(uid,undefined,next==='split'));setHomeMode(next);setHomeModeNotice(next==='split'?'ホームと暮らしを分ける画面を選択しました。ホームから確認できます。':next==='portal'?'新しいホームを選択しました。ホームから確認できます。':'従来の画面に戻しました。');
  };
  const editorOpen=Boolean(editor);
  const stores=useMemo(()=>editorOpen?[...new Set([...defaultStores,...visible.filter(row=>row.kind==='items').map(row=>row.data.store).filter(Boolean)])].sort():[],[visible,editorOpen]);
  const select = (next,filter='',fromContent=false) => {
    if(busy||writing.current||next==='notebook'&&!notebookStore)return false;
    const retiredTarget=fixedStandardNav?retiredStandardDestination(next):null;
    if(retiredTarget){next=retiredTarget.screen;filter='';}
    else if(livePortal&&isRetiredKind(next))return false;
    const target=next==='other'?'menu':next;
    if(target!==screen&&!canLeaveLedger())return false;
    setRetiredNotice(retiredTarget?.notice??'');
    if(fixedStandardNav&&screen==='feedback'&&target==='settings')pendingFeedbackFocus.current=true;
    setError('');setBulkNotice('');setBulkSavedItems([]);setSavedItem(null);setEditorNotice('');setPurchaseReceipt(null);setTrashReceipt(null);setBulkTrashReceipt(null);
    // An explicit home shortcut must show its promised set, not a hidden old search.
    if(next==='preparation'&&['all-open','all-done','due-soon','due-overdue'].includes(filter))patchList('preparation',{kind:'',status:filter==='all-done'?'done':'open',search:'',stage:'',area:'',assignee:'',deadline:filter==='due-overdue'?'overdue':filter==='due-soon'?'soon':'',duplicates:false,page:0});
    if(concept&&next==='actions'&&['all','overdue','today','upcoming','soon','unset','completed','due-now','future'].includes(filter)){patchList('actions',{period:filter,kind:'',category:'',purpose:''});if(screen==='home')setActionLanding(n=>n+1);}
    if((next==='items'||concept&&next==='actions')&&typeof filter==='string'&&filter.startsWith('purpose:')){
      const id=filter.slice('purpose:'.length);
      if(!sharedPurposeEnabled||!purposeCatalog?.length||!(id==='unclassified'||purposeCatalog.some(p=>p.id===id)))return false;
      if(next==='items')patchList('items',{search:'',group:'',status:'',purposeFilter:id,page:0,layout:'flat'});
      else patchList('actions',{period:'all',kind:'',category:'',purpose:id});
    }else if(next==='items'&&filter)patchList('items',{search:'',group:'',status:filter,purposeFilter:'',page:0,layout:'flat'});
    if(concept&&next==='network'&&['open','done'].includes(filter))patchList('network',{search:'',group:'',status:filter,page:0});
    if(next==='measurements'&&filter==='housing-all')patchList(next,{search:'',group:'',status:'',layout:'flat',page:0});
    if(target!==screen){housingMeasurementOrigin.current=next==='measurements'&&filter==='housing-all';setReopenHousing(next==='other'&&['housing-return','entry:housing'].includes(filter));setDirectoryEntry(next==='other'&&typeof filter==='string'&&filter.startsWith('entry:')?filter.slice(6):null);}
    if(['tasks','measurements'].includes(next)&&filter==='done')patchList(next,{search:'',group:'',status:'done',page:0});
    if(next==='guides'&&(filter==='guide-cost'||concept&&filter==='guide-memo'))patchList('guides',{search:'',group:'',status:filter,page:0});
    if(['tasks','delivery'].includes(next)&&filter==='upcoming-open')patchList(next,{search:'',group:'',status:'open',sort:'due',layout:'flat',page:0});
    if(next==='chores'&&['due','soon','restock','all'].includes(filter))patchList('chores',{filter,assignee:''});
    if(screen==='menu'&&target!=='menu')patchList('conceptDirectory',{query:''});
    if(target===screen){if(filter)window.scrollTo(0,0);return true;}
    scrollPositions.current[screen]=window.scrollY;
    if(livePortal&&target==='chores'){choresOrigin.current=['home','menu','actions'].includes(screen)?screen:'home';pendingChoresFocus.current='entry';}
    if((livePortal||demo&&portal)&&target==='settings'&&screen!=='feedback')settingsOrigin.current=screen;
    if(next==='guides'&&filter==='guide-cost'&&target!==screen)guidesCostOrigin.current=['home','menu','money'].includes(screen)?screen:'home';
    pendingContactFocus.current=concept&&target==='contacts'&&fromContent;
    const focusDirectory=splitHomeReview&&screen==='home'&&target==='menu'&&(filter==='ai-focus'?'ai':filter==='directory-focus');
    setDirectoryFocus(focusDirectory);
    pendingScroll.current=filter?0:(scrollPositions.current[target]??0);
    if (next==='other') {setTab('other');setOther('menu');}
    else if (tabs.some(([key]) => key === next)) setTab(next);
    else {setTab('other');setOther(next);}
    return true;
  };
  const returnChores=()=>{if(select(choresOrigin.current==='menu'?'other':choresOrigin.current))pendingChoresFocus.current='return'};
  const choresReturnLabel=choresOrigin.current==='menu'?(splitHomeReview?'暮らし':'メモ'):choresOrigin.current==='actions'?'ToDo':'ホーム';
  const returnSettings=()=>{const origin=settingsOrigin.current;if(select(origin==='menu'?'other':origin)){pendingSettingsFocus.current=true;}};
  const settingsReturnLabel=settingsOrigin.current==='home'?'ホーム':settingsOrigin.current==='menu'?(splitHomeReview?'暮らし':'メモ'):settingsOrigin.current==='actions'?(livePortal?'ToDo':'やること'):'前の画面';
  const openLiveFeature=key=>{if(key==='quick-add'){if(!busy&&!writing.current&&canWrite&&canLeaveLedger())openQuickAdd();return;}select(key,key==='guides'?'guide-cost':'');};
  const edit = (kind, row, feedback = false, draft, options = {}) => { setError(''); setSavedItem(null); setEditorNotice(''); setEditor({ kind, row, feedback, draft, ...options }); };
  // A repeated transfer of the same notebook post opens the existing ToDo
  // (matched on the transferred title+detail, which carries the source theme)
  // instead of silently creating a duplicate draft.
  const notebookToDo = draft => { const existing=visible.find(row=>row.kind==='tasks'&&row.data.title===draft.title&&row.data.detail===draft.detail); if(existing)edit('tasks',existing); else edit('tasks',undefined,false,{...draft,dailyTask:true}); };
  const viewRecord = (kind,row,filter,trigger) => edit(kind,row,false,undefined,{memoOnly:kind==='guides'&&filter==='guide-memo',contractStartOpen:kind==='guides'&&filter==='edit-contract',initialReadOnly:kind==='measurements'&&Boolean(standardDemo||normalDailyHome)&&filter!=='edit-measurement',focusDue:filter==='edit-due',returnFocus:kind==='measurements'&&Boolean(standardDemo||normalDailyHome)?trigger??document.activeElement:undefined});
  const addConcept = (kind,purposeId) => {const purposeDraft=sharedPurposeEnabled&&purposeCatalog?.some(p=>p.id===purposeId)?{purposeId}:{};if(busy||!canWrite||livePortal&&isRetiredKind(kind))return;if(kind==='memo-guide'){edit('guides',undefined,false,{costBasis:'集計対象外'},{memoOnly:true});return;}if(kind==='contract-guide'){edit('guides',undefined,false,{costBasis:'集計対象外'},{contractStartOpen:true});return;}if(kind==='free-task'){edit('tasks',undefined,false,{dailyTask:true,status:'未着手',completed:false,...purposeDraft});return;}if(kind==='chores'){select('chores','all');return;}if(kind==='items'){if(compactCards)edit('items');else if(select('items'))edit('items');return;}edit(kind,undefined,false,kind==='guides'?{costBasis:'集計対象外'}:['tasks','measurements'].includes(kind)?purposeDraft:undefined);};
  const editMoveDate = event => {if(busy||!canWrite)return;const trigger=event?.currentTarget??document.activeElement;setError('');setSavedItem(null);setEditorNotice('');setEditor({kind:'meta',row:meta,focusMoveDate:true,returnFocus:trigger});};
  const closeEditor = () => { const trigger=editor?.returnFocus;setEditor(null); setError('');if(trigger)requestAnimationFrame(()=>{if(trigger.isConnected&&!trigger.disabled&&(document.activeElement===document.body||document.activeElement===trigger||!document.activeElement?.isConnected)){trigger.focus({preventScroll:true});trigger.scrollIntoView({block:'nearest'});}}); };
  const closeDelete = () => { setDeleteRow(null); setError(''); };

  async function save(record, revision) {
    if (!canWrite || busy || writing.current) return false;
    writing.current=true;setBusy(true);
    setError('');
    try {
      await store.save([{ record, revision }]);
      return true;
    } catch (issue) {
      setError(errorMessage(issue));
      return false;
    } finally {
      writing.current=false;setBusy(false);
    }
  }

  // Preserve the prior record only for the most recent successful explicit status change.
  async function savePurchaseChange(before,record,revision){
    const track=livePortal&&kind==='items'&&before?.kind==='items'&&record.kind==='items'&&(before.data.status!==record.data.status||purchaseDisplayGroup(before.data)!==purchaseDisplayGroup(record.data));
    const trigger=document.activeElement;
    const ok=await save(record,revision);
    if(ok&&track){
      const group=purchaseDisplayGroup(record.data);
      const filter=listViews.items?.status??'';
      const moved=Boolean(filter&&!listMatchesStatus('items',record.data,filter));
      // A quick status change to 見送り bypasses the editor warning, so the
      // receipt itself must say the recorded actual leaves the totals.
      const skippedActual=record.data.status==='見送り'&&Number(record.data.actualPrice)>0?Number(record.data.actualPrice):0;
      setPurchaseReceipt({before,name:record.data.name,group,moved,trigger,focus:moved,skippedActual});
    }
    return ok;
  }
  async function saveBatch(changes,options) {
    if(!canWrite||busy||writing.current)throw Error('同期完了後にもう一度操作してください。');
    writing.current=true;setBusy(true);setError('');
    try{
      await store.save(changes);
      // Only an explicit bulk trash move earns an immediate undo; the receipt
      // is kept here because this shell alone sees deleted rows too, which the
      // five calling lists (visible rows only) cannot re-check revisions on.
      if(options?.bulkTrash&&changes.length&&changes.every(({record})=>record.deleted===true)){
        setTrashReceipt(null);
        setBulkTrashReceipt(changes.map(({record,revision})=>({key:record.key,revision})));
      }
      return true;
    }
    catch(issue){throw Error(errorMessage(issue))}
    finally{writing.current=false;setBusy(false)}
  }
  if (!view.ready) return <main className="gate">
    <img src="/icon-192.png" alt="" width="70" height="70" />
    <h1>新生活ノート</h1>
    {view.error ? <p className="alert" role="alert">{view.error}</p>
      : <p role="status">{online ? '共有ノートを確認中…' : 'オフラインです。共有ノートを開くには通信が必要です。'}</p>}
    <Uid uid={uid} />
    <div className="login-actions">
      {view.error && <button className="button primary" onClick={() => {
        setView({ rows: [], ready: false, cached: true, error: '' });
        retry((value) => value + 1);
      }} disabled={!online}>アクセスを再確認</button>}
      <button className="button secondary" onClick={()=>{if(canLeaveLedger())void logout()}}>ログアウト</button>
    </div>
  </main>;

  const purchaseCurrent=purchaseReceipt?visible.find(row=>row.key===purchaseReceipt.before.key&&row.kind==='items'):null;
  const purchaseUndoReady=Boolean(purchaseCurrent&&purchaseCurrent.revision===purchaseReceipt.before.revision+1);
  const purchaseUndoStale=Boolean(purchaseReceipt&&(!purchaseCurrent||purchaseCurrent.revision>purchaseReceipt.before.revision+1));
  async function undoPurchaseChange(){
    if(!purchaseUndoReady||busy||!purchaseCurrent)return;
    if(await save({...purchaseCurrent,data:purchaseReceipt.before.data},purchaseCurrent.revision)){
      setPurchaseReceipt(null);
      setEditorNotice('「'+purchaseReceipt.name+'」の変更を取り消しました。');
    }
  }
  // Trash moves (single-item and bulk) can be undone in place by restoring the
  // same records from the trash while their revisions prove nobody touched
  // them since; anything changed stays put and keeps the settings path. Undo
  // restores the records only, never the caller's selection state: the five
  // bulk callers clear selection on success, and re-selecting restored rows
  // under a possibly different filter/page would invite a repeat mistake.
  const trashCurrent=trashReceipt?view.rows.find(row=>row.key===trashReceipt.before.key):null;
  const trashUndoReady=Boolean(trashCurrent&&trashCurrent.deleted&&trashCurrent.revision===trashReceipt.before.revision+1);
  const trashUndoStale=Boolean(trashReceipt&&(!trashCurrent||trashCurrent.revision>trashReceipt.before.revision+1));
  async function trashWithUndo(row){
    if(await save({...row,deleted:true},row.revision)){
      setBulkTrashReceipt(null);
      setTrashReceipt({before:row,name:row.data[tables[row.kind].title]||'無題',label:todoClassificationLabel(row)??tables[row.kind].label});
      return true;
    }
    return false;
  }
  async function undoTrash(){
    if(!trashUndoReady||busy||!trashCurrent)return;
    if(await save({...trashCurrent,deleted:false},trashCurrent.revision)){
      setEditorNotice('「'+trashReceipt.name+'」をゴミ箱から戻しました。');
      setTrashReceipt(null);
    }
  }
  const bulkTrashPlan=bulkTrashReceipt?bulkTrashUndoPlan(view.rows,bulkTrashReceipt):null;
  async function undoBulkTrash(){
    if(!bulkTrashPlan?.ready||busy)return;
    const {changes,ready,stale}=bulkTrashPlan;
    try{
      await saveBatch(changes);
      setBulkTrashReceipt(null);
      setEditorNotice(ready+'件をゴミ箱から戻しました。'+(stale?stale+'件は記録が更新されたため戻していません。設定のゴミ箱から確認してください。':''));
    }catch(issue){
      // Keep the receipt: the plan is recomputed from the latest rows, so a
      // record changed in the race drops out and the rest can be retried.
      setError(issue.message);
    }
  }
  const savedItemRow=savedItem?visible.find(row=>row.kind==='items'&&row.data.id===savedItem.id):null;
  const editorLatest=editor?.row?view.rows.find(row=>row.key===editor.row.key):null;
  const editorStale=Boolean(editor?.row&&!view.cached&&(!editorLatest||editorLatest.deleted||editorLatest.revision!==editor.row.revision));
  const updateSafe=kind==='home'&&canWrite&&!busy&&!writing.current&&!editor&&!deleteRow&&!bulkOpen&&!quickAdd&&!ledgerResume&&!updating;
  const updateAction=appUpdateAction(updateError);
  async function updateNow(){
    if(!updateSafe||updateLock.current||!canLeaveLedger())return;
    if(updateAction.needsConfirmation&&!window.confirm('保存済みの状態でアプリを更新しますか？'))return;
    updateLock.current=true;setUpdating(true);setUpdateError(null);
    try{await activateAppUpdate(navigator.serviceWorker);location.reload();}
    catch(error){setUpdateError(appUpdateFailure(error));setUpdating(false);updateLock.current=false;}
  }
  return <>
    {demo&&<p className={'review-demo-banner'+(compactCards?' review-demo-banner-compact':'')} role="status"><span>{parityDemo&&reviewParams.get('living-layout')==='custom'?'架空デモ・記録は再読込で初期化／表示設定は端末に保存':compactCards?'架空デモ（再読込で初期化）':portal?'架空デモ・再読込で初期化（表示設定は保持）':concept?'架空デモ・再読込で初期化':'デモ（架空データ・再読み込みで初期化）'}</span>{!parityDemo&&concept&&<span> ／ 比較試作・既定デモとは別構成</span>}<span className="review-build-id"> ／ ビルド元：{__APP_BUILD_SHA__ || '開発・識別子なし'}</span></p>}
    <header className="header"><div className="header-inner">
      <div className="brand"><img src="/icon-192.png" alt="" width="42" height="42" /><h1>{settings.title || '新生活ノート'}</h1></div>
      <div className="header-actions">
        <span className={canWrite ? 'sync synced' : 'sync'} role="status">{busy ? '保存中' : demo ? 'デモ' : canWrite ? '同期済み' : online ? '再接続中' : 'オフライン'}</span>
        {demo&&!parityDemo&&concept&&<button type="button" className="settings-button review-theme-toggle" disabled={busy} onClick={toggleReviewTheme} aria-label={darkReview?'ライト配色に切替':'ダーク配色に切替'}>{darkReview?'明':'暗'}</button>}
        <button ref={settingsTrigger} className={'settings-button'+(livePortal?' live-settings-button':'')} disabled={busy} onClick={() => select('settings')} aria-label="設定・バックアップ" aria-current={fixedStandardNav?(screen==='settings'?'page':screen==='feedback'?'location':undefined):undefined}>{livePortal?'⚙ 設定':'⚙'}</button>
      </div>
    </div></header>
    <main className={'content'+(compactCards&&tab==='home'?' compact-home-content':'')+(compactScreens?' compact-screens-demo':'')+(normalDailyHome&&tab!=='home'?' compact-screens-live':'')}>
      {updateAvailable&&<section className="app-update-note" aria-label="アプリの更新"><p>新しいバージョンがあります。</p><button type="button" className="button secondary" disabled={!updateSafe} onClick={()=>void updateNow()}>{updating?'更新中…':updateAction.label}</button>{!updateSafe&&!updating&&<p className="muted">編集を保存してホームに戻り、同期完了後に更新してください。</p>}{updateError&&<p role="alert">{updateError.message}</p>}</section>}
      {!canWrite && <p className="offline-note" role="status">最後に同期した内容を表示しています。編集・保存は通信の再開後にできます。</p>}
      {error && !editor && !deleteRow && <p className="alert" role="alert">{error}</p>}
      {bulkNotice&&<p role="status">{bulkNotice}</p>}
      {editorNotice&&<p role="status">{editorNotice}</p>}
      {trashReceipt&&<section ref={trashReceiptRef} tabIndex={-1} className="data-card" aria-label="直前のゴミ箱移動"><p role="status">「{trashReceipt.name}」（{trashReceipt.label}）をゴミ箱へ移動しました。{trashUndoStale?'記録が更新されたため直前の操作は取り消せません。設定のゴミ箱から復元してください。':demo?'直後ならここで取り消せます。それ以外は再読み込みで初期状態に戻ります。':'直後ならここで取り消せます。それ以外は設定のゴミ箱から復元できます。'}</p><div className="row"><button type="button" className="button secondary" disabled={busy||!canWrite||!trashUndoReady} onClick={()=>void undoTrash()}>元に戻す</button><button type="button" className="button secondary" onClick={()=>setTrashReceipt(null)}>閉じる</button></div></section>}
      {bulkTrashReceipt&&bulkTrashPlan&&<section ref={bulkTrashReceiptRef} tabIndex={-1} className="data-card" aria-label="直前の一括ゴミ箱移動"><p role="status">直前の一括移動（{bulkTrashReceipt.length}件）はここでまとめて取り消せます。{bulkTrashPlan.stale?bulkTrashPlan.stale+'件は記録が更新されたため取り消せません。'+(bulkTrashPlan.ready?'残り'+bulkTrashPlan.ready+'件だけ戻せます。':'設定のゴミ箱から復元してください。'):demo?'それ以外は再読み込みで初期状態に戻ります。':'それ以外は設定のゴミ箱から復元できます。'}</p><div className="row"><button type="button" className="button secondary" disabled={busy||!canWrite||!bulkTrashPlan.ready} onClick={()=>void undoBulkTrash()}>元に戻す</button><button type="button" className="button secondary" onClick={()=>setBulkTrashReceipt(null)}>閉じる</button></div></section>}
      {kind==='settings'&&retiredNotice&&<p role="status">{retiredNotice}</p>}
      {kind==='items'&&purchaseReceipt&&<section ref={purchaseReceiptRef} tabIndex={-1} className="data-card" aria-label="購入状態の変更結果"><p role="status">「{purchaseReceipt.name}」を保存しました。{purchaseReceipt.moved?purchaseGroupLabels[purchaseReceipt.group]+'の一覧に移動しました。':'表示状態：'+purchaseGroupLabels[purchaseReceipt.group]+'。'}{purchaseReceipt.skippedActual>0?'実額 '+purchaseReceipt.skippedActual.toLocaleString('ja-JP')+'円は購入予算・実額合計に計上されません。購入済みの記録なら「変更を取り消す」で戻してください。':''}{purchaseUndoStale?'記録が更新されたため取り消せません。':''}</p><div className="row"><button type="button" className="button secondary" disabled={busy||!purchaseCurrent} onClick={()=>{patchList('items',{status:purchaseDisplayGroup(purchaseCurrent.data),search:purchaseCurrent.data.name,group:'',purposeFilter:'',page:0,layout:'flat'});window.scrollTo(0,0)}}>変更した品目を見る</button><button type="button" className="button secondary" disabled={busy||!canWrite||!purchaseUndoReady} onClick={()=>void undoPurchaseChange()}>変更を取り消す</button><button type="button" className="button secondary" onClick={()=>setPurchaseReceipt(null)}>閉じる</button></div></section>}
      {!bulkOpen&&bulkSavedItems.length>0&&<section className="data-card" aria-label="画像・手入力の登録結果">
        <h2>登録した品目</h2>
        <p role="status">{bulkSavedItems.length}品目に反映しました。保存時点の分類・購入対象を表示しています。</p>
        {bulkSavedItems.map(item=>{
          const row=visible.find(row=>row.kind==='items'&&row.data.id===item.id);
          return <div className="record" key={item.id}><strong>{item.name}</strong>
            <p className="muted">{item.created?'新規登録':'既存品目に反映'}／{item.category}／{item.planned?'購入対象':'予算対象外'}</p>
            <button type="button" className="button secondary" disabled={!row||busy} onClick={()=>edit('items',row)}>「{item.name}」を確認</button>
            {!row&&<p className="muted">品目を確認できるまで同期をお待ちください。</p>}
          </div>;
        })}
        <button type="button" className="button secondary" onClick={()=>setBulkSavedItems([])}>登録結果を閉じる</button>
      </section>}
      {(kind==='items'||compactCards)&&savedItem&&<section className="data-card" aria-label="品目の登録結果"><p role="status">「{savedItem.name}」を{demo?'デモ':'共有ノート'}に登録しました。{savedItem.landed?'登録した品目名で一覧を表示しています。':'現在の絞り込み条件は保持しています。'}</p><p className="muted">登録先：買い物／{savedItem.category}／{savedItem.planned?'購入対象':'予算対象外'}（保存時点）</p><div className="row"><button type="button" className="button secondary" disabled={!savedItemRow||busy} onClick={()=>edit('items',savedItemRow)}>登録した品目を編集</button><button type="button" className="button secondary" onClick={()=>setSavedItem(null)}>登録結果を閉じる</button></div></section>}
      {tab==='other'&&!concept&&<OtherNav section={other} select={select} rows={visible} disabled={busy}/>}
      {(livePortal||demo&&portal)&&kind==='settings'&&<button type="button" className="button secondary" disabled={busy} onClick={returnSettings}>‹ {settingsReturnLabel}に戻る</button>}
      {concept&&kind==='measurements'&&housingMeasurementOrigin.current&&<button className="button secondary" disabled={busy} onClick={()=>select('other','housing-return')}>‹ 住まいに戻る</button>}
      {concept&&!(kind==='measurements'&&housingMeasurementOrigin.current)&&tab==='other'&&!['menu','actions','money'].includes(other)&&!((livePortal||demo&&portal)&&other==='settings')&&<button className="button secondary" disabled={busy} onClick={()=>select((other==='network'&&listViews.network?.status==='done')?'other':['tasks','measurements','delivery','questions','network','preparation'].includes(other)?'actions':other==='feedback'?'settings':'other')}>‹ {(other==='network'&&listViews.network?.status==='done')?(livePortal&&!splitHomeReview?'メモ':'暮らし'):['tasks','measurements','delivery','questions','network','preparation'].includes(other)?(livePortal?'ToDo':'やること'):other==='feedback'?'設定':(livePortal&&!splitHomeReview?'メモ':'暮らし')}に戻る</button>}
      {compactCards&&kind==='items'&&!(livePortal&&listViews.items?.status==='wishlist')&&(livePortal?<section className="data-card" aria-label="購入予算の概要"><h2>購入予算</h2><PurchaseBudgetOverview rows={visible}/><button className="button secondary" onClick={()=>select('money')}>{(fixedStandardNav||normalDailyHome||demo&&unifiedLivingDemo&&reviewParams.get('living-taxonomy')==='compare'&&reviewParams.get('living-purchase')==='grouped')?'購入予算の内訳を見る ›':'分類別の内訳を見る ›'}</button></section>:<button className="button secondary" onClick={()=>select('money')}>購入予算・生活固定費を見る ›</button>)}
      {cards&&!livePortal&&kind==='menu'&&<div className="concept-home concept-portal portal-dashboard"><PortalCategories liveUid={livePortal?uid:null} rows={visible} meta={settings} open={(next,row,filter,trigger)=>{if(row)viewRecord(next,row,filter,trigger);else select(next,filter,true)}} onDate={editMoveDate} disabled={busy||!canWrite} dashboard showAll/><button className="concept-line" onClick={()=>select('money')}>購入予算・生活固定費を見る ›</button></div>}
      
      {livePortal&&kind==='menu'&&!splitHomeReview&&<LiveFeatureDirectory value={liveNav} open={openLiveFeature} disabled={busy} canWrite={canWrite}/>}
      {concept&&kind==='menu'&&<ConceptDirectory sharedCatalog={sharedPurposeEnabled?purposeCatalog:null} notebookDemo={Boolean(notebookStore)} initialHousingOpen={reopenHousing} initialContractsOpen={directoryEntry==='contracts'} standardDemo={standardDemo} normalDailyHome={normalDailyHome} focusHeading={directoryFocus===true} focusAi={directoryFocus==='ai'} splitHome={splitHomeReview} unifiedLivingDemo={unifiedLivingDemo} openRecord={()=>openLiveFeature('quick-add')} hiddenNavigation={splitHomeReview&&livePortal&&!fixedStandardNav&&!unifiedLivingDemo?<LiveFeatureDirectory value={liveNav} open={openLiveFeature} disabled={busy} canWrite={canWrite}/>:null} live={livePortal} liveUid={livePortal?uid:null} reviewDemo={demo} rows={visible} meta={settings} stage={conceptStage} query={listViews.conceptDirectory?.query??''} setQuery={query=>patchList('conceptDirectory',{query})} open={(next,row,filter,trigger)=>{if(row)viewRecord(next,row,filter,trigger);else select(next,filter,true)}} disabled={busy||!canWrite} add={addConcept}/>}
      {concept&&livePortal&&kind==='chores'&&<button type="button" className="button secondary" onClick={returnChores}>‹ {choresReturnLabel}に戻る</button>}
      {concept&&['items','guides','chores'].includes(tab)&&!(livePortal&&kind==='chores')&&<button className="button secondary" onClick={()=>select(livePortal?(tab==='guides'&&listViews.guides?.status==='guide-cost'?(guidesCostOrigin.current==='menu'?'other':guidesCostOrigin.current):tab==='guides'?'other':'home'):tab==='chores'?'actions':tab==='guides'&&listViews.guides?.status==='guide-cost'?'money':'other')}>‹ {livePortal?(tab==='guides'&&listViews.guides?.status==='guide-cost'?(guidesCostOrigin.current==='menu'?(splitHomeReview?'暮らし':'メモ'):guidesCostOrigin.current==='money'?'お金':'ホーム'):tab==='guides'?(splitHomeReview?'暮らし':'メモ'):'ホーム'):tab==='chores'?'やること':tab==='guides'&&listViews.guides?.status==='guide-cost'?'お金':'暮らし'}{livePortal&&tab==='items'?'へ':'に戻る'}</button>}
      {!(concept&&['home','menu'].includes(kind))&&['home','contacts','items','tasks','measurements','delivery','guides','menu'].includes(kind)&&<div className="bulk-entry"><button className="button secondary" disabled={!canWrite||busy} onClick={()=>{setBulkNotice('');setBulkSavedItems([]);setBulkOpen(true)}}>画像からまとめて登録</button></div>}
      {tab === 'home' ? (concept?<ConceptHome notebookCounts={notebookStore?notebookCounts:null} standardDemo={standardDemo} normalDailyHome={normalDailyHome} purposeDemo={purposeDemo} purposeAssignments={purposeAssignments} splitHome={splitHomeReview} liveUid={livePortal?uid:null} reviewDemo={demo} portal={portal} stage={conceptStage} setStage={setConceptStage} rows={visible} meta={settings} disabled={busy||!canWrite} open={(next,row,filter,trigger)=>{if(row)viewRecord(next,row,filter,trigger);else select(next,filter,true)}} onImage={()=>{if(select('items')){setBulkNotice('');setBulkSavedItems([]);setBulkOpen(true)}}} onManual={()=>{if(select('items'))edit('items')}} onDate={editMoveDate} add={addConcept}/>:<Home order={layout.home} visible={visible} meta={settings} settings={() => edit('meta', meta)} open={(next, row, filter) => {
        if(select(next,filter)&&row)edit(next,row);
      }} />) : concept&&kind==='actions'?<ConceptActions sharedCatalog={sharedPurposeEnabled?purposeCatalog:null} purposeControls={purposeControls} separateChores={normalDailyHome||standardDemo} compact={compactScreens} purposeDemo={purposeDemo} purposeAssignments={purposeAssignments} setPurpose={setPurpose} landing={actionLanding} consumeLanding={consumeActionLanding} live={livePortal} cards={cards} rows={visible} meta={settings} view={listViews.actions??{}} patch={patch=>patchList('actions',patch)} add={addConcept} quickTask={async (title,purposeId,extra={})=>{if(purposeId&&(!sharedPurposeEnabled||!purposeCatalog?.some(p=>p.id===purposeId)))return null;const id=crypto.randomUUID();return await save({kind:'tasks',data:{id,title,dailyTask:true,status:'未着手',completed:false,...(extra.url?{url:extra.url}:{}),...(extra.detail?{detail:extra.detail}:{}),...(purposeId?{purposeId}:{})}},0)?id:null}} toggleTask={(row,value)=>['tasks','measurements','questions'].includes(row.kind)&&!(row.kind==='questions'&&row.data.to===feedbackMarker)?save({...row,data:{...row.data,...(row.kind==='tasks'?taskProgressPatch(row.data,'completed',value):{checked:value})}},row.revision):false} restoreTask={(current,before)=>current.key===before.key&&current.kind===before.kind&&['tasks','measurements','questions'].includes(current.kind)&&!current.deleted&&current.revision===before.revision+1&&(current.kind==='tasks'?current.data.completed===true:current.data.checked===true)?save({...current,data:before.data},current.revision):false} snoozeTask={(row,patch)=>['tasks','delivery'].includes(row.kind)&&!row.deleted?save({...row,data:{...row.data,...patch}},row.revision):false} restoreSnooze={(current,before)=>current.key===before.key&&current.kind===before.kind&&['tasks','delivery'].includes(current.kind)&&!current.deleted&&current.revision===before.revision+1?save({...current,data:before.data},current.revision):false} disabled={busy||!canWrite} open={(next,row,filter,trigger)=>{if(row)viewRecord(next,row,filter,trigger);else select(next,filter,true)}}/> : concept&&kind==='money'?<ConceptMoney live={livePortal} sharedCatalog={sharedPurposeEnabled?purposeCatalog:null} purposeControls={purposeControls} purposeBudgetDemo={Boolean(demo&&livePortal&&splitHomeReview&&reviewParams.get('purchase-purpose')==='compare')} rows={visible} meta={settings} open={(next,row,filter,trigger)=>{if(row)viewRecord(next,row,filter,trigger);else select(next,filter,true)}}/> : kind === 'menu' ? null : kind==='notebook'&&notebookStore?(demo?<NotebookReview store={notebookStore} attention={notebookAttention} leaveGuard={ledgerLeaveGuard} disabled={busy} onToDo={notebookToDo}/>:<SharedNotebook store={notebookStore} uid={uid} leaveGuard={ledgerLeaveGuard} disabled={busy} onToDo={notebookToDo}/>) : kind === 'settings'
        ? <>{!demo&&<PushSettings firebase={firebase} uid={uid} disabled={busy}/>}{livePortal&&<section className="section" aria-label="画面の表示設定"><h2>画面の表示設定</h2><button type="button" className="button secondary" disabled={busy} onClick={changeTheme}>{darkTheme?'ライトモードにする':'ダークモードにする'}</button>{!demo&&<><p className="muted">現在：{liveTheme==='system'?'端末の設定に合わせる':liveTheme==='dark'?'ダーク（手動）':'ライト（手動）'}</p>{liveTheme!=='system'&&<button type="button" className="button secondary" disabled={busy} onClick={()=>saveTheme('system')}>端末の設定に合わせる</button>}</>}{themeNotice&&<p role="status">{themeNotice}</p>}{!demo&&splitHomeReview&&<div className="data-card"><h3>ホームの表示</h3><p className="muted">現在：{normalDailyHome?'標準ホーム':'前のホーム'}。この端末だけの設定です。記録は削除されません。{normalDailyHome&&<> 天気の地域と表示路線はホームから変更できます。運行状況は都営地下鉄・日暮里・舎人ライナー・東京メトロ全線・京王新線・小田急小田原線を自動取得し、他の路線は公式運行情報へのリンクで確認できます。</>}</p><button type="button" className="button secondary" disabled={busy} onClick={switchDailyHome}>{normalDailyHome?'前のホームに戻す':'標準ホームにする'}</button>{dailyHomeNotice&&<p role="status">{dailyHomeNotice}</p>}</div>}{!demo&&splitHomeReview&&<LivingModeSettings key={uid+':'+normalDailyHome} liveUid={uid} allowGrouped={normalDailyHome} disabled={busy}/>}{normalDailyHome||standardDemo?<p className="muted">暮らしの近道はホームの「編集」から変更できます。</p>:<div className={'concept-portal portal-neutral'}><PortalLayoutSettings liveUid={uid} splitHome={splitHomeReview}/></div>}</section>}{concept?<>{livePortal?(fixedStandardNav?<p className="muted">標準画面の下部タブはホーム・暮らし・ToDo・記録の4つです。従来の表示設定は保持しています。</p>:<LiveNavSettings unifiedLivingDemo={unifiedLivingDemo} splitHome={splitHomeReview} value={liveNav} apply={applyLiveNav} notice={liveNavNotice} disabled={busy}/>):<p className="muted">比較試作ではナビゲーションを固定しています。</p>}<button className="button secondary" ref={feedbackTrigger} onClick={()=>select('feedback')}>アプリ改善要望</button></>:<LayoutSettings layout={layout} apply={applyLayout} notice={layoutNotice}/>}{(livePortal||!demo)&&<RetiredRecords rows={view.rows} enabled={canWrite&&!busy} busy={busy} saveBatch={saveBatch} demo={demo}/>}{demo?<section className="section"><h2>レビュー用デモ</h2><p>本番には接続していません。バックアップの入出力・家計簿連携は利用できません。</p>{parityDemo&&<details className="data-card"><summary>ホームの配色・構成を比較する</summary><p className="muted">「ホームの画面構成」はログイン後の設定で変更できます。ここでは別タブで比較できます。今のデモの入力や本番の設定は変わりません。</p><div className="concept-add-grid">{[['sage','C セージ'],['layered','複数色']].flatMap(([palette,label])=>['light','dark'].map(theme=><a key={palette+theme} className="button secondary" href={'?demo=1&ui=live&home-layout=split&home-variant=daily&daily-palette='+palette+'&theme='+theme} target="_blank" rel="noopener noreferrer">{label}・{theme==='dark'?'ダーク':'ライト'}（別タブ）</a>))}<a className="button secondary" href="?demo=1&ui=live" target="_blank" rel="noopener noreferrer">機能一覧付きホーム（別タブ）</a><a className="button secondary" href="?demo=1&ui=legacy" target="_blank" rel="noopener noreferrer">従来の画面（別タブ）</a></div></details>}{parityDemo&&<button className="button secondary" onClick={()=>edit('meta',meta)}>入居日を設定・編集</button>}<button type="button" className="button secondary" onClick={()=>location.reload()}>{parityDemo?'架空の記録を初期状態に戻す':'架空データを初期状態に戻す'}</button>{parityDemo&&<p className="muted">表示設定はこの端末に残ります。</p>}<button type="button" className="button secondary" onClick={logout}>デモを終了</button></section>:<Settings homeMode={homeMode} homeModeNotice={homeModeNotice} switchHomeMode={switchHomeMode} homeModeBlocked={Boolean(editor||deleteRow||bulkOpen||quickAdd)} online={canWrite && !busy} busy={busy} saveBatch={saveBatch} store={store} rows={view.rows} editMeta={() => edit('meta', meta)} actor={uid} logout={logout}
          restore={(row) => saveBatch([{record:{...row,deleted:false},revision:row.revision}])} />}<section className="section" aria-label="アプリ情報"><h2>アプリ情報</h2><p className="muted">ビルド元：{__APP_BUILD_SHA__ || '開発・識別子なし'}<br/><small>アセット識別子：{appBuildLabel(document.querySelector('script[type="module"][src]')?.getAttribute('src'))}</small></p></section></>
        : kind === 'preparation' ? <Preparation saveBatch={saveBatch} demo={demo} live={livePortal} rows={visible} meta={settings} view={listViews.preparation} patchView={patch=>patchList('preparation',patch)} open={select} add={(kind,draft)=>edit(kind,undefined,false,draft)} inspect={(row,trigger)=>viewRecord(row.kind,row,undefined,trigger)} edit={(row,trigger)=>row.kind==='measurements'?viewRecord(row.kind,row,'edit-measurement',trigger):edit(row.kind,row)} remove={row=>{setError('');setDeleteRow(row)}} change={(row,patch)=>save({...row,data:{...row.data,...patch}},row.revision)} enabled={canWrite&&!busy} busy={busy}/>
        : kind === 'floorplan' ? <Floorplan store={store} canWrite={canWrite && !busy} save={save} />
          : kind === 'counters' ? <Counters rows={visible.filter(row=>row.kind==='counters')} today={todayIn(settings.timezone)} actor={uid} save={save} remove={row=>{setError('');setDeleteRow(row)}} enabled={canWrite&&!busy} busy={busy}/>
          : kind === 'chores' ? <Chores headingRef={choresHeading} demo={demo} saveBatch={saveBatch} filter={listViews.chores?.filter??'all'} setFilter={filter=>patchList('chores',{filter})} assignee={listViews.chores?.assignee??''} setAssignee={assignee=>patchList('chores',{assignee})} rows={visible.filter(row=>row.kind==='chores')} purchaseRows={visible.filter(row=>row.kind==='items')} today={todayIn(settings.timezone)} actor={uid} enabled={canWrite&&!busy} busy={busy} save={save} remove={row=>{setError('');setDeleteRow(row)}} removeWithUndo={trashWithUndo}/>
          : kind === 'feedback' ? <Feedback rows={visible.filter(row=>row.kind==='questions' && row.data.to===feedbackMarker)} enabled={canWrite && !busy} actor={uid}
            edit={row=>edit('questions',row,true)} add={()=>edit('questions',undefined,true)} change={(row,patch)=>save({...row,data:{...row.data,...patch}},row.revision)}/>
          : <List key={kind} sharedCatalog={sharedPurposeEnabled?purposeCatalog:null} headingRef={kind==='contacts'?contactHeading:undefined} dismissReceipt={()=>setSavedItem(null)} landedItem={savedItem?.landed&&kind==='items'?savedItem:null} demo={demo} live={livePortal} sharedCosts={!demo&&sharedCostsEnabled&&kind==='guides'?<SharedFixedCosts leaveGuard={ledgerLeaveGuard} connect={options=>connectSharedFixedCosts({...options,idToken:firebase.takeLedgerCredential(uid)})} beginRedirect={()=>firebase.beginLedgerRedirect(uid)} resumeRedirect={ledgerResume} onResume={onLedgerResume} email={user.email} rows={listRows} enabled={canWrite&&!busy} readOnly={sharedCostsReadOnly} saveLinks={sharedCostsReadOnly?undefined:saveBatch}/>:null} saveBatch={saveBatch} saveCategoryLayout={next=>save({kind:'meta',data:{settings:{...meta?.data.settings,[categoryLayoutKey]:next[categoryLayoutKey]},extras:meta?.data.extras??{}}},meta?.revision??0)} purchaseReview={!demo&&kind==='items'&&listViews.items?.status!=='wishlist'?<PurchaseReview rows={view.rows} enabled={canWrite&&!busy} busy={busy} saveBatch={saveBatch}/>:null} view={listViews[kind]??{}} patchView={patch=>patchList(kind,patch)} kind={kind} rows={listRows} meta={settings} enabled={canWrite && !busy} today={todayIn(settings.timezone)} openContracts={livePortal?()=>select('other','entry:contracts'):null}
            inspect={(row,trigger)=>viewRecord(kind,row,concept&&kind==='guides'?listViews.guides?.status:undefined,trigger)} edit={(row,trigger) => kind==='measurements'?viewRecord(kind,row,'edit-measurement',trigger):concept&&kind==='guides'?viewRecord(kind,row,listViews.guides?.status,trigger):edit(kind,row)} add={(draft) => edit(kind, undefined, false,livePortal&&kind==='items'&&listViews.items?.status==='wishlist'?wishlistDraft(draft):draft,{memoOnly:concept&&kind==='guides'&&listViews.guides?.status==='guide-memo'})}
            onDelete={(row) => { setError(''); setDeleteRow(row); }}
            change={(row, patch) => savePurchaseChange(row,{ ...row, data: { ...row.data, ...patch } }, row.revision)} />}
    </main>
    <nav ref={navRef} className={'bottom-nav'+(compactCards&&(livePortal||new URLSearchParams(location.search).get('palette')==='neutral')?' portal-neutral-nav':'')+(livePortal&&liveTabs.length>4?' live-custom-nav':'')+(fixedStandardNav?' standard-current-nav':'')} aria-label="主な画面"><div style={concept?{gridTemplateColumns:'repeat('+navTabs.length+', minmax('+(livePortal&&liveTabs.length>4?'88px':'0')+', 1fr))',...(livePortal&&liveTabs.length>4?{minWidth:navTabs.length*88+'px'}:{})}:undefined}>
      {(navTabs??layout.tabs.map(id=>tabs.find(([key])=>key===id))).map(([key, icon, label]) => <button key={key} className={livePortal&&key==='quick-add'?'live-quick-add':undefined} aria-haspopup={livePortal&&key==='quick-add'?'dialog':undefined} aria-expanded={livePortal&&key==='quick-add'?quickAdd:undefined} aria-current={(concept?(livePortal?currentNav:cards&&conceptActiveTab(screen,listViews.guides?.status,listViews.network?.status)==='money'?'other':conceptActiveTab(screen,listViews.guides?.status,listViews.network?.status))===key:tab===key) ? 'page' : undefined} disabled={busy} onClick={() => {
        if(key==='quick-add'){if(!busy&&!writing.current&&canWrite&&canLeaveLedger())openQuickAdd();return;}
        // Re-selecting the current root tab is a scroll action, not a new list
        // selection. Keep filters, saved notices and unsaved in-screen state.
        if ((key==='other'?'menu':key)===screen&&!(livePortal&&key==='guides'&&listViews.guides?.status!=='guide-cost')) {
          if(!busy&&!writing.current)window.scrollTo(0,0);
          return;
        }
        if(livePortal)openLiveFeature(key);else select(key);
      }}>
        <span aria-hidden="true" className={livePortal&&key==='quick-add'?'nav-add-badge':undefined}>{icon}</span>{label}
      </button>)}
    </div></nav>
    {quickAdd&&demo&&parityDemo&&reviewParams.get("quick-create")==="1"?<QuickCreateReview disabled={busy||!canWrite} busy={busy} close={()=>setQuickAdd(false)} save={async record=>{if(await save(record,0)){setQuickAdd(false);setEditorNotice("「"+(record.data.title??record.data.name)+"」をデモに保存しました。");return true}return false}}/>:quickAdd&&<Modal title="何を記録しますか？" close={dismissQuickAdd} busy={busy}>
      <div className="portal-quick-add">
        {livePortal?<><section aria-label="主な記録" className="quick-record-icons"><div className="portal-quick-grid">{[["image","画像からまとめて登録","画像"],["items","購入品を登録","購入品"],["free-task","ToDoを登録","ToDo"],["memo-guide","メモを登録","メモ"]].map(([key,label,short])=><button key={key} type="button" aria-label={label} disabled={busy||!canWrite} onClick={()=>{setQuickAdd(false);if(key==='image'){if(compactCards){setBulkOriginMode(kind==='items'?'items':'auto');setBulkNotice('');setBulkSavedItems([]);setBulkOpen(true)}else if(select('items')){setBulkNotice('');setBulkSavedItems([]);setBulkOpen(true)}}else addConcept(key)}}><QuickRecordIcon kind={key}/><strong>{short}</strong></button>)}</div></section><details className="quick-add-more quick-record-icons"><summary>その他の記録</summary><div className="portal-quick-grid">{[["measurements","採寸を登録","採寸"],["questions","確認事項を登録","確認事項"],["contacts","連絡先を登録","連絡先"],["guides","生活メモを登録（契約・設備）","生活メモ"]].map(([key,label,short])=><button key={key} type="button" aria-label={label} disabled={busy||!canWrite} onClick={()=>{setQuickAdd(false);if(key==='image'){if(compactCards){setBulkOriginMode(kind==='items'?'items':'auto');setBulkNotice('');setBulkSavedItems([]);setBulkOpen(true)}else if(select('items')){setBulkNotice('');setBulkSavedItems([]);setBulkOpen(true)}}else addConcept(key)}}><QuickRecordIcon kind={key}/><span className="quick-record-label">{short}</span></button>)}</div></details><button type="button" className="button secondary quick-record-manage" disabled={busy||!canWrite} onClick={()=>{setQuickAdd(false);addConcept('chores')}}><QuickRecordIcon kind="chores"/>家事（掃除・消耗品）を開く</button><button type="button" className="button secondary quick-record-manage" disabled={busy||!canWrite} onClick={()=>{if(select('counters'))setQuickAdd(false)}}>回数を記録する（ワンタップ）</button></>:<>        <p className="muted">写真・買い物・手続き・暮らしの情報を記録できます。</p>
        {[
          ['画像から記録',[['image','画像からまとめて登録','スクショ・値札などから候補を抽出']]],
          ['買い物・準備',[['items','購入品を登録','商品・価格・購入候補'],['tasks','手続きを登録','手続き・期限'],...(livePortal?[['free-task','ToDoを登録','自由な分類・期限']]:[]),['delivery','配送予定を登録','受取日・配送品'],['measurements','採寸を登録','家具・家電の設置寸法']]],
          ['暮らしの情報',[['questions','確認事項を登録','確認したいこと・メモ'],['guides','契約・設備メモを登録','契約先・固定費・参照情報'],['contacts','連絡先を登録','窓口・連絡方法'],['chores','家事（掃除・消耗品）を開く','掃除・ごみ出し・消耗品の実施履歴へ']]]
        ].map(([group,entries])=><section key={group} aria-label={group}><h3>{group}</h3><div className="portal-quick-grid">{entries.map(([key,label,description])=><button key={key} type="button" aria-label={label} disabled={busy||!canWrite} onClick={()=>{setQuickAdd(false);if(key==='image'){if(compactCards){setBulkOriginMode(kind==='items'?'items':'auto');setBulkNotice('');setBulkSavedItems([]);setBulkOpen(true)}else if(select('items')){setBulkNotice('');setBulkSavedItems([]);setBulkOpen(true)}}else addConcept(key)}}><strong>{label}</strong><small>{description}</small></button>)}</div></section>)}</>}
        {notebookStore&&<button type="button" className="button secondary quick-record-manage" disabled={busy||!canWrite} onClick={()=>{if(select('notebook'))setQuickAdd(false)}}>連絡帳に記録する</button>}
      </div>
    </Modal>}
    {bulkOpen&&<BulkScreenshot hideRetired={livePortal} initialMode={bulkOriginMode??(kind==='items'?'items':'auto')} rows={view.rows} itemCategories={categoryEntries('items',visible,settings).map(e=>e.name)} enabled={canWrite&&!busy} busy={busy} saveBatch={saveBatch} onSavedItems={rememberBulkItems} close={message=>{setBulkOpen(false);setBulkOriginMode(null);if(message)setBulkNotice(message);if(!bulkOriginMode||message)window.scrollTo(0,0)}}/>}
    {editor && <Editor key={editor.kind+'-'+(editor.row?.data?.id??'new')+'-'+(editor.draft?'draft':'')} {...editor} onDuplicate={(kind,row)=>edit(kind,undefined,false,duplicateDraft(kind,row.data),{memoOnly:editor.memoOnly})} existingTitles={tables[editor.kind]?visible.filter(r=>r.kind===editor.kind).map(r=>({id:r.data.id,title:r.data[tables[editor.kind].title]})):[]} contractEnabled={normalDailyHome||standardDemo} contractItems={visible.filter(r=>r.kind==='items')} purposeEnabled={sharedPurposeEnabled} noteSettings={settings} relativeDeadlineOffsets={editor.kind==='meta'?visible.filter(r=>['tasks','delivery'].includes(r.kind)&&!listComplete(r.kind,r.data)&&!validDay(r.kind==='delivery'?r.data.date:r.data.due)&&Number.isInteger(r.data.dueOffsetDays)).map(r=>r.data.dueOffsetDays):[]} live={livePortal} reviewDemo={demo} stale={editorStale} categories={categoryKinds.includes(editor.kind)?categoryEntries(editor.kind,visible,settings).map(e=>e.name).filter(n=>n!=='未分類'):[]} measurements={visible.filter(row=>row.kind==='measurements')} stores={stores} actor={uid} online={canWrite} busy={busy} error={error} close={closeEditor} remove={async row=>{if(await trashWithUndo(row))closeEditor()}}
      save={async (record, revision) => { if (await savePurchaseChange(editor.row,record, revision)) {closeEditor();if(livePortal&&editor.row&&canClassifyTodo(record)&&todoClassification(editor.row)!==todoClassification(record)){const target=todoClassification(record);if(kind==='actions')patchList('actions',{period:(record.kind==='tasks'?record.data.completed:record.data.checked)?'completed':'all',kind:target,category:''});if(kind==='preparation')patchList('preparation',{kind:'',page:0});setEditorNotice('「'+record.data.title+'」の分類を「'+todoClassificationLabel(record)+'」に変更しました。')}else if(record.kind==='tasks')setEditorNotice('「'+record.data.title+'」を保存しました。'+(record.data.completed?'完了済み':'未完了')+'です。');else if(record.kind==='guides'&&editor.memoOnly&&!editor.row)setEditorNotice('「'+record.data.title+'」を保存しました。メモ・リンクから確認できます。');if(record.kind==='items'&&!editor.row&&(kind==='items'||compactCards)){const landed=livePortal&&kind!=='items'&&select('items');if(landed){patchList('items',{search:record.data.name,group:'',status:'',purposeFilter:'',page:0,layout:'flat'});pendingScroll.current=0;}setSavedItem({id:record.data.id,name:record.data.name,category:categoryName('items',record.data,settings),planned:includesPurchase(record.data),landed});window.scrollTo(0,0)}} }} />}
    {updating&&<Modal title="アプリを更新中" busy close={()=>{}}><p role="status">新しいバージョンへの切替を確認しています。</p></Modal>}
    {deleteRow && <Modal title="項目をゴミ箱へ移動" close={closeDelete} busy={busy}>
      <p>「{deleteRow.data[tables[deleteRow.kind].title]||'無題'}」（{todoClassificationLabel(deleteRow)??tables[deleteRow.kind].label}）をゴミ箱へ移動します。</p>
      <p>{demo?'移動した直後はこの画面で取り消せます。それ以外は再読み込みで架空データ全体が初期状態に戻ります。':'移動した直後はこの画面で取り消せます。それ以外は設定画面のゴミ箱から復元できます。'}</p>
      {error && <p className="alert" role="alert">{error}</p>}
      <div className="dialog-foot"><button className="button text-danger" disabled={busy || !canWrite} onClick={async () => {
        if (await trashWithUndo(deleteRow)) closeDelete();
      }}>ゴミ箱へ移動</button></div>
    </Modal>}
  </>;
}

function App() {
  const [user, setUser] = useState(undefined);
  const [ledgerResumeUid,setLedgerResumeUid]=useState(null);
  const [working, setWorking] = useState(false);
  const [loggingOut, setLoggingOut] = useState(false);
  const [error, setError] = useState('');
  const online = useNetwork();
  const [updateAvailable,setUpdateAvailable]=useState(false);
  useEffect(()=>{
    if(import.meta.env.PROD&&'serviceWorker' in navigator)return watchAppUpdates(navigator.serviceWorker,()=>setUpdateAvailable(true));
  },[]);
  useEffect(() => {
    if (firebase.issue) return;
    firebase.redirectResult().then(uid=>{if(uid)setLedgerResumeUid(uid)}).catch((issue) => setError(issue?.code?.startsWith('ledger/')?'家計簿のGoogle再認証が完了しませんでした。生活情報から再接続してください。':errorMessage(issue)));
    return firebase.subscribeAuth(setUser);
  }, []);
  async function login(redirect) {
    setWorking(true);
    setError('');
    try {
      await firebase.login(redirect);
    } catch (issue) {
      setError(errorMessage(issue));
    } finally {
      setWorking(false);
    }
  }
  async function logout() {
    if(loggingOut)return;
    // Auth may emit null before signOut resolves and the document reloads.
    // Do not expose a login action in that transient document.
    setLoggingOut(true);
    setError('');
    try {
      await firebase.logout();
      location.replace('/');
    } catch (issue) {
      setLoggingOut(false);
      setError(errorMessage(issue));
    }
  }
  if (loggingOut&&!user) {
    return <main className="gate"><h1>新生活ノート</h1><p role="status">ログアウト中…</p></main>;
  }
  if (firebase.issue || !user) {
    return <Gate error={firebase.issue || error} login={firebase.issue ? undefined : login} loading={!firebase.issue && user === undefined}
      online={online} working={working} />;
  }
  return <>
    {error && <p className="alert auth-error" role="alert">{error}</p>}
    <Notebook key={user.uid} user={user} logout={logout} online={online} updateAvailable={updateAvailable} ledgerResume={ledgerResumeUid===user.uid} onLedgerResume={()=>setLedgerResumeUid(null)} />
  </>;
}

const root = createRoot(document.getElementById('root'));
if (reviewDemo) {
  root.render(<Notebook reviewStore={createReviewStore(undefined,parityDemo||['plan','portal'].includes(new URLSearchParams(location.search).get('concept')),(parityDemo||['plan','portal'].includes(new URLSearchParams(location.search).get('concept')))&&new URLSearchParams(location.search).get('empty')==='1',parityDemo,undefined,standardDemo)} online={true} logout={()=>location.replace('/')} />);
} else {
  root.render(<App />);
}
