import {test,expect} from '@playwright/test';

test('買い物のホーム件数と状態選択は品目一覧に着地し、明示した分類表示は往復で保持する',async({page})=>{
 for(const width of [320,390]){
  await page.setViewportSize({width,height:700});
  await page.goto('/?demo=1&ui=legacy');
  const nav=page.getByRole('navigation',{name:'主な画面'});
  const categories=page.getByLabel('分類一覧',{exact:true});
  const status=page.getByLabel('状態',{exact:true});
  const search=page.getByRole('searchbox');
  const group=page.getByLabel('分類',{exact:true});
  await nav.getByRole('button',{name:'買い物',exact:true}).click();
  await expect(page.getByRole('region',{name:'一覧の管理・確認'})).toBeVisible();
  await expect(page.getByText('生活必需品の登録確認',{exact:false})).toHaveCount(0);
  await search.fill('冷蔵庫');
  await group.selectOption('家電');
  await nav.getByRole('button',{name:'ホーム',exact:true}).click();
  await page.getByRole('button',{name:/所有・購入済み .*一覧を表示/}).click();
  await expect(status).toHaveValue('owned');
  await expect(search).toHaveValue('');
  await expect(group).toHaveValue('');
  await expect(categories).toHaveCount(0);
  await expect(page.locator('.record-list')).toBeVisible();
  await page.getByRole('button',{name:'分類一覧を表示',exact:true}).click();
  await expect(categories).toBeVisible();
  await expect(categories).toContainText('分類一覧（絞り込み中：所有・購入済み）');
  await nav.getByRole('button',{name:'ホーム',exact:true}).click();
  await nav.getByRole('button',{name:'買い物',exact:true}).click();
  await expect(categories).toBeVisible();
  await expect(status).toHaveValue('owned');
  await status.selectOption('consider');
  await expect(categories).toHaveCount(0);
  await expect(page.locator('.record-list')).toBeVisible();
  await status.selectOption('');
  await expect(categories).toHaveCount(0);
  for(const [name,value] of [['未注文','buy'],['受取待ち','receive'],['実額未入力','amount']]){
   await nav.getByRole('button',{name:'ホーム',exact:true}).click();
   await page.getByRole('button',{name:new RegExp('^'+name+' [0-9]+ 件$')}).click();
   await expect(status).toHaveValue(value);
   await expect(categories).toHaveCount(0);
   await expect(page.locator('.record-list')).toBeVisible();
  }
 }
});

test('買い物の0件表示は条件とその場解除を提供し、並び順を保持する',async({page})=>{
 await page.goto('/?demo=1&ui=legacy');
 await page.getByRole('navigation',{name:'主な画面'}).getByRole('button',{name:'買い物',exact:true}).click();
 const search=page.getByRole('searchbox'),group=page.getByLabel('分類',{exact:true}),status=page.getByLabel('状態',{exact:true}),sort=page.getByLabel('並び順');
 await group.selectOption('家電');
 await status.selectOption('owned');
 await sort.selectOption('amount');
 await search.fill('存在しない架空商品');
 const empty=page.getByRole('region',{name:'買い物の検索結果'});
 await expect(empty).toContainText('検索：存在しない架空商品 ／ 分類：家電 ／ 状態：所有・購入済み');
 await empty.getByRole('button',{name:'絞り込みを解除',exact:true}).click();
 await expect(search).toHaveValue('');
 await expect(group).toHaveValue('');
 await expect(status).toHaveValue('');
 await expect(sort).toHaveValue('amount');
 await expect(page.locator('.record-list')).toBeVisible();
 await expect(empty).toHaveCount(0);
});
