import {test,expect} from '@playwright/test';
test('カテゴリ型試作は既存入口・未実装の明示・非表示と順番の端末保存を分離する',async({page})=>{
 const remote=[];
 await page.route('**/*',route=>{if(new URL(route.request().url()).origin==='http://localhost:4173')return route.continue();remote.push(route.request().url());return route.abort()});
 await page.setViewportSize({width:320,height:700});
 await page.goto('/?demo=1&concept=portal');
 const section=page.getByRole('region',{name:'生活カテゴリ'});
 const grid=section.locator('.portal-grid');
 await expect(grid.locator('.portal-tile')).toHaveCount(6);
 await expect(grid.getByRole('link',{name:/献立・食材/})).toHaveAttribute('href','https://meallife.web.app/?demo=1');
 await expect(grid.getByRole('link',{name:/家計・資産/})).toHaveAttribute('href','https://futarikakeibo-f281b.web.app/?demo=1&balance=1');
 await section.getByRole('button',{name:'すべてのカテゴリ',exact:true}).click();
 await expect(grid.locator('.portal-tile')).toHaveCount(12);
 await grid.getByRole('button',{name:/結婚準備/}).click();
 await expect(section.getByRole('region',{name:'準備中の機能'})).toContainText('登録・共有・通知はまだできません');
 await section.getByRole('button',{name:'閉じる',exact:true}).click();
 await section.getByRole('button',{name:'ホーム表示に戻す',exact:true}).click();
 await section.getByText('ホームの表示・並び順を変更',{exact:true}).click();
 await section.getByRole('checkbox',{name:'家具・家電',exact:true}).uncheck();
 await section.getByRole('checkbox',{name:'契約・保険',exact:true}).check();
 await section.getByRole('button',{name:'家計・資産を上へ',exact:true}).click();
 await expect(grid.getByRole('button',{name:/家具・家電/})).toHaveCount(0);
 await expect(grid.getByRole('button',{name:/契約・保険/})).toBeVisible();
 await page.reload();
 await expect(grid.locator('.portal-tile')).toHaveCount(6);
 await expect(grid.getByRole('button',{name:/家具・家電/})).toHaveCount(0);
 await section.getByRole('button',{name:'すべてのカテゴリ',exact:true}).click();
 await grid.getByRole('button',{name:/家具・家電/}).click();
 await expect(page.getByRole('heading',{name:'買い物',exact:true})).toBeVisible();
 await page.getByRole('navigation',{name:'主な画面'}).getByRole('button',{name:'ホーム',exact:true}).click();
 await page.setViewportSize({width:390,height:700});
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
 await page.goto('/?demo=1&concept=plan');
 await expect(page.getByRole('region',{name:'生活カテゴリ'})).toHaveCount(0);
 expect(remote).toEqual([]);
});

test('AI相談は明示選択とプレビューを必須にし自動送信しない',async({page})=>{
 const remote=[];
 await page.route('**/*',route=>{if(new URL(route.request().url()).origin==='http://localhost:4173')return route.continue();remote.push(route.request().url());return route.abort()});
 await page.setViewportSize({width:320,height:700});
 await page.goto('/?demo=1&concept=portal');
 const section=page.getByRole('region',{name:'AIに相談する'});
 await section.getByText('相談内容を作成',{exact:true}).click();
 const preview=section.getByRole('button',{name:'内容をプレビュー',exact:true});
 await expect(preview).toBeDisabled();
 await section.getByLabel('相談目的',{exact:true}).selectOption('plan');
 await section.getByLabel('対象範囲',{exact:true}).selectOption('review-demo');
 await expect(preview).toBeDisabled();
 await section.getByRole('checkbox',{name:/架空の手続き（期限超過）/}).check();
 await preview.click();
 const text=section.getByLabel('相談用テキスト',{exact:true});
 const value=await text.inputValue();
 expect(value).toContain('架空の手続き（期限超過）');
 expect(value).not.toContain('架空の定期掃除');
 expect(value).not.toContain('架空のエアコン説明書');
 expect(value).not.toContain('メモ');
 expect(value).not.toContain('https://');
 await expect(section.getByRole('button',{name:'相談用テキストをコピー',exact:true})).toBeVisible();
 await section.getByLabel('相談目的',{exact:true}).selectOption('budget');
 await expect(text).toHaveCount(0);
 await expect(section.getByRole('button',{name:'相談用テキストをコピー',exact:true})).toHaveCount(0);
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
 expect(remote).toEqual([]);
});

test('ライト・ダークの切替は架空の入力とカテゴリ表示を維持し再読み込みしない',async({page})=>{
 await page.setViewportSize({width:320,height:700});
 await page.goto('/?demo=1&concept=portal&events=1');
 const root=page.locator('html'),section=page.getByRole('region',{name:'生活カテゴリ'});
 await expect(root).not.toHaveAttribute('data-review-theme','dark');
 await expect(page.locator('.concept-portal')).toHaveCSS('background-color','rgb(245, 247, 245)');
 await section.getByRole('button',{name:'すべてのカテゴリ',exact:true}).click();
 await expect(section.locator('.portal-tile')).toHaveCount(12);
 await page.evaluate(()=>{window.__themeDocumentMarker=true});
 await page.getByRole('button',{name:'ダーク配色に切替'}).click();
 await expect(root).toHaveAttribute('data-review-theme','dark');
 await expect(page.locator('.concept-portal')).toHaveCSS('background-color','rgb(17, 28, 25)');
 await expect(section.locator('.portal-tile')).toHaveCount(12);
 expect(await page.evaluate(()=>window.__themeDocumentMarker)).toBe(true);
 expect(new URL(page.url()).searchParams.get('events')).toBe('1');
 await page.getByRole('button',{name:'ライト配色に切替'}).click();
 await expect(root).not.toHaveAttribute('data-review-theme','dark');
 await expect(section.locator('.portal-tile')).toHaveCount(12);
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
});


test('ホームのカード比較案は旧版を保持し、主要入口とカテゴリの視認性を測定する',async({page},testInfo)=>{
 const remote=[];
 await page.route('**/*',route=>{if(new URL(route.request().url()).origin==='http://localhost:4173')return route.continue();remote.push(route.request().url());return route.abort()});
 const section=page.getByRole('region',{name:'生活カテゴリ'});
 const measure=async()=>page.evaluate(()=>{
  const bounds=selector=>{const r=document.querySelector(selector).getBoundingClientRect();return {top:Math.round(r.top),bottom:Math.round(r.bottom)}};
  return {entry:bounds('.concept-entry'),tile:bounds('.portal-tile'),nav:bounds('.bottom-nav'),overflow:document.documentElement.scrollWidth>innerWidth};
 });
 for(const width of [320,390]){
  await page.setViewportSize({width,height:700});
  await page.goto('/?demo=1&concept=portal&events=1');
  await expect(section.locator('.portal-tile').first()).toBeVisible();
  await expect(page.locator('.concept-entry')).toBeVisible();
  const old=await measure();
  await page.goto('/?demo=1&concept=portal&events=1&home=cards');
  await expect(page.getByRole('heading',{name:'今日の暮らし'})).toBeVisible();
  await expect(section.locator('.portal-tile')).toHaveCount(6);
  await expect(section.locator('.portal-symbol svg')).toHaveCount(6);
  const next=await measure();
  console.log('PORTAL_CARD_COMPARISON '+JSON.stringify({width,old,next}));
  expect(next.overflow).toBe(false);
  expect(next.tile.top).toBeLessThan(old.tile.top);
  const ai=page.getByRole('region',{name:'AIに相談する'});
  const aiBottom=await ai.evaluate(el=>Math.round(el.getBoundingClientRect().bottom));
  expect(aiBottom).toBeLessThanOrEqual(next.nav.top);
  await expect(page.locator('.dashboard-conclusion')).toContainText('期限超過');
  // Registration remains reachable without hiding alerts; record actual position
  // instead of requiring both the newly prioritised AI and registration to fit.
  console.log('PORTAL_CARD_AI '+JSON.stringify({width,aiBottom,entryBottom:next.entry.bottom,navTop:next.nav.top}));
  await ai.getByText('AIに相談する',{exact:true}).click();
  await expect(ai.getByLabel('相談目的',{exact:true})).toBeVisible();
  await ai.getByText('AIに相談する',{exact:true}).click();
  await testInfo.attach('portal-cards-'+width,{body:await page.screenshot(),contentType:'image/png'});
  const nav=page.getByRole('navigation',{name:'主な画面'});
  const counts=page.locator('.dashboard-counts');
  await counts.getByRole('button',{name:/期限超過/}).click();
  await expect(page.getByRole('button',{name:'期限超過',exact:true})).toHaveAttribute('aria-pressed','true');
  await page.getByRole('button',{name:'家事',exact:true}).click();
  await nav.getByRole('button',{name:'ホーム',exact:true}).click();
  await counts.getByRole('button',{name:/近日/}).click();
  await expect(page.getByRole('button',{name:'近日',exact:true})).toHaveAttribute('aria-pressed','true');
  await expect(page.getByRole('button',{name:'全種類',exact:true})).toHaveAttribute('aria-pressed','true');
  await expect(page.getByRole('heading',{name:/^期限超過 [0-9]+件$/})).toHaveCount(0);
  await nav.getByRole('button',{name:'ホーム',exact:true}).click();
  await page.getByRole('button',{name:'商品を画像から登録',exact:true}).click();
  await expect(page.getByRole('dialog',{name:'画像からまとめて登録'})).toBeVisible();
  await page.getByRole('dialog').getByRole('button',{name:'閉じる',exact:true}).click();
  await nav.getByRole('button',{name:'ホーム',exact:true}).click();
  await section.getByRole('button',{name:'すべてのカテゴリ',exact:true}).click();
  await section.getByRole('button',{name:/結婚準備/}).click();
  const eventDialog=page.getByRole('dialog',{name:'イベント管理（架空デモ）'});
  await expect(eventDialog.getByRole('region',{name:'ライフイベント管理試作'})).toBeVisible();
  await eventDialog.getByRole('region',{name:'ライフイベント管理試作'}).getByRole('button',{name:'閉じる',exact:true}).click();
  await expect(eventDialog).toHaveCount(0);
  await expect(section.getByRole('button',{name:/結婚準備/})).toBeVisible();
  await nav.getByRole('button',{name:'記録する',exact:true}).click();
  const add=page.getByRole('dialog',{name:'何を記録しますか？'});
  await expect(add.getByRole('region',{name:'画像から記録'}).getByRole('button',{name:'画像からまとめて登録'})).toBeVisible();
  await expect(add.getByRole('region',{name:'買い物・準備'}).getByRole('button',{name:'購入品を登録',exact:true})).toBeVisible();
  await expect(add.getByRole('region',{name:'暮らしの情報'}).getByRole('button',{name:'家事（掃除・消耗品）を開く'})).toBeVisible();
  await add.getByRole('button',{name:'閉じる',exact:true}).click();
  await expect(nav.getByRole('button',{name:'ホーム',exact:true})).toHaveAttribute('aria-current','page');
  await nav.getByRole('button',{name:'記録する',exact:true}).click();
  await add.getByRole('button',{name:'手続きを登録',exact:true}).click();
  await expect(page.getByRole('dialog').getByLabel('手続き名',{exact:true})).toBeVisible();
  await page.getByRole('dialog').getByRole('button',{name:'閉じる',exact:true}).click();
  await nav.getByRole('button',{name:'カテゴリ',exact:true}).click();
  await expect(page.getByRole('region',{name:'生活カテゴリ'}).locator('.portal-tile')).toHaveCount(12);
  await page.getByRole('button',{name:'購入予算・生活固定費を見る ›'}).click();
  await expect(page.getByRole('region',{name:'買い物予算'})).toBeVisible();
 }
 await page.setViewportSize({width:320,height:568});
 await page.goto('/?demo=1&concept=portal&home=cards&empty=1');
 await page.evaluate(()=>document.documentElement.style.fontSize='150%');
 expect((await measure()).overflow).toBe(false);
 await page.getByRole('button',{name:'商品を画像から登録',exact:true}).click();
 await expect(page.getByRole('dialog',{name:'画像からまとめて登録'})).toBeVisible();
 await page.getByRole('dialog').getByRole('button',{name:'閉じる',exact:true}).click();
 await page.goto('/?demo=1&ui=legacy');
 await expect(page.locator('.portal-dashboard')).toHaveCount(0);
 expect(remote).toEqual([]);
});


test('短縮ホームは記録入口をナビに集約しカテゴリ先頭を初期表示に近づける',async({page},testInfo)=>{
 for(const width of [320,390]){
  await page.setViewportSize({width,height:700});
  await page.goto('/?demo=1&concept=portal&events=1&home=cards');
  await expect(page.locator('.portal-tile').first()).toBeVisible();
  await expect(page.locator('.portal-ai')).toBeVisible();
  await expect(page.locator('.concept-intro')).toBeVisible();
  const measure=()=>page.evaluate(()=>({tile:Math.round(document.querySelector('.portal-tile').getBoundingClientRect().top),firstRowBottom:Math.round(Math.max(...Array.from(document.querySelectorAll('.portal-tile')).filter(el=>Math.abs(el.getBoundingClientRect().top-document.querySelector('.portal-tile').getBoundingClientRect().top)<2).map(el=>el.getBoundingClientRect().bottom))),aiTop:Math.round(document.querySelector('.portal-ai').getBoundingClientRect().top),aiBottom:Math.round(document.querySelector('.portal-ai').getBoundingClientRect().bottom),introBottom:Math.round(document.querySelector('.concept-intro').getBoundingClientRect().bottom),nav:Math.round(document.querySelector('.bottom-nav').getBoundingClientRect().top),overflow:document.documentElement.scrollWidth>innerWidth}));
  const old=await measure();
  await page.goto('/?demo=1&concept=portal&events=1&home=cards&density=compact');
  await expect(page.locator('.portal-compact')).toBeVisible();
  const next=await measure();
  console.log('PORTAL_COMPACT '+JSON.stringify({width,height:700,old,next}));
  expect(next.overflow).toBe(false);
  expect(next.firstRowBottom).toBeLessThanOrEqual(next.nav);
  expect(next.introBottom).toBeLessThan(next.aiTop);
  expect(next.aiBottom-next.aiTop).toBeGreaterThanOrEqual(44);
  expect(next.aiBottom).toBeLessThanOrEqual(next.tile);
  await expect(page.locator('.review-demo-banner')).toHaveCSS('position','static');
  console.log('PORTAL_BUILD '+JSON.stringify({width,stamp:await page.locator('.review-build-id').textContent()}));
  await page.screenshot({path:'test-results/ui-review/portal-compact-green-light-'+width+'.png',animations:'disabled'});
  const priority=page.locator('.dashboard-priority');
  await expect(priority).toContainText(/^期限超過：.+/);
  await expect(priority.locator('time')).toHaveAttribute('datetime',/^\d{4}-\d{2}-\d{2}$/);
  await expect(priority).toBeInViewport();
  await priority.click();
  // A task opens its existing editor, a chore opens the existing due list.
  if(await page.getByRole('dialog').count())await page.getByRole('dialog').getByRole('button',{name:'閉じる',exact:true}).click();
  await page.getByRole('navigation',{name:'主な画面'}).getByRole('button',{name:'ホーム',exact:true}).click();
  await expect(priority).toBeVisible();
  await expect(page.locator('.concept-entry')).toHaveCount(0);
  await expect(page.getByRole('region',{name:'AIに相談する'})).toBeVisible();
  await testInfo.attach('compact-'+width,{body:await page.screenshot(),contentType:'image/png'});
  const nav=page.getByRole('navigation',{name:'主な画面'});
  await nav.getByRole('button',{name:'記録する',exact:true}).click();
  await expect(page.getByRole('dialog',{name:'何を記録しますか？'}).getByRole('button',{name:'画像からまとめて登録'})).toBeVisible();
  await page.getByRole('dialog').getByRole('button',{name:'閉じる',exact:true}).click();
  await page.getByRole('region',{name:'生活カテゴリ'}).getByRole('button',{name:/家具・家電/}).click();
  await page.getByRole('button',{name:'購入予算・生活固定費を見る ›'}).click();
  await expect(page.getByRole('region',{name:'買い物予算'})).toBeVisible();
  for(const [palette,theme] of [['neutral','light'],['green','dark'],['neutral','dark']]){
   await page.goto('/?demo=1&concept=portal&events=1&home=cards&density=compact&palette='+palette+'&theme='+theme);
   await expect(page.locator('.portal-compact')).toBeVisible();
   if(palette==='neutral')await expect(page.locator('.portal-neutral-nav')).toBeVisible();
   const bounds=await measure();
   expect(bounds.overflow).toBe(false);
   expect(bounds.firstRowBottom).toBeLessThanOrEqual(bounds.nav);
   expect(bounds.aiBottom).toBeLessThanOrEqual(bounds.tile);
   console.log('PORTAL_PALETTE '+JSON.stringify({width,palette,theme,...bounds}));
   await page.screenshot({path:'test-results/ui-review/portal-compact-'+palette+'-'+theme+'-'+width+'.png',animations:'disabled'});
  }
 }
});


test('短縮ホームの記録シートは元の画面の上に開き取消で元の表示を維持する',async({page})=>{
 for(const width of [320,390]){
  await page.setViewportSize({width,height:700});
  await page.goto('/?demo=1&concept=portal&events=1&home=cards&density=compact');
  const nav=page.getByRole('navigation',{name:'主な画面'}),home=nav.getByRole('button',{name:'ホーム',exact:true}),add=nav.getByRole('button',{name:'記録する',exact:true}),sheet=page.getByRole('dialog',{name:'何を記録しますか？'});
  const region=page.getByRole('region',{name:'生活カテゴリ'});
  await region.getByRole('button',{name:'すべてのカテゴリ',exact:true}).click();
  const before=await page.evaluate(()=>window.scrollY);
  await add.click();await sheet.getByRole('button',{name:'購入品を登録',exact:true}).click();
  const editor=page.getByRole('dialog');await expect(editor).toBeVisible();
  await editor.getByRole('button',{name:'閉じる',exact:true}).click();
  await expect(home).toHaveAttribute('aria-current','page');
  await expect(region.locator('.portal-tile')).toHaveCount(12);
  expect(Math.abs(await page.evaluate(()=>window.scrollY)-before)).toBeLessThanOrEqual(4);
  await add.click();await sheet.getByRole('button',{name:'画像からまとめて登録',exact:true}).click();
  const ocr=page.getByRole('dialog',{name:'画像からまとめて登録'});await expect(ocr.getByLabel('読み取り対象',{exact:true})).toHaveValue('auto');
  await ocr.getByRole('button',{name:'閉じる',exact:true}).click();
  await expect(home).toHaveAttribute('aria-current','page');
  await expect(region.locator('.portal-tile')).toHaveCount(12);
  expect(Math.abs(await page.evaluate(()=>window.scrollY)-before)).toBeLessThanOrEqual(4);
  await nav.getByRole('button',{name:'カテゴリ',exact:true}).click();
  await add.click();await sheet.getByRole('button',{name:'購入品を登録',exact:true}).click();
  await editor.getByRole('button',{name:'閉じる',exact:true}).click();
  await expect(nav.getByRole('button',{name:'カテゴリ',exact:true})).toHaveAttribute('aria-current','page');
 }
});

test('短縮ホームはスクロール後もデモ帯と下部ナビが本文を隠さない',async({page})=>{
 for(const width of [320,390]){
  await page.setViewportSize({width,height:700});
  await page.goto('/?demo=1&concept=portal&events=1&home=cards&density=compact');
  await expect(page.locator('.portal-compact')).toBeVisible();
  await page.evaluate(()=>window.scrollTo(0,document.body.scrollHeight));
  const bounds=await page.evaluate(()=>{
   const nav=document.querySelector('.bottom-nav').getBoundingClientRect();
   const tiles=[...document.querySelectorAll('.portal-tile')];
   const last=tiles[tiles.length-1].getBoundingClientRect();
   const banner=document.querySelector('.review-demo-banner');
   const scroller=document.scrollingElement, content=document.querySelector('main.content'), portal=document.querySelector('.portal-compact');
   const lastAction=portal.querySelector('.portal-categories > button:last-child').getBoundingClientRect();
   return {navTop:Math.round(nav.top),lastActionBottom:Math.round(lastAction.bottom),lastTileBottom:Math.round(last.bottom),bannerPosition:getComputedStyle(banner).position,overflow:document.documentElement.scrollWidth>innerWidth,scrollY:window.scrollY,maxScrollY:Math.max(0,scroller.scrollHeight-scroller.clientHeight),documentHeight:scroller.scrollHeight,viewportHeight:innerHeight,contentPaddingBottom:getComputedStyle(content).paddingBottom,portalPaddingBottom:getComputedStyle(portal).paddingBottom,bodyPaddingBottom:getComputedStyle(document.body).paddingBottom};
  });
  console.log('PORTAL_SCROLL_OVERLAP '+JSON.stringify({width,...bounds}));
  expect(Math.abs(bounds.scrollY-bounds.maxScrollY)).toBeLessThanOrEqual(1);
  expect(bounds.overflow).toBe(false);
  expect(bounds.bannerPosition).toBe('static');
  expect(bounds.lastTileBottom).toBeLessThanOrEqual(bounds.navTop);
  expect(bounds.lastActionBottom).toBeLessThanOrEqual(bounds.navTop);
  expect(bounds.navTop-bounds.lastActionBottom).toBeLessThanOrEqual(40);
  expect(parseFloat(bounds.contentPaddingBottom)).toBeLessThan(136);
 }
});
