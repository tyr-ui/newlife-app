import {test,expect} from '@playwright/test';

// Counts are scripted interaction events, NOT human taps/swipes or usability scores.
// Only explicit scrollIntoViewIfNeeded travel is measured, excluding layout shifts,
// focus-induced scrolling, navigation resets and any human exploration.
function meter(){
 const result={clicks:0,inputs:0,scrollOperations:0,scrollTravelPx:0};
 const positions=locator=>locator.evaluate(el=>{
  const ancestors=[];for(let p=el.parentElement;p;p=p.parentElement)if(p!==document.scrollingElement&&p.scrollHeight>p.clientHeight)ancestors.push(p.scrollTop);
  return [document.scrollingElement.scrollTop,...ancestors];
 });
 async function reveal(locator){
  await expect(locator).toBeVisible();
  const before=await positions(locator);
  await locator.scrollIntoViewIfNeeded();
  const after=await positions(locator);
  const travel=after.reduce((total,v,i)=>total+Math.abs(v-(before[i]??v)),0);
  if(travel>0.5){result.scrollOperations++;result.scrollTravelPx+=Math.round(travel)}
 }
 return {result,click:async locator=>{await reveal(locator);await locator.click();result.clicks++},fill:async(locator,value)=>{await reveal(locator);await locator.fill(value);result.inputs++},check:async locator=>{await reveal(locator);await locator.check();result.clicks++}};
}
for(const width of [320,390]){
 test('現行と試作の同一目的の操作計測 '+width+'px',async({page})=>{
  await page.setViewportSize({width,height:700});
  await page.clock.setFixedTime(new Date('2026-12-10T03:00:00Z'));
  const metrics=[];
  for(const concept of [false,true]){
   const url=concept?'/?demo=1&concept=plan':'/?demo=1&ui=legacy',variant=concept?'concept':'current';
   const nav=page.getByRole('navigation',{name:'主な画面'});
   const start=async()=>{await page.goto(url);await expect(nav).toBeVisible()};
   await start();
   // Same purchase outcome via the existing candidate form, not the ordinary
   // editor (which does not have the same price-adoption semantics).
   const buy=meter();
   if(concept)await buy.click(page.getByRole('button',{name:'商品を画像から登録',exact:true}));
   else{await buy.click(nav.getByRole('button',{name:'買い物',exact:true}));await buy.click(page.getByRole('button',{name:'画像からまとめて登録',exact:true}))}
   const dialog=page.getByRole('dialog',{name:'画像からまとめて登録'});
   await buy.click(dialog.getByRole('button',{name:'商品名・価格を手入力する',exact:true}));
   const card=dialog.locator('article.bulk-candidate');
   await buy.fill(card.getByLabel('品目名（必須）',{exact:true}),'架空比較ライト');
   await buy.fill(card.getByLabel('価格を直接入力（円）',{exact:true}),'12345');
   await buy.check(card.getByRole('radio',{name:'購入対象に含める',exact:true}));
   await buy.check(card.getByLabel('この候補の金額を仮予算に採用する',{exact:true}));
   await buy.click(card.getByRole('button',{name:'この候補を登録する',exact:true}));
   await expect(dialog).toHaveCount(0);
   const results=page.getByRole('region',{name:'画像・手入力の登録結果'});
   await expect(results).toContainText('新規登録／未分類／購入対象');
   await buy.click(results.getByRole('button',{name:'「架空比較ライト」を確認',exact:true}));
   const item=page.getByRole('dialog');
   await expect(item.getByLabel('商品名',{exact:true})).toHaveValue('架空比較ライト');
   await expect(item.getByLabel('仮予算（品目合計・円）',{exact:true})).toHaveValue('12345');
   metrics.push({width,height:700,variant,scenario:'purchase-review',...buy.result});
   await start();
   const deadline=meter();
   if(concept)await deadline.click(page.getByRole('region',{name:'要対応'}).getByRole('button',{name:/架空の手続き（期限超過）/}));
   else{await deadline.click(page.getByRole('button',{name:'期限超過 1件を確認',exact:true}));await deadline.click(page.getByRole('button',{name:'架空の手続き（期限超過）',exact:true}))}
   await expect(page.getByRole('dialog').getByLabel('手続き名',{exact:true})).toHaveValue('架空の手続き（期限超過）');
   metrics.push({width,height:700,variant,scenario:'overdue-detail',...deadline.result});
   await start();
   const chore=meter();
   if(concept)await chore.click(page.getByRole('region',{name:'要対応'}).getByRole('button',{name:/架空の定期掃除/}));
   else await chore.click(nav.getByRole('button',{name:'家事',exact:true}));
   const record=page.locator('article.record').filter({has:page.getByRole('heading',{name:'架空の定期掃除',exact:true})});
   await chore.click(record.getByRole('button',{name:'今日の完了を記録',exact:true}));
   await expect(page.getByTestId('chore-action-notice')).toContainText('「架空の定期掃除」の完了を記録しました。次回予定：2026-12-17。');
   metrics.push({width,height:700,variant,scenario:'chore-complete',...chore.result});
   // The due filter legitimately hides a newly completed recurring chore.
   // Verification of the persisted next date is outside the measured route.
   if(concept)await page.getByLabel('表示する家事').selectOption('all');
   await expect(record.getByRole('button',{name:'今日は完了済み',exact:true})).toBeDisabled();
   await expect(record).toContainText('次回：2026-12-17');
  }
  console.log('CONCEPT_COMPARISON '+JSON.stringify(metrics));
 });
}
