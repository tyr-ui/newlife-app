import {test,expect} from '@playwright/test';
import {standardNavForScreen,retiredStandardDestination,normalizeLiveNav} from '../src/live-nav-preference.js';
import {tables} from '../src/schema.js';

test('標準ナビの所属を全登録種別・独立画面で固定する',()=>{
 const expected={home:'home',menu:'other',items:'other',money:'other',guides:'other',contacts:'other',floorplan:'other',measurements:'other',preparation:'other',chores:'other',counters:'other',actions:'actions',tasks:'actions',questions:'actions',settings:null,feedback:null,delivery:null,network:null};
 for(const [screen,owner] of Object.entries(expected))expect(standardNavForScreen(screen),screen).toBe(owner);
 for(const screen of Object.keys(tables))expect(Object.hasOwn(expected,screen),screen).toBe(true);
 for(const screen of ['unknown','quick-add','__proto__','constructor'])expect(standardNavForScreen(screen)).toBeNull();
 for(const screen of ['delivery','network']){expect(retiredStandardDestination(screen)).toEqual({screen:'settings',notice:'この機能は廃止されました。設定の「廃止した記録の整理」で旧記録を確認できます。'});expect(normalizeLiveNav({order:[screen],visible:[screen]}).visible).not.toContain(screen)}
 expect(retiredStandardDestination('items')).toBeNull();
});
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
  // Keyboard modality, computed colors and visible outline, not approximated from screenshots.
  await page.keyboard.press('Tab');
  await record.focus();
  await expect(record).toBeFocused();
  const colors=await record.evaluate(el=>{
   const nav=el.closest('nav'),style=getComputedStyle(el),icon=getComputedStyle(el.querySelector('span')),bg=getComputedStyle(nav).backgroundColor,badgeBackground=icon.backgroundColor;
   const luminance=c=>{const v=c.match(/[\d.]+/g).slice(0,3).map(Number).map(x=>{const a=x/255;return a<=.04045?a/12.92:((a+.055)/1.055)**2.4});return .2126*v[0]+.7152*v[1]+.0722*v[2]};
   const ratio=(a,b)=>{const x=luminance(a),y=luminance(b);return (Math.max(x,y)+.05)/(Math.min(x,y)+.05)};
   return {foreground:style.color,icon:icon.color,badgeBackground,background:bg,outline:style.outlineColor,outlineWidth:parseFloat(style.outlineWidth),outlineStyle:style.outlineStyle,focusVisible:el.matches(':focus-visible'),textRatio:ratio(style.color,bg),iconRatio:ratio(icon.color,badgeBackground),focusRatio:ratio(style.outlineColor,bg)};
  });
  console.log('STANDARD_NAV_CONTRAST',width,theme,colors);
  expect(colors.textRatio).toBeGreaterThanOrEqual(4.5);
  expect(colors.iconRatio).toBeGreaterThanOrEqual(3);
  expect(colors.focusVisible).toBe(true);
  expect(colors.outlineStyle).not.toBe('none');
  expect(colors.outlineWidth).toBeGreaterThanOrEqual(2);
  expect(colors.focusRatio).toBeGreaterThanOrEqual(3);
  await openRecord('ホーム');
  await nav.getByRole('button',{name:'暮らし',exact:true}).click();
  await current('暮らし');
  await page.getByRole('region',{name:'暮らしのメニュー'}).getByRole('button',{name:'購入・備品',exact:true}).click();
  await expect(page.getByRole('region',{name:'購入予算の概要'})).toBeVisible();
  await current('暮らし');
  await page.getByRole('region',{name:'購入予算の概要'}).getByRole('button',{name:'購入予算の内訳を見る ›',exact:true}).click();
  await expect(page.getByRole('heading',{name:'購入予算',exact:true})).toBeVisible();
  await openRecord('暮らし');
  await settings.click();
  await current(null);
  await expect(settings).toHaveAttribute('aria-current','page');
  const feedback=page.getByRole('button',{name:'アプリ改善要望',exact:true});
  await feedback.click();await current(null);await expect(settings).toHaveAttribute('aria-current','location');
  await page.getByRole('button',{name:'‹ 設定に戻る',exact:true}).click();await current(null);await expect(settings).toHaveAttribute('aria-current','page');await expect(feedback).toBeFocused();
  const retired=page.getByRole('region',{name:'廃止した記録の整理'});await expect(retired).toContainText('配送 1件・住まいの確認 1件');await retired.getByText('旧記録の内容（2件）',{exact:true}).click();await expect(retired).toContainText('架空の通信環境確認');await expect(retired.getByRole('button',{name:'旧項目を整理する',exact:true})).toBeVisible();await expect(retired).toContainText('復元しても通常の一覧には戻りません。');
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

test('比較URLの購入予算入口は従来の文言を保持する',async({page})=>{
 await page.goto('/?demo=1&ui=live');
 await page.getByRole('button',{name:/購入品|家具・家電/}).first().click();
 await expect(page.getByRole('region',{name:'購入予算の概要'}).getByRole('button',{name:'分類別の内訳を見る ›',exact:true})).toBeVisible();
});
