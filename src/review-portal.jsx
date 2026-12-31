import {ContractDeadlineList} from './contract-deadline-list.jsx';
import {useId,useLayoutEffect,useRef,useState} from 'react';
import {listMatchesStatus,purchaseOverview,todayIn} from './model.js';
import {preparationRows} from './preparation.js';
import {choreOverview,restockNeededRows} from './chores.js';
import {normalizeOrder,moveItem} from './layout-preferences.js';
import {normalizeLivingPreference,readLivingPreference,writeLivingPreference} from './living-layout-preference.js';
import {readGroupedLivingState,writeGroupedLivingState} from './living-grouped-preference.js';
import './review-portal.css';
import './living-layout-demo.css';
import {ReviewEventView} from './review-event-view.jsx';
import {Modal} from './editor.jsx';

// Demo-only category registry. Entry points are references, not new records or permissions.
export const categories=[
 {id:'housing',name:'住まい・引っ越し',icon:'⌂',color:'mint',target:'preparation',filter:'all-open'},
 {id:'goods',name:'家具・家電',icon:'▤',color:'blue',target:'items'},
 {id:'finance',name:'家計・資産',icon:'¥',color:'gold',href:'https://futarikakeibo-f281b.web.app/?demo=1&balance=1'},
 {id:'food',name:'献立・食材',icon:'♨',color:'orange',href:'https://meallife.web.app/?demo=1'},
 {id:'chores',name:'家事・消耗品',icon:'✓',color:'mint',target:'chores',filter:'all'},
 {id:'actions',name:'予定・やること',icon:'☷',color:'blue',target:'actions',filter:'all'},
 {id:'contracts',name:'契約・保険',icon:'▧',color:'gold',target:'guides',filter:'guide-memo'},
 {id:'wedding',name:'結婚準備',icon:'♡',color:'pink',planned:'手続き・費用・資料の目的別画面。個人・共用は記録単位で選択する予定です。'},
 {id:'health',name:'健康・運動',icon:'＋',color:'mint',planned:'個人用の健康・運動記録。栄養は献立アプリに既存機能があります。'},
 {id:'learning',name:'学習・資格',icon:'▣',color:'blue',planned:'学習計画・試験期限・進捗。本人用の記録を基本とする予定です。'},
 {id:'travel',name:'旅行・趣味',icon:'◇',color:'orange',planned:'期間限定の準備・費用・関連資料。'},
 {id:'family',name:'子育て・習い事',icon:'☆',color:'pink',planned:'提出・更新期限、契約、月謝。時刻付き予定はTimeTreeと分担する案です。'},
];
// Keep older comparison demos stable. Live home can expose every implemented shortcut.
export const liveCategories=[
 ...categories.map(c=>c.id==='actions'?{...c,name:'ToDo'}:c.id==='goods'?{...c,filter:'goods'}:c),
 {id:'wishlist',name:'ほしい物',icon:'♡',color:'pink',target:'items',filter:'wishlist',subtitle:'購入候補・比較・リンク'},
 {id:'budget',name:'購入予算',icon:'¥',color:'gold',target:'money',subtitle:'購入実額・残り仮予算'},
 {id:'fixed-cost',name:'固定費',icon:'¥',color:'gold',target:'guides',filter:'guide-cost',subtitle:'金額は家計簿・見積もりはこちら'},
 {id:'contacts',name:'連絡先',icon:'☎',color:'blue',target:'contacts',subtitle:'窓口・電話番号'},
 {id:'floorplan',name:'間取り',icon:'▤',color:'mint',target:'floorplan',subtitle:'間取り図を確認'},
 {id:'notebook',name:'連絡帳',icon:'▤',color:'mint',target:'notebook',subtitle:'2人のテーマ別連絡'},
 {id:'counters',name:'回数記録',icon:'＋',color:'mint',target:'counters',subtitle:'ワンタップで日付別に記録'},
];
const defaults=categories.slice(0,6).map(c=>c.id);
const storageKey='newlife-review-portal-layout-v1';
export function normalizePortalLayout(value,entries=categories){
 const keys=entries.map(c=>c.id),migrate=list=>Array.isArray(list)?list.map(k=>k==='restock'&&!keys.includes(k)?'chores':k==='delivery'&&!keys.includes(k)&&keys.includes('goods')?'goods':k):list,order=normalizeOrder(migrate(value?.order),entries.map(c=>[c.id,c.name]));
 const visible=Array.isArray(value?.visible)?[...new Set(migrate(value.visible).filter(k=>keys.includes(k)))]:defaults.filter(k=>keys.includes(k));
 return {order,visible,...(entries===liveCategories?{columns:value?.columns===2?2:3}:{})};
}
function read(key,entries=categories){try{return normalizePortalLayout(JSON.parse(localStorage.getItem(key)),entries)}catch{return normalizePortalLayout(null,entries)}}
const iconPaths={
 housing:'M3 10l9-7 9 7v10H4V10m5 10v-7h6v7',goods:'M4 4h16v16H4z M4 10h16 M10 4v6 M14 14h3',finance:'M4 6h16v12H4z M8 12h8 M12 9v6',food:'M4 3v7c0 3 5 3 5 0V3 M6.5 3v18 M15 3v11h5 M20 3v18',chores:'M8 13l3 3 6-7 M4 5h16v15H4z',actions:'M8 5h12 M8 12h12 M8 19h12 M4 5h.1 M4 12h.1 M4 19h.1',contracts:'M6 3h9l4 4v14H6z M14 3v5h5 M9 12h7 M9 16h7',wedding:'M12 20 4 12C-1 6 7 1 12 7c5-6 13-1 8 5z',health:'M12 3v18 M3 12h18',learning:'M3 5l9 2 9-2v14l-9 2-9-2z M12 7v14',travel:'M5 8h14v12H5z M9 8V4h6v4 M9 12v4 M15 12v4',family:'M12 3l2.7 5.5 6.3.9-4.5 4.4 1.1 6.2-5.6-2.9-5.6 2.9 1.1-6.2L3 9.4l6.3-.9z'
};
export function PortalIcon({id}){return <svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={iconPaths[id]}/></svg>}
 // Comparison only. Preserve all current data and old entry IDs in normal UI.
 const groupedNames={housing:'住まい',goods:'購入・備品',finance:'家計簿',food:'献立',chores:'家事',contracts:'保険・契約・保証',wishlist:'ほしい物',budget:'予算','fixed-cost':'固定費',memo:'メモ・リンク',health:'健康',learning:'学習',travel:'旅行'};
 const groupedRegistry=(source,purchase)=>source.filter(c=>!['family','floorplan',...(purchase?['wishlist','budget']:[])].includes(c.id)).map(c=>c.id==='wedding'?{id:'life-events',name:'ライフイベント',icon:'♡',color:'pink',subtitle:'結婚・出産・子育て・助成'}:{...c,name:groupedNames[c.id]??c.name,...(c.id==='housing'?{subtitle:'間取り・採寸・準備'}:c.id==='goods'?{subtitle:purchase?'所有・ほしい物・予算':'購入・検討・所有'}:c.id==='memo'?{subtitle:'資料・リンク'}:c.id==='chores'?{subtitle:'家事・消耗品'}:c.id==='finance'?{subtitle:'別アプリ・家計簿'}:c.id==='food'?{subtitle:'献立・食材'}:{})});
 const trialEntries=groupedRegistry([...liveCategories.filter(c=>c.id!=='food'),{id:'memo',name:'メモ・リンク',icon:'▧',color:'mint',target:'guides',filter:'guide-memo',subtitle:'保存した資料・参照先'},{id:'ai',name:'AIに相談',icon:'✦',color:'mint'}],true).map(c=>c.id==='life-events'?{...c,subtitle:'結婚・出産・子育て（準備中）'}:c.id==='contracts'?{...c,name:'保険・契約・保証',subtitle:'保険・契約・保証の期限'}:c);
 const trialDefaultVisible=trialEntries.filter(c=>!c.planned).map(c=>c.id);

export function PortalCategories({sharedCatalog=null,notebookDemo=false,initialHousingOpen=false,initialContractsOpen=false,standardDemo=false,add,allowGrouped=false,onGroupedChange,openAi,unifiedLivingDemo=false,communicationDemo=false,openCommunication,openRecord,openMemo,splitHome=false,liveUid=null,reviewDemo=false,rows,meta,open,onDate,disabled,dashboard=false,showAll=false,compact=false,directory=false,deadlineSummary=null}){
 const normalDirectory=Boolean(directory&&liveUid&&!reviewDemo);
 const groupedLifeDemo=Boolean(reviewDemo&&unifiedLivingDemo&&directory&&liveUid&&new URLSearchParams(location.search).get('home-variant')==='daily'&&new URLSearchParams(location.search).get('living-taxonomy')==='compare');
 const groupedPurchaseDemo=Boolean(groupedLifeDemo&&new URLSearchParams(location.search).get('living-purchase')==='grouped');
 const baseEntries=unifiedLivingDemo&&directory&&liveUid?[
 ...liveCategories.map(c=>c.id==='goods'?{...c,name:'購入・備品',subtitle:'検討・注文・所有'}:c.id==='contracts'?{...c,name:'保険・契約・保証',planned:'期限・更新・保証管理は準備中。既存の契約・設備メモは「メモ・リンク」から確認できます。'}:c),
 {id:'record',name:'記録',icon:'＋',color:'mint',target:'quick-add',subtitle:'画像・購入品・ToDoの追加'},
 {id:'memo',name:'メモ・リンク',icon:'▧',color:'mint',subtitle:'保存した資料・参照先'},
 ...(communicationDemo?[{id:'communication',name:'連絡帳',icon:'▤',color:'mint',subtitle:'カテゴリ別の事務連絡（架空）'}]:[])
 ]:liveUid?liveCategories:categories;
 const [groupedState,setGroupedState]=useState(()=>normalDirectory&&allowGrouped?readGroupedLivingState(liveUid,liveCategories,trialEntries,undefined,trialDefaultVisible):null);
 const groupedLive=Boolean(normalDirectory&&allowGrouped&&groupedState?.active);
 const standardDirectory=Boolean(standardDemo&&directory&&reviewDemo);
 const groupedStandard=groupedLive||standardDirectory;
 useLayoutEffect(()=>{onGroupedChange?.(groupedStandard)},[groupedStandard,onGroupedChange]);
 const groupedLife=groupedLifeDemo||groupedStandard;
 const notebookDirectory=Boolean(notebookDemo&&standardDirectory);
 // The grouped directory is the canonical feature catalog, including unavailable entries.
 // A missing store (ordinary demo or initialization failure) changes availability, not taxonomy.
 const notebookAvailable=Boolean(notebookDemo);
 const entries=groupedStandard?trialEntries:groupedLifeDemo?groupedRegistry(baseEntries,groupedPurchaseDemo):baseEntries;
 const [contractsOpen,setContractsOpen]=useState(initialContractsOpen),contractTrigger=useRef(null),contractHeading=useRef(null);
 const closeContracts=()=>{setContractsOpen(false);requestAnimationFrame(()=>{const trigger=contractTrigger.current;if(trigger?.isConnected){trigger.focus({preventScroll:true});trigger.scrollIntoView({block:'nearest'})}})};
 const [housingOpen,setHousingOpen]=useState(initialHousingOpen),housingTrigger=useRef(null),housingHeading=useRef(null);
 const closeHousing=()=>{setHousingOpen(false);requestAnimationFrame(()=>{const trigger=housingTrigger.current;if(trigger?.isConnected){trigger.focus({preventScroll:true});trigger.scrollIntoView({block:'nearest'})}})};
 const openHousing=(next,filter)=>{setHousingOpen(false);open(next,undefined,filter)};
 const entryFallback=useRef(false);
 useLayoutEffect(()=>{
  if(entryFallback.current)return;entryFallback.current=true;
  if(initialContractsOpen&&!groupedStandard)open('guides',undefined,'guide-memo');
  else if(initialHousingOpen&&!groupedLife)open('preparation',undefined,'all-open');
 },[]);
 const [lifeOpen,setLifeOpen]=useState(false),lifeTrigger=useRef(null),lifeHeading=useRef(null);
 const [lifePurpose,setLifePurpose]=useState('');
 const lifePurposeOptions=groupedStandard&&Array.isArray(sharedCatalog)?sharedCatalog:[];
 const selectedLifePurpose=lifePurposeOptions.some(p=>p.id===lifePurpose)?lifePurpose:'';
 const openLifePurpose=next=>{if(!selectedLifePurpose)return;setLifeOpen(false);open(next,undefined,'purpose:'+selectedLifePurpose)};
 const closeLife=()=>{setLifeOpen(false);requestAnimationFrame(()=>{const trigger=lifeTrigger.current;if(trigger?.isConnected){trigger.focus({preventScroll:true});trigger.scrollIntoView({block:'nearest'})}})};
 const [livingPreference,setLivingPreference]=useState(()=>normalDirectory?readLivingPreference(liveUid,baseEntries):null);
 const demoCustomDirectory=Boolean(directory&&liveUid&&reviewDemo&&new URLSearchParams(location.search).get('living-layout')==='custom');
 const customDirectory=groupedStandard||demoCustomDirectory||Boolean(normalDirectory&&livingPreference?.enabled);
 const key=standardDirectory?'newlife-review-standard-living-v1':demoCustomDirectory?(groupedPurchaseDemo?(communicationDemo?'newlife-review-purchase-communication-v1':'newlife-review-purchase-v1'):groupedLifeDemo?(communicationDemo?'newlife-review-taxonomy-communication-v1':'newlife-review-taxonomy-v1'):unifiedLivingDemo?(communicationDemo?'newlife-review-communication-layout-v1':'newlife-review-unified-living-layout-v1'):'newlife-review-living-layout-v1'):liveUid?'newlife-portal-layout-v1:'+liveUid:storageKey;
 const eventPreview=!liveUid&&new URLSearchParams(location.search).get('events')==='1';
 const activeDefaults=Boolean(reviewDemo&&unifiedLivingDemo&&customDirectory&&new URLSearchParams(location.search).get('living-default')==='active');
 const [savedLayout,setLayout]=useState(()=>notebookDirectory?initialLivingLayout(entries,true):standardDirectory?readLivingLayout(key,entries,true):demoCustomDirectory?readLivingLayout(key,entries,activeDefaults):read(key,normalDirectory?baseEntries:entries)),[all,setAll]=useState(showAll),[editingLayout,setEditingLayout]=useState(false),[notice,setNotice]=useState(''),[planned,setPlanned]=useState(null);
 const layout=groupedLive?groupedState.preference:normalDirectory&&customDirectory?livingPreference:savedLayout;
 const persistGrouped=(value,message)=>{if(!writeGroupedLivingState(liveUid,value,trialEntries)){setNotice('端末に保存できませんでした。変更していません。');return false}setGroupedState(value);setNotice(message);return true};
 const persistLiving=(value,message)=>{
  if(groupedLive)return persistGrouped({...groupedState,preference:normalizeLivingPreference(value,trialEntries)},message);
  if(!writeLivingPreference(liveUid,value,entries)){setNotice('端末に保存できませんでした。変更していません。');return false}
  setLivingPreference(normalizeLivingPreference(value,entries));setNotice(message);return true;
 };
 const apply=(value,message)=>{const next=normalizePortalLayout(value,entries);if(normalDirectory&&customDirectory)return persistLiving({...next,enabled:true},message??'この端末の表示設定を保存しました。');if(notebookDirectory){setLayout(next);setNotice(message??'架空デモ内の表示設定を変更しました。');return true}try{localStorage.setItem(key,JSON.stringify(next));setLayout(next);setNotice(message??(liveUid?'この端末の表示設定を保存しました。':'このブラウザのデモ表示設定を保存しました。'));return true}catch{if(!liveUid)setLayout(next);setNotice(liveUid?'端末に保存できませんでした。変更していません。':'端末へ保存できないため、今回の表示だけ変更しました。');return false}};
 const today=todayIn(meta.timezone),prep=preparationRows(rows,meta).filter(e=>!e.done),purchase=purchaseOverview(rows),chores=choreOverview(rows,today),restock=restockNeededRows(rows);
 const statuses={housing:'準備 未完了 '+prep.length+'件',goods:'未注文 '+purchase.buy.length+'件',finance:liveUid?'別アプリ':'別アプリ・架空デモ',food:liveUid?'別アプリ':'別アプリ・架空デモ',chores:'今日・期限超過 '+(chores.overdue+chores.today)+'件／買い足し '+restock.length+'件',actions:'期限付き作業・家事',contracts:'参照メモ '+rows.filter(r=>r.kind==='guides'&&listMatchesStatus('guides',r.data,'guide-memo')).length+'件・更新管理未実装'};
 const ordered=layout.order.map(k=>entries.find(c=>c.id===k));
 const shown=(directory&&!customDirectory)||all?ordered:ordered.filter(c=>layout.visible.includes(c.id)).slice(0,splitHome?5:undefined);
 const hiddenCount=entries.length-layout.visible.length;
 const dashboardStatuses={housing:'準備を確認',goods:'購入・比較',finance:compact?'家計簿を開く':'別アプリ',food:compact?'MealLifeを開く':'別アプリ',chores:'家事・買い足し',actions:'期限・手続き',contracts:'契約・設備メモ'};
 // Short labels on the everyday home only; directory and settings retain the full names.
 const shortHome=Boolean(liveUid&&!all&&!directory);
 // Comparison remains independent of the saved everyday layout.
 const compareTiles=Boolean(liveUid&&reviewDemo&&new URLSearchParams(location.search).get('tiles')==='compare');
 const [threeColumns,setThreeColumns]=useState(false);
 const denseTiles=shortHome&&(compareTiles?threeColumns:layout.columns===3);
 const shortNames={housing:'住まい',finance:'家計',food:'献立',chores:'家事',contracts:'契約',wedding:'結婚',health:'健康',learning:'学習',travel:'旅行',family:'子育て',delivery:'配送'};
 const shortSubtitles={housing:'引っ越し・採寸',goods:'購入・比較',finance:'別アプリ',food:'別アプリ',chores:'掃除・消耗品',actions:'期限・手続き',contracts:'保険・設備',wishlist:'候補・比較',budget:'実額・仮予算','fixed-cost':'月額・年額',contacts:'電話・窓口',floorplan:'間取り図',delivery:'受取予定'};
 const displayName=c=>shortHome?(shortNames[c.id]??c.name):c.name;
 const subtitle=c=>c.id==='wedding'&&eventPreview?'イベント管理試作':c.planned?(groupedLifeDemo&&c.id==='contracts'?'保証・更新（準備中）':'準備中'):shortHome?(shortSubtitles[c.id]??c.subtitle??dashboardStatuses[c.id]):c.subtitle??(dashboard?dashboardStatuses[c.id]:statuses[c.id]);
 const tileLabel=c=>shortHome?c.name+' '+subtitle(c):undefined;
 const tones={'life-events':'life',goods:'purchase',wishlist:'purchase',chores:'chores',food:'chores',finance:'finance',budget:'finance','fixed-cost':'finance',contracts:'contracts',contacts:'memo',memo:'memo',communication:'memo',notebook:'memo',counters:'memo',record:'memo',ai:'memo',wedding:'life',family:'life',learning:'life',travel:'life',health:'life',housing:'memo',floorplan:'memo',actions:'memo'};
 // Keep semantic chunks intact on narrow live tiles; legacy comparison text stays unchanged.
 const subtitleText=value=>liveUid&&typeof value==='string'?value.split('・').map((part,i,parts)=><span key={i} className="portal-word">{part}{i<parts.length-1?'・':''}</span>):value;
 const tile=c=><><span className={'portal-symbol '+c.color} aria-hidden="true">{dashboard&&iconPaths[c.id]?<PortalIcon id={c.id}/>:c.icon}</span><strong>{!groupedLife&&!shortHome&&liveUid&&c.id==='housing'?<>住まい・<wbr/>引っ越し</>:displayName(c)}{compact&&c.href&&' ↗'}</strong>{groupedStandard?(c.planned?<small>準備中</small>:c.href?<small>別アプリ</small>:c.id==='chores'?<small>掃除・消耗品</small>:c.id==='notebook'&&!notebookAvailable?<small>{reviewDemo?'専用デモで確認できます':'現在利用できません'}</small>:null):(!denseTiles||c.planned)&&<small>{subtitleText(subtitle(c))}</small>}{all&&(!directory||customDirectory)&&!layout.visible.includes(c.id)&&<small className="portal-hidden-label">{customDirectory?'暮らしに非表示':'ホームに非表示'}</small>}</>;
 return <section className={"concept-card portal-categories"+(liveUid?" portal-categories-live":"")+(customDirectory?(normalDirectory?" living-layout-live":" living-layout-demo"):"")+(unifiedLivingDemo?" living-unified-demo":"")+(groupedStandard?" living-unified-live":"")} aria-label={customDirectory?'暮らしのメニュー':directory||liveUid&&all?'すべての機能':'生活カテゴリ'}>
 <div className="concept-heading"><h2>{customDirectory?'暮らしのメニュー':directory?'すべての機能':splitHome?'ショートカット':dashboard?'暮らしのメニュー':'カテゴリから見る'}</h2>{!directory&&(splitHome?<button type="button" onClick={()=>open('other',undefined,'directory-focus')}>暮らしを開く ›</button>:<button type="button" onClick={()=>setAll(v=>!v)}>{all?'ホーム表示に戻す':liveUid?'すべての機能':'すべてのカテゴリ'}</button>)}</div>
 {customDirectory&&<><div className={"concept-chips"+(groupedStandard?" living-compact-controls":"")} role="group" aria-label="暮らしの表示操作"><button type="button" aria-expanded={editingLayout} onClick={event=>{setEditingLayout(v=>!v);setAll(false);setNotice('');if(normalDirectory)event.currentTarget.focus({preventScroll:true})}}>{editingLayout?'編集を閉じる':'表示・並び順を編集'}</button>{!editingLayout&&(hiddenCount>0||all)&&<button type="button" aria-pressed={all} onClick={event=>{setAll(v=>!v);setNotice('');if(normalDirectory)event.currentTarget.focus({preventScroll:true})}}>{all?'選択した機能に戻す':groupedStandard?'すべての機能を見る':'すべての機能を見る（非表示'+hiddenCount+'件）'}</button>}</div><p className="concept-muted" aria-live="polite">{all?'全機能を一時表示中':groupedStandard?'表示 '+layout.visible.length+'件 ／ 非表示 '+hiddenCount+'件':'表示する機能 '+layout.visible.length+'件（非表示'+hiddenCount+'件）'}{(!groupedStandard||editingLayout)&&'。非表示にしても記録は削除されません。'}</p>{notice&&<p role="status">{notice}</p>}{editingLayout&&<LivingLayoutControls layout={layout} entries={entries} apply={apply} activeDefaults={activeDefaults} defaultVisible={groupedStandard?trialDefaultVisible:undefined} normalDirectory={normalDirectory}/>}</>}
 {(!customDirectory&&(!compact||all||directory))&&<p className="concept-muted">{liveUid?'非表示の機能も表示。別アプリはリンクのみ。':(directory?'ホームの表示設定に関係なく開けます':all?'非表示のカテゴリも含めて表示中':'ホームに表示するカテゴリ '+layout.visible.length+'件')+'。他アプリのデータは取得していません。'}</p>}
 {compareTiles&&shortHome&&<div className="concept-chips" role="group" aria-label="架空デモのタイル列数"><button type="button" aria-pressed={!threeColumns} onClick={()=>setThreeColumns(false)}>2列</button><button type="button" aria-pressed={threeColumns} onClick={()=>setThreeColumns(true)}>3列</button></div>}
 {!(customDirectory&&editingLayout)&&<div className={"portal-grid"+(denseTiles?" portal-grid-three-demo":"")}>{shown.map(c=>c.href?<a className="portal-tile" data-tone={unifiedLivingDemo||groupedStandard?tones[c.id]:undefined} key={c.id} aria-label={tileLabel(c)} href={liveUid&&!reviewDemo?new URL(c.href).origin+'/':c.href} target="_blank" rel="noreferrer">{tile(c)}</a>:<button type="button" className="portal-tile" ref={c.id==='housing'?housingTrigger:undefined} data-chores-entry={c.id==='chores'?'':undefined} data-tone={unifiedLivingDemo||groupedStandard?tones[c.id]:undefined} key={c.id} aria-label={tileLabel(c)} disabled={(['record','notebook'].includes(c.id)&&disabled)||(groupedStandard&&c.id==='notebook'&&!notebookAvailable)} onClick={event=>groupedStandard&&c.id==='contracts'?(contractTrigger.current=event.currentTarget,setContractsOpen(true)):groupedLife&&c.id==='housing'?(housingTrigger.current=event.currentTarget,setHousingOpen(true)):c.id==='life-events'?(lifeTrigger.current=event.currentTarget,setLifePurpose(''),setLifeOpen(true)):c.id==='record'?openRecord?.():c.id==='memo'&&(groupedStandard||unifiedLivingDemo)?openMemo?.(event.currentTarget):c.id==='ai'?openAi?.(event.currentTarget):c.id==='communication'?openCommunication?.(event.currentTarget):c.planned?setPlanned(c.id):open(c.target,undefined,c.filter)}>{tile(c)}</button>)}</div>}
 {groupedStandard&&contractsOpen&&<Modal title="保険・契約・保証" close={closeContracts} busy={false} initialFocusRef={contractHeading}><div className="concept-home"><p ref={contractHeading} tabIndex={-1}>保険・契約・製品保証の期限</p><p className="concept-muted">期限・更新日はここで管理し、金額・支払いは家計簿の固定費で管理します。既存の契約・設備メモは参照用です。</p>{standardDirectory&&<p className="concept-muted">このデモでは契約登録は未接続です。ログイン後の通常画面で登録できます。</p>}<ContractDeadlineList rows={rows} today={today} disabled={disabled||standardDirectory} open={row=>{setContractsOpen(false);open('guides',row)}} add={()=>{setContractsOpen(false);add?.(standardDirectory?'guides':'contract-guide')}}/><button type="button" className="button secondary" onClick={()=>{setContractsOpen(false);open('guides',undefined,'guide-memo')}}>生活メモ（契約・設備）を見る ›</button></div></Modal>}
 {groupedLife&&housingOpen&&<Modal title="住まい" close={closeHousing} busy={false} initialFocusRef={housingHeading}><div className="concept-home"><p ref={housingHeading} tabIndex={-1}>間取り・採寸結果を必要なときに確認できます。</p><button type="button" className="concept-line" onClick={()=>openHousing('floorplan')}>間取りを見る ›</button><button type="button" className="concept-line" onClick={()=>openHousing('measurements',groupedStandard?'housing-all':'done')}>{groupedStandard?'採寸結果を見る':'確認済みの採寸結果を見る'} ›</button><button type="button" className="concept-line" onClick={()=>openHousing('preparation','all-open')}>引っ越し準備の未完了項目を見る ›</button>{groupedStandard&&<button type="button" className="concept-line" onClick={()=>openHousing('preparation','all-done')}>引っ越し準備の完了項目を見る ›</button>}<p className="concept-muted">採寸作業はToDoでも管理できます。</p></div></Modal>}
 {groupedLife&&lifeOpen&&<Modal title={groupedStandard?'ライフイベント（準備中）':'ライフイベント（構成比較）'} close={closeLife} busy={false} initialFocusRef={lifeHeading}><div className="concept-home"><p ref={lifeHeading} tabIndex={-1}>結婚・妊娠／出産・子育て・支援制度を1つの入口から管理する案です。{groupedLive?'専用の登録・共有機能はまだ準備中です。':'これは画面構成のみの比較です。'}</p>{lifePurposeOptions.length>0&&<section className="concept-card" aria-label="目的別の記録"><h3>目的別の記録</h3><label>目的を選ぶ<select aria-label="ライフイベントの目的" value={selectedLifePurpose} onChange={event=>setLifePurpose(event.target.value)}><option value="">選択してください</option>{lifePurposeOptions.map(p=><option key={p.id} value={p.id}>{p.name}</option>)}</select></label><button type="button" className="concept-line" disabled={!selectedLifePurpose} onClick={()=>openLifePurpose('actions')}>この目的の未完了ToDoを見る ›</button><button type="button" className="concept-line" disabled={!selectedLifePurpose} onClick={()=>openLifePurpose('items')}>この目的の購入品を見る ›</button></section>}<section className="concept-card" aria-label="ライフイベントの分類"><h3>結婚</h3><p>手続き・費用・準備の記録を関連付ける。</p>{groupedStandard&&<><p>結婚・子育ての専用分類は未接続です。既存の記録は次の一覧から確認できます（全件表示）。</p><button type="button" className="concept-line" onClick={()=>{setLifeOpen(false);open('actions',undefined,'all')}}>ToDoを開く ›</button><button type="button" className="concept-line" onClick={()=>{setLifeOpen(false);open('items',undefined,'goods')}}>購入・所有品を開く ›</button><button type="button" className="concept-line" onClick={()=>{setLifeOpen(false);open('money')}}>購入予算を開く ›</button><button type="button" className="concept-line" onClick={()=>{setLifeOpen(false);open('guides',undefined,'guide-memo')}}>メモ・リンクを開く ›</button></>}<h3>妊娠・出産</h3><p>必要になった時期から管理する。</p><h3>子育て</h3><p>今は専用機能を作らず、将来の拡張に備える。</p>{groupedLive&&<p>提出・更新期限、契約、月謝などは既存のToDo・メモで管理します。専用分類の件数は未確認です。</p>}<h3>助成金・給付・支援制度</h3><p>関連するイベントと制度を参照する。給付と費用を自動相殺しない。</p></section><p className="concept-muted">ToDo・費用・メモは既存機能を正本とし、{groupedLive?'専用の登録や共有はまだできません。':'登録や共有はこの比較画面では行いません。'}旅行・資格試験との共通化は別途比較します。</p></div></Modal>}
 {!shown.length&&!(customDirectory&&editingLayout)&&<p>{customDirectory?'表示中の機能がありません。「すべての機能を見る」から開けます。':'表示中のカテゴリがありません。すべてのカテゴリから開けます。'}</p>}
 {planned==='wedding'&&eventPreview&&(dashboard?<Modal title="イベント管理（架空デモ）" close={()=>setPlanned(null)} busy={false}><div className="concept-portal portal-event-detail"><ReviewEventView today={today} rows={rows} meta={meta} close={()=>setPlanned(null)}/></div></Modal>:<ReviewEventView today={today} rows={rows} meta={meta} close={()=>setPlanned(null)}/>)} 
 {planned&&!(planned==='wedding'&&eventPreview)&&<section className="portal-planned" aria-label="準備中の機能"><h3>{entries.find(c=>c.id===planned).name}（準備中）</h3><p>{entries.find(c=>c.id===planned).planned}</p><p>入口の試作のみ。登録・共有・通知はまだできません。</p><button type="button" className="button secondary" onClick={()=>setPlanned(null)}>閉じる</button></section>}
 {liveUid&&!directory&&!splitHome&&<><button type="button" className="button secondary" aria-expanded={editingLayout} onClick={()=>setEditingLayout(v=>!v)}>{editingLayout?'表示設定を閉じる':'ホームの表示設定'}{!editingLayout&&<span aria-hidden="true" className="portal-layout-hint">（列数・並び順）</span>}</button>{editingLayout&&<PortalLayoutControls layout={layout} apply={apply} notice={notice} liveUid={liveUid} initialOpen/>}</>}
 {!liveUid&&<PortalLayoutControls layout={layout} apply={apply} notice={notice} liveUid={null}/>}

 {!liveUid&&deadlineSummary}
 {!liveUid&&<button type="button" className="concept-line" disabled={disabled} onClick={onDate}>入居日を設定・編集 ›</button>}
 </section>;
}

function initialLivingLayout(entries,activeDefaults=false){return normalizePortalLayout({visible:entries.filter(c=>!activeDefaults||!c.planned).map(c=>c.id)},entries)}
function readLivingLayout(key,entries,activeDefaults=false){try{const saved=localStorage.getItem(key);return saved?normalizePortalLayout(JSON.parse(saved),entries):initialLivingLayout(entries,activeDefaults)}catch{return initialLivingLayout(entries,activeDefaults)}}
function LivingLayoutControls({layout,entries,apply,activeDefaults=false,defaultVisible,normalDirectory=false}){
 const ordered=layout.order.map(k=>entries.find(c=>c.id===k));
 const root=useRef(null),pendingFocus=useRef(null),resetButton=useRef(null);
 const [confirmReset,setConfirmReset]=useState(false),cancelReset=useRef(null);
 useLayoutEffect(()=>{if(confirmReset)cancelReset.current?.focus()},[confirmReset]);
 useLayoutEffect(()=>{
  const target=pendingFocus.current;
  if(!target)return;
  pendingFocus.current=null;
  const candidates=[...root.current.querySelectorAll('button[data-move-id]')].filter(b=>b.dataset.moveId===target.id&&!b.disabled);
  const button=candidates.find(b=>b.dataset.direction===target.direction)||candidates[0];
  if(!button)return;
  button.focus({preventScroll:true});
  // Keep repeated moves under the same finger, including when the status wraps.
  window.scrollBy({top:button.getBoundingClientRect().top-target.top,behavior:'instant'});
 },[layout.order]);
 const move=(button,c,i,direction)=>{
  const order=moveItem(layout.order,c.id,direction),position=i+direction+1;
  const top=button.getBoundingClientRect().top;
  if(apply({...layout,order},c.name+'を'+position+'番目へ移動しました。保存済み。'))pendingFocus.current={id:c.id,direction:String(direction),top};
 };
 return <div ref={root} className="portal-settings" role="group" aria-label="暮らしの表示設定"><p>チェックで表示・非表示を切り替え、矢印で並べ替えます。{normalDirectory?'この端末の本人用表示設定だけに保存します。':'架空デモのこの端末だけに保存します。'}</p>{ordered.map((c,i)=><div className="portal-setting" key={c.id}><label><input type="checkbox" checked={layout.visible.includes(c.id)} onChange={e=>apply({...layout,visible:e.target.checked?[...layout.visible,c.id]:layout.visible.filter(k=>k!==c.id)},c.name+(e.target.checked?'を表示しました。':'を非表示にしました。')+'保存済み。')}/><span>{c.name}{!layout.visible.includes(c.id)&&<small aria-hidden="true" className="living-hidden-badge">非表示</small>}</span></label><button type="button" data-move-id={c.id} data-direction="-1" aria-label={c.name+'を上へ'} disabled={i===0} onClick={e=>move(e.currentTarget,c,i,-1)}>↑</button><button type="button" data-move-id={c.id} data-direction="1" aria-label={c.name+'を下へ'} disabled={i===ordered.length-1} onClick={e=>move(e.currentTarget,c,i,1)}>↓</button></div>)}<button ref={resetButton} type="button" className="button secondary" aria-expanded={confirmReset} onClick={()=>setConfirmReset(v=>!v)}>暮らしの初期表示に戻す</button>{confirmReset&&<div role="group" aria-label="初期表示の確認"><p>表示する機能と並び順を初期化します。記録は削除されません。</p><div className="concept-chips"><button type="button" onClick={()=>{if(apply(defaultVisible?{...initialLivingLayout(entries,activeDefaults),visible:defaultVisible}:initialLivingLayout(entries,activeDefaults),'暮らしの表示を初期化しました。保存済み。')){setConfirmReset(false);resetButton.current?.focus()}}}>初期化する</button><button ref={cancelReset} type="button" onClick={()=>{setConfirmReset(false);resetButton.current?.focus()}}>キャンセル</button></div></div>}</div>;
}
function PortalLayoutControls({layout,apply,notice,liveUid,initialOpen=false,legacyOnly=false,splitHome=false}){
 const entries=liveUid?liveCategories:categories;
 const ordered=layout.order.map(k=>entries.find(c=>c.id===k));
 const overflowIds=new Set(liveUid&&splitHome?ordered.filter(c=>layout.visible.includes(c.id)).slice(5).map(c=>c.id):[]);
 const descriptionId=useId();
 return <details className="portal-settings" open={initialOpen||undefined}><summary>{legacyOnly?'前のホームの表示・並び順を変更':'ホームの表示・並び順を変更'}</summary><p>{legacyOnly?'この設定は前のホームだけに適用されます。標準ホームと「暮らし」の表示・並び順は変わりません。「暮らし」の表示は暮らし画面の「表示・並び順を編集」から変更します。':''}{liveUid?(splitHome?'前のホームには、選んだ機能を並び順の先頭から最大5件表示します。6件目以降も暮らしから開けます。':'ホームに表示する機能の数に上限はありません。ホームの「すべての機能」から非表示の機能も開けます。'):''}ホームから隠してもデータは削除されません。個人・共用のアクセス権限とは別です。{liveUid?'この端末の本人用表示設定だけを保存します。':'デモの表示設定だけをこのブラウザに保存します。'}</p>
 {liveUid&&<div className="concept-chips" role="group" aria-label="ホームのタイル列数">{[2,3].map(columns=><button type="button" key={columns} aria-pressed={layout.columns===columns} onClick={()=>apply({...layout,columns})}>{columns}列</button>)}</div>}
 {ordered.map((c,i)=><div className="portal-setting" key={c.id}><label><input type="checkbox" aria-label={c.name} aria-describedby={overflowIds.has(c.id)?descriptionId+'-'+c.id:undefined} checked={layout.visible.includes(c.id)} onChange={e=>apply({...layout,visible:e.target.checked?[...layout.visible,c.id]:layout.visible.filter(k=>k!==c.id)})}/><span>{c.name}{overflowIds.has(c.id)&&<small className="portal-cap-note" id={descriptionId+'-'+c.id}>6件目以降・ホームに表示されません</small>}</span></label><button type="button" aria-label={c.name+'を上へ'} disabled={i===0} onClick={()=>apply({...layout,order:moveItem(layout.order,c.id,-1)})}>↑</button><button type="button" aria-label={c.name+'を下へ'} disabled={i===ordered.length-1} onClick={()=>apply({...layout,order:moveItem(layout.order,c.id,1)})}>↓</button></div>)}
 <button type="button" className="button secondary" onClick={()=>apply({...normalizePortalLayout(null,entries),...(liveUid?{columns:layout.columns}:{})})}>初期表示に戻す</button>{liveUid&&<p className="muted">表示する機能と並び順を初期化します。列数は変わりません。</p>}{notice&&<p role="status">{notice}</p>}</details>;
}
// Layout mode is an infrequent device-local preference; keep daily tile editing in the directory.
export function LivingModeSettings({liveUid,allowGrouped,disabled=false}){
 const [grouped,setGrouped]=useState(()=>readGroupedLivingState(liveUid,liveCategories,trialEntries,undefined,trialDefaultVisible));
 const [legacy,setLegacy]=useState(()=>readLivingPreference(liveUid,liveCategories));
 const [notice,setNotice]=useState('');
 const groupedActive=Boolean(allowGrouped&&grouped.active);
 function switchGrouped(){
  if(disabled||!allowGrouped)return;
  const current=readGroupedLivingState(liveUid,liveCategories,trialEntries,undefined,trialDefaultVisible);
  const active=!current.active;
  const next={active,preference:active?normalizeLivingPreference({...current.preference,enabled:true},trialEntries):current.preference};
  if(!writeGroupedLivingState(liveUid,next,trialEntries)){setNotice('端末に保存できませんでした。変更していません。');return}
  setGrouped(next);setNotice(active?'標準の暮らしの構成に変更しました。':'従来の暮らしの構成に戻しました。');
 }
 function switchLegacy(){
  if(disabled||groupedActive)return;
  const current=readLivingPreference(liveUid,liveCategories),next={...current,enabled:!current.enabled};
  if(!writeLivingPreference(liveUid,next,liveCategories)){setNotice('端末に保存できませんでした。変更していません。');return}
  setLegacy(next);setNotice(next.enabled?'暮らしの表示をカスタマイズできます。':'従来の暮らし表示に戻しました。');
 }
 return <section className="data-card" aria-label="暮らしの表示"><h3>暮らしの表示</h3>
  <p className="muted">現在：{groupedActive?'統合構成（標準）':legacy.enabled?'従来の構成・カスタマイズ':'従来の構成'}。表示設定はこの端末の本人用で、別端末には同期されません。記録は削除されません。</p>
  {allowGrouped&&<button type="button" className="button secondary" disabled={disabled} onClick={switchGrouped}>{groupedActive?'従来の暮らしの構成に戻す':'標準の暮らしの構成にする'}</button>}
  {!groupedActive&&<button type="button" className="button secondary" disabled={disabled} onClick={switchLegacy}>{legacy.enabled?'従来の暮らし表示に戻す':'暮らしの表示をカスタマイズ'}</button>}
  {notice&&<p role="status">{notice}</p>}
 </section>;
}

export function PortalLayoutSettings({liveUid,legacyOnly=false,splitHome=false}){
 const key='newlife-portal-layout-v1:'+liveUid;
 const [layout,setLayout]=useState(()=>read(key,liveCategories)),[notice,setNotice]=useState('');
 const apply=value=>{const next=normalizePortalLayout(value,liveCategories);try{localStorage.setItem(key,JSON.stringify(next));setLayout(next);setNotice('この端末の表示設定を保存しました。')}catch{setNotice('端末に保存できませんでした。変更していません。')}};
 return <PortalLayoutControls layout={layout} apply={apply} notice={notice} liveUid={liveUid} legacyOnly={legacyOnly} splitHome={splitHome}/>;
}
