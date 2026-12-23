import { test, expect } from '@playwright/test';

test('ゴミ箱へ移動した直後にその場で元に戻せる', async ({ page }) => {
  for (const width of [320, 390]) {
    await page.setViewportSize({ width, height: 844 });
    await page.goto('/?demo=1&theme=light');
    await page.getByRole('navigation', { name: '主な画面' }).getByRole('button', { name: '暮らし', exact: true }).click();
    await page.getByRole('region', { name: '暮らしのメニュー' }).getByRole('button', { name: /^家事 掃除・消耗品/ }).click();
    const sample = page.locator('article').filter({ hasText: '架空の定期掃除' });
    await expect(sample).toBeVisible();
    await sample.getByRole('button', { name: 'ゴミ箱へ移動', exact: true }).click();
    const dialog = page.getByRole('dialog', { name: '項目をゴミ箱へ移動' });
    await expect(dialog).toContainText('移動した直後はこの画面で取り消せます。');
    await dialog.getByRole('button', { name: 'ゴミ箱へ移動', exact: true }).click();
    await expect(sample).toHaveCount(0);
    const notice = page.getByRole('region', { name: '直前のゴミ箱移動' });
    await expect(notice).toContainText('架空の定期掃除');
    await notice.getByRole('button', { name: '元に戻す', exact: true }).click();
    await expect(page.getByText('「架空の定期掃除」をゴミ箱から戻しました。')).toBeVisible();
    await expect(sample).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)).toBe(true);
  }
});

test('暮らしから開いた固定費の戻り先は暮らしで、メモの見出しは二重にならない', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/?demo=1&theme=light');
  await page.getByRole('navigation', { name: '主な画面' }).getByRole('button', { name: '暮らし', exact: true }).click();
  const menu = page.getByRole('region', { name: '暮らしのメニュー' });
  await menu.getByRole('button', { name: '固定費', exact: true }).click();
  await expect(page.getByRole('heading', { name: '固定費', exact: true })).toBeVisible();
  await page.getByRole('button', { name: '‹ 暮らしに戻る', exact: true }).click();
  await expect(page.getByRole('region', { name: '暮らしのメニュー' })).toBeVisible();
  await page.getByRole('region', { name: '暮らしのメニュー' }).locator('.portal-tile').filter({ hasText: 'メモ・リンク' }).click();
  const memo = page.getByRole('dialog', { name: 'メモ・リンク' });
  await expect(memo).toBeVisible();
  await expect(memo.getByRole('heading', { name: 'メモ・リンク', exact: true })).toHaveCount(1);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)).toBe(true);
});

test('編集画面からゴミ箱へ移動しても直後に元に戻せる', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 844 });
  await page.goto('/?demo=1&theme=dark');
  await page.getByRole('navigation', { name: '主な画面' }).getByRole('button', { name: '暮らし', exact: true }).click();
  await page.getByRole('region', { name: '暮らしのメニュー' }).getByRole('button', { name: '連絡先', exact: true }).click();
  await page.getByRole('button', { name: '＋ 連絡先に追加' }).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByLabel('連絡先名').fill('架空の窓口');
  await dialog.getByRole('button', { name: '保存', exact: true }).click();
  const row = page.locator('article').filter({ hasText: '架空の窓口' });
  await expect(row).toBeVisible();
  await row.getByRole('button', { name: /編集|詳細/ }).first().click();
  const editor = page.getByRole('dialog');
  await editor.getByRole('button', { name: 'ゴミ箱へ移動', exact: true }).click();
  await editor.getByRole('button', { name: 'ゴミ箱へ移動する', exact: true }).click();
  await expect(row).toHaveCount(0);
  const notice = page.getByRole('region', { name: '直前のゴミ箱移動' });
  await notice.getByRole('button', { name: '元に戻す', exact: true }).click();
  await expect(row).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)).toBe(true);
});

test('一括ゴミ箱移動の直後にまとめて元に戻せる（選択状態は戻らない）', async ({ page }) => {
  for (const width of [320, 390]) {
    await page.setViewportSize({ width, height: 844 });
    await page.goto('/?demo=1&theme=light');
    await page.getByRole('navigation', { name: '主な画面' }).getByRole('button', { name: '暮らし', exact: true }).click();
    await page.getByRole('region', { name: '暮らしのメニュー' }).getByRole('button', { name: '連絡先', exact: true }).click();
    for (const name of ['架空の窓口A', '架空の窓口B']) {
      await page.getByRole('button', { name: '＋ 連絡先に追加' }).click();
      const dialog = page.getByRole('dialog');
      await dialog.getByLabel('連絡先名').fill(name);
      await dialog.getByRole('button', { name: '保存', exact: true }).click();
      await expect(dialog).toHaveCount(0);
    }
    await page.getByRole('button', { name: '複数選択・削除', exact: true }).click();
    await page.getByLabel('架空の窓口Aを選択').check();
    await page.getByLabel('架空の窓口Bを選択').check();
    await page.getByRole('button', { name: '選択した2件をゴミ箱へ', exact: true }).click();
    const confirm = page.getByRole('dialog', { name: '選択した項目をゴミ箱へ移動' });
    await expect(confirm).toContainText('移動した直後はこの画面でまとめて取り消せます。');
    await confirm.getByRole('button', { name: '2件をゴミ箱へ移動', exact: true }).click();
    await expect(page.locator('article').filter({ hasText: '架空の窓口A' })).toHaveCount(0);
    await expect(page.getByText('2件をゴミ箱へ移動しました。')).toBeVisible();
    const notice = page.getByRole('region', { name: '直前の一括ゴミ箱移動' });
    await expect(notice).toContainText('直前の一括移動（2件）');
    await notice.getByRole('button', { name: '元に戻す', exact: true }).click();
    await expect(page.getByText('2件をゴミ箱から戻しました。')).toBeVisible();
    await expect(page.locator('article').filter({ hasText: '架空の窓口A' })).toBeVisible();
    await expect(page.locator('article').filter({ hasText: '架空の窓口B' })).toBeVisible();
    await expect(notice).toHaveCount(0);
    // Selection is not restored: back in the normal list, not selecting mode.
    await expect(page.getByRole('button', { name: '複数選択・削除', exact: true })).toBeVisible();
    await expect(page.getByLabel('架空の窓口Aを選択')).toHaveCount(0);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)).toBe(true);
  }
});
