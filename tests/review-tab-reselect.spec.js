import {test,expect} from '@playwright/test';

test('同じタブの再タップは先頭へ戻り絞り込みと登録結果を維持する',async({page})=>{
 await page.setViewportSize({width:320,height:568});
 await page.goto('/?demo=1&ui=legacy');
 const nav=page.getByRole('navigation',{name:'主な画面'});
 const tab=nav.getByRole('button',{name:'買い物',exact:true});
 await tab.click();
 const search=page.getByRole('searchbox');
 await search.fill('架空');
 await page.getByRole('button',{name:'＋ 買い物に追加'}).click();
 const dialog=page.getByRole('dialog');
 await dialog.getByLabel('商品名',{exact:true}).fill('架空の再タップ試験');
 await dialog.getByRole('button',{name:'保存',exact:true}).click();
 const saved=page.getByRole('region',{name:'品目の登録結果'});
 await expect(saved).toContainText('架空の再タップ試験');
 await page.evaluate(()=>window.scrollTo(0,document.documentElement.scrollHeight));
 await expect.poll(()=>page.evaluate(()=>window.scrollY)).toBeGreaterThan(0);
 await tab.click();
 await expect.poll(()=>page.evaluate(()=>window.scrollY)).toBe(0);
 await expect(search).toHaveValue('架空');
 await expect(saved).toContainText('架空の再タップ試験');
});

test('カテゴリ型ホームの再タップはスクロールだけ戻し表示設定を維持する',async({page})=>{
 await page.setViewportSize({width:320,height:568});
 await page.goto('/?demo=1&concept=portal&theme=dark');
 const nav=page.getByRole('navigation',{name:'主な画面'});
 const section=page.getByRole('region',{name:'生活カテゴリ'});
 await section.getByRole('button',{name:'すべてのカテゴリ',exact:true}).click();
 await expect(section.locator('.portal-tile')).toHaveCount(12);
 await page.evaluate(()=>window.scrollTo(0,document.documentElement.scrollHeight));
 await expect.poll(()=>page.evaluate(()=>window.scrollY)).toBeGreaterThan(0);
 await nav.getByRole('button',{name:'ホーム',exact:true}).click();
 await expect.poll(()=>page.evaluate(()=>window.scrollY)).toBe(0);
 await expect(section.locator('.portal-tile')).toHaveCount(12);
 await expect(page.locator('html')).toHaveAttribute('data-review-theme','dark');
});
