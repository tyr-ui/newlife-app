import {test,expect} from '@playwright/test';

test('ToDoの完了履歴で戻すラベルが折り返さず操作幅を保つ',async({page})=>{
 for(const width of [320,390]){
  await page.setViewportSize({width,height:700});
  await page.goto('/?demo=1&ui=live');
  await page.getByRole('navigation',{name:'主な画面'}).getByRole('button',{name:'ToDo',exact:true}).click();
  await page.getByRole('button',{name:'架空の洗濯機置場を完了',exact:true}).click();
  await page.getByRole('region',{name:'直前の完了操作'}).getByRole('button',{name:'閉じる',exact:true}).click();
  const history=page.locator('details').filter({has:page.getByText(/^完了済みのToDo・手続き（/)});
  await history.locator('summary').click();
  const undo=history.getByRole('button',{name:'架空の洗濯機置場の完了を取り消す',exact:true});
  const metrics=await undo.evaluate(el=>{
   const range=document.createRange();range.selectNodeContents(el.lastElementChild);
   return {width:el.offsetWidth,height:el.offsetHeight,lines:range.getClientRects().length,row:el.parentElement.offsetHeight,wide:document.documentElement.scrollWidth>innerWidth};
  });
  console.log('ToDo完了履歴',width,metrics);
  expect(metrics.width).toBeGreaterThanOrEqual(44);
  expect(metrics.height).toBeGreaterThanOrEqual(44);
  expect(metrics.wide).toBe(false);
  expect(metrics.lines).toBe(1);
 }
});
