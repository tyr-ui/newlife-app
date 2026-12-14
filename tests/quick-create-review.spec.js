import {test,expect} from '@playwright/test';
test('カテゴリ追加試作: 明示デモだけ、12分類、最短登録、既存データへ反映',async({page})=>{
 const remote=[];await page.route('**/*',route=>{if(new URL(route.request().url()).origin==='http://localhost:4173')return route.continue();remote.push(route.request().url());return route.abort()});
 await page.setViewportSize({width:320,height:700});await page.goto('/?demo=1&empty=1');
 const nav=page.getByRole('navigation',{name:'主な画面'});await nav.getByRole('button',{name:'記録',exact:true}).click();await expect(page.getByRole('dialog').getByRole('button',{name:'画像からまとめて登録',exact:true})).toBeVisible();await page.getByRole('button',{name:'閉じる',exact:true}).click();
 await page.goto('/?demo=1&empty=1&quick-create=1');await nav.getByRole('button',{name:'記録',exact:true}).click();
 const dialog=page.getByRole('dialog'),save=dialog.getByRole('button',{name:'保存',exact:true}),tiles=dialog.locator('.quick-category-tiles button');
 await expect(tiles).toHaveCount(12);await expect(dialog.locator('.quick-category-icon svg')).toHaveCount(12);await expect(save).toBeDisabled();await dialog.getByLabel('タイトル（必須）').fill('架空の旅行予約');await expect(save).toBeDisabled();
 await dialog.getByRole('button',{name:'旅行・趣味',exact:true}).click();await expect(dialog.getByRole('button',{name:'旅行・趣味',exact:true})).toHaveAttribute('aria-pressed','true');await expect(save).toBeEnabled();
 await dialog.getByLabel('日付・期限').fill('2027-01-10');expect(await dialog.locator('input').evaluateAll(nodes=>nodes.every(n=>parseFloat(getComputedStyle(n).fontSize)>=16))).toBe(true);expect(await dialog.evaluate(n=>n.scrollWidth<=n.clientWidth+1)).toBe(true);
 await save.click();await expect(dialog).toHaveCount(0);await nav.getByRole('button',{name:'ToDo',exact:true}).click();await expect(page.locator('button.concept-line').filter({hasText:'架空の旅行予約'})).toBeVisible();
 await nav.getByRole('button',{name:'記録',exact:true}).click();await dialog.getByLabel('タイトル（必須）').fill('架空のキャンプ椅子');await dialog.getByRole('button',{name:'家具・家電',exact:true}).click();await expect(dialog.getByLabel('種別')).toHaveValue('wish');await dialog.getByLabel('仮予算（円）').fill('12000');await expect(dialog.getByText('12,000 円',{exact:true})).toBeVisible();await save.click();await expect(dialog).toHaveCount(0);
 await nav.getByRole('button',{name:'ホーム',exact:true}).click();await page.getByRole('button',{name:'すべての機能',exact:true}).click();await page.getByRole('region',{name:'すべての機能'}).getByRole('button',{name:/ほしい物/}).click();await expect(page.getByRole('region',{name:'ほしい物リスト'})).toContainText('架空のキャンプ椅子');expect(remote).toEqual([]);
});

test('新規追加の選択状態・保存位置・詳細レイアウトは狭幅とダーク配色でも維持する',async({page})=>{
 for(const [width,dark] of [[320,false],[390,true]]){
  await page.setViewportSize({width,height:568});await page.goto('/?demo=1&empty=1&quick-create=1');
  if(dark)await page.evaluate(()=>document.documentElement.dataset.reviewTheme='dark');
  await page.getByRole('navigation',{name:'主な画面'}).getByRole('button',{name:'記録',exact:true}).click();
  const dialog=page.getByRole('dialog'),tiles=dialog.locator('.quick-category-tiles button'),save=dialog.getByRole('button',{name:'保存',exact:true});
  await dialog.getByLabel('タイトル（必須）').fill('架空の保険更新');
  await dialog.getByRole('button',{name:'契約・保険',exact:true}).click();
  await expect(dialog.locator('.quick-selected')).toHaveCount(1);
  await expect(dialog.getByRole('button',{name:'契約・保険',exact:true})).toHaveAttribute('aria-pressed','true');
  await expect(dialog.locator('[aria-pressed=true]')).toHaveCount(1);
  await dialog.getByLabel('種別').selectOption('fixed');await dialog.getByLabel('繰り返し').selectOption('annual');await dialog.getByLabel('期間ごとの見積額（円）').fill('１２，３４５円');
  await expect(dialog.getByText('12,345 円',{exact:true})).toBeVisible();await dialog.getByLabel('期間ごとの見積額（円）').fill('12,34');await expect(save).toBeDisabled();await expect(dialog.locator('#quick-amount-error')).toBeVisible();await dialog.getByLabel('期間ごとの見積額（円）').fill('１２，３４５円');await expect(save).toBeEnabled();
  const cols=await dialog.locator('.quick-detail-grid').evaluate(n=>getComputedStyle(n).gridTemplateColumns.split(' ').length);expect(cols).toBe(width===320?1:2);
  expect(await dialog.locator('input,select').evaluateAll(nodes=>nodes.every(n=>parseFloat(getComputedStyle(n).fontSize)>=16))).toBe(true);
  expect(await dialog.evaluate(n=>n.scrollWidth<=n.clientWidth+1)).toBe(true);
  await save.scrollIntoViewIfNeeded();await expect(save).toBeInViewport();expect(await save.evaluate(n=>n.getBoundingClientRect().height>=44)).toBe(true);
  await page.evaluate(()=>document.documentElement.style.fontSize='125%');expect(await dialog.evaluate(n=>n.scrollWidth<=n.clientWidth+1)).toBe(true);
  page.once('dialog',d=>d.dismiss());await dialog.getByRole('button',{name:'閉じる',exact:true}).click();await expect(dialog).toBeVisible();
  page.once('dialog',d=>d.accept());await dialog.getByRole('button',{name:'閉じる',exact:true}).click();await expect(dialog).toHaveCount(0);
 }
});


test('個人寄りのカテゴリでも共有先を保存直前に明示し詳細と固定保存を分離する',async({page})=>{
 for(const width of [320,390]){
  await page.setViewportSize({width,height:568});await page.goto('/?demo=1&empty=1&quick-create=1');
  await page.getByRole('navigation',{name:'主な画面'}).getByRole('button',{name:'記録',exact:true}).click();
  const dialog=page.getByRole('dialog'),body=dialog.locator('.quick-create-body'),foot=dialog.locator('.quick-create-save'),scope=dialog.locator('.quick-save-destination'),save=dialog.getByRole('button',{name:'保存',exact:true});
  await dialog.getByLabel('タイトル（必須）').fill('架空の学習予定');await dialog.getByRole('button',{name:'学習・資格',exact:true}).click();
  await expect(scope).toContainText('保存先：共有ノート（架空デモ）');await expect(scope).toContainText('個人専用ではありません');await expect(scope).toBeInViewport();await expect(save).toBeInViewport();
  const detail=dialog.getByRole('region',{name:'詳細'}),heading=detail.getByRole('heading',{name:/詳細/});
  await expect(heading).toBeInViewport();
  expect(await body.evaluate(n=>n.scrollTop>0)).toBe(true);
  for(const fontSize of ['100%','125%']){
   await page.evaluate(v=>document.documentElement.style.fontSize=v,fontSize);
   const b=await body.boundingBox(),f=await foot.boundingBox();expect(b.y+b.height).toBeLessThanOrEqual(f.y+1);
   await expect(scope).toBeInViewport();await expect(save).toBeInViewport();
   await body.evaluate(n=>n.scrollTop=n.scrollHeight);
   const note=await detail.locator('.quick-detail-note').boundingBox(),bottom=await body.boundingBox();expect(note.y+note.height).toBeLessThanOrEqual(bottom.y+bottom.height+1);
   expect(await dialog.evaluate(n=>n.scrollWidth<=n.clientWidth+1)).toBe(true);
  }
  await page.evaluate(()=>document.documentElement.style.fontSize='100%');
  await save.click();await expect(dialog).toHaveCount(0);
 }
});
