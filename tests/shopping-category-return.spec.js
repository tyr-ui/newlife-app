import {expect,test} from '@playwright/test';
test('20件以下でも分類に戻り、状態を維持して別分類へ移れる',async({page})=>{
 await page.goto('/tests/shopping-category-return-fixture.html');
 await expect(page.getByRole('button',{name:'架空品0',exact:true})).toBeVisible();
 await page.getByRole('button',{name:'分類一覧に戻る'}).click();
 const overview=page.getByLabel('分類一覧',{exact:true});
 await expect(overview).toBeVisible();
 await expect(overview.getByRole('button',{name:'家具 2件 ›'})).toBeVisible();
 await expect(page.getByLabel('状態',{exact:true})).toHaveValue('consider');
 await page.getByRole('button',{name:'全分類の項目を表示',exact:true}).click();
 await expect(overview).toHaveCount(0);
 await expect(page.getByRole('button',{name:'架空品2',exact:true})).toBeVisible();
 await page.getByRole('button',{name:'分類一覧を表示',exact:true}).click();
 await expect(overview).toBeVisible();
 await overview.getByRole('button',{name:'家電 1件 ›'}).click();
 await expect(page.getByRole('button',{name:'架空品2',exact:true})).toBeVisible();
 await page.getByLabel('状態',{exact:true}).selectOption('owned');
 await page.getByRole('button',{name:'分類一覧に戻る'}).click();
 await expect(overview).toContainText('条件に一致する項目がありません。');
 await expect(page.getByLabel('状態',{exact:true})).toHaveValue('owned');
 await page.getByLabel('状態',{exact:true}).selectOption('consider');
 await overview.getByRole('button',{name:'家具 2件 ›'}).click();
 await page.getByRole('searchbox').fill('架空品2');
 await page.getByRole('button',{name:'全分類で検索する'}).click();
 await expect(page.getByRole('searchbox')).toHaveValue('架空品2');
 await expect(page.getByRole('button',{name:'架空品2',exact:true})).toBeVisible();
});

test('購入状況の保存失敗は対象品目に表示し、再試行まで元の状態を保持する',async({page})=>{
 await page.goto('/tests/shopping-category-return-fixture.html?failure');
 const row=page.locator('article.record').filter({has:page.getByRole('button',{name:'架空品0',exact:true})});
 const status=row.getByLabel('架空品0の購入状況');
 await status.selectOption('注文済み');
 await expect(row.getByRole('alert')).toContainText('変更を確認できませんでした');
 await expect(status).toHaveValue('検討中');
 await expect(page.getByRole('alert')).toHaveCount(1);
 await status.selectOption('注文済み');
 await expect(status).toHaveValue('注文済み');
 await expect(row.getByRole('alert')).toHaveCount(0);
});
test('手続きの完了変更失敗は対象行に表示し、再試行できる',async({page})=>{
 await page.goto('/tests/shopping-category-return-fixture.html?failure&tasks');
 const row=page.locator('article.record').filter({has:page.getByRole('button',{name:'架空の手続き',exact:true})});
 const toggle=row.getByRole('button',{name:'架空の手続きの完了を切り替え'});
 await toggle.click();
 await expect(row.getByRole('alert')).toContainText('変更を確認できませんでした');
 await expect(toggle).toHaveAttribute('aria-pressed','false');
 await toggle.click();
 await expect(toggle).toHaveAttribute('aria-pressed','true');
 await expect(row.getByRole('alert')).toHaveCount(0);
});

test('分類整理は事前確認・失敗時保持・再試行を経て品目を表示上だけまとめる',async({page})=>{
 await page.goto('/tests/shopping-category-return-fixture.html?cleanup');
 const overview=page.getByLabel('分類一覧',{exact:true});
 const old=overview.getByRole('button',{name:'調理・食器 1件 ›'});
 await expect(old).toBeVisible();
 await page.getByText('重複する買い物分類を整理',{exact:true}).click();
 await expect(page.getByText('3分類 → 2分類（全状態の品目 3件）')).toBeVisible();
 const apply=page.getByRole('button',{name:'この内容で分類を整理'});
 page.once('dialog',d=>d.dismiss());await apply.click();await expect(old).toBeVisible();
 page.once('dialog',d=>d.accept());await apply.click();await expect(page.getByRole('alert')).toContainText('分類の保存を確認できませんでした');await expect(old).toBeVisible();
 page.once('dialog',d=>d.accept());await apply.click();
 await expect(overview.getByRole('button',{name:'キッチン・調理・食器 2件 ›'})).toBeVisible();await expect(old).toHaveCount(0);
 await expect(overview.getByRole('button',{name:'独自分類 1件 ›'})).toBeVisible();
 await overview.getByRole('button',{name:'キッチン・調理・食器 2件 ›'}).click();
 await expect(page.getByRole('button',{name:'架空品0',exact:true})).toBeVisible();await expect(page.getByRole('button',{name:'架空品1',exact:true})).toBeVisible();
});
