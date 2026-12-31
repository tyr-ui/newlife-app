import {test,expect} from '@playwright/test';

for(const [width,theme] of [[320,'dark'],[390,'light']]){
 test('記録は追加ボタンとして分離され現在地を変えない '+width,async({page,baseURL})=>{
  await page.route('**/*',route=>new URL(route.request().url()).origin===new URL(baseURL).origin?route.continue():route.abort());
  await page.setViewportSize({width,height:844});
  await page.goto('/?demo=1&theme='+theme);
  const nav=page.getByRole('navigation',{name:'主な画面'});
  const record=nav.getByRole('button',{name:'記録',exact:true});
  await expect(record).toHaveAttribute('aria-haspopup','dialog');
  await expect(record).toHaveAttribute('aria-expanded','false');
  await expect(record).not.toHaveAttribute('aria-current','page');
  await expect(nav.locator('[aria-current="page"]')).toHaveCount(1);
  // バッジは塗りつぶし円で、タブの現在地表現（上辺バー）とは別系統
  const badge=record.locator('.nav-add-badge');
  const style=await badge.evaluate(el=>{const s=getComputedStyle(el);return{bg:s.backgroundColor,color:s.color,radius:s.borderTopLeftRadius,width:el.getBoundingClientRect().width}});
  expect(style.bg).not.toBe('rgba(0, 0, 0, 0)');
  expect(style.color).not.toBe(style.bg);
  expect(parseFloat(style.radius)).toBeGreaterThanOrEqual(style.width/2-1);
  await record.click();
  await expect(page.getByRole('dialog',{name:'何を記録しますか？'})).toBeVisible();
  await expect(record).toHaveAttribute('aria-expanded','true');
  await expect(nav.locator('[aria-current="page"]')).toHaveCount(1);
  await page.getByRole('dialog',{name:'何を記録しますか？'}).getByRole('button',{name:'閉じる',exact:true}).click();
  await expect(record).toHaveAttribute('aria-expanded','false');
  await expect(record).toBeFocused();
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1)).toBe(true);
 });

 test('ホームの近道から暮らし配下へ直接入り見出しが入口名と一致する '+width,async({page,baseURL})=>{
  await page.route('**/*',route=>new URL(route.request().url()).origin===new URL(baseURL).origin?route.continue():route.abort());
  const cases=[
   [/^住まい/,async()=>{await expect(page.getByRole('dialog',{name:'住まい',exact:true})).toBeVisible()}],
   [/^購入・備品/,async()=>{await expect(page.getByRole('heading',{name:'購入・備品',exact:true})).toBeVisible()}],
   [/^家事/,async()=>{await expect(page.getByRole('heading',{name:'定期家事・メンテナンス',exact:true})).toBeVisible()}],
   [/^固定費/,async()=>{await expect(page.getByRole('heading',{name:'固定費',exact:true})).toBeVisible()}],
   [/^保険・契約・保証/,async()=>{await expect(page.getByRole('dialog',{name:'保険・契約・保証',exact:true})).toBeVisible()}],
  ];
  for(const [name,check] of cases){
   await page.setViewportSize({width,height:844});
   await page.goto('/?demo=1&theme='+theme);
   const shortcuts=page.getByRole('region',{name:'暮らしの近道'});
   await expect(shortcuts).toBeVisible();
   await shortcuts.getByRole('button',{name}).click();
   await check();
   const nav=page.getByRole('navigation',{name:'主な画面'});
   await expect(nav.getByRole('button',{name:'暮らし',exact:true})).toHaveAttribute('aria-current','page');
   await expect(nav.locator('[aria-current="page"]')).toHaveCount(1);
   expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1)).toBe(true);
  }
 });

 test('近道既定は連絡帳入り・連絡先なしの6件で、連絡先は編集から戻して入れる '+width,async({page,baseURL})=>{
  await page.route('**/*',route=>new URL(route.request().url()).origin===new URL(baseURL).origin?route.continue():route.abort());
  await page.setViewportSize({width,height:844});
  await page.goto('/?demo=1&theme='+theme);
  const shortcuts=page.getByRole('region',{name:'暮らしの近道'});
  await expect(shortcuts.locator('.home-shortcut-tile')).toHaveCount(6);
  const notebook=shortcuts.getByRole('button',{name:/^連絡帳/});
  await expect(notebook).toBeVisible();
  await expect(notebook).toBeDisabled(); // 通常デモでは専用デモ案内のみ
  await expect(shortcuts.getByRole('button',{name:/^連絡先/})).toHaveCount(0);
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1)).toBe(true);
  await shortcuts.getByRole('button',{name:'編集',exact:true}).click();
  await shortcuts.getByRole('checkbox',{name:'連絡先',exact:true}).check();
  await shortcuts.getByRole('button',{name:'編集を終える'}).click();
  await shortcuts.getByRole('button',{name:/^連絡先/}).click();
  await expect(page.getByRole('heading',{name:'連絡先',exact:true})).toBeVisible();
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1)).toBe(true);
 });
}

test('契約から生活メモへ入り件数の差が説明される',async({page})=>{
 await page.setViewportSize({width:320,height:844});
 await page.goto('/?demo=1&theme=dark');
 const nav=page.getByRole('navigation',{name:'主な画面'});
 await nav.getByRole('button',{name:'暮らし',exact:true}).click();
 const menu=page.getByRole('region',{name:'暮らしのメニュー'});
 await expect(menu.getByRole('button',{name:/^家事 掃除・消耗品/})).toBeVisible();
 await menu.getByRole('button',{name:/^保険・契約・保証/}).click();
 const contracts=page.getByRole('dialog',{name:'保険・契約・保証',exact:true});
 await contracts.getByRole('button',{name:'生活メモ（契約・設備）を見る ›',exact:true}).click();
 await expect(page.getByRole('heading',{name:'生活メモ',exact:true})).toBeVisible();
 const usage=page.getByRole('group',{name:'用途'});
 await expect(usage.getByRole('button',{name:'生活メモ 2件',exact:true})).toHaveAttribute('aria-pressed','true');
 await expect(usage.getByRole('button',{name:'固定費・見積もり 1件',exact:true})).toHaveAttribute('aria-pressed','false');
 await expect(usage.getByRole('button',{name:'すべて 3件',exact:true})).toHaveAttribute('aria-pressed','false');
 await expect(page.getByText(/「すべて」は固定費・見積もり1件を含む合計/)).toBeVisible();
 await usage.getByRole('button',{name:'すべて 3件',exact:true}).click();
 await expect(page.getByRole('heading',{name:'生活情報',exact:true})).toBeVisible();
 await expect(usage.getByRole('button',{name:'すべて 3件',exact:true})).toHaveAttribute('aria-pressed','true');
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1)).toBe(true);
});

test('家事入口名が掃除を含むことを示し同じ履歴へ入る',async({page})=>{
 await page.setViewportSize({width:390,height:844});
 await page.goto('/?demo=1&theme=light');
 const nav=page.getByRole('navigation',{name:'主な画面'});
 await nav.getByRole('button',{name:'ToDo',exact:true}).click();
 await page.getByRole('button',{name:'家事（掃除・履歴）',exact:true}).click();
 await expect(page.getByRole('heading',{name:'定期家事・メンテナンス',exact:true})).toBeVisible();
 await nav.getByRole('button',{name:'記録',exact:true}).click();
 const dialog=page.getByRole('dialog',{name:'何を記録しますか？'});
 await expect(dialog.getByRole('button',{name:'家事（掃除・消耗品）を開く',exact:true})).toBeVisible();
 await expect(dialog.getByRole('button',{name:/^生活メモを登録/})).toHaveCount(0); // その他の記録内なので未展開では見えない
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1)).toBe(true);
});
