import {test,expect} from '@playwright/test';
import {normalizeRailLines,RAIL_LIMIT,RAIL_GROUPS,RAIL_KEY,railOfficialSources} from '../src/home-rail.js';
test('路線の保存値は既知の重複なし8件まで・明示空は保持',()=>{
 expect(normalizeRailLines(null)).toEqual(['京王新線']);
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
 await rail.getByRole('button',{name:'山手線を上へ'}).click();
 await expect(rail.getByRole('list',{name:'選択した路線'}).getByRole('listitem').first()).toContainText('山手線');
 await rail.getByRole('button',{name:'路線を保存'}).click();
 await expect(rail).toContainText('山手線・京王新線');
 await page.reload();await expect(rail).toContainText('山手線・京王新線');
 const sources=rail.getByRole('button',{name:/^公式運行情報を確認：/});
 await expect(sources).toHaveAttribute('aria-expanded','false');
 await sources.click();
 const official=rail.getByRole('list',{name:'登録路線の公式運行情報'});
 await expect(official.getByRole('link')).toHaveCount(2);
 await expect(official.getByRole('link').first()).toHaveAttribute('href','https://traininfo.jreast.co.jp/train_info/kanto.aspx');
 await expect(official.getByRole('link',{name:/京王電鉄/})).toHaveAttribute('href','https://www.keio.co.jp/unkou/unkou_pc.html');
 await expect(official.getByRole('link',{name:/京王電鉄/})).toHaveAttribute('rel','noopener noreferrer');
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1)).toBe(true);
 await sources.click();await expect(official).toHaveCount(0);
 await edit.click();await rail.getByRole('button',{name:'山手線を削除'}).click();await rail.getByRole('button',{name:'取消'}).click();
 await expect(rail).toContainText('山手線・京王新線');
 await edit.click();await rail.getByRole('button',{name:'京王新線を削除'}).click();await rail.getByRole('button',{name:'山手線を削除'}).click();await rail.getByRole('button',{name:'路線を保存'}).click();
 await page.reload();await expect(rail).toContainText('路線未設定');await expect(sources).toHaveCount(0);
 for(const width of [320,390]){await page.setViewportSize({width,height:844});await edit.click();expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1)).toBe(true);await edit.click()}
 await page.goto('/?demo=1');await expect(rail).toContainText('京王新線');await expect(edit).toHaveCount(0);
 expect(await page.evaluate(key=>JSON.parse(localStorage.getItem(key)),RAIL_KEY)).toEqual([]);
 expect(outside.every(url=>url.startsWith('https://api.open-meteo.com/'))).toBe(true);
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
 await expect(rail).toContainText('京王新線・山手線');
 await page.reload();
 await expect(picker).toHaveAttribute('data-selected-region','yokohama');
 await expect(rail).toContainText('京王新線・山手線');
 await expect(rail).toContainText('未取得・準備中');
 for(const width of [320,390]){await page.setViewportSize({width,height:844});expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1)).toBe(true)}
 await page.goto('/?demo=1');
 await expect(rail).toContainText('京王新線');
 await expect(rail).not.toContainText('山手線');
 await expect(picker).toHaveCount(0);
});
