import {useEffect,useRef,useState} from 'react';
import {cacheState,clothingHint,getWeather,readWeather,retryAfter,tokyoDay,weatherSymbol} from './home-weather.js';
const tokyoWeekday=new Intl.DateTimeFormat('ja-JP',{timeZone:'Asia/Tokyo',weekday:'short'});
const railLines=['京王新線'];
const rainLabel=value=>value===null?'不明':value+'%';
function storage(){try{return localStorage}catch{return null}}
export function HomeWeather({demo=false,enabled=true,today,weekday,onClock}){
 const [entry,setEntry]=useState(()=>demo?null:readWeather(storage())),[status,setStatus]=useState('missing'),[now,setNow]=useState(Date.now),[loading,setLoading]=useState(false);
 const active=useRef(false),lock=useRef(false);
 async function refresh(force=false){
  if(demo||!enabled||lock.current)return;
  lock.current=true;setLoading(true);
  try{const result=await getWeather({storage:storage(),force});if(active.current){setEntry(result.entry);setStatus(result.status);setNow(Date.now())}}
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
 const cooldown=retryAfter(storage(),now)>0;
 const age=state==='stale'?'古い予報':state==='fresh'?'取得済み':'未取得';
 const freshness=demo?'デモ・取得なし':!enabled?'試験環境・取得なし':loading?'取得中':[status==='failed'?'取得失敗':null,age].filter(Boolean).join('・');
 return <><section className="concept-card daily-weather home-live-weather" aria-label="天気・服装">
 <div className="daily-date-strip"><time dateTime={date}>{date.replaceAll('-','/')}（{dayLabel}）</time><span>東京23区</span>{!demo&&<button type="button" className="button secondary home-weather-refresh" disabled={!enabled||loading||cooldown} onClick={()=>void refresh(true)} aria-label="天気を更新" title={cooldown?'5分間隔で更新できます':'天気を更新'}>↻</button>}</div>
 <div className="home-weather-line">{data?<><span aria-label={sky[1]}>{sky[0]} {Math.round(data.current.temperature)}℃</span><span aria-label={'最高'+Math.round(day.high)+'度 最低'+Math.round(day.low)+'度'}>{Math.round(day.high)}°/{Math.round(day.low)}°</span><span aria-label={'最大降水確率'+rainLabel(day.rain)}>☂ {rainLabel(day.rain)}</span><span aria-label="服装の目安">{clothingHint(day.high,day.low)}</span></>:<span>天気・服装 未取得</span>}</div>
 <div className="home-weather-meta"><small role="status">{freshness}{data?' ／ '+new Intl.DateTimeFormat('ja-JP',{timeZone:'Asia/Tokyo',month:'numeric',day:'numeric',hour:'2-digit',minute:'2-digit'}).format(data.fetchedAt):''}{!demo&&cooldown?' ／ 更新間隔5分':''}</small>{data&&<small className="home-weather-source">出典：<a href="https://open-meteo.com/" target="_blank" rel="noreferrer">Open-Meteo</a>（<a href="https://creativecommons.org/licenses/by/4.0/" target="_blank" rel="noreferrer">CC BY 4.0</a>・加工）</small>}</div>
 {data&&<details><summary>週間予報</summary><div className="daily-week" role="group" aria-label="週間予報">{data.days.map((d,i)=><div key={d.day} role="group" aria-label={d.day+' '+weatherSymbol(d.sky)[1]+' 最高'+d.high+'度 最低'+d.low+'度 最大降水確率'+rainLabel(d.rain)}><span>{i===0?'今日':Number(d.day.slice(-2))+'日'}</span><span aria-hidden="true" className="daily-weather-symbol">{weatherSymbol(d.sky)[0]}</span><small>{Math.round(d.high)}°/{Math.round(d.low)}°</small><small>{rainLabel(d.rain)}</small></div>)}</div><small>降水確率は一日の最大値。服装は気温による目安です。</small></details>}
 
 </section><section className="concept-card daily-rail" aria-label="運行情報"><div className="daily-rail-line"><h2>運行情報</h2><p>{railLines.join('・')} <small>未取得・準備中</small></p></div></section></>;
}
