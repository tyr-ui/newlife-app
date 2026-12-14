import { test, expect } from '@playwright/test';

for (const theme of ['light', 'dark']) {
  test(`日常ホームの週間予報は文字を200%にしても隣の日に重ならない (${theme})`, async ({ page, baseURL }) => {
    const origin = new URL(baseURL).origin;
    await page.route('**/*', route => new URL(route.request().url()).origin === origin ? route.continue() : route.abort());
    await page.setViewportSize({ width: 320, height: 568 });
    await page.goto('/?demo=1&ui=live&home-layout=split&home-variant=daily&theme=' + theme);
    await page.addStyleTag({ content: 'html { font-size: 200% !important; }' });

    const days = page.locator('.daily-week > div');
    await expect(days).toHaveCount(7);
    const spill = await days.evaluateAll(cells => cells.flatMap((cell, index) => {
      const column = cell.getBoundingClientRect();
      return [...cell.querySelectorAll('small')].flatMap(label => {
        const range = document.createRange();
        range.selectNodeContents(label);
        return [...range.getClientRects()]
          .filter(line => line.left < column.left - 1 || line.right > column.right + 1)
          .map(() => ({ day: index + 1, label: label.textContent }));
      });
    }));
    expect(spill).toEqual([]);
    await page.getByRole('button', { name: /^うち期限なし・未確定/ }).click();
    await expect(page.getByRole('heading', { name: /ToDoリスト/ })).toBeVisible();
  });
}
