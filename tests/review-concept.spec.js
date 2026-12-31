import {test,expect} from '@playwright/test';
test('目的別構成の試作は架空データ・既存編集画面・独立した金額集計を使用する',async({page})=>{
 const remote=[];
 await page.route('**/*',route=>{if(new URL(route.request().url()).origin==='http://localhost:4173')return route.continue();remote.push(route.request().url());return route.abort()});
 for(const width of [320,390]){
  await page.setViewportSize({width,height:700});
  await page.goto('/?demo=1&concept=plan');
  const nav=page.getByRole('navigation',{name:'主な画面'});
  await expect(nav.getByRole('button')).toHaveCount(4);
  await expect(page.getByRole('heading',{name:'今日、何をする？'})).toBeVisible();
  await expect(page.getByRole('region',{name:'要対応'})).toContainText('期限超過 1');
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
  const entry=page.getByRole('region',{name:'主登録入口'});
  const metric=await entry.evaluate(el=>({bottom:Math.round(el.getBoundingClientRect().bottom),navTop:Math.round(document.querySelector('.bottom-nav').getBoundingClientRect().top)}));
  console.log('CONCEPT_ENTRY '+JSON.stringify({width,height:700,...metric}));
  if(width===390)expect(metric.bottom).toBeLessThanOrEqual(metric.navTop);
  await page.getByRole('button',{name:'商品を画像から登録',exact:true}).click();
  await expect(page.getByRole('dialog',{name:'画像からまとめて登録'})).toBeVisible();
  await page.getByRole('dialog').getByRole('button',{name:'閉じる',exact:true}).click();
  await nav.getByRole('button',{name:'やること',exact:true}).click();
  await expect(page.getByRole('heading',{name:'やること',exact:true})).toBeVisible();
  await page.getByRole('button',{name:'家事',exact:true}).click();
  await expect(page.getByRole('button',{name:/架空の定期掃除/})).toBeVisible();
  await nav.getByRole('button',{name:'暮らし',exact:true}).click();
  const search=page.getByRole('searchbox',{name:'暮らしの項目を検索'});
  await search.fill('エアコン');
  await page.getByRole('region',{name:'横断検索結果'}).getByRole('button',{name:/架空のエアコン説明書/}).click();
  await expect(page.getByRole('dialog')).toBeVisible();
  await page.getByRole('dialog').getByRole('button',{name:'閉じる',exact:true}).click();
  await nav.getByRole('button',{name:'暮らし',exact:true}).click();
  await expect(search).toHaveValue('');
  await nav.getByRole('button',{name:'お金',exact:true}).click();
  await expect(page.getByRole('region',{name:'買い物予算'})).toContainText('実額入力済み 1/27件');
  await expect(page.getByRole('region',{name:'生活固定費の集計'})).toContainText('4,500');
  await nav.getByRole('button',{name:'ホーム',exact:true}).click();
  await page.getByRole('button',{name:'日常重視に切替'}).click();
  await expect(page.getByRole('button',{name:'準備重視に切替'})).toBeVisible();
  await expect(page.getByRole('button',{name:/準備チェックリスト/})).toBeVisible();
 }
 expect(remote).toEqual([]);
 await page.goto('/?demo=1&ui=legacy');
 await expect(page.getByRole('heading',{name:'今日、何をする？'})).toHaveCount(0);
 await expect(page.getByRole('navigation',{name:'主な画面'}).getByRole('button',{name:'生活情報',exact:true})).toBeVisible();
});

test('空の試作も登録入口を持ち、検索0件を解除できる',async({page})=>{
 await page.setViewportSize({width:320,height:568});
 await page.goto('/?demo=1&concept=plan&empty=1');
 await expect(page.getByText('直近の期限付き予定はありません。')).toBeVisible();
 await expect(page.getByText('購入品未登録')).toBeVisible();
 const nav=page.getByRole('navigation',{name:'主な画面'});
 await nav.getByRole('button',{name:'暮らし',exact:true}).click();
 const search=page.getByRole('searchbox',{name:'暮らしの項目を検索'});
 await search.fill('架空の検索語');
 const results=page.getByRole('region',{name:'横断検索結果'});
 await expect(results).toContainText('検索結果 0件');
 await results.getByText('登録先を選んで追加',{exact:true}).click();
 await results.getByRole('button',{name:'購入品を追加',exact:true}).click();
 const editor=page.getByRole('dialog');
 await expect(editor.getByLabel('商品名',{exact:true})).toHaveValue('');
 await editor.getByRole('button',{name:'閉じる',exact:true}).click();
 await nav.getByRole('button',{name:'暮らし',exact:true}).click();
 await expect(search).toHaveValue('');
 await search.fill('架空の検索語');
 await expect(results).toContainText('検索結果 0件');
 await results.getByRole('button',{name:'検索を解除・登録先を選ぶ',exact:true}).click();
 await expect(search).toHaveValue('');
 await nav.getByRole('button',{name:'ホーム',exact:true}).click();
 await page.evaluate(()=>document.documentElement.style.fontSize='150%');
 const metric=await page.getByRole('region',{name:'主登録入口'}).evaluate(el=>({bottom:Math.round(el.getBoundingClientRect().bottom),navTop:Math.round(document.querySelector('.bottom-nav').getBoundingClientRect().top),horizontalOverflow:document.documentElement.scrollWidth>innerWidth}));
 console.log('CONCEPT_ENTRY_LARGE_FONT '+JSON.stringify({width:320,height:568,...metric}));
 await page.getByRole('button',{name:'商品を画像から登録',exact:true}).click();
 await expect(page.getByRole('dialog',{name:'画像からまとめて登録'})).toBeVisible();
});

test('暮らしの用途別入口、横断検索、商品以外の追加',async({page})=>{
 await page.setViewportSize({width:390,height:700});
 await page.goto('/?demo=1&concept=plan');
 const nav=page.getByRole('navigation',{name:'主な画面'});
 await nav.getByRole('button',{name:'暮らし',exact:true}).click();
 await expect(page.getByRole('heading',{name:'その他の管理機能'})).toHaveCount(0);
 const search=page.getByRole('searchbox',{name:'暮らしの項目を検索'});
 await search.fill('架空の電気契約');
 await expect(page.getByRole('region',{name:'横断検索結果'})).toContainText('架空の電気契約');
 await search.fill('架空の未登録契約');
 const results=page.getByRole('region',{name:'横断検索結果'});
 await results.getByText('登録先を選んで追加',{exact:true}).click();
 await results.getByRole('button',{name:'契約・設備メモを追加',exact:true}).click();
 await expect(page.getByRole('dialog').getByLabel('項目名',{exact:true})).toHaveValue('');
 await page.getByRole('dialog').getByRole('button',{name:'閉じる',exact:true}).click();
 await expect(search).toHaveValue('架空の未登録契約');
 await nav.getByRole('button',{name:'やること',exact:true}).click();
 await page.getByText('やることを追加',{exact:true}).click();
 await page.getByRole('button',{name:'手続きを追加',exact:true}).click();
 await expect(page.getByRole('dialog').getByLabel('手続き名',{exact:true})).toBeVisible();
 await page.getByRole('dialog').getByRole('button',{name:'閉じる',exact:true}).click();
 await page.getByRole('button',{name:'住まいの未確認記録（旧ネット・防犯）',exact:true}).click();
 await expect(nav.getByRole('button',{name:'やること',exact:true})).toHaveAttribute('aria-current','page');
 await expect(page.getByLabel('状態',{exact:true})).toHaveValue('open');
});

test('確認済みの住まいの記録は暮らしの現在地を維持する',async({page})=>{
 await page.goto('/?demo=1&concept=plan');
 const nav=page.getByRole('navigation',{name:'主な画面'});
 await nav.getByRole('button',{name:'暮らし',exact:true}).click();
 await page.getByRole('button',{name:/確認済みの住まいの記録/}).click();
 await expect(nav.getByRole('button',{name:'暮らし',exact:true})).toHaveAttribute('aria-current','page');
 await expect(page.getByLabel('状態',{exact:true})).toHaveValue('done');
 await page.getByRole('button',{name:'‹ 暮らしに戻る',exact:true}).click();
 await expect(page.getByRole('searchbox',{name:'暮らしの項目を検索'})).toBeVisible();
});


test('portalの生活メモは簡易フォーム、見積もりは従来の金額フォームを維持する',async({page})=>{
 await page.goto('/?demo=1&concept=portal');
 const nav=page.getByRole('navigation',{name:'主な画面'});
 await nav.getByRole('button',{name:'暮らし',exact:true}).click();
 await page.getByRole('button',{name:'契約・設備メモ',exact:false}).filter({hasNotText:'追加'}).click();
 const purpose=page.getByRole('group',{name:'用途',exact:true});
 await expect(purpose.getByRole('button',{name:/^生活メモ \d+件$/})).toHaveAttribute('aria-pressed','true');
 await page.getByRole('button',{name:'＋ 生活メモに追加',exact:true}).click();
 let dialog=page.getByRole('dialog',{name:'メモを追加',exact:true});
 await expect(dialog.getByLabel('固定費の集計区分')).toHaveCount(0);
 await expect(dialog.getByLabel(/金額/)).toHaveCount(0);
 await dialog.getByLabel('題名（任意）',{exact:true}).fill('架空の参照メモ');
 await dialog.getByLabel('本文',{exact:true}).fill('説明書を確認する');
 await dialog.getByRole('button',{name:'保存',exact:true}).click();
 await expect(dialog).toHaveCount(0);
 await expect(page.locator('article.record').filter({has:page.getByRole('button',{name:'架空の参照メモ',exact:true})}).locator('.record-summary')).toHaveText('説明書を確認する');
 await page.getByRole('button',{name:'架空の参照メモを編集',exact:true}).click();
 dialog=page.getByRole('dialog',{name:'メモを編集',exact:true});
 await expect(dialog.getByLabel('本文',{exact:true})).toHaveValue('説明書を確認する');
 await expect(dialog.getByLabel('固定費の集計区分')).toHaveCount(0);
 await dialog.getByRole('button',{name:'閉じる',exact:true}).click();
 await purpose.getByRole('button',{name:/^固定費・見積もり \d+件$/}).click();
 await page.getByRole('button',{name:'＋ 固定費の見積もりに追加',exact:true}).click();
 await expect(page.getByRole('dialog').getByLabel('固定費の集計区分')).toBeVisible();
 const full=page.getByRole('dialog');
 await full.getByLabel('項目名',{exact:true}).fill('架空の金額付き参照資料');
 await full.getByLabel('分類',{exact:true}).fill('設備');
 await full.getByLabel('詳細',{exact:true}).fill('費用は参照用');
 await full.getByLabel('金額（円）',{exact:true}).fill('2500');
 await full.getByLabel('固定費の集計区分',{exact:true}).selectOption('集計対象外');
 await full.getByRole('button',{name:'保存',exact:true}).click();
 await expect(full).toHaveCount(0);
 await purpose.getByRole('button',{name:/^生活メモ \d+件$/}).click();
 const summary=page.locator('article.record').filter({has:page.getByRole('button',{name:'架空の金額付き参照資料',exact:true})}).locator('.record-summary');
 await expect(summary).toContainText('集計対象外');
 await expect(summary).toContainText('2,500');
});

test('標準・portalデモはOS配色を追随し、明示URLはOSより優先する',async({page})=>{
 for(const url of ['/?demo=1','/?demo=1&concept=portal']){
  await page.emulateMedia({colorScheme:'dark'});
  await page.goto(url);
  const html=page.locator('html');
  await expect(html).toHaveAttribute('data-review-theme','dark');
  await page.emulateMedia({colorScheme:'light'});
  await expect(html).not.toHaveAttribute('data-review-theme','dark');
  await page.emulateMedia({colorScheme:'dark'});
  await page.goto(url+'&theme=light');
  await expect(html).not.toHaveAttribute('data-review-theme','dark');
  await page.emulateMedia({colorScheme:'light'});
  await page.goto(url+'&theme=dark');
  await expect(html).toHaveAttribute('data-review-theme','dark');
 }
});

test('目的別購入予算の公開標準デモ導線を確認する',async({page})=>{
 await page.goto('/?demo=1');
 await page.getByRole('navigation',{name:'主な画面'}).getByRole('button',{name:'暮らし',exact:true}).click();
 await page.getByRole('region',{name:'暮らしのメニュー'}).getByRole('button',{name:'購入・備品',exact:true}).click();
 await page.getByRole('region',{name:'購入予算の概要'}).getByRole('button',{name:'購入予算の内訳を見る ›',exact:true}).click();
 const budget=page.getByRole('region',{name:'共有の目的別購入予算'});
 await expect(budget).toBeVisible();
 await expect(budget.getByRole('group',{name:'未分類の購入予算',exact:true})).toBeVisible();
});
