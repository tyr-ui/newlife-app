import {test,expect} from '@playwright/test';
test('架空デモの2列/3列比較は明示URL限定で正式な名前とタップ領域を維持する',async({page})=>{
 await page.setViewportSize({width:320,height:700});
 await page.goto('/?demo=1&ui=live');await expect(page.getByRole('group',{name:'架空デモのタイル列数'})).toHaveCount(0);
 await page.goto('/?demo=1&ui=live&tiles=compare');const home=page.getByRole('region',{name:'生活カテゴリ'}),controls=home.getByRole('group',{name:'架空デモのタイル列数'}),grid=home.locator('.portal-grid');
 const names=await grid.locator('.portal-tile strong').allTextContents(),labels=await grid.locator('.portal-tile').evaluateAll(nodes=>nodes.map(n=>n.getAttribute('aria-label')));
 const cols=()=>grid.evaluate(el=>getComputedStyle(el).gridTemplateColumns.split(' ').length);
 await expect(controls.getByRole('button',{name:'2列',exact:true})).toHaveAttribute('aria-pressed','true');expect(await cols()).toBe(2);
 await controls.getByRole('button',{name:'3列',exact:true}).click();
 for(const width of [320,390]){
  await page.setViewportSize({width,height:700});expect(await cols()).toBe(3);
  expect(await grid.locator('.portal-tile strong').allTextContents()).toEqual(names);
  expect(await grid.locator('.portal-tile').evaluateAll(nodes=>nodes.map(n=>n.getAttribute('aria-label')))).toEqual(labels);
  await expect(grid.locator('.portal-tile small')).toHaveCount(0);
  for(const scale of ['100%','125%']){
   await page.evaluate(s=>document.documentElement.style.fontSize=s,scale);
   for(const tile of await grid.locator('.portal-tile').all()){
    const box=await tile.boundingBox();expect(box.height).toBeGreaterThanOrEqual(64);
    const name=tile.locator('strong');expect(await name.evaluate(el=>parseFloat(getComputedStyle(el).fontSize))).toBeGreaterThanOrEqual(13);
    expect(await name.evaluate(el=>el.scrollWidth<=el.clientWidth+1)).toBe(true);
   }
   expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1)).toBe(true);
  }
  await page.evaluate(()=>document.documentElement.style.fontSize='100%');
 }
 await expect(home.getByRole('link',{name:/家計・資産/})).toHaveAttribute('href','https://futarikakeibo-f281b.web.app/?demo=1&balance=1');
 await controls.getByRole('button',{name:'2列',exact:true}).click();expect(await cols()).toBe(2);await expect(grid.locator('.portal-tile small')).toHaveCount(names.length);
 await page.goto('/?demo=1&ui=live');await expect(page.getByRole('group',{name:'架空デモのタイル列数'})).toHaveCount(0);
});

test('2列・3列のタイル寸法と名称折り返しを同一条件で記録する',async({page},testInfo)=>{
 await page.goto('/?demo=1&ui=live&tiles=compare');
 const home=page.getByRole('region',{name:'生活カテゴリ'}),grid=home.locator('.portal-grid'),controls=home.getByRole('group',{name:'架空デモのタイル列数'});
 const evidence=[];
 for(const width of [320,390]){
  await page.setViewportSize({width,height:700});
  for(const scale of ['100%','125%']){
   await page.evaluate(s=>document.documentElement.style.fontSize=s,scale);
   const pair=[];
   for(const columns of [2,3]){
    await controls.getByRole('button',{name:columns+'列',exact:true}).click();
    const result=await grid.evaluate(el=>{
     const rect=el.getBoundingClientRect();
     const tiles=[...el.querySelectorAll('.portal-tile')].map(tile=>{
      const name=tile.querySelector('strong'),r=tile.getBoundingClientRect(),range=document.createRange();
      range.selectNodeContents(name);
      const lines=new Set([...range.getClientRects()].filter(b=>b.width>0&&b.height>0).map(b=>Math.round(b.top))).size;
      return {name:name.textContent,width:Math.round(r.width),height:Math.round(r.height),top:Math.round(r.top-rect.top),lines,fontSize:parseFloat(getComputedStyle(name).fontSize)};
     });
     return {gridHeight:Math.round(rect.height),rows:new Set(tiles.map(t=>t.top)).size,tiles};
    });
    expect(result.tiles).toHaveLength(6);
    expect(result.rows).toBe(6/columns);
    expect(result.tiles.every(t=>t.height>=44&&t.lines>=1)).toBe(true);
    if(columns===3){expect(result.tiles.every(t=>t.height>=64&&t.fontSize>=13)).toBe(true);if(width===390&&scale==='100%')expect(result.tiles.every(t=>t.lines===1)).toBe(true)}
    pair.push({columns,...result});
    const screenshot=await grid.screenshot({animations:'disabled'});
    await testInfo.attach('tile-'+width+'-'+scale+'-'+columns,{body:screenshot,contentType:'image/png'});
   }
   evidence.push({width,scale,two:pair[0],three:pair[1],heightSaved:pair[0].gridHeight-pair[1].gridHeight});
  }
 }
 console.log('HOME_TILE_COMPARISON_EVIDENCE '+JSON.stringify(evidence));
 await testInfo.attach('home-tile-comparison',{body:JSON.stringify(evidence,null,2),contentType:'application/json'});
});

test('通常のホームは3列、端末設定から2列に戻せる',async({page})=>{
 for(const width of [320,390]){
  await page.setViewportSize({width,height:700});
  await page.goto('/?demo=1&ui=live');
  await page.evaluate(()=>localStorage.clear());
  await page.reload();
  const home=page.getByRole('region',{name:'生活カテゴリ'}),grid=home.locator('.portal-grid');
  const cols=()=>grid.evaluate(el=>getComputedStyle(el).gridTemplateColumns.split(' ').length);
  expect(await cols()).toBe(3);
  const names=await grid.locator('.portal-tile strong').allTextContents();
  await expect(grid.locator('.portal-tile small')).toHaveCount(0);
  await home.getByRole('button',{name:'ホームの表示設定',exact:true}).click();
  const settings=home.getByRole('group',{name:'ホームのタイル列数'});
  await settings.getByRole('button',{name:'2列',exact:true}).click();
  expect(await cols()).toBe(2);
  await expect(grid.locator('.portal-tile small')).toHaveCount(names.length);
  await page.reload();
  expect(await cols()).toBe(2);
  await home.getByRole('button',{name:'ホームの表示設定',exact:true}).click();
  await settings.getByRole('button',{name:'3列',exact:true}).click();
  expect(await cols()).toBe(3);
  await home.getByRole('button',{name:'表示設定を閉じる',exact:true}).click();
  expect(await grid.locator('.portal-tile strong').allTextContents()).toEqual(names);
  await page.evaluate(()=>document.documentElement.style.fontSize='125%');
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1)).toBe(true);
  await home.getByRole('button',{name:'すべての機能',exact:true}).click();
  await expect(page.getByRole('region',{name:'すべての機能'}).locator('.portal-tile')).toHaveCount(17);
  await expect(page.getByRole('region',{name:'すべての機能'}).locator('.portal-grid-three-demo')).toHaveCount(0);
 }
});

test('ホーム表示の初期化は選択した列数を維持する',async({page})=>{
 await page.setViewportSize({width:320,height:700});await page.goto('/?demo=1&ui=live');
 const home=page.getByRole('region',{name:'生活カテゴリ'}),grid=home.locator('.portal-grid');
 await home.getByRole('button',{name:'ホームの表示設定',exact:true}).click();
 const group=home.getByRole('group',{name:'ホームのタイル列数'});
 const two=group.getByRole('button',{name:'2列',exact:true});await two.click();
 expect((await two.boundingBox()).height).toBeGreaterThanOrEqual(44);
 const goods=home.getByRole('checkbox',{name:'家具・家電',exact:true});await goods.uncheck();
 await expect(grid.locator('.portal-tile')).toHaveCount(5);
 await home.getByRole('button',{name:'初期表示に戻す',exact:true}).click();
 await expect(two).toHaveAttribute('aria-pressed','true');await expect(goods).toBeChecked();
 await expect(grid.locator('.portal-tile')).toHaveCount(6);
 expect(await grid.evaluate(el=>getComputedStyle(el).gridTemplateColumns.split(' ').length)).toBe(2);
 await page.reload();expect(await grid.evaluate(el=>getComputedStyle(el).gridTemplateColumns.split(' ').length)).toBe(2);
});


test('前のホームの表示上限は6件目以降だけを明示し並び順と連動する',async({page})=>{
 for(const width of [320,390]){
  await page.setViewportSize({width,height:700});
  await page.goto('/?demo=1&ui=live&home-layout=split');
  await page.evaluate(()=>localStorage.clear());await page.reload();
  await page.getByRole('button',{name:'設定・バックアップ',exact:true}).click();
  const area=page.getByRole('region',{name:'画面の表示設定'});
  const settings=area.locator('.portal-settings');
  await settings.locator('summary').click();
  const selected=settings.locator('input[type=checkbox]:checked');
  await expect(selected).toHaveCount(6);
  const row=box=>box.locator('..');
  const badge=settings.locator('.portal-cap-note');
  await expect(badge).toHaveCount(1);
  await expect(row(selected.nth(5)).locator('.portal-cap-note')).toHaveCount(1);
  const last=await selected.nth(5).getAttribute('aria-label');
  await expect(selected.nth(5)).toHaveAccessibleDescription('6件目以降・ホームに表示されません');
  await settings.getByRole('button',{name:last+'を上へ',exact:true}).click();
  await expect(row(settings.getByRole('checkbox',{name:last,exact:true})).locator('.portal-cap-note')).toHaveCount(0);
  await expect(row(selected.nth(5)).locator('.portal-cap-note')).toHaveCount(1);
  await selected.first().uncheck();await expect(badge).toHaveCount(0);
  await page.evaluate(()=>document.documentElement.style.fontSize='150%');
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1)).toBe(true);
  await page.reload();await page.getByRole('button',{name:'設定・バックアップ',exact:true}).click();
  await settings.locator('summary').click();await expect(selected).toHaveCount(5);await expect(badge).toHaveCount(0);
 }
 await page.goto('/?demo=1&ui=live');
 await page.evaluate(()=>localStorage.clear());await page.reload();
 await page.getByRole('button',{name:'設定・バックアップ',exact:true}).click();
 const unlimited=page.getByRole('region',{name:'画面の表示設定'}).locator('.portal-settings');
 await unlimited.locator('summary').click();
 await expect(unlimited.locator('input[type=checkbox]:checked')).toHaveCount(6);
 await expect(unlimited.locator('.portal-cap-note')).toHaveCount(0);
});


test('設定のビルド情報は日常の設定操作より後に置き、識別子を確認できる',async({page})=>{
 await page.setViewportSize({width:320,height:700});
 await page.goto('/?demo=1&ui=live&home-layout=split&home-variant=daily');
 await page.getByRole('button',{name:'設定・バックアップ',exact:true}).click();
 const display=page.getByRole('region',{name:'画面の表示設定'});
 const info=page.getByRole('region',{name:'アプリ情報',exact:true});
 await expect(info).toHaveCount(1);
 await expect(info).toContainText('ビルド元：');
 await expect(info).toContainText('アセット識別子：');
 await expect(display.getByText(/ビルド元：/)).toHaveCount(0);
 expect(await info.evaluate(el=>Boolean(document.querySelector('[aria-label="画面の表示設定"]').compareDocumentPosition(el)&Node.DOCUMENT_POSITION_FOLLOWING))).toBe(true);
 expect(await info.evaluate(el=>Boolean([...document.querySelectorAll('button')].find(b=>b.textContent==='デモを終了').compareDocumentPosition(el)&Node.DOCUMENT_POSITION_FOLLOWING))).toBe(true);
 await page.evaluate(()=>document.documentElement.style.fontSize='150%');
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1)).toBe(true);
});
