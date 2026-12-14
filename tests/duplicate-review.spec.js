import {test,expect} from '@playwright/test';
test('重複整理は全記録を確認し、空データを勝手に変更しない',async({page})=>{
 for(const width of [320,390]){
 await page.setViewportSize({width,height:700});await page.goto('/?demo=1&ui=live&empty=1');
 await page.getByRole('navigation',{name:'主な画面'}).getByRole('button',{name:'ToDo',exact:true}).click();
 await page.getByRole('button',{name:'引っ越し準備',exact:true}).click();
 await page.getByRole('button',{name:'登録データ全体の重複整理',exact:true}).click();
 const audit=page.getByRole('region',{name:'登録データ全体の重複整理'});
 await expect(audit.getByRole('status')).toContainText('確認対象 0件');await expect(audit.getByText('該当する候補はありません。')).toBeVisible();
 await audit.getByRole('button',{name:'同一内容候補',exact:true}).click();await expect(audit.getByText('該当する候補はありません。')).toBeVisible();
 await audit.getByRole('button',{name:'引っ越し準備に戻る',exact:true}).click();await expect(page.getByRole('region',{name:'引っ越し準備チェックリスト'})).toBeVisible();
 }
});


test('同じToDoが2件あっても一組に表示しゴミ箱確認を取り消せる',async({page})=>{
 await page.setViewportSize({width:320,height:700});await page.goto('/?demo=1&ui=live&empty=1');
 await page.getByRole('navigation',{name:'主な画面'}).getByRole('button',{name:'ToDo',exact:true}).click();
 const form=page.getByRole('form',{name:'ToDoの直接追加'});
 for(let i=0;i<2;i++){await form.getByLabel('やることを入力').fill('架空の重複確認');await form.getByRole('button',{name:'追加',exact:true}).click();if(i===1){const warning=page.getByRole('dialog',{name:'同じ名前の項目を確認'});await expect(warning).toContainText('同じ名前の未完了');await warning.getByRole('button',{name:'それでも追加'}).click()}await expect(form.getByLabel('やることを入力')).toHaveValue('');}
 await page.getByRole('button',{name:'引っ越し準備',exact:true}).click();await page.getByRole('button',{name:'登録データ全体の重複整理',exact:true}).click();
 const audit=page.getByRole('region',{name:'登録データ全体の重複整理'});
 await expect(audit.getByRole('status')).toContainText('確認対象 2件');await expect(audit.getByRole('status')).toContainText('同一内容候補 1組');
 const group=audit.locator('.duplicate-group');await expect(group).toHaveCount(1);await expect(group.locator('article')).toHaveCount(2);
 await group.getByRole('button',{name:'ゴミ箱へ移動',exact:true}).first().click();const dialog=page.getByRole('dialog');await expect(dialog).toContainText('項目をゴミ箱へ移動');await dialog.getByRole('button',{name:'閉じる',exact:true}).click();await expect(group.locator('article')).toHaveCount(2);
 await group.getByRole('checkbox').first().check();await audit.getByRole('button',{name:'選択した1件をゴミ箱へ',exact:true}).click();
 const batch=page.getByRole('dialog');await expect(batch).toContainText('1件をまとめてゴミ箱へ移動します');await batch.getByRole('button',{name:'キャンセル',exact:true}).click();await expect(group.locator('article')).toHaveCount(2);
 await group.getByRole('checkbox').last().check();
 await expect(group.getByText('この組は全件が選択されています。残す項目がないか確認してください。')).toBeVisible();
 const bar=audit.getByRole('region',{name:'重複候補の一括整理'}),nav=page.getByRole('navigation',{name:'主な画面'});
 for(const width of [320,390]){await page.setViewportSize({width,height:700});for(const size of ['100%','125%']){await page.evaluate(v=>document.documentElement.style.fontSize=v,size);await expect.poll(async()=>{const b=await bar.boundingBox(),n=await nav.boundingBox();return Boolean(b&&n&&b.y>=0&&b.y+b.height<=n.y+1)}).toBe(true);}}
 await page.evaluate(()=>document.documentElement.style.fontSize='100%');
 await audit.getByRole('button',{name:'選択した2件をゴミ箱へ',exact:true}).click();
 const all=page.getByRole('dialog'),apply=all.getByRole('button',{name:'2件をゴミ箱へ移動',exact:true});
 await expect(all.getByText('次の組は全件が対象です。残す項目がなくなります。')).toBeVisible();await expect(apply).toBeDisabled();
 await all.getByLabel('全件をゴミ箱へ移動してよい').check();await apply.click();
 await expect(audit.getByText('2件をゴミ箱へ移動しました。',{exact:true})).toBeVisible();await expect(audit.getByRole('status').filter({hasText:'確認対象'})).toContainText('確認対象 0件');
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1)).toBe(true);
});


test('通常の準備一覧からも複数を選択してまとめて削除できる',async({page})=>{
 await page.setViewportSize({width:390,height:700});await page.goto('/?demo=1&ui=live');
 await page.getByRole('navigation',{name:'主な画面'}).getByRole('button',{name:'ToDo',exact:true}).click();await page.getByRole('button',{name:'引っ越し準備',exact:true}).click();
 const prep=page.getByRole('region',{name:'引っ越し準備チェックリスト'}),area=prep.getByRole('region',{name:'準備項目の一括整理'});
 await area.getByRole('button',{name:'複数選択・削除',exact:true}).click();
 const boxes=prep.locator('article.record').getByRole('checkbox');await expect(boxes.first()).toBeVisible();await boxes.first().check();await boxes.nth(1).check();
 await area.getByRole('button',{name:'選択した2件をゴミ箱へ',exact:true}).click();await page.getByRole('dialog').getByRole('button',{name:'2件をゴミ箱へ移動',exact:true}).click();
 await expect(prep.getByText('2件をゴミ箱へ移動しました。',{exact:true})).toBeVisible();
});
