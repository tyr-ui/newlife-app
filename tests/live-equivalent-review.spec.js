import {test,expect} from '@playwright/test';
test('通常新版と同じUIを架空データで確認し本番に接続しない',async({page})=>{
 const remote=[];
 await page.route('**/*',route=>{if(new URL(route.request().url()).origin==='http://localhost:4173')return route.continue();remote.push(route.request().url());return route.abort()});
 for(const width of [320,390]){
  await page.setViewportSize({width,height:700});
  await page.goto('/?demo=1&ui=live');
  const nav=page.getByRole('navigation',{name:'主な画面'});
  await expect(nav.getByRole('button',{name:'ToDo',exact:true})).toBeVisible();
  await expect(nav.getByRole('button',{name:'記録する',exact:true})).toBeVisible();
  await expect(page.getByRole('region',{name:'要対応'}).getByRole('heading',{name:/要対応 \d+件/})).toBeVisible();
  await expect(page.getByText(/入居日：/)).toBeVisible();
  await expect(page.getByRole('region',{name:'生活費と入居日'})).toHaveCount(0);
  await expect(page.getByRole('link',{name:/家計・資産/})).toHaveAttribute('href','https://futarikakeibo-f281b.web.app/?demo=1&balance=1');
  await expect(page.getByText('ホームの表示・並び順を変更',{exact:true})).toHaveCount(0);
  await page.getByRole('region',{name:'生活カテゴリ'}).getByRole('button',{name:/家具・家電/}).click();
  await page.getByRole('region',{name:'購入予算の概要'}).getByRole('button',{name:'分類別の内訳を見る ›'}).click();
  await expect(page.getByRole('heading',{name:'購入予算',exact:true})).toBeVisible();
  await nav.getByRole('button',{name:'ToDo',exact:true}).click();
  await expect(page.getByRole('heading',{name:/ToDoリスト/})).toBeVisible();
  await page.getByRole('button',{name:'設定・バックアップ',exact:true}).click();
  await expect(page.getByText('ホームの表示・並び順を変更',{exact:true})).toBeVisible();
  await expect(page.getByText('下部タブの表示・並び順',{exact:true})).toHaveCount(0);
  await page.getByText('ホームの表示・並び順を変更',{exact:true}).click();
  await expect(page.getByRole('checkbox',{name:'固定費',exact:true})).toBeVisible();
  await nav.getByRole('button',{name:'暮らし',exact:true}).click();
  const all=page.getByRole('region',{name:'すべての機能'});
  await expect(all.getByRole('link',{name:/家計・資産/})).toHaveAttribute('href','https://futarikakeibo-f281b.web.app/?demo=1&balance=1');
  await expect(all.locator('.portal-tile')).toHaveCount(18);
  await page.getByRole('button',{name:'設定・バックアップ',exact:true}).click();
  await page.getByRole('button',{name:'ダークモードにする',exact:true}).click();
  await expect(page.locator('html')).toHaveAttribute('data-review-theme','dark');
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
 }
 expect(remote).toEqual([]);
});
test('通常新版相当の空データでは要対応0件をコンパクト表示',async({page})=>{
 await page.goto('/?demo=1&ui=live&empty=1');
 await expect(page.getByRole('region',{name:'要対応'}).getByRole('heading',{name:'要対応 0件',exact:true})).toBeVisible();
 await expect(page.locator('.dashboard-counts')).toHaveCount(0);
 for(const label of ['期限超過 0','今日 0','近日 0'])await expect(page.getByRole('region',{name:'要対応'}).getByRole('button',{name:label,exact:true})).toBeVisible();
});
