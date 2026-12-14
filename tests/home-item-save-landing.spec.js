import {test,expect} from '@playwright/test';

test('新版ホームから購入品を保存すると古い絞り込みを解除して登録品へ着地する',async({page})=>{
 for(const width of [320,390]){
  await page.setViewportSize({width,height:700});
  await page.goto('/?demo=1&ui=live&empty=1');
  const nav=page.getByRole('navigation',{name:'主な画面'});
  await page.getByRole('region',{name:'生活カテゴリ'}).getByRole('button',{name:/家具・家電/}).click();
  await page.getByLabel('項目を検索',{exact:true}).fill('架空の古い検索語');
  await nav.getByRole('button',{name:'ホーム',exact:true}).click();
  await nav.getByRole('button',{name:'記録',exact:true}).click();
  const dialog=page.getByRole('dialog');
  await dialog.getByRole('button',{name:'購入品を登録',exact:true}).click();
  await dialog.getByLabel('商品名',{exact:true}).fill('架空の登録着地ライト');
  await dialog.getByRole('button',{name:'保存',exact:true}).click();
  await expect(dialog).toHaveCount(0);
  const result=page.getByRole('region',{name:'品目の登録結果'});
  await expect(result).toContainText('登録した品目名で一覧を表示しています。');
  await expect(page.getByLabel('項目を検索',{exact:true})).toHaveValue('架空の登録着地ライト');
  const saved=page.locator('.record-list').getByRole('button',{name:'架空の登録着地ライト',exact:true});
  await expect(saved).toHaveCount(1);
  await expect(saved).toBeFocused();
  await expect(saved).toBeInViewport();
  await expect(saved).toHaveCSS('outline-style','solid');
  const card=page.locator('.purchase-saved-row');await expect(card).toHaveCount(1);
  await page.getByLabel('項目を検索',{exact:true}).focus();await expect(card).toHaveCount(1);
  await expect(card.getByRole('button',{name:'登録結果を閉じる'})).toBeVisible();
  await result.getByRole('button',{name:'登録した品目を編集',exact:true}).click();
  await expect(dialog.getByLabel('商品名',{exact:true})).toHaveValue('架空の登録着地ライト');
  await dialog.getByRole('button',{name:'閉じる',exact:true}).click();
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
 }
});


test('完了済みToDo画面から購入品を記録しても買い物一覧に着地する',async({page})=>{
 for(const width of [320,390]){
  await page.setViewportSize({width,height:700});await page.goto('/?demo=1&ui=live&empty=1');
  const nav=page.getByRole('navigation',{name:'主な画面'});await nav.getByRole('button',{name:'ToDo',exact:true}).click();
  await page.getByRole('button',{name:/^完了済みを見る（\d+件）$/}).click();
  await expect(page.getByRole('heading',{name:/完了済みのToDo・手続き/})).toBeVisible();
  await nav.getByRole('button',{name:'記録',exact:true}).click();const dialog=page.getByRole('dialog');await dialog.getByRole('button',{name:'購入品を登録',exact:true}).click();
  await dialog.getByLabel('商品名',{exact:true}).fill('架空のToDo起点ライト');await dialog.getByRole('button',{name:'保存',exact:true}).click();await expect(dialog).toHaveCount(0);
  const result=page.getByRole('region',{name:'品目の登録結果'}),saved=page.locator('.record-list').getByRole('button',{name:'架空のToDo起点ライト',exact:true});
  await expect(result).toContainText('登録した品目名で一覧を表示しています。');await expect(result.getByRole('button',{name:'登録結果を閉じる',exact:true})).toBeVisible();await expect(page.getByRole('button',{name:'‹ ホームへ',exact:true})).toBeVisible();await expect(page.getByText('1〜1 / 1 件',{exact:true})).toHaveCount(0);await expect(page.getByLabel('項目を検索',{exact:true})).toHaveValue('架空のToDo起点ライト');await expect(saved).toBeFocused();await expect(saved).toBeInViewport();await expect(page.locator('.purchase-saved-row')).toHaveCount(1);
  await result.getByRole('button',{name:'登録した品目を編集',exact:true}).click();await expect(dialog.getByLabel('商品名',{exact:true})).toHaveValue('架空のToDo起点ライト');await dialog.getByRole('button',{name:'閉じる',exact:true}).click();
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
 }
});


test('記録メニューはアイコンと短い名称で登録先を区別できる',async({page})=>{
 for(const width of [320,390]){
  await page.setViewportSize({width,height:568});await page.goto('/?demo=1&ui=live&empty=1');
  await page.getByRole('navigation',{name:'主な画面'}).getByRole('button',{name:'記録',exact:true}).click();
  const dialog=page.getByRole('dialog',{name:'何を記録しますか？'}),primary=dialog.getByRole('region',{name:'主な記録'});
  for(const name of ['画像からまとめて登録','購入品を登録','ToDoを登録','契約・設備メモを登録']){const b=primary.getByRole('button',{name,exact:true});await expect(b).toBeVisible();await expect(b.locator('svg')).toHaveCount(1);const box=await b.boundingBox();expect(box.width).toBeGreaterThanOrEqual(44);expect(box.height).toBeGreaterThanOrEqual(44);}
  await dialog.getByText('その他の記録',{exact:true}).click();await expect(dialog.getByRole('button',{name:'採寸を登録',exact:true})).toBeVisible();await expect(dialog.getByRole('button',{name:'連絡先を登録',exact:true})).toBeVisible();
  await page.evaluate(()=>document.documentElement.style.fontSize='125%');expect(await dialog.evaluate(el=>el.scrollWidth<=el.clientWidth+1)).toBe(true);
  await page.evaluate(()=>document.documentElement.style.fontSize='');await primary.getByRole('button',{name:'ToDoを登録',exact:true}).click();await expect(page.getByRole('dialog')).toBeVisible();await expect(page.getByRole('dialog',{name:'何を記録しますか？'})).toHaveCount(0);
  await page.getByRole('dialog').getByRole('button',{name:'閉じる',exact:true}).click();await expect(page.getByRole('dialog')).toHaveCount(0);
 }
});
