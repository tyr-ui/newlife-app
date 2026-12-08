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
