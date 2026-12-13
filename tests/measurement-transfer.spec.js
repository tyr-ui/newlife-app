import {test,expect} from '@playwright/test';
test('採寸を確認事項へ移動し、元の内容を確認できる',async({page})=>{
 for(const width of [320,390]){
  await page.setViewportSize({width,height:700});
  await page.goto('/?demo=1&ui=live');
  await page.getByRole('navigation',{name:'主な画面'}).getByRole('button',{name:'ToDo',exact:true}).click();
  await page.getByRole('button',{name:/採寸.*架空の洗濯機置場/}).click();
  const dialog=page.getByRole('dialog');
  const move=dialog.getByRole('button',{name:'確認事項へ移動',exact:true});
  await dialog.getByLabel('採寸結果',{exact:true}).fill('90');
  await expect(move).toBeDisabled();
  await dialog.getByLabel('採寸結果',{exact:true}).fill('');
  await move.click();
  const confirmation=dialog.getByRole('region',{name:'確認事項への移動確認'});
  await expect(confirmation).toContainText('ゴミ箱');
  await confirmation.getByRole('button',{name:'キャンセル'}).click();
  await expect(confirmation).toHaveCount(0);
  await move.click();
  await confirmation.getByRole('button',{name:'確認事項へ移動する'}).click();
  await expect(dialog).toHaveCount(0);
  await page.getByRole('button',{name:/確認事項.*架空の洗濯機置場/}).click();
  await expect(dialog.getByLabel('確認内容',{exact:true})).toHaveValue('架空の洗濯機置場');
  await expect(dialog.getByLabel('現状',{exact:true})).toHaveValue('場所：洗面所');
  await expect(dialog.getByLabel('回答',{exact:true})).toHaveValue('');
  await dialog.getByRole('button',{name:'閉じる',exact:true}).click();
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
 }
});
