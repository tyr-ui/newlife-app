import {test,expect} from '@playwright/test';
// #8 実額欄の出し分け / #10 購入対象状態の可視化（架空データのみ）
test('購入品行と編集画面で購入対象と実額・仮予算の区別が見える',async({page})=>{
 for(const width of [320,390]){
  await page.setViewportSize({width,height:844});
  await page.goto('/?demo=1&ui=live&empty=1');
  const nav=page.getByRole('navigation',{name:'主な画面'});
  await nav.getByRole('button',{name:'記録',exact:true}).click();
  const dialog=page.getByRole('dialog');
  await dialog.getByRole('button',{name:'購入品を登録',exact:true}).click();
  await dialog.getByLabel('商品名',{exact:true}).fill('架空の対象表示品');
  // 購入前は仮予算が基準で、購入対象であることも基本欄で分かる
  await expect(dialog.locator('[data-actual-price-hint]')).toContainText('購入前は仮予算が基準です');
  await expect(dialog.locator('[data-purchase-target="in"]')).toContainText('購入対象（予算に含めます）');
  await dialog.getByLabel('仮予算（品目合計・円）').fill('5000');
  await dialog.getByRole('button',{name:'保存',exact:true}).click();
  await expect(dialog).toHaveCount(0);
  const row=page.locator('.purchase-compact-row').filter({hasText:'架空の対象表示品'});
  await expect(row).toHaveCount(1);
  await expect(row.locator('.record-amount')).toContainText('仮予算');
  await expect(row.locator('[data-purchase-target="in"]')).toHaveText('購入対象');
  // 注文済みにすると実額入力を促し、入力後は実額表示へ切り替わる
  await row.getByRole('button',{name:'架空の対象表示品を編集'}).click();
  await dialog.getByLabel('購入状況',{exact:true}).selectOption('注文済み');
  await expect(dialog.locator('[data-actual-price-hint]')).toContainText('注文・受取後は実額を入力してください');
  await dialog.getByLabel('実額（品目合計・円）').fill('4200');
  await expect(dialog.locator('[data-actual-price-hint]')).toContainText('実額で計上しています');
  await dialog.getByRole('button',{name:'保存',exact:true}).click();
  await expect(dialog).toHaveCount(0);
  await expect(row.locator('.record-amount')).toContainText('実額');
  await expect(row.locator('.record-amount')).toContainText('4,200');
  // 購入対象を外すと、金額は残したまま集計外・対象外と明示される
  await row.getByRole('button',{name:'架空の対象表示品を編集'}).click();
  await dialog.locator('details[data-editor-details="items"]').evaluate(el=>{el.open=true});
  await dialog.getByLabel('今回の購入に含める',{exact:true}).uncheck();
  await expect(dialog.locator('[data-purchase-target="out"]')).toContainText('購入対象外（予算に含めません）');
  await expect(dialog.locator('[data-actual-price-hint]')).toContainText('購入対象外のため');
  await dialog.getByRole('button',{name:'保存',exact:true}).click();
  await expect(dialog).toHaveCount(0);
  await expect(row.locator('[data-purchase-target="out"]')).toHaveText('購入対象外');
  await expect(row.locator('.record-amount')).toContainText('実額（集計外）');
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1)).toBe(true);
 }
});
