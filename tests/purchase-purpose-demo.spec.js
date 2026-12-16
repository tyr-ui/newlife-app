import {test,expect} from '@playwright/test';
test('目的別購入予算は主計上先の変更で内訳だけ変え、既存の総額を維持する',async({page})=>{
 for(const [width,height,theme] of [[320,568,'dark'],[390,844,'light']]){
  await page.setViewportSize({width,height});
  const url='/?demo=1&ui=live&home-layout=split&home-variant=daily&living-layout=custom&living-directory=unified&purchase-purpose=compare&theme='+theme;
  await page.goto(url);
  const nav=page.getByRole('navigation',{name:'主な画面'});
  await nav.getByRole('button',{name:'暮らし',exact:true}).click();
  await page.getByRole('region',{name:'暮らしのメニュー'}).getByRole('button',{name:/^購入予算/}).click();
  const region=page.getByRole('region',{name:'目的別の購入予算'});
  const standard=page.getByRole('region',{name:'買い物予算'});
  await expect(region).toBeVisible();
  const original=await standard.locator('.concept-total').innerText();
  await expect(region.getByText('全目的の支出見込み',{exact:false})).toContainText(original);
  const moving=region.getByRole('group',{name:'引っ越しの購入予算'});
  const wedding=region.getByRole('group',{name:'結婚の購入予算'});
  await expect(moving).toContainText('3件');
  await expect(wedding).toContainText('0件');
  await region.getByText('購入品の目的を変更',{exact:true}).click();
  await region.getByLabel('架空のダイニングテーブルの購入目的').selectOption('marriage');
  await expect(moving).toContainText('2件');
  await expect(wedding).toContainText('1件');
  await expect(wedding).toContainText('29,800');
  await expect(standard.locator('.concept-total')).toHaveText(original);
  await expect(region.getByLabel('架空の電気ケトルの購入目的')).toHaveCount(0);
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1)).toBe(true);
  await page.goto(url.replace('&purchase-purpose=compare',''));
  await nav.getByRole('button',{name:'暮らし',exact:true}).click();
  await page.getByRole('region',{name:'暮らしのメニュー'}).getByRole('button',{name:/^購入予算/}).click();
  await expect(region).toHaveCount(0);
 }
});
