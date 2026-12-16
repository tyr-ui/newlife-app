// Fixed public Tokyo reference point, not the user's location. No identifiers or records are sent.
export const WEATHER_URL='https://api.open-meteo.com/v1/forecast?latitude=35.68&longitude=139.76&current=temperature_2m,weather_code&daily=weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max&timezone=Asia%2FTokyo&forecast_days=7';
export const WEATHER_TTL=60*60*1000,RETRY_TTL=5*60*1000;
const key='newlife-tokyo-weather-v1',attemptKey=key+'-attempt';
export const tokyoDay=(now=Date.now())=>new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Tokyo',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date(now));
const finite=(v,min,max)=>typeof v==='number'&&Number.isFinite(v)&&v>=min&&v<=max;
const code=v=>Number.isInteger(v)&&[0,1,2,3,45,48,51,53,55,56,57,61,63,65,66,67,71,73,75,77,80,81,82,85,86,95,96,99].includes(v);
const temp=v=>finite(v,-60,60);
export function parseWeather(raw,now=Date.now()){
 const {current:c,daily:d}=raw??{},today=tokyoDay(now);
 if(!c||!d||!temp(c.temperature_2m)||!code(c.weather_code)||typeof c.time!=='string'||c.time.slice(0,10)!==today||!Array.isArray(d.time)||d.time.length!==7||d.time[0]!==today)throw Error('天気データの形式を確認できません');
 const keys=['weather_code','temperature_2m_max','temperature_2m_min','precipitation_probability_max'];
 if(keys.some(k=>!Array.isArray(d[k])||d[k].length!==7))throw Error('週間予報の形式を確認できません');
 const days=d.time.map((day,i)=>{
  const expected=new Date(Date.parse(today+'T00:00:00Z')+i*86400000).toISOString().slice(0,10);
  const high=d.temperature_2m_max[i],low=d.temperature_2m_min[i],rain=d.precipitation_probability_max[i],sky=d.weather_code[i];
  if(day!==expected||!temp(high)||!temp(low)||high<low||!(rain===null||finite(rain,0,100))||!code(sky))throw Error('週間予報の値を確認できません');
  return {day,high,low,rain,sky};
 });
 return {fetchedAt:now,raw,current:{temperature:c.temperature_2m,sky:c.weather_code},days};
}
export function weatherSymbol(v){return v===0?['☀','晴れ']:v<=2?['⛅','晴れ・くもり']:v===3?['☁','くもり']:v<=48?['≋','霧']:v>=95?['⚡','雷雨']:[71,73,75,77,85,86].includes(v)?['❄','雪']:['☂','雨'];}
export function clothingHint(high,low){return low<5?'厚手コート':low<10?'コート':high<18?'上着':high<24?'長袖':high<30?'薄手':'暑さ対策';}
export function cacheState(entry,now=Date.now()){return !entry||entry.days[0].day!==tokyoDay(now)?'missing':now-entry.fetchedAt>=WEATHER_TTL?'stale':'fresh';}
export function retryAfter(storage,now=Date.now()){
 let persisted=0;try{persisted=Number(storage.getItem(attemptKey))||0}catch{}
 const prior=Math.max(lastAttempt<=now?lastAttempt:0,persisted<=now?persisted:0);
 return prior>0?Math.max(0,prior+RETRY_TTL-now):0;
}
export function readWeather(storage,now=Date.now()){
 try{const saved=JSON.parse(storage.getItem(key));if(!saved||!finite(saved.fetchedAt,0,now))return null;const value=parseWeather(saved.raw,saved.fetchedAt);return value.days[0].day===tokyoDay(now)?value:null}catch{return null}
}
let inFlight=null,lastAttempt=0,memory=null;
export async function getWeather({storage,force=false,fetcher=fetch,now=Date.now()}={}){
 const cached=readWeather(storage,now)??(memory?.days[0].day===tokyoDay(now)?memory:null);
 if(!force&&cacheState(cached,now)==='fresh')return {entry:cached,status:'fresh'};
 if(inFlight)return inFlight;
 if(retryAfter(storage,now)>0)return {entry:cached,status:'cooldown'};
 lastAttempt=now;try{storage.setItem(attemptKey,String(now))}catch{}
 inFlight=(async()=>{
  const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),10000);
  try{
   const response=await fetcher(WEATHER_URL,{signal:controller.signal,credentials:'omit',referrerPolicy:'no-referrer',cache:'no-store',redirect:'error'});
   if(!response.ok)throw Error('weather HTTP failure');
   const entry=parseWeather(await response.json(),now);memory=entry;
   try{storage.setItem(key,JSON.stringify({fetchedAt:entry.fetchedAt,raw:entry.raw}))}catch{}
   return {entry,status:'fresh'};
  }catch{return {entry:cached,status:'failed'}}
  finally{clearTimeout(timer)}
 })();
 try{return await inFlight}finally{inFlight=null}
}
