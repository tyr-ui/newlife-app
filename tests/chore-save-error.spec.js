import {expect,test} from '@playwright/test';

test('家事の共有保存が失敗したら開いた編集画面に案内を表示し、再保存できる',async({page})=>{
 await page.goto('/tests/chore-save-error-fixture.html');
 await page.getByRole('button',{name:'＋ 家事を追加'}).click();
 const modal=page.getByRole('dialog');
 await modal.getByLabel('家事名').fill('架空の家事');
 await modal.getByLabel('メモ・型番・消耗品').fill('入力途中のメモ');
 const save=modal.getByRole('button',{name:'保存',exact:true});
 await save.click();
 await expect(modal.getByRole('alert')).toContainText('保存できませんでした',{timeout:2000});
 await expect(modal.getByLabel('家事名')).toHaveValue('架空の家事');
 await expect(modal.getByLabel('メモ・型番・消耗品')).toHaveValue('入力途中のメモ');
 await save.click();
 await expect(modal).toHaveCount(0);
 await expect(page.getByTestId('chore-action-notice')).toContainText('「架空の家事」を追加しました');
 await expect(page.getByRole('heading',{name:'架空の家事'})).toBeVisible();
});
