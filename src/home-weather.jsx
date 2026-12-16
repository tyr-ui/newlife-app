import {useEffect,useLayoutEffect,useRef,useState} from 'react';
import {cacheState,clothingHint,getWeather,readWeather,retryAfter,tokyoDay,weatherSymbol,weatherRegion,WEATHER_REGIONS,searchWeatherRegions} from './home-weather.js';
const tokyoWeekday=new Intl.DateTimeFormat('ja-JP',{timeZone:'Asia/Tokyo',weekday:'short'});
import './home-weather-visual.css';
import {HomeRail} from './home-rail.jsx';
const rainLabel=value=>value===null?'不明':value+'%';
function ClothingIcon({hint}){const coat=hint.includes('コート'),jacket=hint==='上着',short=hint==='薄手'||hint==='暑さ対策';return <svg className="home-clothing-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{coat||jacket?<><path d={coat?'M8 3 3 6 1 16l4 1 2-7-1 12h12l-1-12 2 7 4-1-2-10-5-3-4 3z':'M8 3 3 6 1 16l4 1 2-7v11h10V10l2 7 4-1-2-10-5-3-4 3z'}/><path d="M8 3l4 6 4-6M12 9v12M8 16h2m4 0h2"/></>:<path d={short?'M8 3 2 6l3 6 3-2v11h8V10l3 2 3-6-6-3a4 4 0 0 1-8 0z':'M8 3 3 6 1 19l4 1 3-10v11h8V10l3 10 4-1-2-13-5-3a4 4 0 0 1-8 0z'}/>}</svg>}
function storage(){try{return localStorage}catch{return null}}
const regionKey='newlife-weather-region-v1';
export function HomeWeather(props){
 const {demo=false,enabled=true}=props;
 const [selected,setSelected]=useState(()=>{try{return weatherRegion(storage()?.getItem(regionKey))}catch{return 'tokyo'}});
 const picker=useRef(null),restoreFocus=useRef(false);
 const region=demo||!enabled?'tokyo':selected;
 function changeRegion(event){
  const next=weatherRegion(event.currentTarget.dataset.region??event.currentTarget.value);
  if(next===selected)return;
  restoreFocus.current=document.activeElement===event.currentTarget||Boolean(event.currentTarget.dataset.region);
  setSelected(next);
  try{storage()?.setItem(regionKey,next)}catch{}
 }
 useLayoutEffect(()=>{if(restoreFocus.current){restoreFocus.current=false;picker.current?.focus({preventScroll:true})}},[region]);
 // Remount only the weather view on region changes: old in-flight results cannot update the new view.
 return <><RegionWeather key={region+':'+demo+':'+enabled} {...props} region={region} picker={picker} changeRegion={changeRegion}/><HomeRail key={demo+':'+enabled} demo={demo} enabled={enabled}/></>;
}
function RegionWeather({demo=false,enabled=true,today,weekday,onClock,region,picker,changeRegion}){
 const [entry,setEntry]=useState(()=>demo||!enabled?null:readWeather(storage(),Date.now(),region)),[status,setStatus]=useState('missing'),[now,setNow]=useState(Date.now),[loading,setLoading]=useState(false);
 const active=useRef(false),lock=useRef(false);
 const [searchOpen,setSearchOpen]=useState(false),[query,setQuery]=useState('');
 const searchInput=useRef(null),searchTrigger=useRef(null);
 useLayoutEffect(()=>{if(searchOpen)searchInput.current?.focus({preventScroll:true})},[searchOpen]);
 function closeSearch(){setSearchOpen(false);setQuery('');searchTrigger.current?.focus({preventScroll:true})}
 const matches=searchOpen?searchWeatherRegions(query):[];
 const [weekOpen,setWeekOpen]=useState(()=>{try{const saved=storage()?.getItem('newlife-weather-week-open');if(saved==='true'||saved==='false')return saved==='true';return window.innerWidth>=375&&parseFloat(getComputedStyle(document.documentElement).fontSize)<=20}catch{return false}});
 function toggleWeek(event){event.preventDefault();const next=!weekOpen;setWeekOpen(next);try{storage()?.setItem('newlife-weather-week-open',String(next))}catch{}}
 async function refresh(force=false){
  if(demo||!enabled||lock.current)return;
  lock.current=true;setLoading(true);
  try{const result=await getWeather({storage:storage(),force,region});if(active.current){setEntry(result.entry);setStatus(result.status);setNow(Date.now())}}
  finally{lock.current=false;if(active.current)setLoading(false)}
 }
 useEffect(()=>{
  active.current=true;
  if(!demo&&enabled){void refresh();const wake=()=>{if(document.visibilityState==='visible'){setNow(Date.now());void refresh()}};document.addEventListener('visibilitychange',wake);const timer=setInterval(wake,60000);return()=>{active.current=false;document.removeEventListener('visibilitychange',wake);clearInterval(timer)}}
  return()=>{active.current=false};
 },[demo,enabled]);
 // Share the existing visible-page clock with the parent; no new timer or request.
 useEffect(()=>{if(!demo&&enabled)onClock?.()},[now,demo,enabled,onClock]);
 const state=cacheState(entry,now),data=state==='missing'?null:entry,day=data?.days[0],sky=data?weatherSymbol(data.current.sky):null;
 // Use the same clock as the forecast, including when the parent stays mounted overnight.
 const date=demo||!enabled?today:tokyoDay(now),dayLabel=demo||!enabled?weekday:tokyoWeekday.format(now);
 const cooldown=retryAfter(storage(),now,region)>0;
 const age=state==='stale'?'古い予報':state==='fresh'?'取得済み':'未取得';
 const freshness=demo?'デモ・取得なし':!enabled?'試験環境・取得なし':loading?'取得中':[status==='failed'?'取得失敗':null,age].filter(Boolean).join('・');
 return <section className="concept-card daily-weather home-live-weather" aria-label="天気・服装">
 <div className="daily-date-strip"><time dateTime={date}>{date.replaceAll('-','/')}（{dayLabel}）</time>{demo||!enabled?<span>東京23区</span>:<select className="home-weather-region" aria-label="天気の地域" ref={picker} value={region} onChange={changeRegion}>{Object.entries(WEATHER_REGIONS).map(([id,place])=><option key={id} value={id}>{place.label}</option>)}</select>}{!demo&&enabled&&<button type="button" ref={searchTrigger} className="button secondary home-weather-search-toggle" aria-label="天気の地域を検索" aria-expanded={searchOpen} onClick={()=>searchOpen?closeSearch():setSearchOpen(true)}>検索</button>}{!demo&&<button type="button" className="button secondary home-weather-refresh" disabled={!enabled||loading||cooldown} onClick={()=>void refresh(true)} aria-label="天気を更新" title={cooldown?'5分間隔で更新できます':'天気を更新'}>↻</button>}</div>
 {searchOpen&&<section className="home-weather-search" aria-label="地域候補" onKeyDown={e=>{if(e.key==='Escape'){e.preventDefault();closeSearch()}}}><label>地域名・都道府県名<input ref={searchInput} type="search" value={query} onChange={e=>setQuery(e.target.value)} placeholder="例：北海道、なは" maxLength={60}/></label><p role="status">{matches.length}件（代表地点の予報）</p><div className="home-weather-search-results">{matches.map(([id,place])=><button type="button" className="button secondary" key={id} data-region={id} aria-pressed={id===region} onClick={e=>{if(id===region)closeSearch();else changeRegion(e)}}>{place.label}（{place.prefecture}）</button>)}</div><button type="button" className="button secondary" onClick={closeSearch}>閉じる</button></section>}
 <div className="home-weather-line">{data?<><div className="home-weather-current"><span className="home-weather-current-icon" aria-hidden="true">{sky[0]}</span><div><strong className="home-weather-temperature">{Math.round(data.current.temperature)}℃</strong><small className="home-weather-sky">{sky[1]}</small></div></div><div className="home-weather-day-values"><span aria-label={'最高'+Math.round(day.high)+'度 最低'+Math.round(day.low)+'度'}>最高 {Math.round(day.high)}° ／ 最低 {Math.round(day.low)}°</span><span aria-label={'最大降水確率'+rainLabel(day.rain)}>☂ {rainLabel(day.rain)}</span></div><div className="home-weather-clothing" aria-label="服装の目安"><ClothingIcon hint={clothingHint(day.high,day.low)}/><span>{clothingHint(day.high,day.low)}</span></div></>:<span>天気・服装 未取得</span>}</div>
 <div className="home-weather-meta"><small role="status">{freshness}{data?' ／ '+new Intl.DateTimeFormat('ja-JP',{timeZone:'Asia/Tokyo',month:'numeric',day:'numeric',hour:'2-digit',minute:'2-digit'}).format(data.fetchedAt):''}{!demo&&cooldown?' ／ 更新間隔5分':''}</small>{data&&<small className="home-weather-source">出典：<a href="https://open-meteo.com/" target="_blank" rel="noreferrer">Open-Meteo</a>（<a href="https://creativecommons.org/licenses/by/4.0/" target="_blank" rel="noreferrer">CC BY 4.0</a>・加工）</small>}</div>
 {data&&<details open={weekOpen}><summary onClick={toggleWeek}>週間予報</summary><div className="daily-week" role="group" aria-label="週間予報">{data.days.map((d,i)=><div key={d.day} role="group" aria-label={d.day+' '+weatherSymbol(d.sky)[1]+' 最高'+d.high+'度 最低'+d.low+'度 最大降水確率'+rainLabel(d.rain)}><span>{i===0?'今日':Number(d.day.slice(-2))+'日'}</span><span aria-hidden="true" className="daily-weather-symbol">{weatherSymbol(d.sky)[0]}</span><small>{Math.round(d.high)}°/{Math.round(d.low)}°</small><small>{rainLabel(d.rain)}</small></div>)}</div><small>降水確率は一日の最大値。服装は気温による目安です。</small></details>}
 
 </section>;
}
