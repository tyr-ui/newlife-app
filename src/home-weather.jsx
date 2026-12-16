import {useEffect,useRef,useState} from 'react';
import {cacheState,clothingHint,getWeather,readWeather,tokyoDay,weatherSymbol} from './home-weather.js';
const railLines=['京王新線'];
function storage(){try{return localStorage}catch{return null}}
export function HomeWeather({demo=false,enabled=true,today,weekday}){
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
 const state=cacheState(entry,now),data=state==='missing'?null:entry,day=data?.days[0],sky=data?weatherSymbol(data.current.sky):null;
 const freshness=demo?'デモ・取得なし':!enabled?'同期後に取得':loading?'取得中':status==='failed'?'取得失敗':status==='cooldown'?'再取得は5分間隔':state==='stale'?'古い予報':state==='fresh'?'取得済み':'未取得';
 return <><section className="concept-card daily-weather home-live-weather" aria-label="天気・服装">
 <div className="daily-date-strip"><time dateTime={today}>{today.replaceAll('-','/')}（{weekday}）</time><span>東京23区</span></div>
 <div className="home-weather-line">{data?<><span aria-label={sky[1]}>{sky[0]} {Math.round(data.current.temperature)}℃</span><span aria-label={'最高'+Math.round(day.high)+'度 最低'+Math.round(day.low)+'度'}>{Math.round(day.high)}°/{Math.round(day.low)}°</span><span aria-label={'最大降水確率'+day.rain+'%'}>☂ {day.rain}%</span><span aria-label="服装の目安">{clothingHint(day.high,day.low)}</span></>:<span>天気・服装 未取得</span>}</div>
 <div className="home-weather-meta"><small role="status">{freshness}{data?' ／ '+new Intl.DateTimeFormat('ja-JP',{timeZone:'Asia/Tokyo',month:'numeric',day:'numeric',hour:'2-digit',minute:'2-digit'}).format(data.fetchedAt):''}</small>{!demo&&<button type="button" className="button secondary" disabled={!enabled||loading} onClick={()=>void refresh(true)} aria-label="天気を更新">↻</button>}</div>
 {data&&<details><summary>週間予報</summary><div className="daily-week" role="group" aria-label="週間予報">{data.days.map((d,i)=><div key={d.day} aria-label={d.day+' '+weatherSymbol(d.sky)[1]+' 最高'+d.high+'度 最低'+d.low+'度 最大降水確率'+d.rain+'%'}><span>{i===0?'今日':Number(d.day.slice(-2))+'日'}</span><span aria-hidden="true" className="daily-weather-symbol">{weatherSymbol(d.sky)[0]}</span><small>{Math.round(d.high)}°/{Math.round(d.low)}°</small><small>{d.rain}%</small></div>)}</div><small>降水確率は一日の最大値。服装は気温による目安です。</small></details>}
 <small className="home-weather-source">出典：<a href="https://open-meteo.com/" target="_blank" rel="noreferrer">Open-Meteo</a>（CC BY 4.0、加工表示）</small>
 </section><section className="concept-card daily-rail" aria-label="運行情報"><div className="daily-rail-line"><h2>運行情報</h2><p>{railLines.join('・')} <small>未取得・準備中</small></p></div></section></>;
}
