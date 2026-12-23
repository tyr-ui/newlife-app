import {test,expect} from '@playwright/test';

test('ToDoへURLを貼ると題名とリンクに分かれて保存される',async({page})=>{
 await page.setViewportSize({width:390,height:844});
 await page.goto('/?demo=1&theme=light');
 const nav=page.getByRole('navigation',{name:'主な画面'});
 await nav.getByRole('button',{name:'ToDo',exact:true}).click();
 const form=page.getByRole('form',{name:'ToDoの直接追加'});
 await form.getByLabel('やることを入力').fill('架空の病院を予約する https://example.com/reserve');
 await form.getByRole('button',{name:'追加',exact:true}).click();
 const receipt=page.getByRole('region',{name:'ToDoの追加結果'});
 await expect(receipt).toContainText('リンクも保存しました');
 await expect(receipt.getByRole('link',{name:'リンクを開く ↗'})).toHaveAttribute('href','https://example.com/reserve');
 await expect(page.getByText('リンクあり ↗')).toBeVisible();
 // URLだけでも題名候補が付いて保存できる。
 await form.getByLabel('やることを入力').fill('https://example.com/%E4%BA%88%E7%B4%84%E6%89%8B%E9%A0%86');
 await form.getByRole('button',{name:'追加',exact:true}).click();
 await expect(page.getByRole('button',{name:'予約手順を完了',exact:true})).toBeVisible();
 // 編集画面でも関連URLを確認して開ける。
 await page.getByRole('button',{name:/架空の病院を予約する/}).last().click();
 const dialog=page.getByRole('dialog');
 await expect(dialog.getByLabel('関連URL（任意）')).toHaveValue('https://example.com/reserve');
 await expect(dialog.getByRole('link',{name:'リンクを開く ↗'})).toHaveAttribute('href','https://example.com/reserve');
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1)).toBe(true);
});

test('買い足しが必要な消耗品を購入品へ引き継ぎ、重複登録しない',async({page})=>{
 await page.setViewportSize({width:320,height:844});
 await page.goto('/?demo=1&theme=dark');
 const nav=page.getByRole('navigation',{name:'主な画面'});
 await nav.getByRole('button',{name:'暮らし',exact:true}).click();
 await page.getByRole('region',{name:'暮らしのメニュー'}).getByRole('button',{name:/^家事 掃除・消耗品/}).click();
 await page.getByText('消耗品の残量確認を追加',{exact:true}).click();
 await page.getByRole('button',{name:'＋ 自由に消耗品を追加'}).click();
 const dialog=page.getByRole('dialog',{name:'家事を追加'});
 await dialog.getByLabel('家事名').fill('架空の洗剤');
 await dialog.getByRole('button',{name:'保存',exact:true}).click();
 await expect(dialog).toHaveCount(0);
 const row=page.locator('article.record').filter({has:page.getByRole('heading',{name:'架空の洗剤',exact:true})});
 await row.getByRole('button',{name:'買い足しが必要',exact:true}).click();
 await row.getByRole('button',{name:'購入品に追加',exact:true}).click();
 await expect(page.getByText(/購入・備品の未注文に追加しました/)).toBeVisible();
 await expect(row.getByText('購入品に登録済み（未注文）')).toBeVisible();
 await expect(row.getByRole('button',{name:'購入品に追加',exact:true})).toHaveCount(0);
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1)).toBe(true);
});
