import {test,expect} from '@playwright/test';
const demo='/?demo=1&notebook=1';
const nav=page=>page.getByRole('navigation',{name:'主な画面'});
const homeAttention=page=>page.getByRole('button',{name:/連絡帳・自分宛/});
const notebook=page=>page.getByRole('region',{name:'連絡帳',exact:true});
test('明示された架空の連絡帳だけに3入口があり、同じメモリ状態を利用できる',async({page})=>{
 const external=[];
 await page.route('**/*',route=>{
  const url=new URL(route.request().url());
  if(!['localhost','127.0.0.1'].includes(url.hostname)){external.push(url.origin);return route.abort()}
  return route.continue()
 });
 await page.setViewportSize({width:320,height:568});
 await page.goto(demo+'&theme=dark');
 await expect(homeAttention(page)).toContainText('未読 1件');
 await expect(homeAttention(page)).toContainText('未対応 2件');
 await homeAttention(page).click();
 await expect(notebook(page)).toBeVisible();
 const pending=page.getByRole('region',{name:'本人宛の未読・未対応'});
 await expect(pending).not.toContainText('相手宛の確認事項');
 await expect(pending).not.toContainText('全体への共有メモ');
 await pending.getByRole('button',{name:'既読にする',exact:true}).click();
 await nav(page).getByRole('button',{name:'ホーム',exact:true}).click();
 await expect(homeAttention(page)).not.toContainText('未読');
 await expect(homeAttention(page)).toContainText('未対応 2件');
 await nav(page).getByRole('button',{name:'暮らし',exact:true}).click();
 const tile=page.getByRole('region',{name:'暮らしのメニュー'}).getByRole('button',{name:'連絡帳',exact:true});
 await expect(tile).toBeVisible();await tile.click();
 await expect(nav(page).getByRole('button',{name:'暮らし',exact:true})).toHaveAttribute('aria-current','page');
 await pending.getByRole('button',{name:'対応済みにする',exact:true}).first().click();
 await pending.getByRole('button',{name:'対応済みにする',exact:true}).click();
 await expect(pending).toHaveCount(0);
 await notebook(page).getByRole('button',{name:/架空の旅行/}).click();
 await notebook(page).getByLabel('メッセージ',{exact:true}).fill('架空の返信・テスト');
 await notebook(page).getByRole('button',{name:'送信',exact:true}).click();
 await expect(notebook(page)).toContainText('架空の返信・テスト');
 await nav(page).getByRole('button',{name:'ホーム',exact:true}).click();
 await expect(homeAttention(page)).toHaveCount(0);
 await nav(page).getByRole('button',{name:'記録',exact:true}).click();
 const dialog=page.getByRole('dialog',{name:'何を記録しますか？'});
 await dialog.getByRole('button',{name:'連絡帳に記録する',exact:true}).click();
 await expect(dialog).toHaveCount(0);
 await notebook(page).getByRole('button',{name:/架空の旅行/}).click();
 await expect(notebook(page)).toContainText('架空の返信・テスト');
 await page.reload();
 await expect(homeAttention(page)).toContainText('未読 1件');
 await homeAttention(page).click();
 await notebook(page).getByRole('button',{name:/架空の旅行/}).click();
 await expect(notebook(page)).not.toContainText('架空の返信・テスト');
 expect(external).toEqual([]);
});
test('通常既定デモは暮らしに連絡帳を表示するが接続せず、従来デモは維持する',async({page})=>{
 for(const url of ['/?demo=1','/?demo=1&ui=live','/?demo=1&ui=legacy&notebook=1']){
  await page.goto(url);
  await expect(homeAttention(page)).toHaveCount(0);
  if(url.includes('ui=legacy'))continue;
  await nav(page).getByRole('button',{name:url.includes('ui=live')?'メモ':'暮らし',exact:true}).click();
  if(url==='/?demo=1'){
   const menu=page.getByRole('region',{name:'暮らしのメニュー'});
   const tile=menu.getByRole('button',{name:/^連絡帳/});
   await expect(tile).toBeVisible();
   await expect(tile).toBeDisabled();
   await expect(tile).toContainText('専用デモで確認できます');
   await menu.getByRole('button',{name:'すべての機能を見る'}).click();
   await expect(tile).toBeVisible();
   await expect(tile).toBeDisabled();
  }else await expect(page.getByRole('button',{name:'連絡帳',exact:true})).toHaveCount(0);
  await nav(page).getByRole('button',{name:'記録',exact:true}).click();
  await expect(page.getByRole('button',{name:'連絡帳に記録する',exact:true})).toHaveCount(0);
 }
 await page.goto(demo+'&empty=1');
 await expect(homeAttention(page)).toHaveCount(0);
 await nav(page).getByRole('button',{name:'暮らし',exact:true}).click();
 await page.getByRole('region',{name:'暮らしのメニュー'}).getByRole('button',{name:'連絡帳',exact:true}).click();
 await expect(notebook(page)).toContainText('テーマがありません。');
});

test('テーマ作成後はそのテーマが開き、既読ボタンは消え、ToDo転記は重複作成しない',async({page})=>{
 await page.setViewportSize({width:390,height:844});await page.goto(demo);
 await page.getByRole('navigation',{name:'主な画面'}).getByRole('button',{name:'暮らし',exact:true}).click();
 await page.getByRole('region',{name:'暮らしのメニュー'}).getByRole('button',{name:'連絡帳',exact:true}).click();
 const nb=notebook(page);
 await nb.getByLabel('新しいテーマ').fill('架空の新テーマ');
 await nb.getByRole('button',{name:'テーマを作成',exact:true}).click();
 // Created theme opens immediately, ready to post.
 await expect(nb.getByRole('heading',{name:'架空の新テーマ',exact:true})).toBeVisible();
 await expect(nb.getByLabel('メッセージ',{exact:true})).toBeVisible();
 await nb.getByRole('button',{name:'‹ テーマ一覧',exact:true}).click();
 await nb.getByRole('button',{name:/架空の旅行/}).click();
 const first=nb.locator('article').filter({hasText:'宿泊先の候補を比較しよう'});
 await first.getByRole('button',{name:'既読にする',exact:true}).click();
 await expect(first.getByRole('button',{name:'既読にする',exact:true})).toHaveCount(0);
 await expect(first.getByRole('button',{name:'対応済みにする',exact:true})).toBeVisible();
 // Transfer to ToDo, save, transfer again: existing ToDo opens instead of a new draft.
 await first.getByRole('button',{name:'ToDoに追加',exact:true}).click();
 let dialog=page.getByRole('dialog');
 await expect(dialog.getByLabel(/メモ/)).toHaveValue(/連絡帳「架空の旅行」から転記/);
 await dialog.getByRole('button',{name:'保存',exact:true}).click();
 await expect(dialog).toHaveCount(0);
 await first.getByRole('button',{name:'ToDoに追加',exact:true}).click();
 dialog=page.getByRole('dialog');
 await expect(dialog).toContainText('項目を編集');
});
