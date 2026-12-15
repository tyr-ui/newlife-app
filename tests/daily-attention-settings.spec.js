import {test,expect} from '@playwright/test';

test('日常ホームは期限超過の存在を色と記号で示し、件数の4列を保つ',async({page})=>{
 for(const [width,height] of [[320,568],[390,844]])for(const theme of ['light','dark']){
  await page.setViewportSize({width,height});
  await page.goto('/?demo=1&ui=live&home-layout=split&home-variant=daily&theme='+theme);
  const home=page.locator('.daily-home-review');
  const urgent=home.getByRole('button',{name:/^うち今日・期限超過/});
  await expect(urgent.locator('.daily-overdue-symbol')).toBeVisible();
  await expect(home.getByRole('button',{name:/^うち今後の期限付き/})).toContainText('明日以降');
  const result=await urgent.evaluate(el=>{
   const lum=rgb=>{const s=rgb.match(/\d+(?:\.\d+)?/g).slice(0,3).map(Number).map(n=>{const v=n/255;return v<=.04045?v/12.92:((v+.055)/1.055)**2.4});return .2126*s[0]+.7152*s[1]+.0722*s[2]};
   const cs=getComputedStyle(el),a=lum(cs.color),b=lum(cs.backgroundColor);
   const rects=[...el.parentElement.querySelectorAll('button')].map(x=>x.getBoundingClientRect());
   return {contrast:(Math.max(a,b)+.05)/(Math.min(a,b)+.05),horizontal:rects.length===4&&rects.every(r=>Math.abs(r.top-rects[0].top)<2&&r.height>=44),bottom:el.closest('.daily-home-review').getBoundingClientRect().bottom,nav:document.querySelector('nav[aria-label="主な画面"]').getBoundingClientRect().top,overflow:document.documentElement.scrollWidth>innerWidth+1};
  });
  expect(result.contrast).toBeGreaterThanOrEqual(4.5);
  expect(result.horizontal).toBe(true);
  expect(result.bottom).toBeLessThanOrEqual(result.nav+1);
  expect(result.overflow).toBe(false);
  await urgent.click();
  await expect(page.getByRole('heading',{name:/ToDoリスト 2件/})).toBeVisible();
 }
 await page.goto('/?demo=1&ui=live&home-layout=split&home-variant=daily&empty=1');
 await page.getByRole('navigation',{name:'主な画面'}).getByRole('button',{name:'ToDo',exact:true}).click();
 const form=page.getByRole('form',{name:'ToDoの直接追加'});
 await form.getByLabel('やることを入力').fill('架空の期限未定');
 await form.getByRole('button',{name:'追加',exact:true}).click();
 await page.getByRole('navigation',{name:'主な画面'}).getByRole('button',{name:'ホーム',exact:true}).click();
 await expect(page.locator('.daily-overdue-count')).toHaveCount(0);
});

test('旧portalの設定中は下部ナビの画面を選択済みにしない',async({page})=>{
 await page.goto('/?demo=1&concept=portal');
 const nav=page.getByRole('navigation',{name:'主な画面'});
 const settings=page.getByRole('button',{name:'設定・バックアップ',exact:true});
 await settings.click();
 await expect(nav.locator('[aria-current="page"]')).toHaveCount(0);
 await page.getByRole('button',{name:'‹ ホームに戻る',exact:true}).click();
 await expect(settings).toBeFocused();
});

test('AI相談の暮らし入口のみ／ホームにも1行の比較で高さと直接移動を確認する',async({page})=>{
 const url='/?demo=1&ui=live&home-layout=split&home-variant=daily&todo-purpose=compare';
 for(const [width,height,theme] of [[320,568,'dark'],[390,844,'light']]){
  await page.setViewportSize({width,height});
  const sizes={};
  for(const variant of ['directory','link']){
   await page.goto(url+'&theme='+theme+'&daily-ai='+variant);
   const home=page.locator('.daily-home-review');
   const link=home.getByRole('button',{name:'AIに相談する',exact:true});
   await expect(link).toHaveCount(variant==='link'?1:0);
   sizes[variant]=await home.evaluate(el=>el.getBoundingClientRect().height);
   const geometry=await home.evaluate(el=>({bottom:el.getBoundingClientRect().bottom,navTop:document.querySelector('nav[aria-label="主な画面"]').getBoundingClientRect().top,overflow:document.documentElement.scrollWidth>innerWidth+1}));
   sizes[variant+'Geometry']=geometry;
   expect(geometry.overflow).toBe(false);
   await page.screenshot({path:'test-results/ui-review/portal-compact-ai-'+variant+'-'+width+'-'+theme+'.png',animations:'disabled'});
   if(variant==='link'){
    expect((await link.boundingBox()).height).toBeGreaterThanOrEqual(44);
    await link.click();
    const ai=page.getByRole('region',{name:'AIに相談する'});
    await expect(ai.locator('summary').first()).toBeFocused();
    await expect(ai.getByLabel('相談目的')).toBeVisible();
   }else{
    await page.getByRole('navigation',{name:'主な画面'}).getByRole('button',{name:'暮らし',exact:true}).click();
    const ai=page.getByRole('region',{name:'AIに相談する'});
    await ai.locator('summary').first().click();
    await expect(ai.getByLabel('相談目的')).toBeVisible();
   }
  }
  console.log('DAILY_AI_COMPARISON '+JSON.stringify({width,height,theme,...sizes,delta:sizes.link-sizes.directory,taps:{directory:2,link:1}}));
  expect(sizes.link-sizes.directory).toBeGreaterThanOrEqual(44);
  expect(sizes.link-sizes.directory).toBeLessThanOrEqual(65);
 }
});
