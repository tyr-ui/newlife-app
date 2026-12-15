import {expect,test} from '@playwright/test';
import {syntheticJapanesePng} from './ocr-fixture.js';

test('個別OCRは認識テキストだけを破棄しても同じ画像で再試行できる',async({page,baseURL})=>{
 const origin=new URL(baseURL).origin;
 await page.route('**/*',route=>new URL(route.request().url()).origin===origin?route.continue():route.abort());
 await page.route('**/ocr/tesseract.min.js',route=>route.fulfill({contentType:'application/javascript',body:`
  let reads=0;
  window.Tesseract={createWorker:async()=>({setParameters:async()=>{},
    recognize:async()=>({data:{text:++reads<=2?'商品名: 架空の価格不明棚':'商品名: 架空の棚\\n税込価格: 12000円'}}),
    terminate:async()=>{}})};
 `}));
 await page.setViewportSize({width:320,height:568});
 await page.goto('/tests/ocr-single-retry-mode-fixture.html');
 await page.getByText('スクリーンショットから読み取る',{exact:true}).click();
 const raw=page.getByLabel('認識テキスト（手入力・貼り付けも可）');
 const retry=page.getByRole('button',{name:'同じ画像で再試行',exact:true});
 const discard=page.getByRole('button',{name:'未反映の認識テキストを破棄',exact:true});
 await page.getByLabel('画像を選ぶ').setInputFiles({name:'synthetic.png',mimeType:'image/png',buffer:Buffer.from(syntheticJapanesePng,'base64')});
 await expect(raw).toHaveValue('商品名: 架空の価格不明棚');
 await expect(retry).toBeVisible();
 page.once('dialog',prompt=>prompt.dismiss());
 await discard.click();
 await expect(raw).toHaveValue('商品名: 架空の価格不明棚');
 page.once('dialog',prompt=>prompt.accept());
 await discard.click();
 await expect(raw).toHaveValue('');
 await expect(retry).toBeVisible();
 await expect(page.getByRole('status')).toContainText('再試行待ちの画像は残しています');
 await retry.click();
 await expect(raw).toHaveValue(/12000円/);
 await expect(retry).toHaveCount(0);
});

test('認識テキストと再試行用画像を個別に破棄できる',async({page,baseURL})=>{
 const origin=new URL(baseURL).origin;
 await page.route('**/*',route=>new URL(route.request().url()).origin===origin?route.continue():route.abort());
 await page.route('**/ocr/tesseract.min.js',route=>route.fulfill({contentType:'application/javascript',body:`
  window.Tesseract={createWorker:async()=>({setParameters:async()=>{},recognize:async()=>({data:{text:'商品名: 架空の価格不明棚'}}),terminate:async()=>{}})};
 `}));
 await page.setViewportSize({width:320,height:568});
 await page.goto('/tests/ocr-single-retry-mode-fixture.html');
 await page.getByText('スクリーンショットから読み取る',{exact:true}).click();
 const raw=page.getByLabel('認識テキスト（手入力・貼り付けも可）');
 const retry=page.getByRole('button',{name:'同じ画像で再試行',exact:true});
 const discardImage=page.getByRole('button',{name:'再試行待ちの画像を破棄',exact:true});
 await page.getByLabel('画像を選ぶ').setInputFiles({name:'synthetic.png',mimeType:'image/png',buffer:Buffer.from(syntheticJapanesePng,'base64')});
 await expect(raw).toHaveValue('商品名: 架空の価格不明棚');
 await discardImage.click();
 await expect(retry).toHaveCount(0);
 await expect(discardImage).toHaveCount(0);
 await expect(raw).toHaveValue('商品名: 架空の価格不明棚');
 page.once('dialog',prompt=>prompt.accept());
 await page.getByRole('button',{name:'未反映の認識テキストを破棄',exact:true}).click();
 await expect(raw).toHaveValue('');
 await expect(retry).toHaveCount(0);
});
