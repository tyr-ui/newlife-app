import {test,expect} from '@playwright/test';
test('目的別ToDo比較は家事を分離し分類変更とホーム件数を保つ',async({page})=>{
 await page.setViewportSize({width:320,height:700});
 await page.goto('/?demo=1&ui=live&home-layout=split&home-variant=daily&todo-purpose=compare');
 const nav=page.getByRole('navigation',{name:'主な画面'});
 await expect(page.getByRole('region',{name:'未完了のToDo'}).getByRole('button',{name:'未完了 5件',exact:true})).toBeVisible();
 await nav.getByRole('button',{name:'ToDo',exact:true}).click();
 const group=page.getByRole('group',{name:'目的別の絞り込み'});
 await expect(group.getByRole('button',{name:'引っ越し 5件',exact:true})).toBeVisible();
 await expect(page.getByRole('button',{name:/架空の定期掃除/})).toHaveCount(0);
 await group.getByRole('button',{name:'引っ越し 5件',exact:true}).click();
 await page.getByLabel('架空の洗濯機置場の大分類').selectOption('daily');
 await expect(group.getByRole('button',{name:'引っ越し 4件',exact:true})).toBeVisible();
 await group.getByRole('button',{name:'日常生活 1件',exact:true}).click();
 await expect(page.getByRole('heading',{name:'ToDoリスト 1件'})).toBeVisible();
 await expect(page.getByRole('button',{name:'架空の洗濯機置場を完了',exact:true})).toBeVisible();
 await nav.getByRole('button',{name:'ホーム',exact:true}).click();
 await expect(page.getByRole('region',{name:'未完了のToDo'}).getByRole('button',{name:'未完了 5件',exact:true})).toBeVisible();
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1)).toBe(true);
});

test('暮らしの統合機能一覧から非表示ナビの全入口を開ける',async({page})=>{
 await page.setViewportSize({width:320,height:700});
 await page.goto('/?demo=1&ui=live&home-layout=split&home-variant=daily&living-layout=custom&living-directory=unified');
 const nav=page.getByRole('navigation',{name:'主な画面'});
 await page.getByRole('button',{name:'設定・バックアップ',exact:true}).click();
 await page.getByText('下部タブの表示・並び順',{exact:true}).click();
 await page.getByRole('checkbox',{name:'記録',exact:true}).uncheck();
 await page.getByRole('button',{name:'‹ ホームに戻る',exact:true}).click();
 await expect(nav.getByRole('button',{name:'記録',exact:true})).toHaveCount(0);
 await nav.getByRole('button',{name:'暮らし',exact:true}).click();
 await expect(page.getByText('下部タブに表示していない機能',{exact:true})).toHaveCount(0);
 const menu=page.getByRole('region',{name:'暮らしのメニュー'});
 for(const label of ['住まい','購入・備品','購入予算','固定費','家事・消耗品','連絡先','ToDo','記録'])await expect(menu.locator('.portal-tile').filter({hasText:label}).first()).toBeVisible();
 await menu.locator('.portal-tile').filter({hasText:'記録'}).click();
 await expect(page.getByRole('dialog')).toBeVisible();
 await expect(page.getByRole('button',{name:'ToDoを登録',exact:true})).toBeVisible();
});

test('暮らし再編の配色とメモ入口はライト・ダークで読める',async({page})=>{
 for(const theme of ['light','dark']){
  await page.setViewportSize({width:320,height:700});
  await page.goto('/?demo=1&ui=live&home-layout=split&home-variant=daily&living-layout=custom&living-directory=unified&theme='+theme);
  await page.getByRole('navigation',{name:'主な画面'}).getByRole('button',{name:'暮らし',exact:true}).click();
  const menu=page.getByRole('region',{name:'暮らしのメニュー'});
  const tiles=menu.locator('.portal-tile');
  const metrics=await tiles.evaluateAll(nodes=>{
   const lum=rgb=>{const values=rgb.match(/\d+(?:\.\d+)?/g).slice(0,3).map(Number).map(n=>{const s=n/255;return s<=.04045?s/12.92:((s+.055)/1.055)**2.4});return .2126*values[0]+.7152*values[1]+.0722*values[2]};
   const contrast=(a,b)=>{const x=lum(a),y=lum(b);return (Math.max(x,y)+.05)/(Math.min(x,y)+.05)};
   return nodes.map(n=>{const style=getComputedStyle(n),small=n.querySelector('small');return {bg:style.backgroundColor,ratio:contrast(style.color,style.backgroundColor),secondary:contrast(getComputedStyle(small).color,style.backgroundColor),height:n.getBoundingClientRect().height}});
  });
  expect(new Set(metrics.map(m=>m.bg)).size).toBe(6);
  expect(metrics.every(m=>m.ratio>=4.5&&m.secondary>=4.5&&m.height>=44)).toBe(true);
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1)).toBe(true);
  await tiles.filter({hasText:'メモ・リンク'}).click();
  const memo=page.getByRole('dialog',{name:'メモ・リンク'});
  await expect(memo.getByRole('searchbox',{name:'メモ・リンク内を検索'})).toBeVisible();
  await memo.getByRole('button',{name:'閉じる',exact:true}).click();
  await tiles.filter({hasText:'保険・契約・保証'}).click();
  await expect(page.getByRole('region',{name:'準備中の機能'})).toContainText('期限・更新・保証管理は準備中');
 }
});

test('目的別と暮らし再編を同時に選んでも先頭の用事と選択条件が見える',async({page})=>{
 for(const [width,height,theme] of [[320,568,'dark'],[390,844,'light'],[320,568,'light'],[390,844,'dark']]){
  await page.setViewportSize({width,height});
  await page.goto('/?demo=1&ui=live&home-layout=split&home-variant=daily&living-layout=custom&living-directory=unified&screens-density=compact&todo-purpose=compare&theme='+theme);
  const nav=page.getByRole('navigation',{name:'主な画面'});
  await nav.getByRole('button',{name:'ToDo',exact:true}).click();
  const first=page.locator('.todo-state-row').first();
  await expect(first).toBeVisible();
  const box=await first.boundingBox(),bar=await nav.boundingBox();
  console.log('PURPOSE_FIRST_ROW',{width,top:box.y,bottom:box.y+box.height,nav:bar.y});
  expect(box.y+box.height).toBeLessThanOrEqual(bar.y);
  const filters=page.getByText('絞り込み',{exact:true});
  await filters.click();
  const group=page.getByRole('group',{name:'目的別の絞り込み'});
  await group.getByRole('button',{name:'引っ越し 5件',exact:true}).click();
  await filters.click();
  await expect(page.getByText('絞り込み中：引っ越し',{exact:true})).toBeVisible();
  const all=page.getByRole('button',{name:'全件',exact:true});
  await expect(all).toHaveAttribute('aria-pressed','false');
  await all.click();
  await expect(all).toHaveAttribute('aria-pressed','true');
  await expect(page.getByText('絞り込み中：引っ越し',{exact:true})).toHaveCount(0);
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1)).toBe(true);
 }
});
