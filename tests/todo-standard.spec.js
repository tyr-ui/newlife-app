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
