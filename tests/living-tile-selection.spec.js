import {test,expect} from '@playwright/test';

test('暮らしタイルの表示選択はホームと独立し、非表示も再表示・復元できる',async({page})=>{
 const url='/?demo=1&ui=live&home-layout=split&home-variant=daily&living-layout=custom';
 for(const [width,theme] of [[320,'light'],[390,'dark']]){
  await page.setViewportSize({width,height:700});
  const open=async()=>{await page.goto(url+'&theme='+theme);await page.getByRole('navigation',{name:'主な画面'}).getByRole('button',{name:'暮らし',exact:true}).click()};
  await open();
  const menu=page.getByRole('region',{name:'暮らしのメニュー'});
  const tiles=menu.locator('.portal-tile'),edit=menu.getByRole('button',{name:'表示・並び順を編集'});
  await expect(tiles.first()).toContainText('住まい');
  const original=await tiles.count();expect(original).toBeGreaterThan(6);
  const homeBefore=await page.evaluate(()=>Object.entries(localStorage).filter(([k])=>k.startsWith('newlife-portal-layout-v1:')));
  await edit.click();
  const prefs=menu.getByRole('group',{name:'暮らしの表示設定'});
  await prefs.getByRole('checkbox',{name:'連絡先',exact:true}).uncheck();
  await expect(tiles).toHaveCount(original-1);
  await prefs.getByRole('button',{name:'家具・家電を上へ',exact:true}).click();
  await expect(tiles.first()).toContainText('家具・家電');
  await menu.getByRole('button',{name:'編集を閉じる'}).click();
  await expect(prefs).toHaveCount(0);
  await menu.getByRole('button',{name:'すべての機能を見る'}).click();
  await expect(tiles).toHaveCount(original);
  await expect(tiles.filter({hasText:'連絡先'})).toContainText('暮らしに非表示');
  await menu.getByRole('button',{name:'選択した機能に戻す'}).click();
  await expect(tiles).toHaveCount(original-1);
  await open();
  await expect(tiles.first()).toContainText('家具・家電');
  await expect(tiles).toHaveCount(original-1);
  expect(await page.evaluate(()=>Object.entries(localStorage).filter(([k])=>k.startsWith('newlife-portal-layout-v1:')))).toEqual(homeBefore);
  await edit.click();
  await prefs.getByRole('button',{name:'暮らしの初期表示に戻す'}).click();
  await expect(tiles).toHaveCount(original);
  await expect(tiles.first()).toContainText('住まい');
  await menu.getByRole('button',{name:'編集を閉じる'}).click();
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1)).toBe(true);
 }
 await page.goto('/?demo=1&ui=live&home-layout=split&home-variant=daily');
 await page.getByRole('navigation',{name:'主な画面'}).getByRole('button',{name:'暮らし',exact:true}).click();
 await expect(page.getByRole('region',{name:'すべての機能'})).toBeVisible();
 await expect(page.getByRole('button',{name:'表示・並び順を編集'})).toHaveCount(0);
});
