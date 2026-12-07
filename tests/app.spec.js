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

const choose = async (page, name) => { const nav=page.getByRole('navigation', { name: '主な画面' }); if(['手続き','採寸','配送'].includes(name)){await nav.getByRole('button',{name:'その他',exact:true}).click();await page.getByRole('navigation',{name:'その他の項目'}).getByRole('button',{name,exact:true}).click();}else await nav.getByRole('button',{name,exact:true}).click(); };
const settings = (page) => page.getByRole('button', { name: '設定・バックアップ', exact: true }).first().click();
const synced = (page) => expect(page.getByText('同期済み', { exact: true })).toBeVisible();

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
      await synced(member);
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
    await upload(JSON.stringify(seed));
    const dialog = page.getByRole('dialog');
    await expect(dialog).toContainText('74 件');
    await expect(dialog).toContainText('48 件');
    await expect(dialog).toContainText('36 件');
    await dialog.getByRole('button', { name: '共有ノートに取り込む' }).click();
    await expect(page.getByText('共有ノートに取り込みました。')).toBeVisible({ timeout: 30_000 });
    await expect(partner.getByText('エミュレーターのノート')).toBeVisible();
    await expect(partner.getByText('￥666,000', { exact: true }).first()).toBeVisible();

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
      await synced(page);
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
    await page.getByRole('button',{name:'未購入 74 件'}).click();
    const checklist=page.locator('.essential-check').filter({has:page.locator('summary').filter({hasText:'生活必需品の登録確認'})});
    await expect(page.locator('.list-support').locator('.essential-check').filter({has:page.locator('summary').filter({hasText:'生活必需品の登録確認'})})).toHaveCount(1);
    await expect(checklist).toContainText('未登録候補');
    await expect(checklist).toContainText('登録済み候補 0');
    await expect(checklist).not.toHaveAttribute('open','');
    await checklist.locator('summary').first().click();
    await expect(checklist.locator('.essential-registered')).not.toHaveAttribute('open','');
    await checklist.locator('.essential-group').filter({has:page.locator('summary').filter({hasText:'家具・家電'})}).locator('summary').click();
    await page.getByRole('button',{name:'冷蔵庫を見送りとして登録する',exact:true}).click();
    await expect(dialog.getByLabel('商品名',{exact:true})).toHaveValue('冷蔵庫');
    await expect(dialog.getByLabel('購入状況',{exact:true})).toHaveValue('見送り');
    await expect(dialog.getByLabel('今回の購入に含める',{exact:true})).not.toBeChecked();
    await dialog.getByRole('button',{name:'閉じる',exact:true}).click();
    await expect(checklist).toContainText('登録済み候補 0');
    await page.getByRole('button',{name:'冷蔵庫を登録候補にする',exact:true}).click();
    await expect(dialog.getByLabel('購入状況',{exact:true})).toHaveValue('検討中');
    await expect(dialog.getByLabel('商品名',{exact:true})).toHaveValue('冷蔵庫');
    await expect(dialog.getByLabel('分類',{exact:true})).toHaveValue('家具・家電');
    await dialog.getByRole('button',{name:'閉じる',exact:true}).click();
    await page.getByText(/生活必需品の登録確認/).click();
    await expect(page.getByLabel('状態',{exact:true})).toHaveValue('buy');
    await expect(page.getByRole('button',{name:'架空の商品',exact:true})).toHaveCount(20);
    await page.getByLabel('状態',{exact:true}).selectOption('');
    await expect(page.getByLabel('分類一覧',{exact:true})).toBeVisible();
    // Compare the same viewport and records with the collapsed checklist in its
    // former location, then restore the DOM before React handles further events.
    const firstScreen=await page.evaluate(()=>{
      const category=document.querySelector('.purchase-category-overview');
      const check=[...document.querySelectorAll('.essential-check')].find(el=>el.querySelector(':scope > summary')?.textContent.includes('生活必需品の登録確認'));
      const controls=document.querySelector('.list-controls');
      if(!category||!check||!controls||check.open)throw Error('expected collapsed checklist and category overview');
      const parent=check.parentNode,next=check.nextSibling;
      const current=category.getBoundingClientRect().top+window.scrollY;
      let old;
      try{controls.before(check);old=category.getBoundingClientRect().top+window.scrollY;}
      finally{parent.insertBefore(check,next);}
      return {current,old,viewport:innerHeight,delta:old-current};
    });
    expect(firstScreen.delta).toBeGreaterThanOrEqual(40);
    console.log('SHOPPING_FIRST_SCREEN '+JSON.stringify(firstScreen));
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
    await partner.getByRole('button',{name:'全分類の項目を表示',exact:true}).click();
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
    await page.getByRole('button',{name:'分類一覧に戻る'}).click();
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
    await expect(upcomingSection.locator('ul.upcoming > li')).toHaveCount(5);
    await expect(upcomingSection.getByText(/期限のある未完了の予定 [0-9]+件のうち、先頭5件/)).toBeVisible();
    await upcomingSection.getByRole('button',{name:'未完了の手続き一覧',exact:true}).click();
    await expect(page.getByRole('searchbox')).toHaveValue('');
    await expect(page.getByLabel('分類',{exact:true})).toHaveValue('');
    await expect(page.getByLabel('状態',{exact:true})).toHaveValue('open');
    await expect(page.getByLabel('並び順')).toHaveValue('due');
    await expect(page.locator('.record-list')).toBeVisible();
    await choose(page,'ホーム');
    await upcomingSection.getByRole('button',{name:'未受取の配送一覧',exact:true}).click();
    await expect(page.getByLabel('状態',{exact:true})).toHaveValue('open');
    await expect(page.getByLabel('並び順')).toHaveValue('due');
    await expect(page.getByRole('searchbox')).toHaveValue('');
    await choose(page,'買い物');
    await expect(page.getByLabel('状態',{exact:true})).toHaveValue('buy');
    await page.getByRole('searchbox').fill('一致しない購入品');
    await choose(page,'採寸');
    await page.getByRole('searchbox').fill('一致しない採寸');
    await page.getByLabel('状態',{exact:true}).selectOption('open');
    for(const [name,filter] of [['所有・購入済み','owned'],['手続き完了','done'],['採寸確認済み','done']]){
      await choose(page,'ホーム');
      const card=page.getByRole('button',{name:new RegExp('^'+name+' [0-9]+ / [0-9]+ 件の一覧を表示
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
    await page.getByRole('button',{name:'未購入 74 件'}).click();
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
    await expect(dialog.getByRole('group',{name:'購入対象・確認状況'}).getByRole('checkbox')).toHaveCount(3);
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
    await savedItem.getByRole('button',{name:'登録した品目を確認'}).click();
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
    page.once('dialog', prompt=>prompt.dismiss());
    await dialog.getByRole('button', { name: '閉じる' }).click();
    await expect(dialog.getByRole('textbox', { name: 'メモ', exact: true })).toHaveValue('残しておく下書き');
    page.once('dialog', prompt=>prompt.accept());
    await dialog.getByRole('button', { name: '閉じる' }).click();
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
    await choose(page,'家事');
    await page.getByRole('button',{name:'＋ 家事を追加',exact:true}).click();
    await dialog.getByLabel('家事名').fill('架空の定期家事');
    await dialog.getByRole('button',{name:'保存',exact:true}).click();
    await expect(dialog).toHaveCount(0);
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
    await expect(partner.getByText('表示条件に合う家事がありません。')).toBeVisible();
    await choose(page,'ホーム');
    await expect(page.getByText('期限超過 0 件 ／ 今日が期限 0 件',{exact:true})).toBeVisible();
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
    await expect(partner.getByText('表示条件に合う家事がありません。')).toBeVisible();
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
    let handoffPrompt='';
    page.once('dialog',p=>{handoffPrompt=p.message();return p.dismiss()});
    await dialog.getByRole('button',{name:'閉じる',exact:true}).click();
    expect(handoffPrompt).toContain('未保存の入力');
    await expect(dialog.getByLabel('家計簿用の実際の支払日')).toHaveValue('2026-12-03');
    page.once('dialog',p=>p.dismiss());
    await dialog.getByRole('button',{name:'保存',exact:true}).click();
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
    await page.getByRole('button', { name: /ゴミ箱（\d+件）を閉じる/ }).click();
    await expect(page.getByRole('button', { name: '復元', exact: true })).toHaveCount(0);
    await page.getByRole('button', { name: /ゴミ箱（\d+件）を開く/ }).click();
    await page.getByRole('button', { name: '復元', exact: true }).click();
    await expect(partner.getByRole('button', { name: '追加の照明', exact: true })).toBeVisible();
    const saveEvent = page.waitForEvent('download');
    await page.getByRole('button', { name: 'バックアップを保存' }).click();
    const saved = JSON.parse(await readFile(await (await saveEvent).path(), 'utf8'));
    expect(saved.data.items).toHaveLength(75);
    expect(saved.data.meta.floorplanDataUrl).toMatch(/^data:image\/png;base64,/);
    expect(saved.data.legacyRoot.future).toBe(true);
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
    page.once('dialog',prompt=>prompt.dismiss());
    await bulk.getByRole('button',{name:'候補を抽出する'}).click();
    await expect(bulk.getByRole('heading',{name:'2件の候補（登録可能 2件）'})).toBeVisible();
    await expect(bulk.getByText('受付時間：9:00-19:00',{exact:true})).toBeVisible();
    const rawBulk=bulk.getByLabel('一括認識テキスト（貼り付け可）');
    const priorRaw=await rawBulk.inputValue();
    page.once('dialog',prompt=>prompt.dismiss());
    await rawBulk.fill('置き換え候補');
    await expect(rawBulk).toHaveValue(priorRaw);
    await expect(bulk.getByText('受付時間：9:00-19:00',{exact:true})).toBeVisible();
    page.once('dialog',prompt=>prompt.dismiss());
    await bulk.getByRole('button',{name:'閉じる'}).click();
    await expect(bulk.getByText('受付時間：9:00-19:00',{exact:true})).toBeVisible();
    await bulk.getByText('別のページの文字を追加',{exact:true}).click();
    const extraBulkText=bulk.getByLabel('追加するページの文字');
    await extraBulkText.fill('会社名: 架空追加ページ窓口\nTEL: 03-2222-3333');
    await bulk.getByRole('button',{name:'候補に追加する',exact:true}).click();
    await expect(bulk.getByRole('heading',{name:'3件の候補（登録可能 3件）'})).toBeVisible();
    await expect(bulk.getByText('受付時間：9:00-19:00',{exact:true})).toBeVisible();
    await expect(bulk.getByRole('checkbox',{name:'連絡先：架空追加ページ窓口',exact:true})).toBeVisible();
    await expect(extraBulkText).toHaveValue('');
    await bulk.getByRole('button',{name:'登録可能な候補をすべて選択'}).click();
    await bulk.getByRole('button',{name:'選択した 3 件を登録'}).click();
    await expect(bulk.getByText('3件を共有ノートに反映しました。',{exact:false})).toBeVisible();
    await expect(bulk.getByText('自動分類できなかったテキスト（1行）',{exact:true})).toBeVisible();
    await bulk.getByText('自動分類できなかったテキスト（1行）',{exact:true}).click();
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
      'window.Tesseract={createWorker:async()=>({recognize:async(file)=>{if(file.name==="bad.png")throw Error("架空の読取失敗");if(file.name==="unclassified.png")return {data:{text:"架空の説明文だけ"}};return {data:{text:"商品名: ダイニングテーブル3点セット\\n型番: OM004-2H\\n税込価格: 18490円"}}},terminate:async()=>{}})};'
    }));
    const imageBytes=Buffer.from(syntheticJapanesePng,'base64');
    await bulk.getByLabel('まとめて読み取る画像').setInputFiles([
      {name:'table.png',mimeType:'image/png',buffer:imageBytes},
      {name:'bad.png',mimeType:'image/png',buffer:imageBytes},
      {name:'unclassified.png',mimeType:'image/png',buffer:imageBytes}
    ]);
    await expect(bulk.getByText('2枚の読み取り結果を追加しました。2件の候補を確認してください。 3枚目は文字を認識しましたが、自動分類できませんでした。認識テキストをご確認ください。',{exact:true})).toBeVisible();
    await expect(bulk.getByRole('alert')).toContainText('2枚目（画像の文字を読み取っています）：架空の読取失敗');
    await expect(bulk.getByRole('heading',{name:'2件の候補（登録可能 2件）'})).toBeVisible();
    await expect(bulk.getByText('候補価格（円）：19990',{exact:true})).toBeVisible();
    await expect(bulk.getByText('候補価格（円）：18490',{exact:true})).toBeVisible();
    await bulk.getByRole('button',{name:'登録可能な候補をすべて選択'}).click();
    await bulk.getByRole('button',{name:'選択した 2 件を登録'}).click();
    await expect(bulk.getByText('1件を共有ノートに反映しました。（2候補をまとめて反映）',{exact:false})).toBeVisible();
    await page.unroute('**/ocr/tesseract.min.js');
    page.once('dialog',prompt=>prompt.accept());
    await bulk.getByRole('button',{name:'閉じる'}).click();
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
    await partner.getByLabel('用途',{exact:true}).selectOption('guide-memo');
    await expect(partner.locator('.record-list').getByRole('button',{name:'架空OCR生活情報',exact:true})).toHaveCount(0);
    await partner.getByRole('searchbox').fill('存在しない架空メモ');
    await choose(partner,'ホーム');
    await expect(partner.getByLabel('生活固定費の集計')).toContainText('12,345');
    await partner.getByRole('button',{name:'固定費を確認',exact:true}).click();
    await expect(partner.getByLabel('用途',{exact:true})).toHaveValue('guide-cost');
    await expect(partner.getByRole('searchbox')).toHaveValue('');
    await expect(partner.getByLabel('生活固定費の集計')).toHaveCount(1);
    await expect(partner.locator('.record-list').getByRole('button',{name:'架空OCR生活情報',exact:true})).toBeVisible();
    // Direct editing from the home breakdown must select the same fixed-cost view.
    await partner.getByLabel('用途',{exact:true}).selectOption('guide-memo');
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
    await expect(partner.getByLabel('用途',{exact:true})).toHaveValue('guide-cost');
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
    const purpose=partner.getByLabel('用途',{exact:true});
    await expect(purpose).toHaveValue('guide-cost');
    await expect(livingCosts).toContainText('￥1,029');
    const purposeBox=await purpose.boundingBox();
    const summaryBox=await livingCosts.boundingBox();
    expect(purposeBox.y+purposeBox.height).toBeLessThan(summaryBox.y);
    await purpose.selectOption('guide-memo');
    await expect(partner.locator('.record-list').getByRole('button',{name:'架空OCR生活情報',exact:true})).toHaveCount(0);
    await purpose.selectOption('guide-cost');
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
    const budgetValue=member=>member.locator('.budget-total small');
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
    await synced(page);

    await page.reload();
    await synced(page);
    await settings(page);
    await page.getByRole('button', { name: 'ログアウト' }).click();
    await expect(page.getByRole('button', { name: 'Googleでログイン' })).toBeVisible();
    await signIn(page, 'one', true);
    await synced(page);
    await expect(page.getByText('エミュレーターのノート')).toBeVisible();
  } finally {
    await second.close();
    await guest.close();
  }
});

test('本番ビルドのService Workerは公開アプリシェルだけをキャッシュする', async ({ page, context }) => {
  await page.goto('http://localhost:4174/');
  const keys = await page.evaluate(async () => {
    await navigator.serviceWorker.ready;
    const names = await caches.keys();
    return (await (await caches.open(names.find((name) => name.startsWith('newlife-shell-')))).keys())
      .map((request) => new URL(request.url).pathname);
  });
  expect(keys).toContain('/');
  expect(keys).toContain('/manifest.webmanifest');
  expect(keys.every((path) => /^\/$|^\/assets\/[\w.-]+\.(js|css)$|^\/manifest\.webmanifest$|^\/icon-\d+\.png$/.test(path))).toBe(true);
  await expect.poll(() => page.evaluate(() => !!navigator.serviceWorker.controller)).toBe(true);
  await context.setOffline(true);
  await page.reload();
  await expect(page.getByRole('heading', { name: '新生活ノート' })).toBeVisible();
  const bypass = await page.evaluate(async () => {
    const results = await Promise.allSettled([
      fetch('/__/auth/handler'), fetch('/?private-data=test'), fetch('/private-data.json'),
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
)});
      const label=await card.getAttribute('aria-label');
      const counts=label.match(/([0-9]+) \/ ([0-9]+) 件/);
      expect(counts).not.toBeNull();
      await card.click();
      await expect(page.getByRole('searchbox')).toHaveValue('');
      await expect(page.getByLabel('分類',{exact:true})).toHaveValue('');
      await expect(page.getByLabel('状態',{exact:true})).toHaveValue(filter);
      await expect(page.locator('.list-title .muted')).toHaveText(counts[1]+' / '+counts[2]+' 件');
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
    await page.getByRole('button',{name:'未購入 74 件'}).click();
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
    await expect(dialog.getByRole('group',{name:'購入対象・確認状況'}).getByRole('checkbox')).toHaveCount(3);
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
    await savedItem.getByRole('button',{name:'登録した品目を確認'}).click();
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
    page.once('dialog', prompt=>prompt.dismiss());
    await dialog.getByRole('button', { name: '閉じる' }).click();
    await expect(dialog.getByRole('textbox', { name: 'メモ', exact: true })).toHaveValue('残しておく下書き');
    page.once('dialog', prompt=>prompt.accept());
    await dialog.getByRole('button', { name: '閉じる' }).click();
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
    await choose(page,'家事');
    await page.getByRole('button',{name:'＋ 家事を追加',exact:true}).click();
    await dialog.getByLabel('家事名').fill('架空の定期家事');
    await dialog.getByRole('button',{name:'保存',exact:true}).click();
    await expect(dialog).toHaveCount(0);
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
    await expect(partner.getByText('表示条件に合う家事がありません。')).toBeVisible();
    await choose(page,'ホーム');
    await expect(page.getByText('期限超過 0 件 ／ 今日が期限 0 件',{exact:true})).toBeVisible();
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
    await expect(partner.getByText('表示条件に合う家事がありません。')).toBeVisible();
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
    let handoffPrompt='';
    page.once('dialog',p=>{handoffPrompt=p.message();return p.dismiss()});
    await dialog.getByRole('button',{name:'閉じる',exact:true}).click();
    expect(handoffPrompt).toContain('未保存の入力');
    await expect(dialog.getByLabel('家計簿用の実際の支払日')).toHaveValue('2026-12-03');
    page.once('dialog',p=>p.dismiss());
    await dialog.getByRole('button',{name:'保存',exact:true}).click();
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
    await page.getByRole('button', { name: /ゴミ箱（\d+件）を閉じる/ }).click();
    await expect(page.getByRole('button', { name: '復元', exact: true })).toHaveCount(0);
    await page.getByRole('button', { name: /ゴミ箱（\d+件）を開く/ }).click();
    await page.getByRole('button', { name: '復元', exact: true }).click();
    await expect(partner.getByRole('button', { name: '追加の照明', exact: true })).toBeVisible();
    const saveEvent = page.waitForEvent('download');
    await page.getByRole('button', { name: 'バックアップを保存' }).click();
    const saved = JSON.parse(await readFile(await (await saveEvent).path(), 'utf8'));
    expect(saved.data.items).toHaveLength(75);
    expect(saved.data.meta.floorplanDataUrl).toMatch(/^data:image\/png;base64,/);
    expect(saved.data.legacyRoot.future).toBe(true);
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
    page.once('dialog',prompt=>prompt.dismiss());
    await bulk.getByRole('button',{name:'候補を抽出する'}).click();
    await expect(bulk.getByRole('heading',{name:'2件の候補（登録可能 2件）'})).toBeVisible();
    await expect(bulk.getByText('受付時間：9:00-19:00',{exact:true})).toBeVisible();
    const rawBulk=bulk.getByLabel('一括認識テキスト（貼り付け可）');
    const priorRaw=await rawBulk.inputValue();
    page.once('dialog',prompt=>prompt.dismiss());
    await rawBulk.fill('置き換え候補');
    await expect(rawBulk).toHaveValue(priorRaw);
    await expect(bulk.getByText('受付時間：9:00-19:00',{exact:true})).toBeVisible();
    page.once('dialog',prompt=>prompt.dismiss());
    await bulk.getByRole('button',{name:'閉じる'}).click();
    await expect(bulk.getByText('受付時間：9:00-19:00',{exact:true})).toBeVisible();
    await bulk.getByText('別のページの文字を追加',{exact:true}).click();
    const extraBulkText=bulk.getByLabel('追加するページの文字');
    await extraBulkText.fill('会社名: 架空追加ページ窓口\nTEL: 03-2222-3333');
    await bulk.getByRole('button',{name:'候補に追加する',exact:true}).click();
    await expect(bulk.getByRole('heading',{name:'3件の候補（登録可能 3件）'})).toBeVisible();
    await expect(bulk.getByText('受付時間：9:00-19:00',{exact:true})).toBeVisible();
    await expect(bulk.getByRole('checkbox',{name:'連絡先：架空追加ページ窓口',exact:true})).toBeVisible();
    await expect(extraBulkText).toHaveValue('');
    await bulk.getByRole('button',{name:'登録可能な候補をすべて選択'}).click();
    await bulk.getByRole('button',{name:'選択した 3 件を登録'}).click();
    await expect(bulk.getByText('3件を共有ノートに反映しました。',{exact:false})).toBeVisible();
    await expect(bulk.getByText('自動分類できなかったテキスト（1行）',{exact:true})).toBeVisible();
    await bulk.getByText('自動分類できなかったテキスト（1行）',{exact:true}).click();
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
      'window.Tesseract={createWorker:async()=>({recognize:async(file)=>{if(file.name==="bad.png")throw Error("架空の読取失敗");if(file.name==="unclassified.png")return {data:{text:"架空の説明文だけ"}};return {data:{text:"商品名: ダイニングテーブル3点セット\\n型番: OM004-2H\\n税込価格: 18490円"}}},terminate:async()=>{}})};'
    }));
    const imageBytes=Buffer.from(syntheticJapanesePng,'base64');
    await bulk.getByLabel('まとめて読み取る画像').setInputFiles([
      {name:'table.png',mimeType:'image/png',buffer:imageBytes},
      {name:'bad.png',mimeType:'image/png',buffer:imageBytes},
      {name:'unclassified.png',mimeType:'image/png',buffer:imageBytes}
    ]);
    await expect(bulk.getByText('2枚の読み取り結果を追加しました。2件の候補を確認してください。 3枚目は文字を認識しましたが、自動分類できませんでした。認識テキストをご確認ください。',{exact:true})).toBeVisible();
    await expect(bulk.getByRole('alert')).toContainText('2枚目（画像の文字を読み取っています）：架空の読取失敗');
    await expect(bulk.getByRole('heading',{name:'2件の候補（登録可能 2件）'})).toBeVisible();
    await expect(bulk.getByText('候補価格（円）：19990',{exact:true})).toBeVisible();
    await expect(bulk.getByText('候補価格（円）：18490',{exact:true})).toBeVisible();
    await bulk.getByRole('button',{name:'登録可能な候補をすべて選択'}).click();
    await bulk.getByRole('button',{name:'選択した 2 件を登録'}).click();
    await expect(bulk.getByText('1件を共有ノートに反映しました。（2候補をまとめて反映）',{exact:false})).toBeVisible();
    await page.unroute('**/ocr/tesseract.min.js');
    page.once('dialog',prompt=>prompt.accept());
    await bulk.getByRole('button',{name:'閉じる'}).click();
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
    await partner.getByLabel('用途',{exact:true}).selectOption('guide-memo');
    await expect(partner.locator('.record-list').getByRole('button',{name:'架空OCR生活情報',exact:true})).toHaveCount(0);
    await partner.getByRole('searchbox').fill('存在しない架空メモ');
    await choose(partner,'ホーム');
    await expect(partner.getByLabel('生活固定費の集計')).toContainText('12,345');
    await partner.getByRole('button',{name:'固定費を確認',exact:true}).click();
    await expect(partner.getByLabel('用途',{exact:true})).toHaveValue('guide-cost');
    await expect(partner.getByRole('searchbox')).toHaveValue('');
    await expect(partner.getByLabel('生活固定費の集計')).toHaveCount(1);
    await expect(partner.locator('.record-list').getByRole('button',{name:'架空OCR生活情報',exact:true})).toBeVisible();
    // Direct editing from the home breakdown must select the same fixed-cost view.
    await partner.getByLabel('用途',{exact:true}).selectOption('guide-memo');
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
    await expect(partner.getByLabel('用途',{exact:true})).toHaveValue('guide-cost');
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
    const purpose=partner.getByLabel('用途',{exact:true});
    await expect(purpose).toHaveValue('guide-cost');
    await expect(livingCosts).toContainText('￥1,029');
    const purposeBox=await purpose.boundingBox();
    const summaryBox=await livingCosts.boundingBox();
    expect(purposeBox.y+purposeBox.height).toBeLessThan(summaryBox.y);
    await purpose.selectOption('guide-memo');
    await expect(partner.locator('.record-list').getByRole('button',{name:'架空OCR生活情報',exact:true})).toHaveCount(0);
    await purpose.selectOption('guide-cost');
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
    const budgetValue=member=>member.locator('.budget-total small');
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
    await synced(page);

    await page.reload();
    await synced(page);
    await settings(page);
    await page.getByRole('button', { name: 'ログアウト' }).click();
    await expect(page.getByRole('button', { name: 'Googleでログイン' })).toBeVisible();
    await signIn(page, 'one', true);
    await synced(page);
    await expect(page.getByText('エミュレーターのノート')).toBeVisible();
  } finally {
    await second.close();
    await guest.close();
  }
});

test('本番ビルドのService Workerは公開アプリシェルだけをキャッシュする', async ({ page, context }) => {
  await page.goto('http://localhost:4174/');
  const keys = await page.evaluate(async () => {
    await navigator.serviceWorker.ready;
    const names = await caches.keys();
    return (await (await caches.open(names.find((name) => name.startsWith('newlife-shell-')))).keys())
      .map((request) => new URL(request.url).pathname);
  });
  expect(keys).toContain('/');
  expect(keys).toContain('/manifest.webmanifest');
  expect(keys.every((path) => /^\/$|^\/assets\/[\w.-]+\.(js|css)$|^\/manifest\.webmanifest$|^\/icon-\d+\.png$/.test(path))).toBe(true);
  await expect.poll(() => page.evaluate(() => !!navigator.serviceWorker.controller)).toBe(true);
  await context.setOffline(true);
  await page.reload();
  await expect(page.getByRole('heading', { name: '新生活ノート' })).toBeVisible();
  const bypass = await page.evaluate(async () => {
    const results = await Promise.allSettled([
      fetch('/__/auth/handler'), fetch('/?private-data=test'), fetch('/private-data.json'),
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
