import {test,expect} from '@playwright/test';

test('固定費の件数は生活情報全体ではなく固定費の範囲で表示する',async({page})=>{
 await page.setViewportSize({width:320,height:844});
 await page.goto('/?demo=1&theme=dark');
 await page.getByRole('navigation',{name:'主な画面'}).getByRole('button',{name:'暮らし',exact:true}).click();
 await page.getByRole('region',{name:'暮らしのメニュー'}).getByRole('button',{name:'固定費',exact:true}).click();
 const count=page.locator('.list-title .muted');
 await expect(page.getByRole('heading',{name:'固定費',exact:true})).toBeVisible();
 await expect(count).toHaveText('固定費・見積もり全1件');
 const search=page.getByRole('searchbox',{name:'項目を検索'});
 await search.fill('一致しない架空の検索語987654');
 await expect(count).toHaveText('固定費・見積もり全1件中0件表示');
 await search.clear();
 await expect(count).toHaveText('固定費・見積もり全1件');
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1)).toBe(true);
});
