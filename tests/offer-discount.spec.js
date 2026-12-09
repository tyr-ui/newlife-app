import {expect,test} from '@playwright/test';

test('支払額を超えた値引きを入力した候補で指摘し、修正して保存できる',async({page})=>{
 await page.goto('/tests/offer-discount-fixture.html');
 const modal=page.getByRole('dialog');
 await modal.getByText('商品・店舗・購入候補',{exact:false}).click();
 await modal.getByRole('button',{name:'＋ 購入候補を追加'}).click();
 const candidate=modal.locator('.offer-card').first();
 await candidate.getByLabel('商品名・型番').fill('架空の型番');
 await candidate.getByLabel('商品代（税込・必要数量分）').fill('1000');
 await candidate.getByLabel('送料',{exact:true}).fill('0');
 const discount=candidate.getByLabel('値引き',{exact:true});
 await discount.fill('1100');
 // Unknown fees are not zero and may make the discount valid later.
 await expect(discount).not.toHaveAttribute('aria-invalid','true');
 await expect(candidate.getByText('支払見込：未確定',{exact:true})).toBeVisible();
 await candidate.getByLabel('設置・その他手数料').fill('0');
 await expect(discount).toHaveAttribute('aria-invalid','true',{timeout:1500});
 await expect(discount).toHaveAccessibleDescription('値引き額が支払額を超えています。');
 await expect(candidate.getByText('値引き額が支払額を超えています。')).toBeVisible();
 const save=modal.getByRole('button',{name:'保存',exact:true});
 await save.click();
 await expect(modal).toBeVisible();
 await expect(discount).toHaveValue('1100');
 await discount.fill('1000');
 await expect(discount).not.toHaveAttribute('aria-invalid','true');
 await expect(candidate.getByText('値引き額が支払額を超えています。')).toHaveCount(0);
 await expect(candidate.getByText(/支払見込：.0/)).toBeVisible();
 await save.click();
 await expect(page.getByTestId('saved-offers')).toContainText('"discount":1000');
});

test('候補を複数入力中でも明細を混ぜず、未確定の送料をゼロと扱わない',async({page})=>{
 await page.goto('/tests/offer-discount-fixture.html');
 const modal=page.getByRole('dialog');
 await modal.getByText('商品・店舗・購入候補',{exact:false}).click();
 const add=modal.getByRole('button',{name:'＋ 購入候補を追加'});
 await add.click();
 const first=modal.locator('.offer-card').first();
 await first.getByLabel('商品名・型番').fill('架空の店頭候補');
 await first.getByLabel('商品代（税込・必要数量分）').fill('1000');
 await first.getByLabel('設置・その他手数料').fill('0');
 await first.getByLabel('値引き',{exact:true}).fill('0');
 await add.click();
 const second=modal.locator('.offer-card').nth(1);
 await second.getByLabel('商品名・型番').fill('架空の通販候補');
 await second.getByLabel('商品代（税込・必要数量分）').fill('900');
 await second.getByLabel('送料',{exact:true}).fill('200');
 await second.getByLabel('設置・その他手数料').fill('0');
 await second.getByLabel('値引き',{exact:true}).fill('0');
 await expect(first.getByText('支払見込：未確定',{exact:true})).toBeVisible();
 await expect(second.getByText(/支払見込：.1,100/)).toBeVisible();
 await expect(second.getByText(/未確定項目：/)).toHaveCount(0);
 await expect(first.getByText('未確定項目：送料。暫定額には含まれません。',{exact:true})).toBeVisible({timeout:1500});
 await expect(first.getByRole('button',{name:/を仮予算に採用/})).toHaveAccessibleDescription('未確定項目：送料。暫定額には含まれません。');
 await first.getByLabel('送料',{exact:true}).fill('0');
 await expect(first.getByText(/未確定項目：/)).toHaveCount(0);
 await expect(first.getByText(/支払見込：.1,000/)).toBeVisible();
 await expect(second.getByText(/支払見込：.1,100/)).toBeVisible();
 await expect(second.getByText(/未確定項目：/)).toHaveCount(0);
 expect(await page.evaluate(()=>document.documentElement.scrollWidth <= window.innerWidth)).toBeTruthy();
 await modal.getByRole('button',{name:'保存',exact:true}).click();
 const saved=JSON.parse(await page.getByTestId('saved-offers').textContent());
 expect(saved).toHaveLength(2);
 expect(saved.map(r=>r.shipping)).toEqual([0,200]);
});

test('閉じた購入候補に値引きの入力エラーがあれば、保存時に対象へ戻る',async({page})=>{
 await page.goto('/tests/offer-discount-fixture.html');
 const modal=page.getByRole('dialog');
 const product=modal.getByText('商品・店舗・購入候補',{exact:false});
 await product.click();
 const add=modal.getByRole('button',{name:'＋ 購入候補を追加'});
 for(const [index,amount] of [0,1100].entries()){
  await add.click();
  const candidate=modal.locator('.offer-card').nth(index);
  await candidate.getByLabel('商品名・型番').fill('架空の型番 '+index);
  await candidate.getByLabel('商品代（税込・必要数量分）').fill('1000');
  await candidate.getByLabel('送料',{exact:true}).fill('0');
  await candidate.getByLabel('設置・その他手数料').fill('0');
  await candidate.getByLabel('値引き',{exact:true}).fill(String(amount));
 }
 const valid=modal.locator('.offer-card').nth(0).getByLabel('値引き',{exact:true});
 const invalid=modal.locator('.offer-card').nth(1).getByLabel('値引き',{exact:true});
 await product.click();
 await expect(invalid).not.toBeVisible();
 const save=modal.getByRole('button',{name:'保存',exact:true});
 await save.click();
 await expect(invalid).toBeFocused({timeout:1500});
 await expect(invalid).toHaveValue('1100');
 await expect(valid).toHaveValue('0');
 await invalid.fill('100');
 await save.click();
 await expect(page.getByTestId('saved-offers')).toContainText('"discount":100');
});
