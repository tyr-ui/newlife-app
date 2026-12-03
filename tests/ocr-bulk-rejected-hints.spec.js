import {readFile} from 'node:fs/promises';
import {expect,test} from '@playwright/test';
import {initializeTestEnvironment} from '@firebase/rules-unit-testing';
import {doc,setDoc} from 'firebase/firestore';
import {groupPath} from './fixtures.js';
import {syntheticJapanesePng} from './ocr-fixture.js';

test('一括で処理できなかった画像の再読み取り金額を候補に残さない',async({page})=>{
  await page.route('**/ocr/tesseract.min.js',route=>route.fulfill({
    contentType:'application/javascript',
    body:'window.Tesseract={createWorker:async()=>{let calls=0;return {setParameters:async()=>{},recognize:async()=>({data:{text:++calls===1?"商品名: 架空の照明":"税込価格: 12340円"}}),terminate:async()=>{}}}};',
  }));
  await page.goto('/');
  const opened=page.waitForEvent('popup');
  await page.getByRole('button',{name:'Googleでログイン'}).click();
  const popup=await opened;
  await popup.waitForURL(/\/emulator\/auth\/handler/);
  await popup.getByRole('button',{name:'Add new account'}).click();
  await popup.locator('#email-input').fill('demo-ocr-rejected-hints@example.invalid');
  await popup.locator('#sign-in').click();
  await expect(page.getByText('共有ノートにアクセスできません。',{exact:false})).toBeVisible();
  await page.getByText('管理者に伝える登録用UID').click();
  const uid=await page.locator('.uid').innerText();
  const fixture=await initializeTestEnvironment({projectId:'demo-newlife',firestore:{rules:await readFile('firestore.rules','utf8')}});
  try {
    await fixture.withSecurityRulesDisabled(admin=>setDoc(doc(admin.firestore(),groupPath),{memberUids:[uid,'demo-unused-rejected-hints-uid']}));
  } finally {await fixture.cleanup();}
  await page.getByRole('button',{name:'アクセスを再確認'}).click();
  await expect(page.getByText('同期済み',{exact:true})).toBeVisible();
  await page.getByRole('button',{name:'画像からまとめて登録',exact:true}).click();
  const dialog=page.getByRole('dialog',{name:'画像からまとめて登録'});
  const source=dialog.getByLabel('一括認識テキスト（貼り付け可）');
  const file=dialog.getByLabel('まとめて読み取る画像');
  const image={name:'synthetic.png',mimeType:'image/png',buffer:Buffer.from(syntheticJapanesePng,'base64')};
  const hint=dialog.getByRole('button',{name:'12,340円を使う',exact:true});
  const prior='あ'.repeat(19999);
  await source.fill(prior);
  await file.setInputFiles(image);
  await expect(dialog.getByRole('alert')).toContainText('候補または認識テキストの上限です。');
  await expect(source).toHaveValue(prior);
  await expect(hint).toHaveCount(0);
  await source.fill('');
  await file.setInputFiles(image);
  await expect(dialog.getByText('購入候補：架空の照明')).toBeVisible();
  await expect(hint).toBeVisible();
});
