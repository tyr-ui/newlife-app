import {test,expect} from '@playwright/test';
const url='/?demo=1&ui=live&home-layout=split&home-variant=daily&living-layout=custom&living-directory=unified&screens-density=compact&todo-purpose=compare';
test('家事の入口と戻りのフォーカスを保持し、完了で入口が消えたらホームタブへ戻す',async({page})=>{
 for(const [width,height,theme] of [[320,568,'dark'],[390,844,'light']]){
  await page.setViewportSize({width,height});
  await page.goto(url+'&theme='+theme);
  const nav=page.getByRole('navigation',{name:'主な画面'});
  const entry=page.locator('.daily-chore-attention');
  const heading=page.getByRole('heading',{name:'定期家事・メンテナンス',exact:true});
  await entry.click();await expect(heading).toBeFocused();
  await page.getByRole('button',{name:'‹ ホームに戻る',exact:true}).click();await expect(entry).toBeFocused();
  await nav.getByRole('button',{name:'ToDo',exact:true}).click();
  const todo=page.getByRole('button',{name:'家事（掃除・履歴）',exact:true});
  await todo.click();await expect(heading).toBeFocused();
  await page.getByRole('button',{name:'‹ ToDoに戻る',exact:true}).click();await expect(todo).toBeFocused();
  await nav.getByRole('button',{name:'暮らし',exact:true}).click();
  const tile=page.getByRole('region',{name:'暮らしのメニュー'}).locator('[data-chores-entry]');
  await tile.click();await expect(heading).toBeFocused();
  await page.getByRole('button',{name:'‹ 暮らしに戻る',exact:true}).click();await expect(tile).toBeFocused();
  await nav.getByRole('button',{name:'ホーム',exact:true}).click();
  await entry.click();
  await page.getByRole('button',{name:'今日の完了を記録',exact:true}).click();
  await expect(page.getByTestId('chore-action-notice')).toContainText('完了を記録しました');
  await page.getByRole('button',{name:'‹ ホームに戻る',exact:true}).click();
  await expect(entry).toHaveCount(0);await expect(nav.getByRole('button',{name:'ホーム',exact:true})).toBeFocused();
 }
});
test('架空の翌日に家事が超過すると今日0・超過1を区別し色と記号を表示する',async({page})=>{
 await page.setViewportSize({width:320,height:568});
 await page.clock.setFixedTime(new Date('2026-12-15T12:00:00+09:00'));
 await page.goto(url+'&theme=dark');
 await expect(page.locator('.daily-chore-attention')).toHaveAccessibleName(/今日1件、超過0件/);
 const nav=page.getByRole('navigation',{name:'主な画面'});
 await nav.getByRole('button',{name:'ToDo',exact:true}).click();
 await page.clock.setFixedTime(new Date('2026-12-16T12:00:00+09:00'));
 await nav.getByRole('button',{name:'ホーム',exact:true}).click();
 const entry=page.locator('.daily-chore-attention');
 await expect(entry).toHaveAccessibleName(/今日0件、超過1件/);
 await expect(entry).toHaveClass(/daily-chore-overdue/);
 await expect(entry).toContainText('⚠');
 await entry.click();
 await expect(page.getByRole('group',{name:'家事の簡単絞り込み'}).getByRole('button',{name:/今日・期限超過/})).toHaveAttribute('aria-pressed','true');
 await expect(page.getByText('架空の定期掃除',{exact:true})).toBeVisible();
});

test('家事の追加保存後は結果へフォーカスし、空の絞り込みから全件へ戻れる',async({page})=>{
 await page.setViewportSize({width:320,height:568});
 await page.goto(url+'&theme=dark');
 await page.locator('.daily-chore-attention').click();
 await page.getByRole('button',{name:'＋ 家事を追加',exact:true}).click();
 const dialog=page.getByRole('dialog',{name:'家事を追加'});
 await expect(dialog.getByLabel('家事名')).toBeFocused();
 await dialog.getByLabel('家事名').fill('架空の翌月点検');
 await dialog.getByLabel('次回予定日').fill('2099-01-01');
 await dialog.getByRole('button',{name:'保存',exact:true}).click();
 const receipt=page.getByRole('region',{name:'家事の保存結果'});
 await expect(receipt).toBeFocused();
 await expect(receipt).toBeInViewport();
 await expect(receipt).toContainText('架空の翌月点検」を追加しました');
 await page.getByRole('button',{name:'今日の完了を記録',exact:true}).click();
 await expect(page.getByText('期限超過・今日に合う家事はありません（すべて2件）。',{exact:true})).toBeVisible();
 await page.getByRole('button',{name:'すべての家事を見る（2件）',exact:true}).click();
 await expect(page.getByLabel('表示する家事')).toBeFocused();
 await expect(page.getByLabel('表示する家事')).toHaveValue('all');
 await expect(page.getByRole('heading',{name:'架空の翌月点検',exact:true})).toBeVisible();
});

test('家事の追加・編集を閉じると起動元へ復帰し、未保存取消と保存結果を維持する',async({page})=>{
 for(const [width,height,theme] of [[320,568,'dark'],[390,844,'light']]){
  await page.setViewportSize({width,height});
  await page.goto(url+'&theme='+theme);
  await page.locator('.daily-chore-attention').click();
  const add=page.getByRole('button',{name:'＋ 家事を追加',exact:true});
  await add.click();
  const dialog=page.getByRole('dialog',{name:'家事を追加'});
  const name=dialog.getByLabel('家事名');
  await expect(name).toBeFocused();
  await dialog.getByRole('button',{name:'閉じる',exact:true}).click();
  await expect(dialog).toHaveCount(0);await expect(add).toBeFocused();await expect(add).toBeInViewport();
  await add.click();await name.fill('架空の未保存家事');
  await dialog.getByRole('button',{name:'閉じる',exact:true}).click();
  const confirm=dialog.getByRole('region',{name:'家事の未保存入力の確認'}),warning=confirm.getByRole('alert');
  await expect(warning).toBeFocused();await expect(warning).toBeInViewport();
  await expect(warning).toContainText('未保存の入力があります');
  await expect(name).toHaveValue('架空の未保存家事');
  await expect(dialog.getByRole('button',{name:'保存',exact:true})).toBeDisabled();
  await confirm.getByRole('button',{name:'入力を続ける'}).click();
  await expect(confirm).toHaveCount(0);await expect(name).toHaveValue('架空の未保存家事');await expect(name).toBeFocused();
  await page.keyboard.press('Escape');await expect(warning).toBeFocused();
  await page.keyboard.press('Escape');await expect(dialog).toBeVisible();
  await confirm.getByRole('button',{name:'入力を破棄して閉じる'}).click();
  await expect(dialog).toHaveCount(0);await expect(add).toBeFocused();await expect(add).toBeInViewport();
  await expect(page.getByRole('heading',{name:'架空の未保存家事',exact:true})).toHaveCount(0);
  const edit=page.getByRole('button',{name:'編集',exact:true}).first();
  await edit.click();
  const editing=page.getByRole('dialog',{name:'家事を編集'});
  await editing.getByRole('button',{name:'閉じる',exact:true}).click();
  await expect(editing).toHaveCount(0);await expect(edit).toBeFocused();
  await add.click();await name.fill('架空の保存後家事');
  await dialog.getByRole('button',{name:'保存',exact:true}).click();
  await expect(page.getByRole('region',{name:'家事の保存結果'})).toBeFocused();
 }
});
