import {test,expect} from '@playwright/test';
test('標準住まいから全採寸を表示し状態を切替えて住まいに戻る',async({page})=>{
 for(const [width,theme] of [[320,'dark'],[390,'light']]){
  await page.setViewportSize({width,height:844});
  await page.goto('/?demo=1&theme='+theme);
  const nav=page.getByRole('navigation',{name:'主な画面'});
  await nav.getByRole('button',{name:'暮らし',exact:true}).click();
  const living=page.getByRole('region',{name:'暮らしのメニュー'});
  await living.getByRole('button',{name:'住まい',exact:true}).click();
  const house=page.getByRole('dialog',{name:'住まい',exact:true});
  await house.getByRole('button',{name:/^採寸結果を見る/}).click();
  await expect(page.getByLabel('状態',{exact:true})).toHaveValue('');
  await expect(page.getByRole('button',{name:'すべて 1件',exact:true})).toHaveAttribute('aria-pressed','true');
  await expect(page.getByText('採寸結果：未入力',{exact:true})).toBeVisible();
  await page.getByRole('button',{name:'完了・確認済み 0件',exact:true}).click();
  await expect(page.getByLabel('状態',{exact:true})).toHaveValue('done');
  await page.getByRole('button',{name:'未完了・未確認 1件',exact:true}).click();
  await expect(page.getByLabel('状態',{exact:true})).toHaveValue('open');
  await page.getByRole('button',{name:'すべて 1件',exact:true}).click();
  await page.getByRole('button',{name:/住まいに戻る/}).click();
  await expect(house).toBeVisible();
  await house.getByRole('button',{name:'閉じる',exact:true}).click();
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1)).toBe(true);
 }
});
