import {expect,test} from '@playwright/test';

async function showShortcut(page,name){
 const shortcuts=page.getByRole('region',{name:'暮らしの近道'});
 await shortcuts.getByRole('button',{name:'編集',exact:true}).click();
 const checkbox=shortcuts.getByRole('checkbox',{name,exact:true});
 if(!await checkbox.isChecked())await checkbox.check();
 await shortcuts.getByRole('button',{name:'編集を終える'}).click();
 return shortcuts;
}
test('連絡帳は既定で近道に表示され、通常デモでは利用不可を明示し、旧ホームの設定を表示しない',async({page})=>{
 await page.goto('/?demo=1');
 const shortcuts=page.getByRole('region',{name:'暮らしの近道'});
 // Default set: notebook in, contacts out, still six tiles (3x2).
 await expect(shortcuts.locator('.home-shortcut-tile')).toHaveCount(6);
 await expect(shortcuts.getByRole('button',{name:/^連絡先/})).toHaveCount(0);
 const notebook=shortcuts.getByRole('button',{name:/連絡帳/});
 await expect(notebook).toBeVisible();
 await expect(notebook).toBeDisabled();
 await expect(notebook).toContainText('専用デモで確認できます');
 await page.getByRole('button',{name:'設定・バックアップ'}).click();
 await expect(page.getByText('ホームの表示・並び順を変更',{exact:true})).toHaveCount(0);
 await expect(page.getByText('暮らしの近道はホームの「編集」から変更できます。',{exact:true})).toBeVisible();
});
test('専用の架空デモの連絡帳への近道は既定表示から遷移する',async({page})=>{
 await page.goto('/?demo=1&notebook=1');
 const shortcuts=page.getByRole('region',{name:'暮らしの近道'});
 await shortcuts.getByRole('button',{name:/連絡帳/}).click();
 await expect(page.getByText(/連絡帳の架空比較/)).toBeVisible();
});
test('明示編集した近道設定は再読み込みしても保持され、連絡先を戻せる',async({page})=>{
 await page.goto('/?demo=1');
 const shortcuts=await showShortcut(page,'連絡先');
 await expect(shortcuts.getByRole('button',{name:/^連絡先/})).toBeVisible();
 await page.reload();
 const reloaded=page.getByRole('region',{name:'暮らしの近道'});
 await expect(reloaded.getByRole('button',{name:/^連絡先/})).toBeVisible();
 await expect(reloaded.locator('.home-shortcut-tile')).toHaveCount(7);
});
test('月表示の横ドラッグは翌月・前月へ移動し、短い操作や縦移動では変わらない',async({page})=>{
 await page.goto('/?demo=1');
 const shortcuts=await showShortcut(page,'カレンダー');
 await shortcuts.getByRole('button',{name:/カレンダー/}).click();
 const month=page.locator('.counter-month-swipe');
 await expect(month).toBeVisible();
 await expect(page.getByText('年月を左右にスワイプして月移動',{exact:true})).toBeVisible();
 const initial=await month.innerText();
 const drag=async(dx,dy)=>{
  const rect=await month.boundingBox();
  if(!rect)throw Error('月表示がありません');
  const x=rect.x+rect.width/2,y=rect.y+rect.height/2;
  await page.mouse.move(x,y);await page.mouse.down();
  await page.mouse.move(x+dx,y+dy,{steps:5});await page.mouse.up();
 };
 await drag(-60,0);
 await expect(month).not.toHaveText(initial);
 await drag(60,0);
 await expect(month).toHaveText(initial);
 await drag(10,0);
 await expect(month).toHaveText(initial);
 await drag(0,50);
 await expect(month).toHaveText(initial);
 await drag(-60,55);
 await expect(month).toHaveText(initial);
 await page.getByRole('button',{name:'翌月',exact:true}).click();
 await expect(month).not.toHaveText(initial);
 await page.getByRole('button',{name:'前月',exact:true}).click();
 await expect(month).toHaveText(initial);
});

test('月移動で選択日も表示月に移り、月末・年またぎで記録を書き換えない',async({page,baseURL})=>{
 await page.route('**/*',r=>new URL(r.request().url()).origin===new URL(baseURL).origin?r.continue():r.abort());
 await page.goto('/tests/counter-undo-fixture.html');
 const calendar=page.getByRole('grid');
 await expect(page.getByRole('heading',{name:/選択日：2027年1月31日/})).toBeVisible();
 await page.getByRole('button',{name:'翌月',exact:true}).click();
 await expect(calendar).toHaveAccessibleName('2027年2月のカレンダー');
 await expect(calendar.getByRole('button',{name:/^2027-02-28 記録なし/})).toHaveAttribute('aria-pressed','true');
 await expect(page.getByRole('heading',{name:/選択日：2027年2月28日/})).toBeVisible();
 await expect(page.getByRole('button',{name:'2027-02-28に架空の記録を追加'})).toBeVisible();
 await page.getByRole('button',{name:'前月',exact:true}).click();
 await page.getByRole('button',{name:'前月',exact:true}).click();
 await expect(calendar).toHaveAccessibleName('2026年12月のカレンダー');
 await expect(calendar.getByRole('button',{name:/^2026-12-28 記録なし/})).toHaveAttribute('aria-pressed','true');
 await expect(page.getByRole('heading',{name:/選択日：2026年12月28日/})).toBeVisible();
 await expect(page.getByRole('button',{name:'2026-12-28に架空の記録を追加'})).toBeVisible();
});
test('ワンタップ記録の取り消しは直前revisionだけを復元し、別端末更新を上書きしない',async({page,baseURL})=>{
 await page.route('**/*',r=>new URL(r.request().url()).origin===new URL(baseURL).origin?r.continue():r.abort());
 await page.goto('/tests/counter-undo-fixture.html');
 const add=page.getByRole('button',{name:'2027-01-31に架空の記録を追加'});
 const undo=page.getByRole('button',{name:'取り消す',exact:true});
 await add.click();
 await expect(page.getByRole('button',{name:'2027-01-31に架空の記録を削除'})).toBeVisible();
 await undo.click();
 await expect(add).toBeVisible();
 await expect(undo).toHaveCount(0);
 await add.click();
 await page.getByRole('button',{name:'別端末更新を再現'}).click();
 await undo.click();
 await expect(page.getByRole('status')).toContainText('別の更新があるため取り消せません');
 await expect(page.getByRole('button',{name:'2027-01-31に相手が変更した記録を削除'})).toBeVisible();
 await expect(undo).toHaveCount(0);
});
