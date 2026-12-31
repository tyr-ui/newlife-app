import {test,expect} from '@playwright/test';
test('ほしい物カードは見積合計・買った物実額・分類・写真を区別し外部通信なし',async({page})=>{
 const remote=[];await page.route('**/*',route=>{if(new URL(route.request().url()).origin==='http://localhost:4173')return route.continue();remote.push(route.request().url());return route.abort()});
 await page.setViewportSize({width:320,height:700});await page.goto('/?demo=1&ui=live');
 const home=page.getByRole('region',{name:'生活カテゴリ'});
 await home.getByRole('button',{name:'すべての機能',exact:true}).click();
 await page.getByRole('button',{name:/^ほしい物 購入候補/}).click();
 const region=page.getByRole('region',{name:'ほしい物リスト'}),total=region.getByRole('region',{name:'表示中の合計金額'});
 await expect(total).toContainText(/11,700/);await expect(region.locator('.wish-card')).toHaveCount(2);const lamp=region.locator('.wish-card').filter({hasText:'架空のデスクライト'}),lampPhoto=lamp.locator('img');await expect(lampPhoto).toBeVisible();await expect.poll(()=>lampPhoto.evaluate(el=>el.complete&&el.naturalWidth>0)).toBe(true);
 await lampPhoto.dispatchEvent('error');await expect(lamp.getByText('画像を表示できません',{exact:true})).toBeVisible();await expect(total).toContainText(/11,700/);await expect(lamp.getByRole('button',{name:'架空のデスクライトを編集'})).toBeEnabled();
 expect(await region.locator('.wish-grid').evaluate(el=>getComputedStyle(el).gridTemplateColumns.split(' ').length)).toBe(2);
 await region.getByRole('group',{name:'ほしい物の分類'}).getByRole('button',{name:'家電',exact:true}).click();await expect(total).toContainText(/6,900/);
 await region.getByRole('button',{name:'買った物',exact:true}).click();await expect(total).toContainText(/52,000/);
 await region.getByRole('button',{name:'ほしい物',exact:true}).click();
 await region.getByRole('button',{name:'＋ ほしい物に追加'}).click();
 const dialog=page.getByRole('dialog');await expect(dialog.getByRole('heading',{name:'ほしい物に追加'})).toBeVisible();
 await dialog.getByLabel('商品名',{exact:true}).fill('架空の写真付き候補');await dialog.getByLabel('商品URL',{exact:true}).fill('https://example.invalid/item');
 await dialog.getByLabel('仮予算（品目合計・円）').fill('1500');
 const data=await page.evaluate(()=>{const canvas=document.createElement('canvas');canvas.width=40;canvas.height=40;canvas.getContext('2d').fillRect(0,0,40,40);return canvas.toDataURL('image/png').split(',')[1]});
 await dialog.getByLabel('商品写真を選択').setInputFiles({name:'fixture.png',mimeType:'image/png',buffer:Buffer.from(data,'base64')});
 await expect(dialog.getByRole('img',{name:'登録する商品写真'})).toBeVisible();
 await dialog.getByRole('button',{name:'保存',exact:true}).click();await expect(region.locator('.wish-card').filter({hasText:'架空の写真付き候補'}).locator('img')).toBeVisible();
 await expect(total).toContainText(/13,200/);await region.getByRole('button',{name:'架空の写真付き候補を編集',exact:true}).click();await dialog.getByLabel('今回の購入に含める').check();await dialog.getByRole('button',{name:'保存',exact:true}).click();await expect(region.locator('.wish-card').filter({hasText:'架空の写真付き候補'})).toHaveCount(0);await region.getByRole('button',{name:'購入・所有品へ',exact:true}).click();await page.getByRole('searchbox',{name:'項目を検索'}).fill('架空の写真付き候補');const purchased=page.locator('.purchase-compact-row').filter({has:page.getByRole('button',{name:'架空の写真付き候補を編集',exact:true})});await expect(purchased).toHaveCount(1);await expect(purchased.getByRole('img',{name:'架空の写真付き候補の登録写真',exact:true})).not.toBeVisible();await purchased.getByText('詳細・操作',{exact:true}).click();await expect(purchased.getByRole('img',{name:'架空の写真付き候補の登録写真',exact:true})).toBeVisible();expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);expect(remote).toEqual([]);
});

test('利用者が自由な分類を追加し、空のタブを保存・選択・再利用できる',async({page})=>{
 await page.setViewportSize({width:320,height:700});await page.goto('/?demo=1&ui=live&empty=1');
 const nav=page.getByRole('navigation',{name:'主な画面'}),open=async()=>{await nav.getByRole('button',{name:'ホーム',exact:true}).click();await page.getByRole('button',{name:'すべての機能',exact:true}).click();await page.getByRole('region',{name:'すべての機能'}).getByRole('button',{name:/^ほしい物/}).click()};
 await open();const wish=page.getByRole('region',{name:'ほしい物リスト'}),chips=wish.getByRole('group',{name:'ほしい物の分類'});
 await wish.getByText('＋ 分類を追加・編集',{exact:true}).click();const manager=wish.locator('.category-manager');
 await manager.getByLabel('新しい分類名・統合先').fill('趣味・アウトドア');await manager.getByRole('button',{name:'分類を追加',exact:true}).click();
 const custom=chips.getByRole('button',{name:'趣味・アウトドア',exact:true});await expect(custom).toBeVisible();
 await manager.getByLabel('新しい分類名・統合先').fill('趣味・アウトドア');await manager.getByRole('button',{name:'分類を追加',exact:true}).click();await expect(manager.getByRole('alert')).toContainText('同じ分類名');
 await nav.getByRole('button',{name:'メモ',exact:true}).click();await open();await expect(custom).toBeVisible();await custom.click();
 await wish.getByRole('button',{name:'＋ ほしい物に追加',exact:true}).click();const dialog=page.getByRole('dialog');await expect(dialog.getByLabel('分類',{exact:true})).toHaveValue('趣味・アウトドア');
 await dialog.getByLabel('商品名',{exact:true}).fill('架空のテント');await dialog.getByRole('button',{name:'保存',exact:true}).click();await expect(wish.locator('.wish-card').filter({hasText:'架空のテント'})).toHaveCount(1);
 await wish.getByText('＋ 分類を追加・編集',{exact:true}).click();await manager.getByLabel('現在の分類').selectOption('趣味・アウトドア');await expect(manager.getByRole('button',{name:'空の分類を削除'})).toBeDisabled();
 await manager.getByLabel('新しい分類名・統合先').fill('アウトドア用品');page.once('dialog',d=>d.accept());await manager.getByRole('button',{name:'名称変更・統合'}).click();await expect(chips.getByRole('button',{name:'アウトドア用品',exact:true})).toBeVisible();await expect(custom).toHaveCount(0);await expect(wish.locator('.wish-card').filter({hasText:'架空のテント'})).toHaveCount(1);
 await manager.getByLabel('新しい分類名・統合先').fill('書籍');await manager.getByRole('button',{name:'分類を追加',exact:true}).click();await expect(chips.getByRole('button',{name:'書籍',exact:true})).toBeVisible();await manager.getByLabel('現在の分類').selectOption('書籍');await manager.getByRole('button',{name:'空の分類を削除'}).click();await expect(chips.getByRole('button',{name:'書籍',exact:true})).toHaveCount(0);
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
});

test('購入・所有品からほしい物へ直接移動し、候補を所有に変えた場合も見失わない',async({page})=>{
 await page.setViewportSize({width:320,height:700});await page.goto('/?demo=1&ui=live');
 await page.getByRole('region',{name:'生活カテゴリ'}).getByRole('button',{name:/^家具・家電/}).click();
 await page.getByRole('button',{name:'ほしい物を開く（2件）',exact:true}).click();
 const wish=page.getByRole('region',{name:'ほしい物リスト'});
 await expect(wish.getByRole('region',{name:'表示中の合計金額'})).toContainText(/11,700/);
 await wish.getByRole('button',{name:'架空のデスクライトを編集',exact:true}).click();
 const dialog=page.getByRole('dialog');await expect(dialog.getByText(/ほしい物は予算対象外/)).toBeVisible();
 await dialog.getByLabel('購入状況',{exact:true}).selectOption('所有');
 await dialog.getByRole('button',{name:'保存',exact:true}).click();
 await expect(wish.getByRole('region',{name:'表示中の合計金額'})).toContainText(/6,900/);
 await wish.getByRole('button',{name:'購入・所有品へ',exact:true}).click();
 await page.getByRole('searchbox',{name:'項目を検索'}).fill('架空のデスクライト');
 await expect(page.getByRole('button',{name:'架空のデスクライトを編集',exact:true})).toBeVisible();
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
});

test('所有品の確認作業と追加購入予定を分けて表示する',async({page})=>{
 await page.setViewportSize({width:320,height:700});await page.goto('/?demo=1&ui=live');
 await page.getByRole('region',{name:'生活カテゴリ'}).getByRole('button',{name:/^家具・家電/}).click();await page.getByRole('button',{name:'ほしい物を開く（2件）',exact:true}).click();
 const wish=page.getByRole('region',{name:'ほしい物リスト'});await wish.getByRole('button',{name:'架空のデスクライトを編集',exact:true}).click();
 const dialog=page.getByRole('dialog');await dialog.getByLabel('購入状況',{exact:true}).selectOption('所有');await dialog.getByLabel('今回の購入に含める').check();await dialog.getByRole('button',{name:'保存',exact:true}).click();
 await wish.getByRole('button',{name:'購入・所有品へ',exact:true}).click();await page.getByRole('searchbox',{name:'項目を検索'}).fill('架空のデスクライト');
 const card=page.locator('article.record').filter({has:page.getByRole('button',{name:'架空のデスクライトを編集',exact:true})});await expect(card).toContainText('所有・追加購入予定');await expect(card).toContainText('追加分は未注文');await expect(card.locator('.purchase-compact-meta .purchase-group-tag')).toHaveText('所有・追加分検討中');const states=page.getByRole('group',{name:'購入状態の絞り込み'});await states.getByRole('button',{name:/^手配済み \d+件$/}).click();await expect(card).toHaveCount(0);await states.getByRole('button',{name:/^検討中 \d+件$/}).click();await expect(card).toHaveCount(1);await card.getByText('詳細・操作',{exact:true}).click();const check=card.getByRole('button',{name:'架空のデスクライトの確認作業を切り替え',exact:true});await expect(check).toHaveText('未確認');await check.click();await expect(check).toContainText('確認済み');await expect(card).toContainText('追加分は未注文');
 await card.getByRole('button',{name:'架空のデスクライトを編集',exact:true}).click();await dialog.getByLabel('今回の購入に含める').uncheck();await dialog.getByRole('button',{name:'保存',exact:true}).click();await expect(card).toHaveCount(0);const receipt=page.getByRole('region',{name:'購入状態の変更結果'});await expect(receipt).toContainText('手配済みの一覧に移動しました');await receipt.getByRole('button',{name:'変更した品目を見る'}).click();await expect(card).toContainText('手配済み');await expect(card).not.toContainText('追加分は未注文');expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
});
