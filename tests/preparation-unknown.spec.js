import {expect,test} from '@playwright/test';

test('時期の絞り込みが空なら、条件を保ったまま時期未整理の準備へ移れる',async({page})=>{
  await page.goto('/tests/preparation-unknown-fixture.html');
  const stage=page.getByRole('combobox',{name:'準備の時期'});
  const kind=page.getByRole('combobox',{name:'準備の種類'});
  const area=page.getByRole('combobox',{name:'準備の場所'});
  const search=page.getByRole('searchbox',{name:'準備項目を検索'});
  const shortcut=page.getByRole('button',{name:'時期未整理の1件を見る'});
  await kind.selectOption('measurements');
  await area.selectOption('place:玄関');
  await search.fill('通路');
  await stage.selectOption('day');
  await expect(page.getByRole('heading',{name:'玄関の通路高さ'})).toBeVisible();
  await expect(shortcut).toHaveCount(0);
  await stage.selectOption('before');
  await expect(shortcut).toBeVisible({timeout:1500});
  await shortcut.click();
  await expect(stage).toHaveValue('unknown');
  await expect(page.getByText(/^1件 ／ 期限が確定した項目を先に表示/)).toBeFocused();
  await expect(kind).toHaveValue('measurements');
  await expect(area).toHaveValue('place:玄関');
  await expect(search).toHaveValue('通路');
  await expect(page.getByRole('button',{name:'残りの準備'})).toHaveAttribute('aria-pressed','true');
  await expect(page.getByRole('article')).toHaveCount(1);
  await expect(page.getByRole('heading',{name:'玄関の通路幅'})).toBeVisible();
  await stage.selectOption('before');
  await search.fill('該当なし');
  await expect(page.getByText('表示条件に一致する準備項目はありません。')).toBeVisible();
  await expect(shortcut).toHaveCount(0);
});

test('準備の更新失敗を対象の操作欄に表示し、再操作で解消する',async({page})=>{
  await page.goto('/tests/preparation-unknown-fixture.html?retry');
  const card=page.getByRole('article').filter({has:page.getByRole('heading',{name:'玄関の通路幅',exact:true})});
  const button=card.getByRole('button',{name:'玄関の通路幅の準備チェック'});
  await button.click();
  await expect(card.getByRole('alert')).toContainText('この項目を更新できませんでした');
  await expect(button).toHaveAttribute('aria-pressed','false');
  await expect(page.getByRole('article').filter({has:page.getByRole('heading',{name:'居室の通路幅',exact:true})}).getByRole('alert')).toHaveCount(0);
  await button.click();
  await expect(card).toHaveCount(0);
  await expect(page.getByRole('status').filter({hasText:'「玄関の通路幅」を完了・確認済みに更新しました。'})).toBeVisible();
  await page.getByRole('button',{name:'完了・確認済み',exact:true}).click();
  await expect(card.getByRole('alert')).toHaveCount(0);
  await expect(button).toHaveAttribute('aria-pressed','true');
});

test('準備のページ移動で検索条件を保持し、結果先頭と表示範囲を確認できる',async({page})=>{
  await page.goto('/tests/preparation-unknown-fixture.html?pages');
  const search=page.getByRole('searchbox',{name:'準備項目を検索'});
  await search.fill('架空準備');
  const stage=page.getByRole('combobox',{name:'準備の時期'});
  await stage.selectOption('purchase');
  const summary=page.getByText(/^25件 ／ 期限が確定した項目を先に表示/);
  await expect(page.getByText('25件中 1〜20件を表示')).toBeVisible();
  await expect(page.getByRole('article')).toHaveCount(20);
  await page.getByRole('button',{name:'次の20件'}).click();
  await expect(summary).toBeFocused();
  await expect(page.getByText('25件中 21〜25件を表示')).toBeVisible();
  await expect(page.getByRole('article')).toHaveCount(5);
  await expect(page.getByRole('heading',{name:'架空準備 21',exact:true})).toBeVisible();
  await expect(search).toHaveValue('架空準備');
  await expect(stage).toHaveValue('purchase');
  await expect(page.getByRole('button',{name:'次の20件'})).toBeDisabled();
  await page.getByRole('button',{name:'前の20件'}).click();
  await expect(summary).toBeFocused();
  await expect(page.getByText('25件中 1〜20件を表示')).toBeVisible();
  await expect(page.getByRole('heading',{name:'架空準備 01',exact:true})).toBeVisible();
});

test('通常一覧から不要な手続きだけゴミ箱へ移し、採寸と別手続きを残す',async({page})=>{
 await page.goto('/tests/preparation-unknown-fixture.html?overlap');
 const task=page.getByRole('article').filter({has:page.getByRole('heading',{name:'洗濯機パン/蛇口・排水・設置高さ測定',exact:true})});
 const measure=page.getByRole('article').filter({has:page.getByRole('heading',{name:'防水パン内寸',exact:true})});
 await expect(task.getByText('重複・関連候補 1件',{exact:true})).toBeVisible();
 await task.getByText('詳細・整理',{exact:true}).click();
 const trash=task.getByRole('button',{name:'ゴミ箱へ移動'});
 page.once('dialog',d=>d.dismiss());await trash.click();await expect(task).toBeVisible();
 await page.getByRole('button',{name:'重複・関連候補を確認（1組・2件）'}).click();
 await expect(page.getByRole('article')).toHaveCount(2);
 await expect(task.getByRole('button',{name:'採寸：防水パン内寸'})).toBeVisible();
 await expect(task.getByText('洗濯機置き場 ・ 購入前 ・ 64 cm',{exact:true})).toBeVisible();
 if(!await trash.isVisible())await task.getByText('詳細・整理',{exact:true}).click();
 page.once('dialog',d=>d.accept());await trash.click();await expect(task).toHaveCount(0);
 await page.getByRole('button',{name:'重複候補の表示を解除'}).click();
 await expect(measure).toBeVisible();await expect(page.getByRole('heading',{name:'ガス使用開始と立会い予約'})).toBeVisible();
 await expect(measure.getByRole('button',{name:'防水パン内寸の準備チェック'})).toHaveAttribute('aria-pressed','false');
});

test('相手の更新で一覧から外れた項目も、自分の更新を確認できなかったと分かる',async({page})=>{
  await page.setViewportSize({width:320,height:568});
  await page.goto('/tests/preparation-unknown-fixture.html?retry&peer');
  const card=page.getByRole('article').filter({has:page.getByRole('heading',{name:'玄関の通路幅',exact:true})});
  await card.getByRole('button',{name:'玄関の通路幅の準備チェック'}).click();
  await expect(card).toHaveCount(0);
  await expect(page.getByRole('alert')).toContainText('「玄関の通路幅」の更新を確認できませんでした。');
  await expect(page.getByRole('status').filter({hasText:'「玄関の通路幅」を完了・確認済みに更新しました。'})).toHaveCount(0);
  await page.getByRole('button',{name:'完了・確認済み',exact:true}).click();
  await expect(card.getByRole('button',{name:'玄関の通路幅の準備チェック'})).toHaveAttribute('aria-pressed','true');
  await expect(page.getByRole('alert')).toHaveCount(0);
});

test('期限の絞り込みを検索と併用しリセットできる',async({page})=>{
 await page.clock.setFixedTime(new Date('2028-02-29T03:00:00Z'));
 await page.goto('/tests/preparation-unknown-fixture.html?deadlines');
 const deadline=page.getByRole('combobox',{name:'準備の期限'});
 await deadline.selectOption('soon');
 await expect(page.getByRole('article')).toHaveCount(3);
 await expect(page.getByRole('heading',{name:'架空7日後',exact:true})).toBeVisible();
 await expect(page.getByRole('heading',{name:'架空8日後',exact:true})).toHaveCount(0);
 await page.getByRole('searchbox',{name:'準備項目を検索'}).fill('当日');
 await expect(page.getByRole('article')).toHaveCount(1);
 await page.getByRole('button',{name:'絞り込みをリセット',exact:true}).click();
 await expect(deadline).toHaveValue('');
 await expect(page.getByRole('article')).toHaveCount(5);
 await deadline.selectOption('unset');
 await expect(page.getByRole('heading',{name:'架空未確定',exact:true})).toBeVisible();
 await expect(page.getByRole('article')).toHaveCount(1);
});

test('担当と期限の組み合わせで必要な手続きだけ確認できる',async({page})=>{
 await page.setViewportSize({width:320,height:568});
 await page.clock.setFixedTime(new Date('2028-02-29T03:00:00Z'));
 await page.goto('/tests/preparation-unknown-fixture.html?deadlines');
 const assignee=page.getByRole('combobox',{name:'手続きの担当'});
 const deadline=page.getByRole('combobox',{name:'準備の期限'});
 await assignee.selectOption('person:架空担当A');
 await expect(page.getByRole('article')).toHaveCount(2);
 await deadline.selectOption('soon');
 await expect(page.getByRole('article')).toHaveCount(1);
 await expect(page.getByRole('heading',{name:'架空期限超過',exact:true})).toBeVisible();
 await page.getByRole('button',{name:'絞り込みをリセット',exact:true}).click();
 await expect(assignee).toHaveValue('');
 await expect(deadline).toHaveValue('');
 await assignee.selectOption('unset');
 await expect(page.getByRole('article')).toHaveCount(1);
 await expect(page.getByRole('heading',{name:'架空未確定',exact:true})).toBeVisible();
});

test('320pxでも準備の条件をコンパクトに並べ、期限とリセットは横幅を確保する',async({page})=>{
 await page.setViewportSize({width:320,height:568});
 await page.goto('/tests/preparation-unknown-fixture.html?deadlines');
 const group=page.getByRole('group',{name:'準備項目の絞り込み'});
 const kind=group.getByRole('combobox',{name:'準備の種類'});
 const stage=group.getByRole('combobox',{name:'準備の時期'});
 const area=group.getByRole('combobox',{name:'準備の場所'});
 const assignee=group.getByRole('combobox',{name:'手続きの担当'});
 const deadline=group.getByRole('combobox',{name:'準備の期限'});
 const reset=group.getByRole('button',{name:'絞り込みをリセット'});
 await expect(kind).toBeVisible();
 const [k,s,a,p,d,r,g]=await Promise.all([kind,stage,area,assignee,deadline,reset,group].map(el=>el.boundingBox()));
 expect(Math.abs(k.y-s.y)).toBeLessThan(2);
 expect(Math.abs(a.y-p.y)).toBeLessThan(2);
 expect(d.width).toBeGreaterThan(k.width);
 expect(Math.abs(d.width-g.width)).toBeLessThan(2);
 expect(Math.abs(r.width-g.width)).toBeLessThan(2);
 for(const item of [k,s,a,p,d,r])expect(item.height).toBeGreaterThanOrEqual(44);
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
 await assignee.selectOption('person:架空担当A');
 await expect(page.getByRole('article')).toHaveCount(2);
 await reset.click();
 await expect(assignee).toHaveValue('');
 await expect(page.getByRole('article')).toHaveCount(5);
});

test('入居日未確定でも相対期限を表示し、入居日確定後は確定期限で絞り込める',async({page})=>{
 await page.setViewportSize({width:320,height:568});
 await page.clock.setFixedTime(new Date('2028-02-29T03:00:00Z'));
 await page.goto('/tests/preparation-unknown-fixture.html?deadlines&confirmMove');
 const card=page.getByRole('article').filter({has:page.getByRole('heading',{name:'架空未確定',exact:true})});
 await expect(card).toContainText('入居日 1日前（期限未確定）');
 const deadline=page.getByRole('combobox',{name:'準備の期限'});
 await deadline.selectOption('soon');
 await expect(card).toHaveCount(0);
 await deadline.selectOption('unset');
 await expect(card).toContainText('入居日 1日前（期限未確定）');
 await page.getByRole('button',{name:'架空の入居日を確定'}).click();
 await expect(card).toHaveCount(0);
 await deadline.selectOption('soon');
 await expect(card).toContainText('2028/02/29');
 await expect(card.getByText(/期限未確定/)).toHaveCount(0);
 await expect(page.getByRole('article')).toHaveCount(4);
});

test('玄関収納は通常一覧に残り、搬入経路の関連候補には混ざらない',async({page})=>{
  for(const width of [320,390]){
    await page.setViewportSize({width,height:700});
    await page.goto('/tests/preparation-unknown-fixture.html?entry-route');
    const storage=page.getByRole('heading',{name:'玄関収納の有効寸法',exact:true});
    const shelf=page.getByRole('heading',{name:'棚の開口幅',exact:true});
    await expect(storage).toBeVisible();
    await expect(shelf).toBeVisible();
    await page.getByRole('button',{name:'重複・関連候補を確認（1組・2件）'}).click();
    await expect(storage).toHaveCount(0);
    await expect(shelf).toHaveCount(0);
    await expect(page.getByRole('heading',{name:'玄関の開口幅',exact:true})).toBeVisible();
    await expect(page.getByRole('heading',{name:'玄関・廊下の採寸',exact:true})).toBeVisible();
    await page.getByRole('button',{name:'重複候補の表示を解除'}).click();
    await expect(storage).toBeVisible();
    await expect(shelf).toBeVisible();
  }
});
