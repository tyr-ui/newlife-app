import {useEffect,useRef,useState} from 'react';
import {RAIL_GROUPS,RAIL_LIMIT,RAIL_AUTO_LINE_NAMES,RAIL_AUTO_ATTRIBUTION,railSourceLabel,RAIL_DEFAULT_LINES,RAIL_REFRESH_INTERVAL_MS,RAIL_RESUME_THROTTLE_MS,readRailConfig,storeRailConfig,normalizeRailConfig,normalizeCustomRail,railOfficialSources,fetchRailStatuses,summarizeRailView} from './home-rail.js';
import './home-rail.css';
function storage(){try{return localStorage}catch{return null}}
const timeLabel=value=>{const date=value?new Date(value):null;return date&&!Number.isNaN(+date)?new Intl.DateTimeFormat('ja-JP',{month:'numeric',day:'numeric',hour:'2-digit',minute:'2-digit',timeZone:'Asia/Tokyo'}).format(date):null};
export function HomeRail({demo=false,enabled=true}){
 // Explicit review mode uses only public provider calls and in-memory route settings.
 const railReview=demo&&new URLSearchParams(location.search).get('rail')==='live';
 const editable=(!demo&&enabled)||railReview;
 const [config,setConfig]=useState(()=>!demo&&enabled?readRailConfig(storage()):normalizeRailConfig(null));
 const lines=config.lines;
 const [draft,setDraft]=useState(null),[choice,setChoice]=useState(''),[error,setError]=useState(false);
 const [draftCustom,setDraftCustom]=useState([]),[customName,setCustomName]=useState(''),[customUrl,setCustomUrl]=useState(''),[customError,setCustomError]=useState('');
 function closeEdit(){setDraft(null);setChoice('');setError(false);setDraftCustom([]);setCustomName('');setCustomUrl('');setCustomError('')}
 function openEdit(){if(draft!==null){closeEdit();return}setDraft([...lines]);setDraftCustom([...config.custom]);setChoice('');setError(false);setCustomError('')}
 function addCustom(){
  if(Object.values(RAIL_GROUPS).some(names=>names.includes(customName.trim()))){setCustomError('その路線は上の路線一覧から追加できます。');return}
  const row=normalizeCustomRail(customName,customUrl);
  if(!row){setCustomError('路線名と https:// から始まる運行情報ページのURLを確認してください。');return}
  if(draft.includes(row.name)){setCustomError('その路線は追加済みです。');return}
  if(draft.length>=RAIL_LIMIT)return;
  setDraftCustom(old=>[...old.filter(x=>x.name!==row.name),row]);setDraft(old=>[...old,row.name]);setCustomName('');setCustomUrl('');setCustomError('');
 }
 const shown=editable?lines:[...RAIL_DEFAULT_LINES];
 const [sourcesOpen,setSourcesOpen]=useState(false);
 const sources=railOfficialSources(shown,editable?config.custom:[]);
 const hasCustom=editable&&config.custom.length>0;
 const [rail,setRail]=useState({state:'idle',statuses:{},failedLines:[],fetchedAt:null,checkedAt:null});
 const [reload,setReload]=useState(0);
 const lastAttemptRef=useRef(0);
 const autoShown=shown.filter(line=>RAIL_AUTO_LINE_NAMES.includes(line));
 useEffect(()=>{
  if(!editable||!autoShown.length){setRail({state:'idle',statuses:{},failedLines:[],fetchedAt:null,checkedAt:null});return}
  let current=true;
  lastAttemptRef.current=Date.now();
  setRail({state:'loading',statuses:{},failedLines:[],fetchedAt:null,checkedAt:null});
  fetchRailStatuses(autoShown)
   .then(result=>{if(current)setRail({state:'ready',...result,checkedAt:new Date().toISOString()})})
   .catch(()=>{if(current)setRail({state:'failed',statuses:{},failedLines:autoShown,fetchedAt:null,checkedAt:new Date().toISOString()})});
  return ()=>{current=false};
 },[editable,autoShown.join(','),reload]);
 useEffect(()=>{
  if(!editable||railReview||!autoShown.length)return;
  const trigger=()=>{
   if(typeof document!=='undefined'&&document.visibilityState==='hidden')return;
   if(Date.now()-lastAttemptRef.current<RAIL_RESUME_THROTTLE_MS)return;
   setReload(n=>n+1);
  };
  const timer=window.setInterval(trigger,RAIL_REFRESH_INTERVAL_MS);
  document.addEventListener('visibilitychange',trigger);
  window.addEventListener('pageshow',trigger);
  return ()=>{
   window.clearInterval(timer);
   document.removeEventListener('visibilitychange',trigger);
   window.removeEventListener('pageshow',trigger);
  };
 },[editable,railReview,autoShown.join(',')]);
 function save(){const next=normalizeRailConfig({lines:draft,custom:draftCustom});if(!railReview&&!storeRailConfig(storage(),next)){setError(true);return}setConfig(next);if(!next.lines.length)setSourcesOpen(false);closeEdit()}
 function move(index,offset){setDraft(old=>{const next=[...old],target=index+offset;if(target<0||target>=next.length)return old;[next[index],next[target]]=[next[target],next[index]];return next})}
 const fetched=timeLabel(rail.fetchedAt);
 const checked=editable&&autoShown.length>0?timeLabel(rail.checkedAt):null;
 const metaTime=fetched?`${fetched}時点${checked?`（確認 ${checked}）`:''}`:`情報日時なし${checked?`（確認 ${checked}）`:''}`;
 const view=summarizeRailView({shown,statuses:rail.statuses,state:rail.state,failedLines:rail.failedLines,demo:demo&&!railReview});
 return <section className="concept-card daily-rail home-rail-custom" aria-label="運行情報">
 <div className="home-rail-head"><h2>運行情報</h2>{view.showChip&&<span className={'home-rail-chip'+(view.alerts.length?' is-alert':view.failedAny?'':' is-quiet')}>{view.chip}</span>}{editable&&<button className="button secondary home-rail-edit" type="button" aria-expanded={draft!==null} onClick={openEdit}>路線設定</button>}</div>
 {railReview&&<p className="home-rail-unknown">運行情報のみ実データ確認中（路線設定はこのデモを開いている間のみ）。</p>}
 {!shown.length&&<p className="home-rail-quiet">路線未設定</p>}
 {view.alerts.length>0&&<ul className="home-rail-alerts" aria-label="乱れている路線">{view.alerts.map(({line,status})=><li key={line}><strong>{line}{status.reference?'（Bot参考）':''}</strong><span className="home-rail-alert-status">⚠ {status.status}</span>{status.text&&status.text!==status.status&&status.text!=='最新の一覧に掲載なし'?<small>{status.text}</small>:null}</li>)}</ul>}
 {view.quietGroups.map(([label,group])=><p key={label} className="home-rail-quiet">{group.join('・')} <strong>{label}</strong></p>)}
 {view.uncertainGroups.map(([label,group])=><p key={label} className="home-rail-unknown">{group.join('・')} <strong>{label}</strong></p>)}
 {view.failed.length>0&&<p className="home-rail-unknown">{view.failed.join('・')} {view.failedLabel}</p>}
 {view.loadingLines.length>0&&<p className="home-rail-unknown">{view.loadingLines.join('・')} 取得中…</p>}
 {view.unfetched.length>0&&<p className="home-rail-unknown">{view.unfetched.join('・')} {view.unfetchedLabel}{editable&&view.unfetched.some(line=>!RAIL_AUTO_LINE_NAMES.includes(line))?'（リンクで確認）':''}</p>}
 {shown.length>0&&<p className="home-rail-meta"><small>{metaTime}</small>{sources.length>0&&<button type="button" className="button secondary home-rail-toggle" aria-expanded={sourcesOpen} aria-label={(hasCustom?'登録路線の情報リンクを確認：':'公式運行情報を確認：')+shown.join('・')} onClick={()=>setSourcesOpen(v=>!v)}>{hasCustom?'情報リンク':'公式情報'} {sourcesOpen?'⌃':'›'}</button>}{autoShown.length>0&&editable&&<button type="button" className="button secondary home-rail-toggle" disabled={view.loading} onClick={()=>setReload(n=>n+1)}>更新</button>}</p>}
 {sourcesOpen&&autoShown.length>0&&<p className="home-rail-source-note"><small>取得元：{RAIL_AUTO_ATTRIBUTION}。Bot未掲載は平常の保証ではありません。90分を超えたBot情報は運行未確認とします。</small></p>}
 {sourcesOpen&&sources.length>0&&<ul className="home-rail-source-list" aria-label={hasCustom?"登録路線の情報リンク":"登録路線の公式運行情報"}>{sources.map(source=><li key={source.url}><a href={source.url} target="_blank" rel="noopener noreferrer">{source.name} <span aria-hidden="true">↗</span><small>{source.lines.join('・')}</small></a></li>)}</ul>}
 {editable&&draft!==null&&<div className="home-rail-panel"><p>表示する路線（最大{RAIL_LIMIT}件）。公式API・Bot参考（非公式）・リンクのみを区別しています。一覧にない路線も追加できます。</p>
 <ol aria-label="選択した路線">{draft.map((line,index)=><li key={line}><span>{line} <small>（{railSourceLabel(line)}）</small></span><div><button type="button" className="button secondary" disabled={index===0} aria-label={line+'を上へ'} onClick={()=>move(index,-1)}>↑</button><button type="button" className="button secondary" disabled={index===draft.length-1} aria-label={line+'を下へ'} onClick={()=>move(index,1)}>↓</button><button type="button" className="button secondary" aria-label={line+'を削除'} onClick={()=>{setDraft(old=>old.filter(v=>v!==line));setDraftCustom(old=>old.filter(x=>x.name!==line))}}>削除</button></div></li>)}</ol>
 <div className="home-rail-add"><select aria-label="追加する路線" value={choice} onChange={e=>setChoice(e.target.value)} disabled={draft.length>=RAIL_LIMIT}><option value="">路線を選択</option>{Object.entries(RAIL_GROUPS).map(([group,names])=><optgroup key={group} label={group}>{names.filter(name=>!draft.includes(name)).map(name=><option key={name} value={name}>{name}（{railSourceLabel(name)}）</option>)}</optgroup>)}</select><button type="button" className="button secondary" disabled={!choice||draft.includes(choice)||draft.length>=RAIL_LIMIT} onClick={()=>{setDraft(old=>[...old,choice]);setChoice('')}}>追加</button></div>
 <details className="home-rail-custom-add"><summary>一覧にない路線を追加</summary><p>自動取得には対応しません。運行情報のページを登録してください。登録した路線を削除して保存するとURLも削除されます。</p><label>路線名<input value={customName} maxLength={60} onChange={e=>setCustomName(e.target.value)} disabled={draft.length>=RAIL_LIMIT}/></label><label>運行情報URL<input type="url" inputMode="url" value={customUrl} maxLength={2000} placeholder="https://" onChange={e=>setCustomUrl(e.target.value)} disabled={draft.length>=RAIL_LIMIT}/></label><button type="button" className="button secondary" disabled={draft.length>=RAIL_LIMIT||!customName.trim()||!customUrl.trim()} onClick={addCustom}>登録リンクの路線を追加</button>{customError&&<p role="alert">{customError}</p>}</details>
 {error&&<p role="alert">端末に保存できません。設定は変更されていません。</p>}
 <div className="home-rail-add"><button type="button" className="button primary" onClick={save}>路線を保存</button><button type="button" className="button secondary" onClick={closeEdit}>取消</button></div></div>}
 </section>
}
