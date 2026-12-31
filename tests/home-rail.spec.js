import {test,expect} from '@playwright/test';
import {normalizeRailLines,RAIL_LIMIT,RAIL_GROUPS,RAIL_KEY,RAIL_CONFIG_KEY,railOfficialSources} from '../src/home-rail.js';
test('路線の保存値は既知の重複なし8件まで・明示空は保持',()=>{
 expect(normalizeRailLines(null)).toEqual(['京王新線','小田急小田原線','千代田線']);
 expect(normalizeRailLines(['架空の路線'])).toEqual([]);
 expect(normalizeRailLines(['山手線','廃止された路線',null,'京王新線','山手線'])).toEqual(['山手線','京王新線']);
 expect(normalizeRailLines(['山手線','山手線'])).toEqual(['山手線']);
 expect(normalizeRailLines(Object.values(RAIL_GROUPS).flat().slice(0,RAIL_LIMIT+1))).toEqual(Object.values(RAIL_GROUPS).flat().slice(0,RAIL_LIMIT));
 expect(normalizeRailLines([])).toEqual([]);
 expect(normalizeRailLines(['山手線','京王新線'])).toEqual(['山手線','京王新線']);
});
test('全登録候補の公式ページを対応づけ、同一事業者を利用順でまとめる',()=>{
 const all=Object.values(RAIL_GROUPS).flat();
 const sources=railOfficialSources(all);
 expect(sources.flatMap(s=>s.lines).sort()).toEqual([...all].sort());
 expect(new Set(sources.map(s=>s.url)).size).toBe(sources.length);
 expect(sources.every(s=>new URL(s.url).protocol==='https:')).toBe(true);
 expect(railOfficialSources(['京王新線','山手線','京王線','山手線','架空'])).toEqual([
  {name:'京王電鉄',url:'https://www.keio.co.jp/unkou/unkou_pc.html',lines:['京王新線','京王線']},
  {name:'JR東日本',url:'https://traininfo.jreast.co.jp/train_info/kanto.aspx',lines:['山手線']}
 ]);
 expect(railOfficialSources([])).toEqual([]);
});
test('端末の路線追加・並び替え・削除・取消・再読込とデモ分離',async({page,baseURL})=>{
 await page.setViewportSize({width:320,height:568});
 const outside=[];
 await page.route('**/*',r=>{if(new URL(r.request().url()).origin===new URL(baseURL).origin)return r.continue();outside.push(r.request().url());return r.abort()});
 await page.goto('/tests/dot-weather-midnight.html?weather-fixture=1');
 const rail=page.getByRole('region',{name:'運行情報'}),edit=rail.getByRole('button',{name:'路線設定'});
 await expect(rail).toContainText('京王新線');await edit.click();
 await rail.getByRole('combobox',{name:'追加する路線'}).selectOption('山手線');
 await rail.getByRole('button',{name:'追加',exact:true}).click();
 await rail.getByRole('button',{name:'山手線を上へ'}).click();await rail.getByRole('button',{name:'山手線を上へ'}).click();await rail.getByRole('button',{name:'山手線を上へ'}).click();
 await expect(rail.getByRole('list',{name:'選択した路線'}).getByRole('listitem').first()).toContainText('山手線');
 await rail.getByRole('button',{name:'路線を保存'}).click();
 await expect(rail).toContainText('山手線');await expect(rail).toContainText('京王新線');
 await page.reload();await expect(rail).toContainText('山手線');await expect(rail).toContainText('千代田線');
 const sources=rail.getByRole('button',{name:/^公式運行情報を確認：/});
 await expect(sources).toHaveAttribute('aria-expanded','false');
 await sources.click();
 const official=rail.getByRole('list',{name:'登録路線の公式運行情報'});
 await expect(official.getByRole('link')).toHaveCount(4);
 await expect(official.getByRole('link').first()).toHaveAttribute('href','https://traininfo.jreast.co.jp/train_info/kanto.aspx');
 await expect(official.getByRole('link',{name:/京王電鉄/})).toHaveAttribute('href','https://www.keio.co.jp/unkou/unkou_pc.html');
 await expect(official.getByRole('link',{name:/京王電鉄/})).toHaveAttribute('rel','noopener noreferrer');
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1)).toBe(true);
 await sources.click();await expect(official).toHaveCount(0);
 await edit.click();await rail.getByRole('button',{name:'山手線を削除'}).click();await rail.getByRole('button',{name:'取消'}).click();
 await expect(rail).toContainText('山手線');
 await edit.click();await rail.getByRole('button',{name:'京王新線を削除'}).click();await rail.getByRole('button',{name:'小田急小田原線を削除'}).click();await rail.getByRole('button',{name:'千代田線を削除'}).click();await rail.getByRole('button',{name:'山手線を削除'}).click();await rail.getByRole('button',{name:'路線を保存'}).click();
 await page.reload();await expect(rail).toContainText('路線未設定');await expect(sources).toHaveCount(0);
 for(const width of [320,390]){await page.setViewportSize({width,height:844});await edit.click();expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1)).toBe(true);await edit.click()}
 await page.goto('/?demo=1');await expect(rail).toContainText('京王新線');await expect(rail).toContainText('小田急小田原線');await expect(rail).toContainText('千代田線');await expect(edit).toHaveCount(0);
 expect(await page.evaluate(key=>JSON.parse(localStorage.getItem(key)).lines,RAIL_CONFIG_KEY)).toEqual([]);
 expect(outside.every(url=>url.startsWith('https://api.open-meteo.com/')||url.startsWith('https://api-public.odpt.org/')||url.startsWith('https://public.api.bsky.app/'))).toBe(true);
});

test('天気地域の切替で編集中の路線を失わず、保存後も両設定を独立保持する',async({page,baseURL})=>{
 await page.route('**/*',r=>new URL(r.request().url()).origin===new URL(baseURL).origin?r.continue():r.abort());
 await page.route('https://api.open-meteo.com/**',r=>r.fulfill({status:503,body:'unavailable'}));
 await page.setViewportSize({width:320,height:568});
 await page.goto('/tests/dot-weather-midnight.html?weather-fixture=1');
 const rail=page.getByRole('region',{name:'運行情報'}),picker=page.getByRole('button',{name:/^天気の地域：/});
 await rail.getByRole('button',{name:'路線設定'}).click();
 await rail.getByRole('combobox',{name:'追加する路線'}).selectOption('山手線');
 await rail.getByRole('button',{name:'追加',exact:true}).click();
 await picker.click();await page.getByRole('button',{name:'横浜（神奈川県）'}).click();
 await expect(rail.getByRole('list',{name:'選択した路線'})).toContainText('山手線');
 await rail.getByRole('button',{name:'路線を保存'}).click();
 await expect(rail).toContainText('山手線');await expect(rail).toContainText('京王新線');
 await page.reload();
 await expect(picker).toHaveAttribute('data-selected-region','yokohama');
 await expect(rail).toContainText('京王新線');
 await expect(rail).toContainText('取得できませんでした');
 for(const width of [320,390]){await page.setViewportSize({width,height:844});expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1)).toBe(true)}
 await page.goto('/?demo=1');
 await expect(rail).toContainText('京王新線');
 await expect(rail).not.toContainText('山手線');
 await expect(picker).toHaveCount(0);
});

test('公式運行情報の専用ページとトップ掲載先を区別し、都営の運行情報URLを維持する',async({page,baseURL})=>{
 const routes=['東武東上線','小田急小田原線','銀座線','京成本線','浅草線','日暮里・舎人ライナー'];
 const expected=[
  ['東武鉄道','https://www.tobu.co.jp/service_status/'],
  ['小田急電鉄','https://traininfo.odakyu-rt.jp/train_status'],
  ['東京メトロ（トップ）','https://www.tokyometro.jp/'],
  ['京成電鉄（トップ）','https://www.keisei.co.jp/'],
  ['都営地下鉄','https://www.kotsu.metro.tokyo.jp/subway/schedule/'],
  ['日暮里・舎人ライナー','https://www.kotsu.metro.tokyo.jp/nippori_toneri/schedule/']
 ];
 expect(railOfficialSources(routes).map(({name,url})=>[name,url])).toEqual(expected);
 const outside=[];
 await page.route('**/*',r=>{if(new URL(r.request().url()).origin===new URL(baseURL).origin)return r.continue();outside.push(r.request().url());return r.abort()});
 await page.addInitScript(({key,lines})=>localStorage.setItem(key,JSON.stringify(lines)),{key:RAIL_KEY,lines:routes});
 await page.setViewportSize({width:320,height:568});
 await page.goto('/tests/dot-weather-midnight.html?weather-fixture=1');
 const rail=page.getByRole('region',{name:'運行情報'});
 await expect(rail).toContainText('取得できませんでした');
 await rail.getByRole('button',{name:/^公式運行情報を確認：/}).click();
 const links=rail.getByRole('list',{name:'登録路線の公式運行情報'}).getByRole('link');
 await expect(links).toHaveCount(expected.length);
 for(let i=0;i<expected.length;i++){
  await expect(links.nth(i)).toContainText(expected[i][0]);
  await expect(links.nth(i)).toHaveAttribute('href',expected[i][1]);
  await expect(links.nth(i)).toHaveAttribute('target','_blank');
  await expect(links.nth(i)).toHaveAttribute('rel','noopener noreferrer');
 }
 for(const width of [320,390]){
  await page.setViewportSize({width,height:568});
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1)).toBe(true);
 }
 expect(outside.every(url=>url.startsWith('https://api.open-meteo.com/')||url.startsWith('https://api-public.odpt.org/')||url.startsWith('https://public.api.bsky.app/'))).toBe(true);
});

test('専用レビューで任意路線を追加し、デモ外の端末設定を変えない',async({page,baseURL})=>{
 const outside=[];
 await page.route('**/*',r=>{
  const url=r.request().url();
  if(new URL(url).origin===new URL(baseURL).origin)return r.continue();
  outside.push(url);
  if(url.startsWith('https://public.api.bsky.app/'))return r.fulfill({json:{feed:[{post:{author:{did:'did:plc:f2nbethp4g7xfdthyv2wipjo'},record:{createdAt:new Date().toISOString(),text:'京王新線 : ダイヤ乱れ'}}}]}});
  return r.abort();
 });
 await page.addInitScript(({key,lines})=>localStorage.setItem(key,JSON.stringify(lines)),{key:RAIL_KEY,lines:['山手線']});
 await page.setViewportSize({width:320,height:568});
 await page.goto('/?demo=1&rail=live');
 const rail=page.getByRole('region',{name:'運行情報'});
 await expect(rail).toContainText('運行情報のみ実データ確認中');
 await expect(rail).toContainText('ダイヤ乱れ');
 await rail.getByRole('button',{name:'路線設定'}).click();
 await rail.getByText('一覧にない路線を追加',{exact:true}).click();
 await expect(rail.getByText(/登録した路線を削除して保存するとURLも削除されます/)).toBeVisible();
 await rail.getByLabel('路線名',{exact:true}).fill('山手線');
 await rail.getByLabel('運行情報URL',{exact:true}).fill('https://example.test/rail');
 await rail.getByRole('button',{name:'登録リンクの路線を追加'}).click();
 await expect(rail.getByRole('alert')).toContainText('上の路線一覧から追加できます');
 await rail.getByLabel('路線名',{exact:true}).fill('架空の路線');
 await rail.getByLabel('運行情報URL',{exact:true}).fill('javascript:alert(1)');
 await rail.getByRole('button',{name:'登録リンクの路線を追加'}).click();
 await expect(rail.getByRole('alert')).toContainText('URLを確認');
 await rail.getByLabel('運行情報URL',{exact:true}).fill('https://example.test/rail');
 await rail.getByRole('button',{name:'登録リンクの路線を追加'}).click();
 await rail.getByRole('button',{name:'路線を保存'}).click();
 await expect(rail).toContainText('架空の路線');
 await rail.getByRole('button',{name:/登録路線の情報リンクを確認/}).click();
 await expect(rail.getByRole('link',{name:/登録リンク.*架空の路線/})).toHaveAttribute('href','https://example.test/rail');
 expect(await page.evaluate(key=>localStorage.getItem(key),RAIL_CONFIG_KEY)).toBeNull();
 expect(await page.evaluate(key=>JSON.parse(localStorage.getItem(key)),RAIL_KEY)).toEqual(['山手線']);
 expect(outside.some(url=>url.startsWith('https://public.api.bsky.app/'))).toBe(true);
 expect(outside.every(url=>url.startsWith('https://public.api.bsky.app/'))).toBe(true);
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1)).toBe(true);
 await page.reload();
 await expect(rail).not.toContainText('架空の路線');
 await page.goto('/?demo=1');
 await expect(rail.getByRole('button',{name:'路線設定'})).toHaveCount(0);
});
 
test('都営の15分基準の本文のみを平常運転と混同せず表示する',async({page,baseURL})=>{
 await page.route('**/*',r=>{
  const url=r.request().url();
  if(new URL(url).origin===new URL(baseURL).origin)return r.continue();
  if(url.startsWith('https://api-public.odpt.org/'))return r.fulfill({json:[{
   'odpt:railway':'odpt.Railway:Toei.Shinjuku',
   'odpt:trainInformationText':{ja:'現在、１５分以上の遅延はありません。'},
   'dc:date':new Date().toISOString(),
   'dct:valid':new Date(Date.now()+5*60*1000).toISOString()
  }]});
  if(url.startsWith('https://public.api.bsky.app/'))return r.fulfill({json:{feed:[{post:{author:{did:'did:plc:f2nbethp4g7xfdthyv2wipjo'},record:{createdAt:new Date().toISOString(),text:'京王新線 : ダイヤ乱れ'}}}]}});
  return r.abort();
 });
 await page.setViewportSize({width:320,height:568});
 await page.goto('/?demo=1&rail=live');
 const rail=page.getByRole('region',{name:'運行情報'});
 await rail.getByRole('button',{name:'路線設定'}).click();
 await rail.getByRole('combobox',{name:'追加する路線'}).selectOption('新宿線');
 await rail.getByRole('button',{name:'追加',exact:true}).click();
 await rail.getByRole('button',{name:'路線を保存'}).click();
 await expect(rail.getByText(/新宿線.*15分以上の遅延なし/)).toBeVisible();
 await expect(rail).not.toContainText('新宿線 取得できませんでした');
 await expect(rail).not.toContainText('新宿線 平常');
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1)).toBe(true);
});

test('JR・東武のBot参考と未掲載を区別し、選択時に取得元が分かる',async({page,baseURL})=>{
 await page.route('**/*',r=>{
  const url=r.request().url();
  if(new URL(url).origin===new URL(baseURL).origin)return r.continue();
  if(url.startsWith('https://public.api.bsky.app/'))return r.fulfill({json:{feed:[{post:{author:{did:'did:plc:f2nbethp4g7xfdthyv2wipjo'},record:{createdAt:new Date().toISOString(),text:'南武線[川崎～立川] : 🕒ダイヤ乱れ'}}}]}});
  return r.abort();
 });
 await page.setViewportSize({width:320,height:568});
 await page.goto('/?demo=1&rail=live');
 const rail=page.getByRole('region',{name:'運行情報'});
 await rail.getByRole('button',{name:'路線設定'}).click();
 const select=rail.getByRole('combobox',{name:'追加する路線'});
 await expect(select.getByRole('option',{name:'南武線（Bot参考）'})).toHaveCount(1);
 await expect(select.getByRole('option',{name:'山手線（リンクのみ）'})).toHaveCount(1);
 for(const line of ['南武線','東武スカイツリーライン']){
  await select.selectOption(line);await rail.getByRole('button',{name:'追加',exact:true}).click();
 }
 await rail.getByRole('button',{name:'路線を保存'}).click();
 await expect(rail.getByRole('list',{name:'乱れている路線'})).toContainText('南武線（Bot参考）');
 await expect(rail).toContainText('東武スカイツリーライン Bot掲載なし（運行未確認）');
 await expect(rail).not.toContainText('東武スカイツリーライン 平常');
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1)).toBe(true);
});
