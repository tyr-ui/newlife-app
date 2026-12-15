import {test,expect} from '@playwright/test';

test('入居後モード比較は明示切替・本人端末保留・不正値復旧と予算の未入力を区別する',async({page})=>{
 for(const [width,height,theme] of [[320,568,'dark'],[390,844,'light']]){
  await page.setViewportSize({width,height});
  await page.goto('/?demo=1&ui=live&home-layout=split&home-variant=daily&post-move=compare&theme='+theme);
  const panel=page.getByRole('region',{name:'入居後モード比較'});
  await expect(panel).toBeVisible();
  await expect(panel.getByRole('status')).toContainText('引っ越し準備');
  await panel.getByRole('button',{name:'この端末では後で'}).click();
  await expect(panel.getByText('この端末では提案を保留しています。')).toBeVisible();
  await panel.getByLabel('操作する人').selectOption('B');
  await expect(panel.getByRole('button',{name:'日常生活に切り替える'})).toBeVisible();
  await panel.getByRole('button',{name:'日常生活に切り替える'}).click();
  await panel.getByRole('button',{name:'取り消す'}).click();
  await expect(panel.getByRole('status')).toContainText('引っ越し準備');
  await panel.getByRole('button',{name:'日常生活に切り替える'}).click();
  await panel.getByRole('button',{name:'共用モードを変更'}).click();
  await panel.getByLabel('操作する人').selectOption('A');
  await expect(panel.getByRole('status')).toContainText('日常生活 ／ 最終切替：B');
  await panel.getByLabel('入居日の状態').selectOption('changed');
  await expect(panel.getByRole('alert')).toContainText('現在の日常モードは維持');
  await panel.getByRole('button',{name:'引っ越し準備に戻す'}).click();
  await panel.getByRole('button',{name:'共用モードを変更'}).click();
  await expect(panel.getByRole('status')).toContainText('引っ越し準備 ／ 最終切替：A');
  await panel.getByRole('button',{name:'不正なモード値を再現'}).click();
  await expect(panel.getByRole('alert')).toContainText('モードを選び直してください');
  await panel.getByRole('button',{name:'引っ越し準備に戻す'}).click();
  await panel.getByRole('button',{name:'共用モードを変更'}).click();
  await expect(panel.getByRole('status')).toContainText('引っ越し準備');
  await expect(panel.getByLabel('残り見込み')).toHaveText('残り見込み：判明分50,000円＋未入力3件');
  await panel.getByLabel('金額の状態').selectOption('missing');
  await expect(panel.getByLabel('残り見込み')).toHaveText('残り見込み：未入力1件');
  await panel.getByLabel('金額の状態').selectOption('zero');
  await expect(panel.getByLabel('残り見込み')).toHaveText('残り見込み：0円');
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1)).toBe(true);
  await panel.screenshot({path:'test-results/ui-review/portal-compact-post-move-'+width+'-'+theme+'.png',animations:'disabled'});
  await page.reload();
  await expect(panel.getByRole('status')).toHaveText('共用モード：引っ越し準備');
 }
 await page.goto('/?demo=1&ui=live&home-layout=split&home-variant=daily');
 await expect(page.getByRole('region',{name:'入居後モード比較'})).toHaveCount(0);
});
