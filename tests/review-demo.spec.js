import {test,expect} from '@playwright/test';
test('review demo uses the normal screens without login or production requests and resets',async({page})=>{
 const remote=[];
 await page.route('**/*',route=>{
  const url=new URL(route.request().url());
  if(url.origin==='http://localhost:4173')return route.continue();
  remote.push(url.origin);return route.abort();
 });
 await page.goto('/?demo=1&uid=ignored&household=ignored');
 await expect(page.getByText('デモ（架空データ・再読み込みで初期化）',{exact:true})).toBeVisible();
 await expect(page.getByRole('button',{name:'Googleでログイン'})).toHaveCount(0);
 await page.getByRole('navigation',{name:'主な画面'}).getByRole('button',{name:'買い物'}).click();
 await page.getByRole('button',{name:'＋ 買い物に追加'}).click();
 const dialog=page.getByRole('dialog');
 await dialog.getByLabel('商品名',{exact:true}).fill('架空の追加商品');
 await dialog.getByRole('button',{name:'保存',exact:true}).click();
 await expect(page.getByRole('region',{name:'品目の登録結果'})).toContainText('架空の追加商品');
 await page.getByRole('button',{name:'登録した品目を確認'}).click();
 await expect(dialog.getByLabel('商品名',{exact:true})).toHaveValue('架空の追加商品');
 await expect(dialog.getByText('家計簿に購入情報を渡す',{exact:true})).toHaveCount(0);
 await page.reload();
 await expect(page.getByText('デモ（架空データ・再読み込みで初期化）',{exact:true})).toBeVisible();
 await page.getByRole('navigation',{name:'主な画面'}).getByRole('button',{name:'買い物'}).click();
 await expect(page.getByText('架空の追加商品',{exact:true})).toHaveCount(0);
 expect(remote).toEqual([]);
});

test('compact home preserves checklist and purchase definitions at narrow widths',async({page})=>{
 await page.clock.setFixedTime(new Date('2026-12-10T03:00:00Z'));
 for(const width of [320,390]){
  await page.setViewportSize({width,height:700});
  await page.goto('/?demo=1');
  const section=page.getByRole('heading',{name:'期限のある予定',exact:true}).locator('..');
  await expect(section.getByRole('button',{name:'期限超過 1件を確認'})).toBeVisible();
  await expect(section.locator('ul.upcoming > li')).toHaveCount(1);
  await expect(section).toContainText('次の期限：架空の電気契約');
  await expect(section).toContainText('引っ越し準備 未完了 7件');
  await expect(section).toContainText('入居日未確定のため相対期限は未計算です。');
  await expect(page.getByText('実額入力済み 1/27件（購入対象）',{exact:true})).toBeVisible();
  await expect(page.getByText('金額未入力の品目を除く',{exact:true})).toBeVisible();
  const definition=page.getByText('未注文は購入対象・検討中を含みます。受取待ちと実額未入力は重なる場合があります。',{exact:true});
  await expect(definition).toBeVisible();
  expect(await definition.evaluate(el=>el.scrollWidth<=el.clientWidth)).toBe(true);
  await section.getByRole('button',{name:'期限超過 1件を確認'}).click();
  await expect(page.getByLabel('準備の期限')).toHaveValue('overdue');
  await page.getByRole('navigation',{name:'主な画面'}).getByRole('button',{name:'ホーム'}).click();
  await page.getByRole('button',{name:'未注文 25 件'}).click();
  await expect(page.getByLabel('状態',{exact:true})).toHaveValue('buy');
  await expect(page.getByText('購入対象・検討中を含む未注文の品目です。',{exact:true})).toBeVisible();
 }
});
