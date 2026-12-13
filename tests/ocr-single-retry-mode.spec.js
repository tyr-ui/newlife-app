import {expect,test} from '@playwright/test';
import {syntheticJapanesePng} from './ocr-fixture.js';

test('個別OCRは次の画像の設定を変えても、同じ画像の再試行時は元の目的を保つ',async({page})=>{
 await page.setViewportSize({width:320,height:568});
 await page.route('**/ocr/tesseract.min.js',route=>route.fulfill({contentType:'application/javascript',body:`
  let attempts=0;
  window.Tesseract={createWorker:async()=>{let numeric=false;return {
   setParameters:async args=>{if(args.tessedit_char_whitelist)numeric=true},
   recognize:async()=>{if(++attempts===1)throw Error('架空の一時エラー');
    return {data:{text:numeric?'19,990.':'商品名: 架空の棚\\n税込価格: 12000円'}}},
   terminate:async()=>{}
  }}};
 `}));
 await page.goto('/tests/ocr-single-retry-mode-fixture.html');
 const dialog=page.locator('#root');
 await dialog.getByText('スクリーンショットから読み取る',{exact:true}).click();
 const mode=dialog.getByRole('checkbox',{name:'金額だけ読み取る（次に選ぶ画像）'});
 const choose=async name=>dialog.getByLabel('画像を選ぶ').setInputFiles({
  name,mimeType:'image/png',buffer:Buffer.from(syntheticJapanesePng,'base64')
 });
 const source=dialog.getByLabel('認識テキスト（手入力・貼り付けも可）');
 await mode.check();
 await choose('price.png');
 await expect(dialog.getByText('架空の一時エラー',{exact:true})).toBeVisible();
 await mode.uncheck();
 await dialog.getByRole('button',{name:'同じ画像で再試行',exact:true}).click();
 await expect(source).toHaveValue('19,990.');
 await expect(mode).not.toBeChecked();
 await expect(dialog.getByLabel('商品に反映する価格（原本を確認）').locator('option[value="19990"]')).toHaveText('19,990円（推定）');
 await expect(dialog.getByRole('button',{name:'購入候補へ取り込む'})).toBeDisabled();
 page.once('dialog',prompt=>prompt.accept());
 await choose('product.png');
 await expect(source).toHaveValue(/架空の棚/);
 await expect(dialog.getByLabel('金額の反映先')).toHaveCount(0);
});
