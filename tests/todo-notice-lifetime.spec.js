import {test,expect} from '@playwright/test';

for(const [width,theme] of [[320,'dark'],[390,'light']]){
 test('対象のゴミ箱移動でToDoの古い操作通知だけを消す '+width,async({page,baseURL})=>{
  await page.route('**/*',route=>new URL(route.request().url()).origin===new URL(baseURL).origin?route.continue():route.abort());
  await page.setViewportSize({width,height:844});
  await page.goto('/?demo=1&empty=1&theme='+theme);
  await page.getByRole('navigation',{name:'主な画面'}).getByRole('button',{name:'ToDo',exact:true}).click();
  const form=page.getByRole('form',{name:'ToDoの直接追加'});
  const receipt=page.getByRole('region',{name:'ToDoの追加結果'});
  const toast=page.getByRole('region',{name:'直前の完了操作'});
  const undo=page.getByRole('status').filter({hasText:'完了を取り消しました。'});
  const item=title=>page.locator('.todo-state-row .concept-line').filter({hasText:title});
  const add=async title=>{
   await form.getByLabel('やることを入力').fill(title);
   await form.getByRole('button',{name:'追加',exact:true}).click();
   await expect(receipt).toContainText(title);
   await expect(receipt.getByRole('button',{name:'追加したToDoを見る',exact:true})).toBeEnabled();
   await expect(item(title)).toHaveCount(1);
  };
  const remove=async title=>{
   await item(title).click();
   const editor=page.getByRole('dialog',{name:'項目を編集'});
   await editor.getByRole('button',{name:'ゴミ箱へ移動',exact:true}).click();
   await editor.getByRole('region',{name:'編集項目のゴミ箱移動確認'}).getByRole('button',{name:'ゴミ箱へ移動する',exact:true}).click();
   await expect(editor).toHaveCount(0);
   await expect(item(title)).toHaveCount(0);
  };
  const complete=async title=>{
   await page.getByRole('button',{name:title+'を完了',exact:true}).click();
   await expect(toast).toContainText(title);
   await expect(toast.getByRole('button',{name:'元に戻す',exact:true})).toBeEnabled();
  };
  const first='架空の別項目',second='架空の追加通知',third='架空の完了取消通知',fourth='架空の完了通知';
  await add(first);await add(second);
  await remove(first);await expect(receipt).toContainText(second);
  await remove(second);await expect(receipt).toHaveCount(0);
  await add(third);await complete(third);
  await expect(receipt).toHaveCount(0);
  await toast.getByRole('button',{name:'元に戻す',exact:true}).click();
  await expect(undo).toBeVisible();
  await expect(item(third)).toHaveCount(1);
  await remove(third);
  await expect(undo).toHaveCount(0);
  await add(fourth);await complete(fourth);
  await page.getByRole('button',{name:/完了済みを見る/}).click();
  await remove(fourth);await expect(toast).toHaveCount(0);
  await page.getByRole('button',{name:'未完了の一覧へ'}).click();
  await expect(receipt).toHaveCount(0);
  await expect(undo).toHaveCount(0);
  await expect(toast).toHaveCount(0);
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1)).toBe(true);
 });
}

test('初回同期未観測の追加通知は60秒で消え、期限内に観測した通知は残る',async({page,baseURL})=>{
 await page.route('**/*',route=>new URL(route.request().url()).origin===new URL(baseURL).origin?route.continue():route.abort());
 await page.clock.install();
 await page.goto('/tests/todo-notice-delay-fixture.html');
 const form=page.getByRole('form',{name:'ToDoの直接追加'}),receipt=page.getByRole('region',{name:'ToDoの追加結果'});
 const add=async name=>{await form.getByLabel('やることを入力').fill(name);await form.getByRole('button',{name:'追加',exact:true}).click();await expect(receipt).toContainText(name)};
 await add('架空の未着通知');
 await expect(receipt.getByRole('button',{name:'追加したToDoを見る'})).toBeDisabled();
 await page.clock.fastForward(59000);
 await expect(receipt).toBeVisible();
 await page.clock.fastForward(2000);
 await expect(receipt).toHaveCount(0);
 const sync=page.getByRole('button',{name:'架空の同期結果を反映',exact:true});
 await sync.click();
 await expect(page.locator('.todo-state-row .concept-line').filter({hasText:'架空の未着通知'})).toBeVisible();
 await expect(receipt).toHaveCount(0);
 await expect(sync).toBeFocused();
 await page.getByRole('button',{name:'架空の共有相手が削除'}).click();
 await add('架空の遅延同期');
 await page.clock.fastForward(30000);
 await page.getByRole('button',{name:'架空の同期結果を反映'}).click();
 await expect(receipt.getByRole('button',{name:'追加したToDoを見る'})).toBeEnabled();
 await page.clock.fastForward(31000);
 await expect(receipt).toContainText('架空の遅延同期');
 await page.getByRole('button',{name:'架空の共有相手が削除'}).click();
 await expect(receipt).toHaveCount(0);
 await add('架空の遅延中完了');
 await page.clock.fastForward(61000);
 await expect(receipt).toHaveCount(0);
 const completedSync=page.getByRole('button',{name:'架空の完了済み同期結果を反映'});
 await completedSync.click();
 await expect(receipt).toHaveCount(0);
 await expect(completedSync).toBeFocused();
 await page.getByRole('button',{name:/完了済みを見る/}).click();
 const completed=page.getByRole('region',{name:'完了済みのToDo・手続き'});
 await expect(completed.getByRole('button',{name:'架空の遅延中完了の完了を取り消す'})).toBeEnabled();
 await completed.getByRole('button',{name:'架空の遅延中完了の完了を取り消す'}).click();
 await page.getByRole('button',{name:'未完了の一覧へ'}).click();
 await expect(page.locator('.todo-state-row .concept-line').filter({hasText:'架空の遅延中完了'})).toBeVisible();
 await expect(receipt).toHaveCount(0);
});

test('通知失効後の同期は後から開いた完了履歴・フォーカス・スクロール位置を変えない',async({page,baseURL})=>{
 await page.route('**/*',route=>new URL(route.request().url()).origin===new URL(baseURL).origin?route.continue():route.abort());
 await page.clock.install();
 await page.goto('/tests/todo-notice-delay-fixture.html');
 const title='架空の履歴閲覧中の遅延同期';
 const form=page.getByRole('form',{name:'ToDoの直接追加'});
 const receipt=page.getByRole('region',{name:'ToDoの追加結果'});
 const item=page.locator('.todo-state-row .concept-line').filter({hasText:title});
 await form.getByLabel('やることを入力').fill(title);
 await form.getByRole('button',{name:'追加',exact:true}).click();
 await expect(receipt).toContainText(title);
 await page.clock.fastForward(61000);
 await expect(receipt).toHaveCount(0);
 await page.getByRole('button',{name:/完了済みを見る/}).click();
 const history=page.getByRole('region',{name:'完了済みのToDo・手続き'});
 const back=page.getByRole('button',{name:'未完了の一覧へ',exact:true});
 await expect(history).toBeVisible();

 // Give the empty history real scroll range so a jump to the top is detectable.
 await page.addStyleTag({content:'#root { padding-block: 100vh; }'});
 await back.focus();
 await back.evaluate(button=>button.scrollIntoView({block:'center',behavior:'instant'}));
 await expect(back).toBeFocused();
 const before=await page.evaluate(()=>window.scrollY);
 expect(before).toBeGreaterThan(0);
 // Simulate the snapshot without a pointer click moving focus or scrolling to the fixture control.
 await page.getByRole('button',{name:'架空の同期結果を反映',exact:true}).evaluate(button=>button.click());
 await page.clock.runFor(100);
 await expect(history).toBeVisible();
 await expect(item).toHaveCount(0);
 await expect(receipt).toHaveCount(0);
 await expect(back).toBeFocused();
 expect(await page.evaluate(()=>window.scrollY)).toBe(before);
 await back.click();
 await expect(item).toBeVisible();
 await expect(receipt).toHaveCount(0);
});
