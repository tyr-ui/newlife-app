import {test,expect} from '@playwright/test';

// Inspect actual computed styles rather than the presence of a theme attribute.
async function contrast(locator){
 return locator.evaluate(el=>{
  const rgb=value=>(value.match(/[\d.]+/g)||[]).map(Number);
  const lum=values=>values.slice(0,3).map(v=>{const s=v/255;return s<=0.04045?s/12.92:((s+.055)/1.055)**2.4}).reduce((sum,v,i)=>sum+v*[.2126,.7152,.0722][i],0);
  const fg=rgb(getComputedStyle(el).color);
  let node=el,bg;
  while(node){const c=rgb(getComputedStyle(node).backgroundColor);if(c.length===3||c[3]===1){bg=c;break}if(c[3]>0)throw Error('Unexpected translucent surface');node=node.parentElement}
  if(!bg)throw Error('No opaque background');
  const a=lum(fg),b=lum(bg);return (Math.max(a,b)+.05)/(Math.min(a,b)+.05);
 });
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
   for(const selector of ['.live-home-hero h2','.hero-date','.hero-conclusion','.hero-counts button strong','.hero-counts button small','.portal-categories-live .portal-tile strong','.portal-categories-live .portal-tile small','.hero-due-chips button:not(:disabled)','.bottom-nav button[aria-current]']){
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
