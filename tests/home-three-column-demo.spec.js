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