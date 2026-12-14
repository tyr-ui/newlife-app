import {test,expect} from '@playwright/test';

test('画面の余白を減らし直接入力を横並びにしてもToDo操作を保持する',async({page})=>{
 const url='/?demo=1&ui=live&home-layout=split&home-variant=daily';
 for(const [width,theme] of [[320,'light'],[390,'dark']]){
  await page.setViewportSize({width,height:700});
  const open=async compact=>{
   await page.goto(url+'&theme='+theme+(compact?'&screens-density=compact':''));
   await page.getByRole('navigation',{name:'主な画面'}).getByRole('button',{name:'ToDo',exact:true}).click();
   await expect(page.getByRole('form',{name:'ToDoの直接追加'})).toBeVisible();
  };
  const measure=()=>page.getByRole('form',{name:'ToDoの直接追加'}).evaluate(el=>{
   const input=el.querySelector('input').getBoundingClientRect(),button=el.querySelector('button').getBoundingClientRect();
   return {height:el.getBoundingClientRect().height,input:input.height,button:button.height,row:Math.abs(input.bottom-button.bottom)<2,overflow:document.documentElement.scrollWidth>innerWidth+1};
  });
  await open(false);const before=await measure();
  await open(true);const after=await measure();
  expect(after.height).toBeLessThan(before.height);expect(after.row).toBe(true);
  expect(after.input).toBeGreaterThanOrEqual(44);expect(after.button).toBeGreaterThanOrEqual(44);expect(after.overflow).toBe(false);
  const form=page.getByRole('form',{name:'ToDoの直接追加'});
  await form.getByLabel('やることを入力').fill('架空の余白比較用ToDo');
  await form.getByRole('button',{name:'追加',exact:true}).click();
  await expect(page.getByRole('button',{name:'架空の余白比較用ToDoを完了',exact:true})).toBeVisible();
  await page.getByRole('navigation',{name:'主な画面'}).getByRole('button',{name:'暮らし',exact:true}).click();
  await expect(page.getByRole('region',{name:'すべての機能'})).toBeVisible();
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1)).toBe(true);
  await page.getByRole('navigation',{name:'主な画面'}).getByRole('button',{name:'ホーム',exact:true}).click();
  await expect(page.locator('main.compact-screens-demo')).toHaveCount(0);
 }
});
