import {expect,test} from '@playwright/test';

const base='/?demo=1&ui=live&home-layout=split&home-variant=daily&living-layout=custom&living-directory=unified';
const preview=base+'&contract-layout=deadlines';
async function openDirectory(page,url){
 await page.goto(url);
 await page.getByRole('navigation',{name:'主な画面'}).getByRole('button',{name:'暮らし',exact:true}).click();
 return page.getByRole('region',{name:'暮らしのメニュー'}).getByRole('button',{name:/保険・契約・保証/});
}

test('期限の比較は明示した暮らしデモのみ。未指定・空のデモに架空の期限を混ぜない',async({page})=>{
 const old=await openDirectory(page,base);
 await old.click();
 await expect(page.getByRole('region',{name:'準備中の機能'})).toContainText('期限・更新・保証管理は準備中');
 await expect(page.getByRole('dialog')).toHaveCount(0);
 await (await openDirectory(page,preview+'&empty=1')).click();
 const dialog=page.getByRole('dialog',{name:'保険・契約・保証'});
 await expect(dialog.getByRole('status')).toHaveText('該当する期限はありません。');
 await dialog.getByRole('button',{name:'保証',exact:true}).click();
 await expect(dialog.getByRole('article')).toHaveCount(0);
});

test('解約申出と満了を別の日付で示し、保証は備品を参照。閉じると入口に戻る',async({page})=>{
 await page.clock.setFixedTime(new Date('2026-12-15T01:00:00+09:00'));
 for(const [width,height] of [[320,568],[390,844]])for(const theme of ['light','dark']){
  await page.setViewportSize({width,height});
  const tile=await openDirectory(page,preview+'&theme='+theme);
  if(theme==='dark')await page.evaluate(()=>document.documentElement.style.fontSize='125%');
  const before=await page.evaluate(()=>JSON.stringify(localStorage));
  await tile.focus();
  await tile.press('Enter');
  const dialog=page.getByRole('dialog',{name:'保険・契約・保証'});
  const rows=dialog.getByRole('article');
  await expect(rows).toHaveCount(5);
  expect(await dialog.locator('time').evaluateAll(nodes=>nodes.map(n=>n.dateTime))).toEqual(['2026-12-15','2026-12-22','2026-12-29','2027-01-14']);
  await expect(rows.first()).toContainText('今日');
  await expect(rows.last()).toContainText('期限未定');
  await expect(dialog).not.toContainText('円');
  await expect(dialog.getByRole('textbox')).toHaveCount(0);
  const filter=kind=>dialog.getByRole('button',{name:kind,exact:true});
  await filter('契約').click();
  await expect(filter('契約')).toHaveAttribute('aria-pressed','true');
  await expect(rows).toHaveCount(3);
  await expect(rows.nth(0)).toContainText('解約申出期限');
  await expect(rows.nth(1)).toContainText('契約満了日');
  await expect(rows.filter({hasText:'架空の通信プラン'})).toHaveCount(2);
  await filter('保険').click();
  await expect(rows).toHaveCount(1);
  await expect(rows).toContainText('保険満了日');
  await filter('保証').click();
  await expect(rows).toHaveCount(1);
  await rows.locator('summary').click();
  await expect(rows).toContainText('架空の洗濯機');
  await expect(rows).toContainText('受取済み');
  expect(await dialog.evaluate(el=>el.scrollWidth<=el.clientWidth+1)).toBe(true);
  expect(await dialog.getByRole('group').getByRole('button').evaluateAll(nodes=>nodes.every(n=>n.getBoundingClientRect().height>=44))).toBe(true);
  await filter('すべて').click();
  await expect(rows).toHaveCount(5);
  if(theme==='light')await page.keyboard.press('Escape');
  else await dialog.getByRole('button',{name:'閉じる'}).click();
  await expect(tile).toBeFocused();
  await expect(tile).toBeInViewport();
  expect(await page.evaluate(()=>JSON.stringify(localStorage))).toBe(before);
 }
});
