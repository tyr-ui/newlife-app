import {expect,test} from '@playwright/test';

test('幅の寸法・余裕の入力ミスを区別し、未入力の余裕をゼロとみなさない',async({page})=>{
 await page.goto('/tests/dimension-input-feedback-fixture.html');
 await page.getByText('採寸と商品寸法を照合',{exact:true}).click();
 const axis=page.getByRole('group',{name:'幅',exact:true});
 const width=axis.getByLabel('幅の商品寸法',{exact:true});
 const extra=axis.getByLabel('幅に必要な追加余裕（cm）',{exact:true});
 const result=axis.getByRole('status');
 await axis.getByLabel('幅に対応する採寸').selectOption('width');
 await width.fill('95cm');
 await expect(width).toHaveAccessibleDescription(/単位や範囲を付けず/,{timeout:2500});
 await expect(width).toHaveAttribute('aria-invalid','true');
 await expect(result).toHaveCount(0);

 await width.fill('９５');
 await expect(width).not.toHaveAttribute('aria-invalid','true');
 await expect(extra).toHaveAccessibleDescription(/不要なら0/);
 await expect(result).toHaveCount(0);

 await extra.fill('-1');
 await expect(extra).toHaveAttribute('aria-invalid','true');
 await expect(extra).toHaveAccessibleDescription(/0以上の数値/);
 await expect(width).toHaveValue('９５');
 await expect(result).toHaveCount(0);
 await extra.fill('0');
 await expect(extra).not.toHaveAttribute('aria-invalid','true');
 await expect(axis.getByText('寸法上の余裕 50 mm',{exact:false})).toBeVisible();

 const units=axis.getByLabel('幅の入力単位');
 await units.selectOption('mm');
 await expect(width).toHaveValue('');
 await expect(result).toHaveCount(0);
 await units.selectOption('cm');
 await expect(width).toHaveValue('９５');
 await expect(extra).toHaveValue('0');
 await expect(axis.getByText('寸法上の余裕 50 mm',{exact:false})).toBeVisible();
});

test('先頭の0を省いた小数も寸法と追加余裕に入力できる',async({page})=>{
 await page.setViewportSize({width:320,height:640});
 await page.goto('/tests/dimension-input-feedback-fixture.html');
 await page.getByText('採寸と商品寸法を照合',{exact:true}).click();
 const axis=page.getByRole('group',{name:'幅',exact:true});
 await axis.getByLabel('幅に対応する採寸').selectOption('width');
 await axis.getByLabel('幅の入力単位').selectOption('m');
 const width=axis.getByLabel('幅の商品寸法',{exact:true});
 const extra=axis.getByLabel('幅に必要な追加余裕（m）',{exact:true});
 const result=axis.getByRole('status');
 await width.fill('.95');
 await extra.fill('．０５');
 await expect(result).toContainText('余裕なし（要確認）',{timeout:2500});
 await extra.fill('.');
 await expect(extra).toHaveAttribute('aria-invalid','true');
 await expect(width).toHaveValue('.95');
 await expect(result).toHaveCount(0);
 await extra.fill('.04');
 await expect(result).toContainText('寸法上の余裕 10 mm');
});
