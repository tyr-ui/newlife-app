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
  await expect(tiles).toHaveCount(0);
  await expect(menu.getByText('表示する機能 '+(original-1)+'件（非表示1件）',{exact:false})).toBeVisible();
  await prefs.getByRole('button',{name:'家具・家電を上へ',exact:true}).click();
  await expect(prefs.getByRole('button',{name:'家具・家電を下へ',exact:true})).toBeFocused();
  await expect(menu.getByRole('status')).toContainText('家具・家電を1番目へ移動');
  await menu.getByRole('button',{name:'編集を閉じる'}).click();
  await expect(prefs).toHaveCount(0);
  await expect(tiles.first()).toContainText('家具・家電');
  await menu.getByRole('button',{name:'すべての機能を見る（非表示1件）',exact:true}).click();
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
  await prefs.getByRole('button',{name:'キャンセル',exact:true}).click();
  await expect(prefs.getByRole('checkbox',{name:'連絡先',exact:true})).not.toBeChecked();
  await prefs.getByRole('button',{name:'暮らしの初期表示に戻す'}).click();
  await prefs.getByRole('button',{name:'初期化する',exact:true}).click();
  await expect(prefs.getByRole('checkbox',{name:'連絡先',exact:true})).toBeChecked();
  await menu.getByRole('button',{name:'編集を閉じる'}).click();
  await expect(tiles).toHaveCount(original);
  await expect(tiles.first()).toContainText('住まい');
  await expect(menu.getByRole('button',{name:/すべての機能を見る/})).toHaveCount(0);
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1)).toBe(true);
 }
 await page.goto('/?demo=1&ui=live&home-layout=split&home-variant=daily');
 await page.getByRole('navigation',{name:'主な画面'}).getByRole('button',{name:'暮らし',exact:true}).click();
 await expect(page.getByRole('region',{name:'すべての機能'})).toBeVisible();
 await expect(page.getByRole('button',{name:'表示・並び順を編集'})).toHaveCount(0);
});

test('暮らしの編集で非表示を文字でも示し、保存失敗時は表示を変えない',async({page})=>{
 const url='/?demo=1&ui=live&home-layout=split&home-variant=daily&living-layout=custom&screens-density=compact';
 const nav=page.getByRole('navigation',{name:'主な画面'});
 const menu=page.getByRole('region',{name:'暮らしのメニュー'});
 const open=async()=>{
  await nav.getByRole('button',{name:'暮らし',exact:true}).click();
  await menu.getByRole('button',{name:'表示・並び順を編集'}).click();
 };
 const box=menu.getByRole('checkbox',{name:'連絡先',exact:true});
 const row=menu.locator('.portal-setting').filter({hasText:'連絡先'});
 const badge=row.getByText('非表示',{exact:true});
 for(const width of [320,390])for(const theme of ['light','dark']){
  await page.setViewportSize({width,height:700});
  await page.goto(url+'&theme='+theme);
  await expect(page.locator('.review-demo-banner')).toContainText('記録は再読込で初期化');
  await expect(page.locator('.review-demo-banner')).toContainText('表示設定は端末に保存');
  await open();
  await expect(badge).toHaveCount(0);
  await row.locator('label').click();
  await expect(box).not.toBeChecked();
  await expect(badge).toBeVisible();
  const bounds=await box.boundingBox();
  expect(Math.min(bounds.width,bounds.height)).toBeGreaterThanOrEqual(24);
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1)).toBe(true);
  await page.reload();
  await open();
  await expect(badge).toBeVisible();
  await box.check();
  await expect(badge).toHaveCount(0);
 }
 await page.evaluate(()=>{
  const original=Storage.prototype.setItem;
  Storage.prototype.setItem=function(key,value){
   if(key==='newlife-review-living-layout-v1')throw new DOMException('full','QuotaExceededError');
   return original.call(this,key,value);
  };
 });
 await box.click();
 await expect(menu.getByRole('status')).toContainText('端末に保存できませんでした');
 await expect(box).toBeChecked();
 await expect(badge).toHaveCount(0);
});

test('暮らしの並べ替えを続けても操作する矢印が固定バーに隠れない',async({page})=>{
 const nav=page.getByRole('navigation',{name:'主な画面'});
 const menu=page.getByRole('region',{name:'暮らしのメニュー'});
 const move=menu.locator('[data-move-id="housing"][data-direction="1"]');
 for(const [width,height] of [[320,568],[390,844]])for(const theme of ['light','dark']){
  await page.setViewportSize({width,height});
  await page.goto('/?demo=1&ui=live&home-layout=split&home-variant=daily&living-layout=custom&living-directory=unified&screens-density=compact&theme='+theme);
  await nav.getByRole('button',{name:'暮らし',exact:true}).click();
  await menu.getByRole('button',{name:'表示・並び順を編集'}).click();
  await move.evaluate(button=>button.scrollIntoView({block:'center'}));
  const original=await move.boundingBox();
  await move.tap();
  for(const direction of [1,-1]){
   const button=menu.locator('[data-move-id="housing"][data-direction="'+direction+'"]');
   if(direction<0)await button.tap();
   for(let i=0;i<8;i++){
    await expect(button).toBeFocused();
    const bounds=await button.boundingBox(),banner=await page.locator('.review-demo-banner').boundingBox(),bar=await nav.boundingBox();
    expect(Math.abs(bounds.y-original.y)).toBeLessThanOrEqual(2);
    expect(bounds.y).toBeGreaterThanOrEqual(banner.y+banner.height);
    expect(bounds.y+bounds.height).toBeLessThanOrEqual(bar.y);
    await page.keyboard.press('Enter');
   }
  }
  await expect(move).toBeFocused();
 }
});

test('暮らしの初期化確認はキャンセルへフォーカスし、表示切替で古い保存通知を消す',async({page})=>{
 await page.setViewportSize({width:320,height:568});
 await page.goto('/?demo=1&ui=live&home-layout=split&home-variant=daily&living-layout=custom&screens-density=compact');
 await page.getByRole('navigation',{name:'主な画面'}).getByRole('button',{name:'暮らし',exact:true}).click();
 const menu=page.getByRole('region',{name:'暮らしのメニュー'});
 await menu.getByRole('button',{name:'表示・並び順を編集'}).click();
 const prefs=menu.getByRole('group',{name:'暮らしの表示設定'});
 await prefs.getByRole('checkbox',{name:'連絡先',exact:true}).uncheck();
 await expect(menu.getByRole('status')).toContainText('非表示にしました');
 await prefs.getByRole('button',{name:'暮らしの初期表示に戻す'}).click();
 const cancel=prefs.getByRole('button',{name:'キャンセル',exact:true});
 await expect(cancel).toBeFocused();
 await cancel.click();
 await expect(prefs.getByRole('button',{name:'暮らしの初期表示に戻す'})).toBeFocused();
 await menu.getByRole('button',{name:'編集を閉じる'}).click();
 await expect(menu.getByRole('status')).toHaveCount(0);
 await menu.getByRole('button',{name:'すべての機能を見る（非表示1件）',exact:true}).click();
 await expect(menu.getByRole('status')).toHaveCount(0);
 await expect(menu.locator('.portal-tile').filter({hasText:'連絡先'})).toBeVisible();
});
