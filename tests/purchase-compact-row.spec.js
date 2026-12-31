import {test,expect} from '@playwright/test';
test('通常購入品カードは商品名・価格・状態を優先し詳細操作を開ける',async({page})=>{
 for(const width of [320,390]){
  await page.setViewportSize({width,height:700});await page.goto('/?demo=1&ui=live&empty=1');
  const nav=page.getByRole('navigation',{name:'主な画面'});
  await nav.getByRole('button',{name:'記録',exact:true}).click();
  const dialog=page.getByRole('dialog');
  await dialog.getByRole('button',{name:'購入品を登録',exact:true}).click();
  await dialog.getByLabel('商品名',{exact:true}).fill('架空のコンパクト品');
  await dialog.getByRole('button',{name:'保存',exact:true}).click();
  await expect(dialog).toHaveCount(0);
  const row=page.locator('.purchase-compact-row').filter({hasText:'架空のコンパクト品'});
  await expect(row).toHaveCount(1);
  await expect(page.getByRole('region',{name:'一覧の管理・確認'})).toBeVisible();
  await expect(page.getByText('生活必需品の登録確認',{exact:false})).toHaveCount(0);
  const controls=page.getByLabel('一覧の表示条件',{exact:true});
  const advanced=controls.locator('.purchase-advanced-filters');
  await expect(advanced).not.toHaveAttribute('open','');
  await expect(controls.getByLabel('分類',{exact:true})).not.toBeVisible();
  await expect(controls.getByLabel('状態',{exact:true})).not.toBeVisible();
  await expect(controls.getByLabel('並び順',{exact:true})).not.toBeVisible();
  await advanced.locator('summary').click();
  await controls.getByLabel('並び順',{exact:true}).selectOption('amount');
  await expect(advanced.locator('summary')).toContainText('金額順');
  await advanced.locator('summary').click();
  await expect(controls.getByLabel('並び順',{exact:true})).not.toBeVisible();
  const categories=page.getByRole('group',{name:'商品分類の絞り込み'});
  const unclassified=categories.getByRole('button',{name:/^未分類 1$/});
  await expect(unclassified).toBeVisible();
  await unclassified.click();await expect(unclassified).toHaveAttribute('aria-pressed','true');
  await expect(row).toHaveCount(1);
  await categories.getByRole('button',{name:/^全分類 1$/}).click();await expect(row).toHaveCount(1);
  await expect(row.locator('.record-amount')).toContainText('未入力');
  await expect(row.getByLabel('架空のコンパクト品の購入状況')).not.toBeVisible();
  await row.getByRole('button',{name:'登録結果を閉じる'}).click();
  await expect(row).not.toHaveClass(/purchase-saved-row/);
  await expect(page.getByRole('region',{name:'品目の登録結果'})).toHaveCount(0);
  const edit=row.getByRole('button',{name:'架空のコンパクト品を編集'});
  expect((await edit.boundingBox()).height).toBeGreaterThanOrEqual(44);
  await row.getByText('詳細・操作',{exact:true}).click();
  await expect(row.getByLabel('架空のコンパクト品の購入状況')).toBeVisible();
  await row.getByLabel('架空のコンパクト品の購入状況').selectOption('注文済み');
  await expect(row).toContainText('受取待ち');await expect(row).toContainText('手配済み');
  const states=page.getByRole('group',{name:'購入状態の絞り込み'});await states.getByRole('button',{name:/^検討中 \d+件$/}).click();await expect(row).toHaveCount(0);await states.getByRole('button',{name:/^手配済み \d+件$/}).click();await expect(row).toHaveCount(1);await expect(advanced.locator('summary')).toContainText('手配済み');await expect(advanced.locator('summary')).toContainText('金額順');
  await edit.click();await expect(dialog.getByLabel('購入状況',{exact:true})).toHaveValue('注文済み');
  await dialog.getByRole('button',{name:'閉じる',exact:true}).click();
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
 }
});

test('検討中で購入状況を変更すると移動先を通知し、安全に取り消せる',async({page})=>{
 await page.setViewportSize({width:320,height:700});await page.goto('/?demo=1&ui=live&empty=1');
 const nav=page.getByRole('navigation',{name:'主な画面'});await nav.getByRole('button',{name:'記録',exact:true}).click();
 const dialog=page.getByRole('dialog');await dialog.getByRole('button',{name:'購入品を登録',exact:true}).click();await dialog.getByLabel('商品名',{exact:true}).fill('架空の状態変更品');await dialog.getByRole('button',{name:'保存',exact:true}).click();await expect(dialog).toHaveCount(0);
 const states=page.getByRole('group',{name:'購入状態の絞り込み'});await states.getByRole('button',{name:/^検討中 \d+件$/}).click();
 const row=page.locator('.purchase-compact-row').filter({hasText:'架空の状態変更品'});await row.getByText('詳細・操作',{exact:true}).click();await row.getByLabel('架空の状態変更品の購入状況').selectOption('注文済み');await expect(row).toHaveCount(0);
 const receipt=page.getByRole('region',{name:'購入状態の変更結果'});await expect(receipt).toContainText('手配済みの一覧に移動しました');await expect(receipt.getByRole('button',{name:'変更を取り消す'})).toBeEnabled();
 await receipt.getByRole('button',{name:'変更を取り消す'}).click();await expect(row).toHaveCount(1);await expect(row.locator('.purchase-group-tag')).toHaveText('検討中');await expect(receipt).toHaveCount(0);
});
