import {test,expect} from '@playwright/test';
const base='/?demo=1&ui=live&home-layout=split&home-variant=daily&living-layout=custom&living-directory=unified&screens-density=compact&todo-purpose=compare';
test('大分類の横並び比較は行を圧縮し、詳細と分類変更を分離する',async({page})=>{
 for(const [width,height,theme] of [[320,568,'dark'],[390,844,'light']]){
  await page.setViewportSize({width,height});
  const nav=page.getByRole('navigation',{name:'主な画面'});
  const first=page.locator('.todo-state-row').first();
  await page.goto(base+'&theme='+theme);
  await nav.getByRole('button',{name:'ToDo',exact:true}).click();
  const old=(await first.boundingBox()).height;
  await page.goto(base+'&todo-purpose-edit=compact&theme='+theme);
  await nav.getByRole('button',{name:'ToDo',exact:true}).click();
  await expect(first.locator('.todo-purpose-inline')).toBeVisible();
  const now=(await first.boundingBox()).height;
  console.log('PURPOSE_INLINE_DENSITY',{width,theme,old,now});
  expect(now).toBeLessThan(old);
  expect(now).toBeLessThanOrEqual(64);
  expect((await first.locator('.todo-purpose-inline').boundingBox()).height).toBeGreaterThanOrEqual(44);
  const change=page.getByRole('button',{name:/^架空の住所変更の大分類を変更/});
  await change.click();
  const dialog=page.getByRole('dialog',{name:'大分類を変更'});
  await expect(dialog.getByRole('button',{name:'キャンセル'})).toBeFocused();
  await dialog.getByRole('button',{name:'日常生活',exact:true}).click();
  await expect(change).toHaveAccessibleName(/現在：日常生活/);
  await expect(change).toBeFocused();
  await first.locator('.concept-line').click();
  await expect(page.getByRole('dialog')).toBeVisible();
  await expect(page.getByRole('dialog',{name:'大分類を変更'})).toHaveCount(0);
 }
});
test('準備中を初期非表示にする比較でも全入口と既存選択を保持する',async({page})=>{
 await page.goto(base+'&living-default=active');
 const nav=page.getByRole('navigation',{name:'主な画面'});
 await nav.getByRole('button',{name:'暮らし',exact:true}).click();
 const menu=page.getByRole('region',{name:'暮らしのメニュー'});
 await expect(menu.locator('.portal-tile')).toHaveCount(13);
 await menu.getByRole('button',{name:'すべての機能を見る（非表示6件）'}).click();
 await expect(menu.locator('.portal-tile')).toHaveCount(19);
 await menu.getByRole('button',{name:'表示・並び順を編集'}).click();
 await menu.getByRole('checkbox',{name:'保険・契約・保証'}).check();
 await menu.getByRole('button',{name:'編集を閉じる'}).click();
 await expect(menu.locator('.portal-tile')).toHaveCount(14);
 await page.reload();
 await nav.getByRole('button',{name:'暮らし',exact:true}).click();
 await expect(menu.locator('.portal-tile')).toHaveCount(14);
 await page.goto(base);
 await nav.getByRole('button',{name:'暮らし',exact:true}).click();
 await expect(menu.locator('.portal-tile')).toHaveCount(14);
});
