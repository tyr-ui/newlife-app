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
 await expect(dialog.getByLabel('分類',{exact:true})).toHaveValue('架空の旅行');
 await dialog.getByRole('button',{name:'閉じる',exact:true}).click();
 await expect(msg).toBeVisible();
 await msg.getByRole('button',{name:'ToDoに追加'}).click();
 await expect(dialog.getByLabel('分類',{exact:true})).toHaveValue('架空の旅行');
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

test('連絡帳のテーマ追加と未送信入力の離脱保護を現行メモ導線で確認する',async({page})=>{
 for(const width of [320,390]){
  await page.setViewportSize({width,height:700});
  await page.goto('/?demo=1&ui=live&notebook=1&empty=1');
  const nav=page.getByRole('navigation',{name:'主な画面'});
  const open=async()=>{await nav.getByRole('button',{name:'メモ',exact:true}).click();await page.getByRole('region',{name:'連絡帳の試作'}).getByRole('button',{name:/連絡帳/}).click();};
  await open();
  const notebook=page.getByRole('region',{name:'連絡帳',exact:true});
  const theme=notebook.getByLabel('新しいテーマ',{exact:true});
  await theme.fill('架空の保険相談');
  page.once('dialog',async d=>{expect(d.message()).toContain('未送信');await d.dismiss()});
  await nav.getByRole('button',{name:'ホーム',exact:true}).click();
  await expect(theme).toHaveValue('架空の保険相談');
  await notebook.getByRole('button',{name:'テーマを作成',exact:true}).click();
  await notebook.getByRole('button',{name:/架空の保険相談/}).click();
  const body=notebook.getByRole('textbox',{name:'メッセージ',exact:true});
  await expect(notebook.getByRole('button',{name:'送信',exact:true})).toBeDisabled();
  await body.fill('架空の未送信メモ');
  await notebook.getByRole('button',{name:'‹ テーマ一覧',exact:true}).click();
  const confirmation=notebook.getByRole('region',{name:'未送信メッセージの確認'});
  await expect(confirmation).toBeVisible();
  await expect(body).toBeDisabled();
  await expect(body).toHaveValue('架空の未送信メモ');
  await confirmation.getByRole('button',{name:'入力を続ける'}).click();
  await expect(confirmation).toHaveCount(0);
  await expect(body).toBeEnabled();
  await expect(body).toHaveValue('架空の未送信メモ');
  page.once('dialog',async d=>{expect(d.message()).toContain('未送信');await d.dismiss()});
  await nav.getByRole('button',{name:'ホーム',exact:true}).click();
  await expect(body).toHaveValue('架空の未送信メモ');
  page.once('dialog',async d=>{expect(d.message()).toContain('未送信');await d.accept()});
  await nav.getByRole('button',{name:'ホーム',exact:true}).click();
  await expect(notebook).toHaveCount(0);
  await open();
  await notebook.getByRole('button',{name:/架空の保険相談/}).click();
  await expect(body).toHaveValue('');
  await expect(notebook.getByText('架空の未送信メモ',{exact:true})).toHaveCount(0);
  await body.fill('架空の破棄対象');
  await notebook.getByRole('button',{name:'‹ テーマ一覧',exact:true}).click();
  await confirmation.getByRole('button',{name:'破棄してテーマ一覧へ'}).click();
  await expect(theme).toBeVisible();
  await notebook.getByRole('button',{name:/架空の保険相談/}).click();
  await expect(body).toHaveValue('');
  await notebook.getByRole('button',{name:'‹ テーマ一覧',exact:true}).click();
  await notebook.getByRole('button',{name:/架空の旅行/}).click();
  await expect(notebook.getByText('宿泊先の候補を比較しよう',{exact:true})).toBeVisible();
  await expect(notebook.getByText('架空の未送信メモ',{exact:true})).toHaveCount(0);
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
 }
});


test('新しいテーマの入力中に既存テーマを開くときは破棄を確認する',async({page})=>{
 await page.setViewportSize({width:320,height:700});
 await page.goto('/?demo=1&ui=live&notebook=1&empty=1');
 await page.getByRole('navigation',{name:'主な画面'}).getByRole('button',{name:'メモ',exact:true}).click();
 await page.getByRole('region',{name:'連絡帳の試作'}).getByRole('button',{name:/連絡帳/}).click();
 const notebook=page.getByRole('region',{name:'連絡帳',exact:true}),name=notebook.getByLabel('新しいテーマ',{exact:true}),existing=notebook.getByRole('button',{name:/架空の旅行/});
 await name.fill('架空の新規テーマ');
 page.once('dialog',async d=>{expect(d.message()).toContain('入力中のテーマ名');await d.dismiss()});
 await existing.click();await expect(name).toHaveValue('架空の新規テーマ');
 await expect(notebook.getByRole('textbox',{name:'メッセージ',exact:true})).toHaveCount(0);
 page.once('dialog',async d=>{expect(d.message()).toContain('入力中のテーマ名');await d.accept()});
 await existing.click();await expect(notebook.getByText('宿泊先の候補を比較しよう',{exact:true})).toBeVisible();
 await notebook.getByRole('button',{name:'‹ テーマ一覧',exact:true}).click();
 await expect(name).toHaveValue('');await expect(notebook.getByRole('button',{name:/架空の新規テーマ/})).toHaveCount(0);
});


test('連絡帳の名称変更後も投稿とToDo転記先を保持する',async({page})=>{
 for(const width of [320,390]){
  await page.setViewportSize({width,height:700});await page.goto('/?demo=1&ui=live&notebook=1&empty=1');
  await page.getByRole('navigation',{name:'主な画面'}).getByRole('button',{name:'メモ',exact:true}).click();await page.getByRole('region',{name:'連絡帳の試作'}).getByRole('button',{name:/連絡帳/}).click();
  const notebook=page.getByRole('region',{name:'連絡帳',exact:true});await notebook.getByRole('button',{name:/架空の旅行/}).click();
  await notebook.getByRole('button',{name:'テーマ名を変更',exact:true}).click();await notebook.getByLabel('変更後のテーマ名').fill('架空の旅行計画');
  await notebook.getByRole('button',{name:'名称を保存',exact:true}).click();await expect(notebook.getByRole('heading',{name:'架空の旅行計画',exact:true})).toBeVisible();
  await expect(notebook.getByText('宿泊先の候補を比較しよう',{exact:true})).toBeVisible();
  await notebook.getByRole('button',{name:'ToDoに追加'}).click();await expect(page.getByRole('dialog').getByLabel('分類',{exact:true})).toHaveValue('架空の旅行計画');
  await page.getByRole('dialog').getByRole('button',{name:'閉じる',exact:true}).click();
  await notebook.getByRole('button',{name:'‹ テーマ一覧',exact:true}).click();await expect(notebook.getByRole('button',{name:/架空の旅行計画/})).toBeVisible();
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
 }
});


test('連絡帳の自分の投稿を編集・削除・復元でき、相手の投稿は変更できない',async({page})=>{
 for(const width of [320,390]){
  await page.setViewportSize({width,height:700});await page.goto('/?demo=1&ui=live&notebook=1&empty=1');
  await page.getByRole('navigation',{name:'主な画面'}).getByRole('button',{name:'メモ',exact:true}).click();await page.getByRole('region',{name:'連絡帳の試作'}).getByRole('button',{name:/連絡帳/}).click();
  const notebook=page.getByRole('region',{name:'連絡帳',exact:true});await notebook.getByRole('button',{name:/架空の旅行/}).click();
  await expect(notebook.locator('.notebook-message:not(.own)').getByRole('button',{name:'投稿を編集・削除'})).toHaveCount(0);
  await notebook.getByLabel('メッセージ',{exact:true}).fill('架空の予約');await notebook.getByRole('button',{name:'送信',exact:true}).click();
  const row=notebook.locator('.notebook-message.own'),editor=notebook.getByRole('region',{name:'投稿の編集・削除'});await row.getByRole('button',{name:'投稿を編集・削除'}).click();
  await editor.getByLabel('編集する本文').fill('架空の予約変更');await editor.getByRole('button',{name:'編集を保存'}).click();await expect(row).toContainText('架空の予約変更');await expect(editor).toHaveCount(0);
  await row.getByRole('button',{name:'投稿を編集・削除'}).click();page.once('dialog',d=>d.accept());await editor.getByRole('button',{name:'投稿を削除',exact:true}).click();
  await expect(row).toContainText('削除済みの投稿');await expect(row).not.toContainText('架空の予約変更');await expect(row.getByRole('button',{name:'ToDoに追加'})).toHaveCount(0);
  await row.getByRole('button',{name:'削除を取り消す'}).click();await editor.getByRole('button',{name:'投稿を復元'}).click();await expect(row).toContainText('架空の予約変更');await expect(editor).toHaveCount(0);
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
 }
});
