import {expect,test} from '@playwright/test';
import {syntheticJapanesePng} from './ocr-fixture.js';

const first='会社名: 架空設備\nTEL: 03-0000-1000';
const second='会社名: 架空清掃\nTEL: 03-0000-2000';
const third='会社名: 架空電気\nTEL: 03-0000-3000';
async function openFixture(page,query=''){
 await page.goto('/tests/ocr-bulk-append-selection-fixture.html'+query);
 const dialog=page.getByRole('dialog',{name:'画像からまとめて登録'});
 await dialog.getByLabel('一括認識テキスト（貼り付け可）').fill(first+'\n'+second);
 await dialog.getByRole('button',{name:'候補を抽出する'}).click();
 const a=dialog.getByRole('checkbox',{name:'連絡先：架空設備'});
 const b=dialog.getByRole('checkbox',{name:'連絡先：架空清掃'});
 await a.check();
 await b.check();
 return {dialog,a,b};
}
test('別のページを追加しても選択済みは残り、重複した候補だけ選択を外す',async({page})=>{
 const {dialog,a,b}=await openFixture(page);
 await dialog.getByText('別のページの文字を追加',{exact:true}).click();
 const source=dialog.getByLabel('追加するページの文字');
 const append=dialog.getByRole('button',{name:'候補に追加する'});
 await source.fill(third);
 await append.click();
 await expect(a).toBeChecked({timeout:1500});
 await expect(b).toBeChecked();
 await expect(dialog.getByRole('checkbox',{name:'連絡先：架空電気'})).not.toBeChecked();
 await source.fill('会社名: 架空別窓口\nTEL: 03-0000-1000');
 await append.click();
 await expect(a).toBeDisabled();
 await expect(a).not.toBeChecked();
 await expect(b).toBeChecked();
 await expect(dialog.getByRole('button',{name:'選択した 1 件を登録',exact:true})).toBeEnabled();
 await expect(dialog.getByText(/内容の確認が必要になった候補/)).toBeVisible();
});
test('別の画像を認識しても、変更のない選択済み候補は残す',async({page})=>{
 const encoded=JSON.stringify(third).replace(/[^\x00-\x7f]/g,c=>'\\u'+c.charCodeAt(0).toString(16).padStart(4,'0'));
 await page.route('**/ocr/tesseract.min.js',route=>route.fulfill({contentType:'application/javascript',body:
  `window.Tesseract={createWorker:async()=>({setParameters:async()=>{},recognize:async()=>({data:{text:${encoded}}}),terminate:async()=>{}})};`
 }));
 const {dialog,a,b}=await openFixture(page);
 await dialog.getByText('別の画像を追加・読み取り設定',{exact:true}).click();
 await dialog.getByLabel('まとめて読み取る画像').setInputFiles({name:'synthetic.png',mimeType:'image/png',buffer:Buffer.from(syntheticJapanesePng,'base64')});
 await expect(dialog.getByRole('checkbox',{name:'連絡先：架空電気'})).toBeVisible();
 await expect(a).toBeChecked({timeout:1500});
 await expect(b).toBeChecked();
});

test('登録に失敗しても小画面の登録ボタン付近で理由が分かり、入力と選択を残す',async({page})=>{
 await page.goto('/tests/ocr-bulk-append-selection-fixture.html?save=fail-then-retry');
 const dialog=page.getByRole('dialog',{name:'画像からまとめて登録'});
 await dialog.getByLabel('一括認識テキスト（貼り付け可）').fill(first+'\n'+second);
 await dialog.getByRole('button',{name:'候補を抽出する'}).click();
 const candidate=dialog.locator('article.bulk-candidate').filter({hasText:'架空設備'});
 await candidate.getByText('候補を修正・元の文字を確認').click();
 const phone=candidate.getByLabel('電話番号',{exact:true});
 await phone.fill('03-0000-1010');
 const selected=dialog.getByRole('checkbox',{name:'連絡先：架空設備'});
 await selected.check();
 const footer=dialog.getByLabel('登録操作');
 const save=footer.getByRole('button',{name:'選択した 1 件を登録'});
 await candidate.getByRole('button',{name:'この候補を登録する',exact:true}).click();
 const issue=footer.getByRole('alert');
 await expect(issue).toContainText('同期状態を確認してください',{timeout:2000});
 await expect(issue).toBeInViewport();
 await expect(selected).toBeChecked();
 await expect(phone).toHaveValue('03-0000-1010');
 await expect(save).toBeEnabled();
 await save.click();
 await expect(issue).toContainText('登録を確認できませんでした');
 await expect(selected).toBeChecked();
 await expect(phone).toHaveValue('03-0000-1010');
 await save.click();
 await expect(issue).toHaveCount(0);
 await expect(candidate).toHaveCount(0);
 await expect(dialog.locator('article.bulk-candidate')).toContainText('架空清掃');
});

test('関連情報が変わったら登録を止め、照合後に最新の反映先を表示する',async({page})=>{
 await page.goto('/tests/ocr-bulk-append-selection-fixture.html');
 const dialog=page.getByRole('dialog',{name:'画像からまとめて登録'});
 const source=dialog.getByLabel('一括認識テキスト（貼り付け可）');
 await source.fill([first,second,third].join('\n'));
 await dialog.getByRole('button',{name:'候補を抽出する'}).click();
 const selected=dialog.getByRole('checkbox',{name:'連絡先：架空設備'});
 await selected.check();
 const save=dialog.getByRole('button',{name:'選択した 1 件を登録',exact:true});
 await expect(save).toBeEnabled();
 const changed=dialog.getByText('同期中に関連情報が更新されました。最新データと照合してください。',{exact:true});
 await expect(changed).toHaveCount(0);
 await page.evaluate(()=>window.fixtureSetBulkRows([{kind:'contacts',key:'contacts~other',revision:1,data:{id:'other',name:'無関係な架空窓口',phone:'03-0000-1999'}}]));
 await expect(save).toBeEnabled();
 await expect(changed).toHaveCount(0);
 await page.evaluate(()=>window.fixtureSetBulkRows([{kind:'contacts',key:'contacts~peer',revision:2,data:{id:'peer',name:'架空設備',phone:'03-0000-1999'}}]));
 await expect(changed).toBeVisible();
 await expect(save).toBeDisabled();
 await dialog.getByRole('button',{name:'最新データと照合',exact:true}).click();
 await expect(changed).toHaveCount(0);
 await expect(selected).not.toBeChecked();
 await expect(dialog.getByText('現在：03-0000-1999',{exact:true})).toBeVisible();
});

test('対応外の画像から貼り付けへ移動しても元の候補を失わない',async({page})=>{
 const {dialog,a,b}=await openFixture(page);
 await dialog.getByText('別の画像を追加・読み取り設定',{exact:true}).click();
 await dialog.getByLabel('まとめて読み取る画像').setInputFiles({
  name:'synthetic.heic',mimeType:'image/heic',buffer:Buffer.from('synthetic unsupported image'),
 });
 await expect(dialog.getByRole('alert')).toContainText('認識テキスト欄に貼り付け');
 const fallback=dialog.getByRole('button',{name:'画像の代わりに文字を貼り付ける',exact:true});
 await fallback.click();
 const paste=dialog.getByLabel('追加するページの文字');
 await expect(paste).toBeFocused();
 await expect(paste).toBeInViewport();
 await expect(a).toBeChecked();
 await expect(b).toBeChecked();
 await paste.fill(third);
 await dialog.getByRole('button',{name:'候補に追加する'}).click();
 await expect(dialog.getByRole('checkbox',{name:'連絡先：架空電気'})).not.toBeChecked();
 await expect(a).toBeChecked();
 await expect(b).toBeChecked();
});

test('候補がないときは貼り付けの主入力へ移動する',async({page})=>{
 await page.goto('/tests/ocr-bulk-append-selection-fixture.html');
 const dialog=page.getByRole('dialog',{name:'画像からまとめて登録'});
 await dialog.getByLabel('まとめて読み取る画像').setInputFiles({
  name:'synthetic.heic',mimeType:'image/heic',buffer:Buffer.from('synthetic unsupported image'),
 });
 await dialog.getByRole('button',{name:'画像の代わりに文字を貼り付ける',exact:true}).click();
 const source=dialog.getByLabel('一括認識テキスト（貼り付け可）');
 await expect(source).toBeFocused();
 await expect(source).toBeInViewport();
});

test('候補欄を修正しても、登録先と内容が変わらない別の選択は残る',async({page})=>{
 const {dialog,a,b}=await openFixture(page);
 const candidate=dialog.locator('article.bulk-candidate').filter({hasText:'架空清掃'});
 await candidate.getByText('候補を修正・元の文字を確認',{exact:true}).click();
 const phone=candidate.getByLabel('電話番号',{exact:true});
 await phone.fill('03-0000-2010');
 await expect(a).toBeChecked({timeout:1500});
 await expect(b).not.toBeChecked();
 await expect(dialog.getByRole('button',{name:'選択した 1 件を登録',exact:true})).toBeEnabled();
 await b.check();
 await phone.fill('03-0000-1000');
 await expect(a).not.toBeChecked();
 await expect(a).toBeDisabled();
 await expect(b).not.toBeChecked();
 await expect(dialog.getByRole('button',{name:'選択した 0 件を登録',exact:true})).toBeDisabled();
});

test('商品の登録先を変更しても、無関係な連絡先の選択は残る',async({page})=>{
 await page.goto('/tests/ocr-bulk-append-selection-fixture.html');
 await page.evaluate(()=>window.fixtureSetBulkRows([{kind:'items',key:'items~desk',revision:1,
  data:{id:'desk',name:'架空の既存机',category:'家具・家電',status:'検討中',offers:[]}}]));
 const dialog=page.getByRole('dialog',{name:'画像からまとめて登録'});
 await dialog.getByLabel('一括認識テキスト（貼り付け可）').fill(first+'\n\n商品名: 架空テーブル\n型番: TEST-001\n税込価格: 18490円');
 await dialog.getByRole('button',{name:'候補を抽出する'}).click();
 const contact=dialog.getByRole('checkbox',{name:'連絡先：架空設備'});
 const item=dialog.getByRole('checkbox',{name:'購入候補：架空テーブル'});
 await contact.check();
 await item.check();
 await dialog.getByLabel('購入候補の登録先').selectOption('items~desk');
 await expect(contact).toBeChecked({timeout:1500});
 await expect(item).not.toBeChecked();
 await expect(dialog.getByText('反映先：架空の既存机（購入候補を追加）',{exact:true})).toBeVisible();
 await expect(dialog.getByRole('button',{name:'選択した 1 件を登録',exact:true})).toBeEnabled();
});

test('更新項目を変更しても、無関係な連絡先の選択は残る',async({page})=>{
 await page.goto('/tests/ocr-bulk-append-selection-fixture.html');
 await page.evaluate(()=>window.fixtureSetBulkRows([{kind:'contacts',key:'contacts~peer',revision:1,
  data:{id:'peer',name:'架空清掃',phone:'03-0000-2999'}}]));
 const dialog=page.getByRole('dialog',{name:'画像からまとめて登録'});
 await dialog.getByLabel('一括認識テキスト（貼り付け可）').fill(first+'\n'+second+'\nURL: https://example.com/');
 await dialog.getByRole('button',{name:'候補を抽出する'}).click();
 const a=dialog.getByRole('checkbox',{name:'連絡先：架空設備'});
 const b=dialog.getByRole('checkbox',{name:'連絡先：架空清掃'});
 await a.check();
 await b.check();
 await dialog.getByRole('checkbox',{name:'電話番号を更新',exact:true}).uncheck();
 await expect(a).toBeChecked({timeout:1500});
 await expect(b).not.toBeChecked();
 await expect(b).toBeEnabled();
 await expect(dialog.getByRole('button',{name:'選択した 1 件を登録',exact:true})).toBeEnabled();
 await expect(dialog.getByText('保持する入力済み項目：電話番号',{exact:true})).toBeVisible();
});


test('手動候補を追加しても別の確認済み候補は選択を保持する',async({page})=>{
 const {dialog,a,b}=await openFixture(page);
 await dialog.getByText('候補を手動で追加',{exact:true}).click();
 await dialog.getByRole('button',{name:'連絡先候補を手動追加',exact:true}).click();
 await expect(a).toBeChecked();await expect(b).toBeChecked();
 await expect(dialog.getByRole('checkbox',{name:'連絡先：名前未入力'})).not.toBeChecked();
 await expect(dialog.getByRole('button',{name:'選択した 2 件を登録',exact:true})).toBeEnabled();
});

test('金額だけの候補を追加しても無関係な連絡先の選択は残る',async({page})=>{
 const {dialog,a,b}=await openFixture(page);
 await dialog.getByText('別のページの文字を追加',{exact:true}).click();
 await dialog.getByLabel('追加するページの文字').fill('税込 18,490円');
 await dialog.getByRole('button',{name:'候補に追加する'}).click();
 await dialog.getByRole('button',{name:/^18,490円を使う/}).click();
 await expect(a).toBeChecked();await expect(b).toBeChecked();
 await expect(dialog.getByRole('checkbox',{name:'購入候補：名前未入力'})).not.toBeChecked();
 await expect(dialog.getByRole('button',{name:'選択した 2 件を登録',exact:true})).toBeEnabled();
});

test('途中の候補を除外しても、内容が変わらない他の候補の選択を保持する',async({page})=>{
 await page.setViewportSize({width:320,height:568});
 const {dialog,a,b}=await openFixture(page,'?save=capture');
 await dialog.getByText('別のページの文字を追加',{exact:true}).click();
 await dialog.getByLabel('追加するページの文字').fill(third);
 await dialog.getByRole('button',{name:'候補に追加する'}).click();
 const c=dialog.getByRole('checkbox',{name:'連絡先：架空電気'});
 await c.check();
 const middle=dialog.locator('article.bulk-candidate').filter({hasText:'架空清掃'});
 await middle.getByText('候補を修正・元の文字を確認').click();
 await middle.getByRole('button',{name:'この候補を除外'}).click();
 await expect(b).toHaveCount(0);
 await expect(a).toBeChecked({timeout:1500});
 await expect(c).toBeChecked();
 const save=dialog.getByRole('button',{name:'選択した 2 件を登録',exact:true});
 await expect(save).toBeEnabled();
 await save.click();
 await expect.poll(()=>page.evaluate(()=>window.fixtureSavedBulk?.map(change=>change.record.data.name).sort())).toEqual(['架空設備','架空電気'].sort());
});

test('部分登録後は旧全文を再抽出せず残りの候補と新規入力を保護する',async({page})=>{
 await page.setViewportSize({width:320,height:568});
 const {dialog}=await openFixture(page,'?save=capture');
 await dialog.locator('article.bulk-candidate').filter({hasText:'架空設備'}).getByRole('button',{name:'この候補を登録する'}).click();
 await expect(dialog.getByText(/1件を共有ノートに反映しました/)).toBeVisible();
 await expect(dialog.getByRole('checkbox',{name:'連絡先：架空設備'})).toHaveCount(0);
 await expect(dialog.getByRole('checkbox',{name:'連絡先：架空清掃'})).toBeVisible();
 await dialog.getByText('Webページの文字を貼り付け・認識結果を修正',{exact:true}).click();
 const raw=dialog.getByLabel('一括認識テキスト（貼り付け可）');
 await expect(raw).toHaveJSProperty('readOnly',true);
 await expect(raw).toHaveValue(first+'\n'+second);
 await expect(dialog.getByRole('button',{name:'候補を抽出する'})).toBeDisabled();
 const reset=dialog.getByRole('button',{name:'認識全文を破棄して新しい入力を始める'});
 page.once('dialog',d=>d.dismiss());await reset.click();
 await expect(dialog.getByRole('checkbox',{name:'連絡先：架空清掃'})).toBeVisible();
 await expect(raw).toHaveJSProperty('readOnly',true);
 await dialog.getByText('別のページの文字を追加',{exact:true}).click();
 await dialog.getByLabel('追加するページの文字').fill(third);
 await dialog.getByRole('button',{name:'候補に追加する'}).click();
 await expect(dialog.getByRole('checkbox',{name:'連絡先：架空電気'})).toBeVisible();
 await expect(dialog.getByRole('checkbox',{name:'連絡先：架空設備'})).toHaveCount(0);
 // Changing classification is an explicit reset, never a reclassification of saved evidence.
 const mode=dialog.getByRole('combobox',{name:/読み取り対象/});
 page.once('dialog',d=>d.dismiss());await mode.selectOption('contacts');
 await expect(mode).toHaveValue('auto');await expect(dialog.getByRole('checkbox',{name:'連絡先：架空電気'})).toBeVisible();
 page.once('dialog',d=>d.accept());await mode.selectOption('contacts');
 await expect(raw).toHaveJSProperty('readOnly',false);await expect(raw).toHaveValue('');
 await expect(dialog.locator('article.bulk-candidate')).toHaveCount(0);
 await raw.fill(third);await dialog.getByRole('button',{name:'候補を抽出する'}).click();
 await expect(dialog.getByRole('checkbox',{name:'連絡先：架空電気'})).toBeVisible();
 await expect(dialog.getByRole('checkbox',{name:'連絡先：架空設備'})).toHaveCount(0);
});

test('部分登録後に残りを除外しても登録済み金額や旧文字を復活させない',async({page})=>{
 await page.setViewportSize({width:320,height:568});
 await page.goto('/tests/ocr-bulk-append-selection-fixture.html?save=capture');
 const dialog=page.getByRole('dialog',{name:'画像からまとめて登録'});
 const raw=dialog.getByLabel('一括認識テキスト（貼り付け可）');
 await raw.fill('商品名: 架空照明\n型番: LIGHT-001\n税込価格: 5000円\n\n商品名: 架空冷蔵庫\n型番: FRIDGE-001\n税込価格: 8990円');
 await dialog.getByRole('button',{name:'候補を抽出する'}).click();
 const lightLabel=dialog.getByRole('checkbox',{name:'購入候補：架空照明',exact:true}),fridgeLabel=dialog.getByRole('checkbox',{name:'購入候補：架空冷蔵庫',exact:true});
 const light=lightLabel.locator('xpath=ancestor::article[1]'),fridge=fridgeLabel.locator('xpath=ancestor::article[1]');
 await expect(lightLabel).toHaveCount(1);await expect(fridgeLabel).toHaveCount(1);
 await light.getByRole('button',{name:'この候補を登録する'}).click();
 await expect.poll(()=>page.evaluate(()=>window.fixtureSavedBulk?.map(change=>change.record.data.name))).toEqual(['架空照明']);
 await expect(lightLabel).toHaveCount(0);await expect(fridgeLabel).toBeVisible();
 await fridge.getByText('候補を修正・元の文字を確認').click();
 await fridge.getByRole('button',{name:'この候補を除外'}).click();
 await expect(dialog.locator('article.bulk-candidate')).toHaveCount(0);
 await expect(dialog.getByRole('region',{name:'読み取れた金額'})).toHaveCount(0);
 await expect(raw).toHaveJSProperty('readOnly',true);
 await dialog.getByText('候補を手動で追加',{exact:true}).click();
 await dialog.getByRole('button',{name:'連絡先候補を手動追加'}).click();
 await expect(dialog.getByText(/自動分類できなかったテキスト/)).toHaveCount(0);
 await expect(dialog.getByRole('region',{name:'読み取れた金額'})).toHaveCount(0);
 await expect.poll(()=>page.evaluate(()=>window.fixtureSavedBulk?.map(change=>change.record.data.name))).toEqual(['架空照明']);
});
