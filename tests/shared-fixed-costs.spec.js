import {test,expect} from '@playwright/test';
test('共用固定費を接続して変更、再取得、保存失敗と認証切替を確認する',async({page})=>{
 await page.goto('/tests/shared-fixed-costs-fixture.html');
 const panel=page.getByRole('region',{name:'家計簿の共用固定費'});
 await panel.getByRole('button',{name:'家計簿に接続'}).click();
 await expect(panel.getByText('100,000円/月',{exact:true}).first()).toBeVisible();
 await panel.getByRole('button',{name:/架空家賃.*編集/}).click();
 await panel.getByLabel('金額（円）').fill('110000');
 page.once('dialog',d=>d.accept());await panel.getByRole('button',{name:'共用固定費を保存'}).click();
 await expect(panel.getByText('110,000円/月',{exact:true}).first()).toBeVisible();
 await page.evaluate(()=>window.fixedTest.edit(120000));
 await expect(panel.getByText('接続中は画面に戻った際に自動で再取得します（前回の取得開始から1分以上・編集中を除く）。すぐに反映する場合は「最新の固定費を取得」を押してください。',{exact:true})).toBeVisible();
 await expect(panel.getByText('110,000円/月',{exact:true}).first()).toBeVisible();
 await panel.getByRole('button',{name:'最新の固定費を取得'}).click();
 await expect(panel.getByText('120,000円/月',{exact:true}).first()).toBeVisible();
 await panel.getByRole('button',{name:/架空家賃.*編集/}).click();await panel.getByLabel('金額（円）').fill('130000');
 await page.evaluate(()=>window.fixedTest.fail());
 page.once('dialog',d=>d.accept());await panel.getByRole('button',{name:'共用固定費を保存'}).click();
 await expect(panel.getByRole('alert')).toContainText('保存結果を確認できませんでした');
 await expect(panel.getByLabel('金額（円）')).toHaveValue('130000');
 await expect(panel.getByRole('button',{name:'共用固定費を保存'})).toBeDisabled();
 await page.evaluate(()=>window.fixedTest.invalidate());
 await expect(panel.getByRole('button',{name:'家計簿に接続'})).toBeVisible();
 await expect(panel.getByText('120,000円/月',{exact:true})).toHaveCount(0);
 await expect(panel.getByLabel('金額（円）')).toHaveCount(0);
});

test('新規登録の応答が失われても同じIDを再取得して重複登録しない',async({page})=>{
 await page.goto('/tests/shared-fixed-costs-fixture.html');
 const panel=page.getByRole('region',{name:'家計簿の共用固定費'});
 await panel.getByRole('button',{name:'家計簿に接続'}).click();
 await panel.getByRole('button',{name:'共用固定費を追加'}).click();
 await panel.getByLabel('名称').fill('架空通信費');
 await panel.getByLabel('金額（円）').fill('3000');
 await panel.getByLabel('支払日').fill('25');
 await panel.getByLabel('費目').selectOption('communication');
 await page.evaluate(()=>window.fixedTest.commitThenFail());
 page.once('dialog',d=>d.accept());await panel.getByRole('button',{name:'共用固定費を保存'}).click();
 await expect(panel.getByRole('alert')).toContainText('保存結果を確認できませんでした');
 await expect(panel.getByRole('button',{name:'取消',exact:true})).toBeDisabled();
 await expect(panel.getByLabel('名称')).toBeDisabled();
 await expect(panel.getByLabel('金額（円）')).toBeDisabled();
 await expect(panel.getByLabel('金額（円）')).toHaveValue('3000');
 await panel.getByRole('button',{name:'最新の固定費を取得'}).click();
 await expect(panel.getByText('最新データに同じ内容が登録されていることを確認しました。再登録は不要です。')).toBeVisible();
 await expect(panel.getByRole('button',{name:/架空通信費.*編集/})).toHaveCount(1);
 await expect(panel.getByLabel('名称')).toHaveCount(0);
 await panel.getByRole('button',{name:'共用固定費を追加'}).click();
 await panel.getByLabel('名称').fill('架空保険');
 await panel.getByLabel('金額（円）').fill('1000');
 await panel.getByLabel('支払日').fill('10');
 await panel.getByLabel('費目').selectOption('other');
 await page.evaluate(()=>window.fixedTest.fail());
 page.once('dialog',d=>d.accept());await panel.getByRole('button',{name:'共用固定費を保存'}).click();
 await expect(panel.getByRole('alert')).toContainText('保存結果を確認できませんでした');
 await panel.getByRole('button',{name:'最新の固定費を取得'}).click();
 await expect(panel.getByLabel('名称')).toHaveValue('架空保険');
 await expect(panel.getByLabel('名称')).toBeEnabled();
 await expect(panel.getByRole('button',{name:'取消',exact:true})).toBeEnabled();
 await expect(panel.getByRole('button',{name:'共用固定費を保存'})).toBeEnabled();
 page.once('dialog',d=>d.accept());await panel.getByRole('button',{name:'共用固定費を保存'}).click();
 await expect(panel.getByRole('button',{name:/架空保険.*編集/})).toHaveCount(1);
});

test('旧確定費の照合は金額と周期を比較し、未登録だけ入力案を作る',async({page})=>{
 await page.goto('/tests/shared-fixed-costs-fixture.html');
 const panel=page.getByRole('region',{name:'家計簿の共用固定費'});
 await panel.getByRole('button',{name:'家計簿に接続'}).click();
 await panel.getByText('既存の確定費の照合候補 2件',{exact:true}).click();
 await expect(panel.getByText('新生活：100,000円/月',{exact:true})).toBeVisible();
 await expect(panel.getByText('家計簿：架空家賃 100,000円/月',{exact:true})).toBeVisible();
 await expect(panel.getByRole('button',{name:'「架空家賃」の登録案を作成'})).toHaveCount(0);
 await panel.getByRole('button',{name:'「架空年会費」の登録案を作成'}).click();
 await expect(panel.getByLabel('名称')).toHaveValue('架空年会費');
 await expect(panel.getByLabel('金額（円）')).toHaveValue('12000');
 await expect(panel.getByLabel('支払周期')).toHaveValue('annual');
 await expect(panel.getByLabel('支払月')).toHaveValue('');
 await expect(panel.getByLabel('支払日')).toHaveValue('');
 await expect(panel.getByLabel('費目')).toHaveValue('');
 await panel.getByRole('button',{name:'取消',exact:true}).click();
 await expect(panel.getByRole('button',{name:/架空年会費.*編集/})).toHaveCount(0);
 await expect(panel.getByText('新生活：12,000円/年',{exact:true})).toBeVisible();
});


test('家計簿未承認の接続は情報を表示せず、再接続できる',async({page})=>{
 await page.goto('/tests/shared-fixed-costs-fixture.html?connectionError=ledger%2Fnot-member');
 const panel=page.getByRole('region',{name:'家計簿の共用固定費'});
 await panel.getByRole('button',{name:'家計簿に接続'}).click();
 await expect(panel.getByRole('alert')).toContainText('家計簿で利用が承認されていません');
 await expect(panel.getByText('100,000円/月',{exact:true})).toHaveCount(0);
 await expect(panel.getByRole('button',{name:'共用固定費を追加'})).toHaveCount(0);
 await panel.getByRole('button',{name:'家計簿に接続'}).click();
 await expect(panel.getByRole('alert')).toHaveCount(0);
 await expect(panel.getByText('100,000円/月',{exact:true}).first()).toBeVisible();
});

test('認証ドメイン未承認の場合は設定原因を案内する',async({page})=>{
 await page.goto('/tests/shared-fixed-costs-fixture.html?connectionError=auth%2Funauthorized-domain');
 const panel=page.getByRole('region',{name:'家計簿の共用固定費'});
 await panel.getByRole('button',{name:'家計簿に接続'}).click();
 await expect(panel.getByRole('alert')).toContainText('認証ドメイン');
 await expect(panel.getByRole('button',{name:'共用固定費を追加'})).toHaveCount(0);
});


test('既存確定費を明示対応付けし、元の金額を残して解除できる',async({page})=>{
 await page.goto('/tests/shared-fixed-costs-fixture.html');
 const panel=page.getByRole('region',{name:'家計簿の共用固定費'});
 await panel.getByRole('button',{name:'家計簿に接続'}).click();
 await panel.getByText('既存の確定費の照合候補 2件',{exact:true}).click();
 page.once('dialog',d=>d.accept());await panel.getByRole('button',{name:'「架空家賃」を家計簿と対応付け'}).click();
 await expect(panel.getByText('架空家賃：家計簿で管理中')).toBeVisible();
 await expect(panel.getByText('新生活（移行前の記録）：100,000円/月',{exact:true})).toBeVisible();
 const totals=page.getByRole('region',{name:'生活固定費の集計'});
 await expect(totals.getByText('家計簿で管理する固定費：1件',{exact:false})).toBeVisible();
 await expect(totals.getByText('￥1,000',{exact:true})).toBeVisible();
 page.once('dialog',d=>d.accept());await panel.getByRole('button',{name:'「架空家賃」の対応付けを解除'}).click();
 await expect(panel.getByText('架空家賃：対応付け候補')).toBeVisible();
 await expect(totals.getByText('￥101,000',{exact:true})).toBeVisible();
});


test('接続確認モードは固定費を閲覧できるが登録・編集・対応付けを表示しない',async({page})=>{
 await page.goto('/tests/shared-fixed-costs-fixture.html?readOnly=1');
 const panel=page.getByRole('region',{name:'家計簿の共用固定費'});
 await panel.getByRole('button',{name:'家計簿に接続'}).click();
 await expect(panel.getByText('接続確認中：閲覧のみ。',{exact:false})).toBeVisible();
 await expect(panel.getByText('架空家賃 100,000円/月',{exact:true})).toBeVisible();
 await panel.getByText('既存の確定費の照合候補 2件',{exact:true}).click();
 await expect(panel.getByRole('button',{name:'共用固定費を追加'})).toHaveCount(0);
 await expect(panel.getByRole('button',{name:/編集|対応付け|登録案/})).toHaveCount(0);
});


test('認証応答が来ない場合もタイムアウトし、再接続できる',async({page})=>{
 await page.goto('/tests/shared-fixed-costs-fixture.html?hangAuth=1&readOnly=1');
 const panel=page.getByRole('region',{name:'家計簿の共用固定費'});
 const connect=panel.getByRole('button',{name:'家計簿に接続'});
 await connect.click();
 await expect(panel.getByText('Google認証を確認中…',{exact:false})).toBeVisible();
 await expect(panel.getByRole('alert')).toContainText('Google認証が45秒以内に完了しませんでした');
 await expect(connect).toBeEnabled();
 await connect.click();
 await expect(panel.getByText('架空家賃 100,000円/月',{exact:true})).toBeVisible();
});


test('リダイレクト開始失敗時は固定費を読まず再接続可能',async({page})=>{
 await page.goto('/tests/shared-fixed-costs-fixture.html?redirect&readOnly');
 const panel=page.getByRole('region',{name:'家計簿の共用固定費'});
 await panel.getByRole('button',{name:'家計簿に接続'}).click();
 await expect(panel.getByRole('alert')).toContainText('Google認証画面への移動が完了しませんでした');
 await expect(panel.getByRole('button',{name:'家計簿に接続'})).toBeEnabled();
 expect(await page.evaluate(()=>window.fixedTest.counts())).toEqual({connect:0,redirect:1});
});

test('再認証から戻った場合のみ固定費を取得し再認証を繰り返さない',async({page})=>{
 await page.goto('/tests/shared-fixed-costs-fixture.html?redirect&resume&readOnly');
 const panel=page.getByRole('region',{name:'家計簿の共用固定費'});
 await expect(panel.getByText('架空家賃 100,000円/月',{exact:true})).toBeVisible();
 expect(await page.evaluate(()=>window.fixedTest.counts())).toEqual({connect:1,redirect:0});
 await panel.getByRole('button',{name:'接続を解除'}).click();
 await expect(panel.getByRole('button',{name:'家計簿に接続'})).toBeVisible();
 expect(await page.evaluate(()=>window.fixedTest.counts())).toEqual({connect:1,redirect:0});
});


test('本番モードの再認証後は編集可能だが明示保存までは書き込まない',async({page})=>{
 await page.goto('/tests/shared-fixed-costs-fixture.html?redirect&resume&productionMode');
 const panel=page.getByRole('region',{name:'家計簿の共用固定費'});
 await expect(panel.getByRole('button',{name:'共用固定費を追加'})).toBeVisible();
 expect(await page.evaluate(()=>window.fixedTest.saveCount())).toBe(0);
 await panel.getByRole('button',{name:/架空家賃.*編集/}).click();
 await panel.getByLabel('金額（円）').fill('105000');
 expect(await page.evaluate(()=>window.fixedTest.saveCount())).toBe(0);
 page.once('dialog',d=>d.dismiss());await panel.getByRole('button',{name:'共用固定費を保存'}).click();
 expect(await page.evaluate(()=>window.fixedTest.saveCount())).toBe(0);
 page.once('dialog',d=>d.accept());await panel.getByRole('button',{name:'共用固定費を保存'}).click();
 await expect(panel.getByRole('button',{name:/架空家賃.*105,000円.*編集/})).toBeVisible();
 expect(await page.evaluate(()=>window.fixedTest.saveCount())).toBe(1);
});


test('固定費の追加・編集・登録案を開くと入力欄へフォーカスが移る',async({page})=>{
 await page.setViewportSize({width:390,height:664});
 await page.goto('/tests/shared-fixed-costs-fixture.html');
 const panel=page.getByRole('region',{name:'家計簿の共用固定費'});
 await panel.getByRole('button',{name:'家計簿に接続'}).click();
 const cancel=panel.getByRole('button',{name:'取消',exact:true});
 for(const [button,legend] of [[panel.getByRole('button',{name:'共用固定費を追加'}),'共用固定費を追加'],[panel.getByRole('button',{name:/架空家賃.*編集/}),'共用固定費を編集']]){
  await button.click();
  const heading=panel.locator('legend');await expect(heading).toHaveText(legend);await expect(heading).toBeFocused();await expect(heading).toBeInViewport();
  await panel.getByLabel('名称').fill('架空編集中');await expect(panel.getByLabel('名称')).toHaveValue('架空編集中');await cancel.click();
 }
 await panel.getByText('既存の確定費の照合候補 2件',{exact:true}).click();
 await panel.getByRole('button',{name:'「架空年会費」の登録案を作成'}).click();
 await expect(panel.locator('legend')).toBeFocused();await expect(panel.locator('legend')).toBeInViewport();
 await expect(panel.getByLabel('名称')).toHaveValue('架空年会費');
 expect(await page.evaluate(()=>window.fixedTest.saveCount())).toBe(0);
});


test('月払い・年払いの支払日と費目を編集を開かず確認できる',async({page})=>{
 await page.setViewportSize({width:390,height:664});
 for(const mode of ['', '&readOnly']){
  await page.goto('/tests/shared-fixed-costs-fixture.html?paymentDetails'+mode);
  const panel=page.getByRole('region',{name:'家計簿の共用固定費'});
  await panel.getByRole('button',{name:'家計簿に接続'}).click();
  const monthly=panel.locator('ul.upcoming li').filter({hasText:'架空家賃'}),annual=panel.locator('ul.upcoming li').filter({hasText:'架空年会費'});
  await expect(monthly).toContainText('毎月25日 ・ 住居');
  await expect(annual).toContainText('毎年2月末（31日設定） ・ 通信');
  await expect(annual).not.toContainText('2月31日');
  await expect(annual).toContainText('停止中');
  await expect(panel.locator('legend')).toHaveCount(0);
  expect(await page.evaluate(()=>window.fixedTest.saveCount())).toBe(0);
 }
});


test('固定費入力を保持して画面移動を取消でき、未変更時は警告しない',async({page})=>{
 await page.goto('/tests/shared-fixed-costs-fixture.html?navigation');
 const panel=page.getByRole('region',{name:'家計簿の共用固定費'}),connect=panel.getByRole('button',{name:'家計簿に接続'}),home=page.getByRole('button',{name:'ホームへ移動'}),memo=page.getByRole('button',{name:'生活メモへ移動'}),back=page.getByRole('button',{name:'固定費へ移動'});
 await connect.click();await panel.getByRole('button',{name:/架空家賃.*編集/}).click();
 const amount=panel.getByLabel('金額（円）');await amount.fill('110000');
 for(const move of [home,memo]){page.once('dialog',async d=>{expect(d.message()).toContain('未保存の固定費入力');await d.dismiss()});await move.click();await expect(amount).toHaveValue('110000')}
 await amount.fill('100000');await home.click();await expect(panel).toHaveCount(0);
 await back.click();await connect.click();await panel.getByRole('button',{name:'共用固定費を追加'}).click();await panel.getByLabel('名称').fill('架空の新規');
 page.once('dialog',async d=>{expect(d.message()).toContain('未保存の固定費入力');await d.accept()});await memo.click();await expect(panel).toHaveCount(0);
 await back.click();await connect.click();await expect(panel.getByText('100,000円/月',{exact:true}).first()).toBeVisible();expect(await page.evaluate(()=>window.fixedTest.saveCount())).toBe(0);
});

test('画面復帰でのみ固定費を再取得し、短時間・編集中・保存不明・切断中は取得しない',async({page})=>{
 const start=Date.parse('2026-12-10T01:00:00Z');
 await page.clock.setFixedTime(new Date(start));
 await page.goto('/tests/shared-fixed-costs-fixture.html');
 const panel=page.getByRole('region',{name:'家計簿の共用固定費'});
 const count=()=>page.evaluate(()=>window.fixedTest.loadCount());
 const at=async(minutes,state='visible')=>{
  await page.clock.setFixedTime(new Date(start+minutes*60_000));
  await page.evaluate(visibility=>{
   Object.defineProperty(document,'visibilityState',{configurable:true,value:visibility});
   document.dispatchEvent(new Event('visibilitychange'));
  },state);
 };
 await at(1);expect(await count()).toBe(0);
 await panel.getByRole('button',{name:'家計簿に接続'}).click();
 await expect(panel.getByText('100,000円/月',{exact:true}).first()).toBeVisible();
 expect(await count()).toBe(1);
 await page.evaluate(()=>window.fixedTest.edit(120000));
 await at(1.5);expect(await count()).toBe(1);
 await at(2,'hidden');expect(await count()).toBe(1);
 await at(2);await expect(panel.getByText('120,000円/月',{exact:true}).first()).toBeVisible();
 expect(await count()).toBe(2);
 await at(2);expect(await count()).toBe(2);
 await panel.getByRole('button',{name:/架空家賃.*編集/}).click();
 await panel.getByLabel('金額（円）').fill('130000');
 await at(3);expect(await count()).toBe(2);
 await expect(panel.getByLabel('金額（円）')).toHaveValue('130000');
 await page.evaluate(()=>window.fixedTest.fail());
 page.once('dialog',d=>d.accept());await panel.getByRole('button',{name:'共用固定費を保存'}).click();
 await expect(panel.getByRole('alert')).toContainText('保存結果を確認できませんでした');
 await at(4);expect(await count()).toBe(2);
 await expect(panel.getByLabel('金額（円）')).toHaveValue('130000');
 await panel.getByRole('button',{name:'最新の固定費を取得'}).click();
 await expect(panel.getByRole('button',{name:'取消',exact:true})).toBeEnabled();
 page.once('dialog',d=>d.accept());await panel.getByRole('button',{name:'取消',exact:true}).click();
 expect(await count()).toBe(3);
 await page.evaluate(()=>window.fixedTest.failLoad());
 await at(5);await expect(panel.getByRole('alert')).toBeVisible();
 await expect(panel.getByText('最新の固定費は未取得です。')).toBeVisible();
 expect(await count()).toBe(4);
 await at(5);expect(await count()).toBe(4);
 await at(6);await expect(panel.getByText('120,000円/月',{exact:true}).first()).toBeVisible();
 expect(await count()).toBe(5);
 await panel.getByRole('button',{name:'接続を解除'}).click();
 await expect(panel.getByRole('button',{name:'家計簿に接続'})).toBeVisible();
 await at(7);expect(await count()).toBe(5);
 expect(await page.evaluate(()=>window.fixedTest.saveCount())).toBe(1);
});

test('共用固定費は成功した取得時刻を示し、失敗後は古い金額や時刻を残さない',async({page})=>{
 await page.setViewportSize({width:320,height:568});
 await page.clock.setFixedTime(new Date('2026-12-10T04:00:00Z'));
 await page.goto('/tests/shared-fixed-costs-fixture.html');
 const panel=page.getByRole('region',{name:'家計簿の共用固定費'});
 await panel.getByRole('button',{name:'家計簿に接続'}).click();
 await expect(panel.getByText('最終取得：2026/12/10 13:00:00（日本時間）',{exact:true})).toBeVisible();
 const initial=await page.evaluate(()=>window.fixedTest.loadCount());
 await page.clock.setFixedTime(new Date('2026-12-10T04:00:30Z'));
 await page.evaluate(()=>window.fixedTest.edit(123000));
 await expect(panel.getByText('100,000円/月',{exact:true}).first()).toBeVisible();
 expect(await page.evaluate(()=>window.fixedTest.loadCount())).toBe(initial);
 await panel.getByRole('button',{name:'最新の固定費を取得'}).click();
 await expect(panel.getByText('最終取得：2026/12/10 13:00:30（日本時間）',{exact:true})).toBeVisible();
 await expect(panel.getByText('123,000円/月',{exact:true}).first()).toBeVisible();
 await page.evaluate(()=>window.fixedTest.failLoad());
 await panel.getByRole('button',{name:'最新の固定費を取得'}).click();
 await expect(panel.getByRole('alert')).toBeVisible();
 await expect(panel.getByText(/^最終取得：/)).toHaveCount(0);
 await expect(panel.getByText('123,000円/月',{exact:true})).toHaveCount(0);
 await expect(panel.getByText('最新の固定費は未取得です。',{exact:true})).toBeVisible();
 expect(await page.evaluate(()=>window.fixedTest.loadCount())).toBe(initial+2);
 expect(await page.evaluate(()=>window.fixedTest.saveCount())).toBe(0);
});


test('共用固定費の年間合計は月払い12か月と有効な年払いのみ、停止・見積もり・支払実績を含まない',async({page,baseURL})=>{
 await page.route('**/*',r=>new URL(r.request().url()).origin===new URL(baseURL).origin?r.continue():r.abort());
 await page.setViewportSize({width:320,height:568});
 await page.goto('/tests/shared-fixed-costs-fixture.html?annualTotals');
 const panel=page.getByRole('region',{name:'家計簿の共用固定費'});
 const value=label=>panel.getByText(label,{exact:true}).locator('xpath=following-sibling::dd[1]');
 await panel.getByRole('button',{name:'家計簿に接続'}).click();
 await expect(value('月払い合計')).toHaveText('100,000円/月');
 await expect(value('年払い合計')).toHaveText('12,012円/年');
 await expect(value('年間合計（月払い×12＋年払い）')).toHaveText('1,212,012円/年');
 await expect(value('月平均')).toHaveText('101,001円/月');
 await expect(panel.getByText('年間合計は有効な固定費の予定額です。',{exact:false})).toBeVisible();
 await panel.getByRole('button',{name:/架空保険年払い.*編集/}).click();
 await panel.getByLabel('予定に含める').uncheck();
 page.once('dialog',d=>d.accept());await panel.getByRole('button',{name:'共用固定費を保存'}).click();
 await expect(value('年払い合計')).toHaveText('0円/年');
 await expect(value('年間合計（月払い×12＋年払い）')).toHaveText('1,200,000円/年');
 await expect(value('月平均')).toHaveText('100,000円/月');
 expect(await page.evaluate(()=>window.fixedTest.saveCount())).toBe(1);
 for(const width of [320,390]){await page.setViewportSize({width,height:844});expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1)).toBe(true)}
 await page.evaluate(()=>window.fixedTest.failLoad());
 await panel.getByRole('button',{name:'最新の固定費を取得'}).click();
 await expect(panel.getByRole('alert')).toBeVisible();
 await expect(value('年間合計（月払い×12＋年払い）')).toHaveCount(0);
});

test('保存結果不明：同じ更新時刻でも他端末の内容が違えば再保存を許可しない',async({page})=>{
 await page.setViewportSize({width:320,height:568});
 await page.goto('/tests/shared-fixed-costs-fixture.html?versionConflict');
 const panel=page.getByRole('region',{name:'家計簿の共用固定費'});
 await panel.getByRole('button',{name:'家計簿に接続'}).click();
 await panel.getByRole('button',{name:/架空家賃.*編集/}).click();
 await panel.getByLabel('金額（円）').fill('110000');
 await page.evaluate(()=>window.fixedTest.fail());
 page.once('dialog',d=>d.accept());await panel.getByRole('button',{name:'共用固定費を保存'}).click();
 await expect(panel.getByRole('alert')).toContainText('保存結果を確認できませんでした');
 await panel.getByRole('button',{name:'最新の固定費を取得'}).click();
 await expect(panel.getByRole('button',{name:'共用固定費を保存'})).toBeEnabled();
 await page.evaluate(()=>window.fixedTest.fail());
 page.once('dialog',d=>d.accept());await panel.getByRole('button',{name:'共用固定費を保存'}).click();
 await page.evaluate(()=>window.fixedTest.edit(120000));
 await panel.getByRole('button',{name:'最新の固定費を取得'}).click();
 await expect(panel.getByRole('alert')).toContainText('最新の固定費は入力内容と異なります');
 await expect(panel.getByLabel('金額（円）')).toHaveValue('110000');
 await expect(panel.getByRole('button',{name:'共用固定費を保存'})).toBeDisabled();
 await expect(panel.getByRole('button',{name:'取消',exact:true})).toBeEnabled();
 expect(await page.evaluate(()=>window.fixedTest.saveCount())).toBe(2);
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1)).toBe(true);
});
