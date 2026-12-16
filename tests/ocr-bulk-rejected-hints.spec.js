import {selectLegacyLayout} from './legacy-layout-fixture.js';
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
  await selectLegacyLayout(page);
  await page.getByRole('button',{name:'画像からまとめて登録',exact:true}).click();
  const dialog=page.getByRole('dialog',{name:'画像からまとめて登録'});
  await expect(dialog.getByLabel('読み取り対象')).toHaveValue('auto');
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
  await expect(dialog.getByRole('button',{name:'読み取れなかった1枚を再試行',exact:true})).toBeVisible();
  // Explicitly approve discarding the retry image while replacing the oversized draft.
  page.once('dialog',d=>d.accept());
  await source.fill('');
  await expect(source).toHaveValue('');
  await expect(dialog.getByRole('button',{name:'読み取れなかった1枚を再試行',exact:true})).toHaveCount(0);
  await file.setInputFiles(image);
  await expect(dialog.getByText('購入候補：架空の照明')).toBeVisible();
  await expect(hint).toBeVisible();
});


test('商品一括OCRで横並び商品の価格を別商品へ事前入力せず、位置候補を明示選択できる',async({page})=>{
  // Deterministic OCR output, with row-major text that loses column ownership.
  // The real engine's ability to separate columns is measured by benchmark #184.
  const lines=[
    {text:'商品名: 架空冷蔵庫',bbox:{x0:20,y0:20,x1:180,y1:45}},
    {text:'商品名: 架空洗濯機',bbox:{x0:420,y0:20,x1:580,y1:45}},
    {text:'税込価格: 12,000円',bbox:{x0:20,y0:85,x1:180,y1:115}},
    {text:'24,000円',bbox:{x0:420,y0:85,x1:560,y1:115}},
    {text:'送料: 2,000円',bbox:{x0:20,y0:170,x1:150,y1:195}}
  ];
  await page.route('**/ocr/tesseract.min.js',route=>route.fulfill({
    contentType:'application/javascript',
    body:'window.ocrModes=[];window.Tesseract={createWorker:async()=>({setParameters:async(p)=>window.ocrModes.push(p.tessedit_pageseg_mode),recognize:async()=>({data:'+JSON.stringify({text:lines.map(l=>l.text).join('\n'),blocks:[{paragraphs:[{lines}]}]})+'}),terminate:async()=>{}})};',
  }));
  await page.goto('/');
  const opened=page.waitForEvent('popup');
  await page.getByRole('button',{name:'Googleでログイン'}).click();
  const popup=await opened;
  await popup.waitForURL(/\/emulator\/auth\/handler/);
  await popup.getByRole('button',{name:'Add new account'}).click();
  await popup.locator('#email-input').fill('demo-ocr-parallel-items@example.invalid');
  await popup.locator('#sign-in').click();
  await expect(page.getByText('共有ノートにアクセスできません。',{exact:false})).toBeVisible();
  await page.getByText('管理者に伝える登録用UID').click();
  const uid=await page.locator('.uid').innerText();
  const fixture=await initializeTestEnvironment({projectId:'demo-newlife',firestore:{rules:await readFile('firestore.rules','utf8')}});
  try {
    await fixture.withSecurityRulesDisabled(admin=>setDoc(doc(admin.firestore(),groupPath),{memberUids:[uid,'demo-unused-parallel-items-uid']}));
  } finally {await fixture.cleanup();}
  await page.getByRole('button',{name:'アクセスを再確認'}).click();
  await expect(page.getByText('同期済み',{exact:true})).toBeVisible();
  await selectLegacyLayout(page);
  await page.getByRole('button',{name:'画像からまとめて登録',exact:true}).click();
  const dialog=page.getByRole('dialog',{name:'画像からまとめて登録'});
  await expect(dialog.getByLabel('読み取り対象')).toHaveValue('auto');
  await dialog.getByRole('button',{name:'閉じる',exact:true}).click();
  await page.getByRole('navigation',{name:'主な画面'}).getByRole('button',{name:'買い物',exact:true}).click();
  await page.getByRole('button',{name:'画像からまとめて登録',exact:true}).click();
  const target=dialog.getByLabel('読み取り対象');
  await expect(target).toHaveValue('items');
  await dialog.getByText('読み取り設定（対象・方式）',{exact:true}).click();
  await target.selectOption('auto');
  await expect(target).toHaveValue('auto');
  await target.selectOption('items');
  await dialog.getByLabel('まとめて読み取る画像').setInputFiles({name:'parallel.png',mimeType:'image/png',buffer:Buffer.from(syntheticJapanesePng,'base64')});
  const left=dialog.locator('article.bulk-candidate').filter({hasText:'購入候補：架空冷蔵庫'});
  const right=dialog.locator('article.bulk-candidate').filter({hasText:'購入候補：架空洗濯機'});
  const leftPrice=left.getByLabel('価格を直接入力（円）');
  const rightPrice=right.getByLabel('価格を直接入力（円）');
  await expect(leftPrice).toHaveValue('');
  await expect(rightPrice).toHaveValue('');
  await expect(left.getByRole('button',{name:'12,000円を使う（位置から推定）',exact:true})).toBeVisible();
  await expect(right.getByRole('button',{name:'24,000円を使う（位置から推定）',exact:true})).toBeVisible();
  await expect(left.getByRole('button',{name:'24,000円を使う（位置から推定）',exact:true})).toHaveCount(0);
  await expect(right.getByRole('button',{name:'12,000円を使う（位置から推定）',exact:true})).toHaveCount(0);
  await expect(dialog.getByRole('button',{name:'2,000円を使う（位置から推定）',exact:true})).toHaveCount(0);
  // The first product has no price in the linear text, so the existing
  // missing-price retry runs once. The primary layout must remain authoritative.
  expect(await page.evaluate(()=>window.ocrModes)).toEqual(['11','6']);
  await left.getByRole('button',{name:'12,000円を使う（位置から推定）',exact:true}).click();
  await expect(leftPrice).toHaveValue('12000');
  await expect(rightPrice).toHaveValue('');
  await right.getByRole('button',{name:'24,000円を使う（位置から推定）',exact:true}).click();
  await expect(rightPrice).toHaveValue('24000');
  await expect(leftPrice).toHaveValue('12000');
  await expect(dialog).toBeVisible();
  // No registration operation was made.
});
