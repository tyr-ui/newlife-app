import {test,expect} from '@playwright/test';

// Inspect actual computed styles rather than the presence of a theme attribute.
async function contrast(locator,pseudo=null){
 return locator.evaluate((el,pseudo)=>{
  const rgb=value=>(value.match(/[\d.]+/g)||[]).map(Number);
  const lum=values=>values.slice(0,3).map(v=>{const s=v/255;return s<=0.04045?s/12.92:((s+.055)/1.055)**2.4}).reduce((sum,v,i)=>sum+v*[.2126,.7152,.0722][i],0);
  const fg=rgb(getComputedStyle(el,pseudo).color);
  let node=el,bg;
  while(node){const c=rgb(getComputedStyle(node).backgroundColor);if(c.length===3||c[3]===1){bg=c;break}if(c[3]>0)throw Error('Unexpected translucent surface');node=node.parentElement}
  if(!bg)throw Error('No opaque background');
  const a=lum(fg),b=lum(bg);return (Math.max(a,b)+.05)/(Math.min(a,b)+.05);
 },pseudo);
}
test('新版ダークモードの文字・背景の実測コントラストと狭幅表示',async({page})=>{
 await page.goto('/?demo=1&ui=live');
 await page.getByRole('button',{name:'設定・バックアップ',exact:true}).click();
 await page.getByRole('button',{name:'ダークモードにする',exact:true}).click();
 const nav=page.getByRole('navigation',{name:'主な画面'});
 await nav.getByRole('button',{name:'ホーム',exact:true}).click();
 for(const width of [320,390]){
  await page.setViewportSize({width,height:700});
  for(const scale of ['100%','125%']){
   await page.evaluate(s=>document.documentElement.style.fontSize=s,scale);
   for(const selector of ['.live-home-hero h2','.hero-date','.hero-conclusion','.hero-counts button strong','.hero-counts button small','.portal-categories-live .portal-tile strong','.hero-due-chips button:not(:disabled)','.bottom-nav button[aria-current]']){
    const target=page.locator(selector).first();await expect(target).toBeVisible();expect(await contrast(target),selector).toBeGreaterThanOrEqual(4.5);
   }
   expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1)).toBe(true);
  }
 }
 // Preserve the subtitle contrast requirement in the supported two-column view.
 await page.evaluate(()=>document.documentElement.style.fontSize='100%');
 await page.getByRole('button',{name:'ホームの表示設定',exact:true}).click();
 await page.getByRole('group',{name:'ホームのタイル列数'}).getByRole('button',{name:'2列',exact:true}).click();
 await page.getByRole('button',{name:'表示設定を閉じる',exact:true}).click();
 for(const width of [320,390]){
  await page.setViewportSize({width,height:700});
  for(const scale of ['100%','125%']){
   await page.evaluate(s=>document.documentElement.style.fontSize=s,scale);
   for(const selector of ['.portal-categories-live .portal-tile strong','.portal-categories-live .portal-tile small']){
    const target=page.locator(selector).first();await expect(target).toBeVisible();expect(await contrast(target),selector).toBeGreaterThanOrEqual(4.5);
   }
   expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1)).toBe(true);
  }
 }
 await page.evaluate(()=>document.documentElement.style.fontSize='100%');
 await nav.getByRole('button',{name:'ToDo',exact:true}).click();
 const task=page.locator('.todo-toggle').first();await expect(task).toBeVisible();expect(await contrast(task)).toBeGreaterThanOrEqual(4.5);
 await page.getByRole('button',{name:'引っ越し準備',exact:true}).click();
 await page.getByRole('button',{name:'登録データ全体の重複整理',exact:true}).click();
 const audit=page.getByRole('region',{name:'登録データ全体の重複整理'});
 await expect(audit).toBeVisible();expect(await contrast(audit.getByRole('button',{name:'同一内容候補',exact:true}))).toBeGreaterThanOrEqual(4.5);
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1)).toBe(true);
});


test('ライトとダークの常時表示の日付・警告・入力と選択状態を測定',async({page})=>{
 await page.setViewportSize({width:320,height:700});await page.goto('/?demo=1&ui=live');
 const nav=page.getByRole('navigation',{name:'主な画面'});
 for(const theme of ['light','dark']){
  if(theme==='dark'){await page.getByRole('button',{name:'設定・バックアップ',exact:true}).click();await page.getByRole('button',{name:'ダークモードにする',exact:true}).click();await nav.getByRole('button',{name:'ホーム',exact:true}).click()}
  for(const selector of ['.hero-date','.hero-date time','.hero-conclusion','.hero-due-chips button:first-child strong']){const node=page.locator(selector).first();await expect(node).toBeVisible();expect(await contrast(node),theme+' '+selector).toBeGreaterThanOrEqual(4.5)}
  await nav.getByRole('button',{name:'ToDo',exact:true}).click();
  const form=page.getByRole('form',{name:'ToDoの直接追加'}),input=form.getByRole('textbox'),add=form.getByRole('button',{name:'追加',exact:true});
  await expect(input).toBeVisible();await expect(add).toBeDisabled();
  expect(await contrast(input,'::placeholder'),theme+' placeholder').toBeGreaterThanOrEqual(4.5);expect(await contrast(add),theme+' disabled').toBeGreaterThanOrEqual(4.5);expect(await add.evaluate(el=>getComputedStyle(el).opacity)).toBe('1');
  for(const state of ['true','false']){const chip=page.locator('.concept-chips button[aria-pressed="'+state+'"]').first();await expect(chip).toBeVisible();expect(await contrast(chip),theme+' chip '+state).toBeGreaterThanOrEqual(4.5)}
  await input.fill('架空の入力');await expect(add).toBeEnabled();expect(await contrast(input),theme+' typed input').toBeGreaterThanOrEqual(4.5);expect(await contrast(add),theme+' enabled').toBeGreaterThanOrEqual(4.5);await input.clear();
  await nav.getByRole('button',{name:'ホーム',exact:true}).click();
 }
});
