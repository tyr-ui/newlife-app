import {test,expect} from '@playwright/test';
test('通常新版と同じUIを架空データで確認し本番に接続しない',async({page})=>{
 const remote=[];
 await page.route('**/*',route=>{if(new URL(route.request().url()).origin==='http://localhost:4173')return route.continue();remote.push(route.request().url());return route.abort()});
 for(const width of [320,390]){
  await page.setViewportSize({width,height:700});
  await page.goto('/?demo=1');
  const nav=page.getByRole('navigation',{name:'主な画面'});
  await expect(nav.getByRole('button',{name:'ToDo',exact:true})).toBeVisible();
  await expect(nav.getByRole('button',{name:'記録',exact:true})).toBeVisible();
  await expect(page.getByRole('group',{name:'暮らしの進捗'}).getByRole('button',{name:/^要対応 /})).toBeVisible();
  await expect(page.getByText(/入居日：/)).toBeVisible();
  await expect(page.getByRole('region',{name:'生活費と入居日'})).toHaveCount(0);
  await expect(page.getByRole('link',{name:/家計・資産/})).toHaveAttribute('href','https://futarikakeibo-f281b.web.app/?demo=1&balance=1');
  await expect(page.getByText('ホームの表示・並び順を変更',{exact:true})).toHaveCount(0);
  await page.getByRole('region',{name:'生活カテゴリ'}).getByRole('button',{name:/家具・家電/}).click();
  await page.getByRole('region',{name:'購入予算の概要'}).getByRole('button',{name:'分類別の内訳を見る ›'}).click();
  await expect(page.getByRole('heading',{name:'購入予算',exact:true})).toBeVisible();
  await nav.getByRole('button',{name:'ToDo',exact:true}).click();
  await expect(page.getByRole('heading',{name:/ToDoリスト/})).toBeVisible();
  await expect(page.getByRole('button',{name:'期限超過',exact:true})).not.toBeVisible();
  await page.getByText(/詳細フィルター/).click();
  await expect(page.getByRole('button',{name:'期限超過',exact:true})).toBeVisible();
  await expect(page.getByRole('region',{name:'住まいの未確認項目'})).toHaveCount(0);
  await page.getByRole('button',{name:'引っ越し準備',exact:true}).click();
  const prep=page.getByRole('region',{name:'引っ越し準備チェックリスト'});
  const network=page.locator('details[aria-label="住まいの未確認項目"]');
  await network.getByText('住まいの確認',{exact:true}).click();
  await expect(network.getByText('ネット回線 1件',{exact:true})).toBeVisible();
  await expect(network.getByText('防犯・安全設備 0件',{exact:true})).toBeVisible();
  await network.getByText('ネット回線 1件',{exact:true}).click();
  await expect(network.getByRole('button',{name:/架空の通信環境確認/})).toBeVisible();
  await expect(network.getByRole('button',{name:'すべての住まい確認'})).toBeVisible();
  await expect(prep.getByLabel('準備の時期')).not.toBeVisible();
  await prep.getByText(/詳細フィルター/).click();
  await expect(prep.getByLabel('準備の時期')).toBeVisible();
  await prep.getByLabel('準備項目を検索').fill('架空の不一致検索987654321');
  await expect(prep.getByRole('button',{name:'条件をリセット',exact:true})).toBeVisible();
  await prep.getByRole('button',{name:'条件をリセット',exact:true}).click();
  await expect(prep.getByLabel('準備項目を検索')).toHaveValue('');
  await page.getByRole('button',{name:'設定・バックアップ',exact:true}).click();
  await expect(page.getByText('ホームの表示・並び順を変更',{exact:true})).toBeVisible();
  await expect(page.getByText('下部タブの表示・並び順',{exact:true})).toHaveCount(0);
  await page.getByText('ホームの表示・並び順を変更',{exact:true}).click();
  await expect(page.getByRole('checkbox',{name:'固定費',exact:true})).toBeVisible();
  await nav.getByRole('button',{name:'メモ',exact:true}).click();
  await expect(page.getByRole('heading',{name:'メモ',exact:true})).toBeVisible();
  await expect(page.getByRole('region',{name:'すべての機能'})).toHaveCount(0);
  await nav.getByRole('button',{name:'ホーム',exact:true}).click();
  await page.getByRole('button',{name:'すべての機能',exact:true}).click();
  const all=page.getByRole('region',{name:'すべての機能'});
  await expect(all.getByRole('link',{name:/家計・資産/})).toHaveAttribute('href','https://futarikakeibo-f281b.web.app/?demo=1&balance=1');
  await expect(all.locator('.portal-tile')).toHaveCount(18);
  await page.getByRole('button',{name:'設定・バックアップ',exact:true}).click();
  await page.getByRole('button',{name:'ダークモードにする',exact:true}).click();
  await expect(page.locator('html')).toHaveAttribute('data-review-theme','dark');
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
 }
 expect(remote).toEqual([]);
});
test('通常新版相当の空データでは要対応0件をコンパクト表示',async({page})=>{
 await page.goto('/?demo=1&ui=live&empty=1');
 await expect(page.getByRole('group',{name:'暮らしの進捗'}).getByRole('button',{name:/^要対応 0件/})).toBeVisible();
 await expect(page.locator('.dashboard-counts')).toHaveCount(0);
 for(const label of ['期限超過','今日','近日'])await expect(page.getByRole('region',{name:'要対応の内訳'}).getByRole('button',{name:new RegExp('^'+label+' 0 件
});

test('新版の記録は画像と購入品を先出しし、他の登録も選択できる',async({page})=>{
 await page.setViewportSize({width:320,height:700});await page.goto('/?demo=1&ui=live');
 await page.getByRole('navigation',{name:'主な画面'}).getByRole('button',{name:'記録',exact:true}).click();
 const dialog=page.getByRole('dialog');
 for(const label of ['画像からまとめて登録','購入品を登録'])await expect(dialog.getByRole('button',{name:label,exact:true})).toBeVisible();
 await expect(dialog.getByRole('button',{name:'ToDoを登録',exact:true})).toHaveCount(0);
 await expect(dialog.getByRole('button',{name:'採寸を登録',exact:true})).not.toBeVisible();
 await dialog.getByText('その他の記録',{exact:true}).click();
 await expect(dialog.getByRole('button',{name:'採寸を登録',exact:true})).toBeVisible();
 await dialog.getByRole('button',{name:'採寸を登録',exact:true}).click();
 await expect(page.getByRole('dialog').getByLabel('採寸箇所',{exact:true})).toBeVisible();
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
});

test('ほしい物は既存購入予算と分離し同じ品目を購入計画へ移す',async({page})=>{
 await page.setViewportSize({width:390,height:700});await page.goto('/?demo=1&ui=live&empty=1');
 await page.getByRole('navigation',{name:'主な画面'}).getByRole('button',{name:'ホーム',exact:true}).click();
 await page.getByRole('button',{name:'すべての機能',exact:true}).click();
 await page.getByRole('region',{name:'すべての機能'}).getByRole('button',{name:/ほしい物/}).click();
 await expect(page.getByRole('heading',{name:'ほしい物',exact:true})).toBeVisible();
 await expect(page.getByRole('region',{name:'購入予算の概要'})).toHaveCount(0);
 await page.getByRole('button',{name:'＋ ほしい物に追加',exact:true}).click();
 const dialog=page.getByRole('dialog');await dialog.getByLabel('商品名',{exact:true}).fill('架空の候補ライト');
 await expect(dialog.getByLabel('今回の購入に含める')).not.toBeChecked();
 await dialog.getByRole('button',{name:'保存',exact:true}).click();
 await expect(page.getByRole('region',{name:'品目の登録結果'})).toContainText('予算対象外');
 await page.getByRole('button',{name:'登録した品目を確認',exact:true}).click();
 await dialog.getByLabel('今回の購入に含める').check();
 await dialog.getByRole('button',{name:'保存',exact:true}).click();
 await expect(page.getByRole('heading',{name:'ほしい物',exact:true})).toBeVisible();
 await expect(page.getByRole('region',{name:'買い物の検索結果'})).toContainText('条件に一致する項目がありません。');
 await expect(page.locator('.record-list').getByText('架空の候補ライト',{exact:true})).toHaveCount(0);
 await page.getByRole('navigation',{name:'主な画面'}).getByRole('button',{name:'ホーム',exact:true}).click();
 await page.getByRole('region',{name:'生活カテゴリ'}).getByRole('button',{name:/家具・家電/}).click();
 await expect(page.getByRole('region',{name:'購入予算の概要'})).toBeVisible();
 await page.getByLabel('項目を検索',{exact:true}).fill('架空の候補ライト');
 const edit=page.getByRole('button',{name:'架空の候補ライトを編集',exact:true});
 await edit.click();
 await dialog.getByLabel('ほしい物候補',{exact:true}).check();
 await dialog.getByRole('button',{name:'保存',exact:true}).click();
 await expect(dialog.getByRole('alert')).toContainText('ほしい物にするには購入対象を外し');
 await dialog.getByLabel('今回の購入に含める').uncheck();
 await dialog.getByRole('button',{name:'保存',exact:true}).click();
 await expect(dialog).toHaveCount(0);
 await expect(edit).toHaveCount(0);
 await page.getByRole('navigation',{name:'主な画面'}).getByRole('button',{name:'ホーム',exact:true}).click();
 await page.getByRole('button',{name:'すべての機能',exact:true}).click();
 await page.getByRole('region',{name:'すべての機能'}).getByRole('button',{name:/ほしい物/}).click();
 await expect(page.locator('.record-list').getByText('架空の候補ライト',{exact:true})).toHaveCount(1);
 await edit.click();
 await dialog.getByLabel('今回の購入に含める').check();
 await dialog.getByRole('button',{name:'保存',exact:true}).click();
 await expect(edit).toHaveCount(0);
 await page.getByRole('navigation',{name:'主な画面'}).getByRole('button',{name:'ホーム',exact:true}).click();
 await page.getByRole('region',{name:'生活カテゴリ'}).getByRole('button',{name:/家具・家電/}).click();
 await page.getByLabel('項目を検索',{exact:true}).fill('架空の候補ライト');
 await expect(edit).toHaveCount(1);
});

test('新版ToDoはタイトルだけで追加し完了・取消でき引っ越し準備に混入しない',async({page})=>{
 await page.setViewportSize({width:320,height:700});await page.goto('/?demo=1&ui=live&empty=1');
 const nav=page.getByRole('navigation',{name:'主な画面'});
 await nav.getByRole('button',{name:'ToDo',exact:true}).click();
 const form=page.getByRole('region',{name:'ToDoの直接追加'}).or(page.getByRole('form',{name:'ToDoの直接追加'}));
 await form.getByLabel('やることを入力').fill('架空の病院予約');
 await form.getByRole('button',{name:'追加',exact:true}).click();
 const complete=page.getByRole('button',{name:'架空の病院予約を完了',exact:true});
 await expect(complete).toBeVisible();
 await expect(form.getByLabel('やることを入力')).toHaveValue('');
 await complete.click();await expect(complete).toHaveCount(0);
 await page.getByText('完了済みのToDo・手続き（1件）',{exact:true}).click();
 await page.getByRole('button',{name:'架空の病院予約の完了を取り消す',exact:true}).click();
 await expect(complete).toBeVisible();
 await page.getByRole('button',{name:'引っ越し準備',exact:true}).click();
 await expect(page.getByText('架空の病院予約',{exact:true})).toHaveCount(0);
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
});

test('ホームから表示設定を直接変え、非表示機能も開ける。メモは固定費から分離',async({page})=>{
 await page.setViewportSize({width:320,height:700});await page.goto('/?demo=1&ui=live&empty=1');
 const nav=page.getByRole('navigation',{name:'主な画面'});
 for(const label of ['ホーム','ToDo','記録','メモ'])await expect(nav.getByRole('button',{name:label,exact:true})).toBeVisible();await expect(nav.getByRole('button')).toHaveCount(4);
 await page.getByRole('button',{name:'ホームの表示設定',exact:true}).click();
 const prefs=page.locator('.portal-settings');await prefs.getByRole('checkbox',{name:'家具・家電',exact:true}).uncheck();
 await expect(page.getByRole('region',{name:'生活カテゴリ'}).locator('.portal-tile').filter({hasText:'家具・家電'})).toHaveCount(0);
 await page.getByRole('button',{name:'ホームの表示設定を閉じる',exact:true}).click();
 await page.getByRole('button',{name:'すべての機能',exact:true}).click();
 const all=page.getByRole('region',{name:'すべての機能'});await expect(all.getByRole('button',{name:/家具・家電/})).toBeVisible();
 await expect(all.getByRole('button',{name:/^買い足し/})).toHaveCount(0);
 await nav.getByRole('button',{name:'メモ',exact:true}).click();
 await expect(page.getByRole('region',{name:'すべての機能'})).toHaveCount(0);
 await page.getByRole('button',{name:'＋ メモを追加',exact:true}).click();
 const dialog=page.getByRole('dialog');await dialog.getByLabel('項目名',{exact:true}).fill('架空の参考メモ');
 await dialog.getByRole('button',{name:'保存',exact:true}).click();
 await expect(page.getByRole('region',{name:'メモ・リンク'}).getByRole('button',{name:/架空の参考メモ/})).toBeVisible();
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
});

test('AI相談は自由入力と選択記録を分離し、外部共有確認を必須にする',async({page})=>{
 await page.setViewportSize({width:320,height:700});await page.goto('/?demo=1&ui=live&empty=1');
 const ai=page.getByRole('region',{name:'AIに相談する'});await ai.getByText('AIに相談する',{exact:true}).click();
 await ai.getByLabel('相談目的').selectOption('travel');
 await expect(ai.locator('.portal-ai-list')).not.toBeVisible();
 await ai.getByLabel('相談したいこと').fill('架空の旅行計画');
 await ai.getByRole('button',{name:'内容をプレビュー'}).click();
 await expect(ai.getByLabel('相談用テキスト')).toHaveValue(/架空の旅行計画/);
 await expect(ai.getByRole('button',{name:'相談用テキストをコピー'})).toBeDisabled();
 await ai.getByLabel('内容と外部共有の可否を確認した').check();
 await ai.getByLabel('相談したいこと').fill('変更した相談');
 await expect(ai.getByRole('button',{name:'相談用テキストをコピー'})).toHaveCount(0);
});

test('新版ホームの分類名を390pxで読みやすくし比較試作を明示する',async({page})=>{
 await page.setViewportSize({width:390,height:844});await page.goto('/?demo=1');
 const grid=page.getByRole('region',{name:'生活カテゴリ'}).locator('.portal-grid');await expect(grid).toBeVisible();
 expect(await grid.evaluate(el=>getComputedStyle(el).gridTemplateColumns.split(' ').length)).toBe(2);
 for(const title of ['住まい・引っ越し','家計・資産']){const name=grid.locator('.portal-tile strong').filter({hasText:title});expect(await name.evaluate(el=>el.getBoundingClientRect().height<=parseFloat(getComputedStyle(el).lineHeight)+2)).toBe(true)}
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);await expect(page.locator('.review-demo-banner')).not.toContainText('比較試作・既定デモとは別構成');
 await page.setViewportSize({width:320,height:700});await page.goto('/?demo=1');
 await expect(page.getByRole('group',{name:'暮らしの進捗'}).getByRole('button',{name:/^要対応 /})).toBeInViewport();
 await expect(page.locator('.concept-intro h2')).toBeInViewport();
 for(const title of ['住まい・引っ越し','家具・家電','家計・資産']){const name=grid.locator('.portal-tile strong').filter({hasText:title});const metric=await name.evaluate(el=>({height:el.getBoundingClientRect().height,line:parseFloat(getComputedStyle(el).lineHeight),width:el.clientWidth,scroll:el.scrollWidth}));console.log('NARROW_TILE '+JSON.stringify({title,...metric}));expect(metric.height).toBeLessThanOrEqual(metric.line*2+2);expect(metric.scroll).toBeLessThanOrEqual(metric.width+1)}
 await page.getByRole('button',{name:'すべての機能',exact:true}).click();
 await page.evaluate(()=>document.documentElement.style.fontSize='125%');
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
 const all=page.getByRole('region',{name:'すべての機能'});
 await expect(all.getByRole('button',{name:/家具・家電/})).toBeVisible();
 await expect(all.getByRole('button',{name:/ほしい物/})).toBeVisible();
 await page.goto('/?demo=1&concept=portal&home=cards&density=compact');await expect(page.locator('.review-demo-banner')).toContainText('比較試作・既定デモとは別構成');
});

test('新版の補足文は意味のまとまりを維持し非表示ラベルを操作ボタンに見せない',async({page})=>{
 await page.setViewportSize({width:320,height:700});await page.goto('/?demo=1');await page.getByRole('button',{name:'すべての機能',exact:true}).click();
 const all=page.getByRole('region',{name:'すべての機能'}),tile=all.locator('.portal-tile').filter({hasText:'ほしい物'});
 await expect(tile.locator('.portal-word')).toHaveText(['購入候補・','比較・','リンク']);
 const labels=all.locator('.portal-hidden-label');expect(await labels.count()).toBeGreaterThan(0);expect(await labels.first().evaluate(el=>getComputedStyle(el).borderTopWidth)).toBe('0px');
 await page.evaluate(()=>document.documentElement.style.fontSize='125%');expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
});

test('新版ホーム最上部の3件数は遷移先と一致し、完了はToDo・手続きに限定する',async({page})=>{
 for(const width of [320,390]){
  await page.setViewportSize({width,height:700});await page.goto('/?demo=1');
  const hero=page.locator('.live-home-hero'),counts=hero.getByRole('group',{name:'暮らしの進捗'}),nav=page.getByRole('navigation',{name:'主な画面'});
  await expect(hero.locator('time')).toHaveAttribute('datetime',/^\d{4}-\d{2}-\d{2}$/);await expect(hero.locator('time')).toHaveText(/（[日月火水木金土]）/);await expect(hero).toContainText(/おはようございます|こんにちは|こんばんは/);
  const cases=[['要対応','ToDoリスト'],['未完了','ToDoリスト'],['完了','完了済みのToDo・手続き']];
  for(const [label,heading] of cases){const button=counts.getByRole('button',{name:new RegExp('^'+label+' ')});const n=Number((await button.locator('strong').innerText()).replace('件',''));await button.click();await expect(page.getByRole('heading',{name:heading+' '+n+'件',exact:true})).toBeVisible();await nav.getByRole('button',{name:'ホーム',exact:true}).click()}
  await page.evaluate(()=>document.documentElement.style.fontSize='125%');expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
  const geometry=await counts.locator('button').evaluateAll(nodes=>nodes.map(n=>({width:n.clientWidth,scroll:n.scrollWidth,height:n.getBoundingClientRect().height})));for(const n of geometry){expect(n.scroll).toBeLessThanOrEqual(n.width+1);expect(n.height).toBeGreaterThanOrEqual(44)}
 }
 await page.goto('/?demo=1&empty=1');await expect(page.locator('.hero-conclusion')).toContainText('未完了の記録はありません');
});

test('ホームの挨拶は日本時間の朝・昼・夜で切り替わる',async({page})=>{
 for(const [hour,greeting] of [[0,'おはようございます'],[5,'こんにちは'],[11,'こんばんは']]){
  await page.clock.setFixedTime(new Date(Date.UTC(2026,11,12,hour,0)));
  await page.goto('/?demo=1&empty=1');
  await expect(page.locator('.hero-date')).toContainText(greeting);
  await expect(page.locator('.hero-date time')).toHaveText('2026/12/12（土）');
 }
});
)})).toBeVisible();
});

test('新版の記録は画像と購入品を先出しし、他の登録も選択できる',async({page})=>{
 await page.setViewportSize({width:320,height:700});await page.goto('/?demo=1&ui=live');
 await page.getByRole('navigation',{name:'主な画面'}).getByRole('button',{name:'記録',exact:true}).click();
 const dialog=page.getByRole('dialog');
 for(const label of ['画像からまとめて登録','購入品を登録'])await expect(dialog.getByRole('button',{name:label,exact:true})).toBeVisible();
 await expect(dialog.getByRole('button',{name:'ToDoを登録',exact:true})).toHaveCount(0);
 await expect(dialog.getByRole('button',{name:'採寸を登録',exact:true})).not.toBeVisible();
 await dialog.getByText('その他の記録',{exact:true}).click();
 await expect(dialog.getByRole('button',{name:'採寸を登録',exact:true})).toBeVisible();
 await dialog.getByRole('button',{name:'採寸を登録',exact:true}).click();
 await expect(page.getByRole('dialog').getByLabel('採寸箇所',{exact:true})).toBeVisible();
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
});

test('ほしい物は既存購入予算と分離し同じ品目を購入計画へ移す',async({page})=>{
 await page.setViewportSize({width:390,height:700});await page.goto('/?demo=1&ui=live&empty=1');
 await page.getByRole('navigation',{name:'主な画面'}).getByRole('button',{name:'ホーム',exact:true}).click();
 await page.getByRole('button',{name:'すべての機能',exact:true}).click();
 await page.getByRole('region',{name:'すべての機能'}).getByRole('button',{name:/ほしい物/}).click();
 await expect(page.getByRole('heading',{name:'ほしい物',exact:true})).toBeVisible();
 await expect(page.getByRole('region',{name:'購入予算の概要'})).toHaveCount(0);
 await page.getByRole('button',{name:'＋ ほしい物に追加',exact:true}).click();
 const dialog=page.getByRole('dialog');await dialog.getByLabel('商品名',{exact:true}).fill('架空の候補ライト');
 await expect(dialog.getByLabel('今回の購入に含める')).not.toBeChecked();
 await dialog.getByRole('button',{name:'保存',exact:true}).click();
 await expect(page.getByRole('region',{name:'品目の登録結果'})).toContainText('予算対象外');
 await page.getByRole('button',{name:'登録した品目を確認',exact:true}).click();
 await dialog.getByLabel('今回の購入に含める').check();
 await dialog.getByRole('button',{name:'保存',exact:true}).click();
 await expect(page.getByRole('heading',{name:'ほしい物',exact:true})).toBeVisible();
 await expect(page.getByRole('region',{name:'買い物の検索結果'})).toContainText('条件に一致する項目がありません。');
 await expect(page.locator('.record-list').getByText('架空の候補ライト',{exact:true})).toHaveCount(0);
 await page.getByRole('navigation',{name:'主な画面'}).getByRole('button',{name:'ホーム',exact:true}).click();
 await page.getByRole('region',{name:'生活カテゴリ'}).getByRole('button',{name:/家具・家電/}).click();
 await expect(page.getByRole('region',{name:'購入予算の概要'})).toBeVisible();
 await page.getByLabel('項目を検索',{exact:true}).fill('架空の候補ライト');
 const edit=page.getByRole('button',{name:'架空の候補ライトを編集',exact:true});
 await edit.click();
 await dialog.getByLabel('ほしい物候補',{exact:true}).check();
 await dialog.getByRole('button',{name:'保存',exact:true}).click();
 await expect(dialog.getByRole('alert')).toContainText('ほしい物にするには購入対象を外し');
 await dialog.getByLabel('今回の購入に含める').uncheck();
 await dialog.getByRole('button',{name:'保存',exact:true}).click();
 await expect(dialog).toHaveCount(0);
 await expect(edit).toHaveCount(0);
 await page.getByRole('navigation',{name:'主な画面'}).getByRole('button',{name:'ホーム',exact:true}).click();
 await page.getByRole('button',{name:'すべての機能',exact:true}).click();
 await page.getByRole('region',{name:'すべての機能'}).getByRole('button',{name:/ほしい物/}).click();
 await expect(page.locator('.record-list').getByText('架空の候補ライト',{exact:true})).toHaveCount(1);
 await edit.click();
 await dialog.getByLabel('今回の購入に含める').check();
 await dialog.getByRole('button',{name:'保存',exact:true}).click();
 await expect(edit).toHaveCount(0);
 await page.getByRole('navigation',{name:'主な画面'}).getByRole('button',{name:'ホーム',exact:true}).click();
 await page.getByRole('region',{name:'生活カテゴリ'}).getByRole('button',{name:/家具・家電/}).click();
 await page.getByLabel('項目を検索',{exact:true}).fill('架空の候補ライト');
 await expect(edit).toHaveCount(1);
});

test('新版ToDoはタイトルだけで追加し完了・取消でき引っ越し準備に混入しない',async({page})=>{
 await page.setViewportSize({width:320,height:700});await page.goto('/?demo=1&ui=live&empty=1');
 const nav=page.getByRole('navigation',{name:'主な画面'});
 await nav.getByRole('button',{name:'ToDo',exact:true}).click();
 const form=page.getByRole('region',{name:'ToDoの直接追加'}).or(page.getByRole('form',{name:'ToDoの直接追加'}));
 await form.getByLabel('やることを入力').fill('架空の病院予約');
 await form.getByRole('button',{name:'追加',exact:true}).click();
 const complete=page.getByRole('button',{name:'架空の病院予約を完了',exact:true});
 await expect(complete).toBeVisible();
 await expect(form.getByLabel('やることを入力')).toHaveValue('');
 await complete.click();await expect(complete).toHaveCount(0);
 await page.getByText('完了済みのToDo・手続き（1件）',{exact:true}).click();
 await page.getByRole('button',{name:'架空の病院予約の完了を取り消す',exact:true}).click();
 await expect(complete).toBeVisible();
 await page.getByRole('button',{name:'引っ越し準備',exact:true}).click();
 await expect(page.getByText('架空の病院予約',{exact:true})).toHaveCount(0);
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
});

test('ホームから表示設定を直接変え、非表示機能も開ける。メモは固定費から分離',async({page})=>{
 await page.setViewportSize({width:320,height:700});await page.goto('/?demo=1&ui=live&empty=1');
 const nav=page.getByRole('navigation',{name:'主な画面'});
 for(const label of ['ホーム','ToDo','記録','メモ'])await expect(nav.getByRole('button',{name:label,exact:true})).toBeVisible();await expect(nav.getByRole('button')).toHaveCount(4);
 await page.getByRole('button',{name:'ホームの表示設定',exact:true}).click();
 const prefs=page.locator('.portal-settings');await prefs.getByRole('checkbox',{name:'家具・家電',exact:true}).uncheck();
 await expect(page.getByRole('region',{name:'生活カテゴリ'}).locator('.portal-tile').filter({hasText:'家具・家電'})).toHaveCount(0);
 await page.getByRole('button',{name:'ホームの表示設定を閉じる',exact:true}).click();
 await page.getByRole('button',{name:'すべての機能',exact:true}).click();
 const all=page.getByRole('region',{name:'すべての機能'});await expect(all.getByRole('button',{name:/家具・家電/})).toBeVisible();
 await expect(all.getByRole('button',{name:/^買い足し/})).toHaveCount(0);
 await nav.getByRole('button',{name:'メモ',exact:true}).click();
 await expect(page.getByRole('region',{name:'すべての機能'})).toHaveCount(0);
 await page.getByRole('button',{name:'＋ メモを追加',exact:true}).click();
 const dialog=page.getByRole('dialog');await dialog.getByLabel('項目名',{exact:true}).fill('架空の参考メモ');
 await dialog.getByRole('button',{name:'保存',exact:true}).click();
 await expect(page.getByRole('region',{name:'メモ・リンク'}).getByRole('button',{name:/架空の参考メモ/})).toBeVisible();
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
});

test('AI相談は自由入力と選択記録を分離し、外部共有確認を必須にする',async({page})=>{
 await page.setViewportSize({width:320,height:700});await page.goto('/?demo=1&ui=live&empty=1');
 const ai=page.getByRole('region',{name:'AIに相談する'});await ai.getByText('AIに相談する',{exact:true}).click();
 await ai.getByLabel('相談目的').selectOption('travel');
 await expect(ai.locator('.portal-ai-list')).not.toBeVisible();
 await ai.getByLabel('相談したいこと').fill('架空の旅行計画');
 await ai.getByRole('button',{name:'内容をプレビュー'}).click();
 await expect(ai.getByLabel('相談用テキスト')).toHaveValue(/架空の旅行計画/);
 await expect(ai.getByRole('button',{name:'相談用テキストをコピー'})).toBeDisabled();
 await ai.getByLabel('内容と外部共有の可否を確認した').check();
 await ai.getByLabel('相談したいこと').fill('変更した相談');
 await expect(ai.getByRole('button',{name:'相談用テキストをコピー'})).toHaveCount(0);
});

test('新版ホームの分類名を390pxで読みやすくし比較試作を明示する',async({page})=>{
 await page.setViewportSize({width:390,height:844});await page.goto('/?demo=1');
 const grid=page.getByRole('region',{name:'生活カテゴリ'}).locator('.portal-grid');await expect(grid).toBeVisible();
 expect(await grid.evaluate(el=>getComputedStyle(el).gridTemplateColumns.split(' ').length)).toBe(2);
 for(const title of ['住まい・引っ越し','家計・資産']){const name=grid.locator('.portal-tile strong').filter({hasText:title});expect(await name.evaluate(el=>el.getBoundingClientRect().height<=parseFloat(getComputedStyle(el).lineHeight)+2)).toBe(true)}
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);await expect(page.locator('.review-demo-banner')).not.toContainText('比較試作・既定デモとは別構成');
 await page.setViewportSize({width:320,height:700});await page.goto('/?demo=1');
 await expect(page.getByRole('group',{name:'暮らしの進捗'}).getByRole('button',{name:/^要対応 /})).toBeInViewport();
 await expect(page.locator('.concept-intro h2')).toBeInViewport();
 for(const title of ['住まい・引っ越し','家具・家電','家計・資産']){const name=grid.locator('.portal-tile strong').filter({hasText:title});const metric=await name.evaluate(el=>({height:el.getBoundingClientRect().height,line:parseFloat(getComputedStyle(el).lineHeight),width:el.clientWidth,scroll:el.scrollWidth}));console.log('NARROW_TILE '+JSON.stringify({title,...metric}));expect(metric.height).toBeLessThanOrEqual(metric.line*2+2);expect(metric.scroll).toBeLessThanOrEqual(metric.width+1)}
 await page.getByRole('button',{name:'すべての機能',exact:true}).click();
 await page.evaluate(()=>document.documentElement.style.fontSize='125%');
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
 const all=page.getByRole('region',{name:'すべての機能'});
 await expect(all.getByRole('button',{name:/家具・家電/})).toBeVisible();
 await expect(all.getByRole('button',{name:/ほしい物/})).toBeVisible();
 await page.goto('/?demo=1&concept=portal&home=cards&density=compact');await expect(page.locator('.review-demo-banner')).toContainText('比較試作・既定デモとは別構成');
});

test('新版の補足文は意味のまとまりを維持し非表示ラベルを操作ボタンに見せない',async({page})=>{
 await page.setViewportSize({width:320,height:700});await page.goto('/?demo=1');await page.getByRole('button',{name:'すべての機能',exact:true}).click();
 const all=page.getByRole('region',{name:'すべての機能'}),tile=all.locator('.portal-tile').filter({hasText:'ほしい物'});
 await expect(tile.locator('.portal-word')).toHaveText(['購入候補・','比較・','リンク']);
 const labels=all.locator('.portal-hidden-label');expect(await labels.count()).toBeGreaterThan(0);expect(await labels.first().evaluate(el=>getComputedStyle(el).borderTopWidth)).toBe('0px');
 await page.evaluate(()=>document.documentElement.style.fontSize='125%');expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
});

test('新版ホーム最上部の3件数は遷移先と一致し、完了はToDo・手続きに限定する',async({page})=>{
 for(const width of [320,390]){
  await page.setViewportSize({width,height:700});await page.goto('/?demo=1');
  const hero=page.locator('.live-home-hero'),counts=hero.getByRole('group',{name:'暮らしの進捗'}),nav=page.getByRole('navigation',{name:'主な画面'});
  await expect(hero.locator('time')).toHaveAttribute('datetime',/^\d{4}-\d{2}-\d{2}$/);await expect(hero.locator('time')).toHaveText(/（[日月火水木金土]）/);await expect(hero).toContainText(/おはようございます|こんにちは|こんばんは/);
  const cases=[['要対応','ToDoリスト'],['未完了','ToDoリスト'],['完了','完了済みのToDo・手続き']];
  for(const [label,heading] of cases){const button=counts.getByRole('button',{name:new RegExp('^'+label+' ')});const n=Number((await button.locator('strong').innerText()).replace('件',''));await button.click();await expect(page.getByRole('heading',{name:heading+' '+n+'件',exact:true})).toBeVisible();await nav.getByRole('button',{name:'ホーム',exact:true}).click()}
  await page.evaluate(()=>document.documentElement.style.fontSize='125%');expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
  const geometry=await counts.locator('button').evaluateAll(nodes=>nodes.map(n=>({width:n.clientWidth,scroll:n.scrollWidth,height:n.getBoundingClientRect().height})));for(const n of geometry){expect(n.scroll).toBeLessThanOrEqual(n.width+1);expect(n.height).toBeGreaterThanOrEqual(44)}
 }
 await page.goto('/?demo=1&empty=1');await expect(page.locator('.hero-conclusion')).toContainText('未完了の記録はありません');
});

test('ホームの挨拶は日本時間の朝・昼・夜で切り替わる',async({page})=>{
 for(const [hour,greeting] of [[0,'おはようございます'],[5,'こんにちは'],[11,'こんばんは']]){
  await page.clock.setFixedTime(new Date(Date.UTC(2026,11,12,hour,0)));
  await page.goto('/?demo=1&empty=1');
  await expect(page.locator('.hero-date')).toContainText(greeting);
  await expect(page.locator('.hero-date time')).toHaveText('2026/12/12（土）');
 }
});

test('新版ホームの要対応内訳は合計と一致し結論から優先一覧へ移動する',async({page})=>{
 for(const width of [320,390]){
  await page.setViewportSize({width,height:700});await page.goto('/?demo=1');
  const hero=page.locator('.live-home-hero'),counts=hero.getByRole('group',{name:'暮らしの進捗'}),chips=page.getByRole('region',{name:'要対応の内訳'}),nav=page.getByRole('navigation',{name:'主な画面'});
  const n=Number((await counts.getByRole('button',{name:/^要対応 /}).locator('strong').innerText()).replace('件',''));
  const values=await chips.locator('strong').allTextContents();expect(values.map(Number).reduce((a,b)=>a+b,0)).toBe(n);
  await expect(page.getByRole('region',{name:'要対応',exact:true})).toHaveCount(0);
  await hero.locator('.hero-conclusion-link').click();await expect(page.getByRole('heading',{name:'ToDoリスト '+values[0]+'件',exact:true})).toBeVisible();
  await nav.getByRole('button',{name:'ホーム',exact:true}).click();
  for(let i=0;i<3;i++){await chips.locator('button').nth(i).click();await expect(page.getByRole('heading',{name:'ToDoリスト '+values[i]+'件',exact:true})).toBeVisible();await nav.getByRole('button',{name:'ホーム',exact:true}).click()}
  await page.evaluate(()=>document.documentElement.style.fontSize='125%');expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
  for(const detail of await counts.locator('.hero-count-detail span').all())expect(await detail.evaluate(n=>n.scrollWidth<=n.clientWidth+1)).toBe(true);
 }
});
