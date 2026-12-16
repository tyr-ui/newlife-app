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
 await page.setViewportSize({width:320,height:568});
 await page.evaluate(()=>{document.documentElement.style.fontSize='150%';document.documentElement.dataset.reviewTheme='dark'});
 await expect(input).toHaveValue('架空の入力');
 await expect(submit).toBeVisible();
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1)).toBe(true);
});
