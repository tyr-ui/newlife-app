import {test,expect} from '@playwright/test';
test('通常新版と同じUIを架空データで確認し本番に接続しない',async({page})=>{
 const remote=[];
 await page.route('**/*',route=>{if(new URL(route.request().url()).origin==='http://localhost:4173')return route.continue();remote.push(route.request().url());return route.abort()});
 for(const width of [320,390]){
  await page.setViewportSize({width,height:700});
  await page.goto('/?demo=1&ui=live');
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
  await expect(prep.getByLabel('住まいの未確認項目')).toHaveCount(0);await expect(prep.getByRole('button',{name:/架空の手続き.*の準備チェック/}).first()).toHaveText('完了');
  await expect(prep.getByLabel('準備の時期')).not.toBeVisible();
  await prep.getByText(/詳細フィルター/).click();
  await expect(prep.getByLabel('準備の時期')).toBeVisible();
  await prep.getByLabel('準備項目を検索').fill('架空の不一致検索987654321');
  await expect(prep.getByRole('button',{name:'条件をリセット',exact:true})).toBeVisible();
  await prep.getByRole('button',{name:'条件をリセット',exact:true}).click();
  await expect(prep.getByLabel('準備項目を検索')).toHaveValue('');
  await page.getByRole('button',{name:'設定・バックアップ',exact:true}).click();
  await expect(page.getByText('ホームの表示・並び順を変更',{exact:true})).toBeVisible();
  await expect(page.getByText('下部タブの表示・並び順',{exact:true})).toBeVisible();
  await expect(nav.getByRole('button')).toHaveCount(4);
  await page.getByText('ホームの表示・並び順を変更',{exact:true}).click();
  await expect(page.getByRole('checkbox',{name:'固定費',exact:true})).toBeVisible();
  await nav.getByRole('button',{name:'メモ',exact:true}).click();
  await expect(page.getByRole('heading',{name:'メモ',exact:true})).toBeVisible();
  await expect(page.getByRole('region',{name:'すべての機能'})).toHaveCount(0);
  await nav.getByRole('button',{name:'ホーム',exact:true}).click();
  await page.getByRole('button',{name:'すべての機能',exact:true}).click();
  const all=page.getByRole('region',{name:'すべての機能'});
  await expect(all.getByRole('link',{name:/家計・資産/})).toHaveAttribute('href','https://futarikakeibo-f281b.web.app/?demo=1&balance=1');
  await expect(all.locator('.portal-tile')).toHaveCount(19);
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
 for(const label of ['期限超過','今日','近日'])await expect(page.getByRole('region',{name:'要対応の内訳'}).getByRole('button',{name:new RegExp('^'+label+' 0\\s*件(?: 明日〜7日以内)?$')})).toBeDisabled();await expect(page.getByLabel('最優先の予定')).toHaveCount(0);
});

test('新版の記録は画像・購入品・ToDo・メモを先出しし、他の登録も選択できる',async({page})=>{
 await page.setViewportSize({width:320,height:700});await page.goto('/?demo=1&ui=live');
 await page.getByRole('navigation',{name:'主な画面'}).getByRole('button',{name:'記録',exact:true}).click();
 const dialog=page.getByRole('dialog');
 for(const label of ['画像からまとめて登録','購入品を登録','ToDoを登録','メモを登録'])await expect(dialog.getByRole('button',{name:label,exact:true})).toBeVisible();
 await expect(dialog.getByRole('button',{name:'採寸を登録',exact:true})).not.toBeVisible();
 await expect(dialog.getByRole('button',{name:'生活メモを登録（契約・設備）',exact:true})).not.toBeVisible();
 await dialog.getByText('その他の記録',{exact:true}).click();
 await expect(dialog.getByRole('button',{name:'採寸を登録',exact:true})).toBeVisible();
 await expect(dialog.getByRole('button',{name:'生活メモを登録（契約・設備）',exact:true})).toBeVisible();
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
 await page.getByRole('button',{name:'登録した品目を編集',exact:true}).click();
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
 await expect(complete).toBeVisible();await expect(complete).toContainText('完了');expect((await complete.boundingBox()).height).toBeGreaterThanOrEqual(44);expect((await complete.boundingBox()).width).toBeLessThanOrEqual(80);
 await expect(form.getByLabel('やることを入力')).toHaveValue('');
 await complete.click();await expect(complete).toHaveCount(0);
 const toast=page.getByRole('region',{name:'直前の完了操作'});await expect(toast).toContainText('架空の病院予約 を完了しました。');await toast.getByRole('button',{name:'元に戻す',exact:true}).click();await expect(complete).toBeVisible();await expect(toast).toHaveCount(0);
 await complete.click();await expect(complete).toHaveCount(0);await toast.getByRole('button',{name:'閉じる',exact:true}).click();
 await page.getByRole('button',{name:'完了済みを見る（1件）',exact:true}).click();
 const undo=page.getByRole('button',{name:'架空の病院予約の完了を取り消す',exact:true});await expect(undo).toContainText('戻す');await expect(page.getByRole('region',{name:'完了済みのToDo・手続き'})).toContainText('✓ 完了済み');
 for(const width of [320,390]){await page.setViewportSize({width,height:700});for(const size of ['100%','125%']){await page.evaluate(v=>document.documentElement.style.fontSize=v,size);expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);expect((await undo.boundingBox()).height).toBeGreaterThanOrEqual(44);}}
 await page.evaluate(()=>document.documentElement.style.fontSize='100%');await undo.click();await expect(undo).toHaveCount(0);await page.getByRole('button',{name:'未完了の一覧へ',exact:true}).click();
 await expect(complete).toBeVisible();await complete.click();await page.getByText('完了済みのToDo・手続き（1件）',{exact:true}).click();await undo.click();await expect(complete).toBeVisible();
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
 await page.getByRole('button',{name:'表示設定を閉じる',exact:true}).click();
 await page.getByRole('button',{name:'すべての機能',exact:true}).click();
 const all=page.getByRole('region',{name:'すべての機能'});await expect(all.getByRole('button',{name:/家具・家電/})).toBeVisible();
 await expect(all.getByRole('button',{name:/^買い足し/})).toHaveCount(0);
 await nav.getByRole('button',{name:'メモ',exact:true}).click();
 await expect(page.getByRole('region',{name:'すべての機能'})).toHaveCount(0);
 await page.getByRole('button',{name:'＋ メモを追加',exact:true}).click();
 const dialog=page.getByRole('dialog');await dialog.getByLabel('題名（任意）',{exact:true}).fill('架空の参考メモ');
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
 await page.setViewportSize({width:390,height:844});await page.goto('/?demo=1&ui=live');
 const grid=page.getByRole('region',{name:'生活カテゴリ'}).locator('.portal-grid');await expect(grid).toBeVisible();
 expect(await grid.evaluate(el=>getComputedStyle(el).gridTemplateColumns.split(' ').length)).toBe(3);
 for(const title of ['住まい','家計']){const name=grid.locator('.portal-tile strong').filter({hasText:title});expect(await name.evaluate(el=>el.getBoundingClientRect().height<=parseFloat(getComputedStyle(el).lineHeight)+2)).toBe(true)}
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);await expect(page.locator('.review-demo-banner')).not.toContainText('比較試作・既定デモとは別構成');
 await page.setViewportSize({width:320,height:700});await page.goto('/?demo=1&ui=live');
 await expect(page.getByRole('group',{name:'暮らしの進捗'}).getByRole('button',{name:/^要対応 /})).toBeInViewport();
 await expect(page.locator('.concept-intro h2')).toBeInViewport();
 for(const title of ['住まい','家具・家電','家計']){const name=grid.locator('.portal-tile strong').filter({hasText:title});const metric=await name.evaluate(el=>({height:el.getBoundingClientRect().height,line:parseFloat(getComputedStyle(el).lineHeight),width:el.clientWidth,scroll:el.scrollWidth}));console.log('NARROW_TILE '+JSON.stringify({title,...metric}));expect(metric.height).toBeLessThanOrEqual(metric.line*2+2);expect(metric.scroll).toBeLessThanOrEqual(metric.width+1)}
 await page.getByRole('button',{name:'すべての機能',exact:true}).click();
 await page.evaluate(()=>document.documentElement.style.fontSize='125%');
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
 const all=page.getByRole('region',{name:'すべての機能'});
 await expect(all.getByRole('button',{name:/家具・家電/})).toBeVisible();
 await expect(all.getByRole('button',{name:/ほしい物/})).toBeVisible();
 await page.goto('/?demo=1&concept=portal&home=cards&density=compact');await expect(page.locator('.review-demo-banner')).toContainText('比較試作・既定デモとは別構成');
});

test('新版の補足文は意味のまとまりを維持し非表示ラベルを操作ボタンに見せない',async({page})=>{
 await page.setViewportSize({width:320,height:700});await page.goto('/?demo=1&ui=live');await page.getByRole('button',{name:'すべての機能',exact:true}).click();
 const all=page.getByRole('region',{name:'すべての機能'}),tile=all.locator('.portal-tile').filter({hasText:'ほしい物'});
 await expect(tile.locator('.portal-word')).toHaveText(['購入候補・','比較・','リンク']);
 const labels=all.locator('.portal-hidden-label');expect(await labels.count()).toBeGreaterThan(0);expect(await labels.first().evaluate(el=>getComputedStyle(el).borderTopWidth)).toBe('0px');
 await page.evaluate(()=>document.documentElement.style.fontSize='125%');expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
});

test('新版ホーム最上部の3件数は遷移先と一致し、完了はToDo・手続きに限定する',async({page})=>{
 for(const width of [320,390]){
  await page.setViewportSize({width,height:700});await page.goto('/?demo=1&ui=live');
  const hero=page.locator('.live-home-hero'),counts=hero.getByRole('group',{name:'暮らしの進捗'}),nav=page.getByRole('navigation',{name:'主な画面'});
  await expect(hero.locator('time')).toHaveAttribute('datetime',/^\d{4}-\d{2}-\d{2}$/);await expect(hero.locator('time')).toHaveText(/（[日月火水木金土]）/);await expect(hero).toContainText(/おはようございます|こんにちは|こんばんは/);
  const cases=[['要対応','ToDoリスト'],['未完了','ToDoリスト'],['完了','完了済みのToDo・手続き']];
  for(const [label,heading] of cases){const button=counts.getByRole('button',{name:new RegExp('^'+label+' ')});const n=Number((await button.locator('strong').innerText()).replace('件',''));await button.click();await expect(page.getByRole('heading',{name:heading+' '+n+'件',exact:true})).toBeVisible();await nav.getByRole('button',{name:'ホーム',exact:true}).click()}
  await page.evaluate(()=>document.documentElement.style.fontSize='125%');expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
  const geometry=await counts.locator('button').evaluateAll(nodes=>nodes.map(n=>({width:n.clientWidth,scroll:n.scrollWidth,height:n.getBoundingClientRect().height})));for(const n of geometry){expect(n.scroll).toBeLessThanOrEqual(n.width+1);expect(n.height).toBeGreaterThanOrEqual(44)}
 }
 await page.goto('/?demo=1&ui=live&empty=1');await expect(page.locator('.hero-conclusion')).toContainText('未完了の記録はありません');
});

test('ホームの挨拶は日本時間の朝・昼・夜で切り替わる',async({page})=>{
 for(const [hour,greeting] of [[0,'おはようございます'],[5,'こんにちは'],[11,'こんばんは']]){
  await page.clock.setFixedTime(new Date(Date.UTC(2026,11,12,hour,0)));
  await page.goto('/?demo=1&ui=live&empty=1');
  await expect(page.locator('.hero-date')).toContainText(greeting);
  await expect(page.locator('.hero-date time')).toHaveText('2026/12/12（土）');
 }
});

test('新版ホームの要対応内訳は合計と一致し結論から優先一覧へ移動する',async({page})=>{
 for(const width of [320,390]){
  await page.setViewportSize({width,height:700});await page.goto('/?demo=1&ui=live');
  const hero=page.locator('.live-home-hero'),counts=hero.getByRole('group',{name:'暮らしの進捗'}),chips=page.getByRole('region',{name:'要対応の内訳'}),nav=page.getByRole('navigation',{name:'主な画面'});
  const n=Number((await counts.getByRole('button',{name:/^要対応 /}).locator('strong').innerText()).replace('件',''));
  const dueButtons=chips.locator('.hero-due-chips button');await expect(dueButtons).toHaveCount(3);await expect(dueButtons.nth(2)).toContainText('明日〜7日以内');
  for(const count of await dueButtons.locator('.hero-chip-count').all())expect(await count.evaluate(n=>getComputedStyle(n).whiteSpace)).toBe('nowrap');
  const values=await dueButtons.locator('strong').allTextContents();expect(values).toHaveLength(3);expect(values.map(Number).reduce((a,b)=>a+b,0)).toBe(n);
  await expect(page.getByRole('region',{name:'要対応',exact:true})).toHaveCount(0);
  await hero.locator('.hero-conclusion-link').click();await expect(page.getByRole('heading',{name:'ToDoリスト '+values.find(v=>Number(v)>0)+'件',exact:true})).toBeVisible();
  await nav.getByRole('button',{name:'ホーム',exact:true}).click();
  await expect(chips.getByLabel('最優先の予定')).toBeVisible();
  for(let i=0;i<3;i++){if(Number(values[i])===0){await expect(dueButtons.nth(i)).toBeDisabled();continue}await dueButtons.nth(i).click();await expect(page.getByRole('heading',{name:'ToDoリスト '+values[i]+'件',exact:true})).toBeVisible();await nav.getByRole('button',{name:'ホーム',exact:true}).click()}
  await page.evaluate(()=>document.documentElement.style.fontSize='125%');expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
  for(const detail of await counts.locator('.hero-count-detail span').all())expect(await detail.evaluate(n=>n.scrollWidth<=n.clientWidth+1)).toBe(true);
 }
});


test('新版ToDoの近日範囲と種類別の完了手段が表示される',async({page})=>{
 await page.setViewportSize({width:390,height:700});await page.goto('/?demo=1&ui=live');
 await page.getByRole('navigation',{name:'主な画面'}).getByRole('button',{name:'ToDo',exact:true}).click();
 await expect(page.getByText(/近日（7日以内）/)).toHaveCount(0);await expect(page.getByRole('heading',{name:/近日（明日〜7日以内）/})).toBeVisible();
 await expect(page.getByRole('button',{name:/家事の画面で実施を記録/}).first()).toBeVisible();
 await expect(page.getByRole('button',{name:/配送の詳細で受取を記録/})).toHaveCount(0);
 await expect(page.getByRole('button',{name:'架空の洗濯機置場を完了',exact:true})).toBeVisible();
 await expect(page.getByRole('button',{name:'架空の搬入経路の確認を完了',exact:true})).toBeVisible();
 await expect(page.getByRole('button',{name:/詳細で確認済みにする/})).toHaveCount(0);
});


test('ホームの短い名称と機能一覧の正式名称を使い分け、入口を保持する',async({page})=>{
 await page.setViewportSize({width:320,height:700});await page.goto('/?demo=1&ui=live');
 const home=page.getByRole('region',{name:'生活カテゴリ'});await expect(home.locator('.portal-tile strong')).toHaveText(['住まい','家具・家電','家計 ↗','献立 ↗','家事','ToDo']);
 await expect(home.getByRole('link',{name:/家計・資産/})).toHaveAttribute('href','https://futarikakeibo-f281b.web.app/?demo=1&balance=1');
 await page.getByRole('button',{name:'すべての機能',exact:true}).click();const all=page.getByRole('region',{name:'すべての機能'});
 await expect(all.locator('.portal-tile')).toHaveCount(19);await expect(all.locator('.portal-tile strong').filter({hasText:'住まい・引っ越し'})).toBeVisible();await expect(all.locator('.portal-tile strong').filter({hasText:'家計・資産'})).toBeVisible();
 await page.evaluate(()=>document.documentElement.style.fontSize='125%');expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1)).toBe(true);
});


test('新版では旧配送・住まい確認を廃止し、設定で明示確認してゴミ箱へ移動する',async({page})=>{
 await page.setViewportSize({width:320,height:700});await page.goto('/?demo=1&ui=live');const nav=page.getByRole('navigation',{name:'主な画面'});
 await page.getByRole('button',{name:'すべての機能',exact:true}).click();await expect(page.getByRole('region',{name:'すべての機能'}).getByRole('button',{name:/^配送予定/})).toHaveCount(0);
 await nav.getByRole('button',{name:'ToDo',exact:true}).click();await page.getByText(/詳細フィルター/).click();await expect(page.getByRole('button',{name:'配送',exact:true})).toHaveCount(0);await expect(page.getByRole('button',{name:'住まいの確認',exact:true})).toHaveCount(0);await expect(page.getByRole('button',{name:/架空の通信環境確認/})).toHaveCount(0);
 await nav.getByRole('button',{name:'メモ',exact:true}).click();await expect(page.getByRole('button',{name:/確認済みの住まいの記録/})).toHaveCount(0);
 await page.getByRole('button',{name:'設定・バックアップ',exact:true}).click();const retirement=page.getByRole('region',{name:'廃止した記録の整理'});await expect(retirement).toContainText('2件');await retirement.getByRole('button',{name:'旧項目を整理する',exact:true}).click();const modal=page.getByRole('dialog',{name:'選択した項目をゴミ箱へ移動'});await expect(modal).toContainText('架空の冷蔵庫');await expect(modal).toContainText('架空の通信環境確認');await expect(modal).toContainText('日付：');await expect(modal).toContainText('配送料：');await expect(modal).not.toContainText('家具・家電の配送予定は消えません');await expect(modal).toContainText('処理対象外の旧記録 0件');await expect(modal).toContainText('復元後は設定の旧記録から確認できます。');await expect(modal.getByRole('button',{name:'2件をゴミ箱へ移動',exact:true})).toBeDisabled();await modal.getByRole('button',{name:'キャンセル',exact:true}).click();await expect(retirement).toContainText('2件');await retirement.getByRole('button',{name:'旧項目を整理する',exact:true}).click();await modal.getByLabel('全件をゴミ箱へ移動してよい').check();await modal.getByRole('button',{name:'2件をゴミ箱へ移動',exact:true}).click();await expect(retirement).toContainText('残り0件');
});


test('明示的な比較デモだけホームと暮らしを分離し、既存カテゴリとメモを開ける',async({page})=>{
 for(const width of [320,390]){
  await page.setViewportSize({width,height:700});await page.goto('/?demo=1&ui=live&home-layout=split');
  const nav=page.getByRole('navigation',{name:'主な画面'}),home=page.getByRole('region',{name:'生活カテゴリ'});
  await expect(nav.getByRole('button',{name:'暮らし',exact:true})).toBeVisible();await expect(home.getByRole('heading',{name:'ショートカット'})).toBeVisible();await expect(home.locator('.portal-tile')).toHaveCount(5);await expect(home.getByRole('button',{name:/家事/})).toBeVisible();
  await home.getByRole('button',{name:/暮らしを開く/}).click();await expect(page.getByRole('heading',{name:'暮らし',exact:true})).toBeFocused();const directory=page.getByRole('region',{name:'すべての機能'});await expect(directory).toBeVisible();await expect(directory.getByRole('button',{name:/ほしい物/})).toBeVisible();await expect(page.getByRole('region',{name:'メモ・リンク'})).toBeVisible();await expect(page.getByRole('searchbox',{name:'保存済みの記録を検索'})).toBeVisible();await page.getByRole('button',{name:'メモ一覧',exact:true}).click();await expect(page.locator('.living-jump-target').first()).toBeFocused();await page.getByRole('button',{name:'連絡先一覧',exact:true}).click();await expect(page.getByRole('heading',{name:'連絡先',exact:true})).toBeFocused();
  await page.evaluate(()=>document.documentElement.style.fontSize='125%');expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1)).toBe(true);await page.evaluate(()=>document.documentElement.style.fontSize='');
  await directory.getByRole('button',{name:/ほしい物/}).click();await expect(page.getByRole('heading',{name:'ほしい物',exact:true})).toBeVisible();await nav.getByRole('button',{name:'暮らし',exact:true}).click();await expect(directory).toBeVisible();
  await page.goto('/?demo=1&ui=live');await expect(nav.getByRole('button',{name:'メモ',exact:true})).toBeVisible();await expect(home.getByRole('button',{name:'すべての機能',exact:true})).toBeVisible();
 }
});


test('記録のその他の項目は短い文字を表示し、閉じると起点に戻る',async({page})=>{
 for(const width of [320,390]){
  await page.setViewportSize({width,height:700});await page.goto('/?demo=1&ui=live&home-layout=split');
  const start=page.getByRole('navigation',{name:'主な画面'}).getByRole('button',{name:'記録',exact:true});await start.click();const dialog=page.getByRole('dialog',{name:'何を記録しますか？'});await dialog.getByText('その他の記録',{exact:true}).click();
  for(const [name,label] of [['採寸を登録','採寸'],['確認事項を登録','確認事項'],['連絡先を登録','連絡先']]){const button=dialog.getByRole('button',{name,exact:true});await expect(button.getByText(label,{exact:true})).toBeVisible();await expect(button.locator('svg')).toBeVisible();}
  await page.keyboard.press('Escape');await expect(dialog).toHaveCount(0);await expect(start).toBeFocused();await start.click();await dialog.getByRole('button',{name:'閉じる',exact:true}).click();await expect(start).toBeFocused();
 }
});


test('暮らしの通常タブ切替では見出しへ強制移動せず、保存したスクロール位置を維持する',async({page})=>{
 await page.setViewportSize({width:320,height:568});await page.goto('/?demo=1&ui=live&home-layout=split');
 const nav=page.getByRole('navigation',{name:'主な画面'}),living=nav.getByRole('button',{name:'暮らし',exact:true}),home=nav.getByRole('button',{name:'ホーム',exact:true}),heading=page.getByRole('heading',{name:'暮らし',exact:true});
 await living.click();await expect(heading).not.toBeFocused();
 await page.evaluate(()=>window.scrollTo(0,450));await expect.poll(()=>page.evaluate(()=>window.scrollY)).toBeGreaterThan(300);const previous=await page.evaluate(()=>window.scrollY);
 await home.click();await living.click();await expect(heading).not.toBeFocused();await expect.poll(()=>page.evaluate(()=>window.scrollY)).toBe(previous);
 await home.click();await page.getByRole('button',{name:/暮らしを開く/}).click();await expect(heading).toBeFocused();await expect.poll(()=>page.evaluate(()=>window.scrollY)).toBe(0);
});


test('暮らしのメモ・連絡先ショートカットは短い末尾セクションも上部に揃える',async({page})=>{
 for(const width of [320,390])for(const height of [568,844]){
  await page.setViewportSize({width,height});await page.goto('/?demo=1&ui=live&home-layout=split');
  await page.getByRole('navigation',{name:'主な画面'}).getByRole('button',{name:'暮らし',exact:true}).click();
  const memo=page.getByRole('heading',{name:'メモ・リンク',exact:true}),contacts=page.getByRole('heading',{name:'連絡先',exact:true});
  for(const [name,heading] of [['メモ一覧',memo],['連絡先一覧',contacts],['メモ一覧',memo]]){
   await page.getByRole('button',{name,exact:true}).click();
   await expect.poll(async()=>{const r=await heading.boundingBox();return !!r&&r.y>=0&&r.y<=64}).toBe(true);
   await expect(heading).toBeInViewport({ratio:1});
   expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1)).toBe(true);
  }
 }
});


test('暮らし分離時も下部タブから非表示にしたToDoと記録を開ける',async({page})=>{
 await page.setViewportSize({width:320,height:700});await page.goto('/?demo=1&ui=live&home-layout=split');
 const nav=page.getByRole('navigation',{name:'主な画面'});await page.getByRole('button',{name:'設定・バックアップ',exact:true}).click();await page.getByText('下部タブの表示・並び順',{exact:true}).click();const settings=page.locator('.live-nav-settings');await expect(settings).toContainText('ホームと暮らしは常に表示');await expect(settings.getByRole('checkbox',{name:'暮らし',exact:true})).toBeDisabled();
 await settings.getByRole('checkbox',{name:'ToDo',exact:true}).uncheck();await settings.getByRole('checkbox',{name:'記録',exact:true}).uncheck();await expect(nav.getByRole('button',{name:'ToDo',exact:true})).toHaveCount(0);await expect(nav.getByRole('button',{name:'記録',exact:true})).toHaveCount(0);
 await nav.getByRole('button',{name:'暮らし',exact:true}).click();const hidden=page.locator('.live-feature-directory');await hidden.getByText('下部タブに表示していない機能',{exact:true}).click();await hidden.getByRole('button',{name:'記録',exact:true}).click();await expect(page.getByRole('dialog',{name:'何を記録しますか？'})).toBeVisible();await page.keyboard.press('Escape');await hidden.getByRole('button',{name:'ToDo',exact:true}).click();await expect(page.getByRole('heading',{name:/ToDoリスト/})).toBeVisible();
 await page.getByRole('button',{name:'設定・バックアップ',exact:true}).click();if(!await settings.evaluate(el=>el.open))await page.getByText('下部タブの表示・並び順',{exact:true}).click();await settings.getByRole('button',{name:'下部タブを初期表示に戻す'}).click();await expect(nav.getByRole('button',{name:'ToDo',exact:true})).toBeVisible();await expect(nav.getByRole('button',{name:'記録',exact:true})).toBeVisible();
});


test('ホームやメモから連絡先画面を開くと見出しへフォーカスする',async({page})=>{
 for(const width of [320,390])for(const url of ['/?demo=1&ui=live','/?demo=1&ui=live&home-layout=split','/?demo=1&concept=portal','/?demo=1&ui=live&contact-test=menu']){
  await page.setViewportSize({width,height:844});await page.goto(url);
  const nav=page.getByRole('navigation',{name:'主な画面'});
  if(url.includes('concept=portal')){await nav.getByRole('button',{name:'暮らし',exact:true}).click();await page.getByRole('button',{name:/^連絡先.*件/}).last().click()}
  else if(url.includes('contact-test=menu')){await nav.getByRole('button',{name:'メモ',exact:true}).click();await page.getByRole('button',{name:/^連絡先.*件/}).last().click()}
  else if(url.includes('split')){await nav.getByRole('button',{name:'暮らし',exact:true}).click();await page.getByRole('region',{name:'すべての機能'}).getByRole('button',{name:/^連絡先/}).click()}
  else{await page.getByRole('button',{name:'すべての機能',exact:true}).click();await page.getByRole('region',{name:'すべての機能'}).getByRole('button',{name:/^連絡先/}).click()}
  const heading=page.getByRole('heading',{name:'連絡先',exact:true});await expect(heading).toBeFocused();await expect(heading).toBeInViewport({ratio:1});
 }
});


test('日常ホーム試作は天気・運行を優先し予定・機能一覧を分離する',async({page})=>{
 for(const width of [320,390])for(const theme of ['light','dark']){
  await page.setViewportSize({width,height:844});await page.goto('/?demo=1&ui=live&home-layout=split&home-variant=daily&theme='+theme);await expect(page.getByRole('region',{name:'天気・服装'})).toContainText('実際の天気は未取得');await expect(page.getByRole('region',{name:'運行情報'})).toContainText('運行状況未取得');await expect(page.getByRole('region',{name:'今日の予定・ToDo'})).toHaveCount(0);await expect(page.locator('.daily-home-review .concept-move-date')).not.toContainText('未確定');await expect(page.getByRole('group',{name:'暮らしの進捗'})).toHaveCount(0);await expect(page.getByRole('region',{name:'要対応の内訳'})).toHaveCount(0);await expect(page.locator('.portal-tile')).toHaveCount(0);await expect(page.getByRole('region',{name:'AIに相談する'})).toHaveCount(0);expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1)).toBe(true);
  const style=await page.locator('.daily-home-review').evaluate(el=>({background:getComputedStyle(el).backgroundColor,date:parseFloat(getComputedStyle(el.querySelector('.hero-date')).fontSize),temperature:parseFloat(getComputedStyle(el.querySelector('.daily-weather-main strong')).fontSize),move:el.querySelector('.concept-move-date p')?parseFloat(getComputedStyle(el.querySelector('.concept-move-date p')).fontSize):null}));expect(style.background).toBe(theme==='dark'?'rgb(28, 36, 32)':'rgb(233, 238, 232)');expect(style.date).toBeLessThan(style.temperature);if(style.move!==null)expect(style.move).toBeLessThan(style.temperature);
  await expect(page.getByRole('group',{name:'週間予報（表示例）'})).toBeVisible();await expect(page.locator('.daily-week>div')).toHaveCount(7);await page.getByRole('navigation',{name:'主な画面'}).getByRole('button',{name:'ToDo',exact:true}).click();await expect(page.getByRole('heading',{name:/ToDoリスト/})).toBeVisible();await page.getByRole('navigation',{name:'主な画面'}).getByRole('button',{name:'暮らし',exact:true}).click();await expect(page.getByRole('region',{name:'すべての機能'})).toBeVisible();await expect(page.getByRole('region',{name:'すべての機能'}).getByRole('button',{name:/^連絡先/})).toBeVisible();await expect(page.getByRole('region',{name:'AIに相談する'})).toBeVisible();
 }
 await page.goto('/?demo=1&ui=live&home-layout=split');await expect(page.locator('.daily-home-review')).toHaveCount(0);await expect(page.getByRole('group',{name:'暮らしの進捗'})).toBeVisible();
});

test('日常ホームの3配色はヘッダーの濃色面をなくし、既存の小さい入居日表示を維持する',async({page})=>{
 for(const width of [320,390])for(const [palette,background] of [['natural','rgb(243, 241, 235)'],['greige','rgb(238, 236, 231)'],['sage','rgb(233, 238, 232)']]){
  await page.setViewportSize({width,height:844});await page.goto('/?demo=1&ui=live&home-layout=split&home-variant=daily&theme=light&daily-palette='+palette);
  const home=page.locator('.daily-home-review');await expect(home).toHaveAttribute('data-daily-palette',palette);
  const values=await home.evaluate(el=>({background:getComputedStyle(el).backgroundColor,strip:getComputedStyle(el.querySelector('.daily-date-strip')).backgroundColor,dateColor:getComputedStyle(el.querySelector('.hero-date')).color,muted:getComputedStyle(el).getPropertyValue('--daily-muted').trim(),overflow:document.documentElement.scrollWidth>innerWidth+1}));
  expect(values.background).toBe(background);expect(values.strip).toBe('rgba(0, 0, 0, 0)');expect(values.overflow).toBe(false);await expect(home.locator('.concept-move-date')).not.toContainText('未確定');
 }
});

test('日付と天気を同じ領域にまとめ、未完了と期限なし件数を出し、全完了なら非表示',async({page})=>{
 for(const width of [320,390])for(const theme of ['light','dark']){
  await page.setViewportSize({width,height:700});const url='/?demo=1&ui=live&home-layout=split&home-variant=daily&theme='+theme;await page.goto(url);
  const weather=page.getByRole('region',{name:'天気・服装'});await expect(weather.locator('.hero-date time')).toBeVisible();const attention=page.getByRole('region',{name:'未完了のToDo'});await expect(attention.getByRole('button',{name:/^未完了 [1-9]\d*件$/})).toBeVisible();await expect(attention.getByRole('button',{name:'うち今日・期限超過 2件 ›'})).toBeVisible();await expect(attention.getByRole('button',{name:/^うち期限なし・未確定 [1-9]\d*件/})).toBeVisible();await expect(attention).not.toContainText('架空の手続き（期限超過）');await expect(attention).not.toContainText('架空の電気契約');await attention.getByRole('button',{name:/^未完了 [1-9]\d*件$/}).click();await expect(page.getByRole('heading',{name:/ToDoリスト/})).toBeVisible();
  await page.goto(url+'&empty=1');await expect(attention).toHaveCount(0);await expect(weather).toBeVisible();expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1)).toBe(true);
 }
});


test('分離ホームの下部タブ初期順と期限未定のみの未完了導線を維持する',async({page})=>{
 await page.setViewportSize({width:320,height:700});await page.goto('/?demo=1&ui=live&home-layout=split&home-variant=daily&empty=1');const nav=page.getByRole('navigation',{name:'主な画面'});await expect(nav.getByRole('button')).toHaveCount(4);for(const [i,name] of ['ホーム','暮らし','ToDo','記録'].entries())await expect(nav.getByRole('button').nth(i)).toHaveAccessibleName(name);await nav.getByRole('button',{name:'ToDo',exact:true}).click();const form=page.getByRole('form',{name:'ToDoの直接追加'});await form.getByLabel('やることを入力').fill('架空の期限未定ToDo');await form.getByRole('button',{name:'追加',exact:true}).click();await expect(page.getByRole('button',{name:'架空の期限未定ToDoを完了',exact:true})).toBeVisible();await nav.getByRole('button',{name:'ホーム',exact:true}).click();const attention=page.getByRole('region',{name:'未完了のToDo'});await expect(attention.getByRole('button',{name:'未完了 1件'})).toBeVisible();await expect(attention.getByRole('button',{name:'うち今日・期限超過 0件 ›'})).toBeVisible();await expect(attention.getByRole('button',{name:'うち今後の期限付き 0件 ›'})).toBeVisible();await attention.getByRole('button',{name:'うち期限なし・未確定 1件 ›'}).click();await expect(page.getByRole('heading',{name:'ToDoリスト 1件'})).toBeVisible();await page.getByRole('button',{name:'架空の期限未定ToDoを完了',exact:true}).click();await nav.getByRole('button',{name:'ホーム',exact:true}).click();await expect(attention).toHaveCount(0);
});


test('複数色の試作はライト・ダークで天気・運行・未完了の面を区別し、今日と超過を絞り込む',async({page})=>{
 for(const theme of ['light','dark'])for(const width of [320,390]){
  await page.setViewportSize({width,height:844});await page.goto('/?demo=1&ui=live&home-layout=split&home-variant=daily&daily-palette=layered&theme='+theme);
  const home=page.locator('.daily-home-review');await expect(home).toHaveAttribute('data-daily-palette','layered');const colors=await home.evaluate(el=>['.daily-weather','.daily-rail','.daily-action'].map(s=>getComputedStyle(el.querySelector(s)).backgroundColor));expect(new Set(colors).size).toBe(3);expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1)).toBe(true);
  await page.getByRole('button',{name:'うち今日・期限超過 2件 ›'}).click();await expect(page.getByRole('heading',{name:'ToDoリスト 2件'})).toBeVisible();await expect(page.getByRole('button',{name:'架空の電気契約を完了'})).toHaveCount(0);
 }
});


test('デモ設定から配色比較を別タブで開いても現在の架空入力を失わない',async({page})=>{
 await page.setViewportSize({width:390,height:844});await page.goto('/?demo=1&ui=live&empty=1');const nav=page.getByRole('navigation',{name:'主な画面'});await nav.getByRole('button',{name:'ToDo',exact:true}).click();const form=page.getByRole('form',{name:'ToDoの直接追加'});await form.getByLabel('やることを入力').fill('比較前の架空ToDo');await form.getByRole('button',{name:'追加',exact:true}).click();await expect(page.getByRole('button',{name:'比較前の架空ToDoを完了',exact:true})).toBeVisible();await page.getByRole('button',{name:'設定・バックアップ',exact:true}).click();await page.getByText('ホームの配色・構成を比較する',{exact:true}).click();const link=page.getByRole('link',{name:'複数色・ダーク（別タブ）',exact:true});await expect(link).toHaveAttribute('target','_blank');const [preview]=await Promise.all([page.waitForEvent('popup'),link.click()]);await expect(preview.locator('.daily-home-review')).toHaveAttribute('data-daily-palette','layered');await expect(preview.locator('html')).toHaveAttribute('data-review-theme','dark');await expect(preview.getByRole('navigation',{name:'主な画面'}).getByRole('button').nth(1)).toHaveAccessibleName('暮らし');await preview.close();await nav.getByRole('button',{name:'ToDo',exact:true}).click();await expect(page.getByRole('button',{name:'比較前の架空ToDoを完了',exact:true})).toBeVisible();
});


test('設定から開いた元のホーム・暮らし・ToDoに戻り設定ボタンへフォーカスする',async({page})=>{
 for(const width of [320,390]){
  await page.setViewportSize({width,height:700});await page.goto('/?demo=1&ui=live&home-layout=split&home-variant=daily');const nav=page.getByRole('navigation',{name:'主な画面'}),settings=page.getByRole('button',{name:'設定・バックアップ',exact:true});
  for(const name of ['ホーム','暮らし','ToDo']){
   await nav.getByRole('button',{name,exact:true}).click();await settings.click();await page.getByRole('button',{name:'‹ '+name+'に戻る',exact:true}).click();await expect(nav.getByRole('button',{name,exact:true})).toHaveAttribute('aria-current','page');await expect(settings).toBeFocused();
  }
  await settings.click();await page.getByRole('button',{name:'アプリ改善要望',exact:true}).click();await page.getByRole('button',{name:'‹ 設定に戻る',exact:true}).click();await page.getByRole('button',{name:'‹ ToDoに戻る',exact:true}).click();await expect(nav.getByRole('button',{name:'ToDo',exact:true})).toHaveAttribute('aria-current','page');await expect(settings).toBeFocused();
 }
});


test('日常ホームは7日分の予報と未完了件数を横並びにし、通常文字サイズで下部ナビの上に収める',async({page})=>{
 for(const [width,height] of [[320,568],[390,844]])for(const theme of ['light','dark']){
  await page.setViewportSize({width,height});await page.goto('/?demo=1&ui=live&home-layout=split&home-variant=daily&daily-palette=sage&theme='+theme);const home=page.locator('.daily-home-review');await expect(home.locator('.daily-week>div')).toHaveCount(7);const m=await home.evaluate(el=>{const geometry=Object.fromEntries(['.review-demo-banner','.header','.content','.daily-home-review','.daily-weather','.daily-date-strip','.daily-weather-main','.daily-clothing','.daily-week','.daily-rail','.daily-action','.concept-move-date'].map(s=>{const node=document.querySelector(s);if(!node)return [s,null];const r=node.getBoundingClientRect(),cs=getComputedStyle(node);return [s,{top:r.top,bottom:r.bottom,height:r.height,padding:cs.padding,gap:cs.gap,lineHeight:cs.lineHeight}]}));const week=[...el.querySelectorAll('.daily-week>div')].map(x=>x.getBoundingClientRect());const buttons=[...el.querySelectorAll('.daily-task-counts button')].map(x=>x.getBoundingClientRect());return {geometry,weekRow:week.every(x=>Math.abs(x.top-week[0].top)<2),taskRow:buttons.every(x=>Math.abs(x.top-buttons[0].top)<2&&x.height>=44),bottom:el.getBoundingClientRect().bottom,nav:document.querySelector('nav[aria-label="主な画面"]').getBoundingClientRect().top,overflow:document.documentElement.scrollWidth>innerWidth+1}});expect(m.weekRow).toBe(true);expect(m.taskRow).toBe(true);expect(m.overflow).toBe(false);console.log('DAILY_HOME_GEOMETRY',JSON.stringify({width,height,theme,...m}));expect(m.bottom).toBeLessThanOrEqual(m.nav+1);
 }
});


test('日常ホームの件数内訳は合計と一致し、今後の期限付き一覧に遷移する',async({page})=>{
 await page.setViewportSize({width:320,height:568});
 await page.goto('/?demo=1&ui=live&home-layout=split&home-variant=daily');
 const attention=page.getByRole('region',{name:'未完了のToDo'});
 const names=await attention.getByRole('button').evaluateAll(nodes=>nodes.map(n=>Number(n.getAttribute('aria-label').match(/(\d+)件/)[1])));
 expect(names).toHaveLength(4);expect(names[0]).toBe(names.slice(1).reduce((a,b)=>a+b,0));
 await attention.getByRole('button',{name:/^うち今後の期限付き/}).click();
 await expect(page.getByRole('heading',{name:'ToDoリスト '+names[2]+'件'})).toBeVisible();
 await page.getByText('詳細フィルター（指定中）',{exact:true}).click();
 await expect(page.getByRole('button',{name:'今後の期限付き',exact:true})).toHaveAttribute('aria-pressed','true');
});
test('旧portal比較もホームから設定を開くと元の画面とフォーカスに戻る',async({page})=>{
 await page.setViewportSize({width:320,height:568});
 await page.goto('/?demo=1&concept=portal');
 const trigger=page.getByRole('button',{name:'設定・バックアップ',exact:true});
 await trigger.click();
 await page.getByRole('button',{name:'‹ ホームに戻る',exact:true}).click();
 await expect(trigger).toBeFocused();
});

test('比較デモの検索ラベルを残し、ホームの比較と端末設定を区別する',async({page})=>{
 for(const [width,height] of [[320,568],[390,844]])for(const theme of ['light','dark']){
  await page.setViewportSize({width,height});
  await page.goto('/?demo=1&ui=live&home-layout=split&home-variant=daily&living-layout=custom&living-directory=unified&theme='+theme);
  const nav=page.getByRole('navigation',{name:'主な画面'});
  await nav.getByRole('button',{name:'暮らし',exact:true}).click();
  const title=page.locator('.brand h1');
  await expect(title).toBeVisible();
  expect(await title.evaluate(el=>el.scrollWidth<=el.clientWidth+1)).toBe(true);
  await expect(page.locator('.header-actions .sync')).toHaveText('デモ');
  if(theme==='light')await page.evaluate(()=>document.documentElement.style.fontSize='125%');
  const search=page.getByRole('searchbox',{name:'保存済みの記録を検索'});
  await search.fill('架空');
  const label=page.getByText('保存済みの記録を検索',{exact:true});
  await expect(label).toBeVisible();
  await search.blur();
  await label.click();
  await expect(search).toBeFocused();
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1)).toBe(true);
  const settings=page.getByRole('button',{name:'設定・バックアップ'});
  await settings.click();
  await page.getByText('ホームの配色・構成を比較する',{exact:true}).click();
  await expect(page.getByText(/「ホームの画面構成」はログイン後の設定/)).toBeVisible();
  const legacy=page.getByRole('link',{name:'従来の画面（別タブ）',exact:true});
  await expect(legacy).toHaveAttribute('href','?demo=1&ui=legacy');
  await expect(legacy).toHaveAttribute('rel',/noopener/);
  const [preview]=await Promise.all([page.waitForEvent('popup'),legacy.click()]);
  await expect(preview.getByRole('navigation',{name:'主な画面'}).getByRole('button',{name:'買い物'})).toBeVisible();
  await preview.close();
  await expect(page.getByText('表示設定はこの端末に残ります。',{exact:true})).toBeVisible();
  expect(await page.evaluate(()=>Object.keys(localStorage).some(k=>k.startsWith('newlife-home-mode-v1:')))).toBe(false);
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1)).toBe(true);
 }
});
