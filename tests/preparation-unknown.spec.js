import {expect,test} from '@playwright/test';

test('時期の絞り込みが空なら、条件を保ったまま時期未整理の準備へ移れる',async({page})=>{
  await page.goto('/tests/preparation-unknown-fixture.html');
  const stage=page.getByRole('combobox',{name:'準備の時期'});
  const kind=page.getByRole('combobox',{name:'準備の種類'});
  const area=page.getByRole('combobox',{name:'準備の場所'});
  const search=page.getByRole('searchbox',{name:'準備項目を検索'});
  const shortcut=page.getByRole('button',{name:'時期未整理の1件を見る'});
  await kind.selectOption('measurements');
  await area.selectOption('place:玄関');
  await search.fill('通路');
  await stage.selectOption('day');
  await expect(page.getByRole('heading',{name:'玄関の通路高さ'})).toBeVisible();
  await expect(shortcut).toHaveCount(0);
  await stage.selectOption('before');
  await expect(shortcut).toBeVisible({timeout:1500});
  await shortcut.click();
  await expect(stage).toHaveValue('unknown');
  await expect(page.getByText(/^1件 ／ 期限が確定した項目を先に表示/)).toBeFocused();
  await expect(kind).toHaveValue('measurements');
  await expect(area).toHaveValue('place:玄関');
  await expect(search).toHaveValue('通路');
  await expect(page.getByRole('button',{name:'残りの準備'})).toHaveAttribute('aria-pressed','true');
  await expect(page.getByRole('article')).toHaveCount(1);
  await expect(page.getByRole('heading',{name:'玄関の通路幅'})).toBeVisible();
  await stage.selectOption('before');
  await search.fill('該当なし');
  await expect(page.getByText('表示条件に一致する準備項目はありません。')).toBeVisible();
  await expect(shortcut).toHaveCount(0);
});

test('準備の更新失敗を対象の操作欄に表示し、再操作で解消する',async({page})=>{
  await page.goto('/tests/preparation-unknown-fixture.html?retry');
  const card=page.getByRole('article').filter({has:page.getByRole('heading',{name:'玄関の通路幅',exact:true})});
  const button=card.getByRole('button',{name:'玄関の通路幅の準備チェック'});
  await button.click();
  await expect(card.getByRole('alert')).toContainText('この項目を更新できませんでした');
  await expect(button).toHaveAttribute('aria-pressed','false');
  await expect(page.getByRole('article').filter({has:page.getByRole('heading',{name:'居室の通路幅',exact:true})}).getByRole('alert')).toHaveCount(0);
  await button.click();
  await expect(card).toHaveCount(0);
  await expect(page.getByRole('status').filter({hasText:'「玄関の通路幅」を完了・確認済みに更新しました。'})).toBeVisible();
  await page.getByRole('button',{name:'完了・確認済み',exact:true}).click();
  await expect(card.getByRole('alert')).toHaveCount(0);
  await expect(button).toHaveAttribute('aria-pressed','true');
});
