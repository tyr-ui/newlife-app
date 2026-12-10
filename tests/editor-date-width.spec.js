import {test,expect} from '@playwright/test';
test('手続きの日付欄は狭い画面と文字拡大で編集領域内に収まる',async({page})=>{
 for(const [width,scale] of [[320,100],[390,100],[320,150]]){
  await page.setViewportSize({width,height:700});
  await page.goto('/?demo=1&concept=plan');
  await page.getByRole('navigation',{name:'主な画面'}).getByRole('button',{name:'やること',exact:true}).click();
  await page.getByRole('button',{name:/架空の手続き（期限超過）/}).click();
  const dialog=page.getByRole('dialog');
  await page.evaluate(scale=>{document.documentElement.style.fontSize=scale+'%'},scale);
  const date=dialog.getByLabel('固定の期限',{exact:true});
  await expect(date).toBeVisible();
  await date.scrollIntoViewIfNeeded();
  const bounds=await date.evaluate(el=>{
    const box=el.getBoundingClientRect(),label=el.parentElement.getBoundingClientRect(),dialog=el.closest('dialog'),outer=dialog.getBoundingClientRect(),style=getComputedStyle(dialog);
    return {left:box.left,right:box.right,labelLeft:label.left,labelRight:label.right,dialogLeft:outer.left+parseFloat(style.paddingLeft),dialogRight:outer.right-parseFloat(style.paddingRight),scrollWidth:dialog.scrollWidth,clientWidth:dialog.clientWidth};
  });
  console.log('EDITOR_DATE_WIDTH '+JSON.stringify({width,scale,...bounds}));
  expect(bounds.left).toBeGreaterThanOrEqual(bounds.dialogLeft-2);
  expect(bounds.right).toBeLessThanOrEqual(bounds.dialogRight+2);
  expect(bounds.right).toBeLessThanOrEqual(bounds.labelRight+1);
  await date.fill('2027-02-03');
  await expect(date).toHaveValue('2027-02-03');
  await dialog.getByRole('button',{name:'保存',exact:true}).click();
  await expect(dialog).toHaveCount(0);
  await page.getByRole('button',{name:'全件',exact:true}).click();
  await page.getByRole('button',{name:/架空の手続き（期限超過）/}).click();
  await expect(dialog.getByLabel('固定の期限',{exact:true})).toHaveValue('2027-02-03');
 }
});
