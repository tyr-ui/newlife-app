import { test, expect } from '@playwright/test';

test('期限超過のToDoを一覧から明日へ移し、元に戻せる', async ({ page }) => {
  for (const width of [320, 390]) {
    await page.setViewportSize({ width, height: 844 });
    await page.goto('/?demo=1&theme=light');
    const nav = page.getByRole('navigation', { name: '主な画面' });
    await nav.getByRole('button', { name: 'ToDo', exact: true }).click();
    const snooze = page.getByRole('button', { name: '架空の手続き（期限超過）の期限を明日へ移す' });
    await expect(snooze).toBeVisible();
    // 将来の期限には先送りボタンを出さない。
    await expect(page.getByRole('button', { name: /架空の電気契約の期限を/ })).toHaveCount(0);
    await snooze.click();
    const notice = page.getByRole('region', { name: '直前の期限の先送り' });
    await expect(notice).toContainText('期限を');
    await expect(notice).toContainText('へ移しました');
    await expect(snooze).toHaveCount(0);
    await notice.getByRole('button', { name: '元に戻す' }).click();
    await expect(page.getByText('期限の先送りを取り消しました')).toBeVisible();
    await expect(page.getByRole('button', { name: '架空の手続き（期限超過）の期限を1週間後へ移す' })).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)).toBe(true);
  }
});

test('題名未入力は画面内メッセージで示し、入力欄へ戻す', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 844 });
  await page.goto('/?demo=1&theme=dark');
  const nav = page.getByRole('navigation', { name: '主な画面' });
  await nav.getByRole('button', { name: '暮らし', exact: true }).click();
  await page.getByRole('region', { name: '暮らしのメニュー' }).getByRole('button', { name: '連絡先', exact: true }).click();
  await page.getByRole('button', { name: '＋ 連絡先に追加' }).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByRole('button', { name: '保存', exact: true }).click();
  const alert = dialog.getByRole('alert').filter({ hasText: '連絡先名を入力してください。' });
  await expect(alert).toBeVisible();
  const name = dialog.getByLabel('連絡先名');
  await expect(name).toBeFocused();
  await expect(name).toHaveAttribute('aria-invalid', 'true');
  await name.fill('架空の窓口');
  await expect(alert).toHaveCount(0);
  // その他の検証エラーも画面内へ寄せて表示する。
  await dialog.getByLabel('URL').fill('ftp://example.com');
  await dialog.getByRole('button', { name: '保存', exact: true }).click();
  const urlAlert = dialog.getByRole('alert').filter({ hasText: 'URLは http://' });
  await expect(urlAlert).toBeVisible();
  const box = await urlAlert.boundingBox();
  expect(box.y).toBeGreaterThanOrEqual(0);
  expect(box.y + box.height).toBeLessThanOrEqual(844);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)).toBe(true);
});

test('金額の小数入力はブラウザの吹き出しでなく画面内メッセージで示す', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/?demo=1&theme=light');
  await page.getByRole('button', { name: /^購入・備品/ }).first().click();
  await page.getByRole('button', { name: /購入・備品に追加/ }).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByLabel('商品名', { exact: true }).fill('金額の検証テスト');
  const budget = dialog.getByLabel('仮予算（品目合計・円）');
  await budget.click();
  await page.keyboard.type('1.28');
  await dialog.getByRole('button', { name: '保存', exact: true }).click();
  const alert = dialog.getByRole('alert').filter({ hasText: '仮予算（品目合計・円）は0〜1,000,000,000の整数で入力してください。' });
  await expect(alert).toBeVisible();
  await expect(budget).toBeFocused();
  await expect(budget).toHaveAttribute('aria-invalid', 'true');
  await expect(dialog).toBeVisible();
  await budget.fill('12800');
  await expect(alert).toHaveCount(0);
  await dialog.getByRole('button', { name: '保存', exact: true }).click();
  await expect(dialog).toHaveCount(0);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)).toBe(true);
});

test('自由なToDoの追加題名は種類に合い、過去の期限は保存前に注意する', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.clock.setFixedTime(new Date('2026-12-23T03:00:00Z'));
  await page.goto('/?demo=1&theme=light');
  const nav = page.getByRole('navigation', { name: '主な画面' });
  await nav.getByRole('button', { name: 'ToDo', exact: true }).click();
  await page.locator('summary').filter({ hasText: '詳細追加' }).click();
  await page.getByRole('button', { name: '自由なToDo（詳細入力）を追加' }).click();
  const dialog = page.getByRole('dialog', { name: 'ToDoに追加' });
  await expect(dialog).toBeVisible();
  await dialog.getByLabel('ToDo名').fill('架空の病院予約');
  const due = dialog.getByLabel('固定の期限');
  await due.fill('2026-12-01');
  const notice = dialog.getByText(/期限（2026\/12\/01）は過去です/);
  await expect(notice).toBeVisible();
  await expect(due).toHaveAttribute('aria-describedby', await notice.getAttribute('id'));
  // 意図した過去期限は妨げず、そのまま保存できる。
  await dialog.getByRole('button', { name: '保存', exact: true }).click();
  await expect(dialog).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'ToDo 架空の病院予約 12/01 ›' })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)).toBe(true);
});

test('入居日を過去寄りに変えると相対期限の過去化を保存前に注意するが保存は妨げない', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/?demo=1&theme=light');
  await page.getByRole('button', { name: /設定/ }).first().click();
  await page.getByRole('button', { name: /入居日を設定・編集/ }).click();
  const dialog = page.getByRole('dialog', { name: 'ノート設定' });
  const moveDate = dialog.getByLabel('入居日', { exact: true });
  await moveDate.fill('2026-11-01');
  await dialog.getByLabel(/入居日が確定した/).check();
  const notice = dialog.getByText(/未完了の相対期限1件のうち1件は期限が過去（最古 2026\/10\/25）になり、期限超過として表示されます/);
  await expect(notice).toBeVisible();
  await expect(moveDate).toHaveAttribute('aria-describedby', await notice.getAttribute('id'));
  // 将来の日付へ直すと注意は消える。
  await moveDate.fill('2027-03-01');
  await expect(notice).toHaveCount(0);
  // 意図した過去寄りの日付はそのまま保存できる。
  await moveDate.fill('2026-11-01');
  await expect(notice).toBeVisible();
  await dialog.getByRole('button', { name: '保存', exact: true }).click();
  await expect(dialog).toHaveCount(0);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)).toBe(true);
});

test('数量0点の購入対象は予算計上を保存前に注意するが保存は妨げない', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/?demo=1&theme=light');
  await page.getByRole('button', { name: /^購入・備品/ }).first().click();
  await page.getByRole('button', { name: /購入・備品に追加/ }).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByLabel('商品名', { exact: true }).fill('架空の数量ゼロ品');
  const qty = dialog.getByLabel('数量', { exact: true });
  await qty.fill('0');
  await dialog.getByLabel('仮予算（品目合計・円）').fill('50000');
  await dialog.locator('summary').filter({ hasText: '詳細設定' }).click();
  await dialog.getByLabel(/今回の購入に含める/).check();
  const notice = dialog.getByText(/数量0点ですが金額（仮予算 50,000円）が予算に計上されます/);
  await expect(notice).toBeVisible();
  await expect(qty).toHaveAttribute('aria-describedby', await notice.getAttribute('id'));
  // 数量を直すと消え、購入対象外にしても消える。
  await qty.fill('1');
  await expect(notice).toHaveCount(0);
  await qty.fill('0');
  await expect(notice).toBeVisible();
  await dialog.getByLabel(/今回の購入に含める/).uncheck();
  await expect(notice).toHaveCount(0);
  await dialog.getByLabel(/今回の購入に含める/).check();
  await expect(notice).toBeVisible();
  await dialog.getByRole('button', { name: '保存', exact: true }).click();
  await expect(dialog).toHaveCount(0);
  await expect(page.getByText('￥494,800')).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)).toBe(true);
});

test('大幅に先のToDo期限は要対応から外れる注意が出るが保存は妨げない', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 844 });
  await page.clock.setFixedTime(new Date('2026-12-23T03:00:00Z'));
  await page.goto('/?demo=1&theme=dark');
  const nav = page.getByRole('navigation', { name: '主な画面' });
  await nav.getByRole('button', { name: 'ToDo', exact: true }).click();
  await page.locator('summary').filter({ hasText: '詳細追加' }).click();
  await page.getByRole('button', { name: '自由なToDo（詳細入力）を追加' }).click();
  const dialog = page.getByRole('dialog', { name: 'ToDoに追加' });
  await dialog.getByLabel('ToDo名').fill('架空の長期更新');
  const due = dialog.getByLabel('固定の期限');
  await due.fill('2036-12-23');
  const notice = dialog.getByText(/期限（2036\/12\/23）は約10年先です/);
  await expect(notice).toBeVisible();
  await expect(due).toHaveAttribute('aria-describedby', await notice.getAttribute('id'));
  // 近い期限へ直すと消え、長期のままそのまま保存もできる。
  await due.fill('2027-12-23');
  await expect(notice).toHaveCount(0);
  await due.fill('2036-12-23');
  await expect(notice).toBeVisible();
  await dialog.getByRole('button', { name: '保存', exact: true }).click();
  await expect(dialog).toHaveCount(0);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)).toBe(true);
});

test('入居日が大幅に先だと相対期限も先になる注意が出るが保存は妨げない', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 844 });
  await page.goto('/?demo=1&theme=dark');
  await page.getByRole('button', { name: /設定/ }).first().click();
  await page.getByRole('button', { name: /入居日を設定・編集/ }).click();
  const dialog = page.getByRole('dialog', { name: 'ノート設定' });
  const moveDate = dialog.getByLabel('入居日', { exact: true });
  await moveDate.fill('2037-01-16');
  const notice = dialog.getByText(/入居日（2037\/01\/16）は約10年先です/);
  await expect(notice).toBeVisible();
  await expect(moveDate).toHaveAttribute('aria-describedby', await notice.getAttribute('id'));
  await moveDate.fill('2027-01-16');
  await expect(notice).toHaveCount(0);
  await moveDate.fill('2037-01-16');
  await expect(notice).toBeVisible();
  await dialog.getByRole('button', { name: '保存', exact: true }).click();
  await expect(dialog).toHaveCount(0);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)).toBe(true);
});

test('認識できないタイムゾーンは入力中に注意が出て保存前に直せる', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 844 });
  await page.goto('/?demo=1&theme=dark');
  await page.getByRole('button', { name: /設定/ }).first().click();
  await page.getByRole('button', { name: /入居日を設定・編集/ }).click();
  const dialog = page.getByRole('dialog', { name: 'ノート設定' });
  const timezone = dialog.getByLabel('タイムゾーン', { exact: true });
  await timezone.fill('Asia/Tokio');
  const notice = dialog.getByText(/このタイムゾーンは認識できないため、このままでは保存できません/);
  await expect(notice).toBeVisible();
  await expect(timezone).toHaveAttribute('aria-describedby', await notice.getAttribute('id'));
  // 正しい表記へ直すと消える。
  await timezone.fill('Asia/Tokyo');
  await expect(notice).toHaveCount(0);
  await timezone.fill('Asia/Tokio');
  await expect(notice).toBeVisible();
  // 注意どおり保存はできず、直してから保存できる（既存の検証条件は不変）。
  await dialog.getByRole('button', { name: '保存', exact: true }).click();
  await expect(dialog).toBeVisible();
  await timezone.fill('Asia/Tokyo');
  await expect(notice).toHaveCount(0);
  await dialog.getByRole('button', { name: '保存', exact: true }).click();
  await expect(dialog).toHaveCount(0);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)).toBe(true);
});

test('対応中で担当が未入力のToDoは保存前に注意するが保存は妨げない', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 844 });
  await page.goto('/?demo=1&theme=dark');
  const nav = page.getByRole('navigation', { name: '主な画面' });
  await nav.getByRole('button', { name: 'ToDo', exact: true }).click();
  await page.locator('summary').filter({ hasText: '詳細追加' }).click();
  await page.getByRole('button', { name: '自由なToDo（詳細入力）を追加' }).click();
  const dialog = page.getByRole('dialog', { name: 'ToDoに追加' });
  await dialog.getByLabel('ToDo名').fill('架空の担当不明手続き');
  await dialog.getByLabel('状況', { exact: true }).selectOption({ label: '対応中' });
  const assignee = dialog.getByLabel('担当', { exact: true });
  const notice = dialog.getByText(/「対応中」ですが担当が未入力です/);
  await expect(notice).toBeVisible();
  await expect(assignee).toHaveAttribute('aria-describedby', await notice.getAttribute('id'));
  // 担当を入力すると消え、空に戻してそのまま保存もできる。
  await assignee.fill('あか');
  await expect(notice).toHaveCount(0);
  await assignee.fill('');
  await expect(notice).toBeVisible();
  await dialog.getByRole('button', { name: '保存', exact: true }).click();
  await expect(dialog).toHaveCount(0);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)).toBe(true);
});
