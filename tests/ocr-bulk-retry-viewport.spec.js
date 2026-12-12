import { test, expect } from '@playwright/test';
import { syntheticJapanesePng } from './ocr-fixture.js';

test('一部失敗時は小画面でも再試行を最初に見つけられ、成功した候補を保持する', async ({page})=>{
  await page.setViewportSize({width:320,height:568});
  const image=(name)=>({name,mimeType:'image/png',buffer:Buffer.from(syntheticJapanesePng,'base64')});
  const quote=text=>JSON.stringify(text).replace(/[^\x00-\x7f]/g,c=>'\\u'+c.charCodeAt(0).toString(16).padStart(4,'0'));
  const first=quote('商品名: 架空収納箱 BOX-101\n型番: BOX-101\n価格: 12,000円');
  const second=quote('商品名: 架空照明 LIGHT-202\n型番: LIGHT-202\n価格: 22,000円');
  await page.route('**/ocr/tesseract.min.js',route=>route.fulfill({
    contentType:'application/javascript; charset=utf-8',
    body:`window.mockOcrCalls=0;window.Tesseract={createWorker:async()=>({setParameters:async()=>{},recognize:async()=>{
      const n=++window.mockOcrCalls;
      if(n===2)throw Error('架空の画像認識失敗');
      return {data:{text:n===1?${first}:${second}}};
    },terminate:async()=>{}})};`,
  }));
  await page.goto('/?demo=1&ui=legacy');
  await page.getByRole('button',{name:'画像からまとめて登録',exact:true}).click();
  const dialog=page.getByRole('dialog',{name:'画像からまとめて登録'});
  await dialog.getByLabel('まとめて読み取る画像',{exact:true}).setInputFiles([image('first.png'),image('second.png')]);
  const retry=dialog.getByRole('button',{name:'読み取れなかった1枚を再試行',exact:true});
  await expect(dialog.getByRole('alert')).toContainText('架空の画像認識失敗');
  const candidates=dialog.locator('article.bulk-candidate');
  await expect(candidates.first()).toContainText('架空収納箱 BOX-101');
  await expect(retry).toBeInViewport({ratio:0.75,timeout:1500});
  const heading=dialog.getByRole('heading',{name:'2. 読み取り結果を確認'});
  await dialog.getByRole('button',{name:'読み取り済みの候補を見る'}).click();
  await expect(heading).toBeFocused();
  await expect(heading).toBeInViewport();
  await retry.click();
  await expect(candidates).toHaveCount(2);
  await expect(candidates.first()).toContainText('架空収納箱 BOX-101');
  await expect(candidates.last()).toContainText('架空照明 LIGHT-202');
  await expect(retry).toHaveCount(0);
  await expect(dialog.getByRole('heading',{name:'2. 読み取り結果を確認'})).toBeInViewport();
  expect(await page.evaluate(()=>window.mockOcrCalls)).toBe(3);
});

for(const transientFailure of [false,true])test('形式が対応外の画像は再試行から除く（'+(transientFailure?'一時エラーあり':'なし')+'）', async ({page})=>{
  await page.setViewportSize({width:320,height:568});
  await page.route('**/ocr/tesseract.min.js',route=>route.fulfill({
    contentType:'application/javascript; charset=utf-8',
    body:`window.mockOcrCalls=0;window.Tesseract={createWorker:async()=>({setParameters:async()=>{},recognize:async()=>{
      const n=++window.mockOcrCalls;
      if(n===2&&${transientFailure})throw Error('Temporary OCR error');
      return {data:{text:n===1?'\u5546\u54c1\u540d: Fixture BOX-101\\n\u4fa1\u683c: 12000\u5186':'\u5546\u54c1\u540d: Fixture LIGHT-202\\n\u4fa1\u683c: 22000\u5186'}};
    },terminate:async()=>{}})};`,
  }));
  await page.goto('/?demo=1&ui=legacy');
  await page.getByRole('button',{name:'画像からまとめて登録',exact:true}).click();
  const dialog=page.getByRole('dialog',{name:'画像からまとめて登録'});
  const image=name=>({name,mimeType:'image/png',buffer:Buffer.from(syntheticJapanesePng,'base64')});
  await dialog.getByLabel('まとめて読み取る画像',{exact:true}).setInputFiles([
    image('first.png'),
    {name:'unsupported.heic',mimeType:'image/heic',buffer:Buffer.from('fixture')},
    ...(transientFailure?[image('retry.png')]:[]),
  ]);
  const alert=dialog.getByRole('alert');
  await expect(alert).toContainText('2枚目（選び直しが必要）');
  await expect(alert).toContainText('JPEG・PNG・WebP');
  const candidates=dialog.locator('article.bulk-candidate');
  await expect(candidates).toHaveCount(1);
  await expect(candidates.first()).toContainText('Fixture BOX-101');
  if(!transientFailure){
    await expect(alert).toBeInViewport();
    await expect(dialog.getByRole('button',{name:/読み取れなかった.*再試行/})).toHaveCount(0);
    expect(await page.evaluate(()=>window.mockOcrCalls)).toBe(1);
    return;
  }
  await expect(alert).toContainText('3枚目');
  await expect(alert).toContainText('Temporary OCR error');
  await expect(dialog.getByRole('button',{name:'読み取れなかった2枚を再試行',exact:true})).toHaveCount(0);
  await dialog.getByRole('button',{name:'読み取れなかった1枚を再試行',exact:true}).click();
  await expect(candidates).toHaveCount(2);
  await expect(candidates.first()).toContainText('Fixture BOX-101');
  await expect(candidates.last()).toContainText('Fixture LIGHT-202');
  await expect(dialog.getByRole('button',{name:/読み取れなかった.*再試行/})).toHaveCount(0);
  expect(await page.evaluate(()=>window.mockOcrCalls)).toBe(3);
});
