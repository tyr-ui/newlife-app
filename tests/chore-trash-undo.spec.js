import {test,expect} from '@playwright/test';

test('家事の編集画面からゴミ箱へ移動しても直後に元に戻せる',async({page})=>{
 await page.setViewportSize({width:390,height:844});
 await page.goto('/?demo=1&theme=light');
 await page.getByRole('navigation',{name:'主な画面'}).getByRole('button',{name:'暮らし',exact:true}).click();
 await page.getByRole('region',{name:'暮らしのメニュー'}).getByRole('button',{name:/^家事 掃除・消耗品/}).click();
 const sample=page.locator('article').filter({hasText:'架空の定期掃除'});
 await expect(sample).toBeVisible();
 await sample.getByRole('button',{name:'編集',exact:true}).click();
 const dialog=page.getByRole('dialog',{name:'家事を編集'});
 await dialog.getByRole('button',{name:'ゴミ箱へ移動',exact:true}).click();
 await expect(dialog.getByRole('region',{name:'家事のゴミ箱移動確認'})).toContainText('移動した直後はこの画面で取り消せます。');
 await dialog.getByRole('button',{name:'ゴミ箱へ移動する',exact:true}).click();
 await expect(dialog).toHaveCount(0);
 await expect(sample).toHaveCount(0);
 const notice=page.getByRole('region',{name:'直前のゴミ箱移動'});
 await expect(notice).toContainText('架空の定期掃除');
 await notice.getByRole('button',{name:'元に戻す',exact:true}).click();
 await expect(page.getByText('「架空の定期掃除」をゴミ箱から戻しました。')).toBeVisible();
 await expect(sample).toBeVisible();
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1)).toBe(true);
});

test('編集画面のゴミ箱確認は直後の取り消しを案内する',async({page})=>{
 await page.setViewportSize({width:320,height:844});
 await page.goto('/?demo=1&theme=dark');
 await page.getByRole('navigation',{name:'主な画面'}).getByRole('button',{name:'暮らし',exact:true}).click();
 await page.getByRole('region',{name:'暮らしのメニュー'}).getByRole('button',{name:'連絡先',exact:true}).click();
 await page.getByRole('button',{name:'＋ 連絡先に追加'}).click();
 const dialog=page.getByRole('dialog');
 await dialog.getByLabel('連絡先名',{exact:true}).fill('架空の窓口');
 await dialog.getByRole('button',{name:'保存',exact:true}).click();
 await expect(dialog).toHaveCount(0);
 const row=page.locator('article').filter({hasText:'架空の窓口'});
 await row.getByRole('button',{name:/編集|詳細/}).first().click();
 const editor=page.getByRole('dialog');
 await editor.getByRole('button',{name:'ゴミ箱へ移動',exact:true}).click();
 await expect(editor.getByRole('region',{name:'編集項目のゴミ箱移動確認'})).toContainText('移動した直後はこの画面で取り消せます。');
 await editor.getByRole('button',{name:'キャンセル',exact:true}).click();
 await expect(row).toBeVisible();
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1)).toBe(true);
});

test('家事は担当で絞り込め、件数表示も担当の範囲に一致する',async({page})=>{
 await page.setViewportSize({width:390,height:844});
 await page.goto('/?demo=1&theme=light');
 await page.getByRole('navigation',{name:'主な画面'}).getByRole('button',{name:'暮らし',exact:true}).click();
 await page.getByRole('region',{name:'暮らしのメニュー'}).getByRole('button',{name:/^家事 掃除・消耗品/}).click();
 const sample=page.locator('article').filter({hasText:'架空の定期掃除'});
 await sample.getByRole('button',{name:'編集',exact:true}).click();
 let dialog=page.getByRole('dialog',{name:'家事を編集'});
 await dialog.getByLabel('担当（任意）').fill('架空の担当A');
 await dialog.getByRole('button',{name:'保存',exact:true}).click();
 await expect(dialog).toHaveCount(0);
 await page.getByRole('button',{name:'＋ 家事を追加'}).click();
 dialog=page.getByRole('dialog',{name:'家事を追加'});
 await dialog.getByLabel('家事名').fill('架空の風呂掃除');
 await dialog.getByLabel('担当（任意）').fill('架空の担当B');
 await dialog.getByRole('button',{name:'保存',exact:true}).click();
 await expect(dialog).toHaveCount(0);
 const other=page.locator('article').filter({hasText:'架空の風呂掃除'});
 await expect(sample).toBeVisible();
 await expect(other).toBeVisible();
 const assignee=page.getByLabel('家事の担当');
 await assignee.selectOption('person:架空の担当A');
 await expect(sample).toBeVisible();
 await expect(other).toHaveCount(0);
 await expect(page.getByRole('button',{name:/すべて\s*1件/})).toBeVisible();
 await assignee.selectOption('unset');
 await expect(page.getByText('表示条件に合う家事はありません（すべて2件）。')).toBeVisible();
 await page.getByRole('button',{name:'すべての家事を見る（2件）'}).click();
 await expect(sample).toBeVisible();
 await expect(other).toBeVisible();
 await expect(assignee).toHaveValue('');
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1)).toBe(true);
});

test('次回予定日が過去の家事は保存前に注意するが保存は妨げない',async({page})=>{
 await page.setViewportSize({width:320,height:844});
 await page.goto('/?demo=1&theme=dark');
 await page.getByRole('navigation',{name:'主な画面'}).getByRole('button',{name:'暮らし',exact:true}).click();
 await page.getByRole('region',{name:'暮らしのメニュー'}).getByRole('button',{name:/^家事 掃除・消耗品/}).click();
 await page.getByRole('button',{name:'＋ 家事を追加'}).click();
 const dialog=page.getByRole('dialog',{name:'家事を追加'});
 await dialog.getByLabel('家事名').fill('過去日付の家事');
 const due=dialog.getByLabel('次回予定日');
 await due.fill('2020-01-01');
 await expect(dialog.getByText(/次回予定日（2020\/01\/01）が過去の日付です/)).toBeVisible();
 await expect(due).toHaveAttribute('aria-describedby',/.+/);
 // 停止中にすると期限超過表示にならないため注意は消える。
 await dialog.getByLabel('有効').uncheck();
 await expect(dialog.getByText(/が過去の日付です/)).toHaveCount(0);
 await dialog.getByLabel('有効').check();
 await expect(dialog.getByText(/が過去の日付です/)).toBeVisible();
 await dialog.getByRole('button',{name:'保存',exact:true}).click();
 await expect(dialog).toHaveCount(0);
 await expect(page.locator('article').filter({hasText:'過去日付の家事'})).toContainText('期限超過');
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1)).toBe(true);
});

test('同名の家事を追加すると二重登録の注意が出るが保存は妨げない',async({page})=>{
 await page.setViewportSize({width:320,height:844});
 await page.goto('/?demo=1&theme=dark');
 await page.getByRole('navigation',{name:'主な画面'}).getByRole('button',{name:'暮らし',exact:true}).click();
 await page.getByRole('region',{name:'暮らしのメニュー'}).getByRole('button',{name:/^家事 掃除・消耗品/}).click();
 await page.getByRole('button',{name:'＋ 家事を追加'}).click();
 const dialog=page.getByRole('dialog',{name:'家事を追加'});
 const title=dialog.getByLabel('家事名');
 await title.fill('架空の定期掃除');
 await expect(dialog.getByText(/同じ名前の家事が既に1件あります/)).toBeVisible();
 await expect(title).toHaveAttribute('aria-describedby',/.+/);
 // 別の名前に直すと消える。
 await title.fill('架空の風呂掃除');
 await expect(dialog.getByText(/同じ名前の家事/)).toHaveCount(0);
 await title.fill('架空の定期掃除');
 await expect(dialog.getByText(/同じ名前の家事が既に1件あります/)).toBeVisible();
 await dialog.getByRole('button',{name:'保存',exact:true}).click();
 await expect(dialog).toHaveCount(0);
 await expect(page.locator('article').filter({hasText:'架空の定期掃除'})).toHaveCount(2);
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1)).toBe(true);
});

test('買い足しの印が付いた消耗品を停止すると保存前に注意するが保存は妨げない',async({page})=>{
 await page.setViewportSize({width:390,height:844});
 await page.goto('/?demo=1&theme=light');
 await page.getByRole('navigation',{name:'主な画面'}).getByRole('button',{name:'暮らし',exact:true}).click();
 await page.getByRole('region',{name:'暮らしのメニュー'}).getByRole('button',{name:/^家事/}).first().click();
 await page.getByText('消耗品の残量確認を追加').click();
 await page.getByRole('button',{name:'＋ 自由に消耗品を追加'}).click();
 const dialog=page.getByRole('dialog');
 await dialog.getByLabel('家事名').fill('架空の洗剤残量確認');
 await dialog.getByRole('button',{name:'保存',exact:true}).click();
 await expect(dialog).toHaveCount(0);
 const card=page.locator('article').filter({hasText:'架空の洗剤残量確認'});
 await card.getByRole('button',{name:'買い足しが必要',exact:true}).click();
 await expect(card).toContainText('必要（共有中）');
 await card.getByRole('button',{name:'編集',exact:true}).click();
 const editor=page.getByRole('dialog',{name:'家事を編集'});
 const active=editor.getByLabel('有効');
 await active.uncheck();
 await expect(editor.getByText(/買い足しの印が付いたまま停止します/)).toBeVisible();
 await expect(active).toHaveAttribute('aria-describedby',/.+/);
 // 有効に戻すと消え、停止のままそのまま保存もできる。
 await active.check();
 await expect(editor.getByText(/買い足しの印が付いたまま停止します/)).toHaveCount(0);
 await active.uncheck();
 await expect(editor.getByText(/買い足しの印が付いたまま停止します/)).toBeVisible();
 await editor.getByRole('button',{name:'保存',exact:true}).click();
 await expect(editor).toHaveCount(0);
 await expect(card).toContainText('停止中');
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1)).toBe(true);
});

test('買い足しの印がある消耗品の分類を変えると印が消える注意が出るが保存は妨げない',async({page})=>{
 await page.setViewportSize({width:390,height:844});
 await page.goto('/?demo=1&theme=light');
 await page.getByRole('navigation',{name:'主な画面'}).getByRole('button',{name:'暮らし',exact:true}).click();
 await page.getByRole('region',{name:'暮らしのメニュー'}).getByRole('button',{name:/^家事/}).first().click();
 await page.getByText('消耗品の残量確認を追加').click();
 await page.getByRole('button',{name:'＋ 自由に消耗品を追加'}).click();
 const dialog=page.getByRole('dialog');
 await dialog.getByLabel('家事名').fill('架空のシャンプー残量確認');
 await dialog.getByRole('button',{name:'保存',exact:true}).click();
 await expect(dialog).toHaveCount(0);
 const card=page.locator('article').filter({hasText:'架空のシャンプー残量確認'});
 await card.getByRole('button',{name:'買い足しが必要',exact:true}).click();
 await expect(card).toContainText('必要（共有中）');
 await card.getByRole('button',{name:'編集',exact:true}).click();
 const editor=page.getByRole('dialog',{name:'家事を編集'});
 const category=editor.getByLabel('分類');
 await category.fill('掃除');
 await expect(editor.getByText(/買い足しの印が削除され/)).toBeVisible();
 await expect(category).toHaveAttribute('aria-describedby',/.+/);
 // 消耗品に戻すと消え、変えたままそのまま保存もできる。
 await category.fill('消耗品');
 await expect(editor.getByText(/買い足しの印が削除され/)).toHaveCount(0);
 await category.fill('掃除');
 await expect(editor.getByText(/買い足しの印が削除され/)).toBeVisible();
 await editor.getByRole('button',{name:'保存',exact:true}).click();
 await expect(editor).toHaveCount(0);
 await expect(card).not.toContainText('必要（共有中）');
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1)).toBe(true);
});

test('周期より大幅に先の次回予定日は保存前に注意するが保存は妨げない',async({page})=>{
 await page.setViewportSize({width:320,height:844});
 await page.goto('/?demo=1&theme=dark');
 await page.getByRole('navigation',{name:'主な画面'}).getByRole('button',{name:'暮らし',exact:true}).click();
 await page.getByRole('region',{name:'暮らしのメニュー'}).getByRole('button',{name:/^家事/}).first().click();
 await page.getByRole('button',{name:'＋ 家事を追加'}).click();
 const dialog=page.getByRole('dialog',{name:'家事を追加'});
 await dialog.getByLabel('家事名').fill('架空の週次掃除');
 await dialog.getByLabel('周期（日）').fill('7');
 const nextDue=dialog.getByLabel('次回予定日');
 const far=new Date(Date.now()+365*864e5).toISOString().slice(0,10);
 await nextDue.fill(far);
 await expect(dialog.getByText(/周期7日に対して約\d+日先です/)).toBeVisible();
 await expect(nextDue).toHaveAttribute('aria-describedby',/.+/);
 // 周期の範囲内に戻すと消え、先の日付のままそのまま保存もできる。
 const near=new Date(Date.now()+7*864e5).toISOString().slice(0,10);
 await nextDue.fill(near);
 await expect(dialog.getByText(/周期7日に対して/)).toHaveCount(0);
 await nextDue.fill(far);
 await expect(dialog.getByText(/周期7日に対して約\d+日先です/)).toBeVisible();
 await dialog.getByRole('button',{name:'保存',exact:true}).click();
 await expect(dialog).toHaveCount(0);
 await expect(page.locator('article').filter({hasText:'架空の週次掃除'})).toContainText(far);
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1)).toBe(true);
});

test('開けない説明書URLは保存前に欄の直下で注意し、直すと消える',async({page})=>{
 await page.setViewportSize({width:390,height:844});
 await page.goto('/?demo=1&theme=light');
 await page.getByRole('navigation',{name:'主な画面'}).getByRole('button',{name:'暮らし',exact:true}).click();
 await page.getByRole('region',{name:'暮らしのメニュー'}).getByRole('button',{name:/^家事 掃除・消耗品/}).click();
 await page.getByRole('button',{name:'＋ 家事を追加'}).click();
 const dialog=page.getByRole('dialog',{name:'家事を追加'});
 await dialog.getByLabel('家事名').fill('架空の換気扇掃除');
 const url=dialog.getByLabel('説明書URL');
 await url.fill('example.com/manual');
 const notice=dialog.getByText(/この説明書URLはリンクとして開けません/);
 await expect(notice).toBeVisible();
 await expect(url).toHaveAttribute('aria-describedby',await notice.getAttribute('id'));
 await url.fill('https://example.com/manual');
 await expect(notice).toHaveCount(0);
 await dialog.getByRole('button',{name:'保存',exact:true}).click();
 await expect(dialog).toHaveCount(0);
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1)).toBe(true);
});

test('周期が1年を超える家事は次回が大幅に先になる注意が出るが保存は妨げない',async({page})=>{
 await page.setViewportSize({width:320,height:844});
 await page.goto('/?demo=1&theme=dark');
 await page.getByRole('navigation',{name:'主な画面'}).getByRole('button',{name:'暮らし',exact:true}).click();
 await page.getByRole('region',{name:'暮らしのメニュー'}).getByRole('button',{name:/^家事 掃除・消耗品/}).click();
 await page.getByRole('button',{name:'＋ 家事を追加'}).click();
 const dialog=page.getByRole('dialog',{name:'家事を追加'});
 await dialog.getByLabel('家事名').fill('架空のエアコン点検');
 const interval=dialog.getByLabel('周期（日）');
 await interval.fill('3650');
 const notice=dialog.getByText(/周期が3650日（約10年）です/);
 await expect(notice).toBeVisible();
 await expect(interval).toHaveAttribute('aria-describedby',await notice.getAttribute('id'));
 await interval.fill('365');
 await expect(notice).toHaveCount(0);
 await interval.fill('730');
 await expect(dialog.getByText(/周期が730日（約2年）です/)).toBeVisible();
 await dialog.getByRole('button',{name:'保存',exact:true}).click();
 await expect(dialog).toHaveCount(0);
 await expect(page.getByRole('heading',{name:'架空のエアコン点検'})).toBeVisible();
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1)).toBe(true);
});

test('次回予定日が最終実施日以前の家事は保存前に注意するが保存は妨げない',async({page})=>{
 await page.setViewportSize({width:320,height:844});
 await page.goto('/?demo=1&theme=dark');
 await page.getByRole('navigation',{name:'主な画面'}).getByRole('button',{name:'暮らし',exact:true}).click();
 await page.getByRole('region',{name:'暮らしのメニュー'}).getByRole('button',{name:/^家事 掃除・消耗品/}).click();
 const sample=page.locator('article').filter({hasText:'架空の定期掃除'});
 await sample.getByRole('button',{name:/今日の完了を記録/}).click();
 await expect(sample).toContainText('今日は完了済み');
 await sample.getByRole('button',{name:'編集',exact:true}).click();
 const dialog=page.getByRole('dialog',{name:'家事を編集'});
 const today=new Date().toLocaleDateString('sv-SE',{timeZone:'Asia/Tokyo'});
 const nextDue=dialog.getByLabel('次回予定日');
 await nextDue.fill(today);
 const notice=dialog.getByText(/が最終実施日（.*）以前です/);
 await expect(notice).toBeVisible();
 await expect(nextDue).toHaveAttribute('aria-describedby',await notice.getAttribute('id'));
 // 先の日付に直すと消える。
 const later=new Date(Date.parse(today+'T00:00:00Z')+7*86400000).toISOString().slice(0,10);
 await nextDue.fill(later);
 await expect(notice).toHaveCount(0);
 await nextDue.fill(today);
 await expect(notice).toBeVisible();
 await dialog.getByRole('button',{name:'保存',exact:true}).click();
 await expect(dialog).toHaveCount(0);
 await expect(sample).toContainText('今日が期限');
 await expect(sample).toContainText('今日は完了済み');
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1)).toBe(true);
});
