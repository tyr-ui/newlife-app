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
