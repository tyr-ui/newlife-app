import {test,expect} from '@playwright/test';

test('検索で見つからない連絡先は検索語を引き継いで追加でき、同名の既存項目では出さない',async({page})=>{
 await page.setViewportSize({width:320,height:844});
 await page.goto('/?demo=1&theme=dark');
 await page.getByRole('navigation',{name:'主な画面'}).getByRole('button',{name:'暮らし',exact:true}).click();
 await page.getByRole('region',{name:'暮らしのメニュー'}).getByRole('button',{name:'連絡先',exact:true}).click();
 await page.getByRole('button',{name:'＋ 連絡先に追加'}).click();
 const addDialog=page.getByRole('dialog',{name:'連絡先に追加'});
 await addDialog.getByLabel('連絡先名',{exact:true}).fill('架空の既存窓口');
 await addDialog.getByRole('button',{name:'保存',exact:true}).click();
 await expect(addDialog).toHaveCount(0);
 const search=page.getByRole('searchbox',{name:'項目を検索'});
 await search.fill('架空の新しい窓口');
 await expect(page.getByText('条件に一致する項目がありません。',{exact:true})).toBeVisible();
 await page.getByRole('button',{name:'「架空の新しい窓口」を連絡先として追加',exact:true}).click();
 const dialog=page.getByRole('dialog');
 await expect(dialog.getByLabel('連絡先名',{exact:true})).toHaveValue('架空の新しい窓口');
 await dialog.getByRole('button',{name:'閉じる',exact:true}).click();
 await expect(dialog).toHaveCount(0);
 // Same name already exists but is hidden by the status filter: no add button,
 // so a duplicate contact is not created by mistake.
 await search.fill('架空の既存窓口');
 await page.getByLabel('状態',{exact:true}).selectOption('done');
 await expect(page.getByText('条件に一致する項目がありません。',{exact:true})).toBeVisible();
 await expect(page.getByRole('button',{name:'「架空の既存窓口」を連絡先として追加',exact:true})).toHaveCount(0);
 await page.getByRole('button',{name:'絞り込みを解除',exact:true}).click();
 await expect(page.getByText('架空の既存窓口',{exact:true})).toBeVisible();
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1)).toBe(true);
});

test('検索語から追加した連絡先を保存すると一覧に表示される',async({page})=>{
 await page.setViewportSize({width:390,height:844});
 await page.goto('/?demo=1&theme=light');
 await page.getByRole('navigation',{name:'主な画面'}).getByRole('button',{name:'暮らし',exact:true}).click();
 await page.getByRole('region',{name:'暮らしのメニュー'}).getByRole('button',{name:'連絡先',exact:true}).click();
 await page.getByRole('button',{name:'＋ 連絡先に追加'}).click();
 const addDialog=page.getByRole('dialog',{name:'連絡先に追加'});
 await addDialog.getByLabel('連絡先名',{exact:true}).fill('架空の既存窓口');
 await addDialog.getByRole('button',{name:'保存',exact:true}).click();
 await expect(addDialog).toHaveCount(0);
 await page.getByRole('searchbox',{name:'項目を検索'}).fill('架空の新しい窓口');
 await page.getByRole('button',{name:'「架空の新しい窓口」を連絡先として追加',exact:true}).click();
 const dialog=page.getByRole('dialog');
 await expect(dialog.getByLabel('連絡先名',{exact:true})).toHaveValue('架空の新しい窓口');
 await dialog.getByLabel('電話番号',{exact:true}).fill('03-1234-5678');
 await dialog.getByRole('button',{name:'保存',exact:true}).click();
 await expect(dialog).toHaveCount(0);
 await expect(page.getByText('架空の新しい窓口',{exact:true})).toBeVisible();
 await expect(page.getByRole('link',{name:'架空の新しい窓口に電話する（03-1234-5678）'})).toBeVisible();
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1)).toBe(true);
});
