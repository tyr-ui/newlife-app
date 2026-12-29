import {test,expect} from '@playwright/test';
test('ToDoの種類をプルダウンで繰り返し変更し、元の内容を保存する',async({page})=>{
 for(const width of [320,390]){
  await page.setViewportSize({width,height:700});
  await page.goto('/?demo=1&ui=live');
  await page.getByRole('navigation',{name:'主な画面'}).getByRole('button',{name:'ToDo',exact:true}).click();
  await page.getByText(/詳細フィルター/).click();
  const group=page.getByRole('group',{name:'ToDoの種類'});
  await group.getByRole('button',{name:'採寸',exact:true}).click();
  const dialog=page.getByRole('dialog'),name='架空の洗濯機置場';
  const row=page.locator('button.concept-line').filter({hasText:name});
  await row.click();
  const select=dialog.getByRole('combobox',{name:'ToDoの種類',exact:true});
  await expect(select).toHaveValue('measurements');
  await dialog.getByLabel('採寸結果',{exact:true}).fill('90');
  for(const [value,label] of [['questions','確認事項'],['tasks','手続き'],['todo','ToDo'],['measurements','採寸']]){
   await select.selectOption(value);
   await expect(select).toHaveAccessibleDescription(new RegExp('保存すると一覧では「'+label+'」'));
   await dialog.getByRole('button',{name:'保存',exact:true}).click();
   await expect(dialog).toHaveCount(0);
   await expect(group.getByRole('button',{name:label,exact:true})).toHaveAttribute('aria-pressed','true');
   await expect(row).toHaveCount(1);
   await expect(row).toContainText(label);
   await row.click();
   await expect(select).toHaveValue(value);
   if(value!=='measurements')await expect(select).toHaveAccessibleDescription('一覧では「'+label+'」に表示しています。この画面では元の採寸用の入力欄を引き続き使います。');
   else await expect(select).not.toHaveAttribute('aria-describedby');
   await expect(dialog.getByLabel('採寸結果',{exact:true})).toHaveValue('90');
   await expect(dialog.getByLabel('単位',{exact:true})).toHaveValue('cm');
   await expect(dialog.getByLabel('確認済み',{exact:true})).not.toBeChecked();
  }
  await dialog.getByRole('button',{name:'閉じる',exact:true}).click();
  await group.getByRole('button',{name:'全種類',exact:true}).click();
  await expect(row).toHaveCount(1);
  const task=page.locator('button.concept-line').filter({hasText:'架空の手続き（期限超過）'});
  await task.click();
  const procedure=dialog.getByLabel('手続き名',{exact:true});
  await expect(procedure).toHaveValue('架空の手続き（期限超過）');
  await select.selectOption('todo');
  await expect(dialog.getByLabel('ToDo名',{exact:true})).toHaveValue('架空の手続き（期限超過）');
  await expect(procedure).toHaveCount(0);
  await select.selectOption('questions');
  await expect(procedure).toHaveValue('架空の手続き（期限超過）');
  await dialog.getByRole('button',{name:'保存',exact:true}).click();
  await expect(dialog).toHaveCount(0);
  await expect(task).toContainText('確認事項');
  await expect(task).toHaveCount(1);
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
 }
});


test('直接追加したToDoは保存通知と対象行へ案内される',async({page})=>{
 for(const width of [320,390]){
  await page.setViewportSize({width,height:700});await page.goto('/?demo=1&ui=live&empty=1');
  const nav=page.getByRole('navigation',{name:'主な画面'});await nav.getByRole('button',{name:'ToDo',exact:true}).click();
  await page.getByRole('button',{name:'今日・7日以内',exact:true}).click();
  await page.getByLabel('やることを入力').fill('架空の予約確認');await page.getByRole('button',{name:'追加',exact:true}).click();
  const result=page.getByRole('region',{name:'ToDoの追加結果'});await expect(result.getByRole('status')).toContainText('「架空の予約確認」を追加しました。');
  const row=page.locator('.todo-state-row .concept-line').filter({hasText:'架空の予約確認'});await expect(row).toHaveCount(1);await result.getByRole('button',{name:'追加したToDoを見る'}).click();await expect(row).toBeFocused();await expect(row).toBeInViewport();
  await expect(page.getByLabel('やることを入力')).toHaveValue('');expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
 }
});

test('記録からのToDoは種類に合う名前と必須案内を表示し、切り替えても入力値を保つ',async({page,baseURL})=>{
 await page.route('**/*',route=>new URL(route.request().url()).origin===new URL(baseURL).origin?route.continue():route.abort());
 await page.setViewportSize({width:320,height:844});
 await page.goto('/?demo=1&empty=1&theme=dark');
 const nav=page.getByRole('navigation',{name:'主な画面'});
 await nav.getByRole('button',{name:'記録',exact:true}).click();
 await page.getByRole('dialog').getByRole('button',{name:'ToDoを登録',exact:true}).click();
 const dialog=page.getByRole('dialog');
 const kind=dialog.getByRole('combobox',{name:'ToDoの種類',exact:true});
 const todo=dialog.getByLabel('ToDo名',{exact:true});
 const procedure=dialog.getByLabel('手続き名',{exact:true});
 const save=dialog.getByRole('button',{name:'保存',exact:true});
 const title='架空の予定を確認';
 await dialog.locator('summary').filter({hasText:'詳細設定'}).click();
 await expect(kind).toHaveValue('todo');
 await expect(procedure).toHaveCount(0);
 await todo.fill('   ');
 await save.click();
 await expect(dialog.getByRole('alert')).toHaveText('ToDo名を入力してください。');
 await kind.selectOption('tasks');
 await expect(dialog.getByRole('alert')).toHaveCount(0);
 await expect(todo).toHaveCount(0);
 await expect(procedure).toHaveValue('   ');
 await save.click();
 await expect(dialog.getByRole('alert')).toHaveText('手続き名を入力してください。');
 await procedure.fill(title);
 await expect(dialog.getByRole('alert')).toHaveCount(0);
 await kind.selectOption('todo');
 await expect(todo).toHaveValue(title);
 await save.click();
 await expect(dialog).toHaveCount(0);
 await nav.getByRole('button',{name:'ToDo',exact:true}).click();
 await page.locator('.todo-state-row .concept-line').filter({hasText:title}).click();
 await expect(kind).toHaveValue('todo');
 await expect(todo).toHaveValue(title);
 await expect(procedure).toHaveCount(0);
});
