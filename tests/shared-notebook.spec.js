import {test,expect} from '@playwright/test';
test('連絡帳の試験画面: テーマ・投稿・ToDoへの明示転記',async({page})=>{
 for(const width of [320,390]){
  await page.setViewportSize({width,height:700});
  await page.goto('/?demo=1&concept=portal&home=cards&density=compact&notebook=1');
  const nav=page.getByRole('navigation',{name:'主な画面'});
  await nav.getByRole('button',{name:'連絡帳',exact:true}).click();
  await expect(nav.getByRole('button',{name:'連絡帳',exact:true})).toHaveAttribute('aria-current','page');
  const view=page.getByRole('region',{name:'連絡帳'});
  await view.getByLabel('新しいテーマ').fill('架空の結婚準備');
  await view.getByRole('button',{name:'テーマを作成'}).click();
  await view.getByRole('button',{name:/架空の結婚準備/}).click();
  await expect(view.getByRole('button',{name:'送信'})).toBeDisabled();
  await view.getByLabel('メッセージ').fill('写真の候補を比較する');
  await view.getByRole('button',{name:'送信'}).click();
  await expect(view.getByText('写真の候補を比較する',{exact:true})).toBeVisible();
  await expect(view.getByRole('status').filter({hasText:'同期確認中'})).toHaveCount(0);
  await view.getByRole('button',{name:'ToDoに追加',exact:true}).click();
  const editor=page.getByRole('dialog');
  await expect(editor.getByLabel('手続き名',{exact:true})).toHaveValue('写真の候補を比較する');
  await expect(editor.getByLabel('分類',{exact:true})).toHaveValue('架空の結婚準備');
  await editor.getByRole('button',{name:'閉じる',exact:true}).click();
  await expect(view.getByText('写真の候補を比較する',{exact:true})).toBeVisible();
  await view.getByRole('button',{name:'‹ テーマ一覧',exact:true}).click();
  await view.getByRole('button',{name:/旅行/}).click();
  await expect(view.getByText('宿の候補を確認してほしい',{exact:true})).toBeVisible();
  await view.getByLabel('メッセージ').fill('未送信の相談');
  page.once('dialog',d=>d.dismiss());
  await nav.getByRole('button',{name:'ホーム',exact:true}).click();
  await expect(view.getByLabel('メッセージ')).toHaveValue('未送信の相談');
  page.once('dialog',d=>d.accept());
  await nav.getByRole('button',{name:'ホーム',exact:true}).click();
  await expect(view).toHaveCount(0);
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
 }
});
