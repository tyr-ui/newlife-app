import { test, expect } from '@playwright/test';

test('完了の取り消し通知はフォーカス中は自動で消えず、離れると消える', async ({ page }) => {
  await page.clock.install();
  await page.setViewportSize({ width: 320, height: 844 });
  await page.goto('/?demo=1&theme=dark');
  await page.getByRole('navigation', { name: '主な画面' }).getByRole('button', { name: 'ToDo', exact: true }).click();
  await page.getByRole('button', { name: '架空の洗濯機置場を完了', exact: true }).click();
  const toast = page.getByRole('region', { name: '直前の完了操作' });
  await expect(toast).toBeVisible();
  const undo = toast.getByRole('button', { name: '元に戻す', exact: true });
  await undo.focus();
  await page.clock.fastForward(60_000);
  await expect(toast).toBeVisible();
  await expect(undo).toBeFocused();
  // Leaving the toast resumes the countdown instead of keeping it forever.
  await page.getByRole('heading').first().click();
  await page.clock.fastForward(21_000);
  await expect(toast).toHaveCount(0);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)).toBe(true);
});

test('完了済み一覧は検索でき、一致なしから解除して戻せる', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/?demo=1&theme=light');
  await page.getByRole('navigation', { name: '主な画面' }).getByRole('button', { name: 'ToDo', exact: true }).click();
  await page.getByRole('button', { name: '架空の洗濯機置場を完了', exact: true }).click();
  await page.getByRole('region', { name: '直前の完了操作' }).getByRole('button', { name: '閉じる', exact: true }).click();
  await page.getByRole('button', { name: /^完了済みを見る（/ }).click();
  const history = page.getByRole('region', { name: '完了済みのToDo・手続き' });
  await expect(history.getByRole('button', { name: '架空の洗濯機置場の完了を取り消す', exact: true })).toBeVisible();
  const search = history.getByLabel('完了済みを検索');
  await search.fill('存在しない題名xyz');
  await expect(history.getByText(/に一致する完了済みはありません/)).toBeVisible();
  await history.getByRole('button', { name: '検索を解除してすべて表示', exact: true }).click();
  await expect(search).toHaveValue('');
  await expect(history.getByRole('button', { name: '架空の洗濯機置場の完了を取り消す', exact: true })).toBeVisible();
  await search.fill('洗濯機');
  await expect(history.getByText(/検索結果 1件/)).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)).toBe(true);
});
