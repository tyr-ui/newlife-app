import {test,expect} from '@playwright/test';
test('全画面ダーク試作はナビ・既存一覧・入力ダイアログにも適用し通常デモを変えない',async({page})=>{
 const remote=[];
 await page.route('**/*',route=>{if(new URL(route.request().url()).origin==='http://localhost:4173')return route.continue();remote.push(route.request().url());return route.abort()});
 await page.setViewportSize({width:320,height:700});
 await page.goto('/?demo=1&concept=portal&theme=dark');
 const root=page.locator('html'),nav=page.getByRole('navigation',{name:'主な画面'});
 await expect(root).toHaveAttribute('data-review-theme','dark');
 await expect(page.locator('.header')).toHaveCSS('background-color','rgb(36, 38, 42)');
 await expect(nav).toHaveCSS('background-color','rgb(36, 38, 42)');
 for(const name of ['やること','暮らし','お金','ホーム']){
  await nav.getByRole('button',{name,exact:true}).click();
  await expect(nav.getByRole('button',{name,exact:true})).toHaveAttribute('aria-current','page');
  await expect(page.locator('.concept-home')).toHaveCSS('color','rgb(240, 241, 244)');
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
 }
 await page.goto('/?demo=1&ui=legacy&theme=dark');
 await nav.getByRole('button',{name:'買い物',exact:true}).click();
 await expect(page.locator('.list-controls')).toHaveCSS('background-color','rgb(36, 38, 42)');
 await page.getByRole('button',{name:'＋ 買い物に追加'}).click();
 const dialog=page.getByRole('dialog');
 await expect(dialog).toHaveCSS('background-color','rgb(36, 38, 42)');
 const field=dialog.getByLabel('商品名',{exact:true});
 await expect(field).toHaveCSS('color','rgb(240, 241, 244)');
 await field.fill('架空のダーク試作');
 await dialog.getByRole('button',{name:'保存',exact:true}).click();
 await expect(page.getByRole('region',{name:'品目の登録結果'})).toContainText('架空のダーク試作');
 await page.goto('/?demo=1&ui=legacy');
 await expect(root).not.toHaveAttribute('data-review-theme','dark');
 await expect(page.locator('.header')).toHaveCSS('background-color','rgb(255, 255, 255)');
 expect(remote).toEqual([]);
});
