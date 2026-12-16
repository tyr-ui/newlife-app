import {expect,test} from '@playwright/test';
test('日本時間の翌日になったら天気欄の日付も翌日に切り替わる',async({page,baseURL})=>{
 const start=new Date('2026-12-16T14:59:30Z');
 await page.clock.install({time:start});
 await page.route('**/*',r=>new URL(r.request().url()).origin===new URL(baseURL).origin?r.continue():r.abort());
 let calls=0;
 await page.route('https://api.open-meteo.com/**',r=>{
  const date=calls++?'2026-12-17':'2026-12-16';
  const days=Array.from({length:7},(_,i)=>new Date(Date.parse(date)+i*86400000).toISOString().slice(0,10));
  return r.fulfill({json:{current:{time:date+'T00:00',temperature_2m:12,weather_code:0},daily:{time:days,weather_code:days.map(()=>0),temperature_2m_max:days.map(()=>14),temperature_2m_min:days.map(()=>5),precipitation_probability_max:days.map(()=>10)}}});
 });
 await page.goto('/tests/dot-weather-midnight.html?weather-fixture=1');
 const card=page.getByRole('region',{name:'天気・服装'});
 await expect(card.getByRole('status')).toContainText('取得済み');
 await expect(card.locator('time')).toHaveAttribute('datetime','2026-12-16');
 await page.clock.fastForward(61000);
 await expect(card.getByRole('status')).toContainText('未取得');
 await expect(card.locator('time')).toHaveAttribute('datetime','2026-12-17',{timeout:1200});
 expect(calls).toBe(1);
 await page.clock.fastForward(5*60*1000);
 await expect(card.getByRole('status')).toContainText('取得済み');
 await card.getByText('週間予報',{exact:true}).click();
 await expect(card.getByRole('group',{name:/^2026-12-17 晴れ/})).toContainText('今日');
 expect(calls).toBe(2);
});
