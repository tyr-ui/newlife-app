import {test,expect} from '@playwright/test';

test('引っ越し準備の追加候補は時期別に確認でき、勝手に登録されない',async({page})=>{
 for(const width of [320,390]){
  await page.setViewportSize({width,height:700});await page.goto('/?demo=1&ui=live&empty=1');
  await page.getByRole('navigation',{name:'主な画面'}).getByRole('button',{name:'ToDo',exact:true}).click();
  await page.getByRole('button',{name:'引っ越し準備',exact:true}).click();
  const prep=page.getByRole('region',{name:'引っ越し準備チェックリスト'});
  const panel=prep.locator('details.data-card').filter({has:page.getByText('不足しやすい準備項目から追加',{exact:true})});
  await panel.getByText('不足しやすい準備項目から追加',{exact:true}).click();
  await expect(panel.getByRole('status')).toContainText('追加候補 20件');
  await expect(panel.getByRole('region',{name:'追加候補：入居前'})).toBeVisible();
  await panel.getByLabel('追加候補の時期').selectOption('purchase');
  await expect(panel.getByRole('region',{name:'追加候補：入居前'})).toHaveCount(0);
  const fridge=panel.getByRole('button',{name:'冷蔵庫の設置スペースを追加候補として開く',exact:true});
  await expect(fridge).toBeVisible();
  for(const title of ['居室の家具配置スペース','玄関収納の有効寸法','洗面所収納の有効寸法'])await expect(panel.getByRole('button',{name:title+'を追加候補として開く',exact:true})).toBeVisible();
  await panel.getByRole('button',{name:'玄関収納の有効寸法を追加候補として開く',exact:true}).click();
  const draft=page.getByRole('dialog');
  await expect(draft.getByLabel('採寸箇所',{exact:true})).toHaveValue('玄関収納の有効寸法');
  await expect(draft.getByLabel('採寸結果',{exact:true})).toHaveValue('');
  await draft.getByRole('button',{name:'閉じる',exact:true}).click();
  await expect(draft).toHaveCount(0);
  await expect(prep.getByText('未完了・未確認 0件 ／ 完了・確認済み 0件',{exact:true})).toBeVisible();
  const checkbox=panel.getByLabel('未登録候補だけ表示');await checkbox.check();const box=await checkbox.boundingBox();expect(box.width).toBeLessThanOrEqual(32);expect(box.height).toBeLessThanOrEqual(32);
  await expect(fridge).toBeVisible();
  await panel.getByLabel('追加候補の時期').selectOption('day');
  await expect(fridge).toHaveCount(0);
  await expect(panel.getByRole('button',{name:'鍵の受取・本数確認を追加候補として開く',exact:true})).toBeVisible();
  await expect(prep.getByText('未完了・未確認 0件 ／ 完了・確認済み 0件',{exact:true})).toBeVisible();
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1)).toBe(true);
  await expect(panel.getByText('別の部屋を測る場合は',{exact:false})).toBeVisible();
  await prep.getByText('＋ 準備項目を追加',{exact:true}).click();
  await prep.getByLabel('追加する準備の種類').selectOption('measurements');
  await prep.getByRole('button',{name:'追加する',exact:true}).click();
  await expect(draft.getByLabel('採寸箇所',{exact:true})).toBeVisible();
  await draft.getByLabel('採寸箇所',{exact:true}).fill('寝室の家具配置スペース');
  let prompt='';
  page.once('dialog',async d=>{prompt=d.message();await d.dismiss()});
  await draft.getByRole('button',{name:'閉じる',exact:true}).click();
  expect(prompt).toContain('未保存の入力があります');
  await expect(draft.getByLabel('採寸箇所',{exact:true})).toHaveValue('寝室の家具配置スペース');
  page.once('dialog',async d=>{prompt=d.message();await d.accept()});
  await draft.getByRole('button',{name:'閉じる',exact:true}).click();
  expect(prompt).toContain('破棄して閉じますか');
  await expect(draft).toHaveCount(0);
  await expect(prep.getByText('未完了・未確認 0件 ／ 完了・確認済み 0件',{exact:true})).toBeVisible();
 }
});
