import {test,expect} from '@playwright/test';
test('連絡帳の隔離デモをメモから開き、投稿とToDo転記を確認できる',async({page})=>{
 const remote=[];await page.route('**/*',route=>{if(new URL(route.request().url()).origin==='http://localhost:4173')return route.continue();remote.push(route.request().url());return route.abort()});
 await page.setViewportSize({width:320,height:700});await page.goto('/?demo=1&ui=live&notebook=1&empty=1');
 const nav=page.getByRole('navigation',{name:'主な画面'});await nav.getByRole('button',{name:'メモ',exact:true}).click();
 await page.getByRole('region',{name:'連絡帳の試作'}).getByRole('button',{name:/連絡帳/}).click();
 const notebook=page.getByRole('region',{name:'連絡帳'});
 await notebook.getByRole('button',{name:/架空の旅行/}).click();await expect(notebook.locator('.notebook-message')).toHaveCount(1);
 await notebook.getByLabel('メッセージ',{exact:true}).fill('架空の予約を確認する');
 await notebook.getByRole('button',{name:'送信',exact:true}).click();
 const msg=notebook.locator('.notebook-message.own').filter({hasText:'架空の予約を確認する'});await expect(msg).toHaveCount(1);
 await msg.getByRole('button',{name:'ToDoに追加'}).click();
 const dialog=page.getByRole('dialog');await expect(dialog.getByLabel('手続き名')).toHaveValue('架空の予約を確認する');
 await dialog.getByRole('button',{name:'保存',exact:true}).click();
 await nav.getByRole('button',{name:'ToDo',exact:true}).click();await expect(page.getByRole('button',{name:'架空の予約を確認するを完了',exact:true})).toBeVisible();
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);expect(remote).toEqual([]);
 await page.reload();await nav.getByRole('button',{name:'メモ',exact:true}).click();await page.getByRole('region',{name:'連絡帳の試作'}).getByRole('button',{name:/連絡帳/}).click();await notebook.getByRole('button',{name:/架空の旅行/}).click();
 await expect(notebook.getByText('架空の予約を確認する',{exact:true})).toHaveCount(0);
});

test('連絡帳の試作は明示的な架空デモに限定され、通常デモや旧比較版には露出しない',async({page})=>{
 for(const url of ['/?demo=1','/?demo=1&ui=live','/?demo=1&ui=live&notebook=0']){
  await page.goto(url);await page.getByRole('navigation',{name:'主な画面'}).getByRole('button',{name:'メモ',exact:true}).click();await expect(page.getByRole('region',{name:'連絡帳の試作'})).toHaveCount(0);
 }
 await page.goto('/?demo=1&ui=legacy&notebook=1');await expect(page.getByRole('navigation',{name:'主な画面'}).getByRole('button',{name:'買い物',exact:true})).toBeVisible();await expect(page.getByRole('region',{name:'連絡帳の試作'})).toHaveCount(0);
 await page.goto('/?demo=1&notebook=1');await page.getByRole('navigation',{name:'主な画面'}).getByRole('button',{name:'メモ',exact:true}).click();await expect(page.getByRole('region',{name:'連絡帳の試作'})).toBeVisible();await expect(page.getByRole('region',{name:'メモ・リンク'})).toBeVisible();
});
