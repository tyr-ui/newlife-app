import {test,expect} from '@playwright/test';
test('確定入居日はJSTの当日まで表示し翌日に隠すが設定には保持する',async({page})=>{
 await page.setViewportSize({width:320,height:700});await page.clock.setFixedTime(new Date('2027-01-16T14:59:00Z'));await page.goto('/?demo=1&ui=live&empty=1');
 const nav=page.getByRole('navigation',{name:'主な画面'});
 const editDate=async confirmed=>{await page.getByRole('button',{name:'設定・バックアップ',exact:true}).click();await page.getByRole('button',{name:'入居日を設定・編集',exact:true}).click();const modal=page.getByRole('dialog',{name:'ノート設定'});await modal.getByLabel('入居日',{exact:true}).fill('2027-01-16');await modal.getByLabel('入居日が確定した',{exact:true}).setChecked(confirmed);await modal.getByRole('button',{name:'保存',exact:true}).click();await expect(modal).toHaveCount(0);await nav.getByRole('button',{name:'ホーム',exact:true}).click()};
 await editDate(true);await expect(page.locator('.concept-move-date')).toContainText('2027/01/16');await expect(page.locator('.concept-move-date')).toContainText('今日');await expect(page.locator('.concept-move-date')).not.toContainText('あと0日');await expect(page.locator('.hero-date time')).toContainText('2027/01/16');
 await page.clock.setFixedTime(new Date('2027-01-16T15:00:00Z'));await nav.getByRole('button',{name:'ToDo',exact:true}).click();await nav.getByRole('button',{name:'ホーム',exact:true}).click();
 await expect(page.locator('.hero-date time')).toContainText('2027/01/17');await expect(page.locator('.concept-move-date')).toHaveCount(0);
 await page.getByRole('button',{name:'設定・バックアップ',exact:true}).click();await page.getByRole('button',{name:'入居日を設定・編集',exact:true}).click();const modal=page.getByRole('dialog',{name:'ノート設定'});await expect(modal.getByLabel('入居日',{exact:true})).toHaveValue('2027-01-16');await expect(modal.getByLabel('入居日が確定した',{exact:true})).toBeChecked();
 await modal.getByLabel('入居日が確定した',{exact:true}).uncheck();await modal.getByRole('button',{name:'保存',exact:true}).click();await nav.getByRole('button',{name:'ホーム',exact:true}).click();await expect(page.locator('.concept-move-date')).toContainText('未確定');
 await page.getByRole('button',{name:'設定・バックアップ',exact:true}).click();await page.getByRole('button',{name:'入居日を設定・編集',exact:true}).click();await modal.getByLabel('入居日',{exact:true}).fill('2027-01-20');await modal.getByLabel('入居日が確定した',{exact:true}).check();await modal.getByRole('button',{name:'保存',exact:true}).click();await nav.getByRole('button',{name:'ホーム',exact:true}).click();await expect(page.locator('.concept-move-date')).toContainText('あと3日');
});
test('ToDoの完了操作は長い名称でも44px以上の独立した高さ',async({page})=>{
 await page.setViewportSize({width:320,height:700});await page.goto('/?demo=1&ui=live&empty=1');await page.getByRole('navigation',{name:'主な画面'}).getByRole('button',{name:'ToDo',exact:true}).click();
 const form=page.getByRole('form',{name:'ToDoの直接追加'});const title='架空の長い手続き名：引っ越しに関する必要な確認事項をすべて確かめる';await form.getByLabel('やることを入力').fill(title);await form.getByRole('button',{name:'追加',exact:true}).click();
 const button=page.getByRole('button',{name:title+'を完了',exact:true});await expect(button).toBeVisible();
 for(const scale of ['100%','125%']){await page.evaluate(s=>document.documentElement.style.fontSize=s,scale);const b=await button.boundingBox();expect(b.height).toBeGreaterThanOrEqual(44);expect(b.height).toBeLessThanOrEqual(64);expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1)).toBe(true)}
});

test('入居日未確定でも相対期限と予定日を表示し、確定後だけ期限集計に反映する',async({page})=>{
 await page.setViewportSize({width:320,height:700});
 await page.clock.setFixedTime(new Date('2027-02-01T03:00:00Z'));
 await page.goto('/?demo=1&ui=live');
 const nav=page.getByRole('navigation',{name:'主な画面'});
 const editDate=async(date,confirmed)=>{
  await nav.getByRole('button',{name:'ホーム',exact:true}).click();
  await page.getByRole('button',{name:'設定・バックアップ',exact:true}).click();
  await page.getByRole('button',{name:'入居日を設定・編集',exact:true}).click();
  const modal=page.getByRole('dialog',{name:'ノート設定'});
  await modal.getByLabel('入居日',{exact:true}).fill(date);
  await modal.getByLabel('入居日が確定した',{exact:true}).setChecked(confirmed);
  await modal.getByRole('button',{name:'保存',exact:true}).click();
  await expect(modal).toHaveCount(0);
  await nav.getByRole('button',{name:'ToDo',exact:true}).click();
 };
 const row=page.locator('button.concept-line').filter({hasText:'架空の住所変更'});
 await editDate('2027-02-10',false);
 await expect(row).toContainText('入居日 7日前');
 await expect(row).toContainText('予定：02/03（未確定）');
 await expect(row.locator('strong')).toContainText('未確定');
 await expect(row).not.toHaveClass(/concept-urgent/);
 const pending=page.locator('section.concept-card').filter({has:page.getByRole('heading',{name:/^期限なし・未確定/})});
 await expect(pending.locator('button.concept-line').first()).toContainText('架空の住所変更');
 await nav.getByRole('button',{name:'ホーム',exact:true}).click();
 await expect(page.locator('.hero-unset')).toContainText('入居日の確定待ち 1件');
 await expect(page.locator('.hero-unset')).toContainText('最短予定 02/03・未確定');
 await nav.getByRole('button',{name:'ToDo',exact:true}).click();
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1)).toBe(true);
 await editDate('',false);
 await nav.getByRole('button',{name:'ホーム',exact:true}).click();
 await expect(page.locator('.hero-unset')).toContainText('入居日未設定 1件');
 await expect(page.locator('.hero-unset')).not.toContainText('最短予定');
 await editDate('2028-02-10',false);
 await nav.getByRole('button',{name:'ホーム',exact:true}).click();
 await expect(page.locator('.hero-unset')).toContainText('最短予定 2028/02/03・未確定');
 await editDate('2027-02-10',true);
 await expect(row.locator('strong')).toContainText('02/03');
 await expect(row).not.toContainText('未確定');
 await editDate('2027-02-05',true);
 await expect(row.locator('strong')).toContainText('01/29');
 await expect(row).toHaveClass(/concept-urgent/);
});


test('従来デモでも期限内訳と並び順を確認できる',async({page})=>{
 for(const extra of ['', '&home=cards&density=compact']){
  await page.setViewportSize({width:320,height:700});
  await page.goto('/?demo=1&concept=portal'+extra);
  const breakdown=page.locator('.hero-unset');
  await expect(breakdown).toBeVisible();
  await expect(breakdown).toContainText('期限未設定');
  await breakdown.click();
  await expect(page.getByText(/未確定は予定日の早い順、未設定は後ろ/)).toBeVisible();
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1)).toBe(true);
 }
});


test('入居日未入力の確定保存は日付欄にエラーを関連付け、再入力で解除する',async({page})=>{
 for(const width of [320,390]){
  await page.setViewportSize({width,height:700});await page.goto('/?demo=1&ui=live&empty=1');
  await page.getByRole('button',{name:'設定・バックアップ',exact:true}).click();await page.getByRole('button',{name:'入居日を設定・編集',exact:true}).click();
  const modal=page.getByRole('dialog',{name:'ノート設定'}),date=modal.getByLabel('入居日',{exact:true}),confirmed=modal.getByLabel('入居日が確定した',{exact:true}),save=modal.getByRole('button',{name:'保存',exact:true});
  await date.fill('');await confirmed.check();
  await save.click();await expect(date).toBeFocused();await expect(date).toHaveAttribute('aria-invalid','true');await expect(date).toHaveAccessibleDescription('確定した入居日を入力してください。');await expect(confirmed).toBeChecked();
  await save.click();await expect(date).toBeFocused();
  await date.fill('2027-01-16');await expect(date).not.toHaveAttribute('aria-invalid','true');await expect(modal.getByRole('alert')).toHaveCount(0);
  await save.click();await expect(modal).toHaveCount(0);
 }
});


test('ホームの期限なし内訳からToDoへ移動すると見出しにフォーカスし、通常のタブ移動では再発火しない',async({page})=>{
 for(const width of [320,390]){
  await page.setViewportSize({width,height:700});await page.goto('/?demo=1&ui=live');
  const nav=page.getByRole('navigation',{name:'主な画面'}),breakdown=page.locator('.hero-unset'),heading=page.getByRole('heading',{name:/^ToDoリスト/});
  await expect(breakdown).toBeVisible();await breakdown.click();
  await expect(heading).toBeFocused();await expect(page.getByRole('heading',{name:/^期限なし・未確定/})).toBeVisible();
  await expect(heading).toBeInViewport({ratio:1});
  await page.getByLabel('やることを入力').focus();await expect(page.getByLabel('やることを入力')).toBeFocused();
  await nav.getByRole('button',{name:'ホーム',exact:true}).click();await nav.getByRole('button',{name:'ToDo',exact:true}).click();
  await expect(heading).not.toBeFocused();
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1)).toBe(true);
 }
});


test('ホームの入居日編集は日付欄に着地し、閉じると起点に戻る',async({page})=>{
 for(const width of [320,390]){
  await page.setViewportSize({width,height:700});await page.goto('/?demo=1&ui=live&empty=1');
  const trigger=page.getByRole('button',{name:'入居日を設定・編集',exact:true});await expect(trigger.locator('svg')).toHaveCount(1);for(const scale of ['100%','125%']){await page.evaluate(s=>document.documentElement.style.fontSize=s,scale);const row=await page.locator('.concept-move-date').boundingBox(),box=await trigger.boundingBox();expect(box.width).toBeGreaterThanOrEqual(44);expect(box.height).toBeGreaterThanOrEqual(44);expect(row.height).toBeLessThanOrEqual(72);expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1)).toBe(true);}await page.evaluate(()=>document.documentElement.style.fontSize='');await trigger.focus();await trigger.press('Enter');
  const modal=page.getByRole('dialog',{name:'ノート設定'}),date=modal.getByLabel('入居日',{exact:true});await expect(date).toBeFocused();await expect(date).toBeInViewport();
  const close=modal.getByRole('button',{name:'閉じる',exact:true});await expect(close).toHaveAttribute('aria-label','閉じる');await expect(close.locator('svg')).toHaveCount(1);const box=await close.boundingBox();expect(box.width).toBeGreaterThanOrEqual(44);expect(box.height).toBeGreaterThanOrEqual(44);
  await close.click();await expect(modal).toHaveCount(0);await expect(trigger).toBeFocused();await expect(trigger).toBeInViewport();
  await trigger.click();await expect(date).toBeFocused();await date.fill('2027-01-16');await modal.getByRole('button',{name:'保存',exact:true}).click();await expect(modal).toHaveCount(0);await expect(trigger).toBeFocused();
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1)).toBe(true);
 }
});


test('同名の未完了ToDoは確認してから追加し、キャンセルしても入力を保持する',async({page})=>{
 await page.setViewportSize({width:320,height:700});await page.goto('/?demo=1&ui=live&empty=1');await page.getByRole('navigation',{name:'主な画面'}).getByRole('button',{name:'ToDo',exact:true}).click();
 const form=page.getByRole('form',{name:'ToDoの直接追加'}),input=form.getByLabel('やることを入力'),add=form.getByRole('button',{name:'追加',exact:true}),name='架空の重複確認';
 await input.fill(name);await add.click();await expect(page.getByRole('button',{name:name+'を完了',exact:true})).toHaveCount(1);
 await input.fill(name);await add.click();const warning=page.getByRole('dialog',{name:'同じ名前の項目を確認'});await expect(warning).toContainText('同じ名前の未完了項目');await expect(warning).toContainText('期限なし・未確定');await warning.getByRole('button',{name:'入力を続ける'}).click();await expect(input).toHaveValue(name);await expect(page.getByRole('button',{name:name+'を完了',exact:true})).toHaveCount(1);
 await add.click();await warning.getByRole('button',{name:'それでも追加'}).click();await expect(page.getByRole('button',{name:name+'を完了',exact:true})).toHaveCount(2);await expect(input).toHaveValue('');
});


test('採寸や確認事項や家事も、ToDo一覧の同名項目として種類と期限を確認できる',async({page})=>{
 await page.setViewportSize({width:320,height:700});await page.goto('/?demo=1&ui=live');await page.getByRole('navigation',{name:'主な画面'}).getByRole('button',{name:'ToDo',exact:true}).click();const form=page.getByRole('form',{name:'ToDoの直接追加'}),input=form.getByLabel('やることを入力');
 for(const kind of ['採寸','確認事項','家事']){
  const line=page.locator('.concept-line').filter({has:page.locator('small').filter({hasText:new RegExp('^'+kind+' ／')})}).first();await expect(line).toBeVisible();const name=await line.locator('span').first().evaluate(node=>[...node.childNodes].filter(n=>n.nodeType===Node.TEXT_NODE).map(n=>n.textContent).join('').trim());expect(name).not.toBe('');await input.fill(name);await form.getByRole('button',{name:'追加',exact:true}).click();const warning=page.getByRole('dialog',{name:'同じ名前の項目を確認'});await expect(warning).toContainText(name);await expect(warning).toContainText(kind+' ／');await expect(warning.getByRole('button',{name:'入力を続ける'})).toBeFocused();await page.keyboard.press('Escape');await expect(warning).toHaveCount(0);await expect(input).toHaveValue(name);
 }
});


test('同名確認の取消3経路は名前入力の末尾に戻り、そのまま修正できる',async({page})=>{
 for(const width of [320,390]){
  await page.setViewportSize({width,height:700});await page.goto('/?demo=1&ui=live&empty=1');await page.getByRole('navigation',{name:'主な画面'}).getByRole('button',{name:'ToDo',exact:true}).click();
  const form=page.getByRole('form',{name:'ToDoの直接追加'}),input=form.getByLabel('やることを入力'),add=form.getByRole('button',{name:'追加',exact:true}),name='架空の重複確認';await input.fill(name);await add.click();await expect(page.getByRole('button',{name:name+'を完了',exact:true})).toHaveCount(1);
  for(const close of ['入力を続ける','Escape','閉じる']){
   await input.fill(name);await add.click();const dialog=page.getByRole('dialog',{name:'同じ名前の項目を確認'});await expect(dialog).toBeVisible();if(close==='Escape')await page.keyboard.press('Escape');else await dialog.getByRole('button',{name:close,exact:true}).click();await expect(dialog).toHaveCount(0);await expect(input).toBeFocused();await expect(input).toHaveValue(name);expect(await input.evaluate(el=>[el.selectionStart,el.selectionEnd])).toEqual([name.length,name.length]);await page.keyboard.type('A');await expect(input).toHaveValue(name+'A');await expect(page.getByRole('button',{name:name+'を完了',exact:true})).toHaveCount(1);
  }
 }
});
