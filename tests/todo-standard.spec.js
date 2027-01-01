import {test,expect} from '@playwright/test';
test('標準ToDoの分類異常は折畳み中も可視、元の記録を隠さない',async({page,baseURL})=>{
 await page.route('**/*',r=>new URL(r.request().url()).origin===new URL(baseURL).origin?r.continue():r.abort());
 await page.goto('/tests/todo-standard-fixture.html?invalid=1');
 await expect(page.locator('.compact-filter-details')).not.toHaveAttribute('open','');
 await expect(page.getByRole('status').filter({hasText:'目的分類を読み取れません'})).toBeVisible();
 await expect(page.getByRole('button',{name:/架空の未完了/}).filter({hasText:'架空の未完了'})).toBeVisible();
 await expect(page.getByRole('heading',{name:'ToDoリスト 1件'})).toBeVisible();
});
test('標準ToDoの未完了0件から完了済み一覧へ往復できる',async({page,baseURL})=>{
 await page.route('**/*',r=>new URL(r.request().url()).origin===new URL(baseURL).origin?r.continue():r.abort());
 await page.goto('/tests/todo-standard-fixture.html?empty=1');
 await expect(page.getByRole('heading',{name:'ToDoリスト 0件'})).toBeVisible();
 await expect(page.getByText('該当する予定はありません。')).toBeVisible();
 await page.getByRole('button',{name:'完了済みを見る（1件）'}).click();
 await expect(page.getByRole('heading',{name:'完了済みのToDo・手続き 1件'})).toBeVisible();
 await expect(page.getByRole('button',{name:/架空の完了済み/}).filter({hasText:'架空の完了済み'})).toBeVisible();
 await page.getByRole('button',{name:'未完了の一覧へ'}).click();
 await expect(page.getByRole('heading',{name:'ToDoリスト 0件'})).toBeVisible();
});

test('標準ToDoの入力と補助操作を圧縮し、拡大文字と開閉に対応する',async({page,baseURL})=>{
 await page.route('**/*',r=>new URL(r.request().url()).origin===new URL(baseURL).origin?r.continue():r.abort());
 await page.goto('/tests/todo-standard-fixture.html');
 const form=page.getByRole('form',{name:'ToDoの直接追加'});
 const input=form.getByRole('textbox',{name:'やることを入力'});
 const submit=form.getByRole('button',{name:'追加',exact:true});
 const tools=page.locator('.todo-standard-tools');
 const detail=tools.locator('.concept-add');
 const filters=tools.locator('.compact-filter-details');
 const first=page.locator('.todo-state-row .concept-line').first();
 await expect(input).toBeVisible();
 await expect(detail.locator('summary')).toHaveText('詳細追加');
 await expect(submit).toBeDisabled();
 for(const [width,height] of [[320,568],[390,844]]){
  await page.setViewportSize({width,height});
  const compactHeight=await form.evaluate(el=>el.getBoundingClientRect().height);
  const baselineHeight=await form.evaluate(el=>{el.classList.remove('todo-standard-entry');try{return el.getBoundingClientRect().height}finally{el.classList.add('todo-standard-entry')}});
  expect(compactHeight).toBeLessThan(baselineHeight);
  const bounds=await Promise.all([input.boundingBox(),submit.boundingBox(),detail.locator('summary').boundingBox(),filters.locator('summary').boundingBox()]);
  for(const box of bounds)expect(box.height).toBeGreaterThanOrEqual(44);
  expect(Math.abs(bounds[0].y-bounds[1].y)).toBeLessThan(3);
  // Compare the same fixture and controls, changing only the new layout classes.
  expect(Math.abs(bounds[2].y-bounds[3].y)).toBeLessThan(3);
  expect(bounds[2].x+bounds[2].width).toBeLessThanOrEqual(bounds[3].x+1);
  const compactFirstRowTop=await first.evaluate(el=>el.getBoundingClientRect().top+scrollY);
  const baselineFirstRowTop=await first.evaluate(el=>{
   const form=document.querySelector('.todo-standard-entry');
   const tools=document.querySelector('.todo-standard-tools');
   form.classList.remove('todo-standard-entry');
   tools.classList.remove('todo-standard-tools');
   try{return el.getBoundingClientRect().top+scrollY}
   finally{form.classList.add('todo-standard-entry');tools.classList.add('todo-standard-tools')}
  });
  expect(compactFirstRowTop).toBeLessThan(baselineFirstRowTop);
  console.log('TODO_STANDARD_ENTRY_DENSITY',width,{compactHeight,baselineHeight,firstRowTop:compactFirstRowTop,baselineFirstRowTop,savedBeforeFirstRow:baselineFirstRowTop-compactFirstRowTop});
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1)).toBe(true);
 }
 await input.fill('架空の入力');
 await expect(input).toHaveValue('架空の入力');
 await detail.locator('summary').click();
 await expect(detail).toHaveAttribute('open','');
 await expect(detail.getByRole('button',{name:'自由なToDo（詳細入力）を追加'})).toBeVisible();
 expect(Math.abs((await detail.boundingBox()).width-(await tools.boundingBox()).width)).toBeLessThan(2);
 await detail.locator('summary').click();
 await filters.locator('summary').click();
 await expect(filters.getByRole('combobox',{name:'大分類で絞り込む'})).toBeVisible();
 expect(Math.abs((await filters.boundingBox()).width-(await tools.boundingBox()).width)).toBeLessThan(2);
 await filters.locator('summary').click();
 // Intentional reading order: direct entry, period controls, optional tools, list.
 const order=await page.evaluate(()=>{
  const form=document.querySelector('.todo-standard-entry');
  const period=form.parentElement.querySelector(':scope > .concept-chips');
  const tools=document.querySelector('.todo-standard-tools');
  const first=document.querySelector('.todo-state-row .concept-line');
  return [form,period,tools,first].every(Boolean)&&[form,period,tools].every((el,i)=>Boolean(el.compareDocumentPosition([period,tools,first][i])&Node.DOCUMENT_POSITION_FOLLOWING));
 });
 expect(order).toBe(true);
 for(const [width,height] of [[320,568],[390,844]]){
  await page.setViewportSize({width,height});
  for(const theme of ['light','dark']){
   await page.evaluate(theme=>{document.documentElement.style.fontSize='150%';document.documentElement.dataset.reviewTheme=theme},theme);
   await expect(input).toHaveValue('架空の入力');
   await expect(submit).toBeVisible();
   const [i,b,d,f,container]=await Promise.all([input.boundingBox(),submit.boundingBox(),detail.locator('summary').boundingBox(),filters.locator('summary').boundingBox(),form.boundingBox()]);
   for(const rect of [i,b,d,f]){expect(rect.height).toBeGreaterThanOrEqual(44);expect(rect.x).toBeGreaterThanOrEqual(-1);expect(rect.x+rect.width).toBeLessThanOrEqual(width+1)}
   // Either adjacent on one row, or the submit follows the input below it.
   const adjacent=b.x>=i.x+i.width-1&&b.y<i.y+i.height&&i.y<b.y+b.height;
   const stacked=b.y>=i.y+i.height-1;
   expect(adjacent||stacked).toBe(true);
   expect(b.x>=container.x-1&&b.x+b.width<=container.x+container.width+1&&b.y+b.height<=container.y+container.height+1).toBe(true);
   console.log('TODO_STANDARD_EXPANDED_DENSITY',{width,theme,input:i,submit:b,detailSummaryHeight:d.height,filterSummaryHeight:f.height,layout:adjacent?'adjacent':'stacked'});
   expect(d.height).toBeLessThanOrEqual(96);
   expect(f.height).toBeLessThanOrEqual(96);
   expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1)).toBe(true);

  }
 }
});

for(const [width,height,theme] of [[320,568,'dark'],[390,844,'light']]){
 test('標準ToDoの直接追加後に結果を見失わず、明示操作で追加項目へ移動できる '+width,async({page,baseURL})=>{
  await page.route('**/*',route=>new URL(route.request().url()).origin===new URL(baseURL).origin?route.continue():route.abort());
  await page.setViewportSize({width,height});
  await page.goto('/?demo=1&theme='+theme);
  await page.getByRole('navigation',{name:'主な画面'}).getByRole('button',{name:'ToDo',exact:true}).click();
  const form=page.getByRole('form',{name:'ToDoの直接追加'});
  await expect(form).toHaveClass(/todo-standard-entry/);
  const title='架空の追加結果確認';
  await form.getByLabel('やることを入力').fill(title);
  await form.getByRole('button',{name:'追加',exact:true}).click();
  const receipt=page.getByRole('region',{name:'ToDoの追加結果'});
  await expect(receipt.getByRole('status')).toContainText(title);
  await expect(receipt).toBeFocused();
  await expect(receipt.getByRole('status')).toBeInViewport();
  await expect(receipt.getByRole('button',{name:'期限を設定',exact:true})).toBeEnabled();
  await receipt.getByRole('button',{name:'追加したToDoを見る',exact:true}).click();
  const item=page.locator('.todo-state-row .concept-line').filter({hasText:title});
  await expect(item).toHaveCount(1);
  await expect(item).toBeFocused();
  await expect(item).toBeInViewport();
 });
}
