import {test,expect} from '@playwright/test';

const compact='/?demo=1&ui=live&home-layout=split&home-variant=daily&screens-density=compact';
test('コンパクト表示では初期画面に先頭の用事を出し、長文も詳細で全文を読める',async({page})=>{
 for(const [width,height] of [[320,568],[390,844]])for(const theme of ['light','dark']){
  await page.setViewportSize({width,height});
  await page.goto(compact+'&theme='+theme);
  const nav=page.getByRole('navigation',{name:'主な画面'});
  await nav.getByRole('button',{name:'ToDo',exact:true}).click();
  const first=page.locator('.todo-state-row').first();
  await expect(first).toBeVisible();
  await page.evaluate(()=>document.fonts.ready);
  const rect=await first.boundingBox(),bar=await nav.boundingBox();
  console.log('TODO_FIRST_ROW',{width,theme,top:rect.y,bottom:rect.y+rect.height,nav:bar.y});
  expect(rect.y).toBeGreaterThanOrEqual(0);
  expect(rect.y+rect.height).toBeLessThanOrEqual(bar.y);
  await expect(page.getByRole('button',{name:'完了済みを見る（0件）'})).toHaveCount(0);
  const title='日用品の購入前に確認すること'.repeat(10)+'最後まで表示';
  const form=page.getByRole('form',{name:'ToDoの直接追加'});
  await form.getByLabel('やることを入力').fill(title);
  await form.getByRole('button',{name:'追加',exact:true}).click();
  const receipt=page.getByRole('region',{name:'ToDoの追加結果'});
  await expect(receipt.getByRole('status')).toContainText('ToDoを追加しました。');
  await expect(receipt.getByRole('status')).toContainText(title);
  await expect(receipt).toBeFocused();
  await expect(receipt).toBeInViewport();
  const summary=receipt.locator('.todo-compact-title');
  const summaryLines=await summary.evaluate(el=>el.clientHeight/parseFloat(getComputedStyle(el).lineHeight));
  expect(summaryLines).toBeGreaterThan(0);
  expect(summaryLines).toBeLessThanOrEqual(1.1);
  const receiptRect=await receipt.boundingBox();
  console.log('TODO_RECEIPT_HEIGHT',{width,theme,height:receiptRect.height});
  expect(receiptRect.height).toBeLessThanOrEqual(128);
  expect(receiptRect.y).toBeGreaterThanOrEqual(0);
  expect(receiptRect.y+receiptRect.height).toBeLessThanOrEqual((await nav.boundingBox()).y);
  for(const control of await receipt.getByRole('button').all())expect((await control.boundingBox()).height).toBeGreaterThanOrEqual(44);
  await receipt.getByRole('button',{name:'追加したToDoを見る',exact:true}).click();
  const item=page.locator('.todo-state-row .concept-line').filter({hasText:title});
  await expect(item).toBeVisible();
  await expect(item).toHaveAccessibleName(new RegExp(title));
  await expect(item).toBeFocused();
  await expect(receipt).toHaveCount(0);
  const lines=await item.locator('.todo-compact-title').evaluate(el=>el.clientHeight/parseFloat(getComputedStyle(el).lineHeight));
  expect(lines).toBeGreaterThan(0);
  expect(lines).toBeLessThanOrEqual(2.1);
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1)).toBe(true);
  await item.click();
  await expect(page.getByRole('dialog').locator('input').filter({visible:true}).first()).toHaveValue(title);
 }
});

test('ホームからの絞り込み条件を折りたたみ中も表示し全件で解除できる',async({page})=>{
 await page.setViewportSize({width:320,height:568});
 await page.goto(compact+'&theme=dark');
 await page.getByRole('button',{name:/^うち今後の期限付き/}).click();
 const active=page.getByRole('status').filter({hasText:'絞り込み中：'});
 await expect(active).toHaveText('絞り込み中：今後の期限付き');
 const filter=page.getByText('絞り込み',{exact:true});
 await filter.click();
 await expect(page.getByRole('button',{name:'今後の期限付き',exact:true})).toHaveAttribute('aria-pressed','true');
 await page.getByRole('group',{name:'ToDoの種類'}).getByRole('button',{name:'手続き',exact:true}).click();
 await filter.click();
 await expect(active).toHaveText('絞り込み中：今後の期限付き ／ 手続き');
 await page.getByRole('button',{name:'全件',exact:true}).click();
 await expect(active).toHaveCount(0);
 await page.getByText('詳細追加',{exact:true}).click();
 await expect(page.getByRole('button',{name:'自由なToDo（詳細入力）を追加'})).toBeVisible();
 await page.evaluate(()=>document.documentElement.style.fontSize='125%');
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1)).toBe(true);
});

test('日常ホームの入居日は架空例と明記して実際の入居予定日と区別する',async({page})=>{
 await page.setViewportSize({width:320,height:568});
 await page.goto(compact+'&theme=dark');
 await expect(page.locator('.concept-move-date')).toContainText('入居日：（架空例）');
 await expect(page.locator('.daily-home-review').getByRole('button',{name:'入居日を設定・編集'})).toBeVisible();
});

test('絞り込み中の追加は全件への切替を明示し、通知から入力へ戻れる',async({page})=>{
 await page.setViewportSize({width:320,height:568});
 await page.goto(compact+'&theme=dark');
 await page.getByRole('navigation',{name:'主な画面'}).getByRole('button',{name:'ToDo',exact:true}).click();
 await page.getByRole('button',{name:'今日・7日以内',exact:true}).click();
 const form=page.getByRole('form',{name:'ToDoの直接追加'});
 await form.getByLabel('やることを入力').fill('架空の追加予定');
 await form.getByRole('button',{name:'追加',exact:true}).click();
 const receipt=page.getByRole('region',{name:'ToDoの追加結果'});
 await expect(receipt).toBeFocused();
 await expect(receipt.getByRole('status')).toContainText('絞り込みを解除して全件を表示中');
 await expect(page.getByRole('button',{name:'全件',exact:true})).toHaveAttribute('aria-pressed','true');
 await receipt.getByRole('button',{name:'閉じる',exact:true}).click();
 await expect(receipt).toHaveCount(0);
 await expect(form.getByLabel('やることを入力')).toBeFocused();
});
