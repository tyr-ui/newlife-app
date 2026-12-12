import {test,expect} from '@playwright/test';
test('review demo uses the normal screens without login or production requests and resets',async({page})=>{
 const remote=[];
 await page.route('**/*',route=>{
  const url=new URL(route.request().url());
  if(url.origin==='http://localhost:4173')return route.continue();
  remote.push(url.origin);return route.abort();
 });
 await page.goto('/?demo=1&ui=legacy&uid=ignored&household=ignored');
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
  await page.goto('/?demo=1&ui=legacy');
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


test('買い物の画像登録は対象・方式を折りたたみ、手動変更を次回へ持ち越さない',async({page})=>{
 await page.setViewportSize({width:320,height:700});
 await page.goto('/?demo=1&ui=legacy');
 await page.getByRole('navigation',{name:'主な画面'}).getByRole('button',{name:'買い物'}).click();
 const open=page.getByRole('button',{name:'画像からまとめて登録',exact:true});
 await open.click();
 const dialog=page.getByRole('dialog',{name:'画像からまとめて登録'});
 const mode=dialog.getByLabel('読み取り対象',{exact:true});
 await expect(dialog.getByText('現在の読み取り対象：商品のみ',{exact:true})).toBeVisible();
 await expect(dialog.getByLabel('まとめて読み取る画像')).toBeVisible();
 await expect(mode).toBeHidden();
 await dialog.getByText('読み取り設定（対象・方式）',{exact:true}).click();
 await mode.selectOption('price');
 await expect(dialog.getByText('現在の読み取り対象：金額だけ',{exact:true})).toBeVisible();
 await dialog.getByRole('button',{name:'閉じる',exact:true}).click();
 await open.click();
 await expect(dialog.getByText('現在の読み取り対象：商品のみ',{exact:true})).toBeVisible();
 await expect(mode).toBeHidden();
 await dialog.getByRole('button',{name:'閉じる',exact:true}).click();
 await page.getByRole('navigation',{name:'主な画面'}).getByRole('button',{name:'ホーム'}).click();
 await open.click();
 await expect(mode).toHaveValue('auto');
});

test('買い物の認識結果に金額がない場合と候補ゼロ時の手入力を既存候補で行う',async({page})=>{
 await page.setViewportSize({width:390,height:700});
 await page.goto('/?demo=1&ui=legacy');
 await page.getByRole('navigation',{name:'主な画面'}).getByRole('button',{name:'買い物'}).click();
 await page.getByRole('button',{name:'画像からまとめて登録',exact:true}).click();
 const dialog=page.getByRole('dialog',{name:'画像からまとめて登録'});
 const raw=dialog.getByLabel('一括認識テキスト（貼り付け可）');
 const analyze=dialog.getByRole('button',{name:'候補を抽出する'});
 await raw.fill('商品名: 架空の価格不明照明');await analyze.click();
 const card=dialog.locator('article.bulk-candidate');
 // Successful product extraction already exposes the price input; use the same draft.
 await expect(card.getByLabel('価格を直接入力（円）',{exact:true})).toBeVisible();
 await card.getByLabel('価格を直接入力（円）',{exact:true}).fill('12345');
 await expect(card.getByRole('button',{name:'この候補を登録する'})).toBeEnabled();
 page.once('dialog',d=>d.accept());await dialog.getByRole('button',{name:'閉じる',exact:true}).click();
 await page.getByRole('button',{name:'画像からまとめて登録',exact:true}).click();
 await raw.fill('認識できない架空の文字列');await analyze.click();
 await dialog.getByRole('button',{name:'商品名・価格を手入力する',exact:true}).click();
 await expect(card.getByLabel('品目名（必須）',{exact:true})).toBeFocused();
 await card.getByLabel('品目名（必須）',{exact:true}).fill('架空手入力商品');
 await expect(card.getByText('商品名・型番：架空手入力商品（品目名をそのまま使用）',{exact:true})).toBeVisible();
 await card.getByLabel('価格を直接入力（円）',{exact:true}).fill('23456');
 await expect(card.getByRole('button',{name:'この候補を登録する'})).toBeEnabled();
 await card.getByRole('button',{name:'この候補を登録する'}).click();
 await expect(dialog.getByText(/1件を共有ノートに反映しました。/)).toBeVisible();
 await dialog.getByText('自動分類できなかったテキスト（1行）',{exact:true}).click();
 await expect(dialog.locator('pre.bulk-evidence').filter({hasText:'認識できない架空の文字列'})).toBeVisible();
 await expect(raw).toHaveValue('認識できない架空の文字列');
});

test('買い物の金額だけの結果は金額を再入力せずに品目を作成できる',async({page})=>{
 await page.goto('/?demo=1&ui=legacy');
 await page.getByRole('navigation',{name:'主な画面'}).getByRole('button',{name:'買い物'}).click();
 await page.getByRole('button',{name:'画像からまとめて登録',exact:true}).click();
 const dialog=page.getByRole('dialog',{name:'画像からまとめて登録'});
 await dialog.getByLabel('一括認識テキスト（貼り付け可）').fill('29,800円');
 await dialog.getByRole('button',{name:'候補を抽出する'}).click();
 await dialog.getByRole('button',{name:/^29,800円を使う/}).click();
 await expect(dialog.getByLabel('確認した金額（円）')).toHaveValue('29800');
 await dialog.getByLabel('品目名（新規の場合）').fill('架空金額から追加');
 await expect(dialog.getByRole('button',{name:'この候補を登録する'})).toBeEnabled();
});

test('デモで削除する前に本番のゴミ箱ではなく初期化で戻ることを示す',async({page})=>{
 await page.goto('/?demo=1&ui=legacy');
 const nav=page.getByRole('navigation',{name:'主な画面'});
 await nav.getByRole('button',{name:'家事',exact:true}).click();
 const sample=page.locator('article').filter({hasText:'架空の定期掃除'});
 await sample.getByRole('button',{name:'ゴミ箱へ移動',exact:true}).click();
 const dialog=page.getByRole('dialog',{name:'項目をゴミ箱へ移動'});
 await expect(dialog).toContainText('デモでは個別に復元できません。',{timeout:2000});
 await expect(dialog).not.toContainText('設定画面のゴミ箱から復元できます。');
 await dialog.getByRole('button',{name:'ゴミ箱へ移動',exact:true}).click();
 await expect(sample).toHaveCount(0);
 await page.reload();
 await nav.getByRole('button',{name:'家事',exact:true}).click();
 await expect(sample).toBeVisible();
});
