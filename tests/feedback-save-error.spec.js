import {expect,test} from '@playwright/test';

test('要望の対応変更と取り消しに失敗しても、その場で分かり再試行できる',async({page})=>{
  await page.goto('/tests/feedback-save-error-fixture.html');
  const card=page.getByRole('article').filter({has:page.getByRole('heading',{name:'架空の改善要望'})});
  const done=card.getByRole('button',{name:'対応済みにする'});
  await done.click();
  await expect(card.getByRole('alert')).toContainText('対応状況を更新できませんでした',{timeout:1500});
  await expect(card).toContainText('未対応');
  await expect(done).toBeEnabled();
  await done.click();
  await expect(card).toHaveCount(0);
  const result=page.locator('.feedback-result');
  await expect(result.getByRole('status')).toContainText('対応済みにしました');
  const undo=result.getByRole('button',{name:'直前の変更を元に戻す'});
  await undo.click();
  await expect(result.getByRole('alert')).toContainText('直前の変更を取り消せませんでした',{timeout:1500});
  await expect(undo).toBeEnabled();
  await undo.click();
  await expect(card).toBeVisible();
  await expect(result.getByRole('alert')).toHaveCount(0);
  await expect(result.getByRole('status')).toContainText('未対応にしました');
});
