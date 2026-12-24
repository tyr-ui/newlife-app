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

test('比較デモのホーム内訳は追加・完了・取消の後も各入口の表示行数と一致する',async({page})=>{
 await page.setViewportSize({width:320,height:568});
 await page.goto('/?demo=1&ui=live&home-layout=split&home-variant=daily&todo-purpose=compare&screens-density=compact');
 const nav=page.getByRole('navigation',{name:'主な画面'});
 const home=()=>nav.getByRole('button',{name:'ホーム',exact:true}).click();
 const counters=page.getByRole('region',{name:'未完了のToDo'}).getByRole('button');
 const counts=async()=>{
  await expect(counters).toHaveCount(4);
  return counters.evaluateAll(nodes=>nodes.map(n=>Number(n.getAttribute('aria-label').match(/(\d+)件/)[1])));
 };
 const before=await counts();
 expect(before).toEqual([5,1,1,3]);
 await counters.first().click();
 const quick=page.getByRole('form',{name:'ToDoの直接追加'});
 await quick.getByLabel('やることを入力').fill('架空の分類前の予定');
 await quick.getByRole('button',{name:'追加',exact:true}).click();
 const complete=page.getByRole('button',{name:'架空の分類前の予定を完了',exact:true});
 await complete.click();
 await page.getByRole('region',{name:'直前の完了操作'}).getByRole('button',{name:'元に戻す'}).click();
 await expect(complete).toBeVisible();
 await home();
 const after=await counts();
 expect(after).toEqual([6,1,1,4]);
 for(const [index,n] of after.entries()){
  await counters.nth(index).click();
  await expect(page.getByRole('heading',{name:'ToDoリスト '+n+'件'})).toBeVisible();
  await expect(page.locator('.todo-state-row')).toHaveCount(n);
  if(index>0)await expect(page.getByText(/^絞り込み中：/)).toBeVisible();
  await home();
 }
 await counters.last().click();
 await complete.click();
 await home();
 expect(await counts()).toEqual(before);
 await nav.getByRole('button',{name:'ToDo',exact:true}).click();
 await page.getByRole('button',{name:'家事（掃除・履歴）',exact:true}).click();
 const chore=page.locator('article.record').filter({has:page.getByRole('heading',{name:'架空の定期掃除',exact:true})});
 await chore.getByRole('button',{name:'今日の完了を記録',exact:true}).click();
 await expect(page.getByTestId('chore-action-notice')).toContainText('「架空の定期掃除」の完了を記録しました');
 await home();
 expect(await counts()).toEqual(before);
});

test('分類変更で最後の1件が外れても絞り込みと移動先が分かり、移動先の操作に戻れる',async({page})=>{
 for(const [width,height,theme] of [[320,568,'dark'],[390,844,'light']]){
  await page.setViewportSize({width,height});
  await page.goto('/?demo=1&ui=live&home-layout=split&home-variant=daily&todo-purpose=compare&screens-density=compact&theme='+theme);
  await page.getByRole('navigation',{name:'主な画面'}).getByRole('button',{name:'ToDo',exact:true}).click();
  const filters=page.getByText('絞り込み',{exact:true});
  await filters.click();
  const purposes=page.getByRole('group',{name:'目的別の絞り込み'});
  await purposes.getByRole('button',{name:'引っ越し 5件'}).click();
  await page.getByRole('group',{name:'ToDoの種類'}).getByRole('button',{name:'手続き'}).click();
  const category=page.locator('select[aria-label="ToDoの分類"]');
  await category.selectOption('入居準備');
  await expect(page.locator('.todo-state-row')).toHaveCount(1);
  await filters.click();
  const select=page.getByRole('combobox',{name:'架空の住所変更の大分類'});
  await select.focus();
  await select.selectOption('daily');
  await expect(page.getByRole('heading',{name:'ToDoリスト 0件'})).toBeVisible();
  await expect(category).toHaveValue('入居準備');
  const jump=page.getByRole('button',{name:'日常生活で見る',exact:true});
  await expect(jump).toBeFocused();
  await expect(jump).toBeInViewport();
  await jump.click();
  await expect(jump).toHaveCount(0);
  await expect(select).toBeFocused();
  await expect(select).toHaveValue('daily');
  await expect(page.getByText('絞り込み中：日常生活',{exact:true})).toBeVisible();
  await select.selectOption('');
  await page.getByRole('button',{name:'未分類で見る',exact:true}).click();
  await expect(select).toBeFocused();
  await expect(select).toHaveValue('');
  await page.getByRole('button',{name:'全件',exact:true}).click();
  await select.focus();
  await select.selectOption('move');
  await expect(select).toBeFocused();
  await expect(page.locator('.todo-state-row')).toHaveCount(5);
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1)).toBe(true);
 }
});

test('文字拡大時もTabで大分類に進むと下部ナビに隠れず、見えていれば位置を保つ',async({page})=>{
 for(const [width,height,theme] of [[390,844,'light'],[320,568,'dark']]){
  await page.setViewportSize({width,height});
  await page.goto('/?demo=1&ui=live&home-layout=split&home-variant=daily&todo-purpose=compare&screens-density=compact&theme='+theme);
  await page.evaluate(()=>document.documentElement.style.fontSize='150%');
  const nav=page.getByRole('navigation',{name:'主な画面'});
  await nav.getByRole('button',{name:'ToDo',exact:true}).click();
  const row=page.locator('.todo-state-row').nth(2);
  const detail=row.locator('.concept-line'),select=row.getByRole('combobox');
  await expect(select).toBeVisible();
  const bar=(await nav.boundingBox()).y;
  // Start with the detail visible just above the fixed nav, and the next field behind it.
  await detail.focus();
  await select.evaluate((el,y)=>window.scrollBy(0,el.getBoundingClientRect().top-y+4),bar);
  expect((await select.boundingBox()).y+10).toBeGreaterThan(bar);
  await page.keyboard.press('Tab');
  await expect(select).toBeFocused();
  const box=await select.boundingBox();
  expect(box.y).toBeGreaterThanOrEqual(0);
  expect(box.y+box.height).toBeLessThanOrEqual(bar);
  expect(await select.evaluate(el=>{const b=el.getBoundingClientRect();return el.contains(document.elementFromPoint(b.left+b.width/2,b.top+b.height/2))})).toBe(true);
  await page.keyboard.press('Shift+Tab');
  await expect(detail).toBeFocused();
  const before=await page.evaluate(()=>window.scrollY);
  await page.keyboard.press('Tab');
  await expect(select).toBeFocused();
  expect(await page.evaluate(()=>window.scrollY)).toBe(before);
 }
});

test('ホームの定期家事はToDoに加算せず今日の家事へ遷移し、入口に戻る',async({page})=>{
 const url='/?demo=1&ui=live&home-layout=split&home-variant=daily&living-layout=custom&living-directory=unified&screens-density=compact&todo-purpose=compare';
 for(const [width,height,theme] of [[320,568,'dark'],[390,844,'light']]){
  await page.setViewportSize({width,height});
  await page.goto(url+'&theme='+theme);
  const nav=page.getByRole('navigation',{name:'主な画面'});
  const home=page.locator('.daily-home-review');
  const chores=home.getByRole('button',{name:'家事 今日・期限超過 1件（今日1件、超過0件）',exact:true});
  await expect(home.getByRole('region',{name:'未完了のToDo'}).getByRole('button',{name:'未完了 5件',exact:true})).toBeVisible();
  await expect(chores).toBeVisible();
  expect((await home.boundingBox()).y+(await home.boundingBox()).height).toBeLessThanOrEqual((await nav.boundingBox()).y+1);
  await chores.click();
  await expect(page.getByRole('group',{name:'家事の簡単絞り込み'}).getByRole('button',{name:/今日・期限超過/})).toHaveAttribute('aria-pressed','true');
  await expect(page.getByText('架空の定期掃除',{exact:true})).toBeVisible();
  await page.getByRole('group',{name:'家事の簡単絞り込み'}).getByRole('button',{name:/すべて/}).click();
  await expect(page.getByRole('group',{name:'家事の簡単絞り込み'}).getByRole('button',{name:/すべて/})).toHaveAttribute('aria-pressed','true');
  await page.getByRole('button',{name:'‹ ホームに戻る',exact:true}).click();
  await expect(chores).toBeVisible();
  await nav.getByRole('button',{name:'ToDo',exact:true}).click();
  await page.getByRole('button',{name:'家事（掃除・履歴）',exact:true}).click();
  await page.getByRole('button',{name:'‹ ToDoに戻る',exact:true}).click();
  await expect(page.getByRole('heading',{name:'ToDoリスト 5件'})).toBeVisible();
  await nav.getByRole('button',{name:'暮らし',exact:true}).click();
  await page.getByRole('region',{name:'暮らしのメニュー'}).locator('.portal-tile').filter({hasText:'家事・消耗品'}).click();
  await page.getByRole('button',{name:'‹ 暮らしに戻る',exact:true}).click();
  await expect(page.getByRole('region',{name:'暮らしのメニュー'})).toBeVisible();
 }
 await page.goto(url+'&empty=1');
 await expect(page.locator('.daily-chore-attention')).toHaveCount(0);
});
