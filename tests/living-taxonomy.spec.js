import {test,expect} from '@playwright/test';
const base='/?demo=1&ui=live&home-layout=split&home-variant=daily&living-layout=custom&living-directory=unified';
test('暮らしの短名・ライフイベント統合・住まいの参照導線を比較し従来デモを維持する',async({page})=>{
 for(const [width,height,theme] of [[320,568,'dark'],[390,844,'light']]){
  await page.setViewportSize({width,height});
  await page.goto(base+'&theme='+theme);
  const nav=page.getByRole('navigation',{name:'主な画面'});
  await nav.getByRole('button',{name:'暮らし',exact:true}).click();
  const menu=page.getByRole('region',{name:'暮らしのメニュー'});
  await expect(menu.getByRole('button',{name:/結婚準備/})).toBeVisible();
  await expect(menu.getByRole('button',{name:/子育て・習い事/})).toBeVisible();
  const before=await menu.locator('.portal-tile').count();
  await page.goto(base+'&living-taxonomy=compare&theme='+theme);
  await nav.getByRole('button',{name:'暮らし',exact:true}).click();
  await expect(menu.locator('.portal-tile')).toHaveCount(before-2);
  await expect(menu.getByRole('button',{name:/結婚準備/})).toHaveCount(0);
  await expect(menu.getByRole('button',{name:/子育て・習い事/})).toHaveCount(0);
  const entry=menu.getByRole('button',{name:/^ライフイベント/});
  await expect(entry).toBeVisible();
  await expect(entry.locator('strong')).toHaveText('ライフイベント');
  await expect(menu.getByRole('button',{name:/^イベント/})).toHaveCount(0);
  await entry.click();
  const dialog=page.getByRole('dialog',{name:'ライフイベント（構成比較）'});
  await expect(dialog).toBeVisible();
  for(const name of ['結婚','妊娠・出産','子育て','助成金・給付・支援制度'])await expect(dialog.getByRole('heading',{name,exact:true})).toBeVisible();
  await expect(dialog).toContainText('今は専用機能を作らず');
  await expect(dialog).toContainText('登録や共有はこの比較画面では行いません');
  await dialog.getByRole('button',{name:'閉じる',exact:true}).click();
  await expect(entry).toBeFocused();
  await expect(menu.locator('.portal-tile strong').filter({hasText:/^間取り$/})).toHaveCount(0);
  const housing=menu.getByRole('button',{name:/^住まい/});
  await expect(housing.locator('strong')).toHaveText('住まい');
  for(const name of ['購入・備品','家計簿','献立','家事','保険・契約・保証','メモ・リンク']){
   await expect(menu.locator('.portal-tile strong').filter({hasText:new RegExp('^'+name+'(?: ↗)?$')})).toBeVisible();
  }
  await housing.click();
  const house=page.getByRole('dialog',{name:'住まい',exact:true});
  await expect(house.getByRole('button',{name:/間取りを見る/})).toBeVisible();
  await expect(house.getByRole('button',{name:/確認済みの採寸結果を見る/})).toBeVisible();
  await expect(house.getByRole('button',{name:/引っ越し準備の未完了項目を見る/})).toBeVisible();
  await house.getByRole('button',{name:'閉じる',exact:true}).click();
  await expect(housing).toBeFocused();
  await housing.click();
  await house.getByRole('button',{name:/確認済みの採寸結果を見る/}).click();
  await expect(house).toHaveCount(0);
  await expect(page.getByLabel('状態',{exact:true})).toHaveValue('done');
  await nav.getByRole('button',{name:'暮らし',exact:true}).click();
  await housing.click();
  await house.getByRole('button',{name:/間取りを見る/}).click();
  await expect(house).toHaveCount(0);
  await expect(page.getByRole('heading',{name:/間取り/}).first()).toBeVisible();
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1)).toBe(true);
  await page.goto(base+'&theme='+theme);
  await nav.getByRole('button',{name:'暮らし',exact:true}).click();
  await expect(menu.locator('.portal-tile')).toHaveCount(before);
  await expect(menu.getByRole('button',{name:/^ライフイベント/})).toHaveCount(0);
 }
});
