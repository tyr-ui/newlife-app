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
 await expect(page.getByRole('region',{name:'家事の保存結果'})).toBeFocused();
 await expect(page.getByRole('heading',{name:'架空の家事'})).toBeVisible();
});

for(const [name,verb,label] of [
 ['今日の残量確認を記録','残量確認を記録できませんでした','今日は残量確認済み'],
 ['買い足しが必要','買い足しの印を更新できませんでした','買い足しの印を解除'],
]){
 test('失敗した「'+name+'」は対象カードで分かり、再操作できる',async({page})=>{
  await page.goto('/tests/chore-save-error-fixture.html');
  const row=page.getByRole('article').filter({has:page.getByRole('heading',{name:'架空の消耗品',exact:true})});
  const action=row.getByRole('button',{name,exact:true});
  await action.click();
  await expect(row.getByRole('alert')).toContainText(verb,{timeout:2000});
  await expect(action).toBeEnabled();
  await expect(page.getByTestId('chore-action-notice')).toHaveCount(0);
  await action.click();
  await expect(row.getByRole('alert')).toHaveCount(0);
  await expect(row.getByRole('button',{name:label,exact:true})).toBeVisible();
  await expect(page.getByTestId('chore-action-notice')).toBeVisible();
 });
}

test('完了で期限一覧から消えた家事を結果から確認できる',async({page})=>{
 for(const width of [320,390]){
  await page.setViewportSize({width,height:700});
  await page.goto('/tests/chore-save-error-fixture.html');
  await page.getByLabel('表示する家事').selectOption('due');
  const heading=page.getByRole('heading',{name:'架空の消耗品',exact:true});
  const action=page.getByRole('button',{name:'今日の残量確認を記録',exact:true});
  await action.click();
  await expect(page.getByRole('alert')).toContainText('残量確認を記録できませんでした');
  await action.click();
  await expect(heading).toHaveCount(0);
  await expect(page.getByLabel('表示する家事')).toHaveValue('due');
  const result=page.getByRole('region',{name:'家事の保存結果'});
  await expect(result).toContainText('残量確認を記録しました。次回予定：2026-12-15');
  await expect(result).toBeFocused();
  const buttons=result.getByRole('button');
  expect(await buttons.evaluateAll(nodes=>{const [a,b]=nodes.map(n=>n.getBoundingClientRect());return Math.max(b.left-a.right,b.top-a.bottom)})).toBeGreaterThanOrEqual(4);
  await result.getByRole('button',{name:'対象の家事を確認'}).click();
  await expect(page.getByLabel('表示する家事')).toHaveValue('all');
  await expect(heading).toBeFocused();
  await expect(page.getByRole('button',{name:'今日は残量確認済み'})).toBeDisabled();
  await expect(heading).toHaveClass('chore-target-heading');
  await expect(heading).toHaveCSS('outline-style','solid');
  await expect(result).toHaveCount(0);
  const switched=page.getByRole('region',{name:'家事の表示条件の変更'});
  await expect(switched).toContainText('すべて');
  await expect(switched).toBeInViewport({ratio:1});
  await expect(heading).toBeInViewport({ratio:1});
  await expect(heading.locator('..').getByRole('region',{name:'家事の表示条件の変更'})).toHaveCount(1);
  await switched.getByRole('button',{name:'元の表示（期限超過・今日）に戻る'}).click();
  await expect(page.getByLabel('表示する家事')).toHaveValue('due');
  await expect(heading).toHaveCount(0);
  await expect(switched).toHaveCount(0);
  await page.getByLabel('表示する家事').selectOption('all');
  const restock=page.getByRole('button',{name:'買い足しが必要',exact:true});
  await restock.focus();
  await restock.press('Enter');
  await expect(page.getByRole('button',{name:'買い足しの印を解除',exact:true})).toBeFocused();
  await expect(result).toBeVisible();
  await result.getByRole('button',{name:'通知を閉じる'}).click();
  await expect(result).toHaveCount(0);
  await expect(page.getByLabel('表示する家事')).toBeFocused();
  await expect(heading).not.toHaveClass('chore-target-heading');
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
 }
});

 test('既に表示されている家事の確認では絞り込みを変更しない',async({page})=>{
  await page.goto('/tests/chore-save-error-fixture.html');
  await page.getByLabel('表示する家事').selectOption('consumables');
  const action=page.getByRole('button',{name:'買い足しが必要',exact:true});
  await action.click();await expect(page.getByRole('alert')).toBeVisible();await action.click();
  await page.getByRole('button',{name:'対象の家事を確認'}).click();
  await expect(page.getByLabel('表示する家事')).toHaveValue('consumables');
  await expect(page.getByRole('heading',{name:'架空の消耗品'})).toBeFocused();
  await expect(page.getByRole('region',{name:'家事の表示条件の変更'})).toHaveCount(0);
 });

test('完了で消えた行から保存結果に移り、通知を閉じて絞り込みに戻れる',async({page})=>{
 await page.setViewportSize({width:320,height:568});
 await page.goto('/tests/chore-save-error-fixture.html');
 const filter=page.getByLabel('表示する家事');
 await filter.selectOption('due');
 const action=page.getByRole('button',{name:'今日の残量確認を記録',exact:true});
 await action.focus();
 await action.press('Enter');
 await expect(page.getByRole('alert')).toContainText('残量確認を記録できませんでした');
 await action.focus();
 await action.press('Enter');
 const notice=page.getByRole('region',{name:'家事の保存結果'});
 await expect(action).toHaveCount(0);
 await expect(notice).toBeFocused();
 await expect(notice.getByRole('status')).toBeInViewport();
 const close=notice.getByRole('button',{name:'通知を閉じる'});
 await close.focus();
 await close.press('Enter');
 await expect(notice).toHaveCount(0);
 await expect(filter).toBeFocused();
 await expect(filter).toHaveValue('due');
});


test('直前の残量確認を元に戻すと予定日と履歴が復元される',async({page})=>{
 for(const width of [320,390]){
  await page.setViewportSize({width,height:700});await page.goto('/tests/chore-save-error-fixture.html');
  await page.getByLabel('表示する家事').selectOption('due');
  const action=page.getByRole('button',{name:'今日の残量確認を記録',exact:true});await action.click();await expect(page.getByRole('alert')).toBeVisible();await action.click();await expect(action).toHaveCount(0);
  const result=page.getByRole('region',{name:'家事の保存結果'});await expect(result).toContainText('次回予定：2026-12-15');
  await result.getByRole('button',{name:'元に戻す',exact:true}).click();await expect(result).toContainText('残量確認を取り消しました。次回予定：2026-12-08');await expect(action).toBeEnabled();
  const row=page.getByRole('article').filter({has:page.getByRole('heading',{name:'架空の消耗品'})});await expect(row).toContainText('完了履歴（0件）');await expect(row).toContainText('最終実施：未実施');await expect(result.getByRole('button',{name:'元に戻す',exact:true})).toHaveCount(0);
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
 }
});

test('家事完了後に別端末の更新があれば元に戻さない',async({page})=>{
 await page.goto('/tests/chore-save-error-fixture.html');const action=page.getByRole('button',{name:'今日の残量確認を記録',exact:true});await action.click();await expect(page.getByRole('alert')).toBeVisible();await action.click();
 const result=page.getByRole('region',{name:'家事の保存結果'}),undo=result.getByRole('button',{name:'元に戻す',exact:true});await expect(undo).toBeEnabled();await page.getByRole('button',{name:'別端末の変更を再現'}).click();await expect(undo).toBeDisabled();await expect(result).toContainText('記録が変更されたため取り消せません');await expect(page.getByText('架空の別端末更新',{exact:true})).toBeVisible();await expect(page.getByRole('button',{name:'今日は残量確認済み'})).toBeDisabled();
});


test('家事の取り消し失敗後も操作位置と記録を保持する',async({page})=>{
 await page.setViewportSize({width:320,height:568});
 await page.goto('/tests/chore-save-error-fixture.html?failUndo=1');
 await page.getByLabel('表示する家事').selectOption('due');
 const action=page.getByRole('button',{name:'今日の残量確認を記録',exact:true});
 await action.press('Enter');await expect(page.getByRole('alert')).toBeVisible();
 await action.press('Enter');await expect(action).toHaveCount(0);
 const result=page.getByRole('region',{name:'家事の保存結果'});
 await result.getByRole('button',{name:'元に戻す',exact:true}).press('Enter');
 await expect(result).toContainText('取り消せませんでした');
 await expect(result).toBeFocused({timeout:1300});
 await expect(action).toHaveCount(0);
 await page.keyboard.press('Tab');
 await expect(result.getByRole('button',{name:'対象の家事を確認'})).toBeFocused();
});
