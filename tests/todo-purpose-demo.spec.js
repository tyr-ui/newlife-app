import {test,expect} from '@playwright/test';
test('目的別ToDo比較は家事を分離し分類変更とホーム件数を保つ',async({page})=>{
 await page.setViewportSize({width:320,height:700});
 await page.goto('/?demo=1&ui=live&home-layout=split&home-variant=daily&todo-purpose=compare');
 const nav=page.getByRole('navigation',{name:'主な画面'});
 await expect(page.getByRole('region',{name:'未完了のToDo'}).getByRole('button',{name:'未完了 5件',exact:true})).toBeVisible();
 await nav.getByRole('button',{name:'ToDo',exact:true}).click();
 const group=page.getByRole('group',{name:'目的別の絞り込み'});
 await expect(group.getByRole('button',{name:'引っ越し 5件',exact:true})).toBeVisible();
 await expect(page.getByRole('button',{name:/架空の定期掃除/})).toHaveCount(0);
 await group.getByRole('button',{name:'引っ越し 5件',exact:true}).click();
 await page.getByLabel('架空の洗濯機置場の大分類').selectOption('daily');
 await expect(group.getByRole('button',{name:'引っ越し 4件',exact:true})).toBeVisible();
 await group.getByRole('button',{name:'日常生活 1件',exact:true}).click();
 await expect(page.getByRole('heading',{name:'ToDoリスト 1件'})).toBeVisible();
 await expect(page.getByRole('button',{name:'架空の洗濯機置場を完了',exact:true})).toBeVisible();
 await nav.getByRole('button',{name:'ホーム',exact:true}).click();
 await expect(page.getByRole('region',{name:'未完了のToDo'}).getByRole('button',{name:'未完了 5件',exact:true})).toBeVisible();
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1)).toBe(true);
});

test('暮らしの統合機能一覧から非表示ナビの全入口を開ける',async({page})=>{
 await page.setViewportSize({width:320,height:700});
 await page.goto('/?demo=1&ui=live&home-layout=split&home-variant=daily&living-layout=custom&living-directory=unified');
 const nav=page.getByRole('navigation',{name:'主な画面'});
 await page.getByRole('button',{name:'設定・バックアップ',exact:true}).click();
 await page.getByText('下部タブの表示・並び順',{exact:true}).click();
 await page.getByRole('checkbox',{name:'記録',exact:true}).uncheck();
 await page.getByRole('button',{name:'‹ ホームに戻る',exact:true}).click();
 await expect(nav.getByRole('button',{name:'記録',exact:true})).toHaveCount(0);
 await nav.getByRole('button',{name:'暮らし',exact:true}).click();
 await expect(page.getByText('下部タブに表示していない機能',{exact:true})).toHaveCount(0);
 const menu=page.getByRole('region',{name:'暮らしのメニュー'});
 for(const label of ['住まい','家具・家電','購入予算','固定費','家事・消耗品','連絡先','ToDo','記録'])await expect(menu.locator('.portal-tile').filter({hasText:label}).first()).toBeVisible();
 await menu.locator('.portal-tile').filter({hasText:'記録'}).click();
 await expect(page.getByRole('dialog')).toBeVisible();
 await expect(page.getByRole('button',{name:'ToDoを登録',exact:true})).toBeVisible();
});
