import {test,expect} from '@playwright/test';
import {readFile} from 'node:fs/promises';
import {initializeTestEnvironment} from '@firebase/rules-unit-testing';
import {doc,setDoc} from 'firebase/firestore';
import {groupPath} from './fixtures.js';
import {parseWeather,cacheState,tokyoDay,WEATHER_TTL,WEATHER_URL,getWeather,readWeather,weatherUrl,weatherRegion,retryAfter,WEATHER_REGIONS} from '../src/home-weather.js';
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
  const weather=page.getByRole('region',{name:'天気・服装'});await expect(weather.getByRole('status')).toHaveText('天気・服装 未取得 ／ デモ・取得なし');await expect(weather.locator('.home-weather-line')).toHaveCount(0);
  await expect(weather.getByRole('button',{name:'天気を更新'})).toHaveCount(0);
  await expect(weather.getByRole('link',{name:'Open-Meteo'})).toHaveCount(0);
  await expect(page.getByRole('region',{name:'運行情報'})).toContainText('未取得');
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
 expect(csp.match(/connect-src ([^;]+)/)[1].split(' ').sort()).toEqual(["'self'",'https://*.googleapis.com','https://api.open-meteo.com','https://api-public.odpt.org','https://public.api.bsky.app'].sort());
});

// Logged-in emulator only: route all weather requests to synthetic responses.
// Keep other UI suites and all demos completely disconnected from the weather API.
test('標準ホームの取得済み・古い・失敗と週間展開を320/390で検証',async({page})=>{
 const today=tokyoDay(),stamp=Date.now(),dates=Array.from({length:7},(_,i)=>new Date(Date.parse(today+'T00:00:00Z')+i*86400000).toISOString().slice(0,10));
 const data={...fixture,current:{...fixture.current,time:today+'T12:00'},daily:{...fixture.daily,time:dates,precipitation_probability_max:[null,10,20,30,40,50,60]}};
 let fail=false,calls=0;
 await page.route('https://api.open-meteo.com/**',async route=>{calls++;expect(route.request().url()).toBe(WEATHER_URL);if(fail)await route.fulfill({status:503,body:'unavailable'});else await route.fulfill({json:data})});
 await page.setViewportSize({width:390,height:844});
 await page.goto('/?weather-fixture=1');
 const opened=page.waitForEvent('popup');await page.getByRole('button',{name:'Googleでログイン'}).click();const popup=await opened;
 await popup.waitForURL(url=>url.pathname.includes('/emulator/auth/handler'));await popup.getByRole('button',{name:'Add new account'}).click();await popup.locator('#email-input').fill('demo-weather-ui@example.invalid');await popup.locator('#sign-in').click();
 await expect(page.getByText('共有ノートにアクセスできません。',{exact:false})).toBeVisible();await page.getByText('管理者に伝える登録用UID').click();const uid=await page.locator('.uid').innerText();
 const env=await initializeTestEnvironment({projectId:'demo-newlife',firestore:{rules:await readFile('firestore.rules','utf8')}});
 try{await env.withSecurityRulesDisabled(async ctx=>setDoc(doc(ctx.firestore(),groupPath),{memberUids:[uid,'demo-weather-partner']}))}finally{await env.cleanup()}
 await page.getByRole('button',{name:'アクセスを再確認'}).click();await expect(page.getByText('同期済み',{exact:true})).toBeVisible();
 const weather=page.getByRole('region',{name:'天気・服装'});
 await expect(weather.getByRole('status')).toContainText('取得済み');await expect(weather.getByRole('link',{name:'Open-Meteo'})).toBeVisible();await expect(weather.getByRole('link',{name:'CC BY 4.0'})).toBeVisible();await expect(weather).toContainText('コート');await expect(weather).toContainText('不明');await expect(weather.getByRole('button',{name:'天気を更新'})).toBeDisabled();
 await expect(weather.locator('details')).not.toHaveAttribute('open','');
 await expect(weather.locator('.home-weather-temperature')).toHaveText('12℃');
 await expect(weather.locator('.home-clothing-icon')).toBeVisible();
 expect(await weather.locator('.home-weather-temperature').evaluate(el=>parseFloat(getComputedStyle(el).fontSize))).toBeGreaterThanOrEqual(26);
 await weather.getByText('週間予報',{exact:true}).click();await expect(weather.locator('details')).toHaveAttribute('open','');await weather.getByText('週間予報',{exact:true}).click();
 for(const [width,height] of [[320,568],[390,844]]){
  await page.setViewportSize({width,height});await expect(weather.locator('details')).not.toHaveAttribute('open','');
  const sizes=await weather.evaluate(el=>({height:el.getBoundingClientRect().height,overflow:document.documentElement.scrollWidth>innerWidth+1,rail:document.querySelector('.daily-rail').getBoundingClientRect().height}));console.log('HOME_WEATHER_HEIGHT',width,sizes);expect(sizes.overflow).toBe(false);expect(sizes.height).toBeLessThan(230);expect(sizes.rail).toBeLessThan(200);
  await weather.getByText('週間予報',{exact:true}).click();await expect(weather.getByRole('group',{name:'週間予報'}).locator(':scope > div')).toHaveCount(7);await expect(weather.getByRole('group',{name:/晴れ.*最大降水確率不明/})).toBeVisible();
  const expanded=await weather.evaluate(el=>({height:el.getBoundingClientRect().height,rail:document.querySelector('.daily-rail').getBoundingClientRect().height,overflow:document.documentElement.scrollWidth>innerWidth+1,nav:document.querySelector('nav')?.getBoundingClientRect().top??null}));
  console.log('HOME_WEATHER_EXPANDED',width,expanded);
  expect(expanded.overflow).toBe(false);expect(expanded.height).toBeGreaterThan(sizes.height);
  await weather.getByText('週間予報',{exact:true}).click();
 }
 // Seed an expired but same-day cache and an expired attempt. Reload with a failing response.
 fail=true;await page.evaluate(({data,stamp})=>{localStorage.setItem('newlife-tokyo-weather-v1',JSON.stringify({fetchedAt:stamp-3600001,raw:data}));localStorage.removeItem('newlife-tokyo-weather-v1-attempt')},{data,stamp});
 // On the first hour of a JST day an hour-old cache belongs to yesterday. Use a fixed same-day clock in that edge case.
 if(tokyoDay(stamp-3600001)!==today){await page.clock.setFixedTime(new Date(stamp+3600001));await page.evaluate(({data,stamp})=>localStorage.setItem('newlife-tokyo-weather-v1',JSON.stringify({fetchedAt:stamp,raw:data})),{data,stamp})}
 await page.reload();await expect(weather.getByRole('status')).toContainText('取得失敗・古い予報');
 await expect(weather.locator('details')).not.toHaveAttribute('open','');
 for(const [width,height] of [[320,568],[390,844]]){await page.setViewportSize({width,height});await expect(weather).toContainText('取得失敗・古い予報');expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1)).toBe(true)}
 await expect(weather.getByRole('link',{name:'Open-Meteo'})).toBeVisible();
 await expect(weather.getByRole('link',{name:'CC BY 4.0'})).toBeVisible();
 expect(calls).toBe(2);
 await page.evaluate(()=>{localStorage.removeItem('newlife-tokyo-weather-v1');localStorage.removeItem('newlife-tokyo-weather-v1-attempt')});
 await page.reload();await expect(weather.getByRole('status')).toContainText('天気・服装 取得失敗・未取得');
 await expect(weather.locator('.home-weather-line')).toHaveCount(0);
 await expect(weather.getByRole('link',{name:'Open-Meteo'})).toHaveCount(0);
 await expect(weather.getByRole('link',{name:'CC BY 4.0'})).toHaveCount(0);
 expect(calls).toBe(3);
});

// Separate lightweight synthetic fixture; no Firebase or real forecast access.
test('週間予報の初期開閉・文字拡大と両配色の実測',async({page,baseURL})=>{
 await page.clock.setFixedTime(new Date(now));
 await page.route('**/*',r=>new URL(r.request().url()).origin===new URL(baseURL).origin?r.continue():r.abort());
 await page.route('https://api.open-meteo.com/**',r=>r.fulfill({json:fixture}));
 await page.addInitScript(()=>localStorage.removeItem('newlife-weather-week-open'));
 for(const theme of ['light','dark'])for(const [width,height] of [[320,568],[390,844]])for(const large of [false,true]){
  await page.setViewportSize({width,height});
  await page.goto('/tests/dot-weather-midnight.html?weather-fixture=1&fixture-theme='+theme+'&large='+(large?'1':'0'));
  const weather=page.getByRole('region',{name:'天気・服装'});
  await expect(weather.getByRole('status')).toContainText('取得済み');
  const details=weather.locator('details'),initial=false;
  if(initial)await expect(details).toHaveAttribute('open','');else await expect(details).not.toHaveAttribute('open','');
  if(large)expect(await page.evaluate(()=>parseFloat(getComputedStyle(document.documentElement).fontSize))).toBeGreaterThanOrEqual(24);
  const measure=()=>weather.evaluate(el=>({weather:el.getBoundingClientRect().height,rail:document.querySelector('.daily-rail').getBoundingClientRect().height,overflow:document.documentElement.scrollWidth>innerWidth+1}));
  const regionPicker=weather.getByRole('button',{name:/^天気の地域：/});
  const pickerMetrics=await regionPicker.evaluate(el=>{const style=getComputedStyle(el);return {height:el.getBoundingClientRect().height,font:parseFloat(style.fontSize),rightPadding:parseFloat(style.paddingInlineEnd)}});
  expect(pickerMetrics.height).toBeGreaterThanOrEqual(44);
  expect(pickerMetrics.font).toBeGreaterThanOrEqual(16);
  await expect(regionPicker).toContainText('東京23区');
  const homeMetrics=await weather.evaluate(el=>({cardTop:el.getBoundingClientRect().top+scrollY,homeTop:el.closest('.concept-home').getBoundingClientRect().top+scrollY,dateHeight:el.querySelector('.daily-date-strip').getBoundingClientRect().height}));
  console.log('HOME_REGION_PICKER_MATRIX',JSON.stringify({theme,width,large,pickerMetrics,homeMetrics}));
  const first=await measure();await weather.getByText('週間予報',{exact:true}).click();const second=await measure();
  const closed=initial?second:first,opened=initial?first:second;
  console.log('HOME_WEATHER_MATRIX',JSON.stringify({theme,width,large,initial,closed,opened}));
  expect(closed.overflow).toBe(false);expect(opened.overflow).toBe(false);expect(opened.weather).toBeGreaterThan(closed.weather);
 }
});


test('地域別の取得・キャッシュ・再取得抑制を分離し、遅い別地域の応答を混ぜない',async()=>{
 const mem=new Map(),storage={getItem:k=>mem.get(k)??null,setItem:(k,v)=>mem.set(k,v)};
 const calls=[];let release;
 const slow=new Promise(resolve=>{release=resolve});
 const fetcher=async url=>{calls.push(url);if(url===weatherUrl('yokohama'))await slow;return {ok:true,json:async()=>({...fixture,current:{...fixture.current,temperature_2m:url===weatherUrl('yokohama')?18:3}})}};
 expect(weatherRegion('__proto__')).toBe('tokyo');expect(weatherRegion('invalid')).toBe('tokyo');
 expect(Object.isFrozen(WEATHER_REGIONS.yokohama)).toBe(true);expect(weatherUrl('tokyo')).toBe(WEATHER_URL);
 const pending=getWeather({storage,fetcher,now,region:'yokohama'});
 const same=getWeather({storage,fetcher,now,region:'yokohama',force:true});
 expect(readWeather(storage,now,'yokohama')).toBeNull();
 expect(retryAfter(storage,now,'yokohama')).toBeGreaterThan(0);
 expect(retryAfter(storage,now,'saitama')).toBe(0);
 try{
  const fast=await getWeather({storage,fetcher,now,region:'saitama'});
  expect(fast.entry.current.temperature).toBe(3);
  expect(readWeather(storage,now,'saitama').current.temperature).toBe(3);
  expect(readWeather(storage,now,'yokohama')).toBeNull();
 }finally{release()}
 const [a,b]=await Promise.all([pending,same]);expect(a.entry.current.temperature).toBe(18);expect(b.entry.current.temperature).toBe(18);
 expect(readWeather(storage,now,'yokohama').current.temperature).toBe(18);
 expect(readWeather(storage,now,'saitama').current.temperature).toBe(3);
 expect(calls).toEqual([weatherUrl('yokohama'),weatherUrl('saitama')]);
 const failed=await getWeather({storage,fetcher:async()=>{throw Error('offline')},now:now+WEATHER_TTL,region:'yokohama'});
 expect(failed.status).toBe('failed');expect(failed.entry.current.temperature).toBe(18);
 expect(cacheState(failed.entry,now+WEATHER_TTL)).toBe('stale');
});

test('地域選択を端末内に保持し、切替前の遅い応答と切替後の失敗を混ぜない',async({page,baseURL})=>{
 await page.clock.setFixedTime(new Date(now));
 await page.setViewportSize({width:320,height:568});
 await page.route('**/*',r=>new URL(r.request().url()).origin===new URL(baseURL).origin?r.continue():r.abort());
 let release,started,finished;
 const slow=new Promise(resolve=>{release=resolve});
 const first=new Promise(resolve=>{started=resolve});
 const settled=new Promise(resolve=>{finished=resolve});
 const calls=[];
 await page.route('https://api.open-meteo.com/**',async r=>{
  const url=r.request().url();calls.push(url);
  if(url===WEATHER_URL){started();await slow;try{await r.fulfill({json:fixture})}finally{finished()};return}
  if(url===weatherUrl('yokohama')){await r.fulfill({json:{...fixture,current:{...fixture.current,temperature_2m:18}}});return}
  await r.fulfill({status:503,body:'unavailable'});
 });
 try{
  await page.goto('/tests/dot-weather-midnight.html?weather-fixture=1');
  const weather=page.getByRole('region',{name:'天気・服装'}),picker=weather.getByRole('button',{name:/^天気の地域：/});
  await first;
  await expect(picker).toHaveAttribute('data-selected-region','tokyo');
  await picker.focus();
  await picker.click();await weather.getByRole('button',{name:'横浜（神奈川県）'}).click();
  await expect(picker).toBeFocused();
  await expect(picker).toHaveAttribute('data-selected-region','yokohama');
  await expect(weather.locator('.home-weather-temperature')).toHaveText('18℃');
  release();await settled;
  await expect.poll(()=>page.evaluate(()=>Boolean(localStorage.getItem('newlife-tokyo-weather-v1')))).toBe(true);
  await expect(weather.locator('.home-weather-temperature')).toHaveText('18℃');
  await picker.click();await weather.getByRole('button',{name:'千葉（千葉県）'}).click();
  await expect(weather.getByRole('status')).toContainText('取得失敗・未取得');
  await expect(weather.locator('.home-weather-temperature')).toHaveCount(0);
  await picker.click();await weather.getByRole('button',{name:'横浜（神奈川県）'}).click();
  await expect(weather.locator('.home-weather-temperature')).toHaveText('18℃');
  await page.reload();
  await expect(picker).toHaveAttribute('data-selected-region','yokohama');
  await expect(weather.locator('.home-weather-temperature')).toHaveText('18℃');
  for(const width of [320,390]){await page.setViewportSize({width,height:844});expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1)).toBe(true)}
  expect(calls).toEqual([WEATHER_URL,weatherUrl('yokohama'),weatherUrl('chiba')]);
  await page.goto('/?demo=1');
  await expect(page.getByRole('region',{name:'天気・服装'})).toContainText('東京23区');
  await expect(page.getByRole('button',{name:/^天気の地域：/})).toHaveCount(0);
  expect(calls).toHaveLength(3);
 }finally{release()}
});


test('全国60地域の固定候補を都道府県・読みで絞り込み、検索だけでは取得しない',async({page,baseURL})=>{
 const {searchWeatherRegions,WEATHER_REGIONS,weatherUrl}=await import('../src/home-weather.js');
 expect(Object.keys(WEATHER_REGIONS)).toHaveLength(60);expect(new Set(Object.values(WEATHER_REGIONS).map(r=>r.prefecture)).size).toBe(47);
 expect(WEATHER_REGIONS.asahikawa.longitude).toBe(142.37);expect(WEATHER_REGIONS.kushiro.latitude).toBe(42.99);
 expect(searchWeatherRegions('北海道').map(([id])=>id)).toEqual(['sapporo','hakodate','asahikawa','kushiro','obihiro']);
 expect(searchWeatherRegions('ナハ').map(([id])=>id)).toEqual(['naha']);expect(searchWeatherRegions('神奈川 よこはま').map(([id])=>id)).toEqual(['yokohama']);expect(searchWeatherRegions('架空の場所')).toEqual([]);
 for(const [id,r] of Object.entries(WEATHER_REGIONS)){expect(r.latitude).toBeGreaterThan(24);expect(r.latitude).toBeLessThan(46);expect(r.longitude).toBeGreaterThan(122);expect(r.longitude).toBeLessThan(146);expect(new URL(weatherUrl(id)).hostname).toBe('api.open-meteo.com')}
 await page.clock.setFixedTime(new Date(now));await page.setViewportSize({width:320,height:568});
 await page.route('**/*',r=>new URL(r.request().url()).origin===new URL(baseURL).origin?r.continue():r.abort());
 const calls=[];await page.route('https://api.open-meteo.com/**',r=>{calls.push(r.request().url());return r.fulfill({json:fixture})});
 await page.goto('/tests/dot-weather-midnight.html?weather-fixture=1');const weather=page.getByRole('region',{name:'天気・服装'});
 await expect(weather.getByRole('status')).toContainText('取得済み');const picker=weather.getByRole('button',{name:/^天気の地域：/});
 await picker.click();await expect(weather.getByRole('region',{name:'地域候補'}).locator('button[data-region]')).toHaveCount(60);
 const panel=weather.getByRole('region',{name:'地域候補'}),input=panel.getByRole('searchbox');await expect(input).toBeFocused();
 await input.fill('架空の場所');await expect(panel.getByRole('status')).toContainText('0件');await input.fill('ナハ');await expect(panel.getByRole('status')).toContainText('1件');expect(calls).toEqual([WEATHER_URL]);
 for(const width of [320,390]){await page.setViewportSize({width,height:844});expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1)).toBe(true)}
 await panel.getByRole('button',{name:'那覇（沖縄県）'}).click();await expect(picker).toHaveAttribute('data-selected-region','naha');await expect(picker).toBeFocused();await expect(panel).toHaveCount(0);await expect(weather.getByRole('status')).toContainText('取得済み');
 expect(calls).toEqual([WEATHER_URL,weatherUrl('naha')]);await page.reload();await expect(picker).toHaveAttribute('data-selected-region','naha');await expect(weather.getByRole('status')).toContainText('取得済み');expect(calls).toHaveLength(2);
});
