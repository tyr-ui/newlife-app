import {test,expect} from '@playwright/test';
test('メモを編集せず読める、参照リンクを区別し固定費を混ぜない',async({page})=>{
 const remote=[];await page.route('**/*',route=>{if(new URL(route.request().url()).origin==='http://localhost:4173')return route.continue();remote.push(route.request().url());return route.abort()});
 await page.setViewportSize({width:320,height:700});await page.goto('/?demo=1&ui=live');
 await page.getByRole('navigation',{name:'主な画面'}).getByRole('button',{name:'メモ',exact:true}).click();
 const region=page.getByRole('region',{name:'メモ・リンク'});await expect(region.getByText('架空の通信費見積もり',{exact:true})).toHaveCount(0);
 const add=async(name,category,body,url)=>{await region.getByRole('button',{name:'＋ メモを追加',exact:true}).click();const d=page.getByRole('dialog');await d.getByLabel('項目名',{exact:true}).fill(name);await d.getByLabel('分類',{exact:true}).fill(category);await d.getByLabel('詳細',{exact:true}).fill(body);if(url)await d.getByLabel('URL',{exact:true}).fill(url);await d.getByRole('button',{name:'保存',exact:true}).click();await expect(d).toHaveCount(0)};
 await add('架空の旅行メモ','旅行','宿泊の候補を確認','');await add('架空の予約リンク','旅行','予約先の参照情報','https://example.invalid/travel');
 const filters=region.getByRole('group',{name:'メモの表示種類'});await filters.getByRole('button',{name:'リンク',exact:true}).click();
 await expect(region.getByRole('link',{name:'架空の予約リンクのリンクを開く'})).toHaveAttribute('href','https://example.invalid/travel');await expect(region.getByText('架空の旅行メモ',{exact:true})).toHaveCount(0);
 await filters.getByRole('button',{name:'メモ',exact:true}).click();await region.getByLabel('メモの分類').selectOption('旅行');await expect(region.getByText('架空の旅行メモ',{exact:true})).toBeVisible();
 await region.getByText('本文を読む',{exact:true}).click();await expect(region.getByText('宿泊の候補を確認',{exact:true})).toBeVisible();await expect(page.getByRole('dialog')).toHaveCount(0);
 await region.getByLabel('メモ・リンク内を検索').fill('存在しない');await expect(region.getByText('条件に一致するメモはありません。')).toBeVisible();await region.getByRole('button',{name:'メモの絞り込みを解除'}).click();
 await expect(region.getByText('架空の旅行メモ',{exact:true})).toBeVisible();expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);expect(remote).toEqual([]);
});
