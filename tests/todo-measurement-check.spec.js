import {test,expect} from '@playwright/test';

test('採寸・確認事項をToDoから直接チェックし、元の記録に戻せる',async({page})=>{
 for(const width of [320,390]){
  await page.setViewportSize({width,height:700});
  await page.goto('/?demo=1&ui=live');
  const nav=page.getByRole('navigation',{name:'主な画面'});
  await nav.getByRole('button',{name:'ToDo',exact:true}).click();
  for(const name of ['架空の洗濯機置場','架空の搬入経路の確認']){
   const check=page.getByRole('button',{name:name+'を完了',exact:true});
   await expect(check).toBeVisible();
   const bounds=await check.boundingBox();expect(bounds.width).toBeGreaterThanOrEqual(44);expect(bounds.height).toBeGreaterThanOrEqual(44);
   await check.click();
   await expect(check).toHaveCount(0);
   const toast=page.getByRole('region',{name:'直前の完了操作'});
   await toast.getByRole('button',{name:'元に戻す',exact:true}).click();
   await expect(check).toBeVisible();
   await check.click();
   await expect(check).toHaveCount(0);
   await toast.getByRole('button',{name:'閉じる',exact:true}).click();
  }
  await page.getByRole('button',{name:/完了済みを見る/}).click();
  const completed=page.getByRole('region',{name:'完了済みのToDo・手続き'});
  await completed.getByRole('button',{name:/架空の洗濯機置場$/}).click();
  const dialog=page.getByRole('dialog');
  await expect(dialog.getByLabel('採寸箇所',{exact:true})).toHaveValue('架空の洗濯機置場');
  await expect(dialog.getByLabel('確認済み',{exact:true})).toBeChecked();
  await dialog.getByRole('button',{name:'閉じる',exact:true}).click();
  for(const name of ['架空の洗濯機置場','架空の搬入経路の確認']){
   await completed.getByRole('button',{name:name+'の完了を取り消す',exact:true}).click();
  }
  await page.getByRole('button',{name:'未完了の一覧へ'}).click();
  await expect(page.getByRole('button',{name:'架空の洗濯機置場を完了',exact:true})).toBeVisible();
  await expect(page.getByRole('button',{name:'架空の搬入経路の確認を完了',exact:true})).toBeVisible();
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
 }
});

test('空欄のまま確認しても入力への導線と完了一覧の注意表示が残る',async({page})=>{
 for(const width of [320,390]){
  await page.setViewportSize({width,height:700});await page.goto('/?demo=1&ui=live');
  await page.getByRole('navigation',{name:'主な画面'}).getByRole('button',{name:'ToDo',exact:true}).click();
  const check=page.getByRole('button',{name:'架空の洗濯機置場を完了',exact:true});
  await check.focus();await check.press('Enter');
  const toast=page.getByRole('region',{name:'直前の完了操作'});
  await expect(toast).toBeFocused();await expect(toast).toContainText('採寸結果が未入力');
  await toast.getByRole('button',{name:'採寸結果を入力',exact:true}).click();
  const dialog=page.getByRole('dialog');await expect(dialog.getByLabel('確認済み',{exact:true})).toBeChecked();
  await expect(dialog.getByLabel('採寸結果',{exact:true})).toHaveValue('');
  await dialog.getByRole('button',{name:'閉じる',exact:true}).click();
  await page.getByRole('button',{name:'架空の搬入経路の確認を完了',exact:true}).click();
  await expect(toast).toContainText('回答が未入力');
  await toast.getByRole('button',{name:'閉じる',exact:true}).click();
  await page.getByRole('button',{name:/完了済みを見る/}).click();
  const completed=page.getByRole('region',{name:'完了済みのToDo・手続き'});
  await expect(completed.getByRole('button',{name:/架空の洗濯機置場$/})).toContainText('採寸結果が未入力');
  await expect(completed.getByRole('button',{name:/架空の搬入経路の確認$/})).toContainText('回答が未入力');
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
 }
});

test('完了後に記録が更新されても最新の採寸欄を開ける',async({page})=>{
 await page.setViewportSize({width:390,height:844});await page.goto('/?demo=1&ui=live');
 await page.getByRole('navigation',{name:'主な画面'}).getByRole('button',{name:'ToDo',exact:true}).click();
 await page.getByRole('button',{name:'架空の洗濯機置場を完了',exact:true}).click();
 const toast=page.getByRole('region',{name:'直前の完了操作'});await expect(toast.getByRole('button',{name:'元に戻す'})).toBeEnabled();
 await page.getByRole('button',{name:/完了済みを見る/}).click();
 await page.getByRole('region',{name:'完了済みのToDo・手続き'}).getByRole('button',{name:/架空の洗濯機置場$/}).click();
 const dialog=page.getByRole('dialog');await dialog.getByLabel('メモ',{exact:true}).fill('架空の更新メモ');
 await dialog.getByRole('button',{name:'保存',exact:true}).click();await expect(dialog).toHaveCount(0);
 await expect(toast.getByRole('button',{name:'元に戻す'})).toBeDisabled();
 await expect(toast).toContainText('記録が変更されたため');
 await toast.getByRole('button',{name:'採寸結果を入力',exact:true}).click();
 await expect(dialog).toBeVisible();await expect(dialog.getByLabel('採寸箇所',{exact:true})).toHaveValue('架空の洗濯機置場');const memo=dialog.locator('textarea');await expect(memo).toHaveCount(1);await expect(memo).toHaveValue('架空の更新メモ');await expect(dialog.getByLabel('確認済み',{exact:true})).toBeChecked();
 await dialog.getByLabel('採寸結果',{exact:true}).fill('90');await dialog.getByRole('button',{name:'保存',exact:true}).click();
 await expect(dialog).toHaveCount(0);await expect(page.getByRole('region',{name:'完了済みのToDo・手続き'}).getByRole('button',{name:/架空の洗濯機置場$/})).not.toContainText('採寸結果が未入力');
});
