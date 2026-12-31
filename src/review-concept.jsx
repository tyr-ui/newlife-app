import {readSharedPurposeActions,readSharedPurchaseTotals} from './shared-purpose-catalog.js';
import {purchasePurposeTotals,purchasePurposeDisplay} from './purchase-purpose-totals.js';
import {Modal} from './editor.jsx';
import {ReviewCommunication} from './review-communication.jsx';
import {MemoBrowser} from './memo-browser.jsx';
import {todoClassification,todoClassificationLabel,todoClassifications} from './todo-classification.js';
import {todoPurposeView} from './todo-purpose.js';
import {parseTodoInput} from './todo-url.js';
import {snoozePatch} from './deadline-snooze.js';
import {actionEntries,actionPeriodMatches,dailyActionCounts} from './todo-period.js';
const demoPurposes=[{id:'move',name:'引っ越し'},{id:'daily',name:'日常生活'},{id:'marriage',name:'結婚'},{id:'travel',name:'旅行'}];
import {useCallback,useEffect,useLayoutEffect,useRef,useState} from 'react';
import {budget,hasActual,includesPurchase,missingEstimateCount,purchaseOverview,todayIn,validDay,listMatchesStatus,budgetBreakdown,offsetLabel,shiftCalendarDay} from './model.js';
import {preparationRows} from './preparation.js';
import {choreOverview,restockNeededRows} from './chores.js';
import {LivingCostSummary} from './list-organize.jsx';
import {categoryNameForList} from './list-organize.js';
import {normalizeSearch,searchTerms,createListSearchMatcher} from './list-search.js';
import {tables} from './schema.js';
import {feedbackMarker} from './offers.js';
import './review-concept.css';
import {PortalCategories} from './review-portal.jsx';
import {ReviewAIConsult} from './review-ai-consult.jsx';
import {LiveAIConsult} from './live-ai-consult.jsx';
import {HomeWeather} from './home-weather.jsx';
import {PostMoveReview} from './post-move-review.jsx';
import {nearestContractDeadline} from './contract-deadlines.js';
import {readHomeShortcuts,writeHomeShortcuts} from './home-shortcuts.js';
import './post-move-review.css';

export const conceptTabs=(cards=false,live=false)=>cards?[['home','⌂','ホーム'],['actions','☷',live?'ToDo':'やること'],['quick-add','＋',live?'記録':'記録する'],['other','▦',live?'メモ':'カテゴリ']]:[['home','⌂','ホーム'],['actions','☷','やること'],['other','⌕','暮らし'],['money','¥','お金']];
export function conceptActiveTab(screen,status,networkStatus,live=false){
 if(screen==='settings')return 'settings';
 if(live){if(screen==='menu'||screen==='contacts'||screen==='guides'&&status!=='guide-cost'||screen==='network'&&networkStatus==='done')return 'other';if(['actions','tasks','delivery','measurements','questions','network','preparation'].includes(screen))return 'actions';return 'home';}
 if(screen==='home')return 'home';
 if(screen==='money'||screen==='guides'&&status==='guide-cost')return 'money';
 if(screen==='network'&&networkStatus==='done')return 'other';
 if(['actions','preparation','chores','tasks','delivery','measurements','questions','network'].includes(screen))return 'actions';
 return 'other';
}
const yen=n=>new Intl.NumberFormat('ja-JP',{style:'currency',currency:'JPY',maximumFractionDigits:0}).format(n);
const title=row=>row.data[tables[row.kind]?.title??'title']||'無題';
const type=row=>todoClassificationLabel(row)??(row.kind==='chores'?'家事':row.kind==='delivery'?'配送':row.kind==='tasks'?(row.data.dailyTask===true?'ToDo':'手続き'):row.kind==='guides'?'契約・設備メモ':row.kind==='network'?'住まいの確認':tables[row.kind]?.label??row.kind);
const matcher=createListSearchMatcher();
const addDays=(today,n)=>new Date(Date.parse(today+'T00:00:00Z')+n*86400000).toISOString().slice(0,10);
export function conceptActions(rows,meta,today){
 return [...preparationRows(rows,meta,true).filter(e=>!e.done),...rows.filter(r=>r.kind==='chores'&&!r.deleted&&r.data.active).map(row=>({row,day:validDay(row.data.nextDue)?row.data.nextDue:'',done:false}))]
 .map(e=>{
  const relative=!e.day&&['tasks','delivery'].includes(e.row.kind)?offsetLabel(e.row.data.dueOffsetDays):'';
  const tentativeDay=relative?shiftCalendarDay(meta.moveInDate,e.row.data.dueOffsetDays):'';
  return {...e,relative,tentativeDay,group:!e.day?'unset':e.day<today?'overdue':e.day===today?'today':e.day<=addDays(today,7)?'soon':'later'};
 })
 .sort((a,b)=>Number(!a.day)-Number(!b.day)||a.day.localeCompare(b.day)||Number(!a.tentativeDay)-Number(!b.tentativeDay)||a.tentativeDay.localeCompare(b.tentativeDay)||Number(!a.relative)-Number(!b.relative)||type(a.row).localeCompare(type(b.row),'ja')||title(a.row).localeCompare(title(b.row),'ja')||a.row.key.localeCompare(b.row.key));
}
const groups={overdue:'期限超過',today:'今日',soon:'近日（明日〜7日以内）',later:'それ以降',unset:'期限なし・未確定'};
function ActionLine({entry,open,compact=false,extra=false,actionHint=false,targetRef,grouped=false}){
 const {row,day,group,relative,tentativeDay}=entry;
 return <button ref={targetRef} className={'concept-line'+(group==='overdue'?' concept-urgent':'')+(extra?' concept-next-extra':'')} onClick={event=>row.kind==='chores'?open('chores',undefined,['overdue','today'].includes(group)?'due':group==='soon'?'soon':''):open(row.kind,row,undefined,event.currentTarget)}>
 <span><small>{type(row)}{((!compact&&!grouped)||relative)&&' ／ '+(relative||groups[group])}</small>{compact?<span className="todo-compact-title">{title(row)}</span>:title(row)}{row.kind==='measurements'&&<small>{String(row.data.answer??'').trim()?[row.data.answer,row.data.unit].filter(v=>v!=null&&v!=='').join(' '):'採寸結果が未入力'}</small>}{row.data.url&&<small>リンクあり ↗</small>}{relative&&tentativeDay&&<small>予定：{tentativeDay.slice(5).replace('-','/')}（未確定）</small>}{actionHint&&<small>{row.kind==='chores'?'家事の画面で実施を記録':row.kind==='delivery'?'配送の詳細で受取を記録':'詳細で確認済みにする'}</small>}</span><strong>{day?day.slice(5).replace('-','/'):relative?'未確定':'未設定'} ›</strong></button>;
}
function AppLinks({live=false}){return <div className="concept-links"><a href={live?'https://meallife.web.app/':'https://meallife.web.app/?demo=1'} target="_blank" rel="noreferrer">{live?'献立':'献立（架空デモ）'}↗</a><a href={live?'https://futarikakeibo-f281b.web.app/':'https://futarikakeibo-f281b.web.app/?demo=1'} target="_blank" rel="noreferrer">{live?'家計簿':'家計簿（架空デモ）'}↗</a></div>}
const recordKinds=[['items','購入品'],['tasks','手続き'],['delivery','配送'],['measurements','採寸'],['questions','確認事項'],['guides','契約・設備メモ'],['contacts','連絡先'],['chores','家事・消耗品']];
function AddRecords({add,disabled,kinds=recordKinds,query='',label='記録を追加'}){
 return <details className="concept-add"><summary>{label}</summary>{query&&<p className="concept-muted">検索語：{query}（登録名は自分で確認・入力）</p>}<div className="concept-add-grid">{kinds.map(([kind,title])=><button type="button" key={kind} disabled={disabled} onClick={()=>add(kind)}>{title}を追加</button>)}</div></details>;
}
function PurchaseSummary({rows,open}){
 const purchase=purchaseOverview(rows);
 return <div className="concept-counts">{[['buy','未注文'],['receive','受取待ち'],['amount','実額未入力']].map(([key,label])=><button key={key} onClick={()=>open('items',undefined,key)}><strong>{purchase[key].length}</strong><span>{label}</span></button>)}</div>;
}
export function homeGreeting(timezone,now=new Date()){
 let parts;
 try{parts=new Intl.DateTimeFormat('ja-JP',{timeZone:timezone||'Asia/Tokyo',weekday:'short',hour:'numeric',hourCycle:'h23'}).formatToParts(now)}
 catch{parts=new Intl.DateTimeFormat('ja-JP',{timeZone:'Asia/Tokyo',weekday:'short',hour:'numeric',hourCycle:'h23'}).formatToParts(now)}
 const hour=Number(parts.find(p=>p.type==='hour')?.value),weekday=parts.find(p=>p.type==='weekday')?.value||'';
 return {weekday,greeting:hour<11?'おはようございます':hour<18?'こんにちは':'こんばんは'};
}
const todoCheckable=row=>['tasks','measurements','questions'].includes(row.kind)&&!(row.kind==='questions'&&row.data.to===feedbackMarker);
const todoCompleted=row=>todoCheckable(row)&&(row.kind==='tasks'?row.data.completed===true:row.data.checked===true);
const completedToDos=rows=>rows.filter(r=>!r.deleted&&todoCompleted(r));
const missingTodoAnswer=row=>row.kind==='measurements'&&!String(row.data.answer??'').trim()?'採寸結果が未入力':row.kind==='questions'&&!String(row.data.answer??'').trim()?'回答が未入力':'';

function HomeShortcuts({open,nextContract,today,liveUid,notebookAvailable,reviewDemo}){
 const [layout,setLayout]=useState(()=>readHomeShortcuts(liveUid));
 const [editing,setEditing]=useState(false);
 const [notice,setNotice]=useState('');
 const tiles={
  housing:['⌂','住まい','間取り・採寸',()=>open('other',undefined,'entry:housing')],
  goods:['▤','購入・備品','所有・ほしい物',()=>open('items',undefined,'goods')],
  chores:['✓','家事','掃除・消耗品',()=>open('chores',undefined,'all')],
  fixed:['¥','固定費','月額・年額',()=>open('guides',undefined,'guide-cost')],
  contracts:['▧','保険・契約・保証',nextContract?(nextContract.day<today?'期限超過 ':'直近 ')+nextContract.day.slice(5).replace('-','/')+' '+nextContract.label:'期限・保証',()=>open('other',undefined,'entry:contracts')],
  contacts:['☎','連絡先','電話・窓口',()=>open('contacts')],
  notebook:['✎','連絡帳',notebookAvailable?'2人の連絡':reviewDemo?'専用デモで確認できます':'現在利用できません',()=>open('notebook')],
  counters:['▦','カレンダー','回数・予定の記録',()=>open('counters')],
  memo:['≡','メモ','保存した資料・参照先',()=>open('guides',undefined,'guide-memo')],
  preparation:['☷','引っ越し準備','チェックリスト',()=>open('preparation',undefined,'all-open')],
  money:['∑','購入予算','目的別の合計',()=>open('money')],
 };
 const apply=next=>{if(!writeHomeShortcuts(liveUid,next)){setNotice('端末に保存できませんでした。変更していません。');return}setLayout(next);setNotice('')};
 const toggle=id=>apply({...layout,visible:layout.visible.includes(id)?layout.visible.filter(v=>v!==id):[...layout.visible,id]});
 const move=(id,delta)=>{const order=[...layout.order],i=order.indexOf(id),j=i+delta;if(j<0||j>=order.length)return;[order[i],order[j]]=[order[j],order[i]];apply({...layout,order})};
 const shown=layout.order.filter(id=>layout.visible.includes(id));
 return <section className="concept-card home-shortcuts" aria-label="暮らしの近道">
  <div className="concept-heading"><h2>暮らしの近道</h2><span><button type="button" aria-expanded={editing} onClick={()=>setEditing(v=>!v)}>{editing?'編集を終える':'編集'}</button><button type="button" onClick={()=>open('other',undefined,'directory-focus')}>暮らしをすべて見る ›</button></span></div>
  {editing?<div className="home-shortcut-editor">{layout.order.map((id,index)=>{const [icon,label]=tiles[id];return <div key={id} className="home-shortcut-edit-row">
   <label><input type="checkbox" checked={layout.visible.includes(id)} onChange={()=>toggle(id)}/><span aria-hidden="true">{icon}</span> {label}</label>
   <span><button type="button" disabled={index===0} aria-label={label+'を上へ'} onClick={()=>move(id,-1)}>↑</button><button type="button" disabled={index===layout.order.length-1} aria-label={label+'を下へ'} onClick={()=>move(id,1)}>↓</button></span>
  </div>})}<p className="concept-muted">表示と並び順はこの端末だけに保存されます。非表示の項目（連絡先・カレンダー・メモなど）もここから追加できます。</p></div>
  :shown.length?<div className="home-shortcut-grid">{shown.map(id=>{const [icon,label,sub,go]=tiles[id];return <button type="button" key={id} className="home-shortcut-tile" data-chores-entry={id==='chores'?'':undefined} disabled={id==='notebook'&&!notebookAvailable} onClick={go}><span aria-hidden="true">{icon}</span><strong>{label}</strong><small>{sub}</small></button>})}</div>
  :<p className="concept-muted">表示中の近道はありません。「編集」から追加できます。</p>}
  {notice&&<p role="status">{notice}</p>}
 </section>;
}

export function ConceptHome({notebookCounts=null,standardDemo=false,normalDailyHome=false,purposeDemo=false,purposeAssignments,splitHome=false,liveUid=null,reviewDemo=false,portal=false,stage,setStage,rows,meta,disabled,open,onImage,onManual,onDate,add}){
 // The weather clock also invalidates the household day when midnight passes.
 // Retain the existing timezone-aware calculation on render, including settings changes.
 const [,setCalendarDay]=useState(()=>todayIn(meta.timezone));
 const syncCalendarDay=useCallback(()=>setCalendarDay(todayIn(meta.timezone)),[meta.timezone]);
 const today=todayIn(meta.timezone),allEntries=conceptActions(rows,meta,today),separateChores=Boolean(liveUid&&splitHome&&(normalDailyHome&&!reviewDemo||standardDemo)),entries=purposeDemo?todoPurposeView(allEntries,demoPurposes,purposeAssignments).entries:actionEntries(allEntries,separateChores),count=g=>entries.filter(e=>e.group===g).length;
 const pendingDates=entries.filter(e=>e.group==='unset'&&e.relative),earliest=pendingDates.find(e=>e.tentativeDay)?.tentativeDay;
 const unsetCount=count('unset')-pendingDates.length;
 const unsetSummary=[pendingDates.length?`${validDay(meta.moveInDate)?'入居日の確定待ち':'入居日未設定'} ${pendingDates.length}件`:null,unsetCount?`期限未設定 ${unsetCount}件`:null].filter(Boolean).join(' ／ ');
 const earliestLabel=earliest?'（最短予定 '+(earliest.slice(0,4)===today.slice(0,4)?earliest.slice(5):earliest).replaceAll('-','/')+'・未確定）':'';
 const greeting=homeGreeting(meta.timezone);
 const priorityPeriod=count('overdue')?'overdue':count('today')?'today':count('soon')?'upcoming':count('unset')?'unset':'all';
 const conclusion=count('overdue')?`期限超過 ${count('overdue')}件を優先確認`:count('today')?`今日が期限の ${count('today')}件を確認`:count('soon')?`明日〜7日以内の予定 ${count('soon')}件を確認`:count('unset')?`${unsetSummary}を確認しましょう。`:entries.length?'直近の期限付き予定はありません。全未完了を確認できます。':'未完了の記録はありません。必要な予定を登録できます。';
 const urgent=entries.filter(e=>['overdue','today','soon'].includes(e.group)),prep=preparationRows(rows,meta,false,Boolean(liveUid)).filter(e=>!e.done),restock=restockNeededRows(rows),sums=budget(rows.filter(r=>r.kind==='items').map(r=>r.data));
 const params=new URLSearchParams(location.search);
 const dashboard=Boolean(liveUid)||portal&&params.get('home')==='cards',compact=Boolean(liveUid)||dashboard&&params.get('density')==='compact';
 const dailyReview=Boolean(reviewDemo&&liveUid&&splitHome&&params.get('home-variant')==='daily');
 const dailyLive=Boolean(liveUid&&splitHome&&(normalDailyHome&&!reviewDemo||standardDemo));
 const dailyPalette=dailyReview&&['natural','greige','sage','layered'].includes(params.get('daily-palette'))?params.get('daily-palette'):'sage';
 const dailyCounts=dailyActionCounts(entries);
 const nextContract=nearestContractDeadline(rows);
 const choreAttention=purposeDemo||separateChores?choreOverview(rows,today):null;
 const aiLink=Boolean(dailyReview&&params.get('daily-ai')==='link');
 if(dailyReview||dailyLive)return <div className={"concept-home concept-portal portal-dashboard portal-compact portal-neutral daily-home-review"+(dailyLive?" daily-home-live":"")} data-daily-palette={dailyPalette} aria-label={dailyLive?"暮らしのホーム":"暮らしのホーム試作"}>
  {dailyReview?<><section className="concept-card daily-weather" aria-label="天気・服装"><div className="daily-date-strip"><p className="hero-date"><time dateTime={today}>{today.replaceAll('-','/')}（{greeting.weekday}）</time></p><small>東京23区</small></div><div className="daily-weather-main"><strong><span className="daily-current-symbol" role="img" aria-label="晴れ時々くもり">☀︎☁︎</span> 12℃</strong><div className="daily-weather-values"><small aria-label="最高14度 最低5度">14° / 5°</small><small><span aria-hidden="true">☂︎ </span><span aria-label="降水確率10パーセント">10%</span></small></div></div><p className="daily-clothing"><svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M8 3 3 7l3 5 2-1v10h8V11l2 1 3-5-5-4-4 3z M12 6v15"/></svg><span aria-label="服装の目安">コート・暖かいインナー</span></p><div className="daily-week" role="group" aria-label="週間予報（表示例）">{[['今日','晴れ',14,5,10],['明日','くもり',13,6,20],['2日後','雨',11,5,70],['3日後','晴れ',14,4,10],['4日後','晴れ',15,5,10],['5日後','くもり',13,6,30],['6日後','雨',12,6,60]].map(([day,sky,high,low,rain],index)=><div key={day} aria-label={day+' '+sky+' 最高'+high+'度 最低'+low+'度 降水確率'+rain+'%'}><span>{index===0?'今日':index===1?'明日':new Date(Date.parse(today)+index*86400000).getUTCDate()+'日'}</span><span className="daily-weather-symbol" aria-hidden="true">{sky==='晴れ'?'☀︎':sky==='雨'?'☂︎':'☁︎'}</span><small>{high}°/{low}°</small><small>{rain}%</small></div>)}</div><small className="concept-muted">実際の天気は未取得（表示例）</small></section>
  <section className="concept-card daily-rail" aria-label="運行情報"><div className="daily-rail-line"><h2>運行情報</h2><p>京王新線 <small>運行状況未取得</small></p></div></section></>:<HomeWeather demo={reviewDemo} enabled={!import.meta.env.DEV||params.get('weather-fixture')==='1'} today={today} weekday={greeting.weekday} onClock={syncCalendarDay}/>}
  {entries.length>0&&<section className="concept-card daily-action" aria-label="未完了のToDo"><div className="daily-task-counts"><button type="button" onClick={()=>open('actions',undefined,'all')} aria-label={'未完了 '+dailyCounts.all+'件'}><span>{purposeDemo||separateChores?'未完了ToDo':'未完了'}</span><span>{dailyCounts.all}件</span></button><button type="button" className={count('overdue')?'daily-overdue-count':undefined} onClick={()=>open('actions',undefined,'due-now')} aria-label={'うち今日・期限超過 '+dailyCounts['due-now']+'件 ›'}><span>今日・超過</span><span>{count('overdue')>0&&<span className="daily-overdue-symbol" aria-hidden="true">⚠ </span>}{dailyCounts['due-now']}件</span></button><button type="button" onClick={()=>open('actions',undefined,'future')} aria-label={'うち今後の期限付き '+dailyCounts.future+'件 ›'}><span>明日以降</span><span>{dailyCounts.future}件</span></button><button type="button" onClick={()=>open('actions',undefined,'unset')} aria-label={'うち期限なし・未確定 '+dailyCounts.unset+'件 ›'}><span>期限未定</span><span>{dailyCounts.unset}件</span></button></div></section>}
  {choreAttention&&(choreAttention.today+choreAttention.overdue)>0&&<button type="button" data-chores-entry="" className={'daily-chore-attention'+(choreAttention.overdue?' daily-chore-overdue':'')} onClick={()=>open('chores',undefined,'due')} aria-label={'家事 今日・期限超過 '+(choreAttention.today+choreAttention.overdue)+'件（今日'+choreAttention.today+'件、超過'+choreAttention.overdue+'件）'}><span>家事・今日／超過 {choreAttention.today+choreAttention.overdue}件</span><span>{choreAttention.overdue>0&&<span aria-hidden="true">⚠ </span>}今日{choreAttention.today}・超過{choreAttention.overdue} ›</span></button>}
  {notebookCounts&&(notebookCounts.unread>0||notebookCounts.unhandled>0)&&<button type="button" className="daily-chore-attention" disabled={disabled} onClick={()=>open('notebook')}><span>連絡帳・自分宛</span><span>{[notebookCounts.unread>0?'未読 '+notebookCounts.unread+'件':null,notebookCounts.unhandled>0?'未対応 '+notebookCounts.unhandled+'件':null].filter(Boolean).join(' ／ ')} ›</span></button>}
  {dailyReview&&params.get('post-move')==='compare'&&<PostMoveReview/>}
  {aiLink&&<button type="button" className="concept-line daily-ai-link" onClick={()=>open('other',undefined,'ai-focus')}><span>AIに相談する</span><strong aria-hidden="true">›</strong></button>}
  {dailyLive&&<HomeShortcuts open={open} nextContract={nextContract} today={today} liveUid={liveUid} notebookAvailable={notebookCounts!==null} reviewDemo={reviewDemo}/>}
  {liveUid&&!(meta.moveInConfirmed&&validDay(meta.moveInDate)&&meta.moveInDate<today)&&<div aria-label="入居日" className="concept-move-date"><p className="concept-muted">入居日：{dailyReview&&<span>（架空例）</span>}{validDay(meta.moveInDate)?meta.moveInDate.replaceAll('-','/'):'未設定'}{validDay(meta.moveInDate)&&meta.moveInDate===today?' ／ 今日':validDay(meta.moveInDate)&&meta.moveInDate>today?' ／ あと'+Math.round((Date.parse(meta.moveInDate)-Date.parse(today))/86400000)+'日':validDay(meta.moveInDate)&&meta.moveInDate<today?' ／ 日付を確認':''}</p><button type="button" className="button secondary move-date-edit" disabled={disabled} onClick={onDate} aria-label="入居日を設定・編集" title="入居日を設定・編集">{dailyLive?<span aria-hidden="true">›</span>:<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M12 20H4v-8L15 1l8 8-11 11zM13 3l8 8"/></svg>}</button></div>}
 </div>;
 return <div className={'concept-home'+(portal?' concept-portal':'')+(dashboard?' portal-dashboard':'')+(compact?' portal-compact':'')+(compact&&(liveUid||params.get('palette')==='neutral')?' portal-neutral':'')}>
 <div className={"concept-intro"+(liveUid?" live-home-hero":"")}>{liveUid?<><p className="hero-date"><time dateTime={today}>{today.replaceAll("-","/")}（{greeting.weekday}）</time> ／ {greeting.greeting}</p><h2>今日の暮らし</h2>{entries.length?<button type="button" className="hero-conclusion hero-conclusion-link" onClick={()=>open('actions',undefined,priorityPeriod)}><span>{conclusion}</span><span aria-hidden="true">›</span></button>:<p className="hero-conclusion">{conclusion}</p>}<div className="hero-counts" role="group" aria-label="暮らしの進捗">{[["soon","要対応",urgent.length,["期限超過","〜7日以内"]],["all","未完了",entries.length,["全未完了"]],["completed","完了",completedToDos(rows).length,["手続き・採寸等","累計"]]].map(([key,label,n,detail])=><button key={key} type="button" onClick={()=>open("actions",undefined,key)}><span>{label}</span><strong>{n}<small>件</small></strong><small className="hero-count-detail">{detail.map(word=><span key={word}>{word}</span>)}</small></button>)}</div></>:dashboard?<>{!compact&&<p>暮らしのホーム ／ 架空デモ</p>}<h2>今日の暮らし</h2>{compact&&urgent.length>0?<button type="button" className="dashboard-conclusion dashboard-priority" onClick={()=>{const e=urgent[0];if(e.row.kind==='chores')open('chores',undefined,e.group==='soon'?'soon':'due');else open(e.row.kind,e.row)}}><span>{groups[urgent[0].group]}：{title(urgent[0].row)} <time dateTime={urgent[0].day}>{urgent[0].day.slice(5).replace('-','/')}</time></span><strong aria-hidden="true">›</strong></button>:<p className="dashboard-conclusion">{count('overdue')? '期限超過'+count('overdue')+'件から確認しましょう。':count('today')?'今日が期限の'+count('today')+'件を確認しましょう。':count('soon')?'近日の予定'+count('soon')+'件を確認できます。':count('unset')?`${unsetSummary}を確認しましょう。`:'直近の期限付き予定はありません。'}</p>}</>:<><p>{today.replaceAll('-','/')} ／ 共有ノートの試作</p><h2>今日、何をする？</h2></>}</div>
 {liveUid?<section className="hero-due-breakdown" aria-label="要対応の内訳"><div className="hero-due-chips">{[['overdue','期限超過'],['today','今日'],['soon','近日']].map(([key,label])=><button key={key} type="button" disabled={count(key)===0} onClick={()=>open('actions',undefined,key==='soon'?'upcoming':key)}><span>{label}</span><span className="hero-chip-count"><strong>{count(key)}</strong><span>件</span></span>{key==='soon'&&<small className="hero-chip-range">明日〜7日以内</small>}</button>)}</div>{urgent.length>0&&<div className="hero-next" aria-label="最優先の予定"><ActionLine entry={urgent[0]} open={open}/></div>}{count('unset')>0&&<button className="hero-unset" type="button" onClick={()=>open('actions',undefined,'unset')}>期限なし・未確定 {count('unset')}件 ›<br/><small>{unsetSummary}{earliestLabel}</small></button>}</section>:<section className="concept-card" aria-label="要対応">
 <div className="concept-heading"><h2>{liveUid?`要対応 ${urgent.length}件`:'要対応'}</h2><button onClick={()=>open('actions',undefined,'all')}>{liveUid?`全未完了 ${entries.length}件 ›`:'全件 ›'}</button></div>
 {liveUid&&urgent.length===0?<div className="concept-zero-counts">{[['overdue','期限超過'],['today','今日'],['soon','近日']].map(([key,label])=><button key={key} onClick={()=>open('actions',undefined,key==='soon'?'upcoming':key)}>{label} 0</button>)}</div>:dashboard?<div className="dashboard-counts">{[['overdue','期限超過'],['today','今日'],['soon','近日']].map(([key,label])=><button type="button" key={key} onClick={()=>open('actions',undefined,key==='soon'?'upcoming':key)}><span>{label}</span><strong>{count(key)}</strong></button>)}</div>:<p className="concept-count-inline">期限超過 <strong>{count('overdue')}</strong> ／ 今日 <strong>{count('today')}</strong> ／ 近日 <strong>{count('soon')}</strong></p>}
 {!compact&&(urgent.length?urgent.slice(0,dashboard?1:3).map((e,index)=><ActionLine key={e.row.key} entry={e} open={open} extra={index>0}/>):<p>直近の期限付き予定はありません。</p>)}
 {!dashboard&&urgent.length>1&&<button className="concept-more" onClick={()=>open('actions',undefined,'all')}>期限付き全{urgent.length}件を確認 ›</button>}
 </section>}
 {liveUid&&!(meta.moveInConfirmed&&validDay(meta.moveInDate)&&meta.moveInDate<today)&&<div aria-label="入居日" className="concept-move-date"><p className="concept-muted">入居日：{validDay(meta.moveInDate)?meta.moveInDate.replaceAll('-','/'):'未設定'}{validDay(meta.moveInDate)&&!meta.moveInConfirmed?'（未確定）':''}{validDay(meta.moveInDate)&&meta.moveInDate===today?' ／ 今日':meta.moveInDate>today?' ／ あと'+Math.round((Date.parse(meta.moveInDate)-Date.parse(today))/86400000)+'日':''}</p><button type="button" className="button secondary move-date-edit" disabled={disabled} onClick={onDate} aria-label="入居日を設定・編集" title="入居日を設定・編集"><svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M12 20H4v-8L15 1l8 8-11 11zM13 3l8 8"/></svg></button></div>}
 {dashboard&&(liveUid?<LiveAIConsult rows={rows} meta={meta}/>:<ReviewAIConsult rows={rows} meta={meta} compact/>)}
 {!compact&&<section className="concept-entry" aria-label="主登録入口"><button disabled={disabled} onClick={onImage}>商品を画像から登録</button><button disabled={disabled} onClick={onManual}>商品を手入力</button></section>}
 {!liveUid&&!compact&&count('unset')>0&&<button type="button" className="hero-unset" onClick={()=>open('actions',undefined,'unset')}>期限なし・未確定 {count('unset')}件 ›<br/><small>{unsetSummary}{earliestLabel}</small></button>}
 {!dashboard&&<AddRecords add={add} disabled={disabled} kinds={recordKinds.filter(([k])=>k!=='items')} />}
 {!rows.some(r=>r.kind!=='meta')&&<p className="concept-muted">まず必要な記録を追加しましょう。引っ越し予定があれば入居日も設定できます。</p>}
 {portal?<><PortalCategories splitHome={splitHome} liveUid={liveUid} reviewDemo={reviewDemo} rows={rows} meta={meta} open={open} onDate={onDate} disabled={disabled} dashboard={dashboard} compact={compact} deadlineSummary={!liveUid&&compact&&count('unset')>0?<button type="button" className="hero-unset" onClick={()=>open('actions',undefined,'unset')}>期限なし・未確定 {count('unset')}件 ›<br/><small>{unsetSummary}{earliestLabel}</small></button>:null}/>{dashboard&&!compact&&<AddRecords add={add} disabled={disabled} kinds={recordKinds.filter(([k])=>k!=='items')} />}{!dashboard&&!liveUid&&<ReviewAIConsult rows={rows} meta={meta}/>}</>:<><section className="concept-card" aria-label="準備と買い物">
 <div className="concept-heading"><h2>{stage==='prep'?'引っ越し準備':'暮らしの管理'}</h2><button onClick={()=>setStage(stage==='prep'?'daily':'prep')}>{stage==='prep'?'日常重視に切替':'準備重視に切替'}</button></div>
 <p className="concept-muted">表示：{stage==='prep'?'準備重視':'日常重視'}。このデモだけの設定で、共有データは変更しません。</p>
 {stage==='prep'&&<p>入居日：{validDay(meta.moveInDate)?meta.moveInDate.replaceAll('-','/'):'未設定'}{!meta.moveInConfirmed?'（未確定）':''} <button onClick={onDate} disabled={disabled}>編集</button></p>}
 <button className="concept-line" onClick={()=>open('preparation',undefined,'all-open')}>準備チェックリスト <strong>未完了 {prep.length}件 ›</strong></button>
 <button className="concept-line" onClick={()=>open('items')}>購入品・比較・注文管理 ›</button>
 {stage==='prep'&&<PurchaseSummary rows={rows} open={open}/>}
 <button className="concept-line" onClick={()=>open('chores',undefined,'restock')}>消耗品の買い足し <strong>{restock.length}件 ›</strong></button>
 </section>
 <section className="concept-card"><button className="concept-line" onClick={()=>open('money')}><span>予算・固定費<small>{rows.some(r=>r.kind==='items')?'残りの仮予算 '+yen(sums.pending):'購入品未登録'}</small></span><strong>›</strong></button><AppLinks/><p className="concept-muted">他アプリの情報は未取得。リンクのみです。</p></section></>}
 </div>;
}

const rowMillis=row=>{const v=row.updatedAt;if(!v)return 0;if(typeof v.toMillis==='function')return v.toMillis();const n=Date.parse(v);return Number.isFinite(n)?n:0};
// Completed items only accumulate, so the history needs the same search and
// bounded rendering as other lists instead of rendering every row at once.
function CompletedList({completed,disabled,toggleTask,open,compactLabel}){
 const [query,setQuery]=useState(''),[limit,setLimit]=useState(20);
 const terms=searchTerms(normalizeSearch(query));
 const sorted=[...completed].sort((a,b)=>rowMillis(b)-rowMillis(a)||title(a).localeCompare(title(b),'ja')||a.key.localeCompare(b.key));
 const filtered=terms.length?sorted.filter(row=>matcher(row.data,'',terms)):sorted;
 const shown=filtered.slice(0,limit);
 if(!completed.length)return <p>完了済みのToDo・手続きはありません。</p>;
 return <><label>完了済みを検索<input type="search" aria-label="完了済みを検索" value={query} maxLength={200} placeholder="題名・内容で探す" onChange={event=>{setQuery(event.target.value);setLimit(20)}}/></label>
 <p className="concept-muted" role="status">{terms.length?'検索結果 '+filtered.length+'件（完了済み全'+completed.length+'件）':'完了済み全'+completed.length+'件'}のうち{shown.length}件を表示（新しい順）</p>
 {shown.length?shown.map(row=><div className="todo-state-row" key={row.key}><button type="button" className="button secondary todo-toggle todo-toggle-done" disabled={disabled} aria-label={title(row)+'の完了を取り消す'} onClick={()=>void toggleTask(row,false)}><span aria-hidden="true">↶</span><span>{compactLabel?'戻す':'未完了に戻す'}</span></button><button className="concept-line" type="button" onClick={event=>open(row.kind,row,undefined,event.currentTarget)}><span><small>✓ {row.kind==='tasks'?'完了済み':'確認済み'}</small>{missingTodoAnswer(row)&&<small className="todo-missing-label">{missingTodoAnswer(row)}</small>}{row.kind==='measurements'&&!missingTodoAnswer(row)&&<small>{[row.data.answer,row.data.unit].filter(v=>v!=null&&v!=='').join(' ')}</small>}{title(row)}</span></button></div>)
 :<><p>「{query.trim()}」に一致する完了済みはありません。</p><button type="button" className="button secondary" onClick={()=>setQuery('')}>検索を解除してすべて表示</button></>}
 {filtered.length>shown.length&&<button type="button" className="button secondary" onClick={()=>setLimit(v=>v+20)}>さらに{Math.min(20,filtered.length-shown.length)}件表示（残り{filtered.length-shown.length}件）</button>}</>;
}

export function ConceptActions({sharedCatalog=null,purposeControls=null,separateChores=false,compact=false,purposeDemo=false,purposeAssignments,setPurpose,landing=0,consumeLanding,live=false,cards=new URLSearchParams(location.search).get('home')==='cards',rows,meta,view,patch,open,add,quickTask,toggleTask,restoreTask,snoozeTask,restoreSnooze,disabled}){
 const [draft,setDraft]=useState('');
 const [duplicateName,setDuplicateName]=useState(null);
 const duplicateTrigger=useRef(null),duplicateCancel=useRef(null),draftInput=useRef(null);
 const cancelDuplicate=()=>{setDuplicateName(null);requestAnimationFrame(()=>{const input=draftInput.current;if(input?.isConnected&&!input.disabled){input.focus({preventScroll:true});input.setSelectionRange(input.value.length,input.value.length);input.scrollIntoView({block:'nearest'})}})};
 const [submitting,setSubmitting]=useState(false),[added,setAdded]=useState(null);
 const addedRowRef=useRef(null),addedNoticeRef=useRef(null),handledAdded=useRef(null);
 const addedRow=added&&rows.find(r=>r.kind==='tasks'&&r.data.id===added.id&&!r.deleted);
 // A successful write can precede its subscription snapshot. Do not mistake that for deletion.
 const showAdded=Boolean(added&&(addedRow?!todoCompleted(addedRow):!added.observed));
 useEffect(()=>{
  if(!added)return;
  if((addedRow&&todoCompleted(addedRow))||(!addedRow&&added.observed))setAdded(null);
  else if(addedRow&&!added.observed)setAdded(old=>old?.id===added.id?{...old,observed:true}:old);
 },[added,addedRow]);
 // If a peer removed/completed a new record before our first snapshot, its ID
 // might never be observed. Bound only the pending receipt, not an observed one.
 const pendingAddedId=added&&!added.observed?added.id:null;
 useEffect(()=>{
  if(!pendingAddedId)return;
  const timeout=setTimeout(()=>setAdded(old=>old?.id===pendingAddedId&&!old.observed?null:old),60000);
  return()=>clearTimeout(timeout);
 },[pendingAddedId]);
 const [recent,setRecent]=useState(null),[undoMessage,setUndoMessage]=useState(null);
 const undoToastRef=useRef(null),landingHeading=useRef(null);
 useEffect(()=>{if(!landing||!landingHeading.current)return;const heading=landingHeading.current;heading.focus({preventScroll:true});heading.scrollIntoView({block:'center'});consumeLanding?.()},[landing]);
 useLayoutEffect(()=>{if(!recent?.focus||!undoToastRef.current)return;const active=document.activeElement;if(active===document.body||active===recent.trigger)undoToastRef.current.focus({preventScroll:true})},[recent]);
 const [recentHeld,setRecentHeld]=useState(false);
 useEffect(()=>{if(!recent||recentHeld)return;const timer=setTimeout(()=>setRecent(null),20000);return()=>clearTimeout(timer)},[recent,recentHeld]);
 async function completeTask(row,trigger){
  setUndoMessage(null);if(disabled||!toggleTask)return;
  const focus=document.activeElement===trigger||document.activeElement===document.body;
  if(await toggleTask(row,true)){setRecentHeld(false);setRecent({before:row,focus,trigger});}
 }
 const undoRow=recent&&rows.find(r=>r.key===recent.before.key&&!r.deleted);
 const undoMessageRow=undoMessage&&rows.find(r=>r.key===undoMessage.key&&!r.deleted);
 useEffect(()=>{if(recent&&!undoRow)setRecent(null);if(undoMessage&&!undoMessageRow)setUndoMessage(null)},[recent,undoRow,undoMessage,undoMessageRow]);
 const undoReady=Boolean(undoRow&&todoCheckable(undoRow)&&!undoRow.deleted&&undoRow.revision===recent.before.revision+1&&todoCompleted(undoRow));
 const undoStale=Boolean(recent&&(!undoRow||undoRow.revision>recent.before.revision+1||undoRow.revision===recent.before.revision+1&&!todoCompleted(undoRow)));
 async function undoRecent(){
  if(disabled||!undoReady||!restoreTask)return;
  if(await restoreTask(undoRow,recent.before)){setRecent(null);setUndoMessage({key:undoRow.key,text:'完了を取り消しました。'});}
  else{setRecent(null);setUndoMessage({key:undoRow.key,text:'取り消せませんでした。最新の状態を確認してください。'});}
 }
 const [snoozed,setSnoozed]=useState(null),[snoozeMessage,setSnoozeMessage]=useState(null);
 const snoozedRow=snoozed&&rows.find(r=>r.key===snoozed.before.key&&!r.deleted);
 const snoozeUndoReady=Boolean(snoozedRow&&snoozedRow.revision===snoozed.before.revision+1);
 const snoozeStale=Boolean(snoozed&&(!snoozedRow||snoozedRow.revision>snoozed.before.revision+1));
 const [snoozedHeld,setSnoozedHeld]=useState(false);
 useEffect(()=>{if(!snoozed||snoozedHeld)return;const timer=setTimeout(()=>setSnoozed(null),20000);return()=>clearTimeout(timer)},[snoozed,snoozedHeld]);
 async function snooze(entry,days){
  if(disabled||!snoozeTask)return;
  const plan=snoozePatch(entry.row,meta,todayIn(meta.timezone),days);
  if(!plan)return;
  setSnoozeMessage(null);
  if(await snoozeTask(entry.row,plan.patch)){setSnoozedHeld(false);setSnoozed({before:entry.row,targetDay:plan.targetDay});}
 }
 async function undoSnooze(){
  if(disabled||!snoozeUndoReady||!restoreSnooze)return;
  const name=title(snoozed.before);
  if(await restoreSnooze(snoozedRow,snoozed.before)){setSnoozed(null);setSnoozeMessage('「'+name+'」の期限の先送りを取り消しました。');}
  else{setSnoozed(null);setSnoozeMessage('取り消せませんでした。最新の状態を確認してください。');}
 }
 const snoozeNotice=live&&<>{snoozeMessage&&<p role="status">{snoozeMessage}</p>}{snoozed&&snoozedRow&&<section className="todo-undo-toast" aria-label="直前の期限の先送り" onFocus={()=>setSnoozedHeld(true)} onBlur={event=>{if(!event.currentTarget.contains(event.relatedTarget))setSnoozedHeld(false)}} onMouseEnter={()=>setSnoozedHeld(true)} onMouseLeave={()=>setSnoozedHeld(false)}><p role="status">{title(snoozed.before)} の期限を {snoozed.targetDay.replaceAll('-','/')} へ移しました。{snoozeStale?'記録が変更されたため直前の操作は取り消せません。':''}</p><div><button type="button" className="button secondary" disabled={disabled||!snoozeUndoReady||!restoreSnooze} onClick={()=>void undoSnooze()}>元に戻す</button><button type="button" className="button secondary" onClick={()=>setSnoozed(null)}>閉じる</button></div></section>}</>;
 const undoNotice=live&&<>{undoMessageRow&&<p role="status">{undoMessage.text}</p>}{recent&&undoRow&&<section className="todo-undo-toast" aria-label="直前の完了操作" tabIndex={-1} ref={undoToastRef} onFocus={()=>setRecentHeld(true)} onBlur={event=>{if(!event.currentTarget.contains(event.relatedTarget))setRecentHeld(false)}} onMouseEnter={()=>setRecentHeld(true)} onMouseLeave={()=>setRecentHeld(false)}><p role="status">{title(recent.before)} を完了しました。{undoStale?'記録が変更されたため直前の操作は取り消せません。':''}</p>{undoRow&&!undoRow.deleted&&todoCheckable(undoRow)&&missingTodoAnswer(undoRow)&&<div className="todo-missing-answer"><p>{missingTodoAnswer(undoRow)}です。必要に応じて内容を入力してください。</p><button type="button" className="button secondary" disabled={disabled} onClick={event=>open(undoRow.kind,undoRow,'edit-measurement',event.currentTarget)}>{undoRow.kind==='measurements'?'採寸結果を入力':'回答を入力'}</button></div>}<div><button type="button" className="button secondary" disabled={disabled||!undoReady||!restoreTask} onClick={()=>void undoRecent()}>元に戻す</button><button type="button" className="button secondary" onClick={()=>setRecent(null)}>閉じる</button></div></section>}</>;
 const allEntries=conceptActions(rows,meta,todayIn(meta.timezone));
 const sharedProjection=readSharedPurposeActions(allEntries,sharedCatalog,{separateChores});
 const sharedPurpose=sharedProjection.available;
 const entries=purposeDemo?todoPurposeView(allEntries,demoPurposes,purposeAssignments).entries:sharedProjection.entries,period=view.period??(live?'all':'soon'),kind=live&&['delivery','network',...(separateChores?['chores']:[])].includes(view.kind)?'':view.kind??'';
 const purpose=purposeDemo?(view.purpose??''):sharedPurpose&&(view.purpose==='unclassified'||sharedCatalog.some(p=>p.id===view.purpose))?view.purpose:'';
 const addPurpose=!purposeDemo&&sharedPurpose?sharedCatalog.find(p=>p.id===purpose):undefined;
 const compactPurpose=Boolean(compact&&purposeDemo&&new URLSearchParams(location.search).get('todo-purpose-edit')==='compact');
 const streamlineTodo=Boolean(live&&purposeControls&&!purposeDemo&&!compact);
 const [purposeEditor,setPurposeEditor]=useState(null);
 const purposeTrigger=useRef(null),purposeSelected=useRef(null);
 const closePurpose=()=>{setPurposeEditor(null);requestAnimationFrame(()=>{const button=purposeTrigger.current;if(button?.isConnected){if(document.activeElement===document.body)button.focus({preventScroll:true})}else{moveTarget.current?.focus({preventScroll:true});moveTarget.current?.scrollIntoView({block:'nearest'})}})};
 const [moved,setMoved]=useState(null);
 const moveTarget=useRef(null),focusMove=useRef(false);
 const showMove=purposeDemo&&moved?.view===view;
 const changePurpose=(entry,id)=>{
  if(purpose){
   // The source row will leave the current filter. Keep the filter until the user follows it.
   setMoved({view,key:entry.row.key,title:title(entry.row),destination:id||'unclassified',label:demoPurposes.find(p=>p.id===id)?.name??'未分類'});
   focusMove.current=true;
  }
  setPurpose(entry.row.key,id);
 };
 const followMove=()=>{
  focusMove.current=true;
  patch({purpose:moved.destination,kind:'',category:'',period:'all'});
 };
 useLayoutEffect(()=>{
  if(!focusMove.current)return;
  focusMove.current=false;
  const target=moveTarget.current;
  if(!target)return;
  target.focus({preventScroll:true});
  target.scrollIntoView({block:'center'});
 },[moved,view]);
 const purposeMatches=e=>!(purposeDemo||sharedPurpose)||!purpose||(purpose==='unclassified'?e.purposeId===null:e.purposeId===purpose);
 const completed=live?completedToDos(rows):[];
 const sameName=name=>entries.filter(({row})=>normalizeSearch(title(row))===normalizeSearch(name));
 const duplicateEntries=duplicateName?sameName(duplicateName):[];
 const duplicateDraft=useRef(null);
 async function createTask(parsed,trigger){if(!parsed?.title||disabled||submitting||!quickTask)return;setSubmitting(true);try{const id=await quickTask(parsed.title,addPurpose?.id,{url:parsed.url,detail:parsed.detail});if(id){setDraft('');patch({period:'all',kind:'',category:'',purpose:''});setAdded({id,name:parsed.title,url:parsed.url,trigger,cleared:period!=='all'||Boolean(kind||view.category||purpose)})}}finally{setSubmitting(false)}}
 function submitTask(e){e.preventDefault();const parsed=parseTodoInput(draft);if(!parsed||disabled||submitting||!quickTask)return;const trigger=document.activeElement;if(sameName(parsed.title).length){duplicateTrigger.current=trigger;duplicateDraft.current=draft;setDuplicateName(parsed.title);return}void createTask(parsed,trigger)}
 async function acceptDuplicate(){if(!duplicateName||disabled||submitting||draft!==duplicateDraft.current)return;const parsed=parseTodoInput(draft),trigger=duplicateTrigger.current;setDuplicateName(null);duplicateDraft.current=null;await createTask(parsed,trigger)}
 useLayoutEffect(()=>{if(!added||handledAdded.current===added.id)return;const active=document.activeElement;if(active!==document.body&&active!==added.trigger){handledAdded.current=added.id;return}const target=compact?addedNoticeRef.current:addedRowRef.current??addedNoticeRef.current;if(!target)return;target.focus({preventScroll:true});target.scrollIntoView({block:'center'});handledAdded.current=added.id},[added,rows,period,kind,view.category]);
 const category=view.category??'';
 const taskCategories=[...new Set(entries.filter(e=>purposeMatches(e)&&e.row.kind==='tasks'&&(!live||!['todo','tasks'].includes(kind)||todoClassification(e.row)===kind)).map(e=>String(e.row.data.stage??'').trim()).filter(Boolean))].sort((a,b)=>a.localeCompare(b,'ja'));
 const matches=e=>purposeMatches(e)&&actionPeriodMatches(e,period)&&(!kind||(live?todoClassification(e.row):e.row.kind)===kind)&&(!live||!['tasks','todo'].includes(kind)||!category||e.row.kind==='tasks'&&String(e.row.data.stage??'').trim()===category);
 if(live&&period==='completed')return <div className="concept-home">{undoNotice}{snoozeNotice}<h2 ref={landingHeading} tabIndex={-1}>完了済みのToDo・手続き {completed.length}件</h2><button type="button" className="button secondary" onClick={()=>patch({period:'all',kind:'',category:'',purpose:''})}>未完了の一覧へ</button><section className="concept-card" aria-label="完了済みのToDo・手続き"><CompletedList completed={completed} disabled={disabled} toggleTask={toggleTask} open={open} compactLabel/></section></div>;
 const howTo=<details><summary>表示・完了方法</summary><p className="concept-muted">期限の昇順、未確定は予定日の早い順、未設定は後ろ。同日は種類・項目名順。ToDo・手続き・採寸・確認事項はチェックで完了できます。採寸の数値や回答は項目名から編集できます。{purposeDemo||separateChores?'家事は別機能で実施を記録します。':'家事は実施を記録します。'}{(compact||streamlineTodo)&&'完了後は「元に戻す」で取消できます。'}</p></details>;
 const addOptions=<AddRecords add={kind=>add(kind,['free-task','tasks','measurements'].includes(kind)?addPurpose?.id:undefined)} disabled={disabled} kinds={[...recordKinds.filter(([k])=>['tasks','delivery','measurements','questions','chores'].includes(k)&&(!live||k!=='delivery')&&(!(purposeDemo||separateChores)||k!=='chores')),...(live?[['free-task','自由なToDo（詳細入力）']]:[])]} label={compact||streamlineTodo?'詳細追加':live?'詳細・種類を指定して追加':'やることを追加'}/>;
 const kindOptions=[['','全種類'],...todoClassifications,...(purposeDemo||separateChores?[]:[['chores','家事']])];
 const periodLabel={'due-now':'今日・期限超過',future:'今後の期限付き',upcoming:'近日（明日〜7日以内）',soon:'今日・7日以内'};
 const purposeOptions=purposeDemo&&<section className="concept-card" aria-label="ToDoの大分類"><p className="concept-muted">架空比較：目的別の表示。家事は別管理。分類変更はこの画面を開いている間だけ保持します。</p><div className="concept-chips" role="group" aria-label="目的別の絞り込み">{[['','全件'],...demoPurposes.map(p=>[p.id,p.name]),['unclassified','未分類']].map(([id,label])=><button type="button" key={id} aria-pressed={purpose===id} onClick={()=>patch({purpose:id,kind:'',category:'',period:'all'})}>{label} {entries.filter(e=>!id||(id==='unclassified'?e.purposeId===null:e.purposeId===id)).length}件</button>)}</div></section>;
 const activeFilters=[
  purpose&&(purpose==='unclassified'?'未分類':(purposeDemo?demoPurposes:sharedCatalog??[]).find(p=>p.id===purpose)?.name),
  period==='all'||period==='soon'&&!kind&&!category&&!purpose?'':periodLabel[period]??groups[period],
  kind&&kindOptions.find(([key])=>key===kind)?.[1],category
 ].filter(Boolean).join(' ／ ');
 function selectSharedPurpose(event){
  const value=event.currentTarget.value;
  const details=streamlineTodo?event.currentTarget.closest('details'):null;
  patch({purpose:value,kind:'',category:'',period:'all'});
  if(details){details.open=false;details.querySelector('summary')?.focus({preventScroll:true})}
 }
 const purposePanel=purposeControls&&<section className="concept-card" aria-label="共有の目的分類">{!streamlineTodo&&sharedProjection.invalid&&<p role="status">目的分類を読み取れません。元の記録は保持されています。従来のToDo一覧を表示しています。</p>}{sharedPurpose&&<label>大分類で絞り込む<select aria-label="大分類で絞り込む" value={purpose} onChange={selectSharedPurpose}><option value="">すべての目的（{entries.length}件）</option>{sharedCatalog.map(p=><option key={p.id} value={p.id}>{p.name}（{entries.filter(e=>e.purposeId===p.id).length}件）</option>)}<option value="unclassified">未分類（{entries.filter(e=>e.purposeId===null).length}件）</option></select></label>}{purposeControls}</section>;
 const filters=<details className="compact-filter-details"><summary>{compact?'絞り込み':activeFilters?'詳細フィルター（指定中）':'詳細フィルター'}</summary>{compact&&purposeOptions}{streamlineTodo&&purposePanel}<div className="concept-chips">{[...(period==='due-now'?[['due-now','今日・期限超過']]:[]),...(period==='future'?[['future','今後の期限付き']]:[]),['overdue','期限超過'],['today','今日'],...(cards?[['upcoming','近日（明日〜7日以内）']]:[]),['unset','期限なし・未確定']].map(([key,label])=><button key={key} aria-pressed={period===key} onClick={()=>patch({period:key})}>{label}</button>)}</div>
 <div className="concept-chips" role="group" aria-label="ToDoの種類">{kindOptions.map(([key,label])=><button key={key} aria-pressed={kind===key} onClick={()=>patch({kind:key,category:''})}>{label}</button>)}</div>
 {live&&['tasks','todo'].includes(kind)&&<label>ToDoの分類<select aria-label="ToDoの分類" value={category} onChange={e=>patch({category:e.target.value})}><option value="">すべての分類</option>{purposeDemo&&category&&!taskCategories.includes(category)&&<option value={category}>{category}（0件）</option>}{taskCategories.map(n=><option key={n} value={n}>{n}</option>)}</select></label>}</details>;
 return <div className="concept-home">{undoNotice}{snoozeNotice}<h2 ref={landingHeading} tabIndex={-1}>{live?'ToDoリスト':'やること'}{live?` ${entries.filter(matches).length}件`:null}</h2>{live?(compact||streamlineTodo?null:howTo):<p className="concept-muted">期限の昇順、未確定は予定日の早い順、未設定は後ろ。同日は種類・項目名順（時刻は未管理）。完了・受取・家事の実施は既存画面で記録します。</p>}
 {live&&showAdded&&<section className={"concept-card"+(compact?" todo-add-receipt":"")} aria-label="ToDoの追加結果" tabIndex={-1} ref={addedNoticeRef}>{compact?<p role="status" className="todo-add-success"><span>ToDoを追加しました。</span>{added.cleared&&<span>絞り込みを解除して全件を表示中</span>}<span className="todo-compact-title">「{added.name}」</span></p>:<p role="status">「{added.name}」を追加しました。{added.url&&<>リンクも保存しました。<a href={added.url} target="_blank" rel="noopener noreferrer">リンクを開く ↗</a></>}</p>}<button type="button" className="button secondary" disabled={disabled||!addedRow||todoCompleted(addedRow)} onClick={()=>{patch({period:'all',kind:'',category:'',purpose:''});requestAnimationFrame(()=>{const target=addedRowRef.current;if(target){if(compact)setAdded(null);requestAnimationFrame(()=>{target.focus({preventScroll:true});target.scrollIntoView({block:'center'})})}})}}>追加したToDoを見る</button><button type="button" className="button secondary" disabled={disabled||!addedRow||todoCompleted(addedRow)} onClick={event=>open('tasks',addedRow,'edit-due',event.currentTarget)}>{addedRow?.data.due?'期限を変更':'期限を設定'}</button><button type="button" className="button secondary" onClick={()=>{setAdded(null);if(compact)requestAnimationFrame(()=>draftInput.current?.focus({preventScroll:true}))}}>閉じる</button></section>}
 {!compact&&purposeOptions}
 {!streamlineTodo&&purposePanel}
 {streamlineTodo&&sharedProjection.invalid&&<p role="status">目的分類を読み取れません。元の記録は保持されています。従来のToDo一覧を表示しています。</p>}
 {live&&<form className={"concept-card"+(streamlineTodo?" todo-standard-entry":"")} aria-label="ToDoの直接追加" onSubmit={submitTask}>{addPurpose&&<p className="concept-muted">追加先：{addPurpose.name}</p>}<label>{compact&&purposeDemo?null:'やることを入力'}<input aria-label={compact&&purposeDemo?'やることを入力':undefined} ref={draftInput} value={draft} onChange={e=>setDraft(e.target.value)} maxLength={2000} disabled={disabled||submitting} placeholder={compact&&purposeDemo?'やることを入力':'例：病院を予約する（URLの貼り付けも可）'}/></label><button className="button primary" type="submit" disabled={disabled||submitting||!draft.trim()}>追加</button></form>}
 {live&&duplicateName&&<Modal title="同じ名前の項目を確認" close={cancelDuplicate} busy={submitting} initialFocusRef={duplicateCancel}><p>同じ名前の未完了項目が{duplicateEntries.length}件あります。種類・期限を確認し、別の予定なら追加できます。</p><ul className="duplicate-task-list">{duplicateEntries.map(entry=><li key={entry.row.key}><strong>{title(entry.row)}</strong><br/>{type(entry.row)} ／ {entry.day||entry.relative||"期限なし・未確定"}</li>)}</ul><div className="record-actions"><button ref={duplicateCancel} type="button" className="button secondary" onClick={cancelDuplicate}>入力を続ける</button><button type="button" className="button primary" disabled={disabled||submitting} onClick={()=>void acceptDuplicate()}>それでも追加</button></div></Modal>}
 {!compact&&!streamlineTodo&&addOptions}
 {live?<><div className="concept-chips"><button type="button" aria-pressed={period==='soon'&&!kind&&!category&&!purpose} onClick={()=>patch({period:'soon',kind:'',category:'',purpose:''})}>今日・7日以内</button><button type="button" aria-pressed={period==='all'&&!kind&&!category&&!purpose} onClick={()=>patch({period:'all',kind:'',category:'',purpose:''})}>全件</button></div>
 {(compact||streamlineTodo)&&activeFilters&&<p className="todo-active-filters" role="status">絞り込み中：{activeFilters}</p>}
 {compact&&<div className="todo-extra-actions">{addOptions}{filters}</div>}
 {streamlineTodo&&<div className="todo-standard-tools">{addOptions}{filters}</div>}
 {!compact&&!streamlineTodo&&filters}
</>:<> <div className="concept-chips">{[['soon','今日・7日以内'],['overdue','期限超過'],['today','今日'],...(cards?[['upcoming','近日']]:[]),['unset','期限なし・未確定'],['all','全件']].map(([key,label])=><button key={key} aria-pressed={period===key} onClick={()=>patch({period:key})}>{label}</button>)}</div>
 <div className="concept-chips">{[['','全種類'],['tasks','手続き'],['chores','家事'],['delivery','配送'],['measurements','採寸'],['questions','確認事項'],['network','住まいの確認']].map(([key,label])=><button key={key} aria-pressed={kind===key} onClick={()=>patch({kind:key,category:''})}>{label}</button>)}</div>
 </>}
 {compactPurpose&&purposeEditor&&<Modal title="大分類を変更" close={closePurpose} busy={false} initialFocusRef={purposeSelected}><p>{title(purposeEditor.row)}</p><p className="concept-muted">現在：{purposeEditor.purposeName}（架空比較・再読込で初期化）</p><div className="concept-add-grid todo-purpose-options">{[['','未分類'],...demoPurposes.map(p=>[p.id,p.name])].map(([id,name])=><button type="button" key={id} ref={(purposeEditor.purposeId??'')===id?purposeSelected:undefined} aria-pressed={(purposeEditor.purposeId??'')===id} onClick={()=>{if((purposeEditor.purposeId??'')!==id)changePurpose(purposeEditor,id);closePurpose()}}>{(purposeEditor.purposeId??'')===id&&<span aria-hidden="true">✓ </span>}{name}</button>)}</div><button type="button" className="button secondary" onClick={closePurpose}>キャンセル</button></Modal>}
 {showMove&&<section className="concept-card" aria-label="大分類の変更結果">
  <p role="status">「{moved.title}」の大分類を「{moved.label}」に変更しました。</p>
  <button type="button" ref={moveTarget} className="button secondary" onClick={followMove}>{moved.label}で見る</button>
 </section>}
 {live&&!compact&&!streamlineTodo&&<div className="todo-state-help"><p>完了後は「元に戻す」で取消できます。</p><button type="button" className="button secondary" onClick={()=>patch({period:'completed',kind:'',category:''} )}>完了済みを見る（{completed.length}件）</button></div>}
 {Object.entries(groups).map(([key,label])=>{const selected=entries.filter(e=>e.group===key&&matches(e));return selected.length>0&&<section className="concept-card" key={key}><h3>{label} {selected.length}件</h3>{selected.map(e=>{const snoozable=live&&snoozeTask&&['overdue','today'].includes(e.group)&&snoozePatch(e.row,meta,todayIn(meta.timezone),1);const line=live&&todoCheckable(e.row)?<div className={"todo-state-row"+(compactPurpose?" todo-purpose-inline-row":"")} key={e.row.key}><button type="button" className="button secondary todo-toggle todo-toggle-open" aria-label={title(e.row)+'を完了'} disabled={disabled} onClick={event=>void completeTask(e.row,event.currentTarget)}><span aria-hidden="true">□</span><span className="todo-toggle-label">完了</span></button><ActionLine grouped={streamlineTodo} compact={compact} entry={e} open={open} targetRef={e.row.kind==='tasks'&&e.row.data.id===added?.id?addedRowRef:undefined}/>{compactPurpose?<button type="button" className="button secondary todo-purpose-inline" aria-label={title(e.row)+'の大分類を変更（現在：'+e.purposeName+'）'} ref={!showMove&&e.row.key===moved?.key?moveTarget:undefined} onClick={event=>{purposeTrigger.current=event.currentTarget;setPurposeEditor(e)}}><span>{e.purposeName}</span><small>変更</small></button>:purposeDemo&&<label className="todo-purpose-select">大分類<select aria-label={title(e.row)+'の大分類'} ref={!showMove&&e.row.key===moved?.key?moveTarget:undefined} value={e.purposeId??''} onChange={event=>changePurpose(e,event.target.value)}><option value="">未分類</option>{demoPurposes.map(p=><option key={p.id} value={p.id}>{p.name}</option>)}</select></label>}</div>:<ActionLine grouped={streamlineTodo} compact={compact} entry={e} open={open} actionHint={live}/>;return snoozable?<div className="todo-snooze-row" key={e.row.key}>{line}<div className="todo-snooze-actions" role="group" aria-label={title(e.row)+'の期限を先送り'}><span>期限を</span><button type="button" className="button secondary" disabled={disabled} aria-label={title(e.row)+'の期限を明日へ移す'} onClick={()=>void snooze(e,1)}>明日へ</button><button type="button" className="button secondary" disabled={disabled} aria-label={title(e.row)+'の期限を1週間後へ移す'} onClick={()=>void snooze(e,7)}>1週間後へ</button></div></div>:<div key={e.row.key} className="todo-line-wrap">{line}</div>})}</section>})}
 {!entries.some(matches)&&<section className="concept-card"><p>該当する予定はありません。</p>{live&&<button className="button primary" disabled={disabled} onClick={()=>add('free-task')}>ToDoを登録</button>}<button className="button secondary" onClick={()=>patch({period:'all',kind:'',category:'',purpose:''})}>全件を見る</button></section>}
 {(compact||streamlineTodo)&&howTo}
 {streamlineTodo&&<button type="button" className="button secondary" onClick={()=>patch({period:'completed',kind:'',category:''})}>完了済みを見る（{completed.length}件）</button>}
 {live&&!streamlineTodo&&(!compact||completed.length>0)&&<details className="concept-card"><summary>完了済みのToDo・手続き（{completed.length}件）</summary><CompletedList completed={completed} disabled={disabled} toggleTask={toggleTask} open={open}/></details>}
 <button className="button secondary" onClick={()=>purposeDemo?patch({purpose:'move',period:'all',kind:'',category:''}):open('preparation')}>{live?'引っ越し準備':'準備の追加・確認・完了履歴'}</button>{!live&&<button className="button secondary" onClick={()=>open('network',undefined,'open')}>住まいの未確認記録（旧ネット・防犯）</button>}<button data-chores-entry="" className="button secondary" onClick={()=>open('chores')}>{live?'家事（掃除・履歴）':'家事の追加・実施履歴'}</button>
 </div>;
}
const searchKinds=['items','tasks','chores','delivery','measurements','questions','network','guides','contacts'];
export function ConceptDirectory({sharedCatalog=null,notebookDemo=false,initialHousingOpen=false,initialContractsOpen=false,standardDemo=false,normalDailyHome=false,unifiedLivingDemo=false,openRecord,focusHeading=false,focusAi=false,splitHome=false,hiddenNavigation=null,live=false,liveUid=null,reviewDemo=false,rows,meta,stage,query,setQuery,open,disabled,add}){
 const directoryHeading=useRef(null),memoJump=useRef(null),contactJump=useRef(null),directoryRoot=useRef(null),aiJump=useRef(null);
 const [memoOpen,setMemoOpen]=useState(false),[communicationOpen,setCommunicationOpen]=useState(false),[aiOpen,setAiOpen]=useState(false),[groupedActive,setGroupedActive]=useState(standardDemo),[searchLimit,setSearchLimit]=useState(20);
 const memoTrigger=useRef(null),aiTrigger=useRef(null);
 const restoreTile=ref=>requestAnimationFrame(()=>{if(ref.current?.isConnected)ref.current.focus({preventScroll:true})});
 const closeMemo=()=>{setMemoOpen(false);restoreTile(memoTrigger)};
 const closeAi=()=>{setAiOpen(false);restoreTile(aiTrigger)};
 const communicationTrigger=useRef(null);
 const closeCommunication=()=>{setCommunicationOpen(false);requestAnimationFrame(()=>{const trigger=communicationTrigger.current;if(trigger?.isConnected){trigger.focus({preventScroll:true});trigger.scrollIntoView({block:'nearest'})}})};
 const communicationDemo=Boolean(unifiedLivingDemo&&reviewDemo&&liveUid&&splitHome&&new URLSearchParams(location.search).get('home-variant')==='daily'&&new URLSearchParams(location.search).get('communication')==='compare');
 useLayoutEffect(()=>{if(splitHome&&focusHeading)directoryHeading.current?.focus({preventScroll:true})},[splitHome,focusHeading]);
 const jumpTo=ref=>{
  const target=ref.current,root=directoryRoot.current,scroller=document.scrollingElement;
  if(!target||!root||!scroller)return;
  // A short section at the end of the directory cannot reach the viewport top
  // without enough trailing space. Add only the missing amount on explicit jumps.
  const margin=parseFloat(getComputedStyle(target).scrollMarginTop)||0;
  const destination=window.scrollY+target.getBoundingClientRect().top-margin;
  const missing=Math.ceil(destination-(scroller.scrollHeight-scroller.clientHeight));
  if(missing>0)root.style.paddingBottom=(parseFloat(getComputedStyle(root).paddingBottom)||0)+missing+2+'px';
  target.focus({preventScroll:true});target.scrollIntoView({block:'start',behavior:'instant'});
 };
 const dailyReview=Boolean(reviewDemo&&liveUid&&splitHome&&new URLSearchParams(location.search).get('home-variant')==='daily');
 const aiComparison=Boolean(dailyReview&&['link','directory'].includes(new URLSearchParams(location.search).get('daily-ai')));
 const topAi=Boolean(aiComparison||normalDailyHome&&!reviewDemo&&splitHome||standardDemo);
 useEffect(()=>{
  if(!focusAi||!topAi)return;
  const frame=requestAnimationFrame(()=>{
   const summary=aiJump.current?.querySelector('summary');
   if(!summary)return;
   summary.parentElement.open=true;summary.focus({preventScroll:true});summary.scrollIntoView({block:'start'});
  });
  return ()=>cancelAnimationFrame(frame);
 },[focusAi,topAi]);
 const memoRows=live?rows.filter(r=>r.kind==='guides'&&listMatchesStatus('guides',r.data,'guide-memo')):[];
 const terms=searchTerms(normalizeSearch(query)),records=rows.filter(r=>searchKinds.includes(r.kind)&&!(r.kind==='questions'&&r.data.to===feedbackMarker)),results=terms.length?records.filter(r=>matcher(r.data,categoryNameForList(r.kind,meta)(r.data),terms)):[];
 const count=(kind,filter='')=>records.filter(r=>r.kind===kind&&listMatchesStatus(kind,r.data,filter)).length;
 const go=(row,trigger)=>{setQuery('');setSearchLimit(20);return row.kind==='chores'?open('chores',undefined,'all'):open(row.kind,row,row.kind==='guides'&&listMatchesStatus('guides',row.data,'guide-cost')?'guide-cost':'',trigger)};
 const link=(kind,label,filter='')=><button className="concept-line" onClick={()=>open(kind,undefined,filter)}><span>{label}</span><strong>{count(kind,filter)}件 ›</strong></button>;
 return <div className={"concept-home"+(groupedActive?" standard-living-directory":"")} ref={directoryRoot}><h2 ref={directoryHeading} tabIndex={splitHome?-1:undefined}>{live&&!splitHome?'メモ':'暮らし'}</h2>{splitHome&&!dailyReview&&!standardDemo&&!groupedActive&&<div className="concept-chips" role="group" aria-label="暮らしのショートカット"><button type="button" onClick={()=>jumpTo(memoJump)}>メモ一覧</button><button type="button" onClick={()=>jumpTo(contactJump)}>連絡先一覧</button></div>}{splitHome&&!groupedActive&&hiddenNavigation}{!live&&<p className="concept-muted">購入品・契約・設備・住まいの記録</p>}
 {topAi&&!groupedActive&&<div ref={aiJump} className="living-ai-entry"><LiveAIConsult rows={rows} meta={meta}/></div>}
 {(dailyReview||live&&splitHome&&!reviewDemo)&&<label className={groupedActive?"living-accessible-label":undefined} htmlFor="living-search">保存済みの記録を検索</label>}
 <input id={dailyReview||live&&splitHome&&!reviewDemo?'living-search':undefined} aria-label={live?'保存済みの記録を検索':'暮らしの項目を検索'} aria-describedby={live&&splitHome&&!reviewDemo?'living-search-scope':undefined} type="search" value={query} onChange={e=>{setQuery(e.target.value);setSearchLimit(20)}} placeholder={groupedActive?"記録を検索（品目・契約など）":"品目・契約・手続き・家事など"}/>
 {groupedActive&&live&&splitHome&&!reviewDemo&&<p className="concept-muted living-search-hint">記録のみ検索・非表示は全機能から</p>}
 {live&&splitHome&&!reviewDemo&&<p id="living-search-scope" className={"concept-muted"+(groupedActive?" living-accessible-label":"")}>検索対象は保存済みの記録です。機能名や間取り画像は対象外です。非表示の機能は暮らしの「すべての機能を見る」から開けます。</p>}
 {!live&&<p className="concept-muted">保存済みの品目・手続き・家事・配送・採寸・確認・契約・連絡先を検索。間取り画像・改善要望は対象外。</p>}
 {terms.length>0&&<section className="concept-card" aria-label="横断検索結果"><h3>検索結果 {results.length}件</h3>{results.length>0&&<p className="concept-muted" role="status">{Math.min(searchLimit,results.length)} / {results.length}件を表示</p>}{results.slice(0,searchLimit).map(row=><button className="concept-line" key={row.key} onClick={event=>go(row,event.currentTarget)}><span><small>{type(row)}{row.kind==='chores'?'（家事一覧を開く）':'（確認・編集）'}</small>{title(row)}</span>›</button>)}{results.length>searchLimit&&<button type="button" className="button secondary" onClick={()=>setSearchLimit(limit=>limit+20)}>さらに20件表示（残り{results.length-searchLimit}件）</button>}{results.length>0&&<button type="button" className="button secondary" onClick={()=>{setQuery('');setSearchLimit(20)}}>検索を解除</button>}{!results.length&&<><p>見つかりませんでした。</p><AddRecords add={add} disabled={disabled} kinds={live?recordKinds.filter(([k])=>k!=='delivery'):recordKinds} query={query} label="登録先を選んで追加"/><button className="button secondary" onClick={()=>setQuery('')}>検索を解除・登録先を選ぶ</button></>}</section>}
 {live?<>{splitHome&&<PortalCategories sharedCatalog={sharedCatalog} notebookDemo={notebookDemo} initialHousingOpen={initialHousingOpen} initialContractsOpen={initialContractsOpen} standardDemo={standardDemo} onGroupedChange={setGroupedActive} openAi={trigger=>{aiTrigger.current=trigger;setAiOpen(true)}} add={add} allowGrouped={normalDailyHome&&!reviewDemo} unifiedLivingDemo={unifiedLivingDemo} communicationDemo={communicationDemo} openCommunication={trigger=>{communicationTrigger.current=trigger;setCommunicationOpen(true)}} openMemo={trigger=>{memoTrigger.current=trigger;setMemoOpen(true)}} openRecord={openRecord} liveUid={liveUid} reviewDemo={reviewDemo} rows={rows} meta={meta} open={open} disabled={disabled} dashboard compact directory/>}{groupedActive?<>{memoOpen&&<Modal title="メモ・リンク" close={closeMemo} busy={false}><MemoBrowser hideHeading rows={memoRows} meta={meta} open={(...args)=>{setMemoOpen(false);open(...args)}} add={kind=>{setMemoOpen(false);add(kind)}} disabled={disabled} openContracts={()=>{setMemoOpen(false);open('other',undefined,'entry:contracts')}}/></Modal>}{aiOpen&&<Modal title="AIに相談" close={closeAi} busy={false}><LiveAIConsult rows={rows} meta={meta} initialOpen/></Modal>}</>:dailyReview?<>{unifiedLivingDemo?<>{communicationDemo&&communicationOpen&&<ReviewCommunication close={closeCommunication}/>}{memoOpen&&<Modal title="メモ・リンク" close={()=>setMemoOpen(false)} busy={false}><MemoBrowser hideHeading rows={memoRows} meta={meta} open={(...args)=>{setMemoOpen(false);open(...args)}} add={kind=>{setMemoOpen(false);add(kind)}} disabled={disabled} openContracts={()=>{setMemoOpen(false);open('other',undefined,'entry:contracts')}}/></Modal>}</>:<details className="concept-card"><summary>メモ・リンクを探す</summary><MemoBrowser rows={memoRows} meta={meta} open={open} add={add} disabled={disabled} openContracts={live?()=>open('other',undefined,'entry:contracts'):null}/></details>}{!topAi&&<LiveAIConsult rows={rows} meta={meta}/>}</>:splitHome?<div ref={memoJump} tabIndex={-1} className="living-jump-target"><MemoBrowser rows={memoRows} meta={meta} open={open} add={add} disabled={disabled} openContracts={live?()=>open('other',undefined,'entry:contracts'):null}/></div>:<MemoBrowser rows={memoRows} meta={meta} open={open} add={add} disabled={disabled} openContracts={live?()=>open('other',undefined,'entry:contracts'):null}/>}{!dailyReview&&!groupedActive&&<section className="concept-card"><h3 ref={contactJump} tabIndex={splitHome?-1:undefined} className={splitHome?"living-jump-target":undefined}>連絡先</h3>{link('contacts','連絡先')}<button className="concept-line" disabled={disabled} onClick={()=>add('contacts')}>連絡先を追加 ›</button></section>}{!splitHome&&<p className="concept-muted">固定費・間取り・購入予算などはホームの「すべての機能」から開けます。</p>}</>:<><section className="concept-card"><h3>購入品</h3>{link('items','購入品・比較・注文管理')}<button className="concept-line" disabled={disabled} onClick={()=>add('items')}>購入品を追加 ›</button></section><section className="concept-card"><h3>契約・設備</h3>{link('guides','契約・設備メモ','guide-memo')}<button className="concept-line" disabled={disabled} onClick={()=>add('guides')}>契約・設備メモを追加 ›</button></section><section className="concept-card"><h3>住まい・連絡先</h3>{link('contacts','連絡先')}<button className="concept-line" onClick={()=>open('floorplan')}>間取り ›</button>{link('network','確認済みの住まいの記録','done')}<p className="concept-muted">未確認の住まい・採寸・配送の作業は「やること」にあります。</p></section></>}
 </div>;
}
export function PurchaseBudgetOverview({rows}){
 const items=rows.filter(r=>r.kind==='items').map(r=>r.data),sums=budget(items),missing=missingEstimateCount(items);
 return <><p>支出見込み <strong>{yen(sums.actual+sums.pending)}</strong></p><div className="concept-split"><div>実額<strong>{yen(sums.actual)}</strong></div><div>残りの仮予算<strong>{yen(sums.pending)}</strong></div></div>{missing>0&&<p className="concept-muted">金額未入力の購入対象 {missing}件を除く</p>}</>;
}
const purposePercent=new Intl.NumberFormat('ja-JP',{style:'percent',maximumFractionDigits:1});
function PurposeBudgetGroups({totals,openPurpose}){
 const {groups,unclassifiedShare}=purchasePurposeDisplay(totals);
 return <>{groups.map(g=>{
  const id=g.id??'unclassified',label=g.name+'の購入予算';
  const contents=<><span>{g.name}<small>{g.count}件 ／ 金額未入力 {g.missingEstimate}件</small><small>実額 {yen(g.actual)} ／ 仮予算 {yen(g.pending)}</small>{g.id===null&&<small>判明金額の割合：{unclassifiedShare===null?'算出できません':purposePercent.format(unclassifiedShare)}</small>}{openPurpose&&<small>購入品一覧を見る ›</small>}</span><strong>{yen(g.actual+g.pending)}</strong></>;
  return openPurpose?<div key={id} role="group" aria-label={label}><button type="button" className="concept-line" aria-label={g.name+'の購入品一覧を見る'} onClick={()=>openPurpose(id)}>{contents}</button></div>:<div key={id} className="concept-line" role="group" aria-label={label}>{contents}</div>;
 })}<p className="concept-muted">割合は全目的の実額＋仮予算の判明額が分母です（金額未入力を除く）。{openPurpose&&'一覧には集計対象外の品目も表示されます。'}</p></>;
}
function ReviewPurchasePurpose({rows}){
 const [primary,setPrimary]=useState(()=>new Map([['items~review-table','move'],['items~review-fridge','move'],['items~review-washer','move'],['items~review-bed','daily']]));
 const totals=purchasePurposeTotals(rows,demoPurposes,primary);
 const items=rows.filter(r=>r.kind==='items'&&!r.deleted&&includesPurchase(r.data));
 const assign=(key,id)=>setPrimary(previous=>{const next=new Map(previous);if(id)next.set(key,id);else next.delete(key);return next});
 return <section className="concept-card" aria-label="目的別の購入予算"><h3>目的別予算（架空比較）</h3><p className="concept-muted">購入品の主計上先を1つだけ選びます。実データには接続せず、画面を離れると分類変更は失われます。</p><p>全目的の支出見込み <strong>{yen(totals.total.actual+totals.total.pending)}</strong></p><PurposeBudgetGroups totals={totals}/><details><summary>購入品の目的を変更</summary>{items.map(r=><label className="todo-purpose-select" key={r.key}>{r.data.name}<select aria-label={r.data.name+'の購入目的'} value={primary.get(r.key)??''} onChange={e=>assign(r.key,e.target.value)}><option value="">未分類</option>{demoPurposes.map(p=><option value={p.id} key={p.id}>{p.name}</option>)}</select></label>)}</details><p className="concept-muted">購入予算の内訳です。家計簿の実支出や給付金とは合算しません。</p></section>;
}
function SharedPurchasePurpose({rows,catalog,open}){
 const {totals,invalid}=readSharedPurchaseTotals(rows,catalog);
 if(invalid)return <p role="status">目的分類を読み取れません。元の記録は保持されています。従来の購入予算をご確認ください。</p>;
 return <><p>全目的の支出見込み <strong>{yen(totals.total.actual+totals.total.pending)}</strong></p><PurposeBudgetGroups totals={totals} openPurpose={catalog.length?id=>open('items',undefined,'purpose:'+id):undefined}/>{totals.unknownAssignments.length>0&&<p role="status">以前の分類を確認してください（{totals.unknownAssignments.length}件）。未分類に含めています。</p>}<details><summary>購入品の大分類を確認・編集</summary>{rows.filter(r=>r.kind==='items'&&!r.deleted&&includesPurchase(r.data)).map(r=><button key={r.key} type="button" className="concept-line" onClick={()=>open('items',r)}><span>{r.data.name}<small>{catalog.find(p=>p.id===r.data.purposeId)?.name??'未分類'}</small></span><span>編集 ›</span></button>)}</details></>;
}
export function ConceptMoney({live=false,purposeBudgetDemo=false,sharedCatalog=null,purposeControls=null,rows,meta,open}){
 const items=rows.filter(r=>r.kind==='items').map(r=>r.data),sums=budget(items),targets=items.filter(includesPurchase),missing=missingEstimateCount(items);
 return <div className="concept-home"><h2>{live?'購入予算':'お金'}</h2>
 <section className="concept-card" aria-label="買い物予算"><h3>家具・家電などの購入予算</h3><p>支出見込み</p><strong className="concept-total">{yen(sums.actual+sums.pending)}</strong>{missing>0&&<p className="concept-muted">金額未入力の購入対象 {missing}件を除く</p>}<div className="concept-split"><div>実額<strong>{yen(sums.actual)}</strong></div><div>残りの仮予算<strong>{yen(sums.pending)}</strong></div></div><p>実額入力済み {targets.filter(hasActual).length}/{targets.length}件（購入対象）{missing?' ／ 金額未入力 '+missing+'件を除く':''}</p><details><summary>分類別の内訳</summary>{budgetBreakdown(rows,meta).map(g=><p key={g.category}>{g.category}：{yen(g.sums.actual+g.sums.pending)}</p>)}</details><button className="button secondary" onClick={()=>open('items')}>購入管理を開く</button></section>
 {purposeBudgetDemo&&<ReviewPurchasePurpose rows={rows}/>}
 {purposeControls&&<section className="concept-card" aria-label="共有の目的別購入予算"><h3>目的別の購入予算</h3>{Array.isArray(sharedCatalog)&&<SharedPurchasePurpose rows={rows} catalog={sharedCatalog} open={open}/>}<p className="concept-muted">購入品一覧の複数選択、または個別編集で大分類を選択します。家計簿の支出は合算しません。</p>{purposeControls}</section>}
 {!live&&<><LivingCostSummary rows={rows} open={open} edit={row=>open('guides',row,'guide-cost')}/><section className="concept-card"><h3>献立・家計簿</h3><AppLinks live={live}/><p className="concept-muted">家計簿の支出・固定費の最新値はここでは取得しません。購入予算と固定費は合算しません。</p></section></>}</div>;
}
