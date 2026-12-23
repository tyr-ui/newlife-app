import {test,expect} from '@playwright/test';
test('編集画面からのゴミ箱移動は取消時に未保存入力を保持し確定時のみ移動する',async({page})=>{
 await page.setViewportSize({width:320,height:700});await page.goto('/?demo=1&ui=live&empty=1');
 await page.getByRole('navigation',{name:'主な画面'}).getByRole('button',{name:'ToDo',exact:true}).click();
 const form=page.getByRole('form',{name:'ToDoの直接追加'});await form.getByLabel('やることを入力').fill('架空の編集削除');await form.getByRole('button',{name:'追加',exact:true}).click();
 await page.locator('.concept-line').filter({hasText:'架空の編集削除'}).click();const dialog=page.getByRole('dialog');await dialog.getByLabel('ToDo名',{exact:true}).fill('架空の未保存変更');
 await dialog.getByRole('button',{name:'ゴミ箱へ移動',exact:true}).click();const confirm=dialog.getByRole('region',{name:'編集項目のゴミ箱移動確認'});await expect(confirm).toContainText('未保存の入力');await confirm.getByRole('button',{name:'キャンセル',exact:true}).click();await expect(dialog.getByLabel('ToDo名',{exact:true})).toHaveValue('架空の未保存変更');
 await dialog.getByRole('button',{name:'ゴミ箱へ移動',exact:true}).click();await confirm.getByRole('button',{name:'ゴミ箱へ移動する',exact:true}).click();await expect(dialog).toHaveCount(0);await expect(page.getByRole('button',{name:'架空の編集削除を完了',exact:true})).toHaveCount(0);
});
test('ほしい物と家事の専用一覧で複数選択してゴミ箱へ移動できる',async({page})=>{
 await page.setViewportSize({width:390,height:700});await page.goto('/?demo=1&ui=live&empty=1');
 const nav=page.getByRole('navigation',{name:'主な画面'});await nav.getByRole('button',{name:'ホーム',exact:true}).click();await page.getByRole('button',{name:'すべての機能',exact:true}).click();await page.getByRole('region',{name:'すべての機能'}).getByRole('button',{name:/ほしい物/}).click();
 const wish=page.getByRole('region',{name:'ほしい物リスト'}),dialog=page.getByRole('dialog');
 for(const name of ['架空の欲しい物A','架空の欲しい物B']){await wish.getByRole('button',{name:'＋ ほしい物に追加',exact:true}).click();await dialog.getByLabel('商品名',{exact:true}).fill(name);await dialog.getByRole('button',{name:'保存',exact:true}).click();await expect(dialog).toHaveCount(0);}
 let controls=wish.getByRole('region',{name:'項目の一括整理'});await controls.getByRole('button',{name:'複数選択・削除',exact:true}).click();await controls.getByLabel('表示中の項目をすべて選択').check();await controls.getByRole('button',{name:'選択した2件をゴミ箱へ',exact:true}).click();await dialog.getByRole('button',{name:'2件をゴミ箱へ移動',exact:true}).click();await expect(controls.getByText('2件をゴミ箱へ移動しました。')).toBeVisible();
 await nav.getByRole('button',{name:'ToDo',exact:true}).click();await page.getByRole('button',{name:'家事（掃除・履歴）',exact:true}).click();
 for(const name of ['架空の家事A','架空の家事B']){await page.getByRole('button',{name:'＋ 家事を追加',exact:true}).click();await dialog.getByLabel('家事名',{exact:true}).fill(name);await dialog.getByRole('button',{name:'保存',exact:true}).click();await expect(dialog).toHaveCount(0);}
 controls=page.getByRole('region',{name:'項目の一括整理'});await controls.getByRole('button',{name:'複数選択・削除',exact:true}).click();await controls.getByLabel('表示中の項目をすべて選択').check();await controls.getByRole('button',{name:'選択した2件をゴミ箱へ',exact:true}).click();await dialog.getByRole('button',{name:'2件をゴミ箱へ移動',exact:true}).click();await expect(controls.getByText('2件をゴミ箱へ移動しました。')).toBeVisible();
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1)).toBe(true);
});


test('家事編集からのゴミ箱移動は取消時に入力を保持する',async({page})=>{
 await page.setViewportSize({width:320,height:700});await page.goto('/?demo=1&ui=live&empty=1');await page.getByRole('navigation',{name:'主な画面'}).getByRole('button',{name:'ToDo',exact:true}).click();await page.getByRole('button',{name:'家事（掃除・履歴）',exact:true}).click();await page.getByRole('button',{name:'＋ 家事を追加',exact:true}).click();const dialog=page.getByRole('dialog');await dialog.getByLabel('家事名',{exact:true}).fill('架空の家事編集');await dialog.getByRole('button',{name:'保存',exact:true}).click();const row=page.locator('article').filter({hasText:'架空の家事編集'});await row.getByRole('button',{name:'編集',exact:true}).click();await dialog.getByLabel('家事名',{exact:true}).fill('未保存の家事');await dialog.getByRole('button',{name:'ゴミ箱へ移動',exact:true}).click();const confirm=dialog.getByRole('region',{name:'家事のゴミ箱移動確認'});await expect(confirm).toContainText('未保存の入力');await confirm.getByRole('button',{name:'キャンセル',exact:true}).click();await expect(dialog.getByLabel('家事名',{exact:true})).toHaveValue('未保存の家事');await dialog.getByRole('button',{name:'ゴミ箱へ移動',exact:true}).click();await confirm.getByRole('button',{name:'ゴミ箱へ移動する',exact:true}).click();await expect(dialog).toHaveCount(0);await expect(row).toHaveCount(0);
});
