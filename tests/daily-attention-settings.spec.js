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

test('日常ホームは未完了0件も表示し、入居予定日の未確定を明示する',async({page})=>{
 for(const [width,height,theme] of [[320,568,'dark'],[390,844,'light']]){
  await page.setViewportSize({width,height});
  await page.clock.setFixedTime(new Date('2026-12-15T03:00:00Z'));
  await page.goto('/?demo=1&ui=live&home-layout=split&home-variant=daily&todo-purpose=compare&empty=1&theme='+theme);
  const nav=page.getByRole('navigation',{name:'主な画面'}),home=page.locator('.daily-home-review');
  const counts=home.getByRole('region',{name:'未完了のToDo'});
  const buttons=counts.getByRole('button');
  await expect(buttons).toHaveCount(4);
  for(const button of await buttons.all())await expect(button).toContainText('0件');
  await expect(home.locator('.daily-overdue-symbol')).toHaveCount(0);
  await counts.getByRole('button',{name:'未完了 0件',exact:true}).click();
  await expect(page.getByRole('heading',{name:'ToDoリスト 0件'})).toBeVisible();
  await nav.getByRole('button',{name:'ホーム',exact:true}).click();
  // The existing date editor uses the same meta record as the old home.
  const trigger=home.getByRole('button',{name:'入居日を設定・編集',exact:true});
  await trigger.click();
  const modal=page.getByRole('dialog',{name:'ノート設定'});
  await modal.getByLabel('入居日',{exact:true}).fill('2027-01-16');
  await modal.getByLabel('入居日が確定した',{exact:true}).uncheck();
  await modal.getByRole('button',{name:'保存',exact:true}).click();
  await expect(modal).toHaveCount(0);
  const move=home.locator('.concept-move-date');
  await expect(move).toContainText('2027/01/16（未確定）');
  await expect(move).toContainText('あと32日');
  await trigger.click();
  await modal.getByLabel('入居日が確定した',{exact:true}).check();
  await modal.getByRole('button',{name:'保存',exact:true}).click();
  await expect(modal).toHaveCount(0);
  await expect(move).not.toContainText('未確定');
  await expect(move).toContainText('あと32日');
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1)).toBe(true);
 }
});
