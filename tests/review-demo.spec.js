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
 await page.getByRole('button',{name:'登録した品目を編集'}).click();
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
 await expect(dialog).toContainText('移動した直後はこの画面で取り消せます。',{timeout:2000});
 await expect(dialog).not.toContainText('設定画面のゴミ箱から復元できます。');
 await dialog.getByRole('button',{name:'ゴミ箱へ移動',exact:true}).click();
 await expect(sample).toHaveCount(0);
 await page.reload();
 await nav.getByRole('button',{name:'家事',exact:true}).click();
 await expect(sample).toBeVisible();
});

test('暮らしの横断検索は20件を超えて追加表示でき、検索語変更で先頭に戻り解除できる',async({page})=>{
 await page.setViewportSize({width:390,height:844});
 await page.goto('/?demo=1');
 await page.getByRole('navigation',{name:'主な画面'}).getByRole('button',{name:/暮らし/}).click();
 const search=page.getByLabel('保存済みの記録を検索');
 await search.fill('架空');
 const results=page.getByRole('region',{name:'横断検索結果'});
 await expect(results.getByRole('status')).toHaveText(/20 \/ \d+件を表示/);
 const total=Number((await results.getByRole('status').innerText()).match(/\/ (\d+)件/)[1]);
 expect(total).toBeGreaterThan(20);
 await expect(results.locator('button.concept-line')).toHaveCount(20);
 await results.getByRole('button',{name:new RegExp('さらに20件表示（残り'+(total-20)+'件）')}).click();
 await expect(results.locator('button.concept-line')).toHaveCount(Math.min(40,total));
 await expect(results.getByRole('status')).toHaveText(new RegExp(Math.min(40,total)+' \\/ '+total+'件を表示'));
 // Changing the query resets to the first 20.
 await search.fill('冷蔵庫');
 await expect(results.locator('button.concept-line')).toHaveCount(1);
 await search.fill('架空');
 await expect(results.locator('button.concept-line')).toHaveCount(20);
 await results.getByRole('button',{name:'検索を解除',exact:true}).click();
 await expect(search).toHaveValue('');
 await expect(results).toHaveCount(0);
});

test('一覧の次の20件は範囲表示へ着地しフォーカスを失わない',async({page})=>{
 await page.setViewportSize({width:390,height:700});
 await page.goto('/?demo=1');
 await page.getByRole('button',{name:/^購入・備品/}).first().click();
 const next=page.getByRole('button',{name:'次の20件',exact:true});
 await next.scrollIntoViewIfNeeded();
 await next.click();
 const status=page.getByRole('status').filter({hasText:/21〜28 \/ 28 件/});
 await expect(status).toBeVisible();
 await expect(status).toBeFocused();
 const box=await status.boundingBox();
 expect(box.y).toBeGreaterThanOrEqual(0);
 expect(box.y).toBeLessThan(700);
 await page.getByRole('button',{name:'前の20件',exact:true}).click();
 const first=page.getByRole('status').filter({hasText:/1〜20 \/ 28 件/});
 await expect(first).toBeFocused();
});

test('AIに相談はプレビューできない理由を表示する',async({page})=>{
 await page.setViewportSize({width:390,height:844});
 await page.goto('/?demo=1');
 await page.getByRole('navigation',{name:'主な画面'}).getByRole('button',{name:/暮らし/}).click();
 await page.getByRole('region',{name:'暮らしのメニュー'}).getByRole('button',{name:/AIに相談/}).click();
 const section=page.getByRole('region',{name:'AIに相談する'});
 const preview=section.getByRole('button',{name:'内容をプレビュー',exact:true});
 await expect(preview).toBeDisabled();
 await expect(section.getByText('相談目的を選んでください。',{exact:true})).toBeVisible();
 await section.getByLabel('相談目的',{exact:true}).selectOption('plan');
 await expect(preview).toBeDisabled();
 await expect(section.getByText('この目的では、対象の記録を1件以上選んでください。',{exact:true})).toBeVisible();
 await section.getByLabel('相談目的',{exact:true}).selectOption('free');
 await expect(section.getByText('相談したいことを入力するか、対象の記録を選んでください。',{exact:true})).toBeVisible();
 await section.getByLabel('相談したいこと',{exact:true}).fill('架空の相談');
 await expect(preview).toBeEnabled();
 await expect(section.getByText(/選んでください|入力するか/)).toHaveCount(0);
});

test('一覧検索はひらがな・小さいかなの表記ゆれでもカタカナの品目を見つける',async({page})=>{
 await page.setViewportSize({width:390,height:844});
 await page.goto('/?demo=1');
 await page.getByRole('button',{name:/^購入・備品/}).first().click();
 const search=page.getByRole('searchbox').first();
 await search.fill('べっど');
 await expect(page.getByText('全28件中1件表示')).toBeVisible();
 await expect(page.getByRole('heading',{name:'架空のベッド'})).toBeVisible();
 await search.fill('てーぶる');
 await expect(page.getByRole('heading',{name:'架空のダイニングテーブル'})).toBeVisible();
 await search.fill('れいぞうこ');
 await expect(page.getByText('全28件中0件表示')).toBeVisible();
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1)).toBe(true);
});

test('一覧検索は金額だけ覚えていても表示どおりの表記で品目を見つける',async({page})=>{
 await page.setViewportSize({width:390,height:844});
 await page.goto('/?demo=1&theme=light');
 await page.getByRole('button',{name:/^購入・備品/}).first().click();
 const search=page.getByRole('searchbox').first();
 for(const query of ['68000','68,000円','冷蔵庫 68,000円']){
  await search.fill(query);
  await expect(page.getByText('全28件中1件表示')).toBeVisible();
  await expect(page.getByRole('heading',{name:'架空の冷蔵庫'})).toBeVisible();
 }
 await search.fill('69000');
 await expect(page.getByText('全28件中0件表示')).toBeVisible();
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1)).toBe(true);
});

test('ほしい物検索は複数語と金額でも他の一覧と同じように見つける',async({page})=>{
 await page.setViewportSize({width:320,height:844});
 await page.goto('/?demo=1&ui=live&theme=dark');
 await page.getByRole('region',{name:'生活カテゴリ'}).getByRole('button',{name:'すべての機能',exact:true}).click();
 await page.getByRole('button',{name:/^ほしい物 購入候補/}).click();
 const region=page.getByRole('region',{name:'ほしい物リスト'});
 const search=region.getByLabel('ほしい物を検索');
 for(const query of ['デスクライト 家具','家具 ライト','4800','4,800円']){
  await search.fill(query);
  await expect(region.locator('.wish-card')).toHaveCount(1);
  await expect(region.getByText('架空のデスクライト')).toBeVisible();
 }
 await search.fill('デスクライト 家電');
 await expect(region.locator('.wish-card')).toHaveCount(0);
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1)).toBe(true);
});

test('一覧検索は万・千表記で覚えた金額でも品目を見つける',async({page})=>{
 await page.setViewportSize({width:390,height:844});
 await page.goto('/?demo=1&theme=light');
 await page.getByRole('button',{name:/^購入・備品/}).first().click();
 const search=page.getByRole('searchbox').first();
 for(const query of ['6.8万円','6万8千円','6万8000円']){
  await search.fill(query);
  await expect(page.getByText('全28件中1件表示')).toBeVisible();
  await expect(page.getByRole('heading',{name:'架空の冷蔵庫'})).toBeVisible();
 }
 await search.fill('6.9万円');
 await expect(page.getByText('全28件中0件表示')).toBeVisible();
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1)).toBe(true);
});

test('横断検索は日付を日本語表記で覚えていても記録を見つける',async({page})=>{
 await page.clock.setFixedTime(new Date('2026-12-10T03:00:00Z'));
 await page.setViewportSize({width:320,height:844});
 await page.goto('/?demo=1&theme=dark');
 await page.getByRole('navigation',{name:'主な画面'}).getByRole('button',{name:/暮らし/}).click();
 const search=page.getByLabel('保存済みの記録を検索');
 const results=page.getByRole('region',{name:'横断検索結果'});
 for(const query of ['電気契約 12月12日','電気契約 12/12','電気契約 2026年12月12日']){
  await search.fill(query);
  await expect(results.locator('button.concept-line')).toHaveCount(1);
 }
 await search.fill('電気契約 12月13日');
 await expect(results.locator('button.concept-line')).toHaveCount(0);
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1)).toBe(true);
});

test('一覧検索は画面の呼び名（受取待ち・未注文・実額未入力）でも品目を見つける',async({page})=>{
 await page.setViewportSize({width:390,height:844});
 await page.goto('/?demo=1&theme=light');
 await page.getByRole('button',{name:/^購入・備品/}).first().click();
 const search=page.getByRole('searchbox').first();
 for(const query of ['受取待ち','冷蔵庫 受取待ち','実額未入力']){
  await search.fill(query);
  await expect(page.getByText('全28件中1件表示')).toBeVisible();
  await expect(page.getByRole('heading',{name:'架空の冷蔵庫'})).toBeVisible();
 }
 await search.fill('未注文');
 await expect(page.getByRole('heading',{name:'架空のダイニングテーブル'})).toBeVisible();
 await expect(page.getByRole('heading',{name:'架空の冷蔵庫'})).toHaveCount(0);
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1)).toBe(true);
});

test('検索は漢数字や約付きで覚えた金額・日付でも記録を見つける',async({page})=>{
 await page.clock.setFixedTime(new Date('2026-12-10T03:00:00Z'));
 await page.setViewportSize({width:320,height:844});
 await page.goto('/?demo=1&theme=dark');
 await page.getByRole('button',{name:/^購入・備品/}).first().click();
 const search=page.getByRole('searchbox').first();
 for(const query of ['六万八千円','約6.8万円','6.8万円くらい']){
  await search.fill(query);
  await expect(page.getByText('全28件中1件表示')).toBeVisible();
  await expect(page.getByRole('heading',{name:'架空の冷蔵庫'})).toBeVisible();
 }
 await search.fill('六万九千円');
 await expect(page.getByText('全28件中0件表示')).toBeVisible();
 await page.getByRole('navigation',{name:'主な画面'}).getByRole('button',{name:/暮らし/}).click();
 const cross=page.getByLabel('保存済みの記録を検索');
 const results=page.getByRole('region',{name:'横断検索結果'});
 await cross.fill('電気契約 十二月十二日');
 await expect(results.locator('button.concept-line')).toHaveCount(1);
 await cross.fill('電気契約 十二月十三日');
 await expect(results.locator('button.concept-line')).toHaveCount(0);
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1)).toBe(true);
});

test('横断検索は相対日付（明後日）で覚えていても記録を見つける',async({page})=>{
 await page.clock.setFixedTime(new Date('2026-12-10T03:00:00Z'));
 await page.setViewportSize({width:390,height:844});
 await page.goto('/?demo=1&theme=light');
 await page.getByRole('navigation',{name:'主な画面'}).getByRole('button',{name:/暮らし/}).click();
 const search=page.getByLabel('保存済みの記録を検索');
 const results=page.getByRole('region',{name:'横断検索結果'});
 for(const query of ['電気契約 明後日','電気契約 あさって']){
  await search.fill(query);
  await expect(results.locator('button.concept-line')).toHaveCount(1);
 }
 await search.fill('電気契約 明日');
 await expect(results.locator('button.concept-line')).toHaveCount(0);
 await search.fill('電気契約 今日');
 await expect(results.locator('button.concept-line')).toHaveCount(0);
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1)).toBe(true);
});

test('連絡先検索は電話番号のハイフンの有無によらず見つける',async({page})=>{
 await page.setViewportSize({width:320,height:844});
 await page.goto('/?demo=1&theme=dark');
 await page.getByRole('navigation',{name:'主な画面'}).getByRole('button',{name:'暮らし',exact:true}).click();
 await page.getByRole('region',{name:'暮らしのメニュー'}).getByRole('button',{name:'連絡先',exact:true}).click();
 const add=async(name,phone)=>{
  await page.getByRole('button',{name:'＋ 連絡先に追加'}).click();
  const dialog=page.getByRole('dialog',{name:'連絡先に追加'});
  await dialog.getByLabel('連絡先名',{exact:true}).fill(name);
  await dialog.getByLabel('電話番号',{exact:true}).fill(phone);
  await dialog.getByRole('button',{name:'保存',exact:true}).click();
  await expect(dialog).toHaveCount(0);
 };
 await add('架空の窓口','03-1234-5678');
 await add('架空の携帯窓口','09012345678');
 const search=page.getByRole('searchbox',{name:'項目を検索'});
 for(const query of ['0312345678','12345678','03-1234-5678']){
  await search.fill(query);
  await expect(page.getByText('架空の窓口',{exact:true})).toBeVisible();
 }
 await search.fill('090-1234-5678');
 await expect(page.getByText('架空の携帯窓口',{exact:true})).toBeVisible();
 await search.fill('0312345679');
 await expect(page.getByText('架空の窓口',{exact:true})).toHaveCount(0);
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1)).toBe(true);
});

test('横断検索は期間表現（今週・今週末・今月）で覚えていても記録を見つける',async({page})=>{
 await page.clock.setFixedTime(new Date('2026-12-10T03:00:00Z'));
 await page.setViewportSize({width:390,height:844});
 await page.goto('/?demo=1&theme=light');
 await page.getByRole('navigation',{name:'主な画面'}).getByRole('button',{name:/暮らし/}).click();
 const search=page.getByLabel('保存済みの記録を検索');
 const results=page.getByRole('region',{name:'横断検索結果'});
 for(const query of ['電気契約 今週','電気契約 今週末','電気契約 今月']){
  await search.fill(query);
  await expect(results.locator('button.concept-line')).toHaveCount(1);
 }
 for(const query of ['電気契約 来週','電気契約 来月']){
  await search.fill(query);
  await expect(results.locator('button.concept-line')).toHaveCount(0);
 }
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1)).toBe(true);
});

test('連絡先検索は住所の丁目番地表記とハイフン表記のどちらでも見つける',async({page})=>{
 await page.setViewportSize({width:320,height:844});
 await page.goto('/?demo=1&theme=dark');
 await page.getByRole('navigation',{name:'主な画面'}).getByRole('button',{name:'暮らし',exact:true}).click();
 await page.getByRole('region',{name:'暮らしのメニュー'}).getByRole('button',{name:'連絡先',exact:true}).click();
 const add=async(name,notes)=>{
  await page.getByRole('button',{name:'＋ 連絡先に追加'}).click();
  const dialog=page.getByRole('dialog',{name:'連絡先に追加'});
  await dialog.getByLabel('連絡先名',{exact:true}).fill(name);
  await dialog.getByLabel('メモ',{exact:true}).fill(notes);
  await dialog.getByRole('button',{name:'保存',exact:true}).click();
  await expect(dialog).toHaveCount(0);
 };
 await add('架空の窓口','架空町1-2-3');
 await add('架空の別窓口','架空町4丁目5番6号');
 const search=page.getByRole('searchbox',{name:'項目を検索'});
 for(const query of ['1丁目2番3号','一丁目二番三号']){
  await search.fill(query);
  await expect(page.getByText('架空の窓口',{exact:true})).toBeVisible();
 }
 await search.fill('4-5-6');
 await expect(page.getByText('架空の別窓口',{exact:true})).toBeVisible();
 await search.fill('1丁目2番4号');
 await expect(page.getByText('架空の窓口',{exact:true})).toHaveCount(0);
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1)).toBe(true);
});

test('横断検索は部分期間表現（今月中旬・月末）で覚えていても記録を見つける',async({page})=>{
 await page.clock.setFixedTime(new Date('2026-12-10T03:00:00Z'));
 await page.setViewportSize({width:390,height:844});
 await page.goto('/?demo=1&theme=light');
 await page.getByRole('navigation',{name:'主な画面'}).getByRole('button',{name:/暮らし/}).click();
 const search=page.getByLabel('保存済みの記録を検索');
 const results=page.getByRole('region',{name:'横断検索結果'});
 for(const query of ['電気契約 今月中旬','電気契約 中旬','電気契約 前半']){
  await search.fill(query);
  await expect(results.locator('button.concept-line')).toHaveCount(1);
 }
 for(const query of ['電気契約 上旬','電気契約 月末','電気契約 来月中旬']){
  await search.fill(query);
  await expect(results.locator('button.concept-line')).toHaveCount(0);
 }
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1)).toBe(true);
});

test('連絡先検索は住所の読み方表記（1の2の3）でも見つける',async({page})=>{
 await page.setViewportSize({width:320,height:844});
 await page.goto('/?demo=1&theme=dark');
 await page.getByRole('navigation',{name:'主な画面'}).getByRole('button',{name:'暮らし',exact:true}).click();
 await page.getByRole('region',{name:'暮らしのメニュー'}).getByRole('button',{name:'連絡先',exact:true}).click();
 const add=async(name,notes)=>{
  await page.getByRole('button',{name:'＋ 連絡先に追加'}).click();
  const dialog=page.getByRole('dialog',{name:'連絡先に追加'});
  await dialog.getByLabel('連絡先名',{exact:true}).fill(name);
  await dialog.getByLabel('メモ',{exact:true}).fill(notes);
  await dialog.getByRole('button',{name:'保存',exact:true}).click();
  await expect(dialog).toHaveCount(0);
 };
 await add('架空の窓口','架空町1-2-3');
 await add('架空の別窓口','架空町4丁目5番6号');
 await add('架空の第三窓口','架空町7の8の9');
 const search=page.getByRole('searchbox',{name:'項目を検索'});
 for(const query of ['1の2の3','一の二の三']){
  await search.fill(query);
  await expect(page.getByText('架空の窓口',{exact:true})).toBeVisible();
 }
 await search.fill('4の5の6');
 await expect(page.getByText('架空の別窓口',{exact:true})).toBeVisible();
 await search.fill('7-8-9');
 await expect(page.getByText('架空の第三窓口',{exact:true})).toBeVisible();
 await search.fill('1の2の4');
 await expect(page.getByText('架空の窓口',{exact:true})).toHaveCount(0);
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1)).toBe(true);
});

test('横断検索は年末・大晦日で覚えていても記録を見つける',async({page})=>{
 await page.clock.setFixedTime(new Date('2026-12-10T03:00:00Z'));
 await page.setViewportSize({width:390,height:844});
 await page.goto('/?demo=1&theme=light');
 const nav=page.getByRole('navigation',{name:'主な画面'});
 await nav.getByRole('button',{name:'ToDo',exact:true}).click();
 await page.locator('summary').filter({hasText:'詳細追加'}).click();
 await page.getByRole('button',{name:'自由なToDo（詳細入力）を追加'}).click();
 const dialog=page.getByRole('dialog',{name:'ToDoに追加'});
 await dialog.getByLabel('ToDo名').fill('架空の帰省準備');
 await dialog.getByLabel('固定の期限').fill('2026-12-31');
 await dialog.getByRole('button',{name:'保存',exact:true}).click();
 await expect(dialog).toHaveCount(0);
 await nav.getByRole('button',{name:/暮らし/}).click();
 const search=page.getByLabel('保存済みの記録を検索');
 const results=page.getByRole('region',{name:'横断検索結果'});
 for(const query of ['帰省準備 年末','帰省準備 大晦日','帰省準備 年末年始']){
  await search.fill(query);
  await expect(results.locator('button.concept-line')).toHaveCount(1);
 }
 for(const query of ['帰省準備 年始','帰省準備 クリスマス']){
  await search.fill(query);
  await expect(results.locator('button.concept-line')).toHaveCount(0);
 }
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1)).toBe(true);
});

test('横断検索は今週土曜のような曜日指定で覚えていても記録を見つける',async({page})=>{
 await page.clock.setFixedTime(new Date('2026-12-10T03:00:00Z'));
 await page.setViewportSize({width:320,height:844});
 await page.goto('/?demo=1&theme=dark');
 await page.getByRole('navigation',{name:'主な画面'}).getByRole('button',{name:/暮らし/}).click();
 const search=page.getByLabel('保存済みの記録を検索');
 const results=page.getByRole('region',{name:'横断検索結果'});
 for(const query of ['電気契約 今週土曜','電気契約 今週の土曜日']){
  await search.fill(query);
  await expect(results.locator('button.concept-line')).toHaveCount(1);
 }
 for(const query of ['電気契約 来週土曜','電気契約 再来週','電気契約 今週金曜']){
  await search.fill(query);
  await expect(results.locator('button.concept-line')).toHaveCount(0);
 }
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1)).toBe(true);
});

test('横断検索はゴールデンウィーク・憲法記念日で覚えていても記録を見つける',async({page})=>{
 await page.clock.setFixedTime(new Date('2026-12-10T03:00:00Z'));
 await page.setViewportSize({width:390,height:844});
 await page.goto('/?demo=1&theme=light');
 const nav=page.getByRole('navigation',{name:'主な画面'});
 await nav.getByRole('button',{name:'ToDo',exact:true}).click();
 await page.locator('summary').filter({hasText:'詳細追加'}).click();
 await page.getByRole('button',{name:'自由なToDo（詳細入力）を追加'}).click();
 const dialog=page.getByRole('dialog',{name:'ToDoに追加'});
 await dialog.getByLabel('ToDo名').fill('架空の旅行準備');
 await dialog.getByLabel('固定の期限').fill('2027-05-03');
 await dialog.getByRole('button',{name:'保存',exact:true}).click();
 await expect(dialog).toHaveCount(0);
 await nav.getByRole('button',{name:/暮らし/}).click();
 const search=page.getByLabel('保存済みの記録を検索');
 const results=page.getByRole('region',{name:'横断検索結果'});
 for(const query of ['旅行準備 ゴールデンウィーク','旅行準備 GW','旅行準備 憲法記念日']){
  await search.fill(query);
  await expect(results.locator('button.concept-line')).toHaveCount(1);
 }
 for(const query of ['旅行準備 お盆','旅行準備 みどりの日']){
  await search.fill(query);
  await expect(results.locator('button.concept-line')).toHaveCount(0);
 }
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1)).toBe(true);
});

test('連絡先検索は混在住所表記（1丁目2の3）でも見つける',async({page})=>{
 await page.setViewportSize({width:320,height:844});
 await page.goto('/?demo=1&theme=dark');
 await page.getByRole('navigation',{name:'主な画面'}).getByRole('button',{name:'暮らし',exact:true}).click();
 await page.getByRole('region',{name:'暮らしのメニュー'}).getByRole('button',{name:'連絡先',exact:true}).click();
 const add=async(name,notes)=>{
  await page.getByRole('button',{name:'＋ 連絡先に追加'}).click();
  const dialog=page.getByRole('dialog',{name:'連絡先に追加'});
  await dialog.getByLabel('連絡先名',{exact:true}).fill(name);
  await dialog.getByLabel('メモ',{exact:true}).fill(notes);
  await dialog.getByRole('button',{name:'保存',exact:true}).click();
  await expect(dialog).toHaveCount(0);
 };
 await add('架空の窓口','架空町1-2-3');
 await add('架空の別窓口','架空町4丁目5番6号');
 const search=page.getByRole('searchbox',{name:'項目を検索'});
 for(const query of ['1丁目2の3','1-2の3','1丁目2-3']){
  await search.fill(query);
  await expect(page.getByText('架空の窓口',{exact:true})).toBeVisible();
 }
 await search.fill('4丁目5の6');
 await expect(page.getByText('架空の別窓口',{exact:true})).toBeVisible();
 await search.fill('1丁目2の4');
 await expect(page.getByText('架空の窓口',{exact:true})).toHaveCount(0);
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1)).toBe(true);
});
