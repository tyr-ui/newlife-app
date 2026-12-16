import {selectLegacyLayout} from './legacy-layout-fixture.js';
import {readFile} from 'node:fs/promises';
import {expect,test} from '@playwright/test';
import {initializeTestEnvironment} from '@firebase/rules-unit-testing';
import {doc,setDoc} from 'firebase/firestore';
import {groupPath} from './fixtures.js';

test('まとめて登録では対応外画像で以前の再試行待ちと候補を破棄しない',async({page})=>{
 await page.goto('/');
 const opened=page.waitForEvent('popup');
 await page.getByRole('button',{name:'Googleでログイン'}).click();
 const popup=await opened;
 await popup.waitForURL(/\/emulator\/auth\/handler/);
 await popup.getByRole('button',{name:'Add new account'}).click();
 await popup.locator('#email-input').fill('demo-bulk-preflight@example.invalid');
 await popup.locator('#sign-in').click();
 await expect(page.getByText('共有ノートにアクセスできません。',{exact:false})).toBeVisible();
 await page.getByText('管理者に伝える登録用UID').click();
 const uid=await page.locator('.uid').innerText();
 const fixture=await initializeTestEnvironment({projectId:'demo-newlife',firestore:{rules:await readFile('firestore.rules','utf8')}});
 try{await fixture.withSecurityRulesDisabled(admin=>setDoc(doc(admin.firestore(),groupPath),{memberUids:[uid,'demo-unused-bulk-preflight']}));}finally{await fixture.cleanup();}
 await page.getByRole('button',{name:'アクセスを再確認'}).click();
 await expect(page.getByText('同期済み',{exact:true})).toBeVisible();
 await selectLegacyLayout(page);
 await page.getByRole('navigation',{name:'主な画面'}).getByRole('button',{name:'買い物',exact:true}).click();
 await page.getByRole('button',{name:'画像からまとめて登録'}).click();
 const dialog=page.getByRole('dialog'),source=dialog.getByLabel('一括認識テキスト（貼り付け可）'),file=dialog.getByLabel('まとめて読み取る画像');
 const original='商品名: 架空のライト\n税込価格: 1500円';
 await source.fill(original);await dialog.getByRole('button',{name:'候補を抽出する'}).click();
 await expect(dialog.getByRole('button',{name:'この候補を登録する'})).toBeVisible();
 // A permitted MIME with invalid content creates the existing retry queue.
 await file.setInputFiles({name:'broken.png',mimeType:'image/png',buffer:Buffer.from('not an image')});
 const retry=dialog.getByRole('button',{name:'読み取れなかった1枚を再試行'});
 await expect(retry).toBeVisible();
 const prompts=[];const dismiss=async p=>{prompts.push(p.message());await p.dismiss()};
 page.on('dialog',dismiss);
 await file.setInputFiles({name:'unsupported.heic',mimeType:'image/heic',buffer:Buffer.from('fixture')});
 await expect(dialog.getByRole('alert').filter({hasText:'JPEG・PNG・WebP画像を選んでください'})).toBeVisible();
 await expect(retry).toBeVisible();
 await expect(dialog.getByRole('button',{name:'この候補を登録する'})).toBeVisible();
 expect(prompts).toHaveLength(0);
 // A supported selection still requires consent before discarding a failed image.
 await file.setInputFiles({name:'new.png',mimeType:'image/png',buffer:Buffer.from('invalid content')});
 await expect.poll(()=>prompts.length).toBe(1);
 expect(prompts[0]).toContain('再試行待ちの画像を破棄');
 await expect(retry).toBeVisible();
 await expect(dialog.getByRole('button',{name:'この候補を登録する'})).toBeVisible();
 page.off('dialog',dismiss);
});