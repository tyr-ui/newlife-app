import { test, expect } from '@playwright/test';

test('連絡先の未保存入力は画面内確認で守られ、保存して閉じられる', async ({ page }) => {
  let nativeDialogs = 0;
  page.on('dialog', async d => { nativeDialogs++; await d.dismiss(); });
  await page.setViewportSize({ width: 320, height: 844 });
  await page.goto('/?demo=1&theme=dark');
  const nav = page.getByRole('navigation', { name: '主な画面' });
  await nav.getByRole('button', { name: '暮らし', exact: true }).click();
  await page.getByRole('region', { name: '暮らしのメニュー' }).getByRole('button', { name: '連絡先', exact: true }).click();
  await page.getByRole('button', { name: '＋ 連絡先に追加' }).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByLabel('連絡先名').fill('架空の窓口');
  await dialog.getByRole('button', { name: '閉じる' }).click();
  const prompt = dialog.getByRole('region', { name: '未保存の変更の確認' });
  await expect(prompt).toBeVisible();
  expect(nativeDialogs).toBe(0);
  await prompt.getByRole('button', { name: '編集に戻る' }).click();
  await expect(dialog.getByLabel('連絡先名')).toHaveValue('架空の窓口');
  await dialog.getByRole('button', { name: '閉じる' }).click();
  await prompt.getByRole('button', { name: '保存して閉じる' }).click();
  await expect(dialog).toHaveCount(0);
  await expect(page.getByText('架空の窓口')).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)).toBe(true);
});

test('購入品を複製すると未保存の下書きが開き、保存するまで増えない', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/?demo=1&theme=light');
  const nav = page.getByRole('navigation', { name: '主な画面' });
  await nav.getByRole('button', { name: '暮らし', exact: true }).click();
  await page.getByRole('region', { name: '暮らしのメニュー' }).getByRole('button', { name: '購入・備品', exact: true }).click();
  await page.getByLabel(/検索/).first().fill('冷蔵庫');
  await page.getByRole('button', { name: /架空の冷蔵庫/ }).first().click();
  const dialog = page.getByRole('dialog');
  await dialog.getByRole('button', { name: '複製して新規作成' }).click();
  await expect(dialog.getByLabel('商品名')).toHaveValue('架空の冷蔵庫（複製）');
  await expect(dialog.getByLabel('実額（品目合計・円）')).toHaveValue('');
  // 破棄すれば元の1件のまま。
  await dialog.getByLabel('商品名').fill('架空の冷蔵庫（複製・編集）');
  await dialog.getByRole('button', { name: '閉じる' }).click();
  await dialog.getByRole('region', { name: '未保存の変更の確認' }).getByRole('button', { name: '破棄して閉じる' }).click();
  await expect(dialog).toHaveCount(0);
  await expect(page.getByText('全28件中1件表示')).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)).toBe(true);
});

test('同名の購入品を追加すると二重登録の注意が出るが保存は妨げない', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/?demo=1&theme=light');
  const nav = page.getByRole('navigation', { name: '主な画面' });
  await nav.getByRole('button', { name: '暮らし', exact: true }).click();
  await page.getByRole('region', { name: '暮らしのメニュー' }).getByRole('button', { name: '購入・備品', exact: true }).click();
  await page.getByRole('button', { name: /購入・備品に追加/ }).click();
  const dialog = page.getByRole('dialog');
  const name = dialog.getByLabel('商品名', { exact: true });
  await name.fill('架空の冷蔵庫');
  await expect(dialog.getByText(/同じ名前の買い物が既に1件あります/)).toBeVisible();
  await expect(name).toHaveAttribute('aria-describedby', /.+/);
  // かな表記ゆれでも同名として気づける。
  await name.fill('かくうのれいぞうこ');
  await expect(dialog.getByText(/同じ名前の買い物/)).toHaveCount(0);
  await name.fill('架空の冷蔵庫');
  await expect(dialog.getByText(/同じ名前の買い物が既に1件あります/)).toBeVisible();
  await dialog.getByRole('button', { name: '保存', exact: true }).click();
  await expect(dialog).toHaveCount(0);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)).toBe(true);
});

test('電話ボタンにならない電話番号は保存前に注意するが保存は妨げない', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/?demo=1&theme=light');
  const nav = page.getByRole('navigation', { name: '主な画面' });
  await nav.getByRole('button', { name: '暮らし', exact: true }).click();
  await page.getByRole('region', { name: '暮らしのメニュー' }).getByRole('button', { name: '連絡先', exact: true }).click();
  await page.getByRole('button', { name: /連絡先に追加/ }).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByLabel('連絡先名').fill('架空の窓口');
  const phone = dialog.getByLabel('電話番号');
  await phone.fill('でんわ');
  await expect(dialog.getByText(/「電話する」ボタンにならず/)).toBeVisible();
  await expect(phone).toHaveAttribute('aria-describedby', /.+/);
  // 正しい番号に直すと注意は消える。
  await phone.fill('090-1234-5678');
  await expect(dialog.getByText(/「電話する」ボタンにならず/)).toHaveCount(0);
  // 内線付きなど意図した表記は注意が出てもそのまま保存できる。
  await phone.fill('03-1234-5678（内線9）');
  await expect(dialog.getByText(/「電話する」ボタンにならず/)).toBeVisible();
  await dialog.getByRole('button', { name: '保存', exact: true }).click();
  await expect(dialog).toHaveCount(0);
  await expect(page.getByText('架空の窓口')).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)).toBe(true);
});

test('採寸結果なしの搬入判定・確認済みは保存前に注意するが保存は妨げない', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/?demo=1&theme=light');
  const nav = page.getByRole('navigation', { name: '主な画面' });
  await nav.getByRole('button', { name: '暮らし', exact: true }).click();
  await page.getByRole('region', { name: '暮らしのメニュー' }).getByRole('button', { name: /^住まい/ }).click();
  await page.getByRole('button', { name: /採寸結果を見る/ }).click();
  await page.getByRole('button', { name: /編集/ }).first().click();
  const dialog = page.getByRole('dialog');
  const carryIn = dialog.getByLabel('搬入判定', { exact: true });
  await carryIn.selectOption({ label: '搬入可' });
  await dialog.getByLabel('確認済み').check();
  await expect(dialog.getByText(/採寸結果が未入力のまま搬入判定「搬入可」と確認済み/)).toBeVisible();
  await expect(carryIn).toHaveAttribute('aria-describedby', /.+/);
  // 採寸結果を入れると注意は消える。
  await dialog.getByLabel('採寸結果').fill('幅80cm');
  await expect(dialog.getByText(/採寸結果が未入力のまま/)).toHaveCount(0);
  await dialog.getByLabel('採寸結果').fill('');
  await expect(dialog.getByText(/採寸結果が未入力のまま/)).toBeVisible();
  // 現地確認など意図した判定はそのまま保存できる。
  await dialog.getByRole('button', { name: '保存', exact: true }).click();
  await expect(dialog).toHaveCount(0);
  await expect(page.getByText(/採寸結果：未入力 ・ 搬入可/)).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)).toBe(true);
});

test('回答なしの確認済み確認事項は保存前に注意するが保存は妨げない', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/?demo=1&theme=light');
  const nav = page.getByRole('navigation', { name: '主な画面' });
  await nav.getByRole('button', { name: '記録', exact: true }).click();
  const choose = page.getByRole('dialog', { name: '何を記録しますか？' });
  await choose.getByText('その他の記録', { exact: true }).click();
  await choose.getByRole('button', { name: /^確認事項/ }).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByLabel('確認内容').fill('架空の確認テスト');
  const checked = dialog.getByLabel('確認済み');
  await checked.check();
  await expect(dialog.getByText(/回答が未入力のまま確認済み/)).toBeVisible();
  await expect(checked).toHaveAttribute('aria-describedby', /.+/);
  // 回答を入れると注意は消える。
  await dialog.getByLabel('回答').fill('架空の回答');
  await expect(dialog.getByText(/回答が未入力のまま確認済み/)).toHaveCount(0);
  await dialog.getByLabel('回答').fill('');
  await expect(dialog.getByText(/回答が未入力のまま確認済み/)).toBeVisible();
  // 口頭確認など意図した記録はそのまま保存できる。
  await dialog.getByRole('button', { name: '保存', exact: true }).click();
  await expect(dialog).toHaveCount(0);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)).toBe(true);
});

test('見送りで実額のある購入品は予算に計上されないことを保存前に注意する', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/?demo=1&theme=light');
  await page.getByRole('button', { name: /^購入・備品/ }).first().click();
  await expect(page.getByText('支出見込み ￥444,800')).toBeVisible();
  await page.getByRole('button', { name: /購入・備品に追加/ }).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByLabel('商品名', { exact: true }).fill('架空の見送りテスト');
  const status = dialog.getByLabel('購入状況', { exact: true });
  await status.selectOption('見送り');
  await dialog.getByLabel('実額（品目合計・円）').fill('30000');
  await expect(dialog.getByText(/「見送り」のため、実額 30,000円は予算・合計に入りません/)).toBeVisible();
  await expect(status).toHaveAttribute('aria-describedby', /.+/);
  // 購入済みの状況へ変えると注意は消える。
  await status.selectOption('受取済み');
  await expect(dialog.getByText(/「見送り」のため、実額 30,000円は予算・合計に入りません/)).toHaveCount(0);
  await status.selectOption('見送り');
  await expect(dialog.getByText(/「見送り」のため、実額 30,000円は予算・合計に入りません/)).toBeVisible();
  // 返金済みなど意図した対象外記録はそのまま保存でき、予算は増えない。
  await dialog.getByRole('button', { name: '保存', exact: true }).click();
  await expect(dialog).toHaveCount(0);
  await expect(page.getByText('支出見込み ￥444,800')).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)).toBe(true);
});

test('購入状況のクイック変更で見送りにすると実額が計上されないことを結果に示す', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/?demo=1&theme=light');
  await page.getByRole('navigation', { name: '主な画面' }).getByRole('button', { name: '暮らし', exact: true }).click();
  await page.getByRole('region', { name: '暮らしのメニュー' }).getByRole('button', { name: '購入・備品', exact: true }).click();
  await expect(page.getByText('￥52,000').first()).toBeVisible();
  const card = page.locator('article').filter({ hasText: '架空の洗濯機' }).first();
  await card.locator('summary').click();
  await card.locator('select[aria-label$="の購入状況"]').selectOption({ label: '見送り' });
  const receipt = page.getByRole('region', { name: '購入状態の変更結果' });
  await expect(receipt).toContainText('実額 52,000円は購入予算・実額合計に計上されません');
  await receipt.getByRole('button', { name: '変更を取り消す' }).click();
  await expect(page.getByText('「架空の洗濯機」の変更を取り消しました。')).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)).toBe(true);
});

test('電話番号もURLもない連絡先を確認済みにすると保存前に注意が出るが保存は妨げない', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 844 });
  await page.goto('/?demo=1&theme=dark');
  const nav = page.getByRole('navigation', { name: '主な画面' });
  await nav.getByRole('button', { name: '暮らし', exact: true }).click();
  await page.getByRole('region', { name: '暮らしのメニュー' }).getByRole('button', { name: /連絡先/ }).first().click();
  await page.getByRole('button', { name: /連絡先に追加/ }).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByLabel('連絡先名').fill('架空の管理会社');
  const checked = dialog.getByLabel('確認済み');
  await checked.check();
  await expect(dialog.getByText(/電話番号もURLも未入力のまま確認済み/)).toBeVisible();
  await expect(checked).toHaveAttribute('aria-describedby', /.+/);
  // 電話番号を入れると注意は消える。
  await dialog.getByLabel('電話番号').fill('03-0000-0000');
  await expect(dialog.getByText(/電話番号もURLも未入力のまま確認済み/)).toHaveCount(0);
  // 消してそのまま保存もできる。
  await dialog.getByLabel('電話番号').fill('');
  await expect(dialog.getByText(/電話番号もURLも未入力のまま確認済み/)).toBeVisible();
  await dialog.getByRole('button', { name: '保存', exact: true }).click();
  await expect(dialog).toHaveCount(0);
  await expect(page.getByText('架空の管理会社')).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)).toBe(true);
});

test('固定費の金額と集計区分が片方だけだと集計に入らない注意が出るが保存は妨げない', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/?demo=1&theme=light');
  const nav = page.getByRole('navigation', { name: '主な画面' });
  await nav.getByRole('button', { name: '暮らし', exact: true }).click();
  await page.getByRole('region', { name: '暮らしのメニュー' }).getByRole('button', { name: /固定費/ }).first().click();
  await page.getByRole('button', { name: /固定費の見積もりに追加/ }).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByLabel('項目名').fill('架空の電気代');
  const basis = dialog.getByLabel('固定費の集計区分');
  await basis.selectOption({ label: '月額固定費（確定）' });
  await expect(dialog.getByText(/金額が未入力のため、この固定費は月額・年額の集計に入りません/)).toBeVisible();
  await expect(basis).toHaveAttribute('aria-describedby', /.+/);
  // 金額を入れると注意は消え、区分を外すと逆向きの注意に変わる。
  await dialog.getByLabel('金額（円）').fill('8000');
  await expect(dialog.getByText(/集計に入りません/)).toHaveCount(0);
  await basis.selectOption({ label: '未設定' });
  await expect(dialog.getByText(/集計区分が未設定のため、この固定費は月額・年額の集計に入りません/)).toBeVisible();
  await dialog.getByRole('button', { name: '保存', exact: true }).click();
  await expect(dialog).toHaveCount(0);
  await expect(page.getByRole('button', { name: '架空の電気代', exact: true })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)).toBe(true);
});

test('単位のない数字だけの採寸結果は保存前に注意するが保存は妨げない', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/?demo=1&theme=light');
  await page.getByRole('navigation', { name: '主な画面' }).getByRole('button', { name: '暮らし', exact: true }).click();
  await page.getByRole('region', { name: '暮らしのメニュー' }).getByRole('button', { name: /住まい/ }).first().click();
  await page.getByRole('button', { name: /採寸結果を見る/ }).click();
  await page.getByRole('button', { name: /採寸に追加/ }).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByLabel('採寸箇所').fill('架空の棚');
  await dialog.getByLabel('採寸結果').fill('80');
  await expect(dialog.getByText(/採寸結果が数字だけ（80）で単位が未入力です/)).toBeVisible();
  const unit = dialog.getByLabel('単位', { exact: true });
  await expect(unit).toHaveAttribute('aria-describedby', /.+/);
  // 単位を入れると消え、消してそのまま保存もできる。
  await unit.fill('cm');
  await expect(dialog.getByText(/単位が未入力です/)).toHaveCount(0);
  await unit.fill('');
  await expect(dialog.getByText(/単位が未入力です/)).toBeVisible();
  await dialog.getByRole('button', { name: '保存', exact: true }).click();
  await expect(dialog).toHaveCount(0);
  await expect(page.getByText('架空の棚')).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)).toBe(true);
});

test('検討中のまま実額を入れると保存前に注意するが保存は妨げない', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/?demo=1&theme=light');
  await page.getByRole('navigation', { name: '主な画面' }).getByRole('button', { name: '暮らし', exact: true }).click();
  await page.getByRole('region', { name: '暮らしのメニュー' }).getByRole('button', { name: '購入・備品', exact: true }).click();
  await page.getByRole('button', { name: /購入・備品に追加/ }).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByLabel('商品名', { exact: true }).fill('架空の実額検討品');
  const status = dialog.getByLabel('購入状況', { exact: true });
  await expect(status).toHaveValue('検討中');
  await dialog.getByLabel('実額（品目合計・円）').fill('12000');
  await expect(dialog.getByText(/「検討中」で実額 12,000円/)).toBeVisible();
  await expect(status).toHaveAttribute('aria-describedby', /.+/);
  // 注文済みに変えると消え、検討中に戻してそのまま保存もできる。
  await status.selectOption('注文済み');
  await expect(dialog.getByText(/検討中」で実額/)).toHaveCount(0);
  await status.selectOption('検討中');
  await expect(dialog.getByText(/「検討中」で実額 12,000円/)).toBeVisible();
  await dialog.getByRole('button', { name: '保存', exact: true }).click();
  await expect(dialog).toHaveCount(0);
  await page.getByLabel(/検索/).first().fill('実額検討品');
  await expect(page.getByRole('button', { name: '架空の実額検討品', exact: true })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)).toBe(true);
});

test('搬入判定が要調整のまま確認済みにすると保存前に注意するが保存は妨げない', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 844 });
  await page.goto('/?demo=1&theme=dark');
  await page.getByRole('navigation', { name: '主な画面' }).getByRole('button', { name: '暮らし', exact: true }).click();
  await page.getByRole('region', { name: '暮らしのメニュー' }).getByRole('button', { name: /住まい/ }).first().click();
  await page.getByRole('button', { name: /採寸結果を見る/ }).click();
  await page.getByRole('button', { name: /採寸に追加/ }).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByLabel('採寸箇所').fill('架空の要調整棚');
  await dialog.getByLabel('採寸結果').fill('幅80cm');
  await dialog.getByLabel('搬入判定').selectOption('要調整');
  const checked = dialog.getByLabel('確認済み');
  await checked.check();
  await expect(dialog.getByText(/搬入判定が「要調整」のまま確認済みになっています/)).toBeVisible();
  await expect(checked).toHaveAttribute('aria-describedby', /.+/);
  // 判定を搬入可に変えると消え、要調整に戻してそのまま保存もできる。
  await dialog.getByLabel('搬入判定').selectOption('搬入可');
  await expect(dialog.getByText(/まま確認済みになっています/)).toHaveCount(0);
  await dialog.getByLabel('搬入判定').selectOption('要調整');
  await expect(dialog.getByText(/搬入判定が「要調整」のまま確認済みになっています/)).toBeVisible();
  await dialog.getByRole('button', { name: '保存', exact: true }).click();
  await expect(dialog).toHaveCount(0);
  await expect(page.getByText('架空の要調整棚')).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)).toBe(true);
});

test('搬入判定が未設定のまま確認済みにすると保存前に注意するが保存は妨げない', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/?demo=1&theme=light');
  await page.getByRole('navigation', { name: '主な画面' }).getByRole('button', { name: '暮らし', exact: true }).click();
  await page.getByRole('region', { name: '暮らしのメニュー' }).getByRole('button', { name: /住まい/ }).first().click();
  await page.getByRole('button', { name: /採寸結果を見る/ }).click();
  await page.getByRole('button', { name: /採寸に追加/ }).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByLabel('採寸箇所').fill('架空の判定なし棚');
  await dialog.getByLabel('採寸結果').fill('幅80cm');
  const checked = dialog.getByLabel('確認済み');
  await checked.check();
  await expect(dialog.getByText(/搬入判定が未設定のまま確認済みになっています/)).toBeVisible();
  await expect(checked).toHaveAttribute('aria-describedby', /.+/);
  // 判定を選ぶと消え、未設定に戻してそのまま保存もできる。
  await dialog.getByLabel('搬入判定').selectOption('搬入可');
  await expect(dialog.getByText(/搬入判定が未設定のまま/)).toHaveCount(0);
  await dialog.getByLabel('搬入判定').selectOption('');
  await expect(dialog.getByText(/搬入判定が未設定のまま確認済みになっています/)).toBeVisible();
  await dialog.getByRole('button', { name: '保存', exact: true }).click();
  await expect(dialog).toHaveCount(0);
  await expect(page.getByText('架空の判定なし棚')).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)).toBe(true);
});

test('回答を入力したのに未確認の確認事項は保存前に注意するが保存は妨げない', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 844 });
  await page.goto('/?demo=1&theme=dark');
  const nav = page.getByRole('navigation', { name: '主な画面' });
  await nav.getByRole('button', { name: '記録', exact: true }).click();
  const choose = page.getByRole('dialog', { name: '何を記録しますか？' });
  await choose.getByText('その他の記録', { exact: true }).click();
  await choose.getByRole('button', { name: /^確認事項/ }).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByLabel('確認内容').fill('架空の回答済み確認');
  await dialog.getByLabel('回答').fill('架空の回答あり');
  const checked = dialog.getByLabel('確認済み');
  await expect(dialog.getByText(/回答を入力していますが確認済みになっていません/)).toBeVisible();
  await expect(checked).toHaveAttribute('aria-describedby', /.+/);
  // 確認済みにすると消え、外してそのまま保存もできる。
  await checked.check();
  await expect(dialog.getByText(/確認済みになっていません/)).toHaveCount(0);
  await checked.uncheck();
  await expect(dialog.getByText(/回答を入力していますが確認済みになっていません/)).toBeVisible();
  await dialog.getByRole('button', { name: '保存', exact: true }).click();
  await expect(dialog).toHaveCount(0);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)).toBe(true);
});

test('搬入可なのに未確認の採寸は保存前に注意するが保存は妨げない', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 844 });
  await page.goto('/?demo=1&theme=dark');
  await page.getByRole('navigation', { name: '主な画面' }).getByRole('button', { name: '暮らし', exact: true }).click();
  await page.getByRole('region', { name: '暮らしのメニュー' }).getByRole('button', { name: /住まい/ }).first().click();
  await page.getByRole('button', { name: /採寸結果を見る/ }).click();
  await page.getByRole('button', { name: /採寸に追加/ }).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByLabel('採寸箇所').fill('架空の判定済み棚');
  await dialog.getByLabel('採寸結果').fill('幅80cm');
  await dialog.getByLabel('搬入判定').selectOption('搬入可');
  const checked = dialog.getByLabel('確認済み');
  await expect(dialog.getByText(/搬入判定が「搬入可」になっていますが確認済みになっていません/)).toBeVisible();
  await expect(checked).toHaveAttribute('aria-describedby', /.+/);
  // 確認済みにすると消え、外してそのまま保存もできる。
  await checked.check();
  await expect(dialog.getByText(/確認済みになっていません/)).toHaveCount(0);
  await checked.uncheck();
  await expect(dialog.getByText(/搬入判定が「搬入可」になっていますが確認済みになっていません/)).toBeVisible();
  await dialog.getByRole('button', { name: '保存', exact: true }).click();
  await expect(dialog).toHaveCount(0);
  await expect(page.getByText('架空の判定済み棚')).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)).toBe(true);
});

test('固定費を0円で集計区分付きにすると無料に見える注意が出るが保存は妨げない', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 844 });
  await page.goto('/?demo=1&theme=dark');
  const nav = page.getByRole('navigation', { name: '主な画面' });
  await nav.getByRole('button', { name: '暮らし', exact: true }).click();
  await page.getByRole('region', { name: '暮らしのメニュー' }).getByRole('button', { name: /固定費/ }).first().click();
  await page.getByRole('button', { name: /固定費の見積もりに追加/ }).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByLabel('項目名').fill('架空のガス代');
  const basis = dialog.getByLabel('固定費の集計区分');
  await basis.selectOption({ label: '月額固定費（確定）' });
  await dialog.getByLabel('金額（円）').fill('0');
  await expect(dialog.getByText(/金額が0円のまま集計区分を選んでいます/)).toBeVisible();
  await expect(basis).toHaveAttribute('aria-describedby', /.+/);
  // 金額を入れると消え、0円に戻してそのまま保存もできる。
  await dialog.getByLabel('金額（円）').fill('6000');
  await expect(dialog.getByText(/金額が0円のまま/)).toHaveCount(0);
  await dialog.getByLabel('金額（円）').fill('0');
  await expect(dialog.getByText(/金額が0円のまま集計区分を選んでいます/)).toBeVisible();
  await dialog.getByRole('button', { name: '保存', exact: true }).click();
  await expect(dialog).toHaveCount(0);
  await expect(page.getByRole('button', { name: '架空のガス代', exact: true })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)).toBe(true);
});

test('注文・受取済みで実額があるのに購入対象外だと計上されない注意が出るが保存は妨げない', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/?demo=1&theme=light');
  const nav = page.getByRole('navigation', { name: '主な画面' });
  await nav.getByRole('button', { name: '暮らし', exact: true }).click();
  await page.getByRole('region', { name: '暮らしのメニュー' }).getByRole('button', { name: '購入・備品', exact: true }).click();
  await page.getByRole('button', { name: /購入・備品に追加/ }).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByLabel('商品名', { exact: true }).fill('架空の注文品');
  await dialog.getByLabel('購入状況', { exact: true }).selectOption({ label: '受取済み' });
  await dialog.getByLabel('実額（品目合計・円）').fill('12000');
  await dialog.locator('summary').filter({ hasText: '詳細設定' }).click();
  const planned = dialog.getByLabel('今回の購入に含める');
  await expect(dialog.getByText(/実額 12,000円は予算・合計に入りません/)).toHaveCount(0);
  await planned.uncheck();
  await expect(dialog.getByText(/「今回の購入に含める」がオフのため、実額 12,000円は予算・合計に入りません/)).toBeVisible();
  await expect(planned).toHaveAttribute('aria-describedby', /.+/);
  // 購入対象に戻すと消え、外したままそのまま保存もできる。
  await planned.check();
  await expect(dialog.getByText(/実額 12,000円は予算・合計に入りません/)).toHaveCount(0);
  await planned.uncheck();
  await expect(dialog.getByText(/実額 12,000円は予算・合計に入りません/)).toBeVisible();
  await dialog.getByRole('button', { name: '保存', exact: true }).click();
  await expect(dialog).toHaveCount(0);
  await expect(page.getByText('架空の注文品')).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)).toBe(true);
});

test('所有しているのに見送りの購入品は表示が矛盾する注意が出るが保存は妨げない', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/?demo=1&theme=light');
  const nav = page.getByRole('navigation', { name: '主な画面' });
  await nav.getByRole('button', { name: '暮らし', exact: true }).click();
  await page.getByRole('region', { name: '暮らしのメニュー' }).getByRole('button', { name: '購入・備品', exact: true }).click();
  await page.getByRole('button', { name: /購入・備品に追加/ }).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByLabel('商品名', { exact: true }).fill('架空の所有品');
  const status = dialog.getByLabel('購入状況', { exact: true });
  await status.selectOption({ label: '見送り' });
  await dialog.locator('summary').filter({ hasText: '詳細設定' }).click();
  await expect(dialog.getByText(/所有している.*見送り/)).toHaveCount(0);
  await dialog.getByLabel('所有している').check();
  await expect(dialog.getByText(/「所有している」がオンですが、状況が「見送り」/)).toBeVisible();
  await expect(status).toHaveAttribute('aria-describedby', /.+/);
  // 購入状況を所有に変えると消え、見送りのままそのまま保存もできる。
  await status.selectOption({ label: '所有' });
  await expect(dialog.getByText(/「所有している」がオンですが/)).toHaveCount(0);
  await status.selectOption({ label: '見送り' });
  await expect(dialog.getByText(/「所有している」がオンですが、状況が「見送り」/)).toBeVisible();
  await dialog.getByRole('button', { name: '保存', exact: true }).click();
  await expect(dialog).toHaveCount(0);
  await expect(page.getByText('架空の所有品')).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)).toBe(true);
});

test('金額があるのに集計対象外の固定費は集計に入らない注意が出るが保存は妨げない', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 844 });
  await page.goto('/?demo=1&theme=dark');
  const nav = page.getByRole('navigation', { name: '主な画面' });
  await nav.getByRole('button', { name: '暮らし', exact: true }).click();
  await page.getByRole('region', { name: '暮らしのメニュー' }).getByRole('button', { name: /固定費/ }).first().click();
  await page.getByRole('button', { name: /固定費の見積もりに追加/ }).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByLabel('項目名').fill('架空の通信費');
  await dialog.getByLabel('金額（円）').fill('8000');
  const basis = dialog.getByLabel('固定費の集計区分');
  await expect(dialog.getByText(/集計区分が「集計対象外」/)).toHaveCount(0);
  await basis.selectOption({ label: '集計対象外' });
  await expect(dialog.getByText(/金額 8,000円を入力していますが、集計区分が「集計対象外」のため、月額・年額の集計に入りません/)).toBeVisible();
  await expect(basis).toHaveAttribute('aria-describedby', /.+/);
  // 集計区分を月額に変えると消え、集計対象外のままそのまま保存もできる。
  await basis.selectOption({ label: '月額固定費（確定）' });
  await expect(dialog.getByText(/集計区分が「集計対象外」/)).toHaveCount(0);
  await basis.selectOption({ label: '集計対象外' });
  await expect(dialog.getByText(/金額 8,000円を入力していますが、集計区分が「集計対象外」/)).toBeVisible();
  await dialog.getByRole('button', { name: '保存', exact: true }).click();
  await expect(dialog).toHaveCount(0);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)).toBe(true);
});

test('仮予算0円・受取済み実額0円は金額未入力から外れる注意が出るが保存は妨げない', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/?demo=1&theme=light');
  const nav = page.getByRole('navigation', { name: '主な画面' });
  await nav.getByRole('button', { name: '暮らし', exact: true }).click();
  await page.getByRole('region', { name: '暮らしのメニュー' }).getByRole('button', { name: '購入・備品', exact: true }).click();
  await page.getByRole('button', { name: /購入・備品に追加/ }).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByLabel('商品名', { exact: true }).fill('架空の無料品');
  const estimate = dialog.getByLabel('仮予算（品目合計・円）');
  await estimate.fill('0');
  const estimateNotice = dialog.getByText(/仮予算0円は未入力と区別されます/);
  await expect(estimateNotice).toBeVisible();
  await expect(estimate).toHaveAttribute('aria-describedby', await estimateNotice.getAttribute('id'));
  // 空欄に戻すと消える。受取済みで実額0円も同様に注意する。
  await estimate.fill('');
  await expect(estimateNotice).toHaveCount(0);
  await dialog.getByLabel('購入状況', { exact: true }).selectOption({ label: '受取済み' });
  const actual = dialog.getByLabel('実額（品目合計・円）');
  await actual.fill('0');
  const actualNotice = dialog.getByText(/実額0円として確定します/);
  await expect(actualNotice).toBeVisible();
  await expect(actual).toHaveAttribute('aria-describedby', await actualNotice.getAttribute('id'));
  await actual.fill('5000');
  await expect(actualNotice).toHaveCount(0);
  await actual.fill('0');
  await expect(actualNotice).toBeVisible();
  await dialog.getByRole('button', { name: '保存', exact: true }).click();
  await expect(dialog).toHaveCount(0);
  await expect(page.getByText('架空の無料品')).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)).toBe(true);
});

test('開けないURLは保存前に欄の直下で注意し、直すと消える', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 844 });
  await page.goto('/?demo=1&theme=dark');
  const nav = page.getByRole('navigation', { name: '主な画面' });
  await nav.getByRole('button', { name: '暮らし', exact: true }).click();
  await page.getByRole('region', { name: '暮らしのメニュー' }).getByRole('button', { name: '連絡先', exact: true }).click();
  await page.getByRole('button', { name: /連絡先に追加/ }).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByLabel('連絡先名').fill('架空の窓口URL');
  const url = dialog.getByLabel('URL', { exact: true });
  await url.fill('www.example.com');
  const notice = dialog.getByText(/このURLはリンクとして開けません/);
  await expect(notice).toBeVisible();
  await expect(url).toHaveAttribute('aria-describedby', await notice.getAttribute('id'));
  await url.fill('https://example.com');
  await expect(notice).toHaveCount(0);
  await expect(dialog.getByRole('link', { name: /リンクを開く/ })).toBeVisible();
  await url.fill('www.example.com');
  await expect(notice).toBeVisible();
  await dialog.getByRole('button', { name: '保存', exact: true }).click();
  await expect(dialog).toBeVisible();
  await url.fill('https://example.com');
  await dialog.getByRole('button', { name: '保存', exact: true }).click();
  await expect(dialog).toHaveCount(0);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)).toBe(true);
});

test('購入状況が所有なのに購入対象のままの購入品は予算と未購入件数に入る注意が出るが保存は妨げない', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/?demo=1&theme=light');
  const nav = page.getByRole('navigation', { name: '主な画面' });
  await nav.getByRole('button', { name: '暮らし', exact: true }).click();
  await page.getByRole('region', { name: '暮らしのメニュー' }).getByRole('button', { name: '購入・備品', exact: true }).click();
  await page.getByRole('button', { name: /購入・備品に追加/ }).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByLabel('商品名', { exact: true }).fill('架空の既所有品');
  await dialog.getByLabel('仮予算（品目合計・円）').fill('50000');
  const planned = dialog.getByLabel('今回の購入に含める');
  await expect(planned).toBeChecked();
  const status = dialog.getByLabel('購入状況', { exact: true });
  await status.selectOption({ label: '所有' });
  await expect(planned).not.toBeChecked();
  const notice = dialog.getByText(/「所有」で「今回の購入に含める」がオンのため/);
  await expect(notice).toHaveCount(0);
  await dialog.locator('summary').filter({ hasText: '詳細設定' }).click();
  await planned.check();
  await expect(notice).toBeVisible();
  await expect(planned).toHaveAttribute('aria-describedby', await notice.getAttribute('id'));
  await planned.uncheck();
  await expect(notice).toHaveCount(0);
  await planned.check();
  await expect(notice).toBeVisible();
  await dialog.getByRole('button', { name: '保存', exact: true }).click();
  await expect(dialog).toHaveCount(0);
  await expect(page.getByText('架空の既所有品')).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)).toBe(true);
});

test('完了チェックだけ付けた検討中の購入品は未購入の件数に残る注意が出るが保存は妨げない', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 844 });
  await page.goto('/?demo=1&theme=dark');
  const nav = page.getByRole('navigation', { name: '主な画面' });
  await nav.getByRole('button', { name: '暮らし', exact: true }).click();
  await page.getByRole('region', { name: '暮らしのメニュー' }).getByRole('button', { name: '購入・備品', exact: true }).click();
  await page.getByRole('button', { name: /購入・備品に追加/ }).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByLabel('商品名', { exact: true }).fill('架空の完了品');
  await dialog.locator('summary').filter({ hasText: '詳細設定' }).click();
  const completed = dialog.getByLabel('完了', { exact: true });
  await completed.check();
  const notice = dialog.getByText(/「完了」は確認作業のみです。状況は「検討中」のまま残ります/);
  await expect(notice).toBeVisible();
  await expect(completed).toHaveAttribute('aria-describedby', await notice.getAttribute('id'));
  // 受取済みに変えると消え、検討中に戻してそのまま保存もできる。
  const status = dialog.getByLabel('購入状況', { exact: true });
  await status.selectOption({ label: '受取済み' });
  await expect(notice).toHaveCount(0);
  await status.selectOption({ label: '検討中' });
  await expect(notice).toBeVisible();
  await dialog.getByRole('button', { name: '保存', exact: true }).click();
  await expect(dialog).toHaveCount(0);
  await expect(page.getByText('架空の完了品')).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)).toBe(true);
});

test('所有チェックだけ付けた検討中の購入品は未購入件数に入る注意が出るが保存は妨げない', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/?demo=1&theme=light');
  const nav = page.getByRole('navigation', { name: '主な画面' });
  await nav.getByRole('button', { name: '暮らし', exact: true }).click();
  await page.getByRole('region', { name: '暮らしのメニュー' }).getByRole('button', { name: '購入・備品', exact: true }).click();
  await page.getByRole('button', { name: /購入・備品に追加/ }).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByLabel('商品名', { exact: true }).fill('架空の所有チェック品');
  await dialog.getByLabel('仮予算（品目合計・円）').fill('30000');
  const planned = dialog.getByLabel('今回の購入に含める');
  await expect(planned).toBeChecked();
  const owned = dialog.getByLabel('所有している', { exact: true });
  await dialog.locator('summary').filter({ hasText: '詳細設定' }).click();
  await owned.check();
  await expect(planned).not.toBeChecked();
  const notice = dialog.getByText(/「所有している」がオンですが、購入対象のため予算・未購入件数に入ります/);
  await expect(notice).toHaveCount(0);
  await planned.check();
  await expect(notice).toBeVisible();
  await expect(owned).toHaveAttribute('aria-describedby', await notice.getAttribute('id'));
  await planned.uncheck();
  await expect(notice).toHaveCount(0);
  await planned.check();
  await expect(notice).toBeVisible();
  await dialog.getByRole('button', { name: '保存', exact: true }).click();
  await expect(dialog).toHaveCount(0);
  await expect(page.getByText('架空の所有チェック品')).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)).toBe(true);
});

test('注文済みで購入対象外・実額未入力の購入品は受取待ち件数から外れる注意が出るが保存は妨げない', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/?demo=1&theme=light');
  const nav = page.getByRole('navigation', { name: '主な画面' });
  await nav.getByRole('button', { name: '暮らし', exact: true }).click();
  await page.getByRole('region', { name: '暮らしのメニュー' }).getByRole('button', { name: '購入・備品', exact: true }).click();
  await page.getByRole('button', { name: /購入・備品に追加/ }).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByLabel('商品名', { exact: true }).fill('架空の注文済み対象外品');
  await dialog.getByLabel('購入状況', { exact: true }).selectOption({ label: '注文済み' });
  const planned = dialog.getByLabel('今回の購入に含める');
  await dialog.locator('summary').filter({ hasText: '詳細設定' }).click();
  await planned.uncheck();
  const notice = dialog.getByText(/「今回の購入に含める」がオフのため、受取待ち・実額未入力の件数に入りません/);
  await expect(notice).toBeVisible();
  await expect(planned).toHaveAttribute('aria-describedby', await notice.getAttribute('id'));
  // 購入対象に戻すと消え、外し直してそのまま保存もできる。
  await planned.check();
  await expect(notice).toHaveCount(0);
  await planned.uncheck();
  await expect(notice).toBeVisible();
  await dialog.getByRole('button', { name: '保存', exact: true }).click();
  await expect(dialog).toHaveCount(0);
  await expect(page.getByText('架空の注文済み対象外品')).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)).toBe(true);
});

test('購入対象のままほしい物候補にすると保存前に注意が出て保存時エラーも先に分かる', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/?demo=1&theme=light');
  const nav = page.getByRole('navigation', { name: '主な画面' });
  await nav.getByRole('button', { name: '暮らし', exact: true }).click();
  await page.getByRole('region', { name: '暮らしのメニュー' }).getByRole('button', { name: '購入・備品', exact: true }).click();
  await page.getByRole('button', { name: /購入・備品に追加/ }).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByLabel('商品名', { exact: true }).fill('架空のほしい物候補品');
  const planned = dialog.getByLabel('今回の購入に含める');
  await expect(planned).toBeChecked();
  await dialog.locator('summary').filter({ hasText: '詳細設定' }).click();
  const wish = dialog.getByLabel('ほしい物候補', { exact: true });
  await wish.check();
  const notice = dialog.getByText(/ほしい物にするには購入対象を外し/);
  await expect(notice).toBeVisible();
  await expect(wish).toHaveAttribute('aria-describedby', await notice.getAttribute('id'));
  // 購入対象を外すと消え、オンに戻すと注意どおり保存できない。
  await planned.uncheck();
  await expect(notice).toHaveCount(0);
  await planned.check();
  await expect(notice).toBeVisible();
  await dialog.getByRole('button', { name: '保存', exact: true }).click();
  await expect(dialog).toBeVisible();
  await planned.uncheck();
  await dialog.getByRole('button', { name: '保存', exact: true }).click();
  await expect(dialog).toHaveCount(0);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)).toBe(true);
});

test('見送りで購入対象のままの仮予算は予算と未購入件数に入らない注意が出るが保存は妨げない', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 844 });
  await page.goto('/?demo=1&theme=dark');
  const nav = page.getByRole('navigation', { name: '主な画面' });
  await nav.getByRole('button', { name: '暮らし', exact: true }).click();
  await page.getByRole('region', { name: '暮らしのメニュー' }).getByRole('button', { name: '購入・備品', exact: true }).click();
  await page.getByRole('button', { name: /購入・備品に追加/ }).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByLabel('商品名', { exact: true }).fill('架空の見送り品');
  await dialog.getByLabel('仮予算（品目合計・円）').fill('40000');
  await expect(dialog.getByLabel('今回の購入に含める')).toBeChecked();
  const status = dialog.getByLabel('購入状況', { exact: true });
  await status.selectOption({ label: '見送り' });
  await expect(dialog.getByLabel('今回の購入に含める')).not.toBeChecked();
  const notice = dialog.getByText(/「見送り」のため、仮予算 40,000円は予算・未購入件数に入りません/);
  await expect(notice).toHaveCount(0);
  await dialog.locator('summary').filter({ hasText: '詳細設定' }).click();
  await dialog.getByLabel('今回の購入に含める').check();
  await expect(notice).toBeVisible();
  await expect(status).toHaveAttribute('aria-describedby', await notice.getAttribute('id'));
  await status.selectOption({ label: '検討中' });
  await expect(notice).toHaveCount(0);
  await status.selectOption({ label: '見送り' });
  await expect(dialog.getByLabel('今回の購入に含める')).not.toBeChecked();
  await dialog.getByRole('button', { name: '保存', exact: true }).click();
  await expect(dialog).toHaveCount(0);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)).toBe(true);
});

test('電話番号を入力したのに未確認の連絡先は保存前に注意するが保存は妨げない', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/?demo=1&theme=light');
  const nav = page.getByRole('navigation', { name: '主な画面' });
  await nav.getByRole('button', { name: '暮らし', exact: true }).click();
  await page.getByRole('region', { name: '暮らしのメニュー' }).getByRole('button', { name: '連絡先', exact: true }).click();
  await page.getByRole('button', { name: '＋ 連絡先に追加' }).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByLabel('連絡先名').fill('架空の確認窓口');
  await dialog.getByLabel('電話番号').fill('03-1234-5678');
  const notice = dialog.getByText(/電話番号またはURLを入力していますが確認済みになっていません/);
  await expect(notice).toBeVisible();
  const checked = dialog.getByLabel('確認済み', { exact: true });
  await expect(checked).toHaveAttribute('aria-describedby', await notice.getAttribute('id'));
  // 確認済みにすると消え、外してそのまま保存もできる。
  await checked.check();
  await expect(notice).toHaveCount(0);
  await checked.uncheck();
  await expect(notice).toBeVisible();
  await dialog.getByRole('button', { name: '保存', exact: true }).click();
  await expect(dialog).toHaveCount(0);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)).toBe(true);
});

test('注文済みで受取方法が未入力の購入品は保存前に注意するが保存は妨げない', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 844 });
  await page.goto('/?demo=1&theme=dark');
  const nav = page.getByRole('navigation', { name: '主な画面' });
  await nav.getByRole('button', { name: '暮らし', exact: true }).click();
  await page.getByRole('region', { name: '暮らしのメニュー' }).getByRole('button', { name: '購入・備品', exact: true }).click();
  await page.getByRole('button', { name: /購入・備品に追加/ }).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByLabel('商品名', { exact: true }).fill('架空の注文済み品');
  const status = dialog.getByLabel('購入状況', { exact: true });
  await status.selectOption({ label: '注文済み' });
  const notice = dialog.getByText(/「注文済み」ですが受取方法が未入力です/);
  await expect(notice).toBeVisible();
  await expect(status).toHaveAttribute('aria-describedby', await notice.getAttribute('id'));
  // 受取方法を入力すると消え、消してそのまま保存もできる。
  await dialog.getByText('購入時期・配送・担当', { exact: true }).click();
  await dialog.getByLabel('受取方法', { exact: true }).fill('配送');
  await expect(notice).toHaveCount(0);
  await dialog.getByLabel('受取方法', { exact: true }).fill('');
  await expect(notice).toBeVisible();
  await dialog.getByRole('button', { name: '保存', exact: true }).click();
  await expect(dialog).toHaveCount(0);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)).toBe(true);
});

test('実額が仮予算と10倍以上離れた購入品は保存前に注意するが保存は妨げない', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/?demo=1&theme=light');
  const nav = page.getByRole('navigation', { name: '主な画面' });
  await nav.getByRole('button', { name: '暮らし', exact: true }).click();
  await page.getByRole('region', { name: '暮らしのメニュー' }).getByRole('button', { name: '購入・備品', exact: true }).click();
  await page.getByRole('button', { name: /購入・備品に追加/ }).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByLabel('商品名', { exact: true }).fill('架空の桁違い品');
  await dialog.getByLabel('購入状況', { exact: true }).selectOption({ label: '注文済み' });
  await dialog.getByLabel('仮予算（品目合計・円）').fill('5000');
  const actual = dialog.getByLabel('実額（品目合計・円）');
  await actual.fill('50000');
  const notice = dialog.getByText(/実額 50,000円は仮予算 5,000円と10倍以上離れています/);
  await expect(notice).toBeVisible();
  await expect(actual).toHaveAttribute('aria-describedby', await notice.getAttribute('id'));
  // 近い金額に直すと消え、逆向きの桁違いでも出る。
  await actual.fill('5500');
  await expect(notice).toHaveCount(0);
  await dialog.getByLabel('仮予算（品目合計・円）').fill('50000');
  await actual.fill('5000');
  await expect(dialog.getByText(/実額 5,000円は仮予算 50,000円と10倍以上離れています/)).toBeVisible();
  await dialog.getByLabel('仮予算（品目合計・円）').fill('5000');
  await actual.fill('50000');
  await expect(notice).toBeVisible();
  await dialog.getByRole('button', { name: '保存', exact: true }).click();
  await expect(dialog).toHaveCount(0);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)).toBe(true);
});

test('検討中で購入対象を外した仮予算は予算と未購入件数に入らない注意が出るが保存は妨げない', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/?demo=1&theme=light');
  const nav = page.getByRole('navigation', { name: '主な画面' });
  await nav.getByRole('button', { name: '暮らし', exact: true }).click();
  await page.getByRole('region', { name: '暮らしのメニュー' }).getByRole('button', { name: '購入・備品', exact: true }).click();
  await page.getByRole('button', { name: /購入・備品に追加/ }).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByLabel('商品名', { exact: true }).fill('架空の対象外検討品');
  await dialog.getByLabel('仮予算（品目合計・円）').fill('40000');
  const planned = dialog.getByLabel('今回の購入に含める');
  await expect(planned).toBeChecked();
  await dialog.locator('summary').filter({ hasText: '詳細設定' }).click();
  await planned.uncheck();
  const notice = dialog.getByText(/「今回の購入に含める」がオフのため、40,000円は予算・未購入件数に入りません/);
  await expect(notice).toBeVisible();
  await expect(planned).toHaveAttribute('aria-describedby', await notice.getAttribute('id'));
  // 購入対象に戻すと消え、外してそのまま保存もできる。
  await planned.check();
  await expect(notice).toHaveCount(0);
  await planned.uncheck();
  await expect(notice).toBeVisible();
  await dialog.getByRole('button', { name: '保存', exact: true }).click();
  await expect(dialog).toHaveCount(0);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)).toBe(true);
});

test('採寸結果の単位と単位欄が食い違うと保存前に注意するが保存は妨げない', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 844 });
  await page.goto('/?demo=1&theme=dark');
  await page.getByRole('navigation', { name: '主な画面' }).getByRole('button', { name: '暮らし', exact: true }).click();
  await page.getByRole('region', { name: '暮らしのメニュー' }).getByRole('button', { name: /住まい/ }).first().click();
  await page.getByRole('button', { name: /採寸結果を見る/ }).click();
  await page.getByRole('button', { name: /採寸に追加/ }).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByLabel('採寸箇所').fill('架空の食い違い棚');
  await dialog.getByLabel('採寸結果').fill('幅80cm');
  const unit = dialog.getByLabel('単位', { exact: true });
  await unit.fill('mm');
  const notice = dialog.getByText(/採寸結果（幅80cm）の単位はcmですが、単位欄は「mm」です/);
  await expect(notice).toBeVisible();
  await expect(unit).toHaveAttribute('aria-describedby', await notice.getAttribute('id'));
  // 単位欄を合わせると消え、食い違ったまま保存もできる。
  await unit.fill('cm');
  await expect(notice).toHaveCount(0);
  await unit.fill('mm');
  await expect(notice).toBeVisible();
  await dialog.getByRole('button', { name: '保存', exact: true }).click();
  await expect(dialog).toHaveCount(0);
  await expect(page.getByText('架空の食い違い棚')).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)).toBe(true);
});

test('注文済み・受取済みで購入者が未入力だと保存前に注意するが保存は妨げない', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/?demo=1&theme=light');
  const nav = page.getByRole('navigation', { name: '主な画面' });
  await nav.getByRole('button', { name: '暮らし', exact: true }).click();
  await page.getByRole('region', { name: '暮らしのメニュー' }).getByRole('button', { name: '購入・備品', exact: true }).click();
  await page.getByRole('button', { name: /購入・備品に追加/ }).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByLabel('商品名', { exact: true }).fill('架空の購入者不明品');
  const status = dialog.getByLabel('購入状況', { exact: true });
  await status.selectOption({ label: '受取済み' });
  const notice = dialog.getByText(/「受取済み」ですが購入者が未入力です/);
  await expect(notice).toBeVisible();
  await expect(status).toHaveAttribute('aria-describedby', await notice.getAttribute('id'));
  // 購入者を入力すると消え、空に戻してそのまま保存もできる。
  await dialog.locator('summary').filter({ hasText: '購入時期・配送・担当' }).click();
  await dialog.getByLabel('購入者', { exact: true }).fill('あか');
  await expect(notice).toHaveCount(0);
  await dialog.getByLabel('購入者', { exact: true }).fill('');
  await expect(notice).toBeVisible();
  await dialog.getByRole('button', { name: '保存', exact: true }).click();
  await expect(dialog).toHaveCount(0);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)).toBe(true);
});
