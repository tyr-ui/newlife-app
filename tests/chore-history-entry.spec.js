import {test,expect} from '@playwright/test';

test('暮らしとToDoから同じ家事実施履歴を開ける',async({page})=>{
 await page.setViewportSize({width:320,height:844});
 await page.goto('/?demo=1&theme=dark');
 const nav=page.getByRole('navigation',{name:'主な画面'});
 await nav.getByRole('button',{name:'暮らし',exact:true}).click();
 await page.getByRole('region',{name:'暮らしのメニュー'}).getByRole('button',{name:/^家事 掃除・消耗品/}).click();
 const heading=page.getByRole('heading',{name:'定期家事・メンテナンス',exact:true});
 await expect(heading).toBeVisible();
 await expect(page.getByText(/掃除・ごみ出しなどの定期家事の実施日と履歴をここで管理/)).toBeVisible();
 const row=page.locator('article.record').filter({has:page.getByRole('heading',{name:'架空の定期掃除',exact:true})});
 await expect(row).toBeVisible();
 await row.getByRole('button',{name:'今日の完了を記録',exact:true}).click();
 await expect(row.getByRole('button',{name:'今日は完了済み',exact:true})).toBeDisabled();
 await nav.getByRole('button',{name:'ToDo',exact:true}).click();
 await page.getByRole('button',{name:'家事（掃除・履歴）',exact:true}).click();
 await expect(heading).toBeVisible();
 await expect(row.getByRole('button',{name:'今日は完了済み',exact:true})).toBeDisabled();
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1)).toBe(true);
});
