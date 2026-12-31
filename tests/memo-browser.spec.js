import {test,expect} from '@playwright/test';
test('メモを編集せず読める、参照リンクを区別し固定費を混ぜない',async({page})=>{
 const remote=[];await page.route('**/*',route=>{if(new URL(route.request().url()).origin==='http://localhost:4173')return route.continue();remote.push(route.request().url());return route.abort()});
 await page.setViewportSize({width:320,height:700});await page.goto('/?demo=1&ui=live');
 await page.getByRole('navigation',{name:'主な画面'}).getByRole('button',{name:'メモ',exact:true}).click();
 const region=page.getByRole('region',{name:'メモ・リンク'});await expect(region.getByText('架空の通信費見積もり',{exact:true})).toHaveCount(0);
 const add=async(name,category,body,url)=>{await region.getByRole('button',{name:'＋ メモを追加',exact:true}).click();const d=page.getByRole('dialog');await d.getByLabel('題名（任意）',{exact:true}).fill(name);await d.getByLabel('分類（任意）',{exact:true}).fill(category);await d.getByLabel('本文',{exact:true}).fill(body);if(url)await d.getByLabel('URL（任意）',{exact:true}).fill(url);await d.getByRole('button',{name:'保存',exact:true}).click();await expect(d).toHaveCount(0)};
 await add('架空の旅行メモ','旅行','宿泊の候補を確認','');await add('架空の予約リンク','旅行','予約先の参照情報','https://example.invalid/travel');
 const filters=region.getByRole('group',{name:'メモの表示種類'});await filters.getByRole('button',{name:'リンク',exact:true}).click();
 await expect(region.getByRole('link',{name:'架空の予約リンクのリンクを開く'})).toHaveAttribute('href','https://example.invalid/travel');await expect(region.getByText('架空の旅行メモ',{exact:true})).toHaveCount(0);
 await filters.getByRole('button',{name:'メモ',exact:true}).click();await region.getByLabel('メモの分類').selectOption('旅行');await expect(region.getByText('架空の旅行メモ',{exact:true})).toBeVisible();
 await region.getByText('本文を読む',{exact:true}).click();await expect(region.getByText('宿泊の候補を確認',{exact:true})).toBeVisible();await expect(page.getByRole('dialog')).toHaveCount(0);
 await region.getByLabel('メモ・リンク内を検索').fill('存在しない');await expect(region.getByText('条件に一致するメモはありません。')).toBeVisible();await region.getByRole('button',{name:'メモの絞り込みを解除'}).click();
 await expect(region.getByText('架空の旅行メモ',{exact:true})).toBeVisible();expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);expect(remote).toEqual([]);
});


test('記録のメモは題名・本文と任意の参照情報だけを保存し、従来の生活情報編集を残す',async({page})=>{
 const remote=[];await page.route('**/*',route=>{if(new URL(route.request().url()).origin==='http://localhost:4173')return route.continue();remote.push(route.request().url());return route.abort()});
 await page.setViewportSize({width:320,height:700});await page.goto('/?demo=1&ui=live');
 const nav=page.getByRole('navigation',{name:'主な画面'}),record=nav.getByRole('button',{name:'記録',exact:true});
 await record.click();const choose=page.getByRole('dialog',{name:'何を記録しますか？'});
 await choose.getByRole('button',{name:'メモを登録',exact:true}).click();
 const create=page.getByRole('dialog',{name:'メモを追加',exact:true});
 await expect(create.getByLabel('題名（任意）',{exact:true})).toBeVisible();
 await expect(create.getByLabel('本文',{exact:true})).toBeVisible();
 await expect(create.getByLabel('URL（任意）',{exact:true})).toBeVisible();
 await expect(create.getByLabel('固定費の集計区分')).toHaveCount(0);
 await expect(create.getByLabel('金額（円）',{exact:true})).toHaveCount(0);
 await expect(create.getByLabel('契約の種類')).toHaveCount(0);
 await create.getByLabel('題名（任意）',{exact:true}).fill('架空の共有メモ');
 await create.getByLabel('本文',{exact:true}).fill('本文だけでも保存できる');
 await create.getByLabel('URL（任意）',{exact:true}).fill('example.invalid');
 await create.getByRole('button',{name:'保存',exact:true}).click();
 await expect(create.getByRole('alert')).toContainText('URLは http:// または https://');
 await create.getByLabel('URL（任意）',{exact:true}).fill('');
 await create.getByRole('button',{name:'保存',exact:true}).click();
 await expect(create).toHaveCount(0);
 await expect(page.getByText('「架空の共有メモ」を保存しました。メモ・リンクから確認できます。',{exact:true})).toBeVisible();

 // The old detailed entry is retained; exclusion of aggregation must not hide
 // the old amount field when editing an existing guide from memo browsing.
 await record.click();await choose.getByText('その他の記録',{exact:true}).click();
 await choose.getByRole('button',{name:'生活メモを登録（契約・設備）',exact:true}).click();
 const full=page.getByRole('dialog',{name:/生活メモを追加/});
 await full.getByLabel('項目名',{exact:true}).fill('架空の旧設備資料');
 await full.getByLabel('分類',{exact:true}).fill('設備');
 await full.getByLabel('詳細',{exact:true}).fill('費用は参照用');
 await full.getByLabel('金額（円）',{exact:true}).fill('2500');
 await full.getByLabel('固定費の集計区分',{exact:true}).selectOption('集計対象外');
 await full.getByRole('button',{name:'保存',exact:true}).click();
 await expect(full).toHaveCount(0);

 await nav.getByRole('button',{name:'メモ',exact:true}).click();
 const region=page.getByRole('region',{name:'メモ・リンク'});
 await region.getByRole('button',{name:'架空の共有メモを編集',exact:true}).click();
 const simple=page.getByRole('dialog',{name:'メモを編集',exact:true});
 await expect(simple.getByLabel('本文',{exact:true})).toHaveValue('本文だけでも保存できる');
 await simple.getByLabel('分類（任意）',{exact:true}).fill('固定費の参照');
 await simple.getByLabel('本文',{exact:true}).fill('編集後もメモに残す');
 await simple.getByRole('button',{name:'保存',exact:true}).click();
 await expect(simple).toHaveCount(0);
 await expect(region.getByRole('button',{name:'架空の共有メモを編集',exact:true})).toBeVisible();
 await region.getByRole('button',{name:'架空の旧設備資料を編集',exact:true}).click();
 const oldEditor=page.getByRole('dialog',{name:'項目を編集',exact:true});
 await expect(oldEditor.getByLabel('金額（円）',{exact:true})).toHaveValue('2500');
 await expect(oldEditor.getByLabel('固定費の集計区分',{exact:true})).toHaveValue('集計対象外');
 await oldEditor.getByRole('button',{name:'閉じる',exact:true}).click();
 await expect(oldEditor).toHaveCount(0);
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
 expect(remote).toEqual([]);
});

test('メモは題名なしで本文だけでも保存でき、題名は本文の先頭行になる',async({page})=>{
 await page.setViewportSize({width:320,height:700});await page.goto('/?demo=1&ui=live');
 await page.getByRole('navigation',{name:'主な画面'}).getByRole('button',{name:'メモ',exact:true}).click();
 const region=page.getByRole('region',{name:'メモ・リンク'});
 await region.getByRole('button',{name:'＋ メモを追加',exact:true}).click();
 const d=page.getByRole('dialog',{name:'メモを追加',exact:true});
 await d.getByRole('button',{name:'保存',exact:true}).click();
 await expect(d.getByRole('alert')).toContainText('題名か本文を入力してください。');
 await d.getByLabel('本文',{exact:true}).fill('架空の本文だけメモ\n二行目の補足');
 await d.getByRole('button',{name:'保存',exact:true}).click();
 await expect(d).toHaveCount(0);
 await expect(region.getByRole('button',{name:'架空の本文だけメモを編集',exact:true})).toBeVisible();
});
