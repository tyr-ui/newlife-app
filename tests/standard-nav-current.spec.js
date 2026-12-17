import {test,expect} from '@playwright/test';
for(const [width,theme] of [[320,'dark'],[390,'light']]){
 test('標準下部ナビは実画面の所属を示し記録ダイアログで現在地を変えない '+width,async({page,baseURL})=>{
  await page.route('**/*',route=>new URL(route.request().url()).origin===new URL(baseURL).origin?route.continue():route.abort());
  await page.setViewportSize({width,height:844});
  await page.goto('/?demo=1&theme='+theme);
  const nav=page.getByRole('navigation',{name:'主な画面'});
  const record=nav.getByRole('button',{name:'記録',exact:true});
  const selected=nav.locator('[aria-current="page"]');
  const settings=page.getByRole('button',{name:'設定・バックアップ',exact:true});
  const current=async(label)=>{
   await expect(selected).toHaveCount(label?1:0);
   if(label)await expect(nav.getByRole('button',{name:label,exact:true})).toHaveAttribute('aria-current','page');
   await expect(record).not.toHaveAttribute('aria-current','page');
  };
  const openRecord=async(label)=>{
   await current(label);
   await record.click();
   const dialog=page.getByRole('dialog',{name:'何を記録しますか？'});
   await expect(dialog).toBeVisible();
   await expect(record).toHaveAttribute('aria-expanded','true');
   await dialog.getByRole('button',{name:'閉じる',exact:true}).click();
   await expect(dialog).toHaveCount(0);
   await expect(record).toHaveAttribute('aria-expanded','false');
   await current(label);
   await expect(record).toBeFocused();
  };
  await expect(nav.getByRole('button')).toHaveCount(4);
  await expect(record).toHaveAttribute('aria-haspopup','dialog');
  await openRecord('ホーム');
  await nav.getByRole('button',{name:'暮らし',exact:true}).click();
  await current('暮らし');
  await page.getByRole('region',{name:'暮らしのメニュー'}).getByRole('button',{name:'購入・備品',exact:true}).click();
  await expect(page.getByRole('region',{name:'購入予算の概要'})).toBeVisible();
  await current('暮らし');
  await page.getByRole('region',{name:'購入予算の概要'}).getByRole('button',{name:/購入予算の内訳を見る/}).click();
  await expect(page.getByRole('heading',{name:'購入予算',exact:true})).toBeVisible();
  await openRecord('暮らし');
  await settings.click();
  await current(null);
  await expect(settings).toHaveAttribute('aria-current','page');
  await page.getByRole('button',{name:/前の画面に戻る/}).click();
  await current('暮らし');
  await expect(settings).not.toHaveAttribute('aria-current','page');
  await nav.getByRole('button',{name:'暮らし',exact:true}).click();
  await page.getByRole('region',{name:'暮らしのメニュー'}).getByRole('button',{name:'住まい',exact:true}).click();
  await page.getByRole('dialog',{name:'住まい',exact:true}).getByRole('button',{name:/^採寸結果を見る/}).click();
  await current('暮らし');
  await nav.getByRole('button',{name:'ToDo',exact:true}).click();
  await expect(page.getByRole('heading',{name:/ToDoリスト/})).toBeVisible();
  await openRecord('ToDo');
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1)).toBe(true);
 });
}
