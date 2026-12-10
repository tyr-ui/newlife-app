import {expect,test} from '@playwright/test';

const data={schemaVersion:1,contacts:[{id:'fixture-contact',name:'架空窓口'}]};
const upload={name:'fixture.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(data))};
const title='取り込む内容を確認';

test('JSONファイルを読んでいる間に設定から離れたら、共有データを読み込まない',async({page})=>{
  await page.addInitScript(()=>{
    const read=File.prototype.text;
    File.prototype.text=function(){
      if(this.name!=='paused.json')return read.call(this);
      return new Promise(resolve=>{window.fixtureReturnFile=resolve});
    };
  });
  await page.goto('/tests/settings-import-navigation-fixture.html');
  const file=page.getByLabel('取り込むJSONを選ぶ');
  await file.setInputFiles({...upload,name:'paused.json'});
  await expect(file).toBeDisabled();
  await expect.poll(()=>page.evaluate(()=>Boolean(window.fixtureReturnFile))).toBe(true);
  await page.getByRole('button',{name:'別の画面へ'}).click();
  await expect(file).toHaveCount(0);
  await page.evaluate(async text=>{
    window.fixtureReturnFile(text);
    await new Promise(resolve=>setTimeout(resolve,0));
  },JSON.stringify(data));
  expect(await page.evaluate(()=>window.fixtureReads)).toBe(0);
  await page.getByRole('button',{name:'設定へ戻る'}).click();
  await expect(page.getByRole('dialog',{name:title})).toHaveCount(0);
  await file.setInputFiles(upload);
  const dialog=page.getByRole('dialog',{name:title});
  await expect(dialog).toBeVisible();
  expect(await page.evaluate(()=>[window.fixtureReads,window.fixtureSaves])).toEqual([1,0]);
  await dialog.getByRole('button',{name:'共有ノートに取り込む'}).click();
  await expect(dialog).toHaveCount(0);
  expect(await page.evaluate(()=>[window.fixtureReads,window.fixtureSaves])).toEqual([1,1]);
});

test('比較用の共有データを読んでいる間に離れても、新しく開いた設定に旧確認を出さない',async({page})=>{
  await page.goto('/tests/settings-import-navigation-fixture.html');
  await page.evaluate(()=>{window.fixtureWaitOnSharedRead=true});
  const file=page.getByLabel('取り込むJSONを選ぶ');
  await file.setInputFiles(upload);
  await expect.poll(()=>page.evaluate(()=>Boolean(window.fixtureReturnRows))).toBe(true);
  await page.getByRole('button',{name:'別の画面へ'}).click();
  await expect(file).toHaveCount(0);
  await page.getByRole('button',{name:'設定へ戻る'}).click();
  await page.evaluate(async()=>{
    window.fixtureReturnRows();
    await new Promise(resolve=>setTimeout(resolve,0));
  });
  await expect(file).toBeEnabled();
  await expect(page.getByRole('dialog',{name:title})).toHaveCount(0);
  expect(await page.evaluate(()=>[window.fixtureReads,window.fixtureSaves])).toEqual([1,0]);
});

test('間取り画像を保存・削除できない場合は操作欄で分かり、共有画像を維持する',async({page})=>{
  await page.goto('/tests/settings-import-navigation-fixture.html?floorplan');
  const image=page.getByAltText('共有の間取り図');
  await expect(image).toBeVisible();
  const original=await image.getAttribute('src');
  const updated=await page.evaluate(()=>{
    const canvas=document.createElement('canvas');canvas.width=2;canvas.height=2;
    const ctx=canvas.getContext('2d');
    ctx.fillStyle='#406080';ctx.fillRect(0,0,2,2);
    return canvas.toDataURL('image/png');
  });
  const file={name:'fixture-map.png',mimeType:'image/png',buffer:Buffer.from(updated.split(',')[1],'base64')};
  const uploadForm=page.getByLabel('間取り画像を追加・差し替え');
  const controls=page.locator('.data-card').filter({has:uploadForm});
  const warning=controls.getByRole('alert');

  await page.evaluate(()=>{window.fixtureFailFloorplan=true});
  await uploadForm.setInputFiles(file);
  await expect(warning).toContainText('間取り画像を保存できませんでした');
  await expect(image).toHaveAttribute('src',original);
  expect(await page.evaluate(()=>window.fixtureSaves)).toBe(1);

  await uploadForm.setInputFiles(file);
  await expect(image).toHaveAttribute('src',updated);
  await expect(warning).toHaveCount(0);
  expect(await page.evaluate(()=>window.fixtureSaves)).toBe(2);

  const remove=controls.getByRole('button',{name:'間取り画像を削除'});
  await page.evaluate(()=>{window.fixtureFailFloorplan=true});
  page.once('dialog',dialog=>dialog.accept());
  await remove.click();
  await expect(warning).toContainText('間取り画像を削除できませんでした');
  await expect(image).toHaveAttribute('src',updated);
  expect(await page.evaluate(()=>window.fixtureSaves)).toBe(3);

  page.once('dialog',dialog=>dialog.accept());
  await remove.click();
  await expect(page.getByText('間取り画像がありません。',{exact:true})).toBeVisible();
  await expect(warning).toHaveCount(0);
  expect(await page.evaluate(()=>window.fixtureSaves)).toBe(4);
});

test('ゴミ箱の長い一覧でも復元に失敗した品目のそばで分かり、再操作できる',async({page})=>{
  await page.goto('/tests/settings-import-navigation-fixture.html?trash');
  await page.getByRole('button',{name:'ゴミ箱（12件）を開く'}).click();
  const list=page.locator('ul.trash');
  const row=list.getByRole('listitem').filter({hasText:'架空の照明'});
  await row.getByRole('button',{name:'復元',exact:true}).click();
  const warning=row.getByRole('alert');
  await expect(warning).toContainText('「架空の照明」を復元できませんでした。');
  await expect(warning).toBeInViewport();
  await expect(list.getByRole('alert')).toHaveCount(1);
  await expect(list.getByRole('listitem')).toHaveCount(12);
  expect(await page.evaluate(()=>window.fixtureSaves)).toBe(1);

  const search=page.getByRole('searchbox',{name:'ゴミ箱内を検索'});
  await search.fill('品目');
  await expect(row).toHaveCount(0);
  await expect(page.getByRole('alert')).toContainText('「架空の照明」を復元できませんでした。');
  await search.clear();
  await expect(warning).toBeVisible();
  await row.getByRole('button',{name:'復元',exact:true}).click();
  await expect(row).toHaveCount(0);
  await expect(page.getByText('「架空の照明」を復元しました。',{exact:true})).toBeVisible();
  await expect(page.getByRole('alert')).toHaveCount(0);
  await expect(list.getByRole('listitem')).toHaveCount(11);
  expect(await page.evaluate(()=>window.fixtureSaves)).toBe(2);
});

test('ゴミ箱は検索・追加表示のたびに並べ直さず、同期したら新しい順を更新する',async({page})=>{
 await page.setViewportSize({width:320,height:568});
 await page.goto('/tests/settings-import-navigation-fixture.html?trash=large');
 const readCount=()=>page.evaluate(()=>window.fixtureTrashTimeReads);
 expect(await readCount()).toBe(0);
 await page.getByRole('button',{name:'ゴミ箱（24件）を開く'}).click();
 const list=page.locator('ul.trash').getByRole('listitem');
 await expect(list).toHaveCount(20);
 await expect(list.first()).toContainText('架空の品目 23');
 const openingReads=await readCount();
 const search=page.getByRole('searchbox',{name:'ゴミ箱内を検索'});
 await search.fill('買い物　品目');
 await expect(list.first()).toContainText('架空の品目 23');
 await page.getByRole('button',{name:'さらに4件表示'}).click();
 await expect(list).toHaveCount(24);
 expect(await readCount()).toBe(openingReads);
 expect(openingReads).toBe(24);
 await page.evaluate(()=>window.fixtureTouchFirstTrash());
 await expect(list.first()).toContainText('架空の品目 0');
 expect(await readCount()).toBe(openingReads+24);
});
