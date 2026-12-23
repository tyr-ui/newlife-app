import {test,expect} from '@playwright/test';

test('連絡先の電話番号からそのまま電話でき、内線付きはリンクにしない',async({page})=>{
 await page.setViewportSize({width:320,height:844});
 await page.goto('/?demo=1&theme=dark');
 const nav=page.getByRole('navigation',{name:'主な画面'});
 await nav.getByRole('button',{name:'暮らし',exact:true}).click();
 await page.getByRole('region',{name:'暮らしのメニュー'}).getByRole('button',{name:'連絡先',exact:true}).click();
 const add=async(name,phone)=>{
  await page.getByRole('button',{name:'＋ 連絡先に追加'}).click();
  const dialog=page.getByRole('dialog',{name:'連絡先に追加'});
  await dialog.getByLabel('連絡先名',{exact:true}).fill(name);
  await dialog.getByLabel('電話番号',{exact:true}).fill(phone);
  await dialog.getByRole('button',{name:'保存',exact:true}).click();
  await expect(dialog).toHaveCount(0);
 };
 await add('架空の窓口','03-1234-5678');
 const call=page.getByRole('link',{name:'架空の窓口に電話する（03-1234-5678）'});
 await expect(call).toBeVisible();
 await expect(call).toHaveAttribute('href','tel:0312345678');
 await add('架空の内線窓口','03-1111-2222（内線9）');
 await expect(page.getByText('架空の内線窓口',{exact:true})).toBeVisible();
 await expect(page.locator('a[href^="tel:"]')).toHaveCount(1);
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1)).toBe(true);
});

test('検索で見つからない固定費は検索語を引き継いで追加できる',async({page})=>{
 await page.setViewportSize({width:390,height:844});
 await page.goto('/?demo=1&theme=light');
 const nav=page.getByRole('navigation',{name:'主な画面'});
 await nav.getByRole('button',{name:'暮らし',exact:true}).click();
 await page.getByRole('region',{name:'暮らしのメニュー'}).getByRole('button',{name:'固定費',exact:true}).click();
 await page.getByRole('searchbox',{name:'項目を検索'}).fill('架空の新しい固定費');
 await expect(page.getByText('条件に一致する項目がありません。',{exact:true})).toBeVisible();
 await page.getByRole('button',{name:'「架空の新しい固定費」を固定費の見積もりとして追加',exact:true}).click();
 const dialog=page.getByRole('dialog');
 await expect(dialog.getByLabel('項目名',{exact:true})).toHaveValue('架空の新しい固定費');
 await dialog.getByRole('button',{name:'閉じる',exact:true}).click();
 await expect(dialog).toHaveCount(0);
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1)).toBe(true);
});

test('検索で見つからない購入品は検索語を引き継いで追加できる',async({page})=>{
 await page.setViewportSize({width:320,height:844});
 await page.goto('/?demo=1&theme=dark');
 const nav=page.getByRole('navigation',{name:'主な画面'});
 await nav.getByRole('button',{name:'暮らし',exact:true}).click();
 await page.getByRole('region',{name:'暮らしのメニュー'}).getByRole('button',{name:'購入・備品',exact:true}).click();
 await page.getByRole('searchbox',{name:'項目を検索'}).fill('架空の新しい購入品');
 await expect(page.getByText('条件に一致する項目がありません。',{exact:true})).toBeVisible();
 await page.getByRole('button',{name:'「架空の新しい購入品」を購入品として追加',exact:true}).click();
 const dialog=page.getByRole('dialog');
 await expect(dialog.getByLabel('商品名',{exact:true})).toHaveValue('架空の新しい購入品');
 await dialog.getByRole('button',{name:'閉じる',exact:true}).click();
 await expect(dialog).toHaveCount(0);
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1)).toBe(true);
});
