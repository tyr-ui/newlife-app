import {expect,test} from '@playwright/test';

test('買い物の分類を保存できない場合、その場に案内し、名称変更の入力を残す',async({page})=>{
 await page.setViewportSize({width:320,height:568});
 await page.goto('/tests/category-save-error-fixture.html');
 await page.getByText('分類を編集',{exact:true}).click();
 const source=page.getByLabel('現在の分類');
 const target=page.getByLabel('新しい分類名・統合先');
 const merge=page.getByRole('button',{name:'名称変更・統合'});
 await source.selectOption('旧分類');
 await target.fill('新分類');
 page.on('dialog',dialog=>dialog.accept());
 await merge.click();
 await expect(page.locator('.category-manager').getByRole('alert')).toContainText('分類の保存を確認できませんでした',{timeout:2000});
 await expect(source).toHaveValue('旧分類');
 await expect(target).toHaveValue('新分類');
 await expect(source.locator('option[value="新分類"]')).toHaveCount(0);
 await merge.click();
 await expect(source.locator('option[value="新分類"]')).toHaveText('新分類（1件）');
 await expect(source.locator('option[value="旧分類"]')).toHaveCount(0);
 await expect(source).toHaveValue('');
 await expect(target).toHaveValue('');
 await expect(page.locator('.category-manager').getByRole('alert')).toHaveCount(0);
});
