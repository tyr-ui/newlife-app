import {test,expect} from '@playwright/test';
import {parseWeather,cacheState,tokyoDay,WEATHER_TTL,WEATHER_URL,getWeather,readWeather} from '../src/home-weather.js';
const now=Date.parse('2026-12-16T03:00:00Z'),days=Array.from({length:7},(_,i)=>'2026-12-'+(16+i));
const fixture={current:{temperature_2m:12,weather_code:0,time:'2026-12-16T12:00'},daily:{time:days,weather_code:days.map(()=>0),temperature_2m_max:days.map(()=>14),temperature_2m_min:days.map(()=>5),precipitation_probability_max:days.map(()=>10)}};
test('東京の日付・欠損・古いデータを区別する',()=>{
 const entry=parseWeather(fixture,now);expect(entry.days).toHaveLength(7);
 expect(parseWeather({...fixture,daily:{...fixture.daily,precipitation_probability_max:[null,...days.slice(1).map(()=>10)]}},now).days[0].rain).toBeNull();
 expect(cacheState(entry,now+WEATHER_TTL)).toBe('stale');
 expect(cacheState(entry,Date.parse('2026-12-16T15:00:00Z'))).toBe('missing');
 expect(tokyoDay(Date.parse('2026-12-16T15:00:00Z'))).toBe('2026-12-17');
 for(const bad of [{...fixture,current:{...fixture.current,temperature_2m:null}},{...fixture,daily:{...fixture.daily,precipitation_probability_max:[101,...days.slice(1).map(()=>10)]}},{...fixture,daily:{...fixture.daily,time:days.slice(1)}}])expect(()=>parseWeather(bad,now)).toThrow();
});
test('固定地域、キャッシュ、再取得抑制、障害時の古いデータを確認',async()=>{
 const mem=new Map(),storage={getItem:k=>mem.get(k)??null,setItem:(k,v)=>mem.set(k,v)};let calls=0;
 const fetcher=async(url,opts)=>{calls++;expect(url).toBe(WEATHER_URL);expect(opts.credentials).toBe('omit');expect(opts.referrerPolicy).toBe('no-referrer');return {ok:true,json:async()=>fixture}};
 expect((await getWeather({storage,fetcher,now})).status).toBe('fresh');
 expect(readWeather(storage,now).days).toHaveLength(7);
 expect((await getWeather({storage,fetcher,now:now+1000})).status).toBe('fresh');
 expect((await getWeather({storage,fetcher,now:now+1000,force:true})).status).toBe('cooldown');expect(calls).toBe(1);
 const failed=await getWeather({storage,fetcher:async()=>{throw Error('offline')},now:now+WEATHER_TTL});
 expect(failed.status).toBe('failed');expect(cacheState(failed.entry,now+WEATHER_TTL)).toBe('stale');
});
test('標準デモの天気・運行は外部取得なし、320/390で表示',async({page})=>{
 const requests=[];await page.route('https://api.open-meteo.com/**',route=>{requests.push(route.request().url());return route.abort()});
 for(const [width,height,theme] of [[320,568,'dark'],[390,844,'light']]){
  await page.setViewportSize({width,height});await page.goto('/?demo=1&theme='+theme);
  const weather=page.getByRole('region',{name:'天気・服装'});await expect(weather).toContainText('未取得');await expect(weather).toContainText('デモ・取得なし');
  await expect(weather.getByRole('button',{name:'天気を更新'})).toHaveCount(0);
  await expect(page.getByRole('region',{name:'運行情報'})).toContainText('未取得・準備中');
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1)).toBe(true);
 }
 expect(requests).toEqual([]);
});

// The production deployment script explicitly uses this config, not firebase.json.
test('本番Hostingの実設定は天気ホストだけを追加許可',async()=>{
 const {readFile}=await import('node:fs/promises');
 const config=JSON.parse(await readFile('firebase.production.example.json','utf8'));
 const deploy=await readFile('scripts/deploy-production.mjs','utf8');
 expect(deploy).toContain("'--config','firebase.production.example.json','--only','hosting:newlife'");
 const csp=config.hosting.headers.flatMap(h=>h.headers).find(h=>h.key==='Content-Security-Policy').value;
 expect(csp.match(/connect-src ([^;]+)/)[1].split(' ').sort()).toEqual(["'self'",'https://*.googleapis.com','https://api.open-meteo.com'].sort());
});
