import {useEffect,useRef,useState} from 'react';
import {RAIL_GROUPS,RAIL_LIMIT,RAIL_AUTO_LINE_NAMES,RAIL_AUTO_ATTRIBUTION,RAIL_DEFAULT_LINES,RAIL_REFRESH_INTERVAL_MS,RAIL_RESUME_THROTTLE_MS,readRailLines,storeRailLines,railOfficialSources,fetchRailStatuses,summarizeRailView} from './home-rail.js';
import './home-rail.css';
function storage(){try{return localStorage}catch{return null}}
const timeLabel=value=>{const date=value?new Date(value):null;return date&&!Number.isNaN(+date)?new Intl.DateTimeFormat('ja-JP',{hour:'2-digit',minute:'2-digit',timeZone:'Asia/Tokyo'}).format(date):null};
export function HomeRail({demo=false,enabled=true}){
 const editable=!demo&&enabled;
 const [lines,setLines]=useState(()=>editable?readRailLines(storage()):[...RAIL_DEFAULT_LINES]);
 const [draft,setDraft]=useState(null),[choice,setChoice]=useState(''),[error,setError]=useState(false);
 const shown=editable?lines:[...RAIL_DEFAULT_LINES];
 const [sourcesOpen,setSourcesOpen]=useState(false);
 const sources=railOfficialSources(shown);
 const [rail,setRail]=useState({state:'idle',statuses:{},failedLines:[],fetchedAt:null,checkedAt:null});
 const [reload,setReload]=useState(0);
 const lastAttemptRef=useRef(0);
 const autoShown=shown.filter(line=>RAIL_AUTO_LINE_NAMES.includes(line));
 useEffect(()=>{
  if(!editable||!autoShown.length){setRail({state:'idle',statuses:{},failedLines:[],fetchedAt:null,checkedAt:null});return}
  let current=true;
  lastAttemptRef.current=Date.now();
  setRail(old=>({...old,state:'loading'}));
  fetchRailStatuses(autoShown)
   .then(result=>{if(current)setRail({state:'ready',...result,checkedAt:new Date().toISOString()})})
   .catch(()=>{if(current)setRail({state:'failed',statuses:{},failedLines:autoShown,fetchedAt:null,checkedAt:new Date().toISOString()})});
  return ()=>{current=false};
 },[editable,autoShown.join(','),reload]);
 useEffect(()=>{
  if(!editable||!autoShown.length)return;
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
 },[editable,autoShown.join(',')]);
 function save(){if(!storeRailLines(storage(),draft)){setError(true);return}setLines(draft);if(!draft.length)setSourcesOpen(false);setDraft(null);setChoice('');setError(false)}
 function move(index,offset){setDraft(old=>{const next=[...old],target=index+offset;if(target<0||target>=next.length)return old;[next[index],next[target]]=[next[target],next[index]];return next})}
 const fetched=timeLabel(rail.fetchedAt);
 const checked=editable&&autoShown.length>0?timeLabel(rail.checkedAt):null;
 const metaTime=fetched?`${fetched}時点${checked?`（確認 ${checked}）`:''}`:`情報日時なし${checked?`（確認 ${checked}）`:''}`;
 const view=summarizeRailView({shown,statuses:rail.statuses,state:rail.state,failedLines:rail.failedLines,demo});
 return <section className="concept-card daily-rail home-rail-custom" aria-label="運行情報">
 <div className="home-rail-head"><h2>運行情報</h2>{view.showChip&&<span className={'home-rail-chip'+(view.alerts.length?' is-alert':view.failedAny?'':' is-quiet')}>{view.chip}</span>}{editable&&<button className="button secondary home-rail-edit" type="button" aria-expanded={draft!==null} onClick={()=>{setDraft(draft===null?[...lines]:null);setChoice('');setError(false)}}>路線設定</button>}</div>
 {!shown.length&&<p className="home-rail-quiet">路線未設定</p>}
 {view.alerts.length>0&&<ul className="home-rail-alerts" aria-label="乱れている路線">{view.alerts.map(({line,status})=><li key={line}><strong>{line}</strong><span className="home-rail-alert-status">⚠ {status.status}</span>{status.text&&status.text!==status.status&&status.text!=='最新の一覧に掲載なし'?<small>{status.text}</small>:null}</li>)}</ul>}
 {view.quietGroups.map(([label,group])=><p key={label} className="home-rail-quiet">{group.join('・')} <strong>{label}</strong></p>)}
 {view.failed.length>0&&<p className="home-rail-unknown">{view.failed.join('・')} {view.failedLabel}</p>}
 {view.loadingLines.length>0&&<p className="home-rail-unknown">{view.loadingLines.join('・')} 取得中…</p>}
 {view.unfetched.length>0&&<p className="home-rail-unknown">{view.unfetched.join('・')} {view.unfetchedLabel}</p>}
 {shown.length>0&&<p className="home-rail-meta"><small>{metaTime}</small>{sources.length>0&&<button type="button" className="button secondary home-rail-toggle" aria-expanded={sourcesOpen} aria-label={'公式運行情報を確認：'+shown.join('・')} onClick={()=>setSourcesOpen(v=>!v)}>公式情報 {sourcesOpen?'⌃':'›'}</button>}{autoShown.length>0&&editable&&<button type="button" className="button secondary home-rail-toggle" disabled={view.loading} onClick={()=>setReload(n=>n+1)}>更新</button>}</p>}
 {sourcesOpen&&autoShown.length>0&&<p className="home-rail-source-note"><small>自動取得：{RAIL_AUTO_ATTRIBUTION}。遅延情報がない表示は平常の保証ではなく、正確性も保証されません。</small></p>}
 {sourcesOpen&&sources.length>0&&<ul className="home-rail-source-list" aria-label="登録路線の公式運行情報">{sources.map(source=><li key={source.url}><a href={source.url} target="_blank" rel="noopener noreferrer">{source.name} <span aria-hidden="true">↗</span><small>{source.lines.join('・')}</small></a></li>)}</ul>}
 {editable&&draft!==null&&<div className="home-rail-panel"><p>表示する路線（最大{RAIL_LIMIT}件）。都営地下鉄・日暮里・舎人ライナー・東京メトロ全線・京王新線・小田急小田原線は自動取得し、他の路線は公式運行情報へのリンクで確認します。</p>
 <ol aria-label="選択した路線">{draft.map((line,index)=><li key={line}><span>{line}</span><div><button type="button" className="button secondary" disabled={index===0} aria-label={line+'を上へ'} onClick={()=>move(index,-1)}>↑</button><button type="button" className="button secondary" disabled={index===draft.length-1} aria-label={line+'を下へ'} onClick={()=>move(index,1)}>↓</button><button type="button" className="button secondary" aria-label={line+'を削除'} onClick={()=>setDraft(old=>old.filter(v=>v!==line))}>削除</button></div></li>)}</ol>
 <div className="home-rail-add"><select aria-label="追加する路線" value={choice} onChange={e=>setChoice(e.target.value)} disabled={draft.length>=RAIL_LIMIT}><option value="">路線を選択</option>{Object.entries(RAIL_GROUPS).map(([group,names])=><optgroup key={group} label={group}>{names.filter(name=>!draft.includes(name)).map(name=><option key={name}>{name}</option>)}</optgroup>)}</select><button type="button" className="button secondary" disabled={!choice||draft.includes(choice)||draft.length>=RAIL_LIMIT} onClick={()=>{setDraft(old=>[...old,choice]);setChoice('')}}>追加</button></div>
 {error&&<p role="alert">端末に保存できません。設定は変更されていません。</p>}
 <div className="home-rail-add"><button type="button" className="button primary" onClick={save}>路線を保存</button><button type="button" className="button secondary" onClick={()=>{setDraft(null);setChoice('');setError(false)}}>取消</button></div></div>}
 </section>
}
