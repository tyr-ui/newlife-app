import {test,expect} from '@playwright/test';

for(const [width,theme] of [[320,'dark'],[390,'light']]){
 test('標準ToDoの未保存確認は画面内で継続・破棄・保存を選べる '+width,async({page})=>{
  await page.setViewportSize({width,height:844});
  let nativePrompts=0;
  page.on('dialog',prompt=>{nativePrompts++;return prompt.dismiss()});
  await page.goto('/?demo=1&empty=1&theme='+theme);
  const nav=page.getByRole('navigation',{name:'主な画面'});
  await nav.getByRole('button',{name:'ToDo',exact:true}).click();
  const input=page.getByLabel('やることを入力');
  const original='架空の破棄試験',draft='架空の未保存',saved='架空の保存済み';
  await input.fill(original);
  await page.getByRole('button',{name:'追加',exact:true}).click();
  const row=page.locator('.todo-state-row .concept-line').filter({hasText:original});
  await expect(row).toHaveCount(1);
  await row.click();
  const editor=page.getByRole('dialog',{name:'項目を編集'});
  const name=editor.getByLabel('ToDo名',{exact:true});
  const close=editor.getByRole('button',{name:'閉じる',exact:true});
  const prompt=editor.getByRole('region',{name:'未保存の変更の確認'});
  const resume=prompt.getByRole('button',{name:'編集に戻る'});
  await name.fill(draft);
  await close.click();
  await expect(prompt).toBeVisible();
  await expect(resume).toBeFocused();
  await page.addStyleTag({content:'html { font-size: 150% !important; }'});
  expect(await editor.evaluate(el=>el.scrollWidth<=el.clientWidth+1)).toBe(true);
  for(const label of ['編集に戻る','破棄して閉じる','保存して閉じる']){
   const button=prompt.getByRole('button',{name:label,exact:true});
   await expect(button).toBeVisible();
   expect(await button.evaluate(el=>el.scrollWidth<=el.clientWidth+1)).toBe(true);
  }
  await resume.click();
  await expect(prompt).toHaveCount(0);
  await expect(name).toHaveValue(draft);
  await expect(name).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(prompt).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(prompt).toHaveCount(0);
  await expect(name).toHaveValue(draft);
  await close.click();
  await expect(prompt).toBeVisible();
  await name.fill(original);
  await expect(prompt).toHaveCount(0);
  await expect(editor.getByText('未保存の入力があります。',{exact:true})).toHaveCount(0);
  await expect(name).toBeFocused();
  await name.fill(draft);
  await close.click();
  await prompt.getByRole('button',{name:'破棄して閉じる',exact:true}).click();
  await expect(editor).toHaveCount(0);
  await expect(row).toHaveCount(1);
  await expect(page.locator('.todo-state-row .concept-line').filter({hasText:draft})).toHaveCount(0);
  await row.click();
  await expect(name).toHaveValue(original);
  await name.fill(saved);
  await close.click();
  await prompt.getByRole('button',{name:'保存して閉じる',exact:true}).click();
  await expect(editor).toHaveCount(0);
  await expect(row).toHaveCount(0);
  await expect(page.locator('.todo-state-row .concept-line').filter({hasText:saved})).toHaveCount(1);
  expect(nativePrompts).toBe(0);
  await nav.getByRole('button',{name:'暮らし',exact:true}).click();
  await page.getByRole('region',{name:'暮らしのメニュー'}).getByRole('button',{name:'住まい',exact:true}).click();
  const housing=page.getByRole('dialog',{name:'住まい',exact:true});
  await expect(housing.getByText('採寸作業はToDoでも管理できます。',{exact:true})).toBeVisible();
  await expect(housing.getByText(/準備への既存導線/)).toHaveCount(0);
  for(const label of [/間取りを見る/,/^採寸結果を見る/,/引っ越し準備の未完了項目を見る/,/引っ越し準備の完了項目を見る/])await expect(housing.getByRole('button',{name:label})).toBeVisible();
  const reopen=async()=>{
   await nav.getByRole('button',{name:'暮らし',exact:true}).click();
   await page.getByRole('region',{name:'暮らしのメニュー'}).getByRole('button',{name:'住まい',exact:true}).click();
  };
  await housing.getByRole('button',{name:/間取りを見る/}).click();
  await expect(page.getByRole('heading',{name:'間取り',exact:true})).toBeVisible();
  await reopen();
  await housing.getByRole('button',{name:/^採寸結果を見る/}).click();
  await expect(page.getByLabel('状態',{exact:true})).toHaveValue('');
  await reopen();
  await housing.getByRole('button',{name:/引っ越し準備の未完了項目を見る/}).click();
  await expect(page.getByRole('region',{name:'引っ越し準備チェックリスト'})).toBeVisible();
  await reopen();
  await housing.getByRole('button',{name:/引っ越し準備の完了項目を見る/}).click();
  await expect(page.getByRole('region',{name:'引っ越し準備チェックリスト'})).toBeVisible();
 });
}

test('ToDoの確認中に保存が失敗しても入力と選択肢を保持しエラーへフォーカスする',async({page})=>{
 await page.setViewportSize({width:320,height:844});
 await page.goto('/tests/todo-close-error-fixture.html');
 const editor=page.getByRole('dialog',{name:'項目を編集'});
 const name=editor.getByLabel('ToDo名',{exact:true});
 const prompt=editor.getByRole('region',{name:'未保存の変更の確認'});
 await name.fill('架空の変更');
 await editor.getByRole('button',{name:'閉じる',exact:true}).click();
 for(const message of ['架空の通信エラー','別の編集が先に保存されました。']){
  await prompt.getByRole('button',{name:'保存して閉じる'}).click();
  const alert=editor.getByRole('alert').filter({hasText:message});
  await expect(alert).toBeFocused();
  await expect(prompt).toBeVisible();
  await expect(name).toHaveValue('架空の変更');
 }
 await prompt.getByRole('button',{name:'保存して閉じる'}).click();
 await expect(editor).toHaveCount(0);
 await expect(page.getByText('架空の変更を保存しました。',{exact:true})).toBeVisible();
});
