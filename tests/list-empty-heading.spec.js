import {test,expect} from '@playwright/test';

test('0件の一覧では検索・分類・並び替えより先に追加導線を示す',async({page})=>{
 await page.setViewportSize({width:320,height:844});
 await page.goto('/?demo=1&theme=dark');
 await page.getByRole('navigation',{name:'主な画面'}).getByRole('button',{name:'暮らし',exact:true}).click();
 await page.getByRole('region',{name:'暮らしのメニュー'}).getByRole('button',{name:'連絡先',exact:true}).click();
 await expect(page.getByRole('heading',{name:'連絡先',exact:true})).toBeVisible();
 await expect(page.getByText('項目はまだありません。',{exact:true})).toBeVisible();
 await expect(page.getByRole('button',{name:'最初の連絡先を追加',exact:true})).toBeVisible();
 await expect(page.getByRole('searchbox',{name:'項目を検索'})).toHaveCount(0);
 await expect(page.getByRole('combobox',{name:'分類',exact:true})).toHaveCount(0);
 await expect(page.getByRole('combobox',{name:'並び順',exact:true})).toHaveCount(0);
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1)).toBe(true);
});

test('契約入口から既存メモを開くと見出しは生活メモになる',async({page})=>{
 await page.setViewportSize({width:390,height:844});
 await page.goto('/?demo=1');
 await page.getByRole('navigation',{name:'主な画面'}).getByRole('button',{name:'暮らし',exact:true}).click();
 await page.getByRole('region',{name:'暮らしのメニュー'}).getByRole('button',{name:/^保険・契約・保証/}).click();
 const dialog=page.getByRole('dialog',{name:'保険・契約・保証',exact:true});
 await dialog.getByRole('button',{name:'既存の契約・設備メモを見る ›',exact:true}).click();
 await expect(page.getByRole('heading',{name:'生活メモ',exact:true})).toBeVisible();
 await expect(page.getByRole('heading',{name:'生活情報',exact:true})).toHaveCount(0);
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1)).toBe(true);
});
