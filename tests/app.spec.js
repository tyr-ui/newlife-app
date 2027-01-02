import {syntheticJapanesePng} from './ocr-fixture.js';
import { readFile } from 'node:fs/promises';
import { devices, expect, test } from '@playwright/test';
import { initializeTestEnvironment } from '@firebase/rules-unit-testing';
import { doc, setDoc } from 'firebase/firestore';
import { groupPath, legacyFixture } from './fixtures.js';

async function signIn(page, name, existing = false) {
  // After logout the login screen is already mounted; do not compete with its navigation.
  if (!existing) await page.goto('/');
  const popupEvent = page.waitForEvent('popup', { timeout: 10000 });
  await page.getByRole('button', { name: 'Googleでログイン' }).click();
  const popup = await popupEvent;
  await popup.waitForURL(/\/emulator\/auth\/handler/, { waitUntil: 'load' });
  const email = `demo-${name}@example.invalid`;
  if (existing) {
    await popup.getByText(email, { exact: true }).click();
  } else {
    await popup.getByRole('button', { name: 'Add new account' }).click();
    await popup.locator('#email-input').fill(email);
    await popup.locator('#sign-in').click();
  }
}

const choose = async (page, name) => { const nav=page.getByRole('navigation', { name: '主な画面' }); if(['手続き','採寸','配送'].includes(name)){await nav.getByRole('button',{name:'その他',exact:true}).click();await page.getByRole('navigation',{name:'その他の項目'}).getByRole('button',{name:'引っ越し準備チェックリスト',exact:true}).click();await page.getByText('種類別の詳細管理',{exact:true}).click();await page.getByRole('button',{name:name+'を管理',exact:true}).click();}else await nav.getByRole('button',{name,exact:true}).click(); };
const settings = (page) => page.getByRole('button', { name: '設定・バックアップ', exact: true }).first().click();
const synced = async (page,stage) => {
  try { await expect(page.getByText('同期済み', { exact: true })).toBeVisible({timeout:15000}); }
  catch(issue){
    const evidence=await page.evaluate(()=>{
      const known=['ログインを確認中…','共有ノートを確認中…','再接続中','オフライン','同期済み','保存中','ログアウト中…','ログイン中…'];
      const gate=document.querySelector('main.gate');
      return {online:navigator.onLine,gate:Boolean(gate),navigation:Boolean(document.querySelector('nav.bottom-nav')),
        statuses:[...document.querySelectorAll('[role="status"]')].map(e=>e.textContent.trim()).filter(s=>known.includes(s)),
        retry:Boolean(gate&&[...gate.querySelectorAll('button')].some(b=>b.textContent.trim()==='アクセスを再確認')),
        alertKind:[...document.querySelectorAll('[role="alert"]')].map(e=>{const t=e.textContent;return t.includes('共有ノートへの接続に時間')?'first-snapshot-timeout':t.includes('共有ノートにアクセスできません')?'permission-denied':t.includes('共有データを読み取れません')?'decode-error':t.includes('通信できません')?'unavailable':'other'})};
    }).catch(()=>({unavailable:true}));
    console.log('SYNC_STAGE_EVIDENCE '+JSON.stringify({stage,...evidence}));
    throw issue;
  }
};

async function requestUid(page) {
  await expect(page.getByText('共有ノートにアクセスできません。', { exact: false })).toBeVisible();
  await page.getByText('管理者に伝える登録用UID').click();
  return page.locator('.uid').innerText();
}

test('iPhone幅でログイン・権限・v1移行・絞り込み・2人の同期と競合・復元・再認証', async ({ browser, context, page }) => {
  test.setTimeout(180_000);
  const second = await browser.newContext({ ...devices['iPhone 13'], baseURL: 'http://localhost:4173' });
  const guest = await browser.newContext({ baseURL: 'http://localhost:4173' });
  const partner = await second.newPage();
  const outsider = await guest.newPage();
  try {
    await signIn(page, 'one');
    const firstUid = await requestUid(page);
    await signIn(partner, 'two');
    const secondUid = await requestUid(partner);
    const fixture = await initializeTestEnvironment({
      projectId: 'demo-newlife', firestore: { rules: await readFile('firestore.rules', 'utf8') },
    });
    try {
      await fixture.withSecurityRulesDisabled(async (admin) => {
        const db = admin.firestore();
        await setDoc(doc(db, groupPath), { memberUids: [firstUid, secondUid] });
      });
    } finally {
      await fixture.cleanup();
    }

    for (const member of [page, partner]) {
      await member.getByRole('button', { name: 'アクセスを再確認' }).click();
      await synced(member,member===page?'initial-first-member':'initial-second-member');
    }
    // The emulator dev server intentionally disables weather/rail editing unless the
    // fixture flag is present. Enable it only for this check and block live weather.
    for(const member of [page,partner]){
      await member.route('https://api.open-meteo.com/**',route=>route.fulfill({status:503,body:'fixture unavailable'}));
      await member.goto('/?weather-fixture=1');
      await synced(member,'rail-fixture-ready');
    }
    // Verify the actual authenticated standard home, not only the isolated weather fixture.
    // The route list is device-local; changing one member's view must not change the other.
    const ownRail=page.getByRole('region',{name:'運行情報'}),peerRail=partner.getByRole('region',{name:'運行情報'});
    await expect(ownRail).toContainText('京王新線');
    await expect(peerRail).toContainText('京王新線');
    await ownRail.getByRole('button',{name:'路線設定'}).click();
    await ownRail.getByRole('combobox',{name:'追加する路線'}).selectOption('山手線');
    await ownRail.getByRole('button',{name:'追加',exact:true}).click();
    await ownRail.getByRole('button',{name:'山手線を上へ'}).click();await ownRail.getByRole('button',{name:'山手線を上へ'}).click();await ownRail.getByRole('button',{name:'山手線を上へ'}).click();
    await ownRail.getByRole('button',{name:'路線を保存'}).click();
    await expect(ownRail).toContainText('山手線');
    await expect(ownRail).toContainText('京王新線');
    await expect(peerRail).not.toContainText('山手線');
    expect(await page.evaluate(()=>JSON.parse(localStorage.getItem('newlife-rail-config-v3')).lines)).toEqual(['山手線','京王新線','小田急小田原線','千代田線']);
    expect(await partner.evaluate(()=>localStorage.getItem('newlife-rail-config-v3'))).toBeNull();
    await ownRail.getByRole('button',{name:'路線設定'}).click();
    await ownRail.getByRole('button',{name:'山手線を削除'}).click();
    await ownRail.getByRole('button',{name:'取消'}).click();
    await expect(ownRail).toContainText('山手線');
    await expect(ownRail).toContainText('京王新線');
    await ownRail.getByRole('button',{name:'路線設定'}).click();
    await ownRail.getByRole('button',{name:'山手線を削除'}).click();
    await ownRail.getByRole('button',{name:'路線を保存'}).click();
    await expect(ownRail).toContainText('京王新線');
    await expect(ownRail).not.toContainText('山手線');
    expect(await page.evaluate(()=>JSON.parse(localStorage.getItem('newlife-rail-config-v3')).lines)).toEqual(['京王新線','小田急小田原線','千代田線']);
    // Restore the untouched fixture state for the existing downstream regression checks.
    await page.evaluate(()=>{localStorage.removeItem('newlife-rail-config-v3');localStorage.removeItem('newlife-rail-lines-v2');localStorage.removeItem('newlife-rail-lines-v1')});
    for(const member of [page,partner]){
      await member.goto('/');
      await synced(member,'rail-fixture-restored');
      await member.unroute('https://api.open-meteo.com/**');
    }

    // Fresh signed-in devices use the standard without writing opt-in flags.
    for(const [member,uid] of [[page,firstUid],[partner,secondUid]]){
      await expect(member.locator('.daily-home-live')).toBeVisible();
      if(member===page){
        await page.emulateMedia({colorScheme:'dark'});
        await expect(page.locator('html')).toHaveAttribute('data-review-theme','dark');
        await settings(page);
        await page.getByRole('button',{name:'ライトモードにする',exact:true}).click();
        await expect(page.locator('html')).not.toHaveAttribute('data-review-theme','dark');
        await page.emulateMedia({colorScheme:'light'});
        await page.emulateMedia({colorScheme:'dark'});
        await expect(page.locator('html')).not.toHaveAttribute('data-review-theme','dark');
        await page.getByRole('button',{name:'端末の設定に合わせる',exact:true}).click();
        await expect(page.locator('html')).toHaveAttribute('data-review-theme','dark');
        await page.emulateMedia({colorScheme:'light'});
        await expect(page.locator('html')).not.toHaveAttribute('data-review-theme','dark');
        await choose(page,'ホーム');
      }
      const nav=member.getByRole('navigation',{name:'主な画面'});
      expect(await nav.getByRole('button').allTextContents()).toHaveLength(4);
      for(const [index,label] of ['ホーム','暮らし','ToDo','記録'].entries())await expect(nav.getByRole('button').nth(index)).toHaveAccessibleName(label);
      await choose(member,'暮らし');await expect(member.getByRole('region',{name:'暮らしのメニュー'})).toBeVisible();
      if(member===page){
        await member.getByRole('region',{name:'暮らしのメニュー'}).getByRole('button',{name:'購入・備品',exact:true}).click();
        await expect(member.getByRole('region',{name:'購入予算の概要'}).getByRole('button',{name:'購入予算の内訳を見る ›',exact:true})).toBeVisible();
        await choose(member,'暮らし');
      }
      expect(await member.evaluate(uid=>['newlife-home-mode-v1:','newlife-daily-home-v1:','newlife-living-grouped-v1:','newlife-live-nav-v1:'].map(key=>localStorage.getItem(key+uid)),uid)).toEqual([null,null,null,null]);
      // Explicitly choose the legacy layout for the existing legacy regression below.
      if(member===page){await expect(member.getByRole('button',{name:'従来の暮らしの構成に戻す',exact:true})).toHaveCount(0);await settings(member);await member.getByRole('button',{name:'従来の暮らしの構成に戻す',exact:true}).click();await member.getByRole('button',{name:'前のホームに戻す',exact:true}).click();}
      else await settings(member);
      await member.getByRole('button',{name:'従来の画面に戻す',exact:true}).click();
      await choose(member,'ホーム');
    }
    await signIn(outsider, 'three');
    await requestUid(outsider);
    await expect(outsider.getByRole('navigation', { name: '主な画面' })).toHaveCount(0);

    await settings(page);
    const file = page.getByLabel('取り込むJSONを選ぶ');
    const upload = (contents) => file.setInputFiles({ name: 'fixture.json', mimeType: 'application/json', buffer: Buffer.from(contents) });
    await upload('{"schemaVersion":42}');
    await expect(page.getByRole('alert')).toContainText('初期データ v1');
    const seed=legacyFixture();
    Object.assign(seed.items[0],{status:'未検討',completed:false});
    const measurementForReading='架空の採寸（閲覧保護の確認）';
    // Make just one synthetic seed record identifiable across both member screens.
    seed.measurements[0].title=measurementForReading;
    await upload(JSON.stringify(seed));
    const dialog = page.getByRole('dialog');
    await expect(dialog).toContainText('74 件');
    await expect(dialog).toContainText('48 件');
    await expect(dialog).toContainText('36 件');
    let releaseImport;
    const importGate=new Promise(resolve=>{releaseImport=resolve});
    const importPattern='**/documents:commit*';
    await page.route(importPattern,async route=>{
      if(route.request().method()==='POST')await importGate;
      await route.continue();
    });
    try{
      const requested=page.waitForRequest(req=>req.method()==='POST'&&req.url().includes('/documents:commit'),{timeout:10000});
      await dialog.getByRole('button', { name: '共有ノートに取り込む' }).click();
      await requested;
      await expect(page.getByRole('navigation',{name:'主な画面'}).getByRole('button').first()).toBeDisabled();
      await expect(dialog.getByRole('button',{name:'閉じる',exact:true})).toBeDisabled();
    }finally{
      releaseImport();
      await page.unrouteAll({behavior:'wait'});
    }
    await expect(page.getByText('共有ノートに取り込みました。')).toBeVisible({ timeout: 30_000 });
    await expect(partner.getByText('エミュレーターのノート')).toBeVisible();
    await expect(partner.getByText('￥666,000', { exact: true }).first()).toBeVisible();
    await page.getByRole('button',{name:'新しいホームを使う',exact:true}).click();
    await choose(page,'ホーム');
    await expect(page.getByRole('navigation',{name:'主な画面'}).getByRole('button',{name:'記録',exact:true})).toBeVisible();
    await expect(page.locator('.portal-compact')).toBeVisible();
    await expect(page.getByRole('link',{name:/家計・資産/})).toHaveAttribute('href','https://futarikakeibo-f281b.web.app/');
    await expect(page.getByRole('link',{name:/献立・食材/})).toHaveAttribute('href','https://meallife.web.app/');
    const ai=page.getByRole('region',{name:'AIに相談する'});
    await ai.getByText('AIに相談する',{exact:true}).click();
    await ai.getByLabel('相談目的',{exact:true}).selectOption('budget');
    await expect(ai.getByRole('button',{name:'内容をプレビュー'})).toBeDisabled();
    await ai.getByText('対象の記録を選ぶ（0件）',{exact:true}).click();
    await ai.locator('.portal-ai-list input').first().check();
    await ai.getByRole('button',{name:'内容をプレビュー'}).click();
    await expect(ai.getByLabel('相談用テキスト',{exact:true})).toHaveValue(/項目番号/);
    await expect(ai.getByLabel('相談用テキスト',{exact:true})).not.toHaveValue(/"名称"/);
    await expect(ai.getByRole('button',{name:'相談用テキストをコピー'})).toBeDisabled();
    await ai.getByLabel('内容と外部共有の可否を確認した').check();
    await expect(ai.getByRole('button',{name:'相談用テキストをコピー'})).toBeEnabled();
    await ai.getByLabel('項目名も含める',{exact:false}).check();
    await expect(ai.getByRole('button',{name:'相談用テキストをコピー'})).toHaveCount(0);
    await ai.getByText('AIに相談する',{exact:true}).click();
    await expect(page.locator('.portal-compact.portal-neutral')).toBeVisible();
    await expect(page.locator('.bottom-nav.portal-neutral-nav')).toBeVisible();
    await expect(page.getByRole('region',{name:'生活費と入居日'})).toHaveCount(0);
    await expect(page.getByText(/入居日：/)).toBeVisible();
    const moveDateTrigger=page.getByRole('button',{name:'入居日を設定・編集',exact:true});
    await expect(moveDateTrigger).toBeVisible();
    await moveDateTrigger.click();
    const moveDateDialog=page.getByRole('dialog',{name:'ノート設定'});
    await expect(moveDateDialog.getByLabel('入居日',{exact:true})).toBeFocused();
    await moveDateDialog.getByRole('button',{name:'閉じる',exact:true}).click();
    await expect(moveDateDialog).toHaveCount(0);
    await expect(moveDateTrigger).toBeFocused();
    await expect(page.getByRole('group',{name:'暮らしの進捗'}).getByRole('button',{name:/^要対応 /})).toBeVisible();
    await page.getByRole('region',{name:'生活カテゴリ'}).getByRole('button',{name:/家具・家電/}).click();
    await page.getByRole('region',{name:'購入予算の概要'}).getByRole('button',{name:'分類別の内訳を見る ›'}).click();
    await expect(page.getByRole('heading',{name:'購入予算',exact:true})).toBeVisible();
    await expect(page.getByRole('navigation',{name:'主な画面'}).getByRole('button',{name:'ホーム',exact:true})).toHaveAttribute('aria-current','page');
    await expect(page.getByRole('navigation',{name:'主な画面'}).getByRole('button',{name:'設定',exact:true})).toHaveCount(0);
    await choose(page,'メモ');
    await expect(page.getByRole('heading',{name:'メモ',exact:true})).toBeVisible();
    await expect(page.getByRole('region',{name:'すべての機能'})).toHaveCount(0);
    await choose(page,'ホーム');
    await page.getByRole('button',{name:'すべての機能',exact:true}).click();
    await page.getByRole('region',{name:'すべての機能'}).getByRole('button',{name:/^固定費/}).click();
    await expect(page.getByRole('heading',{name:'固定費',exact:true})).toBeVisible();
    await expect(page.getByRole('region',{name:'生活固定費の集計'})).toBeVisible();
    await expect(page.getByRole('region',{name:'生活情報の使い分け'})).toHaveCount(0);
    await settings(page);
    await page.getByRole('button',{name:'ダークモードにする',exact:true}).click();
    await expect(page.locator('html')).toHaveAttribute('data-review-theme','dark');
    await page.getByText('ホームの表示・並び順を変更',{exact:true}).click();
    const homePrefs=page.locator('.portal-settings');
    await homePrefs.getByRole('checkbox',{name:'家具・家電',exact:true}).uncheck();
    for(const label of ['購入予算','固定費','連絡先','間取り'])await homePrefs.getByRole('checkbox',{name:label,exact:true}).check();
    await choose(page,'ホーム');
    const homeTiles=page.getByRole('region',{name:'生活カテゴリ'});
    await expect(homeTiles.locator('.portal-tile')).toHaveCount(9);
    await expect(homeTiles.getByRole('button',{name:/家具・家電/})).toHaveCount(0);
    await expect(homeTiles.getByRole('button',{name:/購入予算/})).toBeVisible();
    await page.getByRole('button',{name:'すべての機能',exact:true}).click();
    const allTiles=page.getByRole('region',{name:'すべての機能'});
    await expect(allTiles.getByRole('button',{name:/家具・家電/})).toBeVisible();
    await allTiles.getByRole('button',{name:/家具・家電/}).click();
    await expect(page.getByRole('region',{name:'購入予算の概要'})).toBeVisible();
    await choose(page,'ToDo');
    await expect(page.getByRole('heading',{name:/ToDoリスト/})).toBeVisible();
    await page.getByText('詳細・種類を指定して追加',{exact:true}).click();
    await page.getByRole('button',{name:'自由なToDo（詳細入力）を追加',exact:true}).click();
    await expect(page.getByRole('dialog').getByLabel('分類（任意・未分類でよい）',{exact:true})).toBeHidden();
    await page.getByRole('dialog').locator('summary').filter({hasText:'詳細設定'}).click();
    await expect(page.getByRole('dialog').getByLabel('分類（任意・未分類でよい）',{exact:true})).toHaveValue('');
    await page.getByRole('dialog').getByRole('button',{name:'閉じる',exact:true}).click();
    await choose(page,'ホーム');
    await expect(page.getByText('ホームの表示・並び順を変更',{exact:true})).toHaveCount(0);
    await expect(partner.getByRole('navigation',{name:'主な画面'}).getByRole('button',{name:'買い物',exact:true})).toBeVisible();
    await settings(page);
    await page.getByText('下部タブの表示・並び順',{exact:true}).click();
    await page.locator('.live-nav-settings').getByRole('checkbox',{name:'購入予算',exact:true}).check();
    await page.reload();await synced(page,'new-home-reload');
    await expect(page.getByRole('navigation',{name:'主な画面'}).getByRole('button',{name:'購入予算',exact:true})).toBeAttached();
    await settings(page);
    await page.getByText('下部タブの表示・並び順',{exact:true}).click();
    await page.getByRole('button',{name:'下部タブを初期表示に戻す',exact:true}).click();
    await choose(page,'ホーム');
    await expect(page.locator('html')).toHaveAttribute('data-review-theme','dark');
    await expect(page.locator('.portal-compact')).toBeVisible();
    await expect(page.getByRole('region',{name:'生活カテゴリ'}).locator('.portal-tile')).toHaveCount(9);
    await expect(page.getByRole('region',{name:'AIに相談する'}).getByRole('button',{name:'相談用テキストをコピー'})).toHaveCount(0);
    await settings(page);
    await page.getByRole('button',{name:'ホームと暮らしを分ける（標準）',exact:true}).click();
    await choose(page,'ホーム');
    await expect(page.getByRole('region',{name:'生活カテゴリ'}).getByRole('heading',{name:'ショートカット'})).toBeVisible();
    await expect(page.getByRole('region',{name:'生活カテゴリ'}).locator('.portal-tile')).toHaveCount(5);
    await expect(page.getByRole('navigation',{name:'主な画面'}).getByRole('button',{name:'暮らし',exact:true})).toBeVisible();
    await page.getByRole('button',{name:/暮らしを開く/}).click();await expect(page.getByRole('heading',{name:'暮らし',exact:true})).toBeFocused();
    await expect(page.getByRole('region',{name:'すべての機能'})).toBeVisible();
    await expect(partner.getByRole('navigation',{name:'主な画面'}).getByRole('button',{name:'買い物',exact:true})).toBeVisible();
    await page.getByRole('region',{name:'すべての機能'}).getByRole('button',{name:/家具・家電/}).click();
    // This device explicitly selected the previous home above; preserve its old label.
    await expect(page.getByRole('region',{name:'購入予算の概要'}).getByRole('button',{name:'分類別の内訳を見る ›',exact:true})).toBeVisible();
    await choose(page,'暮らし');
    const beforeLiving=await page.evaluate(uid=>['newlife-portal-layout-v1:','newlife-live-nav-v1:','newlife-home-mode-v1:'].map(k=>localStorage.getItem(k+uid)),firstUid);
    await expect(page.getByRole('button',{name:'暮らしの表示をカスタマイズ',exact:true})).toHaveCount(0);
    await settings(page);
    const livingMode=page.getByRole('region',{name:'暮らしの表示',exact:true});
    await expect(livingMode.getByText(/別端末には同期されません/)).toBeVisible();
    await livingMode.getByRole('button',{name:'暮らしの表示をカスタマイズ',exact:true}).click();
    await choose(page,'暮らし');
    const living=page.getByRole('region',{name:'暮らしのメニュー'});
    const prefs=living.getByRole('group',{name:'暮らしの表示設定'});
    await living.getByRole('button',{name:'表示・並び順を編集',exact:true}).click();
    // Only synthetic records from the local emulator may be captured by CI.
    const livingViewport=page.viewportSize();
    const captureLiving=async(stage,region=living,theme='dark')=>{
      for(const [width,height] of [[320,568],[390,844]]){
        await page.setViewportSize({width,height});
        await region.getByRole('heading').first().scrollIntoViewIfNeeded();
        expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1)).toBe(true);
        await page.screenshot({path:'test-results/ui-review/portal-compact-live-living-'+stage+'-'+width+'-'+theme+'.png',animations:'disabled'});
      }
      if(livingViewport)await page.setViewportSize(livingViewport);
    };
    await expect(living.getByRole('button',{name:'編集を閉じる',exact:true})).toBeFocused();
    await expect(living.getByRole('button',{name:'従来の暮らし表示に戻す',exact:true})).toHaveCount(0);
    await captureLiving('editing');
    await expect(prefs.getByRole('checkbox',{name:'連絡先',exact:true})).toBeChecked();
    await page.evaluate(uid=>{
      const original=Storage.prototype.setItem;
      window.restoreLivingStorage=()=>{Storage.prototype.setItem=original;delete window.restoreLivingStorage};
      Storage.prototype.setItem=function(key,value){
        if(key==='newlife-living-layout-v1:'+uid)throw new DOMException('full','QuotaExceededError');
        return original.call(this,key,value);
      };
    },firstUid);
    try{
      await prefs.getByRole('checkbox',{name:'連絡先',exact:true}).click();
      await expect(living.getByRole('status')).toContainText('端末に保存できませんでした');
      await expect(prefs.getByRole('checkbox',{name:'連絡先',exact:true})).toBeChecked();
    }finally{await page.evaluate(()=>window.restoreLivingStorage?.())}
    await prefs.getByRole('checkbox',{name:'連絡先',exact:true}).uncheck();
    await prefs.getByRole('button',{name:'家具・家電を上へ',exact:true}).click();
    await living.getByRole('button',{name:'編集を閉じる',exact:true}).click();
    await expect(living.locator('.portal-tile').first()).toContainText('家具・家電');
    await expect(living.getByRole('button',{name:/^連絡先/})).toHaveCount(0);
    await captureLiving('customized');
    expect(await page.evaluate(uid=>['newlife-portal-layout-v1:','newlife-live-nav-v1:','newlife-home-mode-v1:'].map(k=>localStorage.getItem(k+uid)),firstUid)).toEqual(beforeLiving);
    expect(await partner.evaluate(uid=>localStorage.getItem('newlife-living-layout-v1:'+uid),secondUid)).toBeNull();
    // A signed-in user's split preference is not permission to enable fictional comparison features.
    // Reuse the existing reload, without adding a second auth or snapshot cycle.
    const comparisonQuery='?ui=live&home-layout=split&home-variant=daily&living-layout=custom&living-directory=unified&screens-density=compact&todo-purpose=compare&todo-purpose-edit=compact&living-default=active&communication=compare&theme=light';
    await page.evaluate(query=>history.replaceState(null,'',location.pathname+query),comparisonQuery);
    await page.reload();await synced(page,'split-home-reload');
    await expect(page.getByRole('navigation',{name:'主な画面'}).getByRole('button',{name:'暮らし',exact:true})).toBeVisible();
    await expect(page.locator('html')).toHaveAttribute('data-review-theme','dark');
    await expect(page.locator('.daily-home-review')).toHaveCount(0);
    await choose(page,'ホーム');
    await expect(page.getByRole('region',{name:'生活カテゴリ'}).getByRole('heading',{name:'ショートカット'})).toBeVisible();
    await expect(page.getByRole('region',{name:'生活カテゴリ'}).locator('.portal-tile')).toHaveCount(5);
    await choose(page,'暮らし');
    await expect(living).toBeVisible();
    await expect(living.locator('.portal-tile').first()).toContainText('家具・家電');
    await expect(living.getByRole('button',{name:/^連絡先/})).toHaveCount(0);
    const recordSearch=page.getByRole('searchbox',{name:'保存済みの記録を検索'});
    await expect(recordSearch).toHaveAccessibleDescription(/検索対象は保存済みの記録です。機能名や間取り画像は対象外です。/);
    await expect(page.getByText(/非表示の機能は暮らしの「すべての機能を見る」から開けます/)).toBeVisible();
    await recordSearch.fill('架空の連絡先');
    await expect(page.getByRole('region',{name:'横断検索結果'}).getByRole('button',{name:/架空の連絡先/}).first()).toBeVisible();
    await recordSearch.fill('');
    await living.getByRole('button',{name:'表示・並び順を編集',exact:true}).click();
    const selected=prefs.getByRole('checkbox',{checked:true});
    const remaining=await selected.count();
    for(let i=0;i<remaining;i++)await selected.first().uncheck();
    await living.getByRole('button',{name:'編集を閉じる',exact:true}).click();
    await expect(living.locator('.portal-tile')).toHaveCount(0);
    await expect(living.getByRole('button',{name:'表示・並び順を編集',exact:true})).toBeFocused();
    await captureLiving('all-hidden');
    await living.getByRole('button',{name:/すべての機能を見る（非表示\d+件）/}).click();
    expect(await living.locator('.portal-tile').count()).toBeGreaterThan(0);
    await expect(living.getByRole('button',{name:'選択した機能に戻す',exact:true})).toBeFocused();
    await expect(living.getByRole('button',{name:/^連絡先/})).toBeVisible();
    await expect(living.getByRole('link',{name:/家計・資産/})).toHaveAttribute('href','https://futarikakeibo-f281b.web.app/');
    await expect(living.getByRole('link',{name:/献立・食材/})).toHaveAttribute('href','https://meallife.web.app/');
    await settings(page);await livingMode.getByRole('button',{name:'従来の暮らし表示に戻す',exact:true}).click();await choose(page,'暮らし');
    const normalDirectory=page.getByRole('region',{name:'すべての機能'});
    await expect(normalDirectory.getByRole('button',{name:/^連絡先/})).toBeVisible();
    await expect(normalDirectory).toBeVisible();
    await expect(normalDirectory.getByRole('link',{name:/家計・資産/})).toHaveAttribute('href','https://futarikakeibo-f281b.web.app/');
    await expect(normalDirectory.getByRole('link',{name:/献立・食材/})).toHaveAttribute('href','https://meallife.web.app/');
    await expect(normalDirectory.getByRole('button',{name:'暮らしの表示をカスタマイズ',exact:true})).toHaveCount(0);
    await captureLiving('restored',normalDirectory);
    await expect(normalDirectory.getByRole('button',{name:/^連絡帳/})).toBeVisible();
    await expect(page.getByRole('group',{name:'暮らしの表示操作'})).toHaveCount(0);
    await settings(page);
    await page.getByRole('button',{name:'ライトモードにする',exact:true}).click();
    await expect(page.locator('html')).not.toHaveAttribute('data-review-theme','dark');
    await choose(page,'暮らし');
    await captureLiving('restored',normalDirectory,'light');
    await settings(page);await livingMode.getByRole('button',{name:'暮らしの表示をカスタマイズ',exact:true}).click();await choose(page,'暮らし');await living.getByRole('button',{name:'表示・並び順を編集',exact:true}).click();
    await captureLiving('editing',living,'light');
    await settings(page);await livingMode.getByRole('button',{name:'従来の暮らし表示に戻す',exact:true}).click();await choose(page,'暮らし');
    await expect(normalDirectory.getByRole('button',{name:'暮らしの表示をカスタマイズ',exact:true})).toHaveCount(0);
    await settings(page);
    await page.getByRole('button',{name:'ダークモードにする',exact:true}).click();
    await expect(page.locator('html')).toHaveAttribute('data-review-theme','dark');
    await choose(page,'ToDo');
    await expect(page.getByRole('heading',{name:/ToDoリスト/})).toBeVisible();
    await expect(page.locator('.compact-screens-demo')).toHaveCount(0);
    await expect(page.locator('.todo-purpose-select,.todo-purpose-inline')).toHaveCount(0);
    await page.evaluate(()=>history.replaceState(null,'',location.pathname));

    await settings(page);await page.getByRole('button',{name:'ホームに機能一覧を表示する',exact:true}).click();await choose(page,'ホーム');await expect(page.getByRole('region',{name:'生活カテゴリ'}).locator('.portal-tile')).toHaveCount(9);
    await settings(page);await page.getByRole('button',{name:'従来の画面に戻す',exact:true}).click();
    await expect(page.locator('html')).not.toHaveAttribute('data-review-theme','dark');
    await choose(page,'ホーム');
    await expect(page.getByText('￥666,000',{exact:true}).first()).toBeVisible();
    await page.getByRole('button',{name:'引っ越し準備チェックリストを開く'}).click();
    const preparation=page.getByRole('region',{name:'引っ越し準備チェックリスト'});
    await expect(preparation.getByText('未完了・未確認 81件 ／ 完了・確認済み 52件',{exact:true})).toBeVisible();
    await preparation.getByRole('button',{name:/重複・関連候補を確認/}).click();
    await expect(preparation.getByText('同名の項目と、手続き・採寸で内容が重なる可能性がある項目を表示します。',{exact:false})).toBeVisible();
    await expect(preparation.getByText(/重複・関連候補 [0-9]+件/).first()).toBeVisible();
    const firstCandidate=preparation.locator('article.record').first();
    const firstCandidateName=await firstCandidate.locator('h3').innerText();
    await firstCandidate.getByText('詳細・整理',{exact:true}).click();
    await firstCandidate.getByRole('button',{name:'ゴミ箱へ移動',exact:true}).click();
    await expect(dialog.getByText('「'+firstCandidateName+'」',{exact:false})).toBeVisible();
    await expect(dialog.getByText('設定画面のゴミ箱から復元できます。')).toBeVisible();
    await dialog.getByRole('button',{name:'閉じる',exact:true}).click();
    await expect(preparation.getByText('未完了・未確認 81件 ／ 完了・確認済み 52件',{exact:true})).toBeVisible();
    await preparation.getByRole('button',{name:'重複候補の表示を解除',exact:true}).click();
    await expect(preparation.getByText('未完了・未確認 81件 ／ 完了・確認済み 52件',{exact:true})).toBeVisible();
    await preparation.getByLabel('準備の時期').selectOption('before');
    await expect(preparation.getByRole('button',{name:'架空の手続きの準備チェック'}).first()).toBeVisible();
    await preparation.getByLabel('準備の時期').selectOption('purchase');
    await expect(preparation.getByText('表示条件に一致する準備項目はありません。')).toBeVisible();
    await preparation.getByRole('button',{name:'絞り込みをリセット',exact:true}).click();
    await preparation.getByText('不足しやすい準備項目から追加',{exact:true}).click();
    await preparation.getByRole('button',{name:'入居時の傷・汚れの記録を追加候補として開く',exact:true}).click();
    await expect(dialog.getByLabel('手続き名')).toHaveValue('入居時の傷・汚れの記録');
    await expect(dialog.getByLabel('時期',{exact:true})).toHaveValue('入居当日');
    await dialog.getByRole('button',{name:'閉じる',exact:true}).click();
    await expect(preparation.getByText('未完了・未確認 81件 ／ 完了・確認済み 52件',{exact:true})).toBeVisible();
    await preparation.getByText('不足しやすい準備項目から追加',{exact:true}).click();
    await preparation.getByText('＋ 準備項目を追加',{exact:true}).click();
    await preparation.getByLabel('追加する準備の種類').selectOption('measurements');
    await preparation.getByRole('button',{name:'追加する',exact:true}).click();
    await expect(dialog.getByLabel('採寸箇所')).toBeVisible();
    await dialog.getByRole('button',{name:'閉じる',exact:true}).click();
    await preparation.getByLabel('準備の種類',{exact:true}).selectOption('tasks');
    await preparation.getByLabel('準備項目を検索').fill('架空の手続き');
    await preparation.getByRole('button',{name:'架空の手続きの準備チェック'}).first().click();
    await expect(preparation.getByText('未完了・未確認 80件 ／ 完了・確認済み 53件',{exact:true})).toBeVisible();
    await preparation.getByRole('button',{name:'完了・確認済み',exact:true}).click();
    await expect(preparation.getByRole('button',{name:'架空の手続きの準備チェック'})).toHaveCount(1);
    await preparation.getByRole('button',{name:'架空の手続きの準備チェック'}).click();
    await expect(preparation.getByText('未完了・未確認 81件 ／ 完了・確認済み 52件',{exact:true})).toBeVisible();
    await preparation.getByRole('button',{name:'残りの準備',exact:true}).click();
    await preparation.getByLabel('準備の種類',{exact:true}).selectOption('delivery');
    await preparation.getByLabel('準備項目を検索').fill('');
    await preparation.getByRole('button',{name:'配送・受取状況を確認'}).first().click();
    await expect(dialog.getByLabel('配送品')).toHaveValue('架空の配送');
    await dialog.getByRole('button',{name:'閉じる',exact:true}).click();


    await choose(page, 'ホーム');
    await settings(page);
    await page.getByText('表示の並べ替え（この端末のみ）',{exact:true}).click();
    await page.getByRole('button',{name:'買い物を上へ',exact:true}).click();
    await page.getByRole('button',{name:'買い物予算を上へ',exact:true}).click();
    const navigation=page.getByRole('navigation',{name:'主な画面'});
    await expect(navigation.getByRole('button').first()).toHaveText(/買い物/);
    await expect(partner.getByRole('navigation',{name:'主な画面'}).getByRole('button').first()).toHaveText(/ホーム/);
    await choose(page,'ホーム');
    const reordered=await page.locator('main h2').allTextContents();
    expect(reordered.indexOf('買い物予算')).toBeLessThan(reordered.indexOf('期限のある予定'));
    const partnerHeadings=await partner.locator('main h2').allTextContents();
    expect(partnerHeadings.indexOf('期限のある予定')).toBeLessThan(partnerHeadings.indexOf('買い物予算'));
    // Keep the existing 5-second sync assertion. Record only bounded, synthetic
    // UI state to distinguish auth restoration, first snapshot, and a real error.
    const reloadStarted=performance.now();
    await page.reload();
    const reloadFinished=performance.now();
    try {
      await synced(page,'layout-reload');
      console.log('RELOAD_SYNC_EVIDENCE '+JSON.stringify({result:'synced',reloadMs:Math.round(reloadFinished-reloadStarted),syncAfterReloadMs:Math.round(performance.now()-reloadFinished)}));
    } catch(issue) {
      const evidence=await page.evaluate(()=>{
        const statuses=[...document.querySelectorAll('[role="status"]')].map(e=>e.textContent.trim());
        const known=['ログインを確認中…','共有ノートを確認中…','再接続中','オフライン','同期済み','保存中'];
        const gate=document.querySelector('main.gate');
        return {online:navigator.onLine,gate:Boolean(gate),navigation:Boolean(document.querySelector('nav.bottom-nav')),statuses:known.filter(s=>statuses.includes(s)),alertCount:document.querySelectorAll('[role="alert"]').length,retryVisible:Boolean(gate&&[...gate.querySelectorAll('button')].some(b=>b.textContent.trim()==='アクセスを再確認'))};
      }).catch(()=>({unavailable:true}));
      console.log('RELOAD_SYNC_EVIDENCE '+JSON.stringify({result:'failed',reloadMs:Math.round(reloadFinished-reloadStarted),syncAfterReloadMs:Math.round(performance.now()-reloadFinished),...evidence}));
      throw issue;
    }
    await expect(navigation.getByRole('button').first()).toHaveText(/買い物/);
    await settings(page);
    await page.getByText('表示の並べ替え（この端末のみ）',{exact:true}).click();
    await page.getByRole('button',{name:'表示順を初期状態に戻す'}).click();
    await expect(navigation.getByRole('button').first()).toHaveText(/ホーム/);
    await choose(page,'ホーム');
    const headings=await page.locator('main h2').allTextContents();
    expect(headings.indexOf('期限のある予定')).toBeLessThan(headings.indexOf('買い物予算'));
    expect(headings.indexOf('定期家事・メンテナンス')).toBeLessThan(headings.indexOf('毎月の生活固定費'));
    await expect(page.getByRole('button',{name:'架空の商品の予算を編集',exact:true,includeHidden:true})).toHaveCount(0);
    await page.getByText('予算の内訳（分類・品目別）',{exact:true}).click();
    await expect(page.getByRole('button',{name:'架空の商品の予算を編集',exact:true,includeHidden:true})).toHaveCount(0);
    await page.getByText('家具 ・ 74 件 ・ 見込み ￥666,000',{exact:true}).click();
    await expect(page.getByRole('button',{name:'架空の商品の予算を編集',exact:true})).toHaveCount(74);
    await expect(page.getByText('仮予算 ￥666,000 ／ 実額 ￥0 ／ 残り ￥666,000',{exact:true})).toBeVisible();
    await page.getByText('予算の内訳（分類・品目別）',{exact:true}).click();
    await expect(page.getByRole('button',{name:'架空の商品の予算を編集',exact:true,includeHidden:true})).toHaveCount(0);
    await page.getByRole('button',{name:'未注文 74 件'}).click();
    // The redundant candidate panel was intentionally removed; keep shopping and migration checks.
    await expect(page.getByText('生活必需品の登録確認',{exact:false})).toHaveCount(0);
    await expect(page.getByText('購入候補・仮予算の見直し',{exact:true})).toBeVisible();
    await expect(page.getByRole('region',{name:'一覧の管理・確認'})).toBeVisible();
    await expect(page.getByLabel('状態',{exact:true})).toHaveValue('buy');
    await expect(page.getByRole('button',{name:'架空の商品',exact:true})).toHaveCount(20);
    await page.getByLabel('状態',{exact:true}).selectOption('');
    await expect(page.locator('.record-list')).toBeVisible();
    await page.getByRole('button',{name:'分類一覧を表示',exact:true}).click();
    await expect(page.getByLabel('分類一覧',{exact:true})).toBeVisible();
    await expect(page.getByText('生活必需品の登録確認',{exact:false})).toHaveCount(0);
    await expect(page.getByText('購入候補・仮予算の見直し',{exact:true})).toBeVisible();
    await expect(page.getByRole('region',{name:'一覧の管理・確認'})).toBeVisible();
    const categoryBulk=page.getByRole('button',{name:'複数選択・分類変更',exact:true});
    await categoryBulk.evaluate(el=>el.scrollIntoView({block:'center'}));
    expect(await page.evaluate(()=>window.scrollY)).toBeGreaterThan(0);
    await categoryBulk.click();
    await expect(page.getByRole('region',{name:'分類の一括変更'})).toBeVisible();
    await expect.poll(()=>page.evaluate(()=>window.scrollY)).toBe(0);
    await page.getByRole('button',{name:'選択モードを終了',exact:true}).click();
    await expect(page.getByLabel('分類一覧',{exact:true})).toBeVisible();
    await page.getByRole('button',{name:'全分類の項目を表示',exact:true}).click();
    await expect(page.getByRole('button',{name:'架空の商品',exact:true})).toHaveCount(20);
    await expect(page.getByLabel('分類一覧',{exact:true})).toHaveCount(0);
    await page.getByRole('button',{name:'複数選択・分類変更'}).click();
    // A peer's edit on page 2 moves the last selected row off page 1.
    const selectedRows=page.getByRole('checkbox',{name:'架空の商品を選択',exact:true});
    await selectedRows.first().check();
    await selectedRows.last().check();
    await page.getByLabel('移動先の分類',{exact:true}).selectOption('未分類');
    await choose(partner,'買い物');
    await partner.getByLabel('状態',{exact:true}).selectOption('');
    await partner.getByLabel('並び順').selectOption('updated');
    await expect(partner.getByRole('button',{name:'分類一覧を表示',exact:true})).toBeVisible();
    await expect(partner.locator('.record-list')).toBeVisible();
    await partner.getByRole('button',{name:'次の20件'}).click();
    await partner.getByRole('button',{name:'架空の商品',exact:true}).first().click();
    const peerBulkEdit=partner.getByRole('dialog');
    await peerBulkEdit.getByRole('textbox',{name:'メモ',exact:true}).fill('架空の分類選択中の同期確認');
    await peerBulkEdit.getByRole('button',{name:'保存',exact:true}).click();
    await expect(peerBulkEdit).toHaveCount(0);
    await expect(page.getByText('選択した項目の内容または表示位置が変わりました。選択し直してください。',{exact:true})).toBeVisible();
    await expect(page.getByRole('button',{name:'選択した2件の分類を変更'})).toBeDisabled();
    await expect(page.getByText('2件選択中',{exact:true})).toBeVisible();
    await expect(page.locator('.record-list input:checked')).toHaveCount(1);
    await page.getByRole('button',{name:'選択をすべて解除',exact:true}).click();
    await expect(page.getByText('0件選択中',{exact:true})).toBeVisible();
    await expect(page.getByText('選択した項目の内容または表示位置が変わりました。選択し直してください。',{exact:true})).toHaveCount(0);
    await page.getByRole('checkbox',{name:'架空の商品を選択',exact:true}).nth(0).check();
    await page.getByRole('checkbox',{name:'架空の商品を選択',exact:true}).nth(1).check();
    await page.getByLabel('移動先の分類',{exact:true}).selectOption('未分類');
    // Hold and reject the synthetic emulator commit: the user must be able to retry
    // the same selection after failure, without the filter-reset effect clearing it.
    let releaseBulkCommit;
    const bulkCommitGate=new Promise(resolve=>{releaseBulkCommit=resolve});
    const bulkCommitPattern='**/documents:commit*';
    await page.route(bulkCommitPattern,async route=>{
      if(route.request().method()!=='POST'){await route.continue();return}
      await bulkCommitGate;
      await route.fulfill({status:403,json:{error:{code:403,status:'PERMISSION_DENIED',message:'synthetic denied commit'}}});
    });
    const bulkRegion=page.getByRole('region',{name:'分類の一括変更'});
    try{
      const requested=page.waitForRequest(req=>req.method()==='POST'&&req.url().includes('/documents:commit'),{timeout:10000});
      page.once('dialog',prompt=>prompt.accept());
      await page.getByRole('button',{name:'選択した2件の分類を変更'}).click();
      await requested;
      await expect(bulkRegion).toContainText('分類を変更中…');
      const mainNav=page.getByRole('navigation',{name:'主な画面'});
      for(const button of await mainNav.getByRole('button').all())await expect(button).toBeDisabled();
      await expect(page.getByRole('button',{name:'設定・バックアップ',exact:true})).toBeDisabled();
      for(const label of ['項目を検索','分類','状態','並び順'])await expect(page.getByLabel(label,{exact:true})).toBeDisabled();
      await expect(page.getByRole('button',{name:'分類一覧を表示',exact:true})).toBeDisabled();
      await expect(page.getByRole('button',{name:'次の20件',exact:true})).toBeDisabled();
      await expect(bulkRegion).toContainText('2件選択中');
    }finally{
      releaseBulkCommit();
      await page.unrouteAll({behavior:'wait'});
    }
    await expect(bulkRegion.getByRole('alert')).toBeVisible();
    await expect(page.getByRole('navigation',{name:'主な画面'}).getByRole('button',{name:'ホーム',exact:true})).toBeEnabled();
    await expect(page.getByRole('button',{name:'設定・バックアップ',exact:true})).toBeEnabled();
    await expect(bulkRegion).toContainText('2件選択中');
    await expect(page.locator('.record-list input:checked')).toHaveCount(2);
    await expect(page.getByLabel('移動先の分類',{exact:true})).toHaveValue('未分類');
    await expect(page.getByLabel('項目を検索',{exact:true})).toBeEnabled();
    page.once('dialog',prompt=>prompt.accept());
    await page.getByRole('button',{name:'選択した2件の分類を変更'}).click();
    await expect(page.getByRole('button',{name:'複数選択・分類変更'})).toBeEnabled();
    await page.getByLabel('分類',{exact:true}).selectOption('未分類');
    await expect(page.getByRole('button',{name:'架空の商品',exact:true})).toHaveCount(2);
    await page.getByRole('button',{name:'複数選択・分類変更'}).click();
    await page.getByLabel('表示中の項目をすべて選択').check();
    await page.getByLabel('移動先の分類',{exact:true}).selectOption('家具');
    page.once('dialog',prompt=>prompt.accept());
    await page.getByRole('button',{name:'選択した2件の分類を変更'}).click();
    await expect(page.getByRole('button',{name:'複数選択・分類変更'})).toBeEnabled();
    await page.getByLabel('分類',{exact:true}).selectOption('');
    await expect(page.getByRole('button',{name:'架空の商品',exact:true})).toHaveCount(20);
    await page.getByLabel('並び順').selectOption('amount');
    await choose(page,'生活情報');
    await choose(page,'買い物');
    await expect(page.getByLabel('並び順')).toHaveValue('amount');
    await expect(page.getByRole('button',{name:'分類一覧を表示',exact:true})).toBeVisible();
    await page.getByRole('button',{name:'分類一覧を表示',exact:true}).click();
    await expect(page.getByLabel('分類一覧',{exact:true})).toBeVisible();
    const furnitureCategory=page.getByRole('button',{name:'家具 74件 ›'});
    await furnitureCategory.evaluate(el=>el.scrollIntoView({block:'center'}));
    expect(await page.evaluate(()=>window.scrollY)).toBeGreaterThan(0);
    await furnitureCategory.click();
    await expect(page.getByRole('button',{name:'架空の商品',exact:true})).toHaveCount(20);
    await expect.poll(()=>page.evaluate(()=>window.scrollY)).toBe(0);
    await page.getByRole('button',{name:'次の20件'}).click();
    await expect(page.getByText('21〜40 / 74 件',{exact:true})).toBeVisible();
    const returnCategory=page.getByRole('button',{name:'分類一覧に戻る'});
    await expect(page.getByLabel('現在の買い物分類')).toContainText('家具');
    await page.locator('.record-list .record').last().evaluate(el=>el.scrollIntoView({block:'center'}));
    expect(await page.evaluate(()=>window.scrollY)).toBeGreaterThan(600);
    await expect(returnCategory).toBeInViewport({ratio:1});
    await returnCategory.click();
    await expect.poll(()=>page.evaluate(()=>window.scrollY)).toBe(0);
    await expect(page.getByLabel('分類一覧',{exact:true})).toBeVisible();
    await expect(page.getByLabel('並び順')).toHaveValue('amount');
    await page.getByRole('button',{name:'家具 74件 ›'}).click();
    await expect(page.getByRole('searchbox')).toHaveAttribute('placeholder','家具内を検索');
    await page.getByRole('button',{name:'買い物に追加'}).click();
    await expect(page.getByRole('dialog').getByLabel('分類',{exact:true})).toHaveValue('家具');
    await page.getByRole('dialog').getByRole('button',{name:'閉じる',exact:true}).click();
    await expect(page.getByRole('dialog')).toHaveCount(0);
    await page.getByRole('searchbox').fill('架空');
    await page.getByRole('button',{name:'全分類で検索する',exact:true}).click();
    await expect(page.getByRole('searchbox')).toHaveValue('架空');
    await expect(page.getByLabel('分類',{exact:true})).toHaveValue('');
    await expect(page.getByRole('button',{name:'架空の商品',exact:true})).toHaveCount(20);
    await page.getByRole('searchbox').fill('ありません');
    await expect(page.getByText('条件に一致する項目がありません。')).toBeVisible();
    await page.getByRole('searchbox').fill('架空');
    await expect(page.getByRole('button', { name: '架空の商品', exact: true })).toHaveCount(20);
    const hierarchy=await page.locator('.list-controls').evaluate(el=>{const support=document.querySelector('.list-support');return !!support&&Boolean(el.compareDocumentPosition(support)&Node.DOCUMENT_POSITION_FOLLOWING)});
    expect(hierarchy).toBe(true);
    await expect(page.locator('.list-support').getByRole('heading',{name:'管理・確認'})).toBeVisible();
    await page.getByRole('searchbox').fill('家具　架空');
    await expect(page.getByRole('button', { name: '架空の商品', exact: true })).toHaveCount(20);
    await page.getByRole('searchbox').fill('架空 存在しない検索語');
    await expect(page.getByText('条件に一致する項目がありません。')).toBeVisible();
    await page.getByRole('searchbox').fill('架空');
    await page.getByLabel('分類', { exact: true }).selectOption('家具');
    await page.getByLabel('並び順').selectOption('amount');
    await choose(page,'手続き');
    await expect(page.getByLabel('並び順')).toHaveValue('due');
    await page.getByLabel('並び順').selectOption('title');
    await choose(page,'買い物');
    await expect(page.getByLabel('並び順')).toHaveValue('amount');
    await expect(page.getByRole('searchbox')).toHaveValue('架空');
    await expect(page.getByLabel('分類',{exact:true})).toHaveValue('家具');
    await page.getByLabel('状態',{exact:true}).selectOption('buy');
    await choose(page,'手続き');
    await expect(page.getByLabel('並び順')).toHaveValue('title');
    await page.getByRole('searchbox').fill('一致しない手続き');
    await page.getByLabel('状態',{exact:true}).selectOption('done');
    await choose(page,'ホーム');
    const upcomingSection=page.getByRole('heading',{name:'期限のある予定',exact:true}).locator('..');
    expect(await upcomingSection.locator('ul.upcoming > li').count()).toBeLessThanOrEqual(1);
    await expect(upcomingSection.getByText(/引っ越し準備 未完了 [0-9]+件/)).toBeVisible();
    await upcomingSection.getByRole('button',{name:'引っ越し準備チェックリストを開く',exact:true}).click();
    const consolidated=page.getByRole('region',{name:'引っ越し準備チェックリスト'});
    await expect(consolidated.getByLabel('準備項目を検索')).toHaveValue('');
    await expect(consolidated.getByLabel('準備の種類',{exact:true})).toHaveValue('');
    await expect(consolidated.getByLabel('準備の時期')).toHaveValue('');
    await expect(consolidated.getByLabel('準備の場所')).toHaveValue('');
    await expect(consolidated.getByLabel('準備の期限')).toHaveValue('');
    await consolidated.getByLabel('準備の期限').selectOption('unset');
    await consolidated.getByLabel('準備の場所').selectOption('unset');
    await expect(consolidated.getByLabel('準備の場所')).toHaveValue('unset');
    await consolidated.getByRole('button',{name:'絞り込みをリセット',exact:true}).click();
    await expect(consolidated.getByLabel('準備の場所')).toHaveValue('');
    await expect(consolidated.getByLabel('準備の期限')).toHaveValue('');
    await consolidated.getByText('種類別の詳細管理',{exact:true}).click();
    await consolidated.getByRole('button',{name:'手続きを管理',exact:true}).click();
    // Ordinary navigation preserves the user's saved sort. An explicit reset restores the deadline list.
    await expect(page.getByLabel('並び順')).toHaveValue('title');
    await page.getByRole('button',{name:'初期表示（未完了）に戻す',exact:true}).click();
    await expect(page.getByRole('searchbox')).toHaveValue('');
    await expect(page.getByLabel('分類',{exact:true})).toHaveValue('');
    await expect(page.getByLabel('状態',{exact:true})).toHaveValue('open');
    await expect(page.getByLabel('並び順')).toHaveValue('due');
    await expect(page.locator('.record-list')).toBeVisible();
    await page.getByLabel('状態',{exact:true}).selectOption('done');
    await page.getByRole('button',{name:'初期表示（未完了）に戻す',exact:true}).click();
    await expect(page.getByLabel('状態',{exact:true})).toHaveValue('open');
    await choose(page,'ホーム');
    await upcomingSection.getByRole('button',{name:'引っ越し準備チェックリストを開く',exact:true}).click();
    await consolidated.getByText('種類別の詳細管理',{exact:true}).click();
    await consolidated.getByRole('button',{name:'配送を管理',exact:true}).click();
    await expect(page.getByLabel('状態',{exact:true})).toHaveValue('open');
    await expect(page.getByLabel('並び順')).toHaveValue('due');
    await expect(page.getByRole('searchbox')).toHaveValue('');
    await page.getByLabel('状態',{exact:true}).selectOption('done');
    await page.getByRole('button',{name:'初期表示（未受取）に戻す',exact:true}).click();
    await expect(page.getByLabel('状態',{exact:true})).toHaveValue('open');
    await choose(page,'買い物');
    await expect(page.getByLabel('状態',{exact:true})).toHaveValue('buy');
    await page.getByRole('searchbox').fill('一致しない購入品');
    await choose(page,'採寸');
    await page.getByRole('searchbox').fill('一致しない採寸');
    await page.getByLabel('状態',{exact:true}).selectOption('open');
    for(const [name,filter] of [['所有・購入済み','owned'],['手続き完了','done'],['採寸確認済み','done']]){
      await choose(page,'ホーム');
      const card=page.locator('.progress-card').filter({hasText:name});
      const label=await card.getAttribute('aria-label');
      const counts=label.split(' 件')[0].split(' ').slice(1);
      expect(counts).toHaveLength(3);
      await card.click();
      await expect(page.getByRole('searchbox')).toHaveValue('');
      await expect(page.getByLabel('分類',{exact:true})).toHaveValue('');
      await expect(page.getByLabel('状態',{exact:true})).toHaveValue(filter);
      await expect(page.locator('.list-title .muted')).toHaveText(counts[0]===counts[2]?'全'+counts[2]+'件':'全'+counts[2]+'件中'+counts[0]+'件表示');
    }
    await choose(page,'買い物');
    await page.getByRole('searchbox').fill('架空');
    await page.getByLabel('分類',{exact:true}).selectOption('家具');
    await page.getByLabel('状態',{exact:true}).selectOption('buy');
    await expect(page.getByRole('navigation',{name:'主な画面'}).getByRole('button',{name:'手続き',exact:true})).toHaveCount(0);
    await expect(page.getByRole('navigation',{name:'主な画面'}).getByRole('button',{name:'生活情報',exact:true})).toBeVisible();
    await page.getByRole('button',{name:'詳細表示にする',exact:true}).click();
    await expect(page.locator('article.record-detailed').first()).toBeVisible();
    await choose(page,'生活情報');
    await choose(page,'買い物');
    await expect(page.getByRole('button',{name:'コンパクト表示にする',exact:true})).toBeVisible();
    await page.getByRole('button',{name:'コンパクト表示にする',exact:true}).click();
    await expect(page.locator('article.record-compact').first()).toBeVisible();
    await page.getByRole('button',{name:'絞り込みを解除'}).click();
    await expect(page.getByRole('searchbox')).toHaveValue('');
    await expect(page.getByLabel('分類',{exact:true})).toHaveValue('');
    await expect(page.getByLabel('状態',{exact:true})).toHaveValue('');
    await choose(page,'ホーム');
    await page.getByRole('button',{name:'未注文 74 件'}).click();
    await expect(page.getByLabel('状態',{exact:true})).toHaveValue('buy');
    await expect(page.getByLabel('並び順')).toHaveValue('amount');
    await page.getByLabel('状態',{exact:true}).selectOption('');
    await page.getByRole('searchbox').fill('一致しない架空の検索条件');
    await page.getByRole('button', { name: '買い物に追加' }).click();
    await dialog.getByLabel('商品名').fill('追加の照明');
    await dialog.getByText('採寸と商品寸法を照合',{exact:true}).click();
    const dimension=dialog.getByLabel('幅に対応する採寸');
    await dimension.selectOption({index:1});
    await dialog.getByLabel('幅の商品寸法').fill('95');
    await dialog.getByLabel('幅に必要な追加余裕（cm）').fill('2');
    await expect(dialog.getByText('寸法上の余裕 30 mm',{exact:false})).toBeVisible();
    await dialog.getByLabel('幅に必要な追加余裕（cm）').fill('6');
    await expect(dialog.getByText('寸法不足 10 mm',{exact:false})).toBeVisible();
    const size=dialog.getByLabel('幅の商品寸法',{exact:true});
    const unit=dialog.getByLabel('幅の入力単位');
    await unit.selectOption('mm');
    await expect(size).toHaveValue('');
    await expect(dialog.getByText('寸法不足 10 mm',{exact:false})).toBeHidden();
    await size.fill('960');
    await dialog.getByLabel('幅に必要な追加余裕（mm）').fill('0');
    await expect(dialog.getByText('寸法上の余裕 40 mm',{exact:false})).toBeVisible();
    await unit.selectOption('cm');
    await expect(size).toHaveValue('95');
    await expect(dialog.getByLabel('幅に必要な追加余裕（cm）')).toHaveValue('6');
    await expect(dialog.getByText('寸法不足 10 mm',{exact:false})).toBeVisible();
    await unit.selectOption('mm');
    await expect(size).toHaveValue('960');
    await expect(dialog.getByLabel('幅に必要な追加余裕（mm）')).toHaveValue('0');
    await expect(dialog.getByLabel('奥行きの商品寸法',{exact:true})).toHaveValue('');
    await dialog.getByText('採寸と商品寸法を照合',{exact:true}).click();
    const priceBlock=dialog.locator('.purchase-price-block');
    await expect(priceBlock.getByRole('heading',{name:'予算・支払額'})).toBeVisible();
    await expect(priceBlock.getByLabel('仮予算（品目合計・円）')).toBeVisible();
    await expect(priceBlock.getByLabel('実額（品目合計・円）')).toBeVisible();
    await dialog.locator('summary').filter({hasText:'詳細設定'}).click();
    for(const label of ['今回の購入に含める','ほしい物候補','所有している','完了'])await expect(dialog.getByRole('group',{name:'購入対象・確認状況'}).getByLabel(label,{exact:true})).toBeVisible();
    await page.setViewportSize({width:320,height:700});
    expect(await dialog.locator('.purchase-price-block .purchase-field-pair').evaluate(el=>getComputedStyle(el).gridTemplateColumns.split(' ').length)).toBe(1);
    expect(await dialog.evaluate(el=>el.scrollWidth<=el.clientWidth+1)).toBe(true);
    await page.setViewportSize({width:390,height:844});
    expect(await dialog.locator('.purchase-price-block .purchase-field-pair').evaluate(el=>getComputedStyle(el).gridTemplateColumns.split(' ').length)).toBe(2);
    await expect(dialog.getByLabel('仮予算（品目合計・円）')).toBeVisible();
    await expect(dialog.getByLabel('実額（品目合計・円）')).toBeVisible();
    await expect(dialog.getByLabel('候補・型番',{exact:true})).toBeHidden();
    await expect(dialog.getByLabel('購入者',{exact:true})).toBeHidden();
    await dialog.getByText('商品・店舗・購入候補',{exact:true}).click();
    await dialog.getByLabel('候補・型番',{exact:true}).fill('明るさ未定／機能は後で判断');
    await dialog.getByLabel('店舗を選ぶ').selectOption('ニトリ');
    await dialog.getByLabel('店舗名を入力').fill('架空店舗');
    await dialog.getByText('商品・店舗・購入候補',{exact:true}).click();
    await expect(dialog.getByLabel('店舗名を入力')).toBeHidden();
    await dialog.getByLabel('仮予算（品目合計・円）').fill('5000');
    await dialog.getByLabel('実額（品目合計・円）').fill('0');
    await dialog.getByRole('button', { name: '保存', exact: true }).click();
    await expect(dialog).toHaveCount(0);
    await expect(page.getByRole('searchbox')).toHaveValue('一致しない架空の検索条件');
    const savedItem=page.getByRole('region',{name:'品目の登録結果'});
    await expect(savedItem.getByRole('status')).toContainText('「追加の照明」を共有ノートに登録しました');
    await expect(page.getByRole('button',{name:'追加の照明',exact:true})).toHaveCount(0);
    await savedItem.getByRole('button',{name:'登録した品目を編集'}).click();
    await expect(dialog.getByLabel('商品名')).toHaveValue('追加の照明');
    await dialog.getByRole('button',{name:'閉じる',exact:true}).click();
    await expect(dialog).toHaveCount(0);
    await expect(page.getByRole('searchbox')).toHaveValue('一致しない架空の検索条件');
    await page.getByRole('searchbox').fill('追加');
    await page.getByLabel('分類', { exact: true }).selectOption('');
    await expect(page.getByRole('button', { name: '追加の照明', exact: true })).toBeVisible();
    await expect(page.getByRole('link',{name:'価格.comで比較',exact:true})).toHaveAttribute('href','https://search.kakaku.com/'+encodeURIComponent('追加の照明')+'/');

    await choose(partner, '買い物');
    await partner.getByRole('searchbox').fill('追加');
    for (const member of [page, partner]) await member.getByRole('button', { name: '追加の照明', exact: true }).click();
    const partnerDialog = partner.getByRole('dialog');
    // A no-op save from the other device must not invalidate this open editor.
    await partnerDialog.getByRole('button', { name: '保存', exact: true }).click();
    await expect(partnerDialog).toHaveCount(0);
    await dialog.getByRole('textbox', { name: 'メモ', exact: true }).fill('変更なし保存の後も反映できる');
    await dialog.getByRole('button', { name: '保存', exact: true }).click();
    await expect(dialog).toHaveCount(0);
    await partner.getByRole('searchbox').fill('変更なし保存の後も反映できる');
    await expect(partner.getByRole('button', { name: '追加の照明', exact: true })).toBeVisible();
    await partner.getByRole('searchbox').fill('追加');
    await partner.getByRole('button', { name: '追加の照明', exact: true }).click();
    await expect(partnerDialog.getByRole('textbox', { name: 'メモ', exact: true })).toHaveValue('変更なし保存の後も反映できる');
    await page.getByRole('button', { name: '追加の照明', exact: true }).click();
    await partnerDialog.getByRole('textbox', { name: 'メモ', exact: true }).fill('共有相手が先に保存');
    await partnerDialog.getByRole('button', { name: '保存', exact: true }).click();
    await expect(partnerDialog).toHaveCount(0);
    await dialog.getByRole('textbox', { name: 'メモ', exact: true }).fill('残しておく下書き');
    await expect(dialog.getByRole('alert')).toContainText('別の編集が先に保存');
    await expect(dialog.getByRole('button', { name: '保存', exact: true })).toBeDisabled();
    await expect(dialog.getByRole('textbox', { name: 'メモ', exact: true })).toHaveValue('残しておく下書き');
    await dialog.getByRole('button', { name: '閉じる', exact: true }).click();
    await dialog.getByRole('button', { name: '編集に戻る', exact: true }).click();
    await expect(dialog.getByRole('textbox', { name: 'メモ', exact: true })).toHaveValue('残しておく下書き');
    await dialog.getByRole('button', { name: '閉じる', exact: true }).click();
    await dialog.getByRole('button', { name: '破棄して閉じる', exact: true }).click();
    await expect(dialog).toHaveCount(0);

    await page.getByRole('button', { name: '追加の照明を編集', exact: true }).click();
    await expect(dialog.getByLabel('店舗名を入力')).toHaveValue('架空店舗');
    await expect(dialog.getByLabel('店舗名を入力')).toBeHidden();
    await dialog.getByText('スクリーンショットから読み取る',{exact:true}).click();
    await dialog.getByLabel('認識テキスト（手入力・貼り付けも可）').fill('未反映の架空情報');
    const discardOcr=dialog.getByRole('button',{name:'未反映の認識テキストを破棄'});
    await expect(dialog.getByRole('button',{name:'保存',exact:true})).toBeDisabled();
    page.once('dialog',prompt=>prompt.dismiss());
    await discardOcr.click();
    await expect(dialog.getByLabel('認識テキスト（手入力・貼り付けも可）')).toHaveValue('未反映の架空情報');
    page.once('dialog',prompt=>prompt.accept());
    await discardOcr.click();
    await expect(dialog.getByRole('button',{name:'保存',exact:true})).toBeEnabled();
    await expect(dialog.getByLabel('実額（品目合計・円）')).toHaveValue('0');
    await dialog.getByLabel('認識テキスト（手入力・貼り付けも可）').fill('19,.990。');
    await expect(dialog.getByLabel('商品に反映する価格（原本を確認）').locator('option')).toHaveText(['価格は未確認のまま','19,990円（推定）']);
    await dialog.getByLabel('商品に反映する価格（原本を確認）').selectOption('19990');
    await expect(dialog.getByLabel('金額の反映先')).toBeVisible();
    await expect(dialog.getByRole('button',{name:'購入候補へ取り込む'})).toBeDisabled();
    await dialog.getByLabel('認識テキスト（手入力・貼り付けも可）').fill('型番: 架空型番A\nメーカー: 架空メーカー\n税込価格: 10000円');
    await expect(dialog.getByRole('button',{name:'保存',exact:true})).toBeDisabled();
    await dialog.getByRole('button',{name:'購入候補へ取り込む'}).click();
    await expect(dialog.getByLabel('商品名・型番',{exact:true})).toBeVisible();
    await expect(dialog.getByRole('button',{name:'保存',exact:true})).toBeEnabled();
    await expect(dialog.getByLabel('商品名・型番',{exact:true})).toHaveValue('架空型番A');
    await expect(dialog.getByLabel('メーカー',{exact:true})).toHaveValue('架空メーカー');
    await expect(dialog.getByLabel('商品代（税込・必要数量分）')).toHaveValue('10000');
    await expect(dialog.getByLabel('実額（品目合計・円）')).toHaveValue('0');
    await dialog.getByLabel('送料', {exact:true}).fill('500');
    await dialog.getByLabel('設置・その他手数料').fill('0');
    await dialog.getByLabel('値引き', {exact:true}).fill('100');
    await dialog.getByLabel('獲得予定ポイント（円相当）',{exact:true}).fill('400');
    await dialog.getByRole('button',{name:'＋ 購入候補を追加'}).click();
    await dialog.getByText('商品・店舗・購入候補（候補2件）',{exact:true}).click();
    await expect(dialog.getByLabel('商品名・型番',{exact:true}).last()).toBeHidden();
    await dialog.getByRole('button', { name: '保存', exact: true }).click();
    await expect(dialog.getByLabel('商品名・型番',{exact:true}).last()).toBeVisible();
    await dialog.getByRole('button',{name:'この候補を削除'}).last().click();
    await dialog.getByRole('button', { name: '保存', exact: true }).click();
    await expect(dialog).toHaveCount(0);
    await expect(partner.locator('.offer-summary .offer-card')).toHaveCount(0);
    await partner.getByText('購入候補を比較（1件）').click();
    await expect(partner.locator('.offer-summary .offer-card')).toHaveCount(1);
    await expect(partner.getByText('架空型番A', {exact:false})).toBeVisible();
    await expect(partner.getByText('支払見込：￥10,400', {exact:false})).toBeVisible();
    await expect(partner.getByText('ポイント考慮の参考額：￥10,000',{exact:true})).toBeVisible();
    await expect(partner.locator('.offer-summary').getByRole('link',{name:'価格.comで比較'})).toHaveAttribute('href','https://search.kakaku.com/'+encodeURIComponent('架空メーカー 架空型番A')+'/');
    await partner.getByText('購入候補を比較（1件）').click();
    await expect(partner.locator('.offer-summary .offer-card')).toHaveCount(0);
    await choose(partner,'その他');
    await partner.getByRole('button',{name:'アプリ改善要望',exact:true}).click();
    await partner.getByRole('button',{name:'改善要望を追加'}).click();
    await partnerDialog.getByLabel('要望のタイトル').fill('架空の改善要望');
    await partnerDialog.getByLabel('改善したい内容').fill('ボタンを見やすくする');
    await partnerDialog.getByRole('button',{name:'保存',exact:true}).click();
    await expect(partnerDialog).toHaveCount(0);
    await choose(page,'その他');
    await page.getByRole('button',{name:'アプリ改善要望',exact:true}).click();
    await expect(page.getByText('架空の改善要望',{exact:true})).toBeVisible();
    await page.getByRole('button',{name:'対応済みにする'}).click();
    await expect(page.getByText('「架空の改善要望」を対応済みにしました。',{exact:true})).toBeVisible();
    await expect(partner.getByText('対応済み（1件）',{exact:true})).toBeVisible();
    await expect(partner.getByText('「架空の改善要望」を対応済みにしました。',{exact:true})).toHaveCount(0);
    await page.getByRole('button',{name:'直前の変更を元に戻す',exact:true}).click();
    await expect(page.getByText('「架空の改善要望」を未対応にしました。',{exact:true})).toBeVisible();
    await expect(partner.getByText('未対応 1件',{exact:true})).toBeVisible();
    await page.getByRole('button',{name:'対応済みにする'}).click();
    await expect(partner.getByText('対応済み（1件）',{exact:true})).toBeVisible();
    const completedFeedback=partner.locator('.completed-feedback');
    await expect(completedFeedback.locator('article')).toHaveCount(0);
    await expect(partner.getByText('架空の改善要望',{exact:true})).toHaveCount(0);
    await partner.getByText('対応済み（1件）',{exact:true}).click();
    await expect(completedFeedback.locator('article')).toHaveCount(1);
    await expect(partner.getByText('対応済み・最終編集：共有相手',{exact:true})).toBeVisible();
    await partner.getByText('対応済み（1件）',{exact:true}).click();
    await expect(completedFeedback.locator('article')).toHaveCount(0);
    await partner.getByText('対応済み（1件）',{exact:true}).click();
    await expect(completedFeedback.getByRole('button',{name:'未対応に戻す',exact:true})).toBeVisible();
    await expect(page.getByRole('button',{name:'直前の変更を元に戻す',exact:true})).toBeEnabled();
    await completedFeedback.getByRole('button',{name:'編集',exact:true}).click();
    await partnerDialog.getByLabel('対応メモ',{exact:true}).fill('共有相手の架空の対応メモ');
    await partnerDialog.getByRole('button',{name:'保存',exact:true}).click();
    await expect(partnerDialog).toHaveCount(0);
    await expect(page.getByRole('button',{name:'直前の変更を元に戻す',exact:true})).toHaveCount(0);
    await expect(page.getByText('その後、項目が更新されたため、取り消しはできません。現在の一覧を確認してください。',{exact:true})).toBeVisible();
    await page.getByText('対応済み（1件）',{exact:true}).click();
    await expect(page.getByText('対応メモ：共有相手の架空の対応メモ',{exact:true})).toBeVisible();
    await page.getByRole('button',{name:'通知を閉じる',exact:true}).click();
    await expect(page.locator('.feedback-result')).toHaveCount(0);
    // Both clients must share the same calendar day throughout the chore assertions.
    // CI can cross midnight JST between creating, recording and observing completion.
    const choreTestTime=new Date();
    await Promise.all([page.clock.setFixedTime(choreTestTime),partner.clock.setFixedTime(choreTestTime)]);
    await choose(page,'家事');
    await page.getByRole('button',{name:'＋ 家事を追加',exact:true}).click();
    await dialog.getByLabel('家事名').fill('架空の定期家事');
    await dialog.getByRole('button',{name:'保存',exact:true}).click();
    await expect(dialog).toHaveCount(0);
    await expect(page.getByTestId('chore-action-notice')).toContainText('「架空の定期家事」を追加しました。次回予定：');
    // Verify the legacy completion shortcut still retains its filter on ordinary
    // navigation, before the new daily-mode test deliberately reloads the app.
    await choose(page,'手続き');
    await expect(page.getByLabel('状態',{exact:true})).toHaveValue('done');
    // Use the existing authenticated two-member fixture and actual stored chore.
    await settings(page);
    await page.getByRole('button',{name:'新しいホームを使う',exact:true}).click();
    await page.getByRole('button',{name:'ホームと暮らしを分ける（標準）',exact:true}).click();
    const dailySwitch=page.getByRole('button',{name:'標準ホームにする',exact:true});
    await page.evaluate(uid=>{
      const original=Storage.prototype.setItem;
      window.restoreDailyStorage=()=>{Storage.prototype.setItem=original;delete window.restoreDailyStorage};
      Storage.prototype.setItem=function(key,value){
        if(key==='newlife-daily-home-v1:'+uid)throw new DOMException('full','QuotaExceededError');
        return original.call(this,key,value);
      };
    },firstUid);
    try{
      await dailySwitch.click();
      await expect(page.getByText('端末に保存できませんでした。画面は変更していません。',{exact:true})).toBeVisible();
      await expect(dailySwitch).toBeVisible();
    }finally{await page.evaluate(()=>window.restoreDailyStorage?.())}
    const legacyHomePrefs=await page.evaluate(uid=>localStorage.getItem('newlife-portal-layout-v1:'+uid),firstUid);
    await dailySwitch.click();
    const legacyHomeSettings=page.getByText('前のホームの表示・並び順を変更',{exact:true});
    await expect(legacyHomeSettings).toHaveCount(0);
    await expect(page.getByText('ホームの表示・並び順を変更',{exact:true})).toHaveCount(0);
    await expect(page.getByText('暮らしの近道はホームの「編集」から変更できます。',{exact:true})).toBeVisible();
    expect(await page.evaluate(uid=>localStorage.getItem('newlife-portal-layout-v1:'+uid),firstUid)).toBe(legacyHomePrefs);
    // Simulate an older customized living device that has never chosen a grouped layout.
    await page.evaluate(uid=>localStorage.removeItem('newlife-living-grouped-v1:'+uid),firstUid);
    // Reload the explicitly chosen mode with comparison flags present but no demo=1.
    await page.evaluate(query=>history.replaceState(null,'',location.pathname+query),comparisonQuery+'&daily-ai=directory&daily-palette=layered');
    await page.reload();await synced(page,'compact-daily-home-reload');
    await choose(page,'ホーム');
    const daily=page.locator('.daily-home-live');
    await expect(daily).toBeVisible();
    await expect(daily).toHaveAttribute('data-daily-palette','sage');
    await expect(daily.getByRole('region',{name:'天気・服装'})).toBeVisible();
    await expect(daily.getByRole('region',{name:'運行情報'})).toContainText('未取得');
    await expect(daily.getByText('実際の天気は未取得（表示例）')).toHaveCount(0);
    await expect(daily.getByRole('button',{name:'AIに相談する',exact:true})).toHaveCount(0);
    await expect(page.locator('.review-demo-banner')).toHaveCount(0);
    await page.evaluate(()=>history.replaceState(null,'',location.pathname));
    await expect(daily.getByText('（架空例）',{exact:true})).toHaveCount(0);
    await expect(daily.getByLabel('入居日',{exact:true})).not.toContainText('（未確定）');
    await expect(daily.locator('.daily-chore-attention')).toContainText('家事・今日／超過 1件');
    // All records in this test are generated fixtures in the local emulator.
    const initialViewport=page.viewportSize(),initialDark=await page.locator('html').getAttribute('data-review-theme')==='dark';
    const ensureDailyTheme=async(dark)=>{
      if((await page.locator('html').getAttribute('data-review-theme')==='dark')===dark)return;
      await settings(page);
      await page.getByRole('button',{name:dark?'ダークモードにする':'ライトモードにする',exact:true}).click();
      await choose(page,'ホーム');
      await expect(daily).toBeVisible();
    };
    for(const dark of [false,true]){
      await ensureDailyTheme(dark);
      for(const [width,height] of [[320,568],[390,844]]){
        await page.setViewportSize({width,height});
        await page.evaluate(()=>window.scrollTo(0,0));
        const layout=await daily.evaluate(el=>({bottom:el.getBoundingClientRect().bottom,navTop:document.querySelector('nav[aria-label="主な画面"]').getBoundingClientRect().top,overflow:document.documentElement.scrollWidth>innerWidth+1}));
        expect(layout.overflow).toBe(false);
        expect(layout.bottom).toBeLessThanOrEqual(layout.navTop+1);
        await page.screenshot({path:'test-results/ui-review/portal-compact-live-daily-'+width+'-'+(dark?'dark':'light')+'.png',animations:'disabled'});
      }
    }
    if(initialViewport)await page.setViewportSize(initialViewport);
    await ensureDailyTheme(initialDark);
    const standardNav=page.getByRole('navigation',{name:'主な画面'});
    await expect(standardNav.getByRole('button')).toHaveCount(4);
    for(const [index,label] of ['ホーム','暮らし','ToDo','記録'].entries())await expect(standardNav.getByRole('button').nth(index)).toHaveAccessibleName(label);
    const dailyTotalBefore=await daily.getByRole('button',{name:/^未完了 [0-9]+件$/}).getAttribute('aria-label');
    for(const prefix of ['未完了','うち今日・期限超過','うち今後の期限付き','うち期限なし・未確定']){
      const button=daily.getByRole('button',{name:new RegExp('^'+prefix+' [0-9]+件')});
      const count=Number((await button.getAttribute('aria-label')).match(/([0-9]+)件/)[1]);
      await button.click();
      await expect(page.getByRole('heading',{name:'ToDoリスト '+count+'件',exact:true})).toBeVisible();
      await expect(page.getByRole('button',{name:/架空の定期家事/})).toHaveCount(0);
      await choose(page,'ホーム');
    }
    await choose(page,'暮らし');
    const oldLiving=await page.evaluate(uid=>localStorage.getItem('newlife-living-layout-v1:'+uid),firstUid);
    const groupedSwitch=livingMode.getByRole('button',{name:'標準の暮らしの構成にする',exact:true});
    await expect(page.getByRole('button',{name:'従来の暮らしの構成に戻す',exact:true})).toHaveCount(0);
    await expect(page.getByText('現在：暮らしの統合構成（標準）',{exact:true})).toHaveCount(0);
    const grouped=page.getByRole('region',{name:'暮らしのメニュー'});
    // Earlier in this test the user explicitly hid every legacy tile, then
    // disabled customization. The grouped opt-in must preserve that choice.
    expect(JSON.parse(oldLiving).visible).toEqual([]);
    await expect(grouped.locator('.portal-tile')).toHaveCount(0);
    await grouped.getByRole('button',{name:/すべての機能を見る/}).click();
    await expect(grouped.getByRole('button',{name:/^ライフイベント/})).toBeVisible();
    await expect(grouped.getByRole('button',{name:/^健康/})).toBeVisible();
    await expect(grouped.getByRole('link',{name:/^献立/})).toHaveCount(0);
    await grouped.getByRole('button',{name:'表示・並び順を編集',exact:true}).click();
    await grouped.getByRole('button',{name:'暮らしの初期表示に戻す',exact:true}).click();
    await grouped.getByRole('button',{name:'初期化する',exact:true}).click();
    await grouped.getByRole('button',{name:'編集を閉じる',exact:true}).click();
    await expect(grouped.getByRole('button',{name:/^ライフイベント/})).toBeVisible();
    await expect(grouped.getByRole('button',{name:/^子育て/})).toHaveCount(0);
    await expect(grouped.getByRole('link',{name:/^献立/})).toHaveCount(0);
    await expect(grouped.getByRole('button',{name:/^健康/})).toHaveCount(0);
    await expect(grouped.getByRole('button',{name:/^旅行/})).toHaveCount(0);
    await expect(grouped.getByRole('button',{name:/^学習/})).toHaveCount(0);
    await expect(grouped.getByRole('button',{name:/^保険・契約・保証/})).toContainText('保険・契約・保証');
    // Default visible grouped tiles: measure the whole directory and its menu.
    // All screenshots are synthetic emulator fixtures and match the artifact allowlist.
    const groupedViewport=page.viewportSize(),groupedDark=await page.locator('html').getAttribute('data-review-theme')==='dark';
    const measureLiving=()=>grouped.evaluate(el=>{
      const root=el.closest('.standard-living-directory'),hint=root.querySelector('.living-search-hint');
      const tiles=[...el.querySelectorAll('.portal-tile')],rects=tiles.map(t=>t.getBoundingClientRect());
      const controls=[...el.querySelectorAll('.living-compact-controls button')].map(t=>t.getBoundingClientRect());
      const navTop=document.querySelector('nav[aria-label="主な画面"]').getBoundingClientRect().top;
      const bottom=el.getBoundingClientRect().bottom,directoryBottom=root.getBoundingClientRect().bottom;
      return {tiles:tiles.length,columns:getComputedStyle(el.querySelector('.portal-grid')).gridTemplateColumns.split(' ').length,
        smallest:Math.min(...rects.map(r=>Math.min(r.width,r.height))),firstTileTop:Math.min(...rects.map(r=>r.top)),lastTileBottom:Math.max(...rects.map(r=>r.bottom)),
        controlCount:controls.length,controlSmallest:Math.min(...controls.map(r=>Math.min(r.width,r.height))),controlRows:new Set(controls.map(r=>Math.round(r.top))).size,
        bottom,directoryBottom,hintHeight:hint.getBoundingClientRect().height,hintBottom:hint.getBoundingClientRect().bottom,
        navTop,menuOverrun:bottom-navTop,directoryOverrun:directoryBottom-navTop,
        overflow:document.documentElement.scrollWidth>innerWidth+1};
    });
    const livingHint=page.getByText('記録のみ検索・非表示は全機能から',{exact:true});
    for(const dark of [false,true]){
      await ensureDailyTheme(dark);await choose(page,'暮らし');
      await expect(grouped).toBeVisible();
      await expect(livingHint).toBeVisible();
      for(const [width,height] of [[320,568],[390,844]]){
        await page.setViewportSize({width,height});await page.evaluate(()=>window.scrollTo(0,0));
        const measured=await measureLiving();
        console.log('LIVING_COMPACT_HEIGHT',width,dark?'dark':'light',measured);
        expect(measured.tiles).toBeGreaterThan(0);expect(measured.columns).toBe(3);
        expect(measured.hintHeight).toBeGreaterThan(0);expect(measured.smallest).toBeGreaterThanOrEqual(44);
        expect(measured.controlCount).toBe(2);expect(measured.controlSmallest).toBeGreaterThanOrEqual(44);expect(measured.controlRows).toBe(1);
        expect(measured.overflow).toBe(false);
        if(width===390)expect(measured.bottom).toBeLessThanOrEqual(measured.navTop+1);
        await page.screenshot({path:'test-results/ui-review/portal-compact-living-grid-'+width+'-'+(dark?'dark':'light')+'.png',animations:'disabled'});
      }
    }
    // Text enlargement: measure both widths and themes, allowing wrapping/scroll.
    for(const dark of [false,true]){
      await ensureDailyTheme(dark);await choose(page,'暮らし');
      for(const [width,height] of [[320,568],[390,844]]){
        await page.setViewportSize({width,height});
        const font=await page.evaluate(()=>{
          const style=document.documentElement.style,before=parseFloat(getComputedStyle(document.documentElement).fontSize);
          const saved={value:style.getPropertyValue('font-size'),priority:style.getPropertyPriority('font-size'),before};
          style.setProperty('font-size',before*1.5+'px','important');window.scrollTo(0,0);return saved;
        });
        try{
          const large=await measureLiving();
          console.log('LIVING_COMPACT_LARGE_TEXT',width,dark?'dark':'light',large);
          expect(await page.evaluate(()=>parseFloat(getComputedStyle(document.documentElement).fontSize))).toBeGreaterThan(font.before);
          expect(large.tiles).toBeGreaterThan(0);expect(large.smallest).toBeGreaterThanOrEqual(44);expect(large.overflow).toBe(false);
          expect(large.controlCount).toBe(2);expect(large.controlSmallest).toBeGreaterThanOrEqual(44);
          await expect(livingHint).toBeVisible();
          await page.screenshot({path:'test-results/ui-review/portal-compact-living-grid-'+width+'-'+(dark?'dark':'light')+'-large-text.png',animations:'disabled'});
        }finally{await page.evaluate(saved=>{const style=document.documentElement.style;if(saved.value)style.setProperty('font-size',saved.value,saved.priority);else style.removeProperty('font-size')},font)}
      }
    }
    if(groupedViewport)await page.setViewportSize(groupedViewport);
    await ensureDailyTheme(groupedDark);await choose(page,'暮らし');
    // The normal trial opens explicit contract deadlines, not inferred memo prices.
    await grouped.getByRole('button',{name:/^保険・契約/}).click();
    const contracts=page.getByRole('dialog',{name:'保険・契約・保証',exact:true});
    await expect(contracts).toBeVisible();
    await expect(contracts).toContainText('期限・更新日はここで管理します。');
    await expect(contracts).toContainText('保険料などの定期支払いは家計簿の固定費へ。補償額・契約条件とは別です。');
    await expect(contracts).toContainText('PDF原本の保管・構造化要約は未対応です');
    await expect(contracts.getByRole('article')).toHaveCount(0);
    await expect(contracts.getByRole('button',{name:'生活メモ（契約・設備）を見る ›',exact:true})).toBeVisible();
    await contracts.getByRole('button',{name:'保険・契約・保証を追加 ›',exact:true}).click();
    const contractEditor=page.getByRole('dialog',{name:'保険・契約・保証を追加',exact:true});
    await contractEditor.getByLabel('項目名',{exact:true}).fill('架空の通信契約テスト');
    await expect(contractEditor.getByLabel('契約の種類')).toBeVisible();
    await expect(contractEditor.getByLabel('契約の種類')).toHaveValue('');
    await expect(contractEditor.getByLabel('支払額（円）',{exact:true})).toBeVisible();
    await expect(contractEditor.getByText('架空デモ：保存しても本番データには反映されず、再読み込みで初期化されます。')).toHaveCount(0);
    await contractEditor.getByLabel('契約の種類').selectOption('contract');
    await contractEditor.getByLabel('契約満了日').fill('2028-03-31');
    await contractEditor.getByLabel('解約申出期限').fill('2028-04-01');
    await expect(contractEditor.getByRole('alert').filter({hasText:'解約申出期限は満了日以前に設定してください。'})).toBeVisible();
    await contractEditor.getByRole('button',{name:'保存',exact:true}).click();
    await expect(contractEditor).toBeVisible();
    await expect(contractEditor.getByLabel('契約満了日')).toHaveValue('2028-03-31');
    await contractEditor.getByLabel('解約申出期限').fill('2028-02-29');
    await contractEditor.getByRole('button',{name:'保存',exact:true}).click();
    await expect(contractEditor).toHaveCount(0);
    await grouped.getByRole('button',{name:/^保険・契約/}).click();
    await expect(contracts.getByRole('article')).toHaveCount(2);
    await expect(contracts.getByRole('article').first()).toContainText('解約申出期限');
    await expect(contracts.getByRole('article').last()).toContainText('契約満了日');
    await contracts.getByRole('button',{name:'保証',exact:true}).click();
    await expect(contracts.getByRole('article')).toHaveCount(0);
    await contracts.getByRole('button',{name:'閉じる',exact:true}).click();
    await expect(grouped.getByRole('button',{name:/^保険・契約/})).toBeFocused();
    const housing=grouped.getByRole('button',{name:/^住まい/});
    await housing.click();
    const housingDialog=page.getByRole('dialog',{name:'住まい',exact:true});
    const measurementViewer=page.getByRole('dialog',{name:'採寸結果',exact:true});
    const measurementTitle=page.getByRole('button',{name:measurementForReading,exact:true});
    const openMeasurement=async()=>{
      await housingDialog.getByRole('button',{name:/^採寸結果を見る/}).click();
      await page.getByRole('searchbox').fill(measurementForReading);
      await expect(measurementTitle).toHaveCount(1);
      await measurementTitle.click();
      await expect(measurementViewer).toBeVisible();
    };
    await openMeasurement();
    await expect(measurementViewer.getByText('100 cm',{exact:true})).toBeVisible();
    await expect(measurementViewer.getByRole('button',{name:'編集する',exact:true})).toBeEnabled();
    // Use the real app and other signed-in emulator member; no demo or mock write.
    await choose(partner,'採寸');
    const previousPartnerMeasurementStatus=await partner.getByLabel('状態',{exact:true}).inputValue();
    const previousPartnerMeasurementSearch=await partner.getByRole('searchbox').inputValue();
    await partner.getByLabel('状態',{exact:true}).selectOption('done');
    await partner.getByRole('searchbox').fill(measurementForReading);
    await partner.getByRole('button',{name:measurementForReading+'を編集',exact:true}).click();
    await expect(partnerDialog.getByLabel('採寸結果',{exact:true})).toHaveValue('100');
    await partnerDialog.getByLabel('採寸結果',{exact:true}).fill('103');
    await partnerDialog.getByRole('button',{name:'保存',exact:true}).click();
    await expect(partnerDialog).toHaveCount(0);
    await partner.getByLabel('状態',{exact:true}).selectOption(previousPartnerMeasurementStatus);
    await partner.getByRole('searchbox').fill(previousPartnerMeasurementSearch);
    await expect(measurementViewer.getByRole('alert')).toContainText('別の端末で更新されました');
    await expect(measurementViewer.getByRole('button',{name:'編集する',exact:true})).toBeDisabled();
    await expect(measurementViewer.getByText('100 cm',{exact:true})).toBeVisible();
    await measurementViewer.getByRole('button',{name:'閉じる',exact:true}).click();
    await expect(measurementTitle).toBeFocused();
    await measurementTitle.click();
    await expect(measurementViewer.getByText('103 cm',{exact:true})).toBeVisible();
    await expect(measurementViewer.getByRole('button',{name:'編集する',exact:true})).toBeEnabled();
    await measurementViewer.getByRole('button',{name:'閉じる',exact:true}).click();
    await page.getByRole('button',{name:/住まいに戻る/}).click();
    await housingDialog.getByRole('button',{name:/引っ越し準備の完了項目を見る/}).click();
    const completedPreparation=page.getByRole('region',{name:'引っ越し準備チェックリスト'});
    await expect(completedPreparation).toBeVisible();
    await expect(completedPreparation.getByRole('button',{name:'完了・確認済み',exact:true})).toHaveAttribute('aria-pressed','true');
    await expect(completedPreparation.getByRole('button',{name:'残りの準備',exact:true})).toHaveAttribute('aria-pressed','false');
    await choose(page,'暮らし');
    await grouped.getByRole('button',{name:/^ライフイベント/}).click();
    const life=page.getByRole('dialog',{name:'ライフイベント（準備中）'});
    await expect(life.getByText(/専用分類は未接続/)).toBeVisible();
    await life.getByRole('button',{name:'ToDoを開く ›',exact:true}).click();
    await expect(page.getByRole('heading',{name:/ToDoリスト/})).toBeVisible();
    await choose(page,'暮らし');
    await expect(grouped.getByRole('button',{name:/^ほしい物/})).toHaveCount(0);
    await grouped.getByRole('button',{name:'表示・並び順を編集',exact:true}).click();
    await grouped.getByRole('checkbox',{name:'ライフイベント',exact:true}).uncheck();
    await grouped.getByRole('button',{name:'編集を閉じる',exact:true}).click();
    await expect(grouped.getByRole('button',{name:/^ライフイベント/})).toHaveCount(0);
    await page.reload();await synced(page,'grouped-living-reload');
    await choose(page,'暮らし');
    await expect(grouped.getByRole('button',{name:/^ライフイベント/})).toHaveCount(0);
    await grouped.getByRole('button',{name:/すべての機能を見る/}).click();
    await expect(grouped.getByRole('button',{name:/^ライフイベント/})).toBeVisible();
    await housing.click();
    await openMeasurement();
    // Reuse the existing offline cycle: the actual app receives the browser's
    // offline event. The standard demo passes online=true and cannot test this.
    await context.setOffline(true);
    try{
      await expect(page.getByText('オフライン',{exact:true})).toBeVisible();
      await expect(measurementViewer.getByRole('status')).toContainText('現在は閲覧のみ可能です');
      await expect(measurementViewer.getByRole('button',{name:'編集する',exact:true})).toBeDisabled();
      await expect(measurementViewer.getByText('103 cm',{exact:true})).toBeVisible();
      await measurementViewer.getByRole('button',{name:'閉じる',exact:true}).click();
      await expect(measurementTitle).toBeFocused();
      await settings(page);
      // Device-local display mode is usable even without Firestore write access.
      const restore=livingMode.getByRole('button',{name:'従来の暮らしの構成に戻す',exact:true});
      await expect(restore).toBeEnabled();
      // Capture only the settings card in this synthetic emulator test (no account header or records).
      await livingMode.screenshot({path:'test-results/ui-review/portal-compact-living-mode-offline-before.png',animations:'disabled'});
      await restore.click();
      await livingMode.screenshot({path:'test-results/ui-review/portal-compact-living-mode-offline-after.png',animations:'disabled'});
      await expect(groupedSwitch).toBeEnabled();await choose(page,'暮らし');
      await expect(page.getByRole('region',{name:'すべての機能',exact:true})).toBeVisible();
      await expect(grouped).toHaveCount(0);
    }finally{await context.setOffline(false)}
    await synced(page,'living-mode-reconnect');await settings(page);
    await expect(groupedSwitch).toBeVisible();
    expect(await page.evaluate(uid=>localStorage.getItem('newlife-living-layout-v1:'+uid),firstUid)).toBe(oldLiving);
    expect(await partner.evaluate(uid=>localStorage.getItem('newlife-living-grouped-v1:'+uid),secondUid)).toBeNull();
    await groupedSwitch.click();await choose(page,'暮らし');
    await expect(grouped.getByRole('button',{name:/^ライフイベント/})).toHaveCount(0);
    if(!await housing.count())await grouped.getByRole('button',{name:/すべての機能を見る/}).click();
    await housing.click();
    await openMeasurement();
    await expect(measurementViewer.getByText('103 cm',{exact:true})).toBeVisible();
    await expect(measurementViewer.getByRole('button',{name:'編集する',exact:true})).toBeEnabled();
    await measurementViewer.getByRole('button',{name:'閉じる',exact:true}).click();
    await settings(page);await livingMode.getByRole('button',{name:'従来の暮らしの構成に戻す',exact:true}).click();await choose(page,'暮らし');
    // The normal daily-home choice shares only spacing; the comparison flag remains isolated.
    await expect(page.locator('main.compact-screens-live')).toBeVisible();
    await expect(page.locator('main.compact-screens-demo')).toHaveCount(0);
    await choose(page,'ToDo');
    const quick=page.getByRole('form',{name:'ToDoの直接追加'});
    await expect(quick).toBeVisible();
    const beforeDensityViewport=page.viewportSize();
    for(const [width,height] of [[320,568],[390,844]]){
      await page.setViewportSize({width,height});
      const sizes=await quick.evaluate(el=>({input:el.querySelector('input').getBoundingClientRect().height,button:el.querySelector('button').getBoundingClientRect().height,overflow:document.documentElement.scrollWidth>innerWidth+1}));
      expect(sizes.input).toBeGreaterThanOrEqual(44);
      expect(sizes.button).toBeGreaterThanOrEqual(44);
      expect(sizes.overflow).toBe(false);
    }
    if(beforeDensityViewport)await page.setViewportSize(beforeDensityViewport);
    // Shared purpose management is explicit; legacy tasks stay unclassified until edited.
    await page.getByRole('button',{name:'全件',exact:true}).click();
    const allHeading=await page.getByRole('heading',{name:/^ToDoリスト \d+件$/}).innerText();
    const catalogButton=page.getByRole('button',{name:'目的の大分類を管理（0件）'});
    const filters=page.locator('.compact-filter-details');
    await expect(catalogButton).not.toBeVisible();
    await expect(filters).not.toHaveAttribute('open','');
    const todoRows=page.locator('.todo-state-row .concept-line');
    await expect(todoRows.first()).toBeVisible();
    for(const [width,height] of [[320,568],[390,844]]){
      await page.setViewportSize({width,height});
      const sizes=await todoRows.first().evaluate(el=>({firstRowTop:el.getBoundingClientRect().top+scrollY,headingTop:document.querySelector('main h2').getBoundingClientRect().top+scrollY,overflow:document.documentElement.scrollWidth>innerWidth+1}));
      console.log('TODO_STANDARD_FIRST_ROW',width,sizes);
      expect(sizes.overflow).toBe(false);
    }
    if(beforeDensityViewport)await page.setViewportSize(beforeDensityViewport);
    const completedLink=page.getByRole('button',{name:/^完了済みを見る/});
    expect(await completedLink.evaluate(el=>Boolean(el.compareDocumentPosition(document.querySelector('.todo-state-row .concept-line'))&Node.DOCUMENT_POSITION_PRECEDING))).toBe(true);
    await filters.locator('summary').click();
    await catalogButton.click();
    const purposeDialog=page.getByRole('dialog',{name:'目的の大分類を管理'});
    await purposeDialog.getByLabel('新しい大分類').fill('架空の引っ越し分類');
    await purposeDialog.getByRole('button',{name:'保存する',exact:true}).click();
    await expect(purposeDialog).toHaveCount(0);
    const purposeFilter=page.getByLabel('大分類で絞り込む');
    await expect(purposeFilter).toBeVisible();
    await expect(page.getByRole('heading',{name:allHeading,exact:true})).toBeVisible();
    const taskLink=page.locator('.todo-state-row .concept-line').filter({hasText:'架空の手続き'}).first();
    await taskLink.click();
    const purposeEditor=page.getByRole('dialog',{name:'項目を編集'});
    await purposeEditor.getByLabel('大分類（目的）').selectOption({label:'架空の引っ越し分類'});
    await purposeEditor.getByRole('button',{name:'保存',exact:true}).click();
    await expect(purposeEditor).toHaveCount(0);
    await purposeFilter.selectOption({label:'架空の引っ越し分類（1件）'});
    await expect(page.getByRole('heading',{name:'ToDoリスト 1件',exact:true})).toBeVisible();
    await expect(filters).not.toHaveAttribute('open','');
    await expect(filters.locator('summary')).toBeFocused();
    await expect(page.locator('.todo-active-filters')).toHaveText('絞り込み中：架空の引っ越し分類');
    await filters.locator('summary').click();
    await page.getByRole('button',{name:'目的の大分類を管理（1件）'}).click();
    await purposeDialog.getByLabel('分類 1 の名称').fill('架空の新居準備');
    await purposeDialog.getByRole('button',{name:'保存する',exact:true}).click();
    await expect(purposeDialog).toHaveCount(0);
    await expect(purposeFilter.locator('option:checked')).toHaveText('架空の新居準備（1件）');
    await expect(page.locator('.todo-active-filters')).toHaveText('絞り込み中：架空の新居準備');
    await page.getByRole('button',{name:'全件',exact:true}).click();
    await expect(page.locator('.todo-active-filters')).toHaveCount(0);
    await expect(page.getByRole('heading',{name:allHeading,exact:true})).toBeVisible();
    await choose(page,'ホーム');
    await expect(page.locator('main.compact-screens-live')).toHaveCount(0);
    await choose(page,'暮らし');
    const dailyAi=page.getByRole('region',{name:'AIに相談する'});
    await expect(dailyAi).toBeVisible();
    await dailyAi.locator('summary').first().click();
    await expect(dailyAi.getByLabel('相談目的')).toBeVisible();
    await choose(page,'ホーム');
    await daily.locator('.daily-chore-attention').click();
    await expect(page.getByLabel('表示する家事')).toHaveValue('due');
    await expect(page.getByRole('heading',{name:'架空の定期家事',exact:true})).toBeVisible();
    expect(await page.evaluate(uid=>localStorage.getItem('newlife-daily-home-v1:'+uid),firstUid)).toBe('daily');
    expect(await partner.evaluate(uid=>localStorage.getItem('newlife-daily-home-v1:'+uid),secondUid)).toBeNull();
    // Keep the daily mode active while the second member records completion.
    // The first member's all-filter must not hide the newly completed chore.
    await page.getByLabel('表示する家事').selectOption('all');
    await choose(partner,'ホーム');
    await expect(partner.getByText('期限超過 0 件 ／ 今日が期限 1 件',{exact:true})).toBeVisible();
    await expect(partner.getByRole('button',{name:/架空の定期家事/})).toBeVisible();
    await partner.getByRole('button',{name:'定期家事を開く'}).click();
    await partner.getByRole('group',{name:'家事の簡単絞り込み'}).getByRole('button',{name:/今日・期限超過/}).click();
    await expect(partner.getByLabel('表示する家事')).toHaveValue('due');
    await expect(partner.getByRole('heading',{name:'架空の定期家事'})).toBeVisible();
    await partner.getByRole('button',{name:'今日の完了を記録'}).click();
    await expect(page.getByText('完了履歴（1件）',{exact:true})).toBeVisible();
    await expect(page.getByRole('button',{name:'今日は完了済み'})).toBeDisabled();
    await expect(partner.getByText('期限超過・今日に合う家事はありません（すべて1件）。',{exact:true})).toBeVisible();
    await expect(partner.getByRole('button',{name:'すべての家事を見る（1件）',exact:true})).toBeVisible();
    await expect(partner.getByLabel('表示する家事')).toHaveValue('due');
    await choose(page,'ホーム');
    await expect(daily.locator('.daily-chore-attention')).toHaveCount(0);
    await expect(daily.getByRole('button',{name:/^未完了 [0-9]+件$/})).toHaveAttribute('aria-label',dailyTotalBefore);
    await settings(page);
    await page.getByRole('button',{name:'前のホームに戻す',exact:true}).click();
    await expect(page.getByText('ホームの表示・並び順を変更',{exact:true})).toBeVisible();
    await expect(page.getByText('前のホームの表示・並び順を変更',{exact:true})).toHaveCount(0);
    await choose(page,'ホーム');
    await expect(page.locator('.daily-home-live')).toHaveCount(0);
    expect(await page.evaluate(uid=>localStorage.getItem('newlife-daily-home-v1:'+uid),firstUid)).toBe('standard');
    await settings(page);
    await page.getByRole('button',{name:'従来の画面に戻す',exact:true}).click();
    await choose(page,'ホーム');
    await expect(page.getByText('期限超過 0 件 ／ 今日が期限 0 件',{exact:true})).toBeVisible();
    // Reload resets in-memory listViews by design. Reapply the same real home
    // shortcut, not a storage injection, before the existing long navigation regression.
    await page.locator('.progress-card').filter({hasText:'手続き完了'}).click();
    await expect(page.getByLabel('状態',{exact:true})).toHaveValue('done');
    await choose(page,'ホーム');
    await page.getByRole('button',{name:'定期家事を開く'}).click();
    await page.getByText('消耗品の残量確認を追加',{exact:true}).click();
    await page.getByRole('button',{name:'自由に消耗品を追加'}).click();
    await expect(dialog.getByLabel('分類',{exact:true})).toHaveValue('消耗品');
    await dialog.getByLabel('家事名').fill('架空の柔軟剤');
    await dialog.getByRole('button',{name:'保存',exact:true}).click();
    await expect(dialog).toHaveCount(0);
    await expect(page.getByText('架空の柔軟剤',{exact:true}).first()).toBeVisible();
    await page.getByRole('button',{name:'トイレットペーパーの残量確認を追加',exact:true}).click();
    await expect(dialog.getByLabel('分類',{exact:true})).toHaveValue('消耗品');
    await dialog.getByRole('button',{name:'保存',exact:true}).click();
    await expect(dialog).toHaveCount(0);
    await page.locator('article').filter({hasText:'トイレットペーパーの残量確認'}).getByRole('button',{name:'買い足しが必要',exact:true}).click();
    await choose(partner,'ホーム');
    await expect(partner.getByText('買い足しが必要な消耗品 1 件',{exact:true})).toBeVisible();
    await partner.getByRole('button',{name:'定期家事を開く'}).click();
    await expect(partner.getByLabel('表示する家事')).toHaveValue('due');
    await choose(partner,'ホーム');
    await partner.getByRole('button',{name:'トイレットペーパーの残量確認',exact:true}).click();
    await expect(partner.getByLabel('表示する家事')).toHaveValue('restock');
    await expect(partner.getByRole('group',{name:'家事の簡単絞り込み'}).getByRole('button',{name:/買い足し/})).toHaveAttribute('aria-pressed','true');
    await partner.getByRole('button',{name:'買い足しの印を解除',exact:true}).click();
    await expect(partner.getByText('買い足しが必要に合う家事はありません（すべて3件）。',{exact:true})).toBeVisible();
    await expect(partner.getByRole('button',{name:'すべての家事を見る（3件）',exact:true})).toBeVisible();
    await expect(partner.getByLabel('表示する家事')).toHaveValue('restock');
    await choose(page,'買い物');
    await page.getByRole('searchbox').fill('追加');
    await choose(partner,'買い物');
    await page.getByLabel('追加の照明の購入状況').selectOption('注文済み');
    await expect(partner.getByLabel('追加の照明の購入状況')).toHaveValue('注文済み');
    await page.getByRole('button',{name:'追加の照明',exact:true}).click();
    await dialog.getByLabel('分類',{exact:true}).selectOption('__new_category__');
    await dialog.getByLabel('新しい分類名',{exact:true}).fill('家具・家電');
    await dialog.getByLabel('今回の購入に含める').check();
    await dialog.getByLabel('実額（品目合計・円）').fill('5000');
    await dialog.getByRole('button',{name:'保存',exact:true}).click();
    await expect(dialog).toHaveCount(0);
    await page.getByRole('button',{name:'追加の照明',exact:true}).click();
    await dialog.getByText('家計簿に購入情報を渡す',{exact:true}).click();
    await expect(dialog.getByLabel('家計簿用の費目')).toHaveValue('furniture');
    await expect(dialog.getByLabel('家計簿用の実際の支払日')).toHaveValue('');
    await expect(dialog.getByLabel('家計簿用の店舗名')).toHaveValue('架空店舗');
    await dialog.getByLabel('家計簿用の実際の支払日').fill('2026-12-03');
    await dialog.getByRole('button',{name:'閉じる',exact:true}).click();
    await expect(dialog.getByRole('region',{name:'未保存の変更の確認'})).toContainText('未コピー入力');
    await dialog.getByRole('button',{name:'編集に戻る',exact:true}).click();
    await expect(dialog.getByLabel('家計簿用の実際の支払日')).toHaveValue('2026-12-03');
    await dialog.getByRole('button',{name:'保存',exact:true}).click();
    await expect(dialog.getByRole('region',{name:'未保存の変更の確認'})).toContainText('未コピー入力');
    await dialog.getByRole('button',{name:'編集に戻る',exact:true}).click();
    await expect(dialog.getByLabel('家計簿用の実際の支払日')).toHaveValue('2026-12-03');
    await dialog.getByRole('button',{name:'連携用の入力を消去',exact:true}).click();
    await expect(dialog.getByLabel('家計簿用の実際の支払日')).toHaveValue('');
    await dialog.getByLabel('家計簿用の実際の支払日').fill('2026-12-03');
    await dialog.getByLabel('家計簿用の費目').selectOption('daily');
    await dialog.getByLabel(/共通生活費の1回の支払総額/).check();
    await expect(dialog.getByLabel('連携用データ（3行）')).toBeHidden();
    await page.evaluate(()=>Object.defineProperty(navigator,'clipboard',{configurable:true,value:{writeText:async()=>{throw Error('denied')}}}));
    await dialog.getByRole('button',{name:'家計簿連携データをコピー'}).click();
    await expect(dialog.getByLabel('連携用データ（3行）')).toBeVisible();
    await expect(dialog.getByLabel('連携用データ（3行）')).toHaveValue(/"category":"daily"/);
    const ledgerLink=dialog.getByRole('link',{name:'家計簿のレシート受付を開く（別画面）'});
    await expect(ledgerLink).toHaveAttribute('href','https://futarikakeibo-f281b.web.app/#receipt-import');
    await expect(ledgerLink).toHaveAttribute('target','_blank');
    await expect(ledgerLink).toHaveAttribute('rel','noopener noreferrer');
    await dialog.getByLabel('家計簿用の実際の支払日').fill('2026-12-04');
    await expect(dialog.getByRole('button',{name:'家計簿連携データをコピー'})).toHaveCount(0);
    await expect(ledgerLink).toHaveCount(0);
    const confirmHandoff=dialog.getByLabel(/共通生活費の1回の支払総額/);
    const copyHandoff=dialog.getByRole('button',{name:'家計簿連携データをコピー'});
    await confirmHandoff.check();
    await expect(dialog.getByLabel('連携用データ（3行）')).toBeHidden();
    await page.evaluate(()=>{window.handoffWrites=[];Object.defineProperty(navigator,'clipboard',{configurable:true,value:{writeText:text=>new Promise(resolve=>{window.handoffWrites.push(text);window.finishHandoffCopy=resolve})}})});
    await copyHandoff.click();
    await page.waitForFunction(()=>typeof window.finishHandoffCopy==='function');
    await dialog.getByLabel('家計簿用の実際の支払日').fill('2026-12-05');
    await expect(copyHandoff).toHaveCount(0);
    await confirmHandoff.check();
    await expect(copyHandoff).toBeDisabled();
    await expect(ledgerLink).toHaveCount(0);
    await expect(dialog.getByRole('button',{name:'閉じる',exact:true})).toBeDisabled();
    await expect(dialog.getByRole('button',{name:'保存',exact:true})).toBeDisabled();
    expect(await page.evaluate(()=>window.handoffWrites.length)).toBe(1);
    await page.evaluate(async()=>{window.finishHandoffCopy();await Promise.resolve()});
    await expect(copyHandoff).toBeEnabled();
    await expect(dialog.getByText(/コピーしました。家計簿への登録はまだ確認していません/)).toHaveCount(0);
    await page.evaluate(()=>Object.defineProperty(navigator,'clipboard',{configurable:true,value:{writeText:async text=>{window.handoffWrites.push(text)}}}));
    await copyHandoff.click();
    await expect(dialog.getByText(/コピーしました。家計簿への登録はまだ確認していません/)).toBeVisible();
    const writes=await page.evaluate(()=>window.handoffWrites);
    expect(writes).toHaveLength(2);
    expect(writes[0].split('\n')[0]).toBe('2026-12-04');
    expect(writes[1].split('\n')[0]).toBe('2026-12-05');
    expect(JSON.parse(writes[1].split('\n')[2].replace('NewLife purchase v1 ',''))).toMatchObject({date:'2026-12-05',receiptTotal:5000,category:'daily'});
    await expect(dialog.getByRole('button',{name:'連携用の入力を消去',exact:true})).toHaveCount(0);
    await confirmHandoff.uncheck();
    await expect(copyHandoff).toHaveCount(0);
    await expect(dialog.getByText(/コピーしました。家計簿への登録はまだ確認していません/)).toHaveCount(0);
    await dialog.getByLabel('実額（品目合計・円）').fill('0');
    await dialog.getByRole('button',{name:'保存',exact:true}).click();
    await expect(dialog).toHaveCount(0);
    await page.locator('article').filter({ hasText: '追加の照明' }).getByText('詳細・操作',{exact:true}).click();
    await page.locator('article').filter({ hasText: '追加の照明' }).getByRole('button', { name: '削除' }).click();
    await dialog.getByRole('button', { name: 'ゴミ箱へ移動' }).click();
    await expect(partner.getByRole('button', { name: '追加の照明', exact: true })).toHaveCount(0);
    await settings(page);
    await expect(page.getByRole('button', { name: '復元', exact: true })).toHaveCount(0);
    await page.getByRole('button', { name: /ゴミ箱（\d+件）を開く/ }).click();
    await expect(page.getByRole('button', { name: '復元', exact: true })).toBeVisible();
    await expect(page.getByLabel('ゴミ箱の概算容量')).toContainText('KiB');
    await expect(page.getByRole('region',{name:'30日保持の確認'})).toContainText('最終更新から30日以上：0件');
    await expect(page.getByRole('region',{name:'30日保持の確認'})).toContainText('この表示で削除は行いません。');
    await page.getByRole('button', { name: /ゴミ箱（\d+件）を閉じる/ }).click();
    await expect(page.getByRole('button', { name: '復元', exact: true })).toHaveCount(0);
    await page.getByRole('button', { name: /ゴミ箱（\d+件）を開く/ }).click();
    const trashSearch=page.getByRole('searchbox',{name:'ゴミ箱内を検索'});
    await trashSearch.fill('照明');
    let releaseRestore;
    const restoreGate=new Promise(resolve=>{releaseRestore=resolve});
    const restorePattern='**/documents:commit*';
    await page.route(restorePattern,async route=>{
      if(route.request().method()==='POST')await restoreGate;
      await route.continue();
    });
    try{
      const requested=page.waitForRequest(req=>req.method()==='POST'&&req.url().includes('/documents:commit'),{timeout:10000});
      await page.getByRole('button', { name: '復元', exact: true }).click();
      await requested;
      await expect(page.getByRole('button',{name:'ログアウト',exact:true})).toBeDisabled();
      await expect(page.getByRole('button',{name:'入居日・ノート名を編集',exact:true})).toBeDisabled();
      await expect(page.getByRole('navigation',{name:'主な画面'}).getByRole('button').first()).toBeDisabled();
      await expect(page.getByLabel('保存したJSONの形式を確認')).toBeDisabled();
      expect(await page.evaluate(()=>{const e=new Event('beforeunload',{cancelable:true});window.dispatchEvent(e);return e.defaultPrevented})).toBe(true);
    }finally{
      releaseRestore();
      await page.unrouteAll({behavior:'wait'});
    }
    await expect(page.getByText('「追加の照明」を復元しました。',{exact:true})).toBeVisible();
    await expect(page.getByRole('button',{name:'ログアウト',exact:true})).toBeEnabled();
    expect(await page.evaluate(()=>{const e=new Event('beforeunload',{cancelable:true});window.dispatchEvent(e);return e.defaultPrevented})).toBe(false);
    await expect(page.getByRole('button', { name: '復元', exact: true })).toHaveCount(0);
    await expect(partner.getByRole('button', { name: '追加の照明', exact: true })).toBeVisible();
    const saveEvent = page.waitForEvent('download');
    await page.getByRole('button', { name: 'バックアップを保存' }).click();
    const saved = JSON.parse(await readFile(await (await saveEvent).path(), 'utf8'));
    expect(saved.data.items).toHaveLength(75);
    expect(saved.data.meta.floorplanDataUrl).toMatch(/^data:image\/png;base64,/);
    expect(saved.data.legacyRoot.future).toBe(true);
    await page.getByText('バックアップの形式確認（取り込みしない）',{exact:true}).click();
    const backupCheck = page.getByLabel('保存したJSONの形式を確認');
    await backupCheck.setInputFiles({name:'broken.json',mimeType:'application/json',buffer:Buffer.from('broken')});
    await expect(page.getByRole('alert')).toContainText('JSONの書式');
    // Verify a valid but deliberately different copy without applying any import.
    const checkCopy=structuredClone(saved);
    checkCopy.data.items[0].name='復元確認だけの架空名称';
    await backupCheck.setInputFiles({name:'check.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(checkCopy))});
    await expect(page.getByText(/形式確認済み：項目・設定/)).toContainText('共有データは変更していません。');
    await expect(dialog).toHaveCount(0);
    const afterCheck=page.waitForEvent('download');
    await page.getByRole('button',{name:'バックアップを保存'}).click();
    expect(JSON.parse(await readFile(await (await afterCheck).path(),'utf8'))).toEqual(saved);

    // Review one unchanged provisional item; another completed legacy item must stay protected.
    const eligibleItem=saved.data.items.find(item=>item.id==='item/1');
    const protectedItem=saved.data.items.find(item=>item.id==='item/2');
    const next={product:'見直し後の架空候補',store:'',estimatedPrice:12345,offers:[]};
    const proposal={format:'newlife-purchase-review-v1',items:[
      {expected:eligibleItem,next,reason:'変更可能な架空の提案'},
      {expected:protectedItem,next,reason:'保護対象の架空の提案'},
    ],additions:[]};
    await choose(page,'買い物');
    await page.getByText('購入候補・仮予算の見直し',{exact:true}).click();
    await page.getByLabel('購入見直し提案JSON').setInputFiles({name:'review.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(proposal))});
    await expect(dialog).toContainText('1件が更新候補、1件は保護・除外');
    await expect(dialog.getByRole('checkbox').nth(1)).toBeDisabled();
    await expect(dialog.getByRole('button',{name:'選択した提案を反映'})).toBeDisabled();
    await dialog.getByRole('button',{name:'更新可能な既存品目を選択'}).click();
    await expect(dialog.getByRole('button',{name:'選択した提案を反映'})).toBeDisabled();
    const reviewBackup=page.waitForEvent('download');
    await dialog.getByRole('button',{name:/変更前の対象品目をバックアップ/}).click();
    const previous=JSON.parse(await readFile(await (await reviewBackup).path(),'utf8'));
    expect(previous.data.items).toEqual([eligibleItem]);
    let releaseReviewCommit;
    const reviewCommitGate=new Promise(resolve=>{releaseReviewCommit=resolve});
    const reviewCommitPattern='**/documents:commit*';
    await page.route(reviewCommitPattern,async route=>{
      if(route.request().method()==='POST')await reviewCommitGate;
      await route.continue();
    });
    try{
      const requested=page.waitForRequest(req=>req.method()==='POST'&&req.url().includes('/documents:commit'),{timeout:10000});
      await dialog.getByRole('button',{name:'選択した提案を反映'}).click();
      await requested;
      await expect(dialog.getByRole('button',{name:'更新可能な既存品目を選択'})).toBeDisabled();
      await expect(dialog.getByRole('button',{name:'選択解除',exact:true})).toBeDisabled();
      await expect(dialog.getByRole('checkbox').first()).toBeChecked();
      await expect(dialog.getByRole('button',{name:'バックアップ開始済み'})).toBeDisabled();
      await expect(dialog).toContainText('選択 1件');
    }finally{
      releaseReviewCommit();
      await page.unrouteAll({behavior:'wait'});
    }
    await expect(dialog).toHaveCount(0);
    await expect(page.getByText('1件の購入計画を更新しました。')).toBeVisible();
    await partner.getByRole('searchbox').fill('見直し後の架空候補');
    await expect(partner.getByRole('button',{name:'架空の商品',exact:true})).toHaveCount(1);
    const updated=partner.locator('article').filter({hasText:'見直し後の架空候補'});
    await expect(updated).toContainText('12,345');
    await partner.getByRole('searchbox').fill('');

    // Bulk OCR review accepts several record types and never replaces existing fields.
    await choose(page,'ホーム');
    await page.getByRole('button',{name:'画像からまとめて登録',exact:true}).click();
    const bulk=page.getByRole('dialog',{name:'画像からまとめて登録'});
    await bulk.getByLabel('一括認識テキスト（貼り付け可）').fill('未分類の架空案内\n会社名: 架空一括管理会社\nTEL: 03-1111-2222\n備考: 既存メモとして保持\n架空一括ガス窓口 0120-123-456\n営業時間: 9:00-18:00\n商品名: 架空一括冷蔵庫\n型番: BULK-123\n税込価格: 45,000円');
    await bulk.getByRole('button',{name:'候補を抽出する'}).click();
    await expect(bulk.getByRole('heading',{name:'3件の候補（登録可能 3件）'})).toBeVisible();
    await expect(bulk.getByLabel('一括認識テキスト（貼り付け可）')).toBeHidden();
    await expect(bulk.getByRole('button',{name:'候補を抽出する'})).toBeHidden();
    await expect(bulk.getByRole('button',{name:'商品候補を手動追加'})).toBeHidden();
    expect(await bulk.evaluate(dialog=>Boolean(dialog.querySelector('.bulk-candidate').compareDocumentPosition(dialog.querySelector('textarea[maxlength="20000"]'))&Node.DOCUMENT_POSITION_FOLLOWING))).toBe(true);
    await expect(bulk.getByRole('button',{name:'選択した 0 件を登録'})).toBeDisabled();
    // Register one contact first: the corrected and unselected candidates must survive.
    await bulk.locator('.bulk-candidate').filter({hasText:'架空一括ガス窓口'}).getByText('候補を修正・元の文字を確認').click();
    await bulk.locator('.bulk-candidate').filter({hasText:'架空一括ガス窓口'}).getByLabel('受付時間',{exact:true}).fill('9:00-19:00');
    await bulk.getByRole('checkbox',{name:'連絡先：架空一括管理会社',exact:true}).check();
    await bulk.getByRole('button',{name:'選択した 1 件を登録'}).click();
    await expect(bulk.getByText('1件を共有ノートに反映しました。残り2件は候補に保持しました。',{exact:false})).toBeVisible();
    await expect(bulk.getByRole('heading',{name:'2件の候補（登録可能 2件）'})).toBeVisible();
    await expect(bulk.getByText('受付時間：9:00-19:00',{exact:true})).toBeVisible();
    // Mode changes and reanalysis must not silently discard the remaining corrected candidates.
    const target=bulk.getByRole('combobox',{name:/^読み取り対象/});
    const priorMode=await target.inputValue();
    page.once('dialog',prompt=>prompt.dismiss());
    await target.selectOption(priorMode==='items'?'contacts':'items');
    await expect(target).toHaveValue(priorMode);
    await expect(bulk.getByText('受付時間：9:00-19:00',{exact:true})).toBeVisible();
    await bulk.getByText('Webページの文字を貼り付け・認識結果を修正',{exact:true}).click();
    await expect(bulk.getByRole('button',{name:'候補を抽出する'})).toBeDisabled();
    await expect(bulk.getByRole('heading',{name:'2件の候補（登録可能 2件）'})).toBeVisible();
    await expect(bulk.getByText('受付時間：9:00-19:00',{exact:true})).toBeVisible();
    const rawBulk=bulk.getByLabel('一括認識テキスト（貼り付け可）');
    const priorRaw=await rawBulk.inputValue();
    await expect(rawBulk).toHaveJSProperty('readOnly',true);
    page.once('dialog',prompt=>prompt.dismiss());
    await bulk.getByRole('button',{name:'認識全文を破棄して新しい入力を始める'}).click();
    await expect(rawBulk).toHaveValue(priorRaw);
    await expect(bulk.getByText('受付時間：9:00-19:00',{exact:true})).toBeVisible();
    page.once('dialog',prompt=>prompt.dismiss());
    await bulk.getByRole('button',{name:'閉じる'}).click();
    await expect(bulk.getByText('受付時間：9:00-19:00',{exact:true})).toBeVisible();
    await bulk.getByText('別のページの文字を追加',{exact:true}).click();
    const extraBulkText=bulk.getByLabel('追加するページの文字');
    const checkedGas=bulk.getByRole('checkbox',{name:'連絡先：架空一括ガス窓口',exact:true});
    await checkedGas.check();
    await extraBulkText.fill('分類できない架空の案内です');
    await bulk.getByRole('button',{name:'候補に追加する',exact:true}).click();
    await expect(bulk.getByText(/候補を追加できませんでした/)).toBeVisible();
    await expect(checkedGas).toBeChecked();
    await expect(bulk.getByRole('button',{name:'選択した 1 件を登録'})).toBeEnabled();
    await extraBulkText.fill('会社名: 架空追加ページ窓口\nTEL: 03-2222-3333');
    await bulk.getByRole('button',{name:'候補に追加する',exact:true}).click();
    await expect(checkedGas).toBeChecked();
    await expect(bulk.getByRole('checkbox',{name:'連絡先：架空追加ページ窓口',exact:true})).not.toBeChecked();
    await expect(bulk.getByRole('heading',{name:'3件の候補（登録可能 3件）'})).toBeVisible();
    await expect(bulk.getByText('受付時間：9:00-19:00',{exact:true})).toBeVisible();
    await expect(bulk.getByRole('checkbox',{name:'連絡先：架空追加ページ窓口',exact:true})).toBeVisible();
    await expect(extraBulkText).toHaveValue('');
    await bulk.getByRole('button',{name:'登録可能な候補をすべて選択'}).click();
    await bulk.getByRole('button',{name:'選択した 3 件を登録'}).click();
    await expect(bulk.getByText('3件を共有ノートに反映しました。',{exact:false})).toBeVisible();
    await expect(bulk.getByText('自動分類できなかったテキスト（2行）',{exact:true})).toBeVisible();
    await bulk.getByText('自動分類できなかったテキスト（2行）',{exact:true}).click();
    await expect(bulk.locator('pre.bulk-evidence')).toContainText('未分類の架空案内');
    page.once('dialog',prompt=>prompt.dismiss());
    await bulk.getByRole('button',{name:'閉じる'}).click();
    await expect(bulk).toBeVisible();
    page.once('dialog',prompt=>prompt.accept());
    await bulk.getByRole('button',{name:'閉じる'}).click();
    await choose(partner,'その他');
    await partner.getByRole('button',{name:'連絡先',exact:true}).click();
    await expect(partner.getByRole('button',{name:'架空一括管理会社',exact:true})).toHaveCount(1);
    await expect(partner.getByRole('button',{name:'架空一括ガス窓口',exact:true})).toHaveCount(1);
    await expect(partner.getByRole('button',{name:'架空追加ページ窓口',exact:true})).toHaveCount(1);
    await choose(partner,'買い物');
    await partner.getByRole('searchbox').fill('架空一括冷蔵庫');
    await expect(partner.getByRole('button',{name:'架空一括冷蔵庫',exact:true})).toHaveCount(1);
    await partner.getByRole('button',{name:'架空一括冷蔵庫',exact:true}).click();
    await expect(partner.getByRole('dialog').getByLabel('今回の購入に含める')).not.toBeChecked();
    await expect(partner.getByRole('dialog').getByLabel('実額（品目合計・円）')).toHaveValue('');
    await partner.getByRole('dialog').getByRole('button',{name:'閉じる'}).click();
    await partner.getByRole('searchbox').fill('');
    await choose(page,'その他');
    await page.getByRole('button',{name:'連絡先',exact:true}).click();
    await page.getByRole('button',{name:'画像からまとめて登録',exact:true}).click();
    await bulk.getByLabel('一括認識テキスト（貼り付け可）').fill('会社名: 架空一括管理会社\nTEL: 03-1111-2222\n受付時間: 10:00-16:00\n備考: 上書きしない\n会社名: 架空一括ガス窓口\nTEL: 03-9999-8888');
    await bulk.getByRole('button',{name:'候補を抽出する'}).click();
    await expect(bulk.getByRole('heading',{name:'2件の候補（登録可能 2件）'})).toBeVisible();
    await expect(bulk.getByText('現在：0120-123-456',{exact:true})).toBeVisible();
    await expect(bulk.getByText('反映後：03-9999-8888',{exact:true})).toBeVisible();
    await bulk.getByLabel('メモ（住所・メール・FAXなど）を追記',{exact:true}).uncheck();
    await expect(bulk.getByText('保持する入力済み項目：メモ（住所・メール・FAXなど）',{exact:true})).toBeVisible();
    await bulk.getByRole('button',{name:'登録可能な候補をすべて選択'}).click();
    await bulk.getByRole('button',{name:'選択した 2 件を登録'}).click();
    await expect(bulk).toHaveCount(0);
    await expect(page.getByText('2件を共有ノートに反映しました。',{exact:true})).toBeVisible();
    // A manual candidate must not consume the original, unparsed pasted text.
    await page.getByRole('button',{name:'画像からまとめて登録',exact:true}).click();
    await bulk.getByLabel('一括認識テキスト（貼り付け可）').fill('未抽出の架空メモ');
    await bulk.getByText('候補を手動で追加',{exact:true}).click();
    await bulk.getByRole('button',{name:'連絡先候補を手動追加',exact:true}).click();
    const manualCandidate=bulk.locator('.bulk-candidate');
    await manualCandidate.getByText('候補を修正・元の文字を確認',{exact:true}).click();
    await manualCandidate.getByLabel('名前',{exact:true}).fill('架空手動追加窓口');
    await manualCandidate.getByLabel('電話番号',{exact:true}).fill('03-1234-5678');
    await manualCandidate.getByRole('button',{name:'この候補を登録する',exact:true}).click();
    await expect(bulk.getByText('1件を共有ノートに反映しました。',{exact:false})).toBeVisible();
    await bulk.getByText('自動分類できなかったテキスト（1行）',{exact:true}).click();
    await expect(bulk.locator('pre.bulk-evidence')).toContainText('未抽出の架空メモ');
    await bulk.getByRole('button',{name:'残りの未登録内容を破棄して終了',exact:true}).click();
    await expect(bulk).toHaveCount(0);
    await expect(page.getByRole('button',{name:'架空手動追加窓口',exact:true})).toBeVisible();
    // Choosing one price directly from pasted text must retain the other prices.
    await page.getByRole('button',{name:'画像からまとめて登録',exact:true}).click();
    await bulk.getByRole('combobox',{name:/^読み取り対象/}).selectOption('price');
    await bulk.getByLabel('一括認識テキスト（貼り付け可）').fill('12900円\n28900円');
    await bulk.getByRole('button',{name:/^12,900円を使う/}).click();
    const priceDraft=bulk.locator('.bulk-candidate');
    await priceDraft.getByLabel('品目名（新規の場合）',{exact:true}).fill('架空金額保持商品');
    await expect(priceDraft.getByLabel('確認した金額（円）')).toHaveValue('12900');
    await priceDraft.getByRole('button',{name:'この候補を登録する',exact:true}).click();
    await expect(bulk.getByText('1件を共有ノートに反映しました。',{exact:false})).toBeVisible();
    await expect(bulk.getByRole('button',{name:/^28,900円を使う/})).toBeVisible();
    await expect(bulk.getByRole('button',{name:/^12,900円を使う/})).toHaveCount(0);
    await bulk.getByRole('button',{name:'残りの未登録内容を破棄して終了',exact:true}).click();
    await expect(bulk).toHaveCount(0);
    await page.getByRole('button',{name:'架空一括管理会社',exact:true}).click();
    await expect(dialog.getByLabel('受付時間')).toHaveValue('10:00-16:00');
    await expect(dialog.getByLabel('メモ')).toHaveValue('備考:既存メモとして保持');
    await dialog.getByRole('button',{name:'閉じる'}).click();
    await page.getByRole('button',{name:'架空一括ガス窓口',exact:true}).click();
    await expect(dialog.getByLabel('電話番号')).toHaveValue('03-9999-8888');
    await dialog.getByRole('button',{name:'閉じる'}).click();

    await page.getByRole('button',{name:'画像からまとめて登録',exact:true}).click();
    await bulk.getByLabel('一括認識テキスト（貼り付け可）').fill('連絡先名: 架空一括ガス窓口\nTEL: 0120-555-666\n商品名: 架空ライト\n税込価格: 3000円');
    await bulk.getByRole('button',{name:'候補を抽出する',exact:true}).click();
    const syncedContact=bulk.locator('.bulk-candidate').filter({hasText:'連絡先：架空一括ガス窓口'});
    await expect(syncedContact.getByText('現在：03-9999-8888',{exact:true})).toBeVisible();
    await choose(partner,'その他');
    await partner.getByRole('button',{name:'連絡先',exact:true}).click();
    await partner.getByRole('button',{name:'架空一括ガス窓口',exact:true}).click();
    const partnerContact=partner.getByRole('dialog');
    await partnerContact.getByLabel('電話番号',{exact:true}).fill('0120-333-444');
    await partnerContact.getByRole('button',{name:'保存',exact:true}).click();
    await expect(partnerContact).toHaveCount(0);
    const syncWarning=bulk.getByText('同期中に関連情報が更新されました。最新データと照合してください。',{exact:true});
    await expect(syncWarning).toBeVisible();
    const unrelatedItem=bulk.locator('.bulk-candidate').filter({hasText:'購入候補：架空ライト'});
    await unrelatedItem.getByText('候補を修正・元の文字を確認',{exact:true}).click();
    await unrelatedItem.getByLabel('名前',{exact:true}).fill('架空ライトの修正');
    await expect(syncWarning).toBeVisible();
    await unrelatedItem.getByRole('button',{name:'この候補を除外',exact:true}).click();
    await expect(syncWarning).toBeVisible();
    await expect(syncedContact.getByRole('button',{name:'この候補を登録する'})).toBeDisabled();
    await bulk.getByRole('button',{name:'最新データと照合',exact:true}).click();
    await expect(syncedContact.getByText('現在：0120-333-444',{exact:true})).toBeVisible();
    await expect(syncWarning).toHaveCount(0);
    page.once('dialog',prompt=>prompt.accept());
    await bulk.getByRole('button',{name:'閉じる',exact:true}).click();

    await choose(page,'ホーム');
    await page.getByRole('button',{name:'画像からまとめて登録',exact:true}).click();
    await bulk.getByLabel('一括認識テキスト（貼り付け可）').fill('ニトリ\nダイニングテーブル3点セット (OM004-2H)\n商品コード 2110100030659-2110100030543\n19,990円 会員なら90pt\n数量を選択\n受取方法\n送料: 2,750円');
    await bulk.getByRole('button',{name:'候補を抽出する'}).click();
    await expect(bulk.getByRole('heading',{name:'1件の候補（登録可能 1件）'})).toBeVisible();
    await expect(bulk.getByText('分類：家具・家電',{exact:true})).toBeVisible();
    await expect(bulk.getByText('候補価格（円）：19990',{exact:true})).toBeVisible();
    await expect(bulk.getByText('獲得予定ポイント：90',{exact:true})).toBeVisible();
    const destination=bulk.getByLabel('購入候補の登録先');
    await expect(destination).toHaveValue('');
    const option=destination.locator('option').filter({hasText:'架空一括冷蔵庫'});
    await destination.selectOption(await option.getAttribute('value'));
    await expect(bulk.getByText('反映先：架空一括冷蔵庫（購入候補を追加）',{exact:true})).toBeVisible();
    await destination.selectOption('');

    // Mock only OCR text; file selection, decoding, review and save remain real.
    await page.route('**/ocr/tesseract.min.js',route=>route.fulfill({contentType:'application/javascript',body:
      'window.Tesseract={createWorker:async()=>({setParameters:async()=>{},recognize:async(file)=>{if(file.name==="price-with-paste.png")return {data:{text:"35900円"}};if(file.name==="bad.png")throw Error("架空の読取失敗");if(file.name==="unclassified.png")return {data:{text:"架空の説明文だけ"}};return {data:{text:"商品名: ダイニングテーブル3点セット\\n型番: OM004-2H\\n税込価格: 18490円"}}},terminate:async()=>{}})};'
    }));
    const imageBytes=Buffer.from(syntheticJapanesePng,'base64');
    const alreadyReviewed=bulk.locator('.bulk-candidate').first().getByRole('checkbox').first();
    await alreadyReviewed.check();
    await bulk.getByLabel('まとめて読み取る画像').setInputFiles(
      {name:'unclassified.png',mimeType:'image/png',buffer:imageBytes}
    );
    await expect(bulk.getByText(/1枚の読み取り結果を追加しました。1件の候補/)).toBeVisible();
    await expect(alreadyReviewed).toBeChecked();
    await bulk.getByLabel('まとめて読み取る画像').setInputFiles([
      {name:'table.png',mimeType:'image/png',buffer:imageBytes},
      {name:'bad.png',mimeType:'image/png',buffer:imageBytes},
      {name:'unclassified.png',mimeType:'image/png',buffer:imageBytes}
    ]);
    await expect(bulk.getByText('2枚の読み取り結果を追加しました。2件の候補を確認してください。 3枚目は文字を認識しましたが、自動分類できませんでした。認識テキストをご確認ください。',{exact:true})).toBeVisible();
    await expect(bulk.getByRole('alert')).toContainText('2枚目（画像の文字を読み取っています）：架空の読取失敗');
    await expect(bulk.getByRole('heading',{name:'2件の候補（登録可能 2件）'})).toBeVisible();
    await expect(alreadyReviewed).toBeChecked();
    await expect(bulk.locator('.bulk-candidate').nth(1).getByRole('checkbox').first()).not.toBeChecked();
    await expect(bulk.getByText('候補価格（円）：19990',{exact:true})).toBeVisible();
    await expect(bulk.getByText('候補価格（円）：18490',{exact:true})).toBeVisible();
    await bulk.getByRole('button',{name:'登録可能な候補をすべて選択'}).click();
    const discardBatch=bulk.getByRole('button',{name:'再試行待ちの1枚を破棄',exact:true});
    const retryBatch=bulk.getByRole('button',{name:'読み取れなかった1枚を再試行',exact:true});
    await expect(retryBatch).toBeVisible();
    page.once('dialog',prompt=>prompt.dismiss());
    await discardBatch.click();
    await expect(retryBatch).toBeVisible();
    page.once('dialog',prompt=>prompt.accept());
    await discardBatch.click();
    await expect(retryBatch).toHaveCount(0);
    await expect(discardBatch).toHaveCount(0);
    await expect(bulk.getByRole('alert')).toHaveCount(0);
    await expect(bulk.getByText('候補価格（円）：19990',{exact:true})).toBeVisible();
    await expect(bulk.getByText('候補価格（円）：18490',{exact:true})).toBeVisible();
    await expect(alreadyReviewed).toBeChecked();
    await bulk.getByRole('button',{name:'選択した 2 件を登録'}).click();
    await expect(bulk.getByText('1件を共有ノートに反映しました。（2候補をまとめて反映）',{exact:false})).toBeVisible();
    page.once('dialog',prompt=>prompt.accept());
    await bulk.getByRole('button',{name:'閉じる'}).click();
    await page.getByRole('button',{name:'画像からまとめて登録',exact:true}).click();
    // Adding an image before extracting pasted prices must not make a saved amount reappear.
    await bulk.getByRole('combobox',{name:/^読み取り対象/}).selectOption('price');
    await bulk.getByLabel('一括認識テキスト（貼り付け可）').fill('12900円\n28900円');
    await bulk.getByLabel('まとめて読み取る画像').setInputFiles(
      {name:'price-with-paste.png',mimeType:'image/png',buffer:imageBytes}
    );
    await expect(bulk.getByRole('button',{name:/^35,900円を使う/})).toBeVisible();
    await bulk.getByRole('button',{name:/^12,900円を使う/}).click();
    await bulk.getByLabel('品目名（新規の場合）').fill('架空の画像併用テスト品目');
    await bulk.getByRole('button',{name:'この候補を登録する',exact:true}).click();
    await expect(bulk.getByText('1件を共有ノートに反映しました。',{exact:false})).toBeVisible();
    await expect(bulk.getByRole('button',{name:/^12,900円を使う/})).toHaveCount(0);
    await expect(bulk.getByRole('button',{name:/^28,900円を使う/})).toBeVisible();
    await expect(bulk.getByRole('button',{name:/^35,900円を使う/})).toBeVisible();
    await bulk.getByRole('button',{name:'残りの未登録内容を破棄して終了',exact:true}).click();
    await expect(bulk).toHaveCount(0);
    await page.unroute('**/ocr/tesseract.min.js');
    await page.getByRole('button',{name:'画像からまとめて登録',exact:true}).click();
    // Optional OCR: mock only the separately distributed SDK entry.
    let paddleRequests=0;
    await page.route('**/paddle-ocr/v5/engine.js',route=>{
      paddleRequests++;
      return route.fulfill({contentType:'application/javascript',body:`
        window.paddleCalls=[];
        export async function createEngine(){
          window.paddleCalls.push('create');
          return {initialize:async()=>window.paddleCalls.push('init'),
            predict:async file=>{
              window.paddleCalls.push(file.name);
              const chair=file.name==='chair.png';
              return [{items:[{text:chair?'商品名: 架空高精度チェア':'商品名: 架空高精度テーブル'},{text:chair?'税込価格: 8990円':'税込価格: 19990円'}]}];
            },
            dispose:async()=>window.paddleCalls.push('dispose')};
        }
      `});
    });
    await expect(bulk.getByLabel('読み取り方式')).toHaveValue('standard');
    await bulk.getByLabel('読み取り方式').selectOption('paddle');
    expect(paddleRequests).toBe(0);
    await bulk.getByLabel('まとめて読み取る画像').setInputFiles([
      {name:'table.png',mimeType:'image/png',buffer:imageBytes},
      {name:'chair.png',mimeType:'image/png',buffer:imageBytes}
    ]);
    await expect(bulk.getByText('2枚の読み取り結果を追加しました。2件の候補を確認してください。',{exact:true})).toBeVisible();
    await expect(bulk.getByText('候補価格（円）：19990',{exact:true})).toBeVisible();
    await expect(bulk.getByText('候補価格（円）：8990',{exact:true})).toBeVisible();
    await expect.poll(()=>page.evaluate(()=>window.paddleCalls)).toEqual(['create','init','table.png','chair.png','dispose']);
    expect(paddleRequests).toBe(1);
    await page.unroute('**/paddle-ocr/v5/engine.js');
    page.once('dialog',prompt=>prompt.accept());
    await bulk.getByRole('button',{name:'閉じる'}).click();
    await page.getByRole('button',{name:'画像からまとめて登録',exact:true}).click();
    await bulk.getByLabel('一括認識テキスト（貼り付け可）').fill('商品名: 架空の食卓セット\n型番: OM004-2H\n販売店: ニトリ\n商品コード: 2110100030659-2110100030543\n税込価格: 20990円');
    await bulk.getByRole('button',{name:'候補を抽出する'}).click();
    await expect(bulk.getByText('商品コードが一致する別名の品目があります。登録先を選択してください。',{exact:true})).toBeVisible();
    const codeTarget=bulk.getByLabel('購入候補の登録先');
    const matched=codeTarget.locator('option').filter({hasText:'商品コード一致'});
    await expect(matched).toHaveCount(1);
    await codeTarget.selectOption(await matched.getAttribute('value'));
    await expect(bulk.getByRole('heading',{name:'1件の候補（登録可能 1件）'})).toBeVisible();
    page.once('dialog',prompt=>prompt.accept());


    await bulk.getByRole('button',{name:'閉じる'}).click();
    await page.getByRole('button',{name:'画像からまとめて登録',exact:true}).click();
    await bulk.getByLabel('一括認識テキスト（貼り付け可）').fill('18.490\n8,990円\n送料 2,750円');
    await bulk.getByRole('button',{name:'候補を抽出する'}).click();
    await expect(bulk.getByRole('button',{name:'18,490円を使う（数字から推定）'})).toBeVisible();
    await expect(bulk.getByRole('button',{name:'2,750円を使う'})).toHaveCount(0);
    await bulk.getByRole('button',{name:'18,490円を使う（数字から推定）'}).click();
    await expect(bulk.getByRole('heading',{name:'1件の候補（登録可能 0件）'})).toBeVisible();
    await expect(bulk.getByLabel('確認した金額（円）',{exact:true})).toHaveValue('18490');
    const priceTarget=bulk.getByLabel('購入候補の登録先');
    await priceTarget.selectOption(await priceTarget.locator('option').filter({hasText:'架空一括冷蔵庫'}).getAttribute('value'));
    await expect(bulk.getByRole('heading',{name:'1件の候補（登録可能 1件）'})).toBeVisible();
    await expect(bulk.getByRole('button',{name:'選択した 0 件を登録'})).toBeDisabled();
    page.once('dialog',prompt=>prompt.accept());
    await bulk.getByRole('combobox',{name:/^読み取り対象/}).selectOption('price');
    await expect(bulk.getByText('写真アプリで金額部分だけに切り取った画像が適しています。',{exact:false})).toBeVisible();
    await bulk.getByLabel('一括認識テキスト（貼り付け可）').fill('19990');
    await bulk.getByRole('button',{name:'候補を抽出する'}).click();
    await expect(bulk.getByRole('button',{name:'19,990円を使う（数字から推定）'})).toBeVisible();
    await bulk.getByText('候補を手動で追加',{exact:true}).click();
    await bulk.getByRole('button',{name:'商品候補を手動追加'}).click();
    await bulk.getByText('候補を修正・元の文字を確認',{exact:true}).click();
    await bulk.locator('.bulk-candidate').getByLabel('名前',{exact:true}).fill('架空の食卓候補');
    await bulk.getByLabel('金額を反映する商品').selectOption('0');
    await bulk.getByRole('button',{name:'19,990円を使う（数字から推定）'}).click();
    await expect(bulk.locator('.bulk-candidate')).toHaveCount(1);
    await expect(bulk.getByText('候補価格（円）：19990',{exact:true})).toBeVisible();
    page.once('dialog',prompt=>prompt.accept());
    await bulk.getByRole('button',{name:'閉じる'}).click();
    await page.getByRole('button',{name:'画像からまとめて登録',exact:true}).click();
    await bulk.getByLabel('一括認識テキスト（貼り付け可）').fill('商品名: 架空テーブル\n19,.990。\n商品名: 架空チェア\n税込価格: 8,.990。\n送料 2,750円');
    await bulk.getByRole('button',{name:'候補を抽出する'}).click();
    const tableCard=bulk.locator('.bulk-candidate').filter({hasText:'架空テーブル'});
    const chairCard=bulk.locator('.bulk-candidate').filter({hasText:'架空チェア'});
    await expect(tableCard.getByRole('button',{name:'19,990円をこの商品に使う（推定）'})).toBeVisible();
    await expect(chairCard.getByRole('button',{name:'8,990円をこの商品に使う（推定）'})).toBeVisible();
    await expect(tableCard.getByRole('button',{name:/8,990円をこの商品に使う/})).toHaveCount(0);
    await expect(chairCard.getByRole('button',{name:/2,750円をこの商品に使う/})).toHaveCount(0);
    await tableCard.getByRole('button',{name:'19,990円をこの商品に使う（推定）'}).click();
    await expect(tableCard.getByText('候補価格（円）：19990',{exact:true})).toBeVisible();
    await expect(chairCard.getByLabel('価格を直接入力（円）')).toHaveValue('');
    await chairCard.getByLabel('価格を直接入力（円）').fill('8990');
    await expect(chairCard.getByText('候補価格（円）：8990',{exact:true})).toBeVisible();
    page.once('dialog',prompt=>prompt.accept());
    await bulk.getByRole('button',{name:'閉じる'}).click();
    await choose(page,'手続き');
    await page.getByRole('button',{name:'画像からまとめて登録',exact:true}).click();
    await bulk.getByLabel('一括認識テキスト（貼り付け可）').fill('手続き名: 架空OCR手続き\n期限: 2028年3月5日\n担当: 架空担当\n採寸箇所: 架空OCR設置幅\n場所: 架空台所\n採寸結果: 65cm');
    await bulk.getByRole('button',{name:'候補を抽出する'}).click();
    await expect(bulk.getByRole('heading',{name:'2件の候補（登録可能 2件）'})).toBeVisible();
    await bulk.getByRole('button',{name:'登録可能な候補をすべて選択'}).click();
    await bulk.getByRole('button',{name:'選択した 2 件を登録'}).click();
    await expect(bulk).toHaveCount(0);
    await expect(page.getByText('2件を共有ノートに反映しました。',{exact:true})).toBeVisible();
    await choose(partner,'手続き');
    await partner.getByRole('searchbox').fill('架空OCR手続き');
    await partner.getByRole('button',{name:'架空OCR手続き',exact:true}).click();
    await expect(partner.getByRole('dialog').getByLabel('固定の期限')).toHaveValue('2028-03-05');
    await expect(partner.getByRole('dialog').getByLabel('完了',{exact:true})).not.toBeChecked();
    await partner.getByRole('dialog').getByRole('button',{name:'閉じる'}).click();
    await partner.getByRole('searchbox').fill('');
    await choose(partner,'採寸');
    await partner.getByRole('searchbox').fill('架空OCR設置幅');
    await partner.getByRole('button',{name:'架空OCR設置幅',exact:true}).click();
    await expect(partner.getByRole('dialog').getByLabel('採寸結果')).toHaveValue('65');
    await expect(partner.getByRole('dialog').getByLabel('単位',{exact:true})).toHaveValue('cm');
    await expect(partner.getByRole('dialog').getByLabel('確認済み')).not.toBeChecked();
    await partner.getByRole('dialog').getByRole('button',{name:'閉じる'}).click();
    await partner.getByRole('searchbox').fill('');
    await choose(page,'ホーム');
    await page.getByRole('button',{name:'画像からまとめて登録',exact:true}).click();
    await bulk.getByLabel('一括認識テキスト（貼り付け可）').fill('配送品: 架空OCR配送\n配送日: 2028-03-06\n配送料: 1500円\n生活情報名: 架空OCR生活情報\n詳細: 架空の案内\n金額: 0円');
    await bulk.getByRole('button',{name:'候補を抽出する'}).click();
    await expect(bulk.getByRole('heading',{name:'2件の候補（登録可能 2件）'})).toBeVisible();
    await bulk.getByRole('button',{name:'登録可能な候補をすべて選択'}).click();
    await bulk.getByRole('button',{name:'選択した 2 件を登録'}).click();
    await expect(bulk).toHaveCount(0);
    await expect(page.getByText('2件を共有ノートに反映しました。',{exact:true})).toBeVisible();
    await choose(partner,'配送');
    await partner.getByRole('searchbox').fill('架空OCR配送');
    await partner.getByRole('button',{name:'架空OCR配送',exact:true}).click();
    await expect(partner.getByRole('dialog').getByLabel('日付',{exact:true})).toHaveValue('2028-03-06');
    await expect(partner.getByRole('dialog').getByLabel('配送料（円）')).toHaveValue('1500');
    await expect(partner.getByRole('dialog').getByRole('combobox',{name:/^状況/})).toHaveValue('未定');
    await partner.getByRole('dialog').getByRole('button',{name:'閉じる'}).click();
    await partner.getByRole('searchbox').fill('');
    await choose(partner,'生活情報');
    await partner.getByRole('searchbox').fill('架空OCR生活情報');
    await partner.getByRole('button',{name:'架空OCR生活情報',exact:true}).click();
    await expect(partner.getByRole('dialog').getByRole('textbox',{name:/^詳細/})).toHaveValue('架空の案内');
    await expect(partner.getByRole('dialog').getByRole('spinbutton',{name:'金額（円）'})).toHaveValue('0');
    await partner.getByRole('dialog').getByLabel('固定費の集計区分').selectOption('月額固定費（確定）');
    await partner.getByRole('dialog').getByRole('spinbutton',{name:'金額（円）'}).fill('12345');
    await partner.getByRole('dialog').getByRole('button',{name:'保存',exact:true}).click();
    await expect(partner.getByRole('dialog')).toHaveCount(0);
    await expect(partner.getByLabel('生活固定費の集計')).toContainText('12,345');
    await partner.getByText('分類を編集',{exact:true}).click();
    const categoryNameInput=partner.getByLabel('新しい分類名・統合先');
    const categorySource=partner.getByLabel('現在の分類');
    const categoryAdd=partner.getByRole('button',{name:'分類を追加',exact:true});
    await categoryNameInput.fill('架空新分類');
    // Hold only the emulator commit, not the UI or read path, to exercise a pending save.
    let releaseCategoryCommit;
    const categoryCommitGate=new Promise(resolve=>{releaseCategoryCommit=resolve});
    const commitPattern='**/documents:commit*';
    await partner.route(commitPattern,async route=>{
      if(route.request().method()==='POST')await categoryCommitGate;
      await route.continue();
    });
    try{
      const requested=partner.waitForRequest(req=>req.method()==='POST'&&req.url().includes('/documents:commit'),{timeout:10000});
      await categoryAdd.click();
      await requested;
      await expect(categoryNameInput).toBeDisabled();
      await expect(categorySource).toBeDisabled();
      await expect(categoryAdd).toBeDisabled();
      await expect(categoryNameInput).toHaveValue('架空新分類');
    }finally{
      releaseCategoryCommit();
      // Wait for the route handler to finish before removing interception.
      await partner.unrouteAll({behavior:'wait'});
    }
    await expect(partner.getByLabel('分類',{exact:true})).toContainText('架空新分類');
    await expect(categoryNameInput).toBeEnabled();
    await expect(categoryNameInput).toHaveValue('');
    // Validation failure must leave the attempted name available for correction.
    await categoryNameInput.fill('架空新分類');
    await categoryAdd.click();
    await expect(partner.locator('.category-manager').getByRole('alert')).toContainText('同じ分類名');
    await expect(categoryNameInput).toHaveValue('架空新分類');
    await expect(categoryNameInput).toBeEnabled();
    await categoryNameInput.fill('');
    await partner.getByLabel('現在の分類').selectOption('架空新分類');
    await partner.getByRole('button',{name:'空の分類を削除'}).click();
    await expect(partner.getByLabel('分類',{exact:true})).not.toContainText('架空新分類');
    // An explicit fixed-cost shortcut must reset a stale memo filter and search.
    await partner.getByRole('button',{name:/^生活メモ \d+件$/}).click();
    await expect(partner.locator('.record-list').getByRole('button',{name:'架空OCR生活情報',exact:true})).toHaveCount(0);
    await partner.getByRole('searchbox').fill('存在しない架空メモ');
    await choose(partner,'ホーム');
    await expect(partner.getByLabel('生活固定費の集計')).toContainText('12,345');
    await partner.getByRole('button',{name:'固定費を確認',exact:true}).click();
    await expect(partner.getByRole('button',{name:/^固定費・見積もり \d+件$/})).toHaveAttribute('aria-pressed','true');
    await expect(partner.getByRole('searchbox')).toHaveValue('');
    await expect(partner.getByLabel('生活固定費の集計')).toHaveCount(1);
    await expect(partner.locator('.record-list').getByRole('button',{name:'架空OCR生活情報',exact:true})).toBeVisible();
    // Direct editing from the home breakdown must select the same fixed-cost view.
    await partner.getByRole('button',{name:/^生活メモ \d+件$/}).click();
    await partner.getByRole('searchbox').fill('存在しない架空メモ');
    await choose(partner,'ホーム');
    await partner.getByText('固定費の内訳・年間合計',{exact:true}).click();
    const livingCosts=partner.getByLabel('生活固定費の集計');
    const costDetails=livingCosts.locator('details').filter({hasText:'固定費の内訳・年間合計'});
    const syntheticExpense=livingCosts.getByRole('button',{name:/架空OCR生活情報/});
    await expect(partner.getByText('確定分：年 ￥148,140',{exact:true})).toBeVisible();
    await expect(livingCosts.getByRole('heading',{name:'月ごとに支払う費用'})).toBeVisible();
    await expect(syntheticExpense).toContainText('￥12,345/月');
    await syntheticExpense.click();
    await expect(partner.getByRole('button',{name:/^固定費・見積もり \d+件$/})).toHaveAttribute('aria-pressed','true');
    await expect(partner.getByRole('searchbox')).toHaveValue('');
    await expect(partner.getByRole('dialog').getByLabel('固定費の集計区分')).toHaveValue('月額固定費（確定）');
    await partner.getByRole('dialog').getByLabel('固定費の集計区分').selectOption('年額固定費（確定）');
    await partner.getByRole('dialog').getByRole('button',{name:'保存',exact:true}).click();
    await expect(partner.getByRole('dialog')).toHaveCount(0);
    if(await costDetails.getAttribute('open')===null)await costDetails.locator('summary').click();
    await expect(livingCosts.getByRole('heading',{name:'年ごとに支払う費用'})).toBeVisible();
    await expect(syntheticExpense).toContainText('￥12,345/年');
    await expect(livingCosts.getByText('確定分：年 ￥12,345',{exact:true})).toBeVisible();
    await expect(livingCosts.getByText('￥1,029',{exact:true})).toBeVisible();
    // Editing from the home breakdown has already opened the fixed-cost list.
    const purpose=partner.getByRole('group',{name:'用途',exact:true});
    const placement=partner.getByRole('region',{name:'生活情報の使い分け'});
    await expect(placement).toContainText('契約・保証の期限の正本は「保険・契約・保証」');
    await expect(placement).toContainText('継続する固定費の金額の正本は家計簿');
    await expect(placement).toContainText('ここは参照メモと入居準備の費用見積もりで、期限はここでは管理しません。');
    const costMode=purpose.getByRole('button',{name:/^固定費・見積もり \d+件$/});
    const memoMode=purpose.getByRole('button',{name:/^生活メモ \d+件$/});
    await expect(costMode).toHaveAttribute('aria-pressed','true');
    await expect(livingCosts).toContainText('￥1,029');
    const purposeBox=await purpose.boundingBox();
    const summaryBox=await livingCosts.boundingBox();
    expect(purposeBox.y+purposeBox.height).toBeLessThan(summaryBox.y);
    await memoMode.click();
    await expect(livingCosts).toHaveCount(0);
    await expect(partner.locator('.record-list').getByRole('button',{name:'架空OCR生活情報',exact:true})).toHaveCount(0);
    await partner.getByRole('button',{name:'＋ 生活メモに追加',exact:true}).click();
    await expect(partner.getByRole('dialog').getByLabel('固定費の集計区分')).toHaveValue('集計対象外');
    await partner.getByRole('dialog').getByRole('button',{name:'閉じる',exact:true}).click();
    await costMode.click();
    await partner.getByRole('button',{name:'＋ 固定費の見積もりに追加',exact:true}).click();
    await expect(partner.getByRole('dialog').getByRole('textbox',{name:'分類',exact:true})).toHaveValue('固定費');
    await expect(partner.getByRole('dialog').getByLabel('固定費の集計区分')).toHaveValue('');
    await partner.getByRole('dialog').getByRole('button',{name:'閉じる',exact:true}).click();
    await expect(partner.locator('.record-list').getByRole('button',{name:'架空OCR生活情報',exact:true})).toBeVisible();
    await choose(page,'その他');
    await page.getByRole('button', { name: '間取り', exact: true }).click();
    await expect(page.getByAltText('共有の間取り図')).toBeVisible();
    const originalFloorplan=await page.getByAltText('共有の間取り図').getAttribute('src');
    const delayedImage=await page.evaluate(()=>{
      const canvas=document.createElement('canvas');canvas.width=2;canvas.height=2;
      const ctx=canvas.getContext('2d');ctx.fillStyle='red';ctx.fillRect(0,0,2,2);
      const data=canvas.toDataURL('image/png');
      const read=FileReader.prototype.readAsDataURL;
      FileReader.prototype.readAsDataURL=function(file){
        if(file.name==='delayed-floorplan.png'){
          const onload=this.onload;
          this.onload=event=>{window.releaseFloorplanRead=()=>{onload.call(this,event)}};
        }
        return read.call(this,file);
      };
      const decode=HTMLImageElement.prototype.decode;
      window.delayedFloorplanDecodeCount=0;
      HTMLImageElement.prototype.decode=function(){
        if(this.src===data)window.delayedFloorplanDecodeCount++;
        return decode.call(this);
      };
      return data.split(',')[1];
    });
    await page.getByLabel('間取り画像を追加・差し替え').setInputFiles({name:'delayed-floorplan.png',mimeType:'image/png',buffer:Buffer.from(delayedImage,'base64')});
    await page.waitForFunction(()=>typeof window.releaseFloorplanRead==='function');
    await expect(page.getByText('画像を確認中です。保存開始前に別画面へ移動すると、差し替えを中止します。')).toBeVisible();
    await choose(page,'ホーム');
    const decodeCount=await page.evaluate(async()=>{
      window.releaseFloorplanRead();await Promise.resolve();return window.delayedFloorplanDecodeCount;
    });
    expect(decodeCount).toBe(0);
    await choose(page,'その他');
    await page.getByRole('button',{name:'間取り',exact:true}).click();
    await expect(page.getByAltText('共有の間取り図')).toHaveAttribute('src',originalFloorplan);
    await choose(page,'ホーム');
    await page.evaluate(original=>{
      const decode=HTMLImageElement.prototype.decode;
      HTMLImageElement.prototype.decode=function(){
        if(this.src===original)return Promise.reject(new Error('mock decode failure'));
        return decode.call(this);
      };
    },originalFloorplan);
    await choose(page,'その他');
    await page.getByRole('button',{name:'間取り',exact:true}).click();
    const displayFailure=page.getByText('保存済みの間取り画像を表示できません。',{exact:true});
    await expect(displayFailure).toBeVisible();
    await expect(page.getByText('間取り画像がありません。',{exact:true})).toHaveCount(0);
    await choose(partner,'その他');
    await partner.getByRole('button',{name:'間取り',exact:true}).click();
    await expect(partner.getByAltText('共有の間取り図')).toBeVisible();
    await partner.getByLabel('間取り画像を追加・差し替え').setInputFiles({name:'recovery-floorplan.png',mimeType:'image/png',buffer:Buffer.from(delayedImage,'base64')});
    await expect(page.getByAltText('共有の間取り図')).toHaveAttribute('src','data:image/png;base64,'+delayedImage);
    await expect(displayFailure).toHaveCount(0);
    await choose(page, '手続き');
    // The home completion shortcut intentionally retains its filter on ordinary navigation.
    await expect(page.getByLabel('状態',{exact:true})).toHaveValue('done');
    await page.getByLabel('状態',{exact:true}).selectOption('open');
    await page.getByRole('searchbox').fill('架空の手続き');
    await expect(page.getByText('2028/02/29', { exact: false }).first()).toBeVisible();
    await page.getByRole('button', { name: /を編集$/ }).first().click();
    await expect(dialog.getByRole('heading', { name: '項目を編集' })).toBeVisible();
    await dialog.getByRole('button', { name: '閉じる' }).click();
    await choose(page, '採寸');
    await page.getByLabel('状態',{exact:true}).selectOption('done');
    await page.getByRole('searchbox').fill('架空の採寸');
    await page.getByRole('button', { name: /を編集$/ }).first().click();
    await expect(dialog.getByRole('heading', { name: '項目を編集' })).toBeVisible();
    await dialog.getByRole('button', { name: '閉じる' }).click();
    await choose(page, '手続き');
    await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    // Budget adoption must survive saving and reach both household dashboards.
    await choose(page,'ホーム');
    await choose(partner,'ホーム');
    const budgetValue=member=>member.locator('.budget-total').getByText(/^現在の仮予算 /);
    const readYen=async member=>Number((await budgetValue(member).innerText()).replace(/[^0-9]/g,''));
    const beforeBudget=await readYen(page);
    await page.getByRole('button',{name:'画像からまとめて登録',exact:true}).click();
    await bulk.getByLabel('一括認識テキスト（貼り付け可）').fill('商品名: 架空予算採用品\n税込価格: 19990円\n送料: 2750円');
    await bulk.getByRole('button',{name:'候補を抽出する'}).click();
    await bulk.getByRole('button',{name:'登録可能な候補をすべて選択'}).click();
    await bulk.getByLabel('この候補の金額を仮予算に採用する').check();
    await expect(bulk.getByRole('button',{name:'選択した 1 件を登録'})).toBeEnabled();
    await bulk.getByRole('button',{name:'この候補を登録する',exact:true}).click();
    await expect(bulk).toHaveCount(0);
    await expect(page.getByText('1件を共有ノートに反映しました。',{exact:true})).toBeVisible();
    await expect.poll(()=>readYen(page)).toBe(beforeBudget+22740);
    await expect.poll(()=>readYen(partner)).toBe(beforeBudget+22740);
    await choose(page,'買い物');
    await page.getByRole('searchbox').fill('架空予算採用品');
    await page.getByRole('button',{name:'架空予算採用品',exact:true}).click();
    await expect(dialog.getByLabel('仮予算（品目合計・円）')).toHaveValue('22740');
    await expect(dialog.getByLabel('実額（品目合計・円）')).toHaveValue('');
    await expect(dialog.getByLabel('今回の購入に含める')).toBeChecked();
    await dialog.getByLabel('仮予算（品目合計・円）').fill('');
    await dialog.getByRole('button',{name:'保存',exact:true}).click();
    await expect(dialog).toHaveCount(0);
    await expect(page.locator('.record').filter({has:page.getByRole('button',{name:'架空予算採用品',exact:true})}).locator('.record-amount')).toContainText('未入力');
    await choose(partner,'ホーム');
    await expect(partner.getByText(/実額・仮予算が未入力の購入対象が/)).toBeVisible();
    await expect.poll(()=>readYen(partner)).toBe(beforeBudget);
    await page.getByRole('button',{name:'架空予算採用品',exact:true}).click();
    await expect(dialog.getByLabel('仮予算（品目合計・円）')).toHaveValue('');
    await dialog.getByLabel('仮予算（品目合計・円）').fill('0');
    await dialog.getByRole('button',{name:'保存',exact:true}).click();
    await expect(dialog).toHaveCount(0);
    await expect(page.locator('.record').filter({has:page.getByRole('button',{name:'架空予算採用品',exact:true})}).locator('.record-amount')).toContainText('￥0');
    await page.getByRole('searchbox').fill('');
    await choose(page,'手続き');
    await context.setOffline(true);
    await expect(page.getByText('オフライン', { exact: true })).toBeVisible();
    await expect(page.getByRole('button', { name: '手続きに追加' })).toBeDisabled();
    await context.setOffline(false);
    await synced(page,'online-reconnect');

    const reconnectReloadStarted=performance.now();
    await page.reload();
    const reconnectReloadFinished=performance.now();
    try {
      await synced(page,'reconnect-reload');
      console.log('RECONNECT_RELOAD_EVIDENCE '+JSON.stringify({result:'synced',reloadMs:Math.round(reconnectReloadFinished-reconnectReloadStarted),syncAfterReloadMs:Math.round(performance.now()-reconnectReloadFinished)}));
    } catch(issue) {
      // Keep the existing 5-second success condition. Observe only a bounded
      // synthetic state and whether recovery eventually occurs before reporting failure.
      const state=await page.evaluate(()=>{
        const known=['ログインを確認中…','共有ノートを確認中…','再接続中','オフライン','同期済み','保存中'];
        const statuses=[...document.querySelectorAll('[role="status"]')].map(e=>e.textContent.trim());
        const gate=document.querySelector('main.gate');
        return {online:navigator.onLine,gate:Boolean(gate),navigation:Boolean(document.querySelector('nav.bottom-nav')),statuses:known.filter(s=>statuses.includes(s)),alertCount:document.querySelectorAll('[role="alert"]').length,retryVisible:Boolean(gate&&[...gate.querySelectorAll('button')].some(b=>b.textContent.trim()==='アクセスを再確認'))};
      }).catch(()=>({unavailable:true}));
      const atFailureMs=Math.round(performance.now()-reconnectReloadFinished);
      const recovered=await page.getByText('同期済み',{exact:true}).waitFor({state:'visible',timeout:8000}).then(()=>true).catch(()=>false);
      console.log('RECONNECT_RELOAD_EVIDENCE '+JSON.stringify({result:'failed',reloadMs:Math.round(reconnectReloadFinished-reconnectReloadStarted),atFailureMs,...state,recovered,observationMs:Math.round(performance.now()-reconnectReloadFinished)}));
      throw issue;
    }
    await settings(page);
    // A new login must use the post-logout document, not a transient auth-null view.
    await page.evaluate(()=>{window.__logoutDocumentMarker=true});
    await page.getByRole('button', { name: 'ログアウト' }).click();
    await expect(page.getByRole('button', { name: 'Googleでログイン' })).toBeVisible();
    expect(await page.evaluate(()=>window.__logoutDocumentMarker)).toBeUndefined();
    await signIn(page, 'one', true);
    try {
      await synced(page,'relogin');
    }catch(issue){
      const state=await page.evaluate(()=>{
        const known=['ログインを確認中…','ログアウト中…','ログイン中…','共有ノートを確認中…','再接続中','オフライン','同期済み','保存中'];
        return {online:navigator.onLine,gate:Boolean(document.querySelector('main.gate')),navigation:Boolean(document.querySelector('nav.bottom-nav')),statuses:[...document.querySelectorAll('[role="status"]')].map(e=>e.textContent.trim()).filter(s=>known.includes(s)),login:Boolean([...document.querySelectorAll('button')].find(b=>b.textContent.trim()==='Googleでログイン')),retry:Boolean([...document.querySelectorAll('button')].find(b=>b.textContent.trim()==='アクセスを再確認')),alertCount:document.querySelectorAll('[role="alert"]').length,alertKind:[...document.querySelectorAll('[role="alert"]')].map(e=>{const text=e.textContent;return text.includes('共有ノートへの接続に時間')?'first-snapshot-timeout':text.includes('共有ノートにアクセスできません')?'permission-denied':text.includes('共有データを読み取れません')?'decode-error':text.includes('通信できません')?'unavailable':'other'})};
      }).catch(()=>({unavailable:true}));
      console.log('RELOGIN_EVIDENCE '+JSON.stringify(state));
      throw issue;
    }
    await expect(page.getByText('エミュレーターのノート')).toBeVisible();
  } finally {
    await second.close();
    await guest.close();
  }
});

test('本番ビルドのService Workerは公開アプリシェルだけをキャッシュする', async ({ page, context }) => {
  await page.goto('http://localhost:4174/');
  // ready can resolve while activate's waitUntil is still pending. Inspect only
  // after claim and activation, when the retention metadata must be persisted.
  await expect.poll(() => page.evaluate(() => navigator.serviceWorker.controller?.state==='activated')).toBe(true);
  const keys = await page.evaluate(async () => {
    await navigator.serviceWorker.ready;
    const names = await caches.keys();
    return (await (await caches.open(names.find((name) => name.startsWith('newlife-shell-')))).keys())
      .map((request) => new URL(request.url).pathname);
  });
  expect(keys).toContain('/');
  expect(keys).toContain('/manifest.webmanifest');
  // Exactly one worker-internal retention record is allowed; it is not a public shell resource.
  const retentionPath='/__newlife-retained-shells-v1';
  expect(keys.filter(path=>path===retentionPath)).toHaveLength(1);
  const retained=await page.evaluate(async path=>{
    const name=(await caches.keys()).find(key=>key.startsWith('newlife-shell-'));
    const response=await (await caches.open(name)).match(path);
    return response?.json();
  },retentionPath);
  expect(retained).toEqual([]);
  expect(keys.filter(path=>path!==retentionPath).every((path) => /^\/$|^\/assets\/[\w.-]+\.(js|css)$|^\/manifest\.webmanifest$|^\/icon-\d+\.png$/.test(path))).toBe(true);
  await expect(page.getByText('新しいバージョンを利用できます。',{exact:true})).toHaveCount(0);
  await context.setOffline(true);
  await page.reload();
  await expect(page.getByRole('heading', { name: '新生活ノート' })).toBeVisible();
  const bypass = await page.evaluate(async () => {
    const results = await Promise.allSettled([
      fetch('/__/auth/handler'), fetch('/?private-data=test'), fetch('/private-data.json'), fetch('/__newlife-retained-shells-v1'),
    ]);
    return results.every((result) => result.status === 'rejected');
  });
  expect(bypass).toBe(true);
});

test('端末内OCRが形式情報のない架空PNGを同一オリジンの資材から認識する',async({page})=>{
  test.setTimeout(180_000);
  // Build and OCR asset preparation finish before either web server starts.
  // Both the dev server and the actual built site must serve the pinned worker assets.
  for(const port of [4173,4174]){
    for(const asset of ['tesseract.min.js','worker.min.js','core/tesseract-core-lstm.wasm.js','core/tesseract-core-simd-lstm.wasm.js','lang/jpn.traineddata.gz']){
      const response=await page.request.get(`http://localhost:${port}/ocr/${asset}`);
      expect(response.ok(),`OCR asset ${port}/${asset}`).toBeTruthy();
      expect(response.headers()['content-type']??'').not.toContain('text/html');
      expect((await response.body()).length).toBeGreaterThan(1024);
      await response.dispose();
    }
  }
  await page.goto('/');
  const text=await page.evaluate(async(base64)=>{
    const {recognizeScreenshotImage}=await import('/src/screenshot-ocr.js');
    const bytes=Uint8Array.from(atob(base64),c=>c.charCodeAt(0));
    return recognizeScreenshotImage(new File([bytes],'synthetic-japanese.png',{type:'application/octet-stream'}),new AbortController().signal);
  },syntheticJapanesePng);
  const normalized=text.normalize('NFKC').replace(/\s/g,'');
  expect(normalized).toContain('冷蔵庫');
  expect(normalized.replace(/\D/g,'')).toContain('50000');
  expect(normalized.replace(/\D/g,'')).toContain('0311112222');
});

test('縦長画像のOCR準備とImageBitmap非対応時の画像読込を確認する',async({page})=>{
 await page.route('**/ocr/tesseract.min.js',route=>route.fulfill({contentType:'application/javascript',body:
 'window.Tesseract={createWorker:async()=>({recognize:async(blob)=>{const url=URL.createObjectURL(blob);try{const img=new Image();img.src=url;await img.decode();return {data:{text:img.naturalWidth+"x"+img.naturalHeight}}}finally{URL.revokeObjectURL(url)}},terminate:async()=>{}})};'
 }));
 await page.goto('/');
 const result=await page.evaluate(async()=>{
  const {recognizeScreenshotImage}=await import('/src/screenshot-ocr.js');
  // Test the real browser decode/resize path, with only recognition mocked.
  Object.defineProperty(window,'createImageBitmap',{configurable:true,value:undefined});
  const canvas=document.createElement('canvas');canvas.width=100;canvas.height=9000;
  const ctx=canvas.getContext('2d');ctx.fillStyle='#fff';ctx.fillRect(0,0,100,9000);
  const blob=await new Promise(resolve=>canvas.toBlob(resolve,'image/png'));
  canvas.width=1;canvas.height=1;
  const progress=[];
  const text=await recognizeScreenshotImage(new File([blob],'synthetic-tall.png',{type:'image/png'}),new AbortController().signal,s=>progress.push(s));
  return {text,progress};
 });
 expect(result.text).toBe('91x8192');
 expect(result.progress).toContain('大きな画像を縮小しました。OCR資材を読み込んでいます…');
 expect(result.progress).toContain('画像の文字を読み取っています…');
});


test('OCRの別方式は通常候補がない場合だけ再試行し改善しない場合は元の文字を保持する',async({page})=>{
 await page.route('**/ocr/tesseract.min.js',route=>route.fulfill({contentType:'application/javascript',body:
 'window.ocrCalls=[];window.Tesseract={createWorker:async()=>{let sparse=false;return {setParameters:async(params)=>{if(params.tessedit_pageseg_mode!=="11")throw Error("unexpected mode");sparse=true},recognize:async(file)=>{window.ocrCalls.push([file.name,sparse]);if(file.name==="normal.png")return {data:{text:"商品名: 架空冷蔵庫"}};if(file.name==="retry-fails.png"&&sparse)throw Error("架空の再試行失敗");if(file.name==="recover.png"&&sparse)return {data:{text:"商品名: 架空洗濯機"}};if(file.name==="invalid.png"&&sparse)return {data:{text:"不正な候補"}};return {data:{text:sparse?"18.490":"元の説明文"}}},terminate:async()=>{}}}};'
 }));
 await page.goto('/');
 const result=await page.evaluate(async(base64)=>{
  const {recognizeScreenshotImage}=await import('/src/screenshot-ocr.js');
  const {parseBulkScreenshot}=await import('/src/bulk-screenshot.js');
  const bytes=Uint8Array.from(atob(base64),c=>c.charCodeAt(0));
  const runs=[];
  for(const name of ['normal.png','recover.png','no-improvement.png','retry-fails.png','invalid.png']){
   const progress=[],outcomes=[],retryHints=[];
   const text=await recognizeScreenshotImage(new File([bytes],name,{type:'image/png'}),new AbortController().signal,value=>progress.push(value),{
    countCandidates:value=>value==='不正な候補'?-1:parseBulkScreenshot(value,'items').candidates.length,
    onRetry:(value,alternative)=>{outcomes.push(value);if(alternative)retryHints.push(alternative)}
   });
   runs.push({text,progress,outcomes,retryHints});
  }
  return {runs,calls:window.ocrCalls};
 },syntheticJapanesePng);
 expect(result.runs.map(run=>run.text)).toEqual(['商品名: 架空冷蔵庫','商品名: 架空洗濯機','元の説明文','元の説明文','元の説明文']);
 expect(result.runs.map(run=>run.outcomes)).toEqual([[],['used'],['kept'],['kept'],['kept']]);
 expect(result.calls).toEqual([['normal.png',false],['recover.png',false],['recover.png',true],['no-improvement.png',false],['no-improvement.png',true],['retry-fails.png',false],['retry-fails.png',true],['invalid.png',false],['invalid.png',true]]);
 expect(result.runs[2].retryHints).toEqual(['18.490']);
 expect(result.runs[1].progress).toContain('別の文字配置で再読み取りしています…');
});


test('金額専用のOCRは数字を優先し通常再認識を追加しない',async({page})=>{
 await page.route('**/ocr/tesseract.min.js',route=>route.fulfill({contentType:'application/javascript',body:
 'window.ocrCalls=[];window.Tesseract={createWorker:async()=>({setParameters:async(params)=>window.ocrCalls.push(params),recognize:async()=>{window.ocrCalls.push("recognize");return {data:{text:"19990"}}},terminate:async()=>{}})};'
 }));
 await page.goto('/');
 const result=await page.evaluate(async(base64)=>{
  const {recognizeScreenshotImage}=await import('/src/screenshot-ocr.js');
  const {extractPriceHints}=await import('/src/screenshot-intake.js');
  const bytes=Uint8Array.from(atob(base64),c=>c.charCodeAt(0));
  const text=await recognizeScreenshotImage(new File([bytes],'price.png',{type:'image/png'}),new AbortController().signal,()=>{},{
   priceOnly:true,countCandidates:()=>0
  });
  return {hints:extractPriceHints(text,{priceOnly:true}),calls:window.ocrCalls};
 },syntheticJapanesePng);
 expect(result.hints).toEqual([{amount:19990,uncertain:true,token:'19990'}]);
 expect(result.calls).toEqual([{tessedit_pageseg_mode:'11',tessedit_char_whitelist:'0123456789０１２３４５６７８９,.，．¥￥円'},'recognize']);
});


test('商品名を認識済みで価格がない場合だけ再認識し価格候補を別に保持する',async({page})=>{
 await page.route('**/ocr/tesseract.min.js',route=>route.fulfill({contentType:'application/javascript',body:
 'window.ocrCalls=[];window.Tesseract={createWorker:async()=>{let sparse=false;return {setParameters:async()=>{sparse=true},recognize:async(file)=>{window.ocrCalls.push([file.name,sparse]);if(sparse)return {data:{text:"商品名: 別の誤認識\\n税込価格: 19990円"}};return {data:{text:file.name==="missing.png"?"商品名: 架空冷蔵庫":"商品名: 架空冷蔵庫\\n税込価格: 19990円"}}},terminate:async()=>{}}}};'
 }));
 await page.goto('/');
 const result=await page.evaluate(async(base64)=>{
  const {recognizeScreenshotImage}=await import('/src/screenshot-ocr.js');
  const {parseScreenshot,extractPriceHints}=await import('/src/screenshot-intake.js');
  const bytes=Uint8Array.from(atob(base64),c=>c.charCodeAt(0));
  const runs=[];
  for(const name of ['missing.png','complete.png']){
   const hints=[],outcomes=[];
   const text=await recognizeScreenshotImage(new File([bytes],name,{type:'image/png'}),new AbortController().signal,()=>{},{
    needsPriceRetry:value=>{const p=parseScreenshot('items',value);return Boolean(p.product)&&p.price==null&&!extractPriceHints(value).length},
    onRetry:(outcome,alternative)=>{outcomes.push(outcome);hints.push(...extractPriceHints(alternative))}
   });
   runs.push({text,hints,outcomes});
  }
  return {runs,calls:window.ocrCalls};
 },syntheticJapanesePng);
 expect(result.runs[0].text).toBe('商品名: 架空冷蔵庫');
 expect(result.runs[0].hints.map(h=>h.amount)).toEqual([19990]);
 expect(result.runs[0].outcomes).toEqual(['price-hints']);
 expect(result.runs[1].hints).toEqual([]);
 expect(result.calls).toEqual([['missing.png',false],['missing.png',true],['complete.png',false]]);
});


// Measurement only: one public synthetic fixture, not a claim about real-world accuracy.
// All transforms start from the same degraded image, with no access to user images.
test('OCR画像前処理の比較：元画像・小さい文字・拡大・コントラスト',async({page})=>{
 test.setTimeout(240_000);
 await page.goto('/');
 const results=await page.evaluate(async(base64)=>{
  const {recognizeScreenshotImage}=await import('/src/screenshot-ocr.js');
  const {parseScreenshot,extractPriceHints}=await import('/src/screenshot-intake.js');
  const bytes=Uint8Array.from(atob(base64),c=>c.charCodeAt(0));
  const source=new Blob([bytes],{type:'image/png'});
  const bitmap=await createImageBitmap(source);
  async function render(image,width,height,lowContrast=false,contrast=false){
   const canvas=document.createElement('canvas');
   canvas.width=width;canvas.height=height;
   try{
    const ctx=canvas.getContext('2d',{alpha:false});
    ctx.fillStyle='#fff';ctx.fillRect(0,0,width,height);
    if(contrast)ctx.filter='contrast(1.8)';
    ctx.drawImage(image,0,0,width,height);
    ctx.filter='none';
    if(lowContrast){ctx.fillStyle='rgba(255,255,255,0.55)';ctx.fillRect(0,0,width,height)}
    return await new Promise((resolve,reject)=>canvas.toBlob(blob=>blob?resolve(blob):reject(Error('synthetic render failed')),'image/png'));
   }finally{canvas.width=1;canvas.height=1}
  }
  let small;
  try{small=await render(bitmap,Math.round(bitmap.width*0.5),Math.round(bitmap.height*0.5),true)}finally{bitmap.close()}
  const reduced=await createImageBitmap(small);
  const variants=[['original',source],['small_low_contrast',small]];
  try{
   variants.push(['upscale_2x',await render(reduced,reduced.width*2,reduced.height*2)]);
   variants.push(['upscale_2x_contrast',await render(reduced,reduced.width*2,reduced.height*2,false,true)]);
  }finally{reduced.close()}
  const rows=[];
  for(const [variant,blob] of variants){
   const started=performance.now();
   try{
    const text=await recognizeScreenshotImage(new File([blob],variant+'.png',{type:'image/png'}),new AbortController().signal);
    const normalized=text.normalize('NFKC').replace(/\s/g,'');
    const parsed=parseScreenshot('items',text);
    const hints=extractPriceHints(text);
    rows.push({variant,ms:Math.round(performance.now()-started),product:normalized.includes('冷蔵庫'),model:normalized.includes('AB-123'),priceDigits:normalized.replace(/\D/g,'').includes('50000'),priceParsed:parsed.price===50000,priceHint:hints.some(h=>h.amount===50000),wrongPrice:parsed.price!=null&&parsed.price!==50000});
   }catch(error){rows.push({variant,ms:Math.round(performance.now()-started),error:String(error.message).slice(0,200)})}
  }
  return rows;
 },syntheticJapanesePng);
 console.log('OCR_PREPROCESS_BENCHMARK '+JSON.stringify(results));
 expect(results.map(r=>r.variant)).toEqual(['original','small_low_contrast','upscale_2x','upscale_2x_contrast']);
 expect(results[0].product).toBe(true);
 expect(results[0].priceDigits).toBe(true);
 // Experimental variants are measured, not required to improve. Keep defaults unchanged.
});


test('実OCRの位置情報で商品名と価格の上下関係を取得できる',async({page})=>{
 test.setTimeout(180_000);
 await page.goto('/');
 const result=await page.evaluate(async(base64)=>{
  const {recognizeScreenshotImage,screenshotLayout}=await import('/src/screenshot-ocr.js');
  const bytes=Uint8Array.from(atob(base64),c=>c.charCodeAt(0));
  let layout=[];
  const text=await recognizeScreenshotImage(new File([bytes],'layout-fixture.png',{type:'image/png'}),new AbortController().signal,()=>{},{onLayout:lines=>{layout=lines}});
  const product=layout.find(l=>l.text.normalize('NFKC').replace(/\s/g,'').includes('冷蔵庫'));
  const price=layout.find(l=>l.text.replace(/\D/g,'').includes('50000'));
  const invalid=screenshotLayout({blocks:[{paragraphs:[{lines:[{text:'invalid',bbox:{x0:1,y0:1,x1:0,y1:2}}]}]}]});
  return {count:layout.length,product:product?.bbox,price:price?.bbox,invalid,recognized:text.normalize('NFKC').replace(/\s/g,'').includes('冷蔵庫')};
 },syntheticJapanesePng);
 console.log('OCR_LAYOUT_BENCHMARK '+JSON.stringify(result));
 expect(result.recognized).toBe(true);
 expect(result.count).toBeGreaterThan(1);
 expect(result.product).toBeTruthy();
 expect(result.price).toBeTruthy();
 expect(result.price.y0).toBeGreaterThan(result.product.y0);
 expect(result.invalid).toEqual([]);
});


test('標準デモは新しい4ナビと統合暮らしを初期表示し、明示比較URLは維持する',async({page})=>{
 for(const [width,theme] of [[320,'dark'],[390,'light']]){
  await page.setViewportSize({width,height:700});await page.goto('/?demo=1&theme='+theme);
  await expect(page.locator('.daily-home-live')).toBeVisible();
  const nav=page.getByRole('navigation',{name:'主な画面'});await expect(nav.getByRole('button')).toHaveCount(4);
  for(const [index,label] of ['ホーム','暮らし','ToDo','記録'].entries())await expect(nav.getByRole('button').nth(index)).toHaveAccessibleName(label);
  await expect(page.getByRole('region',{name:'天気・服装'})).toContainText('デモ・取得なし');
  await expect(page.getByRole('region',{name:'運行情報'})).toContainText('未取得');
  const home=page.locator('.daily-home-live');
  await expect(home.locator('.daily-chore-attention')).toBeVisible();
  for(const prefix of ['未完了','うち今日・期限超過','うち今後の期限付き','うち期限なし・未確定']){
    const button=home.getByRole('button',{name:new RegExp('^'+prefix+' [0-9]+件')});
    const count=Number((await button.getAttribute('aria-label')).match(/([0-9]+)件/)[1]);
    await button.click();
    await expect(page.getByRole('heading',{name:'ToDoリスト '+count+'件',exact:true})).toBeVisible();
    await expect(page.getByRole('button',{name:/架空の定期掃除/})).toHaveCount(0);
    await choose(page,'ホーム');
  }
  await home.locator('.daily-chore-attention').click();
  await expect(page.getByRole('heading',{name:'架空の定期掃除',exact:true})).toBeVisible();
  await choose(page,'ホーム');
  await choose(page,'暮らし');const living=page.getByRole('region',{name:'暮らしのメニュー'});await expect(living).toBeVisible();
  await expect(page.locator('.live-feature-directory,.living-jump-target')).toHaveCount(0);
  await expect(page.getByRole('region',{name:'AIに相談する'})).toHaveCount(0);
  const ai=living.getByRole('button',{name:'AIに相談',exact:true});await ai.click();
  const aiDialog=page.getByRole('dialog',{name:'AIに相談',exact:true});await expect(aiDialog.getByLabel('相談目的')).toBeVisible();
  await aiDialog.getByRole('button',{name:'閉じる',exact:true}).click();await expect(ai).toBeFocused();
  const memo=living.getByRole('button',{name:'メモ・リンク',exact:true});await memo.click();
  const memoDialog=page.getByRole('dialog',{name:'メモ・リンク',exact:true});await expect(memoDialog).toBeVisible();await memoDialog.getByRole('button',{name:'閉じる',exact:true}).click();await expect(memo).toBeFocused();
  await living.getByRole('button',{name:'連絡先',exact:true}).click();
  await expect(page.getByRole('heading',{name:'連絡先',exact:true})).toBeVisible();
  await choose(page,'暮らし');
  await living.getByRole('button',{name:/すべての機能を見る/}).click();
  for(const name of ['住まい','購入・備品','家事','保険・契約・保証','固定費','連絡先','メモ・リンク','AIに相談','ToDo','ライフイベント','健康','学習','旅行'])await expect(living.getByRole('button',{name:new RegExp('^'+name+'(?: |$)')})).toBeVisible();
  await living.getByRole('button',{name:'選択した機能に戻す',exact:true}).click();
  await expect(living.getByRole('button',{name:'保険・契約・保証',exact:true}).locator('small')).toHaveCount(0);
  await living.getByRole('button',{name:/^保険・契約・保証/}).click();const contract=page.getByRole('dialog',{name:'保険・契約・保証',exact:true});await expect(contract).toBeVisible();
  await expect(contract).toContainText('架空デモ：契約の追加・編集を試せます。変更はこのページ内のみです。');
  await expect(contract.getByRole('button',{name:'保険・契約・保証を追加 ›',exact:true})).toBeEnabled();
  await page.getByRole('dialog',{name:'保険・契約・保証',exact:true}).getByRole('button',{name:'閉じる',exact:true}).click();
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1)).toBe(true);
 }
 await page.goto('/?demo=1&ui=live');await expect(page.getByRole('navigation',{name:'主な画面'}).getByRole('button',{name:'メモ',exact:true})).toBeVisible();
});

test('標準架空デモで既存の保険候補と新規契約の期限を直接登録できる',async({page})=>{
 for(const width of [320,390]){
  await page.setViewportSize({width,height:700});await page.goto('/?demo=1');
  await choose(page,'暮らし');
  const tile=page.getByRole('region',{name:'暮らしのメニュー'}).getByRole('button',{name:'保険・契約・保証',exact:true});
  const contract=page.getByRole('dialog',{name:'保険・契約・保証',exact:true});
  await tile.click();
  const candidates=contract.getByRole('region',{name:'期限が未登録の候補'});
  await candidates.getByRole('article').filter({hasText:'架空の火災保険'}).getByRole('button',{name:'開いて期限を設定 ›'}).click();
  const editor=page.getByRole('dialog',{name:'項目を編集',exact:true});
  await expect(editor.getByLabel('契約の種類')).toBeVisible();
  await expect(editor.getByLabel('項目名',{exact:true})).toHaveValue('架空の火災保険');
  await expect(editor.getByLabel('支払額（円）',{exact:true})).toBeVisible();
  await expect(editor.getByText('架空デモ：保存しても本番データには反映されず、再読み込みで初期化されます。')).toBeVisible();
  await expect(editor.getByLabel('詳細',{exact:true})).toHaveValue('契約条件と更新日は保険証券を参照。');
  await expect(editor.getByLabel('契約の種類')).toHaveValue('insurance');
  await expect(editor.getByLabel('保険満了日')).toHaveValue('');
  await expect(editor.getByText('種類を候補から仮選択しました。確認して保存すると登録されます。期限は自分で入力してください。')).toBeVisible();
  // Opening the suggested draft and closing without editing must not save it.
  await editor.getByRole('button',{name:'閉じる',exact:true}).click();
  await expect(editor).toHaveCount(0);
  await tile.click();
  await candidates.getByRole('article').filter({hasText:'架空の火災保険'}).getByRole('button',{name:'開いて期限を設定 ›'}).click();
  await expect(editor.getByLabel('契約の種類')).toHaveValue('insurance');
  // Scroll each field into the center and verify actual hit testing, not just
  // Playwright visibility (which also accepts covered elements).
  for(const name of ['詳細','支払額（円）','固定費の集計区分']){
   const field=editor.getByLabel(name,{exact:true});
   expect(await field.evaluate(el=>{
    el.scrollIntoView({block:'center'});
    const r=el.getBoundingClientRect();
    return document.elementFromPoint(r.left+r.width/2,r.top+r.height/2)===el;
   })).toBe(true);
  }
  await editor.getByLabel('保険満了日').fill('2028-03-31');
  await editor.getByRole('button',{name:'保存',exact:true}).click();
  await expect(editor).toHaveCount(0);
  await tile.click();
  await expect(contract.getByRole('article').filter({hasText:'架空の火災保険'})).toContainText('2028/03/31');
  await expect(candidates.getByRole('article').filter({hasText:'架空の火災保険'})).toHaveCount(0);
  await contract.getByRole('button',{name:'保険・契約・保証を追加 ›',exact:true}).click();
  const added=page.getByRole('dialog',{name:'保険・契約・保証を追加',exact:true});
  await added.getByLabel('項目名',{exact:true}).fill('架空の契約追加テスト');
  await expect(added.getByLabel('契約の種類')).toBeVisible();
  await expect(added.getByLabel('支払額（円）',{exact:true})).toBeVisible();
  await expect(added.getByText('架空デモ：保存しても本番データには反映されず、再読み込みで初期化されます。')).toBeVisible();
  await expect(added).toContainText('補償額は詳細に記録してください');
  await expect(added.getByText('先に契約の種類を選ぶと期限の入力欄が表示されます。')).toBeVisible();
  await added.getByLabel('契約の種類').selectOption('contract');
  await added.getByLabel('契約満了日').fill('2028-07-31');
  await added.getByLabel('解約申出期限').fill('2028-08-01');
  await added.getByRole('button',{name:'保存',exact:true}).click();
  await expect(added).toBeVisible();
  await added.getByLabel('解約申出期限').fill('2028-06-30');
  await expect(added.getByRole('alert').filter({hasText:'解約申出期限は満了日以前に設定してください。'})).toHaveCount(0);
  await added.getByRole('button',{name:'保存',exact:true}).click();
  await expect(added).toHaveCount(0);
  await tile.click();
  const newRows=contract.getByRole('article').filter({hasText:'架空の契約追加テスト'});
  await expect(newRows).toHaveCount(2);
  await expect(newRows.first()).toContainText('2028/06/30');
  await expect(newRows.last()).toContainText('2028/07/31');
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1)).toBe(true);
  await page.reload();await choose(page,'暮らし');await tile.click();
  await expect(contract.getByRole('article').filter({hasText:'架空の契約追加テスト'})).toHaveCount(0);
  await expect(contract.getByRole('region',{name:'期限が未登録の候補'}).getByRole('article').filter({hasText:'架空の火災保険'})).toBeVisible();
 }
});
