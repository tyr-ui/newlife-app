import {test,expect} from '@playwright/test';
test('review demo uses the normal screens without login or production requests and resets',async({page})=>{
 const remote=[];
 await page.route('**/*',route=>{
  const url=new URL(route.request().url());
  if(url.origin==='http://localhost:4173')return route.continue();
  remote.push(url.origin);return route.abort();
 });
 await page.goto('/?demo=1&uid=ignored&household=ignored');
 await expect(page.getByText('デモ（架空データ・再読み込みで初期化）',{exact:true})).toBeVisible();
 await expect(page.getByRole('button',{name:'Googleでログイン'})).toHaveCount(0);
 await page.getByRole('navigation',{name:'主な画面'}).getByRole('button',{name:'買い物'}).click();
 await page.getByRole('button',{name:'＋ 買い物に追加'}).click();
 const dialog=page.getByRole('dialog');
 await dialog.getByLabel('商品名',{exact:true}).fill('架空の追加商品');
 await dialog.getByRole('button',{name:'保存',exact:true}).click();
 await expect(page.getByRole('region',{name:'品目の登録結果'})).toContainText('架空の追加商品');
 await page.getByRole('button',{name:'登録した品目を確認'}).click();
 await expect(dialog.getByLabel('商品名',{exact:true})).toHaveValue('架空の追加商品');
 await expect(dialog.getByText('家計簿に購入情報を渡す',{exact:true})).toHaveCount(0);
 await page.reload();
 await expect(page.getByText('デモ（架空データ・再読み込みで初期化）',{exact:true})).toBeVisible();
 await page.getByRole('navigation',{name:'主な画面'}).getByRole('button',{name:'買い物'}).click();
 await expect(page.getByText('架空の追加商品',{exact:true})).toHaveCount(0);
 expect(remote).toEqual([]);
});
