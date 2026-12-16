// Public representative points only; no GPS, identifiers or records are sent.
// Public representative points, rounded to 0.01 degree; preserve existing 7 points.
// Sources: https://www.benricho.org/chimei/latlng_data.html (free use);
// https://ton2net.com/yakuba_address/ (historical GSI public points).
const regionRows=[
 ["tokyo","東京23区","東京都","とうきょう しんじゅく",35.68,139.76],
 ["sapporo","札幌","北海道","さっぽろ",43.06,141.35],
 ["hakodate","函館","北海道","はこだて",41.77,140.73],
 ["asahikawa","旭川","北海道","あさひかわ",43.77,142.36],
 ["kushiro","釧路","北海道","くしろ",42.98,144.38],
 ["obihiro","帯広","北海道","おびひろ",42.92,143.2],
 ["aomori","青森","青森県","あおもり",40.82,140.74],
 ["morioka","盛岡","岩手県","もりおか いわて",39.7,141.15],
 ["sendai","仙台","宮城県","せんだい みやぎ",38.27,140.87],
 ["akita","秋田","秋田県","あきた",39.72,140.1],
 ["yamagata","山形","山形県","やまがた",38.24,140.36],
 ["fukushima","福島","福島県","ふくしま",37.75,140.47],
 ["mito","水戸","茨城県","みと いばらき",36.34,140.45],
 ["utsunomiya","宇都宮","栃木県","うつのみや とちぎ",36.57,139.88],
 ["maebashi","前橋","群馬県","まえばし ぐんま",36.39,139.06],
 ["takasaki","高崎","群馬県","たかさき ぐんま",36.32,139],
 ["saitama","さいたま","埼玉県","さいたま",35.86,139.65],
 ["chiba","千葉","千葉県","ちば",35.61,140.12],
 ["funabashi","船橋","千葉県","ふなばし ちば",35.69,139.98],
 ["tachikawa","立川","東京都","たちかわ とうきょう",35.7,139.41],
 ["hachioji","八王子","東京都","はちおうじ とうきょう",35.66,139.33],
 ["yokohama","横浜","神奈川県","よこはま かながわ",35.44,139.64],
 ["kawasaki","川崎","神奈川県","かわさき かながわ",35.53,139.7],
 ["niigata","新潟","新潟県","にいがた",37.9,139.02],
 ["toyama","富山","富山県","とやま",36.7,137.21],
 ["kanazawa","金沢","石川県","かなざわ いしかわ",36.59,136.63],
 ["fukui","福井","福井県","ふくい",36.07,136.22],
 ["kofu","甲府","山梨県","こうふ やまなし",35.66,138.57],
 ["nagano","長野","長野県","ながの",36.65,138.18],
 ["matsumoto","松本","長野県","まつもと ながの",36.24,137.97],
 ["gifu","岐阜","岐阜県","ぎふ",35.39,136.72],
 ["shizuoka","静岡","静岡県","しずおか",34.98,138.38],
 ["hamamatsu","浜松","静岡県","はままつ しずおか",34.71,137.73],
 ["nagoya","名古屋","愛知県","なごや あいち",35.18,136.91],
 ["tsu","津","三重県","つ みえ",34.73,136.51],
 ["otsu","大津","滋賀県","おおつ しが",35,135.87],
 ["kyoto","京都","京都府","きょうと",35.02,135.76],
 ["osaka","大阪","大阪府","おおさか",34.69,135.52],
 ["sakai","堺","大阪府","さかい おおさか",34.57,135.48],
 ["kobe","神戸","兵庫県","こうべ ひょうご",34.69,135.18],
 ["nara","奈良","奈良県","なら",34.69,135.83],
 ["wakayama","和歌山","和歌山県","わかやま",34.23,135.17],
 ["tottori","鳥取","鳥取県","とっとり",35.5,134.24],
 ["matsue","松江","島根県","まつえ しまね",35.47,133.05],
 ["okayama","岡山","岡山県","おかやま",34.66,133.94],
 ["hiroshima","広島","広島県","ひろしま",34.4,132.46],
 ["yamaguchi","山口","山口県","やまぐち",34.19,131.47],
 ["tokushima","徳島","徳島県","とくしま",34.07,134.56],
 ["takamatsu","高松","香川県","たかまつ かがわ",34.34,134.04],
 ["matsuyama","松山","愛媛県","まつやま えひめ",33.84,132.77],
 ["kochi","高知","高知県","こうち",33.56,133.53],
 ["fukuoka","福岡","福岡県","ふくおか",33.61,130.42],
 ["kitakyushu","北九州","福岡県","きたきゅうしゅう ふくおか",33.88,130.88],
 ["saga","佐賀","佐賀県","さが",33.25,130.3],
 ["nagasaki","長崎","長崎県","ながさき",32.75,129.87],
 ["kumamoto","熊本","熊本県","くまもと",32.79,130.74],
 ["oita","大分","大分県","おおいた",33.24,131.61],
 ["miyazaki","宮崎","宮崎県","みやざき",31.91,131.42],
 ["kagoshima","鹿児島","鹿児島県","かごしま",31.56,130.56],
 ["naha","那覇","沖縄県","なは おきなわ",26.21,127.68]
];
export const WEATHER_REGIONS=Object.freeze(Object.fromEntries(regionRows.map(([id,label,prefecture,kana,latitude,longitude])=>[id,Object.freeze({label,prefecture,kana,latitude,longitude})])));
const normalizeSearch=value=>String(value??'').normalize('NFKC').toLowerCase().replace(/[ァ-ヶ]/g,s=>String.fromCharCode(s.charCodeAt(0)-0x60)).trim();
export function searchWeatherRegions(query=''){
 const words=normalizeSearch(query).split(/\s+/).filter(Boolean);
 return Object.entries(WEATHER_REGIONS).filter(([id,r])=>words.every(word=>normalizeSearch([id,r.label,r.prefecture,r.kana].join(' ')).includes(word)));
}
export function weatherRegion(id){return typeof id==='string'&&Object.hasOwn(WEATHER_REGIONS,id)?id:'tokyo'}
export const WEATHER_URL='https://api.open-meteo.com/v1/forecast?latitude=35.68&longitude=139.76&current=temperature_2m,weather_code&daily=weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max&timezone=Asia%2FTokyo&forecast_days=7';
export const WEATHER_TTL=60*60*1000,RETRY_TTL=5*60*1000;
const storageKey=region=>'newlife-'+region+'-weather-v1';
const attemptKey=region=>storageKey(region)+'-attempt';
export function weatherUrl(region='tokyo'){const {latitude,longitude}=WEATHER_REGIONS[weatherRegion(region)];const url=new URL(WEATHER_URL);url.searchParams.set('latitude',String(latitude));url.searchParams.set('longitude',String(longitude));return weatherRegion(region)==='tokyo'?WEATHER_URL:url.href}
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
export function retryAfter(storage,now=Date.now(),region='tokyo'){
 region=weatherRegion(region);
 let persisted=0;try{persisted=Number(storage.getItem(attemptKey(region)))||0}catch{}
 const last=lastAttempts.get(region)??0;
 const prior=Math.max(last<=now?last:0,persisted<=now?persisted:0);
 return prior>0?Math.max(0,prior+RETRY_TTL-now):0;
}
export function readWeather(storage,now=Date.now(),region='tokyo'){
 region=weatherRegion(region);
 try{const saved=JSON.parse(storage.getItem(storageKey(region)));if(!saved||!finite(saved.fetchedAt,0,now))return null;const value=parseWeather(saved.raw,saved.fetchedAt);return value.days[0].day===tokyoDay(now)?value:null}catch{return null}
}
const flights=new Map(),lastAttempts=new Map(),memory=new Map();
export async function getWeather({storage,force=false,fetcher=fetch,now=Date.now(),region='tokyo'}={}){
 region=weatherRegion(region);
 const prior=memory.get(region);
 const cached=readWeather(storage,now,region)??(prior?.days[0].day===tokyoDay(now)?prior:null);
 if(!force&&cacheState(cached,now)==='fresh')return {entry:cached,status:'fresh'};
 if(flights.has(region))return flights.get(region);
 if(retryAfter(storage,now,region)>0)return {entry:cached,status:'cooldown'};
 lastAttempts.set(region,now);try{storage.setItem(attemptKey(region),String(now))}catch{}
 const inFlight=(async()=>{
  const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),10000);
  try{
   const response=await fetcher(weatherUrl(region),{signal:controller.signal,credentials:'omit',referrerPolicy:'no-referrer',cache:'no-store',redirect:'error'});
   if(!response.ok)throw Error('weather HTTP failure');
   const entry=parseWeather(await response.json(),now);memory.set(region,entry);
   try{storage.setItem(storageKey(region),JSON.stringify({fetchedAt:entry.fetchedAt,raw:entry.raw}))}catch{}
   return {entry,status:'fresh'};
  }catch{return {entry:cached,status:'failed'}}
  finally{clearTimeout(timer)}
 })();
 flights.set(region,inFlight);
 try{return await inFlight}finally{if(flights.get(region)===inFlight)flights.delete(region)}
}
