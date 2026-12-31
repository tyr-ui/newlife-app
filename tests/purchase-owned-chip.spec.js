import {test,expect} from '@playwright/test';

// Demo goods scope: 28 items (検討中25・手配済み2・見送り1),
// ownership is an overlapping facet (1 item); 2 wishlist items stay outside.
test('購入・備品の状態チップは件数付きで所有・検討中・手配済み・見送りを切り替えられる',async({page})=>{
 for(const width of [320,390]){
  await page.setViewportSize({width,height:844});
  await page.goto('/?demo=1');
  await page.getByRole('navigation',{name:'主な画面'}).getByRole('button',{name:'暮らし',exact:true}).click();
  await page.getByRole('region',{name:'暮らしのメニュー'}).getByRole('button',{name:'購入・備品',exact:true}).click();
  await expect(page.getByRole('heading',{name:'購入・備品',exact:true})).toBeVisible();
  const chips=page.getByRole('group',{name:'購入状態の絞り込み'});
  const chip=name=>chips.getByRole('button',{name,exact:true});
  for(const name of ['全状態 28件','検討中 25件','手配済み 2件','所有・購入済み 1件','見送り 1件']){
    await expect(chip(name)).toBeVisible();
    expect((await chip(name).boundingBox()).height).toBeGreaterThanOrEqual(44);
  }
  await expect(chip('全状態 28件')).toHaveAttribute('aria-pressed','true');
  await expect(chips).toHaveAccessibleDescription('所有・購入済みは他の状態にも含まれます。');
  const readCount=async pattern=>Number((await chips.getByRole('button',{name:pattern}).textContent()).match(/(\d+)件$/)[1]);
  const states=await Promise.all([/^検討中 /,/^手配済み /,/^見送り /].map(readCount));
  expect(states.reduce((sum,count)=>sum+count,0)).toBe(await readCount(/^全状態 /));
  expect(await chips.evaluate(el=>getComputedStyle(el).overflowX)).toBe('auto');
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1)).toBe(true);

  // 所有・購入済み: only the received washer; the ordered fridge is 手配済み
  // but not owned yet, and wishlist items never leak into the goods scope.
  await chip('所有・購入済み 1件').click();
  await expect(chip('所有・購入済み 1件')).toHaveAttribute('aria-pressed','true');
  await expect(page.getByRole('heading',{name:'購入・備品',exact:true})).toBeVisible();
  await expect(page.getByText('全28件中1件表示',{exact:true})).toBeVisible();
  const rows=page.locator('.purchase-compact-row');
  await expect(rows).toHaveCount(1);
  await expect(rows.first()).toContainText('架空の洗濯機');
  await expect(page.getByText('架空の冷蔵庫',{exact:true})).toHaveCount(0);
  await expect(page.getByText('架空のデスクライト',{exact:true})).toHaveCount(0);

  await chip('手配済み 2件').click();
  await expect(rows).toHaveCount(2);
  await expect(page.getByText('架空の冷蔵庫',{exact:true})).toBeVisible();
  await expect(page.getByText('架空の洗濯機',{exact:true})).toBeVisible();
  await chip('見送り 1件').click();
  await expect(rows).toHaveCount(1);
  await expect(rows.first()).toContainText('架空の椅子');
  await chip('検討中 25件').click();
  await expect(page.getByText('全28件中25件表示',{exact:true})).toBeVisible();
  await expect(page.getByText('架空の洗濯機',{exact:true})).toHaveCount(0);
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1)).toBe(true);

  // Empty state keeps its way back, and chip counts follow the search.
  await chip('所有・購入済み 1件').click();
  await page.getByRole('searchbox',{name:'項目を検索'}).fill('存在しない品目');
  await expect(page.getByText('条件に一致する項目がありません。',{exact:true})).toBeVisible();
  await expect(chip('所有・購入済み 0件')).toBeVisible();
  await page.getByRole('button',{name:'絞り込みを解除',exact:true}).click();
  await expect(page.getByRole('searchbox',{name:'項目を検索'})).toHaveValue('');
  await expect(page.getByRole('heading',{name:'購入・備品',exact:true})).toBeVisible();
  await expect(chip('全状態 28件')).toHaveAttribute('aria-pressed','true');
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1)).toBe(true);
 }
});
