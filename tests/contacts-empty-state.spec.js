import {test,expect} from '@playwright/test';

test('空の連絡先は追加を優先し、登録後の検索0件では絞り込みを保持する',async({page})=>{
 await page.setViewportSize({width:320,height:844});
 await page.goto('/?demo=1&theme=dark');
 await page.getByRole('navigation',{name:'主な画面'}).getByRole('button',{name:'暮らし',exact:true}).click();
 await page.getByRole('region',{name:'暮らしのメニュー'}).getByRole('button',{name:'連絡先',exact:true}).click();
 await expect(page.getByText('連絡先はまだありません。上の追加ボタンから登録できます。')).toBeVisible();
 await expect(page.getByRole('searchbox',{name:'項目を検索'})).toHaveCount(0);
 await page.getByRole('button',{name:'＋ 連絡先に追加'}).click();
 const dialog=page.getByRole('dialog',{name:'連絡先に追加'});
 await dialog.getByLabel('連絡先名',{exact:true}).fill('架空の連絡先');
 await dialog.getByRole('button',{name:'保存',exact:true}).click();
 await expect(dialog).toHaveCount(0);
 const search=page.getByRole('searchbox',{name:'項目を検索'});
 await expect(search).toBeVisible();
 await expect(page.getByText('架空の連絡先',{exact:true})).toBeVisible();
 await search.fill('一致しない架空の検索語987654');
 await expect(page.getByText('条件に一致する項目がありません。',{exact:true})).toBeVisible();
 await expect(page.getByRole('button',{name:'絞り込みを解除',exact:true})).toBeVisible();
 await page.getByRole('button',{name:'絞り込みを解除',exact:true}).click();
 await expect(page.getByText('架空の連絡先',{exact:true})).toBeVisible();
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1)).toBe(true);
});

test('portal構成の連絡先0件でも検索等の操作を出さず追加へ案内する',async({page})=>{
 await page.setViewportSize({width:320,height:844});
 await page.goto('/?demo=1&concept=portal&empty=1');
 await page.getByRole('navigation',{name:'主な画面'}).getByRole('button',{name:'暮らし',exact:true}).click();
 await page.getByRole('button',{name:/^連絡先 0件/}).click();
 await expect(page.getByRole('heading',{name:'連絡先',exact:true})).toBeVisible();
 await expect(page.getByText('連絡先はまだありません。上の追加ボタンから登録できます。')).toBeVisible();
 await expect(page.getByRole('searchbox',{name:'項目を検索'})).toHaveCount(0);
 await expect(page.getByRole('button',{name:'複数選択・削除',exact:true})).toHaveCount(0);
 await expect(page.getByRole('button',{name:'未完了・未確認 0件',exact:true})).toHaveCount(0);
 // 分類の管理導線は従来どおり残す（保存済み分類がある場合は操作も戻る）
 await expect(page.getByText('分類を編集',{exact:true})).toBeVisible();
 await page.getByRole('button',{name:'＋ 連絡先に追加'}).click();
 const dialog=page.getByRole('dialog',{name:'連絡先に追加'});
 await dialog.getByLabel('連絡先名',{exact:true}).fill('架空の連絡先');
 await dialog.getByRole('button',{name:'保存',exact:true}).click();
 await expect(dialog).toHaveCount(0);
 await expect(page.getByRole('searchbox',{name:'項目を検索'})).toBeVisible();
 await expect(page.getByText('架空の連絡先',{exact:true})).toBeVisible();
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1)).toBe(true);
});

test('legacy構成の連絡先0件でも検索等の操作を出さず追加へ案内する',async({page})=>{
 await page.setViewportSize({width:390,height:844});
 await page.goto('/?demo=1&ui=legacy');
 await page.getByRole('navigation',{name:'主な画面'}).getByRole('button',{name:'その他',exact:true}).click();
 await page.getByRole('button',{name:/^連絡先/}).first().click();
 await expect(page.getByRole('heading',{name:'連絡先',exact:true})).toBeVisible();
 await expect(page.getByText('連絡先はまだありません。上の追加ボタンから登録できます。')).toBeVisible();
 await expect(page.getByRole('searchbox',{name:'項目を検索'})).toHaveCount(0);
 await expect(page.getByRole('button',{name:'複数選択・削除',exact:true})).toHaveCount(0);
 await expect(page.getByRole('button',{name:'＋ 連絡先に追加'})).toBeVisible();
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1)).toBe(true);
});

test('連絡先0件でも保存済み分類があれば検索等の操作を残す',async({page})=>{
 await page.setViewportSize({width:390,height:844});
 await page.goto('/?demo=1&concept=portal&empty=1');
 await page.getByRole('navigation',{name:'主な画面'}).getByRole('button',{name:'暮らし',exact:true}).click();
 await page.getByRole('button',{name:/^連絡先 0件/}).click();
 await expect(page.getByRole('searchbox',{name:'項目を検索'})).toHaveCount(0);
 await page.getByText('分類を編集',{exact:true}).click();
 await page.getByLabel('新しい分類名・統合先').fill('架空の分類');
 await page.getByRole('button',{name:'分類を追加',exact:true}).click();
 await expect(page.getByRole('searchbox',{name:'項目を検索'})).toBeVisible();
 await expect(page.getByRole('button',{name:/^架空の分類/})).toBeVisible();
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1)).toBe(true);
});
