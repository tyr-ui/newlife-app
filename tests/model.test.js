import './counters-rail.test.js';
import './post-move-write-plan.test.js';
import './post-move-ui-state.test.js';
import './post-move-mode.test.js';
import './todo-classification.test.js';
import './cleanup-plan.test.js';
import './quick-create-review.test.js';
import './trash-retention.test.js';
import './live-ai-consult.test.js';
import './home-mode-preference.test.js';
import './network-check-groups.test.js';
import './wishlist.test.js';
import assert from 'node:assert/strict';
import {preparationRows,filterPreparation,preparationPatch,preparationStage,preparationAreas,preparationAssignees,preparationDuplicateNames,preparationSuggestions} from '../src/preparation.js';
import {paddleResult,createPaddleSession} from '../src/paddle-ocr-adapter.js';
import {spatialPriceHints} from '../src/ocr-spatial-price.js';
import { test } from 'node:test';
import { parseScreenshot,intakePatch,extractPriceHints } from '../src/screenshot-intake.js';
import { comparisonUrl, itemComparisonUrl } from '../src/comparison-links.js';
import { checkScreenshotImage, ocrImageSize, screenshotImageType } from '../src/screenshot-ocr.js';
import { itemStatusPatch, taskProgressPatch, hasEstimate, missingEstimateCount, canAdoptOfferBudget, purchaseDisplayGroup, purchaseAmountPresentation, actualPriceHint, itemDisplayStatus, ownedWithPendingPurchase, listComplete, listDefaultStatus, listMatchesStatus, backupFiles, budget, budgetBreakdown, purchaseIssues, purchaseOverview, createBackup, effectiveDay, sortByEffectiveDay, pack, parseImport, recordKey, safeUrl, validDay, validateImage } from '../src/model.js';
import { floorplan, legacyFixture } from './fixtures.js';
import {normalizeLayout,moveItem,defaultTabs,homeSections} from '../src/layout-preferences.js';
import { suggestedPurchaseCategory, formatPurchaseHandoff } from '../src/purchase-transfer.js';

test('旧v1の全件・ID・候補・未知の項目を往復できる', () => {
  const source = legacyFixture();
  const records = parseImport(JSON.stringify(source));
  assert.equal(records.length, 265);
  assert.deepEqual(JSON.parse(JSON.stringify(createBackup(records))).data, source);
  assert.deepEqual(parseImport(backupFiles(records)[0]), records);
  assert.equal(recordKey('items', 'item/1'), 'items~item%2F1');
});

test('ゴミ箱と451件以上のデータを分割バックアップから全件復元できる', () => {
  const original = parseImport(JSON.stringify(legacyFixture()));
  original.find((entry) => entry.kind === 'tasks').deleted = true;
  for (let i = 0; i < 200; i++) original.push({ kind: 'items', data: { id: `extra-${i}`, name: '架空の商品' } });
  const files = backupFiles(original);
  assert.equal(files.length, 2);
  const sorted = (records) => records.map((entry) => pack(entry)).sort((a, b) => a.key.localeCompare(b.key));
  assert.deepEqual(sorted(files.flatMap(parseImport)), sorted(original));
});

test('ファイルサイズによるバックアップ分割でも項目は欠落しない', () => {
  const records = Array.from({ length: 100 }, (_, index) => ({
    kind: 'guides', data: { id: `large-${index}`, detail: 'あ'.repeat(19_000) },
  }));
  const files = backupFiles(records);
  assert.equal(files.length, 2);
  assert.deepEqual(files.flatMap(parseImport), records);
});

test('不正な型、重複ID、サイズ超過を拒否し、nullと未知キーを保持する', () => {
  assert.throws(() => parseImport('{"schemaVersion":3}'), /v1/);
  assert.throws(() => parseImport('{"schemaVersion":1,"items":[{"id":"a"},{"id":"a"}]}'), /同一ID/);
  assert.throws(() => parseImport('{"schemaVersion":1,"items":[{"id":"a","owned":"true"}]}'), /型/);
  assert.throws(() => parseImport('{"schemaVersion":1,"meta":{"moveInConfirmed":"true"}}'), /型/);
  assert.throws(() => pack({ kind: 'guides', data: { id: 'a', detail: 'あ'.repeat(30_000) } }), /サイズ/);
  assert.throws(() => parseImport(' '.repeat(5_000_001)), /5 MB/);
  const source = '{"schemaVersion":1,"meta":{"__proto__":{"special":true}},"items":[{"id":"a","qty":null,"estimatedPrice":-1,"status":"","candidates":null}],"__proto__":{"demo":1}}';
  const backup = JSON.parse(backupFiles(parseImport(source))[0]);
  assert.deepEqual(backup.data.items, JSON.parse(source).items);
  assert.deepEqual(backup.data.meta['__proto__'], { special: true });
  assert.deepEqual(backup.data['__proto__'], { demo: 1 });
  assert.equal({}.special, undefined);
});

test('購入品の金額表示と購入対象を状態で出し分ける (#8/#10)', () => {
  // 対象内: 実額 > 仮予算 > 未入力（0円と混同しない）
  assert.deepEqual(purchaseAmountPresentation({status:'受取済み',purchasePlanned:true,estimatedPrice:5000,actualPrice:4200}),{target:true,label:'実額',amount:4200});
  assert.deepEqual(purchaseAmountPresentation({status:'検討中',purchasePlanned:true,estimatedPrice:5000,actualPrice:null}),{target:true,label:'仮予算',amount:5000});
  assert.deepEqual(purchaseAmountPresentation({status:'検討中',purchasePlanned:true,estimatedPrice:null,actualPrice:null}),{target:true,label:'仮予算',amount:null});
  assert.deepEqual(purchaseAmountPresentation({status:'受取済み',purchasePlanned:true,actualPrice:0,actualPriceRecorded:true}),{target:true,label:'実額',amount:0});
  // 対象外・見送り: 記録済み金額は消さず集計外と明示する
  assert.deepEqual(purchaseAmountPresentation({status:'受取済み',purchasePlanned:false,actualPrice:4200}),{target:false,label:'実額（集計外）',amount:4200});
  assert.deepEqual(purchaseAmountPresentation({status:'見送り',purchasePlanned:true,estimatedPrice:5000}),{target:false,label:'仮予算（集計外）',amount:5000});
  assert.deepEqual(purchaseAmountPresentation({status:'検討中',purchasePlanned:false}),{target:false,label:'予算対象外',amount:null});
  // 実額欄の案内は購入の進み具合で切り替わる（欄自体は常時編集可）
  assert.match(actualPriceHint({status:'検討中',purchasePlanned:true,actualPrice:''}),/購入前は仮予算が基準/);
  assert.match(actualPriceHint({status:'注文済み',purchasePlanned:true,actualPrice:''}),/実額を入力してください/);
  assert.match(actualPriceHint({status:'受取済み',purchasePlanned:true,actualPrice:'4200'}),/実額で計上/);
  assert.match(actualPriceHint({status:'所有',purchasePlanned:true,actualPrice:''}),/所有品です/);
  assert.match(actualPriceHint({status:'受取済み',purchasePlanned:false,actualPrice:4200}),/購入対象外のため/);
  assert.match(actualPriceHint({status:'見送り',purchasePlanned:true,actualPrice:4200}),/見送りのため/);
});

test('品目合計を数量で再乗算せず、実額と仮予算を二重計上しない', () => {
  const rows = [
    { qty: 3, estimatedPrice: 10_000, actualPrice: 12_000, status: '受取済み', owned: true },
    { qty: 2, estimatedPrice: 5_000, actualPrice: null, status: '検討中' },
    { estimatedPrice: 8_000, owned: true, actualPrice: 4_000 },
    { estimatedPrice: 8_000, status: '見送り', purchasePlanned: true },
    { estimatedPrice: 6_000, owned: true, purchasePlanned: true },
    { estimatedPrice: 7_000, status: '注文済み', actualPrice: 0 },
    { estimatedPrice: 2_000, status: '受取済み', actualPrice: 0, actualPriceRecorded: true },
  ];
  assert.deepEqual(budget(rows), { initial: 30_000, actual: 12_000, pending: 18_000, missingActual: 1 });
  assert.equal(budget(legacyFixture().items).pending, 74 * 9000);
});

test('分類別の予算内訳はホーム合計と一致し、対象外・削除を除外する', () => {
  const rows=[
    {key:'a',kind:'items',data:{name:'冷蔵庫',category:'家具',estimatedPrice:80000,actualPrice:65000,status:'検討中'}},
    {key:'b',kind:'items',data:{name:'洗濯機',category:'家具',estimatedPrice:50000,status:'注文済み'}},
    {key:'c',kind:'items',data:{name:'日用品',estimatedPrice:1000,actualPrice:0,actualPriceRecorded:true}},
    {key:'d',kind:'items',data:{name:'見送り',estimatedPrice:500,status:'見送り'}},
    {key:'e',kind:'items',data:{name:'所有',estimatedPrice:8000,owned:true}},
    {key:'f',kind:'items',deleted:true,data:{name:'削除',estimatedPrice:999}},
    {key:'g',kind:'tasks',data:{estimatedPrice:999}},
    {key:'h',kind:'items',data:{name:'対象外',purchasePlanned:false,estimatedPrice:999}},
  ];
  const groups=budgetBreakdown(rows);
  assert.equal(groups.length,2);
  const furniture=groups.find(group=>group.category==='家具');
  assert.deepEqual(furniture.sums,{initial:130000,actual:65000,pending:50000,missingActual:1});
  assert.deepEqual(groups.find(group=>group.category==='未分類').sums,{initial:1000,actual:0,pending:0,missingActual:0});
  assert.deepEqual(groups.flatMap(group=>group.items.map(row=>row.key)).sort(),['a','b','c']);
  for(const key of ['initial','actual','pending','missingActual'])assert.equal(groups.reduce((sum,group)=>sum+group.sums[key],0),budget(rows.filter(row=>row.kind==='items'&&!row.deleted).map(row=>row.data))[key]);
});

test('確定入居日の相対期限と固定日を扱う', () => {
  const meta = { moveInDate: '2028-03-01', moveInConfirmed: true };
  assert.equal(effectiveDay('tasks', { dueOffsetDays: -1 }, meta), '2028-02-29');
  assert.equal(effectiveDay('delivery', { dueOffsetDays: 0 }, meta), '2028-03-01');
  assert.equal(effectiveDay('tasks', { dueOffsetDays: -1 }, { ...meta, moveInConfirmed: false }), '');
  assert.equal(effectiveDay('tasks', { due: '2028-01-01', dueOffsetDays: -1 }, meta), '2028-01-01');
  assert.equal(effectiveDay('tasks', { due: '2028-02-31', dueOffsetDays: Number.MAX_SAFE_INTEGER }, meta), '');
  assert.equal(validDay('2027-02-29'), false);
});

test('間取りを画像の形式・バイト数・画素数で検証し、リンクに許可した方式だけを表示する', () => {
  assert.doesNotThrow(() => validateImage(floorplan));
  assert.throws(() => validateImage('data:image/svg+xml;base64,PHN2Zz4='), /PNG/);
  assert.throws(() => validateImage('data:image/png;base64,PHN2Zz4='), /拡張子/);
  assert.throws(() => validateImage('data:image/png;base64,' + 'A'.repeat(620_000)), /450 KiB/);
  const large = Buffer.from(floorplan.split(',')[1], 'base64');
  large.writeUInt32BE(4001, 16);
  large.writeUInt32BE(4000, 20);
  assert.throws(() => validateImage('data:image/png;base64,' + large.toString('base64')), /画素/);
  assert.equal(safeUrl('javascript:alert(1)'), '');
  assert.equal(safeUrl('//example.invalid/'), '');
  assert.equal(safeUrl('https://user:password@example.invalid/'), '');
  assert.equal(safeUrl('https://example.invalid/'), 'https://example.invalid/');
});

import { offerTotal, offerBudget, offerAfterPoints, summarizeOffers, validateOffers, feedbackMarker } from '../src/offers.js';
test('比較候補の不明額を0にせず、送料・手数料・値引きを含める',()=>{
  const o={id:'o1',product:'架空モデル',price:10000,shipping:1000,fees:500,discount:300,points:200};
  assert.equal(offerTotal(o),11200);
  assert.equal(offerTotal({...o,shipping:null}),null);
  assert.equal(offerTotal({...o,discount:99999}),null);
  assert.throws(()=>validateOffers([{...o,url:'javascript:alert(1)'}]),/URL/);
  assert.throws(()=>validateOffers([{...o,price:-1}]),/金額/);
  assert.throws(()=>validateOffers([o,o]),/ID/);
  assert.throws(()=>validateOffers([{...o,discount:99999}]),/値引き/);
  const records=[{kind:'items',data:{id:'a',name:'架空',estimatedPrice:3000,candidates:['従来候補'],offers:[o]}},{kind:'questions',data:{id:'q',title:'架空要望',to:feedbackMarker,current:'変更',checked:false}}];
  assert.deepEqual(parseImport(backupFiles(records)[0]),records);
  assert.equal(budget([records[0].data]).pending,3000);
});

import {completeChore,validateChore,choreStatus,choreOverview,consumableCategory,consumableTemplates,templateMatches,restockNeededRows,setRestockNeeded} from '../src/chores.js';
const chore={id:'chore1',title:'架空掃除',category:'掃除',interval:7,mode:'fixed',nextDue:'2026-12-01',active:true,assignee:'',notes:'',url:'',history:[]};
test('定期家事の固定周期・実施日周期・早期/遅延・重複・停止を扱う',()=>{
 validateChore(chore);
 assert.equal(completeChore(chore,'2026-12-03','a').nextDue,'2026-12-08');
 assert.equal(completeChore(chore,'2026-12-20','a').nextDue,'2026-12-22');
 assert.equal(completeChore(chore,'2026-11-30','a').nextDue,'2026-12-08');
 const actual=completeChore({...chore,mode:'done'},'2026-12-03','a');
 assert.equal(actual.nextDue,'2026-12-10');assert.deepEqual(actual.history,[['2026-12-03','2026-12-01','a']]);
 assert.throws(()=>completeChore(actual,'2026-12-03','b'),/完了済み/);
 assert.throws(()=>completeChore({...chore,active:false},'2026-12-03','a'),/停止/);
 assert.throws(()=>validateChore({...chore,interval:0}));assert.throws(()=>validateChore({...chore,nextDue:'2026-02-30'}));
 assert.equal(choreStatus(chore,'2026-12-02'),'期限超過');
 assert.equal(choreStatus(chore,'2026-12-01'),'今日が期限');
 assert.deepEqual(parseImport(backupFiles([{kind:'chores',data:actual}])[0]),[{kind:'chores',data:actual}]);
});

test('ホームの家事は期限超過・今日・7日先までを対象にし停止・削除・他分類を除く',()=>{
 const row=(key,nextDue,extra={})=>({key,kind:'chores',data:{...chore,nextDue},...extra});
 const rows=[row('later','2027-01-08'),row('soon','2027-01-07'),row('today','2026-12-31'),row('old','2026-12-01'),row('stopped','2026-12-01',{data:{...chore,active:false}}),row('deleted','2026-12-01',{deleted:true}),row('other','2026-12-01',{kind:'tasks'})];
 const report=choreOverview(rows,'2026-12-31');
 assert.deepEqual(report.due.map(r=>r.key),['old','today','soon']);
 assert.equal(report.overdue,1);assert.equal(report.today,1);
 assert.equal(choreOverview(rows,'2026-12-30').today,0);
});

test('購入漏れ確認は購入状況・対象・実額から判定し所有済みや見送りを除外',()=>{
 assert.deepEqual(purchaseIssues({status:'検討中',completed:true}),['buy']);
 assert.deepEqual(purchaseIssues({status:'注文済み',actualPrice:0}),['receive','amount']);
 assert.deepEqual(purchaseIssues({status:'受取済み',actualPrice:0,actualPriceRecorded:true}),[]);
 assert.deepEqual(purchaseIssues({status:'所有',owned:true}),[]);
 assert.deepEqual(purchaseIssues({status:'所有',owned:true,purchasePlanned:true}),['buy']);
 assert.deepEqual(purchaseIssues({status:'見送り',purchasePlanned:true}),[]);
 assert.deepEqual(purchaseIssues({status:'検討中',purchasePlanned:false}),[]);
 const rows=[{kind:'items',data:{status:'注文済み'}},{kind:'items',deleted:true,data:{status:'検討中'}},{kind:'tasks',data:{}}];
 const overview=purchaseOverview(rows);
 assert.equal(overview.buy.length,0);assert.equal(overview.receive.length,1);assert.equal(overview.amount.length,1);
});

test('消耗品の買い足しは明示状態のみ、残量確認完了と独立しバックアップで保持',()=>{
 const d={...chore,...consumableTemplates[0]};
 const marked=setRestockNeeded(d,true);
 assert.equal(marked.restockNeeded,true);
 assert.equal(d.restockNeeded,undefined);
 const checked=completeChore(marked,'2026-12-03','a');
 assert.equal(checked.restockNeeded,true);
 assert.equal(setRestockNeeded(checked,false).restockNeeded,false);
 assert.throws(()=>setRestockNeeded(chore,true));
 assert.throws(()=>setRestockNeeded({...marked,active:false},false));
 assert.throws(()=>validateChore({...marked,restockNeeded:'true'}));
 const row=(key,data,extra={})=>({key,kind:'chores',data,...extra});
 const rows=[row('a',marked),row('b',{...marked,active:false}),row('c',marked,{deleted:true}),row('d',d),row('e',marked,{kind:'items'})];
 assert.deepEqual(restockNeededRows(rows).map(r=>r.key),['a']);
 assert.deepEqual(templateMatches(rows,consumableTemplates[0]).map(r=>r.key),['a','b','d']);
 assert.deepEqual(parseImport(backupFiles([{kind:'chores',data:marked}])[0]),[{kind:'chores',data:marked}]);
});

test('画像認識候補は既存情報や実額を上書きせず曖昧な価格を採用しない',()=>{
  const contact=parseScreenshot('contacts','会社名: 架空管理会社\nTEL: 03-1234-5678\n営業時間: 9:00-17:00');
  assert.deepEqual(contact,{name:'架空管理会社',phone:'03-1234-5678',hours:'9:00-17:00'});
  assert.deepEqual(intakePatch('contacts',{name:'既存'},contact,'id'),{phone:'03-1234-5678',hours:'9:00-17:00'});
  const item=parseScreenshot('items','商品名: 洗濯機\nメーカー: 架空\n型番: ABC-123\n税込価格: 49,800円\n送料: 500円');
  assert.equal(item.price,49800);
  const previous={name:'既存洗濯機',actualPrice:10,estimatedPrice:20,offers:[]};
  const patch=intakePatch('items',previous,item,'id');
  assert.deepEqual(Object.keys(patch),['offers']);
  assert.equal(patch.offers[0].price,49800);
  assert.deepEqual(intakePatch('items',{...previous,...patch},item,'new-id'),{});
  assert.equal(parseScreenshot('items','価格: 500円\n価格: 800円').price,null);
  assert.throws(()=>checkScreenshotImage({type:'image/svg+xml',size:100}));
  assert.throws(()=>checkScreenshotImage({type:'image/png',size:13*1024*1024}));
  assert.doesNotThrow(()=>checkScreenshotImage({type:'image/png',size:100}));
});
test('価格.comの検索リンクは商品名と型番をエンコードしホストを固定する',()=>{
  const url=new URL(comparisonUrl({manufacturer:'架空',product:'AB/123?x=#'}));
  assert.equal(url.origin,'https://search.kakaku.com');
  assert.equal(decodeURIComponent(url.pathname),'/架空 AB/123?x=#/');
  assert.equal(url.search,'');
  assert.equal(url.hash,'');
  assert.equal(comparisonUrl({name:''}),'');
});

test('OCRのラベルと値が別行の場合や空白区切りも候補にする',()=>{
  const parsed=parseScreenshot('items','商品名\n冷蔵庫\nメーカー 架空メーカー\n型番\nAB-123\n税込価格 55000円');
  assert.equal(parsed.name,'冷蔵庫');
  assert.equal(parsed.manufacturer,'架空メーカー');
  assert.equal(parsed.product,'AB-123');
  assert.equal(parsed.price,55000);
});

test('一覧の商品比較は自由記述の候補条件、メーカー、メモではなく品目名だけを検索する',()=>{
  for(const name of ['電子レンジ','冷蔵庫','ロボット掃除機']){
    const url=new URL(itemComparisonUrl({name,product:'容量未定／機能は後で判断',manufacturer:'未定',notes:'架空メモ',store:'架空店'}));
    assert.equal(url.origin,'https://search.kakaku.com');
    assert.equal(decodeURIComponent(url.pathname),'/'+name+'/');
    assert.equal(url.search,'');
    assert.equal(url.hash,'');
  }
  assert.equal(itemComparisonUrl({name:'  ',product:'架空メモ'}),'');
  assert.equal(decodeURIComponent(new URL(comparisonUrl({manufacturer:'架空メーカー',product:'AB-123',notes:'架空メモ'})).pathname),'/架空メーカー AB-123/');
  assert.equal(comparisonUrl({manufacturer:'架空メーカー',product:'  '}),'');
});

import {parsePurchaseReview,purchaseReviewPreview,selectedPurchaseChanges} from '../src/purchase-review.js';
test('購入見直しは同一の未確定品目のみ選択可能、購入/編集/削除/候補済みを保護',()=>{
 const base={id:'demo',name:'架空の家電',category:'家電',status:'未検討',owned:false,actualPrice:0,completed:false,product:'旧条件',store:'旧店舗',estimatedPrice:100};
 const next={product:'新条件',store:'',estimatedPrice:200,offers:[{id:'new',product:'架空型番',price:180}]};
 const plan=parsePurchaseReview(JSON.stringify({format:'newlife-purchase-review-v1',items:[{expected:base,next,reason:'架空の提案'}],additions:[{id:'addition',name:'架空追加品',category:'家電',aliases:['架空別名'],reason:'架空',next}]}));
 const row={kind:'items',data:base,revision:7,key:'items~demo'};
 let p=purchaseReviewPreview([row],plan);assert.equal(p[0].change.revision,7);assert.equal(p[0].change.record.data.actualPrice,0);assert.equal(p[0].change.record.data.estimatedPrice,200);assert.equal(p[1].change.record.data.purchasePlanned,false);
 assert.deepEqual(selectedPurchaseChanges(p,['demo']),[p[0].change]);assert.throws(()=>selectedPurchaseChanges(p,['missing']));
 for(const patch of [{status:'注文済み'},{actualPrice:123},{actualPriceRecorded:true},{owned:true},{completed:true},{notes:'本人変更'},{offers:[{id:'old',product:'確定候補'}]},{manufacturer:'確定'}]){
   p=purchaseReviewPreview([{...row,data:{...base,...patch}}],plan);assert.ok(p[0].blocked);assert.throws(()=>selectedPurchaseChanges(p,['demo']));
 }
 assert.ok(purchaseReviewPreview([{...row,deleted:true}],plan)[0].blocked);
 assert.ok(purchaseReviewPreview([{...row,data:{...base,name:'架空別名を含む'}}],plan)[1].blocked);
 assert.throws(()=>parsePurchaseReview(JSON.stringify({...plan,items:[{...plan.items[0],next:{...next,actualPrice:0}}]})));
});

test('個別連絡先OCRはFAXや識別番号を電話欄に反映しない',()=>{
  const contact='会社名：架空管理会社\n営業時間：9:00-17:00\n';
  for(const text of ['FAX: 03-1234-5678','Ｆ Ａ Ｘ：\n03-1234-5678','FAX番号：\n03-1234-5678','ファックス（代表）：\n03-1234-5678','お客様番号：\n03-1234-5678','TEL：\nFAX 03-1234-5678','電話番号: 03-1234-5678\n電話番号: 03-1234-9999']){
    const parsed=parseScreenshot('contacts',contact+text);
    assert.equal(parsed.phone,'',text);
    assert.equal(parsed.hours,'9:00-17:00',text);
    assert.equal(intakePatch('contacts',{},parsed,'synthetic').phone,undefined,text);
  }
  for(const [text,expected] of [['03-1234-5678','03-1234-5678'],['電話番号：\n0120-123-456','0120-123-456'],['TEL：０３−１２３４−５６７８（代表）','03-1234-5678'],['TEL: 03-1234-5678 FAX: 03-1234-9999','03-1234-5678'],['TEL: +81 (0)3 1234 5678','+81 (0)3 1234 5678']]){
    const parsed=parseScreenshot('contacts',contact+text);
    assert.equal(parsed.phone,expected,text);
    assert.equal(intakePatch('contacts',{phone:'登録済み'},parsed,'synthetic').phone,undefined,text);
  }
});

import { parseBulkScreenshot, previewBulk, bulkChanges, bulkSignature, purchaseTargets, purchaseMatchReason, purchaseTargetChoices ,savedBulkBaseline} from '../src/bulk-screenshot.js';
const bulkContact=(name,phone,other={})=>({kind:'contacts',data:{name,phone,...other},evidence:'架空のOCR全文'});
const bulkRow=(kind,id,data,revision=4)=>({key:recordKey(kind,id),kind,data:{id,...data},revision});
test('1枚の認識文字から複数連絡先と商品を分離し、電話・受付・URL・メール・FAXを保持する',()=>{
  const text='連絡先一覧\n会社名: 架空管理会社 TEL: 03-1111-2222 FAX: 03-1111-2223\n受付時間: 9:00-17:00\n住所: 架空町1\nメール: info@example.invalid\nURL: https://example.invalid/contact\n\n架空ガス窓口 0120-123-456\n営業時間: 8:30-18:00\n\n商品名: 架空冷蔵庫\nメーカー: 架空電機\n型番: ABC-123\n税込価格: 49,800円\n送料: 500円\n\n架空水道窓口\nTEL: 03-2222-3333\n9:00-17:00';
  const result=parseBulkScreenshot(text);
  assert.deepEqual(result.candidates.map(c=>[c.kind,c.data.name]),[['contacts','架空管理会社'],['contacts','架空ガス窓口'],['items','架空冷蔵庫'],['contacts','架空水道窓口']]);
  const [a,b,c,d]=result.candidates.map(p=>p.data);
  assert.equal(a.phone,'03-1111-2222');assert.equal(a.hours,'9:00-17:00');assert.equal(a.url,'https://example.invalid/contact');assert.match(a.notes,/FAX：03-1111-2223/);assert.match(a.notes,/メール：info@example.invalid/);assert.match(a.notes,/住所：架空町1/);
  assert.equal(b.phone,'0120-123-456');assert.equal(c.product,'ABC-123');assert.equal(c.price,49800);assert.equal(d.hours,'9:00-17:00');
  assert.equal(parseBulkScreenshot(text,'contacts').candidates.length,3);
  assert.equal(parseBulkScreenshot('採寸結果：100cm').candidates.length,0);
  assert.equal(parseBulkScreenshot('商品名: 架空商品\n価格: 500円\n価格: 800円').candidates[0].data.price,null);
  assert.deepEqual(parseBulkScreenshot('連絡先名\n架空A\n電話番号\n03-1234-5678\n連絡先名\n架空B\nTEL\n0120-123-456').candidates.map(c=>c.data.phone),['03-1234-5678','0120-123-456']);
  assert.equal(parseBulkScreenshot('管理会社\n03-1234-5678').candidates[0].data.name,'管理会社');
  assert.equal(parseBulkScreenshot('会社名: 架空A 03-1234-5678').candidates[0].data.name,'架空A');
  assert.throws(()=>parseBulkScreenshot(Array.from({length:21},(_,i)=>'会社名: 架空'+i+'\nTEL: 03-1234-5678').join('\n')));
});
test('一括OCRは既存連絡先の差分更新と項目別保持に対応し、競合・重複・ゴミ箱を保護する',async()=>{
  const existing=bulkRow('contacts','original',{name:'架空管理会社',phone:'03-1111-2222',hours:'',notes:'既存メモ',checked:true,futureField:'保持'});
  const contacts=[bulkContact('架空管理会社','03-1111-2222',{hours:'9:00-17:00',notes:'新メモ'}),bulkContact('架空ガス','0120-123-456')];
  const plan=previewBulk(contacts,[existing]);
  assert.equal(plan[0].action,'update');assert.deepEqual(plan[0].patch,{hours:'9:00-17:00',notes:'既存メモ\n新メモ'});assert.deepEqual(plan[0].kept,[]);assert.equal(plan[1].action,'create');
  const changes=await bulkChanges(plan,[0,1]);assert.equal(changes[0].revision,4);assert.equal(changes[0].record.data.notes,'既存メモ\n新メモ');assert.equal(changes[0].record.data.checked,true);assert.equal(changes[0].record.data.futureField,'保持');
  assert.equal(changes[1].revision,0);assert.equal(changes[1].record.data.checked,false);assert.match(changes[1].record.data.id,/^ocr-[a-f0-9]{64}$/);
  assert.equal((await bulkChanges(plan,[1]))[0].record.data.id,changes[1].record.data.id);
  assert.ok(!JSON.stringify(changes).includes('架空のOCR全文'));
  const update=previewBulk([bulkContact('架空管理会社','03-9999-8888')],[existing]);assert.equal(update[0].action,'update');assert.deepEqual(update[0].differences,[{key:'phone',before:'03-1111-2222',after:'03-9999-8888',apply:true}]);assert.equal((await bulkChanges(update,[0]))[0].record.data.phone,'03-9999-8888');
  const keep=previewBulk([{...contacts[0],keepFields:['notes']}],[existing]);assert.deepEqual(keep[0].patch,{hours:'9:00-17:00'});assert.equal((await bulkChanges(keep,[0]))[0].record.data.notes,'既存メモ');
  assert.ok(previewBulk([{...bulkContact('架空管理会社','03-9999-8888'),keepFields:['phone']}],[existing])[0].blocked);
  assert.ok(previewBulk([bulkContact('架空管理会社','03-9999-8888')],[existing,bulkRow('contacts','other',{name:'別窓口',phone:'03-9999-8888'})])[0].blocked);
  assert.ok(previewBulk([bulkContact('別名','03-1111-2222')],[existing])[0].blocked);
  assert.ok(previewBulk(contacts,[{...existing,deleted:true}])[0].blocked);
  assert.ok(previewBulk([contacts[1],contacts[1]],[]).every(p=>p.blocked));
  assert.notEqual(bulkSignature(plan),bulkSignature(previewBulk(contacts,[{...existing,revision:5}])));
  await assert.rejects(()=>bulkChanges(previewBulk([contacts[1],contacts[1]],[]),[0]));
});
test('一括OCRの商品は候補のみ追加し、実額や予算・確定品を変更しない',async()=>{
  const existing=bulkRow('items','old',{name:'架空冷蔵庫',estimatedPrice:70000,actualPrice:null,status:'検討中',purchasePlanned:true,offers:[],notes:'既存'});
  const candidates=parseBulkScreenshot('商品名: 架空冷蔵庫\n型番: ABC-123\n税込価格: 55,000円\n商品名: 架空新製品\n型番: XYZ-456\n価格: 100円').candidates;
  const plan=previewBulk(candidates,[existing]);
  const changes=await bulkChanges(plan,[0,1]);
  assert.equal(changes[0].record.data.estimatedPrice,70000);assert.equal(changes[0].record.data.actualPrice,null);assert.equal(changes[0].record.data.offers[0].price,55000);assert.equal(changes[0].record.data.notes,'既存');
  assert.equal(changes[1].record.data.purchasePlanned,false);assert.equal(changes[1].record.data.actualPrice,null);
  assert.ok(previewBulk(candidates,[{...existing,data:{...existing.data,status:'注文済み'}}])[0].blocked);
  assert.ok(previewBulk(candidates,[{...existing,data:{...existing.data,actualPrice:50000}}])[0].blocked);
  assert.ok(previewBulk(candidates,[bulkRow('items','old',changes[0].record.data)])[0].blocked);
});

import {lengthMm,measurementLength,clearance} from '../src/dimensions.js';
test('確認済み単一寸法と必要余裕だけを比較する',()=>{
  const row={kind:'measurements',data:{answer:'１００.５',unit:'ｃｍ',checked:true}};
  assert.equal(measurementLength(row),1005);
  assert.deepEqual(clearance(row,'900','mm','50'),{available:1005,required:950,difference:55});
  assert.deepEqual(clearance(row,'100','cm','0.5'),{available:1005,required:1005,difference:0});
  assert.deepEqual(clearance(row,'1','m','0.02'),{available:1005,required:1020,difference:-15});
  for(const answer of ['','約100','100×200','90-100','100cm','-1','0','Infinity'])assert.equal(measurementLength({...row,data:{...row.data,answer}}),null);
  assert.equal(measurementLength({...row,deleted:true}),null);
  assert.equal(measurementLength({...row,data:{...row.data,checked:false}}),null);
  assert.equal(lengthMm('100',''),null);
  assert.equal(clearance(row,'90','cm',''),null);
  assert.equal(clearance(row,'90','cm','-1'),null);
});

test('一括OCRで明示された手続き・採寸だけを候補化し安全に補完する',async()=>{
  const result=parseBulkScreenshot('手続き名: 架空契約\n期限: 2027年1月15日\n担当: 架空担当\n窓口: 架空窓口\n採寸箇所: 架空設置幅\n場所: 架空台所\n採寸結果: 65.5cm\n商品名: 架空商品\n価格: 2000円');
  assert.deepEqual(result.candidates.map(c=>c.kind),['tasks','measurements','items']);
  const [task,measure]=result.candidates;
  assert.equal(task.data.due,'2027-01-15');assert.equal(task.data.assignee,'架空担当');
  assert.equal(measure.data.answer,'65.5');assert.equal(measure.data.unit,'cm');
  const existing=bulkRow('measurements','existing',{title:'架空設置幅',area:'架空台所',answer:'',unit:'cm',checked:false,futureField:'保持'});
  const current=bulkRow('tasks','task',{title:'架空契約',dueOffsetDays:0,completed:false,assignee:'既存担当'});
  const plan=previewBulk([task,measure],[current,existing]);
  assert.deepEqual(plan[0].patch,{contact:'架空窓口'});
  assert.deepEqual(plan[1].patch,{answer:'65.5'});
  const changes=await bulkChanges(plan,[0,1]);
  assert.equal(changes[1].record.data.futureField,'保持');
  assert.equal(changes[1].record.data.checked,false);
  assert.equal(changes[0].record.data.dueOffsetDays,0);
  assert.equal(changes[0].record.data.assignee,'既存担当');
  const created=await bulkChanges(previewBulk([task,measure],[]),[0,1]);
  assert.equal(created[0].record.data.title,'架空契約');
  assert.equal(created[0].record.data.completed,false);
  assert.equal(created[1].record.data.checked,false);
  assert.equal(created[1].record.data.carryIn,'確認待ち');
  assert.ok(previewBulk([measure],[{...existing,data:{...existing.data,checked:true}}])[0].blocked);
  assert.ok(previewBulk([measure],[{...existing,data:{...existing.data,area:'別の場所'}}])[0].blocked);
  assert.ok(previewBulk([measure],[{...existing,data:{...existing.data,answer:'70'}}])[0].blocked);
  assert.ok(previewBulk([task],[{...current,data:{...current.data,completed:true}}])[0].blocked);
  assert.ok(previewBulk([measure,measure],[]).every(p=>p.blocked));
  assert.ok(previewBulk(parseBulkScreenshot('採寸箇所: 架空\n採寸結果: 60-70cm').candidates,[])[0].blocked);
  assert.equal(parseBulkScreenshot('手続き名: 架空\n期限: 1月15日').candidates[0].data.due,'');
  assert.equal(parseBulkScreenshot('採寸結果: 100cm').candidates.length,0);
});

test('配送・生活情報の一括OCRは明示情報と金額を扱い、既存予定を保護する',async()=>{
 const {candidates}=parseBulkScreenshot('配送品: 架空冷蔵庫\n配送日: 2028年3月5日\n受取方法: 配送\n配送料: 1,500円\n生活情報名: 架空ごみ案内\n分類: 家事\n詳細: 架空の分別情報\nURL: https://example.invalid/guide\n金額: 0円');
 assert.deepEqual(candidates.map(c=>c.kind),['delivery','guides']);
 const [delivery,guide]=candidates;
 const plan=previewBulk(candidates,[]);
 const created=await bulkChanges(plan,[0,1]);
 assert.equal(created[0].record.data.target,'架空冷蔵庫');assert.equal(created[0].record.data.date,'2028-03-05');assert.equal(created[0].record.data.cost,1500);assert.equal(created[0].record.data.status,'未定');
 assert.equal(created[1].record.data.title,'架空ごみ案内');assert.equal(created[1].record.data.amount,0);assert.equal(created[1].record.data.url,'https://example.invalid/guide');
 const old=bulkRow('delivery','old',{target:'架空冷蔵庫',status:'未定',cost:0,dueOffsetDays:0});
 assert.deepEqual(previewBulk([delivery],[old])[0].patch,{method:'配送'});
 assert.ok(previewBulk([delivery],[{...old,data:{...old.data,status:'手配済み'}}])[0].blocked);
 assert.ok(previewBulk([delivery,delivery],[]).every(p=>p.blocked));
 assert.ok(previewBulk([{...guide,data:{...guide.data,url:'javascript:alert(1)'}}],[])[0].blocked);
 assert.equal(parseBulkScreenshot('配送品: 架空\n配送日: 3月5日\n配送料: 約1000円').candidates[0].data.date,'');
 assert.equal(parseBulkScreenshot('配送品: 架空\n配送料: 1000〜2000円').candidates[0].data.cost,'');
 assert.equal(parseBulkScreenshot('配送日: 2028-03-05').candidates.length,0);
});


test('購入候補比較は確定した現金支払額だけで順位と差額を計算する',()=>{
  const base={price:10000,shipping:0,fees:0,discount:0};
  const offers=[
    {...base,id:'unknown',price:1000,shipping:null},
    {...base,id:'higher',shipping:1200,points:5000},
    {...base,id:'tie',points:100},
    {...base,id:'lowest',price:11000,discount:1000},
    {...base,id:'zero',price:0,shipping:undefined},
    {...base,id:'invalid',discount:20000}
  ];
  const before=JSON.stringify(offers);
  const s=summarizeOffers(offers);
  assert.equal(s.minimum,10000);
  assert.equal(s.completeCount,3);
  assert.equal(s.incompleteCount,3);
  assert.deepEqual(s.ordered.map(e=>[e.offer.id,e.difference]),[['tie',0],['lowest',0],['higher',1200],['unknown',null],['zero',null],['invalid',null]]);
  assert.deepEqual(s.ordered[3].missing,['送料']);
  assert.deepEqual(s.ordered[5].missing,[]);
  assert.equal(JSON.stringify(offers),before);
  assert.equal(summarizeOffers([{id:'unknown'}]).minimum,null);
  assert.equal(summarizeOffers([{...base,id:'free',price:0}]).minimum,0);
  assert.equal(summarizeOffers([]).minimum,null);
});


test('商品OCRの明示価格・型式・別行表記に対応し曖昧な価格を除外する',()=>{
  const parsed=parseBulkScreenshot('商品タイトル: 架空冷蔵庫\n型式: ABC-123\n税込金額: ５５，０００\n商品名: 架空洗濯機\n型番: DEF-456\n販売価格\n42000').candidates;
  assert.equal(parsed.length,2);
  assert.equal(parsed[0].data.product,'ABC-123');assert.equal(parsed[0].data.price,55000);
  assert.equal(parsed[1].data.product,'DEF-456');assert.equal(parsed[1].data.price,42000);
  for(const raw of ['型番: ABC-123\n12345','価格: 1,2,3円','価格: 50,00','価格: 100円\n販売価格: 200','税抜価格: 12345円','送料: 800円','月々 3000円','価格: 1.5円']){
    assert.equal(parseScreenshot('items',raw).price,null,raw);
  }
  assert.equal(parseScreenshot('items','税込価格: 0').price,0);
  assert.equal(parseScreenshot('items','税込価格\n¥49,800').price,49800);
  assert.equal(parseScreenshot('items','税込 49,800円').price,49800);
  assert.equal(parseScreenshot('items','税込価格49,800円').price,49800);
});


test('商品OCRの送料・設置費・値引き・ポイントを明示情報だけから候補にする',async()=>{
 const raw='商品名: 架空洗濯機\n型番: XYZ-123\n税込価格: 50000円\n送料無料\n設置費: 2000円\n値引き: 1000円\n獲得ポイント: 500ポイント';
 const parsed=parseScreenshot('items',raw);
 assert.equal(parsed.price,50000);assert.equal(parsed.shipping,0);assert.equal(parsed.fees,2000);assert.equal(parsed.discount,1000);assert.equal(parsed.points,500);
 const candidates=parseBulkScreenshot(raw).candidates;
 const plan=previewBulk(candidates,[]);
 const changes=await bulkChanges(plan,[0]);
 assert.equal(offerTotal(changes[0].record.data.offers[0]),51000);
 assert.equal(changes[0].record.data.offers[0].points,500);
 assert.deepEqual(Object.fromEntries(['price','shipping','fees','discount','points'].map(k=>[k,changes[0].record.data.offers[0][k]])),{price:50000,shipping:0,fees:2000,discount:1000,points:500});
 assert.ok(previewBulk([{...candidates[0],data:{...candidates[0].data,shipping:-1}}],[])[0].blocked);
 assert.equal(changes[0].record.data.actualPrice,null);
 assert.equal(parseScreenshot('items','価格: 10000円\n送料\n800円').price,10000);
 assert.equal(parseScreenshot('items','価格: 10000円\n送料\n800円').shipping,800);
 assert.equal(parseScreenshot('items','価格: 10000円').shipping,null);
 assert.equal(parseScreenshot('items','送料: 無料\n送料: 800円').shipping,null);
 assert.equal(parseScreenshot('items','設置費: 1,2,3円').fees,null);
 assert.equal(parseScreenshot('items','獲得ポイント: 5%').points,null);
});


test('一括OCRで明示型番を伴うラベルなし家電見出しだけを候補化する',()=>{
 const raw='架空冷蔵庫 300L\nメーカー: 架空電機\n型式: AB-123\n税込価格: 50000円\n架空洗濯機 8kg\n型番: CD-456\n送料: 無料\n価格: 40000円';
 const result=parseBulkScreenshot(raw);
 assert.equal(result.candidates.length,2);
 assert.equal(result.candidates[0].kind,'items');
 assert.equal(result.candidates[0].data.name,'架空冷蔵庫 300L');
 assert.equal(result.candidates[0].data.product,'AB-123');
 assert.equal(result.candidates[0].data.price,50000);
 assert.equal(result.candidates[1].data.name,'架空洗濯機 8kg');
 assert.equal(result.candidates[1].data.product,'CD-456');
 assert.equal(result.candidates[1].data.shipping,0);
 assert.equal(result.candidates[1].data.price,40000);
 for(const input of ['冷蔵庫ランキング\n型番: ABC-123','冷蔵庫\n価格: 50000円','冷蔵庫\n型番: 123456','冷蔵庫の修理\n型番: ABC-123','冷蔵庫\n電話: 03-1111-2222']){
  assert.equal(parseBulkScreenshot(input).candidates.filter(c=>c.kind==='items').length,0,input);
 }
 assert.equal(parseBulkScreenshot(raw,'contacts').candidates.length,0);
 const mixed=parseBulkScreenshot('会社名: 架空管理会社\n電話: 03-1111-2222\n'+raw);
 assert.deepEqual(mixed.candidates.map(c=>c.kind),['contacts','items','items']);
 assert.equal(mixed.candidates[0].data.phone,'03-1111-2222');
});


test('表示用の購入状態3区分と完了フィルターは元データや予算を変更しない',()=>{
 const rows=[{status:'未検討'},{status:'検討中'},{status:'注文済み'},{status:'受取済み'},{status:'購入済み'},{status:'所有',owned:true},{status:'不要',owned:true},{status:'旧版独自の状態'}];
 const before=JSON.stringify(rows);
 assert.deepEqual(rows.map(itemDisplayStatus),['consider','consider','consider','owned','owned','owned','skipped','consider']);
 assert.equal(listMatchesStatus('items',rows[2],'receive'),true);
 assert.equal(listMatchesStatus('items',rows[6],'owned'),false);
 assert.equal(listDefaultStatus('tasks'),'open');assert.equal(listDefaultStatus('contacts'),'');
 assert.equal(listMatchesStatus('tasks',{completed:true},'open'),false);
 assert.equal(listMatchesStatus('questions',{checked:true},'done'),true);
 assert.equal(listMatchesStatus('network',{checked:true},'open'),false);
 assert.equal(listComplete('delivery',{status:'受領済み'}),true);
 assert.equal(JSON.stringify(rows),before);
});

import {categoryName,categoryEntries,categoryNameForList,categoryLayoutKey,changeCategoryLayout,administrativeGroups,livingCosts,livingCostEntries} from '../src/list-organize.js';
test('分類追加・統合・削除は元の項目を変更せず、連鎖統合も保持する',()=>{
 const rows=[{kind:'tasks',data:{stage:'事務手続き',title:'A'}},{kind:'tasks',data:{stage:'行政手続き',title:'B'}}];
 const snapshot=JSON.stringify(rows);
 assert.deepEqual(new Set(administrativeGroups(categoryEntries('tasks',rows,{}))),new Set(['行政手続き','事務手続き']));
 let meta=changeCategoryLayout({},'tasks',rows,'add','','新分類');
 assert.equal(categoryEntries('tasks',rows,meta).find(e=>e.name==='新分類').count,0);
 meta=changeCategoryLayout(meta,'tasks',rows,'merge','事務手続き','行政手続き');
 assert.equal(categoryName('tasks',rows[0].data,meta),'行政手続き');
 meta=changeCategoryLayout(meta,'tasks',rows,'merge','行政手続き','契約');
 assert.equal(categoryName('tasks',rows[0].data,meta),'契約');
 assert.equal(categoryName('tasks',rows[1].data,meta),'契約');
 assert.throws(()=>changeCategoryLayout(meta,'tasks',rows,'delete','契約',''));
 meta=changeCategoryLayout(meta,'tasks',rows,'delete','新分類','');
 assert.equal(categoryEntries('tasks',rows,meta).length,1);
 assert.equal(JSON.stringify(rows),snapshot);
});
test('固定費は明示した月額・年額のみ確定と見込みを別々に集計する',()=>{
 const row=(amount,costBasis,extra={})=>({kind:'guides',data:{topic:'生活費',amount,costBasis},...extra});
 const sums=livingCosts([row(100000,'月額固定費（確定）'),row(12000,'年額固定費（確定）'),row(20000,'月額固定費（見込み）'),row(0,'月額固定費（確定）'),row(null,'月額固定費（確定）'),row(55555,undefined),row(999,'集計対象外'),row(999,'月額固定費（確定）',{deleted:true})]);
 assert.deepEqual(sums,{confirmedAnnual:1212000,estimatedAnnual:240000,confirmedCount:3,estimatedCount:1,missing:1,unclassified:1,linkedCount:0,confirmedMonthly:101000,estimatedMonthly:20000});
});


test('分類統合後の買い物予算内訳は表示分類に一致し、総額とレコードを維持する',()=>{
 const rows=[{kind:'items',key:'a',data:{name:'A',category:'家具',estimatedPrice:12000}},{kind:'items',key:'b',data:{name:'B',category:'寝具',estimatedPrice:8000}},{kind:'items',key:'c',data:{name:'C',category:'寝具',status:'見送り',estimatedPrice:40000}}];
 const before=JSON.stringify(rows),meta=changeCategoryLayout({},'items',rows,'merge','寝具','家具');
 const groups=budgetBreakdown(rows,meta);
 assert.equal(groups.length,1);assert.equal(groups[0].category,'家具');assert.equal(groups[0].sums.initial,20000);assert.equal(groups[0].items.length,2);assert.equal(JSON.stringify(rows),before);
});
test('固定費の内訳は集計対象と未設定・不正項目を区別する',()=>{
 const row=(key,amount,costBasis)=>({kind:'guides',key,data:{topic:'生活費',amount,costBasis}});
 const a=row('a',12001,'年額固定費（確定）'),b=row('b',150,'月額固定費（見込み）'),c=row('c',100,undefined),d=row('d',null,'月額固定費（確定）'),e=row('e',500,'集計対象外');
 const rows=[a,b,c,d,e,{...a,deleted:true}],snapshot=JSON.stringify(rows),result=livingCostEntries(rows);
 assert.deepEqual(result,{confirmed:[{row:a,annual:12001}],estimated:[{row:b,annual:1800}],unclassified:[c],missing:[d],linked:[]});assert.equal(JSON.stringify(rows),snapshot);
});

test('ポイント参考額は確定した現金総額と有効なポイントがある場合のみ表示する',()=>{
 const offer={price:10000,shipping:500,fees:0,discount:100,points:400};
 assert.equal(offerAfterPoints(offer),10000);
 assert.equal(offerAfterPoints({...offer,points:0}),10400);
 for(const change of [{points:null},{points:undefined},{points:10401},{points:-1},{points:1.5},{shipping:null}])assert.equal(offerAfterPoints({...offer,...change}),null);
 assert.equal(offerTotal(offer),10400);
});

test('商品OCRは別項目の直後の明示価格と無料設置費を区別する',()=>{
 const p=parseScreenshot('items','送料\n税込価格: 50000円\n設置費無料');
 assert.equal(p.price,50000);assert.equal(p.shipping,null);assert.equal(p.fees,0);
 assert.equal(parseScreenshot('items','設置料: 無料').fees,0);
 assert.equal(parseScreenshot('items','設置費\n無料').fees,0);
 assert.equal(parseScreenshot('items','設置費無料\n設置費: 2000円').fees,null);
 assert.equal(parseScreenshot('items','送料\n800円\n税込価格: 50000円').price,50000);
 assert.equal(parseScreenshot('items','設置費\n800円').price,null);
 assert.equal(parseScreenshot('items','設置費: 条件付き無料').fees,null);
 assert.equal(parseScreenshot('items','送料\n税込価格\n50000円').price,50000);
});


test('家計簿連携の費目候補は明確な分類だけを使う',()=>{
 for(const label of ['家具','家電',' 家具・家電 '])assert.equal(suggestedPurchaseCategory(label),'furniture');
 for(const label of ['引っ越し','初期費用','引っ越し・初期費用'])assert.equal(suggestedPurchaseCategory(label),'moving');
 for(const label of ['日用品','消耗品'])assert.equal(suggestedPurchaseCategory(label),'daily');
 for(const label of ['','その他','家具と日用品','不明',undefined])assert.equal(suggestedPurchaseCategory(label),'');
 const item={status:'注文済み',purchasePlanned:true,actualPrice:5000,actualPriceRecorded:true};
 assert.throws(()=>formatPurchaseHandoff(item,'','架空店舗','furniture'),/支払日/);
 const result=formatPurchaseHandoff(item,'2026-12-03','架空店舗','daily');
 assert.equal(JSON.parse(result.split('NewLife purchase v1 ')[1]).category,'daily');
});


test('表示順は未知・重複・欠落を補正し全機能を維持する',()=>{
 const defaults=normalizeLayout(null);
 assert.deepEqual(defaults.tabs,defaultTabs.map(([key])=>key));
 assert.deepEqual(defaults.home,homeSections.map(([key])=>key));
 assert.deepEqual(normalizeLayout({tabs:['chores','unknown','chores','home'],home:['living']}).tabs,['chores','home','items','guides','other']);
 assert.deepEqual(normalizeLayout({home:['living']}).home,['living',...defaults.home.filter(k=>k!=='living')]);
 assert.deepEqual(moveItem(defaults.tabs,'items',-1),['items','home','chores','guides','other']);
 assert.deepEqual(moveItem(defaults.tabs,'home',-1),defaults.tabs);
 assert.deepEqual(moveItem(defaults.tabs,'unknown',1),defaults.tabs);
 assert.deepEqual(normalizeLayout({tabs:'bad',home:7}),defaults);
});

test('通販の家具詳細ページを商品コード・セット価格・仕様から自動分類する',async()=>{
 const raw='ニトリ\n[ハイタイプ] ダイニングテーブル3点セット (OM004\n-2H 80/80 GY/BK/DC2脚 SH103-2H GY/BK)\n商品コード 2110100030659-2110100030543\nカラー\nグレー/ブラック\n19,990円 会員なら90pt\n数量を選択\n受取方法\n個別送料: 1点につき2,750円\n仕様・サイズ\n[テーブル] 幅80×奥行80×高さ75cm\n[チェア] 幅44×奥行56×高さ82cm\n座面高\n約46cm\n保証年数\n[テーブル] 5年 [チェア] 1年';
 const result=parseBulkScreenshot(raw);
 assert.equal(result.candidates.length,1);
 const p=result.candidates[0].data;
 assert.equal(p.name,'ダイニングテーブル3点セット');
 assert.equal(p.category,'家具・家電');
 assert.equal(p.store,'ニトリ');
 assert.equal(p.price,19990);
 assert.equal(p.points,90);
 assert.equal(p.shipping,null);
 assert.match(p.product,/OM004-2H/);
 assert.match(p.notes,/幅80×奥行80×高さ75cm/);
 assert.match(p.notes,/座面高: 約46cm/);
 const single=parseScreenshot('items',raw);
 assert.equal(single.price,19990);
 const plan=previewBulk(result.candidates,[]);
 const changes=await bulkChanges(plan,[0]);
 assert.equal(changes[0].record.data.category,'家具・家電');
 assert.equal(changes[0].record.data.offers[0].price,19990);
 assert.equal(changes[0].record.data.actualPrice,null);
 assert.equal(changes[0].record.data.purchasePlanned,false);
 assert.match(changes[0].record.data.offers[0].notes,/商品コード/);
 assert.equal(parseBulkScreenshot(raw,'contacts').candidates.length,0);
});
test('売場のセット価格を単品価格・数量と混同しない',()=>{
 const raw='組み合わせ例\nセット\n価格\n18,490\n円\nダイニングテーブル(ハイ)\nDT 80/80 OM004-2H GY/BK\n8,990円 ×1\nダイニングチェア(2点セット・ハイ)\nDC2テンセット SH103-2H GYBK\n9,500円 ×1';
 const result=parseBulkScreenshot(raw);
 assert.equal(result.candidates.length,1);
 assert.equal(result.candidates[0].data.price,18490);
 assert.equal(result.candidates[0].data.name,'ダイニングテーブル3点セット');
 assert.equal(result.candidates[0].data.store,'');
 assert.equal(result.candidates[0].data.shipping,null);
});
test('通販候補の曖昧な価格は未確定、広告と商品コードのみでは登録しない',()=>{
 const raw='ニトリ\n冷蔵庫 AB-123\n商品コード 1234567890123\n49,800円\n59,800円\n受取方法\n送料 1,000円';
 assert.equal(parseBulkScreenshot(raw).candidates[0].data.price,null);
 for(const text of ['冷蔵庫ランキング\n商品コード 1234567890123\n49,800円','商品コード 1234567890123\n49,800円','セット価格 18490円']){
  assert.equal(parseBulkScreenshot(text).candidates.filter(c=>c.kind==='items').length,0);
 }
});


test('OCRは通常画像を原寸保持し大きな画像だけ制限内に縮小する',()=>{
 assert.deepEqual(ocrImageSize(1170,2532),{width:1170,height:2532});
 assert.deepEqual(ocrImageSize(1000,10000),{width:819,height:8192});
 const photo=ocrImageSize(6000,4000);
 assert.ok(photo.width*photo.height<=12000000);
 assert.ok(Math.abs(photo.width/photo.height-1.5)<0.002);
 assert.throws(()=>ocrImageSize(9000,9000));
 assert.throws(()=>ocrImageSize(0,100));
});


test('購入候補を既存品目へ明示的に追加して品目名・分類・予算を維持する',async()=>{
 const existing=bulkRow('items','table',{name:'ダイニングテーブル',category:'家具',estimatedPrice:25000,actualPrice:null,status:'検討中',purchasePlanned:true,offers:[]});
 const other=bulkRow('items','bed',{name:'ベッド',status:'検討中',purchasePlanned:true});
 const purchased=bulkRow('items','owned',{name:'購入済テーブル',status:'受取済み',actualPrice:20000});
 const candidate=parseBulkScreenshot('商品名: ダイニングテーブル3点セット\n型番: OM004-2H\n税込価格: 19990円').candidates[0];
 assert.equal(previewBulk([candidate],[existing])[0].action,'create');
 assert.deepEqual(purchaseTargets([other,purchased,existing],candidate.data.name).map(r=>r.key),[existing.key,other.key]);
 const chosen={...candidate,targetKey:existing.key};
 const plan=previewBulk([chosen],[existing,other,purchased]);
 assert.equal(plan[0].action,'offer');
 const [change]=await bulkChanges(plan,[0]);
 assert.equal(change.record.data.id,existing.data.id);
 assert.equal(change.record.data.name,'ダイニングテーブル');
 assert.equal(change.record.data.category,'家具');
 assert.equal(change.record.data.estimatedPrice,25000);
 assert.equal(change.record.data.actualPrice,null);
 assert.equal(change.record.data.offers[0].price,19990);
 assert.ok(previewBulk([{...chosen,targetKey:purchased.key}],[purchased])[0].blocked);
 assert.ok(previewBulk([chosen],[])[0].blocked);
 assert.ok(previewBulk([chosen],[{...existing,deleted:true}])[0].blocked);
 assert.notEqual(bulkSignature(plan),bulkSignature(previewBulk([chosen],[{...existing,revision:5}])));
 assert.ok(previewBulk([chosen,chosen],[existing]).every(p=>p.blocked));
});
test('OCRで新規作成した予算対象外の比較候補にも別価格を追加できる',async()=>{
 const first=parseBulkScreenshot('商品名: ダイニングテーブル3点セット\n型番: OM004-2H\n税込価格: 18490円').candidates[0];
 const [created]=await bulkChanges(previewBulk([first],[]),[0]);
 const row=bulkRow('items',created.record.data.id,created.record.data);
 const next={...first,data:{...first.data,price:19990}};
 const plan=previewBulk([next],[row]);
 assert.equal(plan[0].action,'offer');
 const [updated]=await bulkChanges(plan,[0]);
 assert.equal(updated.record.data.purchasePlanned,false);
 assert.deepEqual(updated.record.data.offers.map(o=>o.price),[18490,19990]);
 assert.ok(previewBulk([first],[row])[0].blocked);
 assert.ok(previewBulk([next],[{...row,data:{...row.data,status:'見送り'}}])[0].blocked);
});


test('複数の画像から得た別価格を同じ品目へ一括反映し重複を防ぐ',async()=>{
 const first=parseBulkScreenshot('商品名: ダイニングテーブル3点セット\n型番: OM004-2H\n税込価格: 18490円').candidates[0];
 const second={...first,data:{...first.data,price:19990}};
 const plan=previewBulk([first,second],[]);
 assert.ok(plan.every(p=>!p.blocked));
 const [created]=await bulkChanges(plan,[0,1]);
 assert.equal((await bulkChanges(plan,[0,1])).length,1);
 assert.deepEqual(created.record.data.offers.map(o=>o.price),[18490,19990]);
 assert.equal(new Set(created.record.data.offers.map(o=>o.id)).size,2);
 assert.equal(created.record.data.actualPrice,null);
 assert.equal(created.record.data.purchasePlanned,false);
 assert.deepEqual((await bulkChanges(plan,[1]))[0].record.data.offers.map(o=>o.price),[19990]);
 const existing=bulkRow('items','table',{name:'ダイニングテーブル',estimatedPrice:25000,actualPrice:null,status:'検討中',purchasePlanned:true,offers:[{id:'old',product:'既存商品',price:30000}]});
 const selected=[first,second].map(c=>({...c,targetKey:existing.key}));
 const [updated]=await bulkChanges(previewBulk(selected,[existing]),[0,1]);
 assert.equal(updated.record.data.id,'table');
 assert.equal(updated.record.data.estimatedPrice,25000);
 assert.equal(updated.record.data.offers[0].id,'old');
 assert.deepEqual(updated.record.data.offers.map(o=>o.price),[30000,18490,19990]);
 assert.ok(previewBulk([first,first],[]).every(p=>p.blocked));
 const full={...existing,data:{...existing.data,offers:Array.from({length:19},(_,i)=>({id:'old'+i,product:'既存'+i,price:30000}))}};
 assert.ok(previewBulk(selected,[full]).every(p=>p.blocked));
 assert.ok(previewBulk([{...first,data:{...first.data,category:'家具'}},{...second,data:{...second.data,category:'家電'}}],[]).every(p=>p.blocked));
});


test('商品コード・型番から別名の既存品目を探し完全一致だけを照合する',async()=>{
 const data={name:'テーブルと椅子のセット',product:'ダイニングテーブル3点セット (OM004-2H)',store:'ニトリ',notes:'商品コード: 2110100030659-2110100030543',price:18490};
 const candidate={kind:'items',data};
 const match=bulkRow('items','table',{name:'食卓',status:'検討中',purchasePlanned:true,offers:[{id:'web',product:'ダイニングテーブル3点セット',store:'ニトリ',notes:data.notes,price:19990}]});
 const partial=bulkRow('items','chair',{name:'テーブルと椅子',status:'検討中',purchasePlanned:true,offers:[{id:'chair',product:'椅子',store:'ニトリ',notes:'商品コード: 2110100030543',price:9500}]});
 const otherStore=bulkRow('items','other',{name:'別店舗の食卓',status:'検討中',purchasePlanned:true,offers:[{id:'other',product:'食卓',store:'別店舗',notes:data.notes,price:19990}]});
 assert.equal(purchaseMatchReason(match,data),'商品コード一致');
 assert.equal(purchaseMatchReason(partial,data),'');
 assert.equal(purchaseMatchReason(otherStore,data),'');
 assert.equal(purchaseTargets([partial,otherStore,match],data)[0].key,match.key);
 assert.match(previewBulk([candidate],[match])[0].blocked,/登録先を選択/);
 const plan=previewBulk([{...candidate,targetKey:match.key}],[match]);
 const [change]=await bulkChanges(plan,[0]);
 assert.equal(change.record.data.name,'食卓');
 assert.deepEqual(change.record.data.offers.map(o=>o.price),[19990,18490]);
 assert.ok(previewBulk([candidate],[{...match,deleted:true}])[0].blocked);
 const model=bulkRow('items','fridge',{name:'冷蔵庫',status:'検討中',purchasePlanned:true,product:'ABC-123',manufacturer:'架空A'});
 assert.equal(purchaseMatchReason(model,{product:'ＡＢＣ-１２３',manufacturer:'架空A'}),'型番一致');
 assert.equal(purchaseMatchReason(model,{product:'ABC-123',manufacturer:'架空B'}),'');
 assert.equal(purchaseMatchReason(model,{product:'ABC-123X'}),'');
 const jan=parseBulkScreenshot('商品名: 架空冷蔵庫\n型番: ABC-123\nJANコード: 4901234567890\n価格: 40000円').candidates[0];
 assert.equal(jan.data.notes,'JANコード: 4901234567890');
 assert.equal(purchaseMatchReason({...model,data:{...model.data,offers:[{notes:'JANコード: 4901234567890',store:'別店舗'}]}},jan.data),'商品コード一致');
});


test('登録先選択肢は品目につき一度だけ照合し、商品コード・型番・同名の優先順を維持する',()=>{
 let reads=0;
 const data={name:'架空洗濯機',product:'ABC-123',store:'架空店',get notes(){reads++;return '商品コード: 1234567890123'}};
 const make=(id,name,extra={})=>bulkRow('items',id,{name,purchasePlanned:true,status:'検討中',...extra});
 const rows=Array.from({length:200},(_,i)=>make('other'+i,'その他'+i));
 rows.push(make('partial','架空洗濯機用ラック'),make('same','架空洗濯機'),make('model','別名の型番一致品',{product:data.product}),make('code','別名の商品コード一致品',{store:data.store,notes:'商品コード: 1234567890123'}));
 rows.push({...make('deleted','削除済み',{product:data.product}),deleted:true});
 const choices=purchaseTargetChoices(rows,data);
 assert.equal(reads,204);
 assert.equal(choices.length,204);
 assert.deepEqual(choices.slice(0,4).map(({row,reason})=>[row.data.id,reason]),[['code','商品コード一致'],['model','型番一致'],['same',''],['partial','']]);
});

test('同じ購入候補へ認識した仕様だけを追記し既存メモ・ID・価格を保持する',async()=>{
 const old={id:'existing',product:'OM004-2H',manufacturer:'',store:'ニトリ',price:19990,shipping:0,notes:'自分のメモ\n座面高: 約46cm',recommended:true,url:'https://example.invalid/item'};
 const row=bulkRow('items','table',{name:'食卓',category:'家具',estimatedPrice:25000,actualPrice:null,status:'検討中',purchasePlanned:true,offers:[old]});
 const candidate={kind:'items',data:{name:'食卓',product:old.product,store:old.store,price:old.price,shipping:0,notes:'座面高: 約46cm\n保証年数: 5年\n座面高: 約45cm'}};
 const plan=previewBulk([candidate],[row]);
 assert.equal(plan[0].action,'supplement');
 const [change]=await bulkChanges(plan,[0]);
 const offers=change.record.data.offers;
 assert.equal(offers.length,1);
 assert.deepEqual({...offers[0],notes:old.notes},old);
 assert.equal(offers[0].notes,old.notes+'\n【追加の認識情報・要確認】\n保証年数: 5年\n座面高: 約45cm');
 assert.equal(change.record.data.estimatedPrice,25000);
 assert.equal(change.record.data.actualPrice,null);
 assert.ok(previewBulk([candidate],[{...row,data:change.record.data}])[0].blocked);
 const different={...candidate,data:{...candidate.data,price:18490}};
 assert.equal(previewBulk([different],[row])[0].action,'offer');
 const full=Array.from({length:20},(_,i)=>i===0?old:{id:'other-'+i,product:'other-'+i,price:500});
 assert.equal(intakePatch('items',{offers:full},candidate.data,'new').offers.length,20);
 assert.deepEqual(intakePatch('items',{offers:[{...old,notes:'a'.repeat(2999)}]},candidate.data,'new'),{name:'食卓'});
 assert.ok(previewBulk([candidate],[{...row,data:{...row.data,status:'注文済み'}}])[0].blocked);
});


test('実画像で観察した通貨の誤認識と仕様表の見出しを候補化する',()=>{
 // Sanitized OCR excerpts: no delivery location, membership or personal information.
 const header='ニトリ\n【ハイタイプ】ダイニングテーブル3点セット (OM004\n-2H 80/80 GY/BK/DC2脚 SH103-2H GY/BK)\n商品コード 2110100030659-2110100030543\n';
 const tail='\n数量を選択 1 |十\n受取方法 お届け\n2,750円\n仕様・サイズ へ\nサイズ 【テーブル】幅80x奥行80x高さ75cm\n【チェア】幅44x奥行56x高さき82cm\n座面高 約46cm\n保証年数 【テーブル】 5年【チェア】1年\nカラー グレー/ブラック';
 const raw=header+'19,990。 ames 90pt 〇'+tail;
 const result=parseBulkScreenshot(raw);
 assert.equal(result.candidates.length,1);
 const data=result.candidates[0].data;
 assert.equal(data.price,19990);
 assert.equal(data.points,90);
 assert.equal(data.shipping,null);
 assert.match(data.notes,/通貨表記が不鮮明なため要確認/);
 assert.match(data.notes,/\[テーブル\]幅80x奥行80x高さ75cm/);
 assert.match(data.notes,/\[チェア\]幅44x奥行56x高さき82cm/);
 assert.match(data.notes,/座面高: 約46cm/);
 assert.match(data.notes,/カラー: グレー\/ブラック/);
 assert.equal(parseScreenshot('items',raw).price,19990);
 assert.equal(parseBulkScreenshot(header+'19,990。'+tail).candidates[0].data.price,null);
 assert.equal(parseBulkScreenshot(header+'19,990。 ames 90pt 〇\n21,990円'+tail).candidates[0].data.price,null);
 assert.equal(parseBulkScreenshot(header.replace('ニトリ','架空店舗')+'19,990。 ames 90pt 〇'+tail).candidates[0].data.price,null);
 assert.equal(parseBulkScreenshot(header+'19,990。 ames 99999pt 〇'+tail).candidates[0].data.price,null);
 assert.equal(parseBulkScreenshot(header+'数量を選択 1\n19,990。 ames 90pt 〇'+tail).candidates[0].data.price,null);
});


test('OCRの画像形式はファイル名ではなく対応画像の先頭バイトで判別',()=>{
  const bytes=(...values)=>Uint8Array.from(values);
  assert.doesNotThrow(()=>checkScreenshotImage({type:'',size:100}));
  assert.doesNotThrow(()=>checkScreenshotImage({type:'application/octet-stream',size:100}));
  assert.throws(()=>checkScreenshotImage({type:'image/heic',size:100}));
  assert.equal(screenshotImageType(bytes(137,80,78,71,13,10,26,10)),'image/png');
  assert.equal(screenshotImageType(bytes(255,216,255)),'image/jpeg');
  assert.equal(screenshotImageType(bytes(82,73,70,70,0,0,0,0,87,69,66,80)),'image/webp');
  assert.equal(screenshotImageType(bytes(82,73,70,70,0,0,0,0,65,86,73,32)),'');
  assert.equal(screenshotImageType(bytes(0,0,0,24,102,116,121,112,104,101,105,99)),'');
  assert.equal(screenshotImageType(bytes(137,80,78)),'');
});

test('改行が失われた通販コピーでもコードと明示価格を認識し他の費用と混同しない',()=>{
 const raw='ニトリ 【ハイタイプ】ダイニングテーブル3点セット (OM004-2H 80/80 GY/BK/DC2脚 SH103-2H GY/BK) 商品コード 2110100030659-2110100030543 19,990円 会員なら 90pt 数量を選択 1 送料 2,750円';
 const data=parseBulkScreenshot(raw).candidates[0].data;
 assert.equal(data.name,'ダイニングテーブル3点セット');
 assert.match(data.product,/OM004-2H/);
 assert.equal(data.price,19990);
 assert.equal(data.points,90);
 assert.equal(data.shipping,null);
 const prefix='架空冷蔵庫 ABC-123 商品コード 1234567890123 ';
 assert.equal(parseBulkScreenshot(prefix+'49,800円 受取方法 配送 送料 2,000円').candidates[0].data.price,49800);
 for(const tail of ['49,800円 59,800円','送料 2,000円','月々 2,000円','通常価格 59,800円','49,800円 値引き 500円']){
  assert.equal(parseBulkScreenshot(prefix+tail).candidates[0].data.price,null,tail);
 }
 assert.equal(parseScreenshot('items',raw).price,19990);
 assert.equal(parseBulkScreenshot('冷蔵庫ランキング 商品コード 1234567890123 49,800円').candidates.filter(c=>c.kind==='items').length,0);
 assert.equal(parseBulkScreenshot(raw,'contacts').candidates.filter(c=>c.kind==='items').length,0);
});

test('OCRの文字間空白・複数行の見出し・区切りで折り返した商品コードを復元する',()=>{
 const raw='ニトリ\n【 ハ イ タ イ プ 】 ダ イ ニ ン グ テ ー ブ ル 3\n点 セ ッ ト (OM004\n-2H 80/80 GY/BK/DC2 脚 SH103-2H\nGY/BK)\n商品 コ ー ド 2110100030659-\n2110100030543\n19,990円\n数量を選択';
 const data=parseBulkScreenshot(raw).candidates[0].data;
 assert.equal(data.name,'ダイニングテーブル3点セット');
 assert.match(data.product,/OM004-2H/);
 assert.match(data.product,/SH103-2H/);
 assert.match(data.notes,/2110100030659-2110100030543/);
 assert.equal(data.price,19990);
 const other='架空冷蔵庫 (ABC-123\n-W\nWHITE)\n商品 コ ー ド 1234567890123-\n1234567890124\n49,800円\n受取方法';
 const d=parseBulkScreenshot(other).candidates[0].data;
 assert.match(d.product,/ABC-123-W/);
 assert.equal(d.price,49800);
 assert.equal(parseBulkScreenshot(raw.replace('2110100030543','123'),'items').candidates.length,0);
});


test('商品名を認識できなくても金額を抽出し、不明な数字は確認候補に限定する',()=>{
 const hints=extractPriceHints('18.490\n8,990円\n9,500円\n送料 2,750円\n商品コード 2110100030659\n19,990。 ames 90pt 〇');
 assert.deepEqual(hints.map(h=>[h.amount,h.uncertain]),[[8990,false],[9500,false],[18490,true],[19990,true]]);
 assert.deepEqual(extractPriceHints('セット価格\n18,490\n円').map(h=>h.amount),[18490]);
 assert.deepEqual(extractPriceHints('￥５０，０００　会員なら90pt').map(h=>h.amount),[50000]);
 assert.deepEqual(extractPriceHints('商品コード 2110100030659\n1234567890123\n電話 03-1111-2222\n幅80cm\n90pt\n送料\n2,750円\n通常価格 20,000円\n型番 ABC-123\n12.5cm\n2026/12/03'),[]);
 assert.deepEqual(extractPriceHints('18.490\n18,490円').map(h=>[h.amount,h.uncertain]),[[18490,false]]);
 assert.equal(parseBulkScreenshot('18.490').candidates.length,0);
});


test('金額専用モードでは通貨記号のない単独数字も要確認候補にする',()=>{
 const raw='19990\n90\n18.490\n￥50,000\n1234567890123';
 assert.deepEqual(extractPriceHints('19990\n90'),[]);
 assert.deepEqual(extractPriceHints(raw,{priceOnly:true}).map(h=>[h.amount,h.uncertain]),[[19990,true],[90,true],[18490,true],[50000,true]]);
 assert.deepEqual(extractPriceHints('0\n12.5\n2026/12/03\n03-1111-2222',{priceOnly:true}),[]);
});


test('OCRの重複区切りは推定金額として提示し明示選択した既存購入候補だけ補完する',()=>{
 const raw='19,.990。';
 assert.equal(parseScreenshot('items',raw).price,null);
 assert.deepEqual(extractPriceHints(raw),[{amount:19990,uncertain:true,token:raw}]);
 assert.deepEqual(extractPriceHints('送料 19,.990。\n型番\n19,.990。\n19,.99。'),[]);
 const values={name:'架空食卓',estimatedPrice:10000,actualPrice:12000,offers:[{id:'a',product:'候補A',price:null,notes:'維持'},{id:'b',product:'候補B',price:1000}]};
 assert.deepEqual(intakePatch('items',values,{price:19990,priceOnlyTarget:'a'},'new'),{offers:[{...values.offers[0],price:19990},values.offers[1]]});
 assert.deepEqual(intakePatch('items',values,{price:19990,priceOnlyTarget:'b'},'new'),{});
 assert.deepEqual(intakePatch('items',values,{price:19990,priceOnlyTarget:'missing'},'new'),{});
 assert.equal(intakePatch('items',{name:'架空食卓',offers:[]},{price:19990,priceOnlyTarget:'new'},'new').offers[0].price,19990);
});


test('明示価格ラベル付きの重複区切りも推定候補としてのみ抽出する',()=>{
 assert.equal(parseScreenshot('items','商品名: 架空チェア\n税込価格: 8,.990。').price,null);
 assert.deepEqual(extractPriceHints('税込価格: 8,.990。').map(h=>[h.amount,h.uncertain]),[[8990,true]]);
 assert.deepEqual(extractPriceHints('送料: 8,.990。\nポイント: 1,.000。'),[]);
});


test('OCR座標による価格候補は読み取り順に依存せず曖昧な対応を除外する',()=>{
 const items=['架空テーブル','架空チェア'].map(name=>({kind:'items',data:{name,price:null}}));
 const line=(text,x,y,w=120)=>({text,bbox:{x0:x,y0:y,x1:x+w,y1:y+20}});
 const a=line('商品名: 架空テーブル',10,10),b=line('商品名: 架空チェア',210,10);
 const pa=line('19,990円',15,80,95),pb=line('8,990円',215,80,95);
 assert.deepEqual(spatialPriceHints(items,[pb,a,pa,b]),[{index:1,amount:8990,uncertain:true},{index:0,amount:19990,uncertain:true}]);
 assert.deepEqual(spatialPriceHints(items,[a,b,pa,pb,line('送料',210,52)]),[{index:0,amount:19990,uncertain:true}]);
 assert.deepEqual(spatialPriceHints(items,[a,pa,pb]),[]);
 assert.deepEqual(spatialPriceHints(items,[a,b,pa,pb,a]),[]);
 assert.deepEqual(spatialPriceHints(items,[a,b,line('12,345円',110,80,140)]),[]);
 assert.deepEqual(spatialPriceHints([{...items[0],data:{...items[0].data,price:19990}},items[1]],[a,b,pa,pb]),[{index:1,amount:8990,uncertain:true}]);
 assert.equal(items[0].data.price,null);
});


test('Paddle結果を既存OCRと同じ形式に変換し不正座標を除外する',()=>{
 const r=paddleResult({items:[{text:'商品名: 架空テーブル',poly:[[10,20],[100,20],[100,40],[10,40]],score:0.96},{text:'19,990円',poly:[[0,0],[0,0],[0,0]]}]});
 assert.equal(r.text,'商品名: 架空テーブル\n19,990円');
 assert.deepEqual(r.layout,[{text:'商品名: 架空テーブル',bbox:{x0:10,x1:100,y0:20,y1:40},confidence:0.96}]);
 assert.throws(()=>paddleResult({items:[]}));
 assert.throws(()=>paddleResult({items:[{text:'あ'.repeat(20001)}]}));
});
test('Paddleセッションは画像を連続認識してエンジンを再利用し終了時に解放する',async()=>{
 let created=0,initialized=0,predicted=0,disposed=0;
 const session=createPaddleSession(async()=>{created++;return {initialize:async()=>{initialized++;},predict:async()=>{predicted++;return [{items:[{text:'価格: 19990円'}]}];},dispose:async()=>{disposed++;}};},{prepareInput:async input=>({input})});
 const signal=new AbortController().signal;
 assert.equal((await session.recognize('test',signal)).text,'価格: 19990円');
 await session.recognize('test',signal);
 session.close();session.close();await Promise.resolve();
 assert.deepEqual([created,initialized,predicted,disposed],[1,1,2,1]);
 await assert.rejects(session.recognize('test',signal),/中止/);
});
test('Paddle初期化中の中止後に生成されたエンジンも解放する',async()=>{
 let release,start,disposed=0;
 const pending=new Promise(resolve=>{release=resolve;});
 const ready=new Promise(resolve=>{start=resolve;});
 const session=createPaddleSession(()=>{start();return pending;},{prepareInput:async input=>({input})});
 const controller=new AbortController();
 const run=session.recognize('test',controller.signal);
 await ready;controller.abort();
 await assert.rejects(run,/中止/);
 release({dispose:async()=>{disposed++;}});
 await new Promise(resolve=>setImmediate(resolve));
 assert.equal(disposed,1);
});

test('OCRの文字間空白を含む価格ラベルを正規化し送料と合計を除外する',()=>{
 const hints=extractPriceHints('税 込 価 格: 19,990円\n送 料: 2,750円\n通 常 価 格 29,990円\n獲得 ポ イ ン ト 199円\n合 計 22,740円\n商 品 コ ー ド 123,456円');
 assert.deepEqual(hints.map(h=>[h.amount,h.uncertain]),[[19990,false]]);
 assert.deepEqual(extractPriceHints('配 送 料\n2,750円\n税 込 価 格\n19,990円').map(h=>h.amount),[19990]);
 assert.deepEqual(extractPriceHints('小 計 19,990円\n支 払 総 額 20,500円'),[]);
 assert.deepEqual(extractPriceHints('123 456'),[]);
});

test('AIから貼り付ける商品・連絡先ブロックを分離して価格候補を保持する',()=>{
 const raw='商品名: 架空テーブル3点セット\n型番: AB-123\nメーカー: 架空家具\n販売店: 架空店舗\n税込価格: 19990円\n送料: 2750円\n備考: セット価格\n\n商品名: 架空チェア\n備考: 単品価格は画像から判別できない\n\n連絡先名: 架空配送窓口\n電話番号: 03-1111-2222\n受付時間: 9:00-17:00';
 const result=parseBulkScreenshot(raw,'auto');
 assert.equal(result.candidates.length,3);
 assert.equal(result.candidates[0].kind,'items');
 assert.equal(result.candidates[0].data.price,19990);
 assert.equal(result.candidates[0].data.shipping,2750);
 assert.equal(result.candidates[1].data.price,null);
 assert.equal(result.candidates[2].kind,'contacts');
 assert.equal(result.candidates[2].data.phone,'03-1111-2222');
});

test('購入候補から仮予算を採用する場合は既知の現金費用のみ計上する',()=>{
 assert.deepEqual(offerBudget({price:19990,shipping:2750,fees:0,discount:500,points:90}),{amount:22240,complete:true});
 assert.deepEqual(offerBudget({price:19990}),{amount:19990,complete:false});
 assert.equal(offerBudget({price:null}),null);
 assert.equal(offerBudget({price:100,discount:200}),null);
 assert.equal(offerBudget({price:1000000000,shipping:1}),null);
});
test('OCR仮予算の明示採用でホームの集計が更新され、比較だけなら更新しない',async()=>{
 const first=parseBulkScreenshot('商品名: 架空テーブル\n税込価格: 19990円\n送料: 2750円').candidates[0];
 const second={...first,data:{...first.data,price:29990}};
 const [comparison]=await bulkChanges(previewBulk([first],[]),[0]);
 assert.equal(budget([comparison.record.data]).initial,0);
 const [created]=await bulkChanges(previewBulk([{...first,adoptBudget:true},second],[]),[0,1]);
 assert.equal(created.record.data.purchasePlanned,true);
 assert.equal(created.record.data.estimatedPrice,22740);
 assert.equal(created.record.data.actualPrice,null);
 assert.equal(budget([created.record.data]).initial,22740);
 assert.equal(budget([created.record.data]).pending,22740);
 assert.equal(budget([created.record.data]).actual,0);
 assert.equal(created.record.data.offers.length,2);
 const row=bulkRow('items','table',{name:'架空テーブル',status:'検討中',purchasePlanned:true,estimatedPrice:10000,qty:2,actualPrice:null});
 const [updated]=await bulkChanges(previewBulk([first,{...second,adoptBudget:true}],[row]),[0,1]);
 assert.equal(updated.record.data.estimatedPrice,32740);
 assert.equal(updated.record.data.qty,2);
 assert.equal(budget([updated.record.data]).initial,32740);
 assert.equal(updated.record.data.actualPrice,null);
 await assert.rejects(()=>bulkChanges(previewBulk([{...first,adoptBudget:true},{...second,adoptBudget:true}],[row]),[0,1]),/1件/);
 assert.ok(previewBulk([{...first,adoptBudget:true}],[{...row,data:{...row.data,actualPrice:10000}}])[0].blocked);
});

test('AI画像認識の明示備考と型番・店舗を保持し、不明価格は確定しない',()=>{
 const text='商品名: 架空テーブル\n型番: AB-123\nメーカー: 架空家具\n販売店: 架空店舗\n商品コード: 1234567890123\n備考: 単品価格は画像から判別できない\nメモ: セットと単品は別売り';
 const result=parseBulkScreenshot(text,'auto').candidates[0].data;
 assert.equal(result.price,null);
 assert.equal(result.product,'AB-123');
 assert.equal(result.store,'架空店舗');
 assert.equal(result.manufacturer,'架空家具');
 assert.equal(result.notes,'商品コード: 1234567890123\n単品価格は画像から判別できない\nセットと単品は別売り');
 assert.equal(intakePatch('items',{},result,'note-test').offers[0].notes,result.notes);
});

test('仮予算の採用は旧検討ステータスも許可し、支払済みや所有品を保護する',()=>{
 for(const status of ['','未検討','検討中','比較中','寸法待ち'])assert.equal(canAdoptOfferBudget({status,actualPrice:null}),true,status);
 for(const status of ['注文済み','受取済み','所有','見送り','購入済み','不明な状態'])assert.equal(canAdoptOfferBudget({status,actualPrice:null}),false,status);
 for(const data of [{actualPrice:1000},{actualPrice:0,actualPriceRecorded:true},{owned:true},{completed:true}])assert.equal(canAdoptOfferBudget({status:'検討中',...data}),false);
 assert.equal(canAdoptOfferBudget({status:'未検討',actualPrice:0}),true);
});

test('OCRで同名品目とゴミ箱が一致しても有効な登録先を明示選択できる',async()=>{
 const candidate=parseBulkScreenshot('商品名: 架空テーブル\n税込価格: 19990円').candidates[0];
 const live=bulkRow('items','live',{name:'架空テーブル',status:'検討中',purchasePlanned:true,estimatedPrice:10000});
 const second=bulkRow('items','second',{name:'架空テーブル',status:'検討中',purchasePlanned:true,estimatedPrice:20000});
 const trash={...bulkRow('items','trash',{name:'架空テーブル',status:'検討中',purchasePlanned:true}),deleted:true};
 const rows=[live,second,trash];
 const ambiguous=previewBulk([candidate],rows)[0];
 assert.ok(ambiguous.blocked);
 assert.equal(ambiguous.conflict.live,2);
 assert.equal(ambiguous.conflict.trash,1);
 assert.deepEqual(new Set(ambiguous.conflict.targetKeys),new Set([live.key,second.key]));
 const plan=previewBulk([{...candidate,targetKey:live.key,adoptBudget:true}],rows);
 assert.equal(plan[0].blocked,undefined);
 const [change]=await bulkChanges(plan,[0]);
 assert.equal(change.record.data.id,live.data.id);
 assert.equal(change.record.data.estimatedPrice,19990);
 assert.ok(previewBulk([{...candidate,targetKey:trash.key}],rows)[0].blocked);
 const onlyTrash=previewBulk([candidate],[trash])[0];
 assert.equal(onlyTrash.conflict.live,0);
 assert.deepEqual(onlyTrash.conflict.targetKeys,[]);
 assert.match(onlyTrash.blocked,/復元/);
});

test('仮予算未入力と登録済み0円を区別し、購入対象外や実額登録済みは未入力件数から除く',()=>{
 const rows=[{purchasePlanned:true,estimatedPrice:null},{purchasePlanned:true,estimatedPrice:''},{purchasePlanned:true,estimatedPrice:0},{purchasePlanned:true,estimatedPrice:2000},{purchasePlanned:false,estimatedPrice:null},{purchasePlanned:true,actualPrice:400},{purchasePlanned:true,actualPrice:0,actualPriceRecorded:true},{purchasePlanned:true,status:'見送り'}];
 assert.equal(hasEstimate(rows[0]),false);
 assert.equal(hasEstimate(rows[1]),false);
 assert.equal(hasEstimate(rows[2]),true);
 assert.equal(missingEstimateCount(rows),2);
 assert.equal(budget(rows).pending,2000);
 assert.equal(budget(rows).actual,400);
});

import {sharedFixedCostSnapshot,readSharedFixedCosts,compareSharedFixedCosts} from '../experiments/shared-fixed-cost-read.js';
test('共用固定費の読み取り試作は停止分を除外し、同名別IDを保持、個人データ・古いキャッシュを拒否する',async()=>{
 const p={name:'家賃',amount:100000,day:1,category:'housing',active:true};
 const doc=(id,data)=>({id,data:()=>data}),server=docs=>({docs,metadata:{fromCache:false,hasPendingWrites:false}});
 const snap=server([doc('a',p),doc('b',{...p,amount:2000,day:2}),doc('stopped',{...p,active:false})]);
 const result=sharedFixedCostSnapshot(snap);assert.equal(result.monthly,102000);assert.deepEqual(result.items.map(x=>x.id),['a','b']);
 assert.equal(sharedFixedCostSnapshot(server([])).monthly,0);
 for(const bad of [{...snap,metadata:{fromCache:true,hasPendingWrites:false}},{...snap,metadata:{fromCache:false,hasPendingWrites:true}},server([doc('a',p),doc('a',p)]),server([doc('private',{...p,ownerUid:'u'})]),server([doc('bad',{...p,amount:-1})])])assert.throws(()=>sharedFixedCostSnapshot(bad));
 const app={options:{projectId:'futarikakeibo-f281b'}},auth={app,currentUser:{uid:'u'}},db={app},calls=[];
 const api={db,auth,collection:(d,path)=>{assert.equal(d,db);calls.push(path);return path},getDocsFromServer:async path=>{assert.equal(path,'fixedCosts');return snap}};
 assert.deepEqual(await readSharedFixedCosts(api),result);assert.deepEqual(calls,['fixedCosts']);
 await assert.rejects(readSharedFixedCosts({...api,db:{app:{options:{projectId:'wrong'}}}}));
 await assert.rejects(readSharedFixedCosts({...api,getDocsFromServer:async()=>{auth.currentUser={uid:'v'};return snap}}));
 const row=(id,title,amount,costBasis)=>({key:id,kind:'guides',data:{title,amount,costBasis}});
 const rows=[row('m','家賃',100000,'月額固定費（確定）'),row('y','年額契約',12000,'年額固定費（確定）'),row('e','通信費',3000,'月額固定費（見込み）')];
 const before=JSON.stringify(rows);
 assert.deepEqual(compareSharedFixedCosts(rows,result),{ledgerMonthly:102000,ledgerCount:2,localMonthly:100000,localMonthlyCount:1,localAnnual:12000,estimatedMonthly:3000,estimatedCount:1});
 assert.equal(compareSharedFixedCosts(rows,null).ledgerMonthly,null);assert.equal(compareSharedFixedCosts(rows,sharedFixedCostSnapshot(server([]))).ledgerMonthly,0);
 assert.equal(JSON.stringify(rows),before);
});

test('税込を含む月額料金を購入価格として候補にせず、別の一括価格を残す',()=>{
 for(const monthly of ['月 額 料 金：\n2,480円（税込）','毎 月 の お 支 払 い：\n税込価格：\n2,480円','月額料金：2,480円（税込）','2,480円 / 月','月 々：\n税込価格：\n2,480円','月々のお支払い：\n税込金額：\n2,480円','分割払い：\n税込価格：\n2,480円','税込価格：2,480円（1か月あたり）','販売価格：2,480円（税込）／月']){
  assert.equal(parseScreenshot('items','商品名：架空洗濯機\n'+monthly).price,null,monthly);
  assert.deepEqual(extractPriceHints(monthly,{priceOnly:true}),[],monthly);
  const combined=monthly+'\n販売価格：29,800円';
  assert.equal(parseScreenshot('items','商品名：架空洗濯機\n'+combined).price,29800,monthly);
  assert.equal(parseBulkScreenshot('商品名：架空洗濯機\n'+combined,'items').candidates[0].data.price,29800,monthly);
  assert.equal(parseScreenshot('items','架空洗濯機\n商品コード：12345678\n'+combined).price,29800,monthly);
  assert.deepEqual(extractPriceHints(combined).map(x=>x.amount),[29800],monthly);
 }
 assert.deepEqual(extractPriceHints('2,480円',{priceOnly:true}).map(x=>x.amount),[2480]);
});

test('明示された送料・設置費・手数料の税込額を商品代にしない',()=>{
 const product='商品名：架空洗濯機\n';
 for(const fee of ['送 料：\n税込価格：\n550円','配送料（税込）\n550円（税込）','設置料：\n税込金額 2,200円','決済手数料：\n税込：\n330円']){
  assert.equal(parseScreenshot('items',product+fee).price,null,fee);
  assert.deepEqual(extractPriceHints(product+fee),[],fee);
  assert.deepEqual(extractPriceHints(fee,{priceOnly:true}),[],fee);
  const combined=product+fee+'\n販売価格：33,000円';
  assert.equal(parseScreenshot('items',combined).price,33000,fee);
  assert.equal(parseBulkScreenshot(combined,'items').candidates[0].data.price,33000,fee);
  assert.deepEqual(extractPriceHints(combined).map(x=>x.amount),[33000],fee);
 }
 const separate='送料：\n550円\n税込価格：\n33,000円';
 assert.equal(parseScreenshot('items',product+separate).shipping,550);
 for(const text of [separate,'送料：\n販売価格：\n33,000円','送料：\n税込価格：\n販売価格：33,000円','税抜価格：\n税込価格：\n33,000円']){
  assert.equal(parseScreenshot('items',product+text).price,33000,text);
  assert.deepEqual(extractPriceHints(text).map(x=>x.amount),[33000],text);
 }
 assert.deepEqual(extractPriceHints('550円',{priceOnly:true}).map(x=>x.amount),[550]);
});

test('座標OCRで月額の文脈は同じ列の近接金額だけに適用する',()=>{
 const c=['架空洗濯機','架空冷蔵庫'].map(name=>({kind:'items',data:{name}}));
 const l=(text,x,y)=>({text,bbox:{x0:x,x1:x+110,y0:y,y1:y+15}});
 for(const heading of ['月 額 料 金','月々のお支払い','分 割 払 い']){
  const layout=[l('商品名: 架空洗濯機',0,0),l('商品名: 架空冷蔵庫',150,0),l(heading,0,30),l('税込価格',0,47),l('2,480円',0,65),l('24,000円',150,65)];
  assert.deepEqual(spatialPriceHints(c,layout),[{index:1,amount:24000,uncertain:true}],heading);
 }
});


test('一覧分類は統合・重複設定・空分類を保ち、同じ分類設定を項目ごとに解析しない',()=>{
 const names=['統合先','空分類'],aliases=[{from:'旧分類',to:'統合先'},{from:'旧分類',to:'予備'},{from:'統合先',to:'別分類'},{from:'無効',to:''}];
 let settingsReads=0;
 const meta={[categoryLayoutKey]:{get items(){settingsReads++;return {names,aliases}}}};
 const rows=Array.from({length:800},(_,i)=>({kind:'items',data:{name:'架空の品目 '+i,category:'旧分類',estimatedPrice:1},deleted:i%10===0}));
 const expected=rows.map(r=>categoryName('items',r.data,meta));
 settingsReads=0;
 const resolve=categoryNameForList('items',meta);
 assert.deepEqual(rows.map(r=>resolve(r.data)),expected);
 assert.equal(resolve({category:'未設定名'}),'未設定名');
 assert.equal(resolve({category:' '}),'未分類');
 assert.equal(resolve({category:'無効'}),'無効');
 assert.equal(settingsReads,1);
 settingsReads=0;
 assert.deepEqual(categoryEntries('items',rows,meta),[{name:'空分類',count:0},{name:'統合先',count:720}]);
 assert.equal(settingsReads,1);
 settingsReads=0;
 const [group]=budgetBreakdown(rows,meta);
 assert.equal(group.category,'統合先');assert.equal(group.sums.initial,720);assert.equal(settingsReads,1);
});

test('明記された決済や振込などの手数料を商品価格や金額候補にしない',()=>{
 const item='商品名：架空冷蔵庫\n型番：ACX-101\n';
 const retail='架空冷蔵庫 (ACX-101)\n商品コード：1234567890\n';
 const sale='\n販売価格：39,800円';
 for(const fee of ['決済手数料：330円','取 扱 手 数 料： 550円','手数料\n330円','代引手数料（税込）\n330円','代引き手数料\n税込：\n330円','振込手数料\n¥330','設置手数料：550円']){
  assert.equal(parseScreenshot('items',item+fee).price,null,fee);
  assert.equal(parseScreenshot('items',retail+fee).price,null,fee);
  assert.deepEqual(extractPriceHints(fee),[],fee);
  assert.deepEqual(extractPriceHints(fee,{priceOnly:true}),[],fee);
  assert.equal(parseScreenshot('items',item+fee+sale).price,39800,fee);
  assert.equal(parseScreenshot('items',retail+fee+sale).price,39800,fee);
  assert.equal(parseBulkScreenshot(item+fee+sale,'items').candidates[0].data.price,39800,fee);
  assert.deepEqual(extractPriceHints(fee+sale).map(x=>x.amount),[39800],fee);
 }
 assert.equal(parseScreenshot('items',item+'設置手数料：550円'+sale).fees,550);
 assert.deepEqual(extractPriceHints('330円',{priceOnly:true}).map(x=>x.amount),[330]);
});

test('決済手数料の税込見出しをまたいで別の商品に割り当てない',()=>{
 const c=['架空洗濯機','架空冷蔵庫'].map(name=>({kind:'items',data:{name}}));
 const l=(text,x,y)=>({text,bbox:{x0:x,x1:x+110,y0:y,y1:y+15}});
 const layout=[l('商品名: 架空洗濯機',0,0),l('商品名: 架空冷蔵庫',150,0),l('振 込 手 数 料',0,30),l('税込：',0,47),l('330円',0,65),l('24,000円',150,65)];
 assert.deepEqual(spatialPriceHints(c,layout),[{index:1,amount:24000,uncertain:true}]);
});

test('個別OCRで原本確認した0円を未入力と区別し、既知価格は上書きしない',()=>{
 const values={name:'架空のもらい物',offers:[{id:'unknown',product:'架空棚',price:null},{id:'paid',product:'架空机',price:500}]};
 for(const raw of ['0円','税込価格：0円']){
  const parsed=parseScreenshot('items',raw);
  assert.equal(parsed.price,0);
  assert.deepEqual(intakePatch('items',values,{...parsed,priceOnlyTarget:'unknown'},'dummy'),{offers:[{...values.offers[0],price:0},values.offers[1]]});
  assert.deepEqual(intakePatch('items',values,{...parsed,priceOnlyTarget:'paid'},'dummy'),{});
 }
 for(const raw of ['0','送料：0円','設置費：0円','値引き：0円','0ポイント']){
  assert.equal(parseScreenshot('items',raw).price,null);
  assert.deepEqual(extractPriceHints(raw,{priceOnly:true}),[]);
 }
 assert.equal(intakePatch('items',{name:'架空棚',offers:[]},{price:0,priceOnlyTarget:'new'},'dummy').offers[0].price,0);
 assert.deepEqual(intakePatch('items',values,{price:-1,priceOnlyTarget:'unknown'},'dummy'),{});
});

test('OCRの金額候補は負号を落として正の価格にしない',()=>{
  for (const mode of [{}, {priceOnly:true}]) {
    for (const input of ['−500円','- 500円','－500円','△500円','▲ 1,000円','− ¥500','¥ - 500円','販売価格: — 500円']) {
      assert.deepEqual(extractPriceHints(input,mode),[],input);
    }
    const mixed='商品名: 架空ライト\n販売価格: 7,400円\n− 500円';
    assert.deepEqual(extractPriceHints(mixed,mode).map(hint=>hint.amount),[7400]);
    assert.deepEqual(extractPriceHints('候補: 2,000円、△500円',mode).map(hint=>hint.amount),[2000]);
    assert.equal(parseScreenshot('items',mixed).price,7400);
  }
});

test('OCRで桁の区切りが空白になった価格を一部の数字だけとして採用しない',()=>{
  for (const mode of [{}, {priceOnly:true}]) {
    for (const input of ['18 490円','¥18 490円','税込価格: 18 490円','18\t490円','1 234 567円','¥1 234 567円','¥18 490 円 (税込)','19 999 円 3点','−18 490円']) {
      assert.deepEqual(extractPriceHints(input,mode),[],input);
    }
    for (const [input,amounts] of [
      ['18 490円\n販売価格: 20,100円',[20100]],
      ['2個 490円',[490]],
      ['480円 520円',[480,520]],
      ['18 ¥490',[490]],
      ['¥18 490g',[18]],
    ]) assert.deepEqual(extractPriceHints(input,mode).map(h=>h.amount),amounts,input);
  }
});

test('個別連絡先OCRで分かれた受付時間・電話の見出しを読み取り、空欄だけを補う',()=>{
  const name='会社名: 架空窓口';
  const parsed=parseScreenshot('contacts',name+'\n受 付 時 間：\n平日：９：００〜１７：３０\nＴ Ｅ Ｌ：\n0120-123-456');
  assert.deepEqual(parsed,{name:'架空窓口',phone:'0120-123-456',hours:'平日:9:00〜17:30'});
  assert.deepEqual(intakePatch('contacts',{name:'登録済み',hours:'確認済み受付時間',phone:''},parsed,'synthetic'),{phone:'0120-123-456'});
  assert.equal(parseScreenshot('contacts',name+'\nＴ Ｅ Ｌ ：0120-123-456').phone,'0120-123-456');
  assert.equal(parseScreenshot('contacts',name+'\n営 業 時 間 ：\n9:00–17:00 (土日除く)').hours,'9:00–17:00 (土日除く)');
  assert.equal(parseScreenshot('contacts',name+'\n対応時間\n24時間受付').hours,'24時間受付');
  for (const after of ['TEL: 03-1234-5678','03-1234-5678','予約: 9:00-17:00','09:72-17:00','https://example.invalid/09:00','別の架空窓口']) {
    assert.equal(parseScreenshot('contacts',name+'\n受付時間\n'+after).hours,'',after);
  }
  assert.equal(parseScreenshot('contacts',name+'\n受付時間\n9:00-17:00\n営業時間: 8:00-19:00').hours,'');
  assert.equal(parseScreenshot('contacts',name+'\nＦ Ａ Ｘ：\n03-1234-5678').phone,'');
});

test('OCRで最低価格や価格帯を購入額の入力候補にしない',()=>{
 const noAmount=[
  '販売価格: 1,980円〜','¥1,980～¥3,980','1,980円から','最低価格: 1,980円',
  '最 高 価 格: 3,980円','税込価格: 1,980円以上','19,800円 (税込) から',
  '1,980円 ～ 3,980円','¥1,980 – ¥3,980','価格帯\n1,980円',
  '1,980円〜\n3,980円','¥1,980〜\n〜¥3,980',
 ];
 for(const priceOnly of [false,true]){
  for(const raw of noAmount)assert.deepEqual(extractPriceHints(raw,{priceOnly}),[],raw);
  assert.deepEqual(extractPriceHints('候補: 2,480円、1,980円〜',{priceOnly}).map(h=>h.amount),[2480]);
  assert.deepEqual(extractPriceHints('1,980円〜8,990円\n販売価格: 9,500円',{priceOnly}).map(h=>h.amount),[9500]);
 }
 for(const raw of noAmount){
  assert.equal(parseScreenshot('items','商品名: ライト\n'+raw).price,null,raw);
  assert.equal(parseScreenshot('items','シーリングライト\n商品コード 2110100030659\n'+raw).price,null,raw);
 }
 assert.equal(parseScreenshot('items','商品名: ライト\n1,980円〜\n3,980円\n販売価格: 9,500円').price,9500);
 assert.equal(parseScreenshot('items','商品名: ライト\n税込価格:\n19,800円 (税込)').price,19800);
});

test('座標OCRは同じ列で価格帯の直後にある金額だけを除外する',()=>{
 const row=(text,x,y)=>({text,bbox:{x0:x,x1:x+140,y0:y,y1:y+14}});
 const a=row('商品名: ライト',0,0),b=row('商品名: ベッド',200,0);
 const items=[{kind:'items',data:{name:'ライト'}},{kind:'items',data:{name:'ベッド'}}];
 for(const heading of ['最低価格','価格帯','1,980円〜']){
  assert.deepEqual(spatialPriceHints(items,[a,b,row(heading,0,20),row('3,980円',0,40),row('24,000円',200,40)]),
   [{index:1,amount:24000,uncertain:true}],heading);
  assert.deepEqual(spatialPriceHints(items,[a,b,row(heading,0,20),row('販売価格: 3,980円',0,40)]),
   [{index:0,amount:3980,uncertain:true}],heading);
 }
});


test('一括部分保存の照合基準には保存した項目だけを反映する',()=>{
  const peer={key:'contacts~other',kind:'contacts',deleted:false,revision:4,data:{id:'other',name:'架空の窓口',phone:'0120-111-222'}};
  const own={key:'contacts~own',kind:'contacts',deleted:false,revision:1,data:{id:'own',name:'架空の受付'}};
  const unchanged={key:'contacts~unchanged',kind:'contacts',deleted:false,revision:3,data:{id:'unchanged',name:'架空の問い合わせ先'}};
  const original=[peer,own,unchanged];
  const changes=[
    {record:{kind:'contacts',data:{...own.data,hours:'9:00〜18:00'}},revision:1},
    {record:{kind:'contacts',data:unchanged.data},revision:3},
    {record:{kind:'items',data:{id:'new',name:'架空ライト'}},revision:0}
  ];
  const baseline=savedBulkBaseline(original,changes);
  assert.equal(baseline[0],peer);
  assert.equal(baseline[1].revision,2);
  assert.equal(baseline[1].data.hours,'9:00〜18:00');
  assert.equal(baseline[2],unchanged); // A no-op does not increment the stored version.
  assert.deepEqual(baseline[3],{key:'items~new',kind:'items',deleted:false,revision:1,data:{id:'new',name:'架空ライト'}});
  const candidate=[{kind:'contacts',data:{name:peer.data.name,phone:'0120-555-666'}}];
  const live=[{...peer,revision:5,data:{...peer.data,phone:'0120-333-444'}},...baseline.slice(1)];
  assert.notEqual(bulkSignature(previewBulk(candidate,baseline)),bulkSignature(previewBulk(candidate,live)));
  assert.equal(original[1].revision,1);
});


test('生活情報の用途絞り込みは固定費・旧区分未設定・生活メモを欠落なく分離する',()=>{
 const rows=[{topic:'契約',costBasis:'月額固定費（確定）',amount:0},{topic:'保険',costBasis:'年額固定費（見込み）',amount:null},{topic:'生活費',costBasis:''},{topic:'固定費',costBasis:'集計対象外'},{topic:'ごみ出し',detail:'曜日を確認'},{topic:'その他',costBasis:'旧区分'}];
 assert.deepEqual(rows.filter(d=>listMatchesStatus('guides',d,'guide-cost')),rows.slice(0,3));
 assert.deepEqual(rows.filter(d=>listMatchesStatus('guides',d,'guide-memo')),rows.slice(3));
 assert.equal(rows.filter(d=>listMatchesStatus('guides',d,listDefaultStatus('guides'))).length,rows.length);
});

test('商品OCRで明示した還元額・下取り額を販売価格にせず、別の販売価格を残す',()=>{
 const item='商品名：架空冷蔵庫\n型番：ACX-101\n';
 const retail='架空冷蔵庫 (ACX-101)\n商品コード：1234567890\n';
 const sale='\n販売価格：39,800円';
 for(const promotion of ['キャッシュバック：5,000円','キ ャ ッ シ ュ バ ッ ク\n5,000円（税込）','下取り金額\n税込：\n5,000円','還元額：5,000円','5,000円 キャッシュバック']){
  assert.equal(parseScreenshot('items',item+promotion).price,null,promotion);
  assert.equal(parseScreenshot('items',retail+promotion).price,null,promotion);
  assert.deepEqual(extractPriceHints(promotion),[],promotion);
  assert.deepEqual(extractPriceHints(promotion,{priceOnly:true}),[],promotion);
  assert.equal(parseScreenshot('items',item+promotion+sale).price,39800,promotion);
  assert.equal(parseScreenshot('items',retail+promotion+sale).price,39800,promotion);
  assert.equal(parseBulkScreenshot(item+promotion+sale,'items').candidates[0].data.price,39800,promotion);
  assert.deepEqual(extractPriceHints(promotion+sale).map(x=>x.amount),[39800],promotion);
 }
 assert.deepEqual(extractPriceHints('5,000円').map(x=>x.amount),[5000]);
});

test('座標OCRでは還元の直後の額だけを購入価格から除外する',()=>{
 const c=['架空洗濯機','架空冷蔵庫'].map(name=>({kind:'items',data:{name}}));
 const l=(text,x,y)=>({text,bbox:{x0:x,x1:x+110,y0:y,y1:y+15}});
 const rows=[l('商品名：架空洗濯機',0,0),l('商品名：架空冷蔵庫',150,0),l('キ ャ ッ シ ュ バ ッ ク',0,30),l('税込：',0,47),l('5,000円',0,65),l('24,000円',150,65)];
 assert.deepEqual(spatialPriceHints(c,rows),[{index:1,amount:24000,uncertain:true}]);
});

test('座標OCRは還元見出しの後でも別の明示販売価格を残す',()=>{
 const c=['架空洗濯機','架空冷蔵庫'].map(name=>({kind:'items',data:{name}}));
 const l=(text,x,y)=>({text,bbox:{x0:x,x1:x+110,y0:y,y1:y+15}});
 const base=[l('商品名：架空洗濯機',0,0),l('商品名：架空冷蔵庫',150,0),l('キャッシュバック',0,30)];
 const expected=[{index:0,amount:39800,uncertain:true}];
 assert.deepEqual(spatialPriceHints(c,[...base,l('販売価格：39,800円',0,47)]),expected);
 assert.deepEqual(spatialPriceHints(c,[...base,l('販売価格：',0,47),l('39,800円',0,65)]),expected);
});

test('金額OCRを繰り返しても正規化状態を次の読み取りに持ち越さない',()=>{
 const checks=[
  ['販 売 価 格：\n12340',{},[12340]],
  ['配 送 料：9,000円',{},[]],
  ['12,800.',{priceOnly:true},[12800]],
  ['12,800.',{},[]],
 ];
 for(let round=0;round<4;round++){
  for(const [text,options,expected] of checks){assert.deepEqual(extractPriceHints(text,options).map(x=>x.amount),expected);}
 }
});

test('商品OCRで年額と年会費を販売価格から除き、別記の販売価格は残す',()=>{
 const item='商品名：架空の家電\n型番：A-111\n';
 const retail='架空の家電 (A-111)\n商品コード：1234567890\n';
 const sale='\n販売価格：39,800円';
 for(const annual of ['年 額 料 金：\n2,980円（税込）','年額利用料：2,980円（税込）','販売価格：2,980円（税込）／年','税込価格：2,980円（1年あたり）','年会費：\n税込価格：\n2,980円','毎年のお支払い：2,980円','年払い：2,980円']){
  assert.equal(parseScreenshot('items',item+annual).price,null,annual);
  assert.equal(parseScreenshot('items',retail+annual).price,null,annual);
  assert.deepEqual(extractPriceHints(annual),[],annual);
  assert.deepEqual(extractPriceHints(annual,{priceOnly:true}),[],annual);
  assert.equal(parseBulkScreenshot(item+annual+sale,'items').candidates[0].data.price,39800,annual);
  assert.deepEqual(extractPriceHints(annual+sale).map(x=>x.amount),[39800],annual);
 }
 assert.deepEqual(extractPriceHints('2,980円').map(x=>x.amount),[2980]);
});

test('座標OCRは年会費の近接金額に限って除外する',()=>{
 const c=['架空洗濯機','架空冷蔵庫'].map(name=>({kind:'items',data:{name}}));
 const l=(text,x,y)=>({text,bbox:{x0:x,x1:x+110,y0:y,y1:y+15}});
 const layout=[l('商品名: 架空洗濯機',0,0),l('商品名: 架空冷蔵庫',150,0),l('年 会 費',0,30),l('税込価格：',0,47),l('2,980円',0,65),l('24,000円',150,65)];
 assert.deepEqual(spatialPriceHints(c,layout),[{index:1,amount:24000,uncertain:true}]);
});

test('期限順の事前キー算出は旧比較式と同順で、未確定日・同日・不正日・入力順を保護する',()=>{
 for(const kind of ['tasks','delivery']){
  const field=kind==='delivery'?'date':'due';
  const rows=Array.from({length:240},(_,i)=>({key:'synthetic-'+i,kind,data:{[field]:i%7===0?'2027-01-15':i%13===0?'2027-02-30':'',dueOffsetDays:i%11===0?null:((i*137)%89)-44}}));
  const before=JSON.stringify(rows);
  for(const meta of [{moveInConfirmed:true,moveInDate:'2027-01-15'},{moveInConfirmed:false,moveInDate:'2027-01-15'},{moveInConfirmed:true,moveInDate:'2027-02-30'},{moveInConfirmed:true,moveInDate:'2028-02-29'}]){
   const expected=[...rows].sort((a,b)=>(effectiveDay(kind,a.data,meta)||'~').localeCompare(effectiveDay(kind,b.data,meta)||'~'));
   const actual=sortByEffectiveDay(rows,kind,meta);
   assert.deepEqual(actual.map(r=>r.key),expected.map(r=>r.key));
   actual.forEach((r,i)=>assert.equal(r,expected[i]));
   assert.equal(JSON.stringify(rows),before);
  }
  assert.deepEqual(sortByEffectiveDay([],kind,{}),[]);
 }
});

test('準備チェックリストは既存5種類を統合しゴミ箱・改善要望を除外し確定期限だけ並べる',()=>{
  const rows=[
    {key:'a',kind:'tasks',data:{title:'電気',dueOffsetDays:-1,completed:false}},
    {key:'b',kind:'measurements',data:{title:'冷蔵庫',checked:true}},
    {key:'c',kind:'delivery',data:{target:'ベッド',date:'2028-03-01',status:'手配済み'}},
    {key:'d',kind:'questions',data:{title:'電気の容量',checked:false}},
    {key:'e',kind:'network',data:{title:'回線',checked:false}},
    {key:'f',kind:'questions',data:{title:'改善',to:feedbackMarker}},
    {key:'g',kind:'tasks',deleted:true,data:{title:'削除'}},
    {key:'h',kind:'items',data:{name:'電気'}},
  ];
  const before=JSON.stringify(rows);
  const entries=preparationRows(rows,{moveInDate:'2028-03-01',moveInConfirmed:true});
  assert.deepEqual(entries.map(e=>e.row.key),['a','c','b','d','e']);
  assert.deepEqual(entries.map(e=>e.day),['2028-02-29','2028-03-01','','','']);
  assert.equal(preparationRows(rows,{moveInDate:'2028-03-01',moveInConfirmed:false}).find(e=>e.row.key==='a').day,'');
  assert.deepEqual(filterPreparation(entries,{search:'電気'}).map(e=>e.row.key),['a','d']);
  assert.deepEqual(filterPreparation(entries,{status:'done'}).map(e=>e.row.key),['b']);
  assert.deepEqual(filterPreparation(entries,{kind:'delivery'}).map(e=>e.row.key),['c']);
  assert.deepEqual(preparationPatch('tasks',rows[0].data),{completed:true,status:'完了'});
  assert.deepEqual(preparationPatch('measurements',rows[1].data),{checked:false});
  assert.equal(preparationPatch('delivery',rows[2].data),null);
  assert.equal(JSON.stringify(rows),before);
});

test('準備の時期は明示された時期と確定した入居日からのみ分類する',()=>{
  const meta={moveInDate:'2028-03-01',moveInConfirmed:true};
  const row=(kind,data)=>({kind,data});
  assert.equal(preparationStage(row('measurements',{when:'購入前'}),meta),'purchase');
  assert.equal(preparationStage(row('tasks',{phase:'入居後'}),meta,'2028-02-28'),'after');
  assert.equal(preparationStage(row('tasks',{phase:'予定を確認してから'}),meta,'2028-02-28'),'unknown');
  assert.equal(preparationStage(row('delivery',{}),meta,'2028-02-28'),'before');
  assert.equal(preparationStage(row('delivery',{}),meta,'2028-03-01'),'day');
  assert.equal(preparationStage(row('delivery',{}),meta,'2028-03-02'),'after');
  assert.equal(preparationStage(row('delivery',{}),{...meta,moveInConfirmed:false},'2028-03-01'),'unknown');
  assert.equal(preparationStage(row('network',{area:'玄関'}),meta),'unknown');
  const entries=preparationRows([{kind:'tasks',data:{title:'電気',phase:'入居前'}},{kind:'measurements',data:{title:'幅',when:'購入前'}},{kind:'questions',data:{title:'確認'}}],meta);
  assert.deepEqual(filterPreparation(entries,{stage:'purchase'}).map(e=>e.row.data.title),['幅']);
  assert.deepEqual(filterPreparation(entries,{stage:'unknown'}).map(e=>e.row.data.title),['確認']);
});

test('準備の場所は既存の明示欄から取得し、同じ場所の異なる種類を絞り込める',()=>{
  const rows=[
    {key:'m',kind:'measurements',data:{title:'幅',area:'  玄関  '}},
    {key:'d',kind:'delivery',data:{target:'棚',location:'玄関',status:'手配済み'}},
    {key:'n',kind:'network',data:{title:'回線',area:'ＬＤＫ'}},
    {key:'t',kind:'tasks',data:{title:'玄関の確認',stage:'玄関'}},
    {key:'q',kind:'questions',data:{title:'確認',to:'玄関'}},
    {key:'u',kind:'delivery',data:{target:'玄関へ配送'}},
    {key:'z',kind:'measurements',data:{title:'別の場所',area:'unset'}},
  ];
  const before=JSON.stringify(rows),entries=preparationRows(rows);
  assert.deepEqual(new Set(preparationAreas(entries)),new Set(['玄関','LDK','unset']));
  assert.deepEqual(new Set(filterPreparation(entries,{area:'place:玄関'}).map(e=>e.row.key)),new Set(['m','d']));
  assert.deepEqual(filterPreparation(entries,{area:'place:玄関',kind:'delivery'}).map(e=>e.row.key),['d']);
  assert.deepEqual(new Set(filterPreparation(entries,{area:'unset'}).map(e=>e.row.key)),new Set(['t','q','u']));
  assert.deepEqual(filterPreparation(entries,{area:'place:unset'}).map(e=>e.row.key),['z']);
  assert.equal(filterPreparation(entries,{area:'place:不存在'}).length,0);
  assert.equal(JSON.stringify(rows),before);
});

test('同名の準備候補は種類と完了状態を横断し、元データを変更しない',()=>{
 const rows=[
  {key:'a',kind:'tasks',data:{title:'  ＷｉＦｉ  確認 ',completed:true}},
  {key:'b',kind:'network',data:{title:'wifi 確認',area:'玄関'}},
  {key:'c',kind:'questions',data:{title:'wifi 確認',to:'管理会社'}},
  {key:'d',kind:'tasks',data:{title:'wifi 確認（別件）'}},
  {key:'e',kind:'tasks',data:{title:'wifi 確認'},deleted:true},
  {key:'f',kind:'questions',data:{title:'wifi 確認',to:feedbackMarker}},
  {key:'g',kind:'tasks',data:{title:' '}},
  {key:'h',kind:'network',data:{title:''}},
 ];
 const before=JSON.stringify(rows),entries=preparationRows(rows),groups=preparationDuplicateNames(entries);
 assert.equal(groups.length,1);
 assert.deepEqual(new Set(groups[0].map(e=>e.row.key)),new Set(['a','b','c']));
 assert.ok(groups[0].some(e=>e.done));assert.ok(groups[0].some(e=>!e.done));
 assert.equal(JSON.stringify(rows),before);
 assert.deepEqual(preparationDuplicateNames([]),[]);
});

test('準備の追加候補は既存名と代表別名を照合し、完了項目も重複扱いする',()=>{
 const rows=[{key:'a',kind:'tasks',data:{title:'ガス開栓',completed:true}},{key:'b',kind:'questions',data:{title:'  搬入経路  '}},{key:'c',kind:'tasks',data:{title:'住所変更'},deleted:true},{key:'d',kind:'questions',data:{title:'水道契約',to:feedbackMarker}}];
 const before=JSON.stringify(rows),suggestions=preparationSuggestions(preparationRows(rows));
 assert.equal(suggestions.length,20);
 assert.deepEqual(suggestions.filter(s=>s.registered).map(s=>s.id),['gas','route']);
 assert.equal(suggestions.find(s=>s.id==='washer').data.when,'購入前');
 assert.equal(suggestions.find(s=>s.id==='damage').data.phase,'入居当日');
 suggestions[0].data.title='変更';
 assert.equal(preparationSuggestions([])[0].data.title,'電気の使用開始手続き');
 assert.equal(JSON.stringify(rows),before);
 assert.equal(preparationStage({kind:'tasks',data:{phase:'constructor'}}),'unknown');
 assert.equal(preparationStage({kind:'tasks',data:{phase:'__proto__'}}),'unknown');
});

test('総合購入計画は同名・別名で既存IDを維持し、数量合計と保留・見送りを反映する',()=>{
 const next={product:'架空型番',store:'架空店',url:'https://example.com/product',qty:2,estimatedPrice:2000,offers:[{id:'a',product:'架空型番',price:2000},{id:'b',product:'別候補',price:3000}],notes:'架空の更新',check:'採寸',phase:'発注前'};
 const proposal=(id,name,intent='planned',extra={})=>({id,name,category:'家電',aliases:[],intent,existingOnly:intent==='skip',guardDelivery:false,reason:'架空',next,...extra});
 const plan=parsePurchaseReview(JSON.stringify({format:'newlife-purchase-review-v2',items:[proposal('p1','架空の家電','planned',{aliases:['架空別名']}),proposal('p2','架空の不要品','skip'),proposal('p3','架空の保留品','hold'),proposal('p4','架空の購入済品'),proposal('p5','架空の新品')]}));
 const row=(id,name,extra={})=>({kind:'items',key:'items~'+id,revision:7,deleted:false,data:{id,name,category:'既存分類',qty:1,estimatedPrice:1000,status:'検討中',actualPrice:0,owned:false,completed:false,purchasePlanned:true,notes:'既存メモ',...extra}});
 const original=[row('old','架空別名',{offers:[{id:'previous',product:'旧候補'}],manufacturer:'旧メーカー'}),row('skip','架空の不要品'),row('hold','架空の保留品'),row('paid','架空の購入済品',{actualPrice:500})];
 const copy=JSON.stringify(original),p=purchaseReviewPreview(original,plan);
 assert.equal(p[0].change.record.data.id,'old');assert.equal(p[0].change.record.data.category,'既存分類');assert.equal(p[0].change.record.data.qty,2);assert.equal(p[0].afterBudget,2000);assert.equal(p[0].change.record.data.offers.length,2);assert.match(p[0].change.record.data.notes,/既存メモ/);assert.equal(p[0].change.revision,7);
 assert.equal(p[1].change.record.data.status,'見送り');assert.equal(p[1].afterBudget,0);assert.equal(p[1].change.record.data.estimatedPrice,1000);
 assert.equal(p[2].afterBudget,0);assert.equal(p[2].change.record.data.purchasePlanned,false);
 assert.ok(p[3].blocked);assert.equal(p[4].change.revision,0);assert.equal(p[4].change.record.data.actualPrice,null);assert.equal(p[4].afterBudget,2000);
 assert.equal(JSON.stringify(original),copy);
 assert.ok(purchaseReviewPreview([...original,row('dup','架空の家電')],plan)[0].blocked);
 assert.ok(purchaseReviewPreview([{...original[0],data:{...original[0].data,receipt:'架空領収書'}}],plan)[0].blocked);
 assert.ok(purchaseReviewPreview([{...original[0],deleted:true}],plan)[0].blocked);
 assert.throws(()=>parsePurchaseReview(JSON.stringify({...plan,items:[...plan.items,proposal('dup','架空別名')]})));
 assert.throws(()=>parsePurchaseReview(JSON.stringify({...plan,items:[proposal('unsafe','架空','planned',{next:{...next,actualPrice:0}})]})));
 assert.equal(selectedPurchaseChanges(p,['p1','p2','p3','p5']).length,4);
});

import {purchaseCategoryCleanup} from '../src/list-organize.js';
test('買い物分類を完全一致で整理し、全品目と既存の独自分類を保持する',()=>{
 const names=['家具・寝具','家電','床・家具・住宅保護用品','消耗品','食器・キッチン収納用品','水回り','生活','生活小物・電源・工具','洗濯・掃除','掃除・ゴミ処理用品','調理・食器','配送・設置','防災・救急用品','浴室・洗面所・トイレ','独自分類'];
 const rows=names.map((category,i)=>({key:'items~sample'+i,kind:'items',revision:1,data:{name:'架空品'+i,category,estimatedPrice:100,status:'検討中'}}));
 const before=JSON.stringify(rows),meta={title:'架空ノート'};
 const p=purchaseCategoryCleanup(rows,meta);
 assert.equal(p.before.length,15);assert.equal(p.after.length,11);assert.equal(p.after.reduce((s,e)=>s+e.count,0),rows.length);
 assert.equal(JSON.stringify(rows),before);assert.equal(p.next.title,meta.title);
 assert.equal(p.after.find(e=>e.name==='キッチン・調理・食器').count,2);
 assert.equal(p.after.find(e=>e.name==='独自分類').count,1);
 assert.equal(purchaseCategoryCleanup(rows,p.next).changes.length,0);
 const prior=changeCategoryLayout({},'items',rows,'merge','生活小物・電源・工具','独自分類');
 assert.throws(()=>purchaseCategoryCleanup(rows,prior));
 assert.equal(categoryName('items',rows[7].data,prior),'独自分類');
});

import {preparationOverlapGroups} from '../src/preparation.js';
test('手続きと採寸の名称が異なる場合も関連候補とし、購入・契約は自動整理しない',()=>{
 const rows=[{key:'task',kind:'tasks',data:{title:'洗濯機パン/蛇口・排水・設置高さ測定',due:'2028-02-01',detail:'担当者に確認'}},{key:'pan',kind:'measurements',data:{title:'防水パン内寸',area:'洗濯機置き場',answer:'60×60',checked:false}},{key:'tap',kind:'measurements',data:{title:'蛇口の高さ',area:'洗濯機置き場'}},{key:'buy',kind:'tasks',data:{title:'洗濯機の購入'}},{key:'fridge',kind:'measurements',data:{title:'冷蔵庫の幅'}},{key:'gas',kind:'tasks',data:{title:'ガス使用開始と立会い予約'}},{key:'deleted',kind:'measurements',deleted:true,data:{title:'洗濯機置き場'}}];
 const before=JSON.stringify(rows),groups=preparationOverlapGroups(preparationRows(rows));
 assert.deepEqual(groups.map(g=>g.label),['洗濯機置き場の採寸関連']);
 assert.deepEqual(new Set(groups[0].items.map(e=>e.row.key)),new Set(['task','pan','tap']));
 assert.equal(JSON.stringify(rows),before);
});

import {sharedMonthlyFixedCostStore} from '../experiments/shared-fixed-cost-edit.js';
test('共用固定費の双方向編集試作は家計簿と同じ1文書を使い、停止・競合・認証切替を保護する',async()=>{
 const app={options:{projectId:'futarikakeibo-f281b'}},db={app},auth={app,currentUser:{uid:'a'}};
 let serial=0,active=true;
 const stamp=()=>{const n=++serial;return {n,isEqual:other=>other?.n===n}};
 const value={name:'架空家賃',amount:100000,day:25,category:'housing',active:true};
 const records=new Map([['fixedCosts/rent',{...value,createdBy:'b',createdAt:stamp(),updatedBy:'b',updatedAt:stamp()}]]);
 const paths=[],writes=[];
 const api={db,auth,isCurrent:()=>active,collection:(_db,...p)=>{const path=p.join('/');paths.push(path);return path},doc:(_db,...p)=>{const path=p.join('/');paths.push(path);return path},
 getDocsFromServer:async path=>({metadata:{fromCache:false,hasPendingWrites:false},docs:[...records].filter(([k])=>k.startsWith(path+'/')).map(([k,v])=>({id:k.split('/').at(-1),data:()=>v}))}),
 serverTimestamp:stamp,runTransaction:async(_db,fn)=>{const staged=[];await fn({get:async path=>({exists:()=>records.has(path),data:()=>records.get(path)}),set:(path,v)=>staged.push([path,v])});for(const [path,v] of staged){records.set(path,v);writes.push(path)}}};
 const newlife=sharedMonthlyFixedCostStore(api);
 const ledger=sharedMonthlyFixedCostStore({...api,auth:{app,currentUser:{uid:'b'}}});
 const first=(await newlife.load()).rows[0],created=first.createdAt;
 await newlife.save('rent',{...value,amount:110000},first);
 assert.equal((await ledger.load()).monthly,110000);
 await assert.rejects(ledger.save('rent',{...value,amount:120000},first),/他の端末/);
 const latest=(await ledger.load()).rows[0];assert.equal(latest.createdBy,'b');assert.equal(latest.createdAt,created);
 await ledger.save('rent',{...value,amount:120000},latest);
 assert.equal((await newlife.load()).monthly,120000);
 await assert.rejects(newlife.save('rent',value),/他の端末/);
 await newlife.save('new',{...value,name:'架空通信費',amount:3000});
 assert.equal((await ledger.load()).monthly,123000);
 const current=(await ledger.load()).rows.find(r=>r.id==='rent');
 await ledger.save('rent',{...value,amount:120000,active:false},current);
 assert.equal((await newlife.load()).monthly,3000);
 assert.equal((await newlife.load()).rows.length,2);
 await assert.rejects(newlife.save('personal',{...value,ownerUid:'a'}));
 await assert.rejects(newlife.save('annual',{...value,cycle:'annual',paymentMonth:1}));
 auth.currentUser={uid:'c'};
 await assert.rejects(newlife.load(),/切り替わり/);
 active=false;await assert.rejects(ledger.load(),/切り替わり/);
 assert.throws(()=>sharedMonthlyFixedCostStore({...api,db:{app:{options:{projectId:'other'}}}}));
 assert.equal(records.size,2);assert.equal(writes.length,4);
 assert.ok(paths.every(p=>p==='fixedCosts'||p.startsWith('fixedCosts/')));
});

import {previewSharedFixedCostMigration,planSharedFixedCostLink,planSharedFixedCostUnlink} from '../experiments/shared-fixed-cost-migration.js';
test('既存生活固定費の移行は候補のみ提示し、同名・停止・年払い・見込みを区別して重複加算しない',()=>{
 const row=(key,title,amount,costBasis='月額固定費（確定）',deleted=false)=>({key,kind:'guides',data:{title,amount,costBasis},deleted});
 const rows=[row('rent','家賃',100000),row('net','通信費',4000),row('annual','年会費',12000,'年額固定費（確定）'),row('dup1','保険',500),row('dup2','保険',500),row('stopped','駐車場',8000),row('none','水道',3000),row('zero','無料',0),row('estimate','電気',5000,'月額固定費（見込み）'),row('deleted','削除済み',100,'月額固定費（確定）',true)];
 const p=(id,name,amount,extra={})=>({id,name,amount,active:true,...extra});
 const ledger=[p('r','家賃',100000),p('n','通信費',5000),p('a','年会費',12000,{cycle:'annual',paymentMonth:6}),p('d','保険',500),p('s','駐車場',8000,{active:false})];
 const before=JSON.stringify([rows,ledger]),result=previewSharedFixedCostMigration(rows,ledger);
 assert.deepEqual(result.entries.map(e=>e.status),['possible-match','needs-review','possible-match','ambiguous','ambiguous','needs-review','not-found','invalid']);
 assert.equal(result.entries[2].candidates[0].cycle,'annual');
 assert.equal(result.entries[5].candidates[0].active,false);
 assert.equal(result.ledgerAnnual,(100000+5000+500)*12+12000);
 assert.equal(result.localEstimatedAnnual,60000);
 assert.equal(result.requiresReview,true);assert.equal(JSON.stringify([rows,ledger]),before);
 assert.equal(previewSharedFixedCostMigration([],[]).ledgerMonthlyAverage,0);
 assert.throws(()=>previewSharedFixedCostMigration(rows,null));
 assert.throws(()=>previewSharedFixedCostMigration(rows,[...ledger,{...ledger[0]}]));
 assert.throws(()=>previewSharedFixedCostMigration(rows,[{...ledger[0],ownerUid:'other'}]));
 assert.equal(previewSharedFixedCostMigration([rows[0]],[ledger[0],p('other','家賃',100000)]).entries[0].status,'ambiguous');
});

import {sharedFixedCostStore} from '../experiments/shared-fixed-cost-edit.js';
test('双方向固定費は月払い・年払いを同じ正本で扱い、周期変更と不整合を保護する',async()=>{
 const app={options:{projectId:'futarikakeibo-f281b'}},db={app},auth={app,currentUser:{uid:'a'}};
 let serial=0,readCount=0,readHook=null,active=true,fail=false;
 const stamp=()=>{const n=++serial;return {n,isEqual:other=>other?.n===n}};
 const value={name:'架空会費',amount:1000,day:25,category:'other',active:true};
 const annual={...value,amount:12000,cycle:'annual',paymentMonth:6};
 const records=new Map([['fixedCosts/fee',{...value,createdBy:'b',createdAt:stamp(),updatedBy:'b',updatedAt:stamp()}]]);
 const calls=[];
 const api={db,auth,isCurrent:()=>active,annualEnabled:true,collection:(_db,...p)=>p.join('/'),doc:(_db,...p)=>p.join('/'),
 getDocsFromServer:async path=>{calls.push(path);const docs=[...records].filter(([k])=>k.startsWith(path+'/')).map(([k,v])=>({id:k.split('/').at(-1),data:()=>v}));readHook?.(++readCount,path);return {metadata:{fromCache:false,hasPendingWrites:false},docs}},
 serverTimestamp:stamp,runTransaction:async(_db,fn)=>{const staged=[];await fn({get:async path=>({exists:()=>records.has(path),data:()=>records.get(path)}),set:(path,v)=>staged.push([path,v]),delete:path=>staged.push([path,null])});if(fail)throw Error('test-write-failed');for(const [path,v] of staged){if(v===null)records.delete(path);else records.set(path,v)}}};
 const a=sharedFixedCostStore(api),b=sharedFixedCostStore({...api,auth:{app,currentUser:{uid:'b'}}});
 assert.throws(()=>sharedFixedCostStore({...api,annualEnabled:undefined}));
 const first=await a.load();assert.equal(first.monthly,1000);assert.equal(first.annualTotal,12000);assert.equal(calls.length,4);
 fail=true;await assert.rejects(a.save('fee',annual,first.rows[0]),/test-write-failed/);assert.ok(records.has('fixedCosts/fee'));assert.equal(records.size,1);
 fail=false;await a.save('fee',annual,first.rows[0]);assert.equal(records.size,1);assert.ok(records.has('annualFixedCosts/fee'));
 const second=await b.load();assert.equal(second.monthly,0);assert.equal(second.annualFees,12000);assert.equal(second.monthlyAverage,1000);
 await assert.rejects(b.save('fee',value,first.rows[0]));
 await b.save('fee',{...annual,amount:24000},second.rows[0]);assert.equal((await a.load()).monthlyAverage,2000);
 await a.save('fee',value,(await a.load()).rows[0]);assert.equal(records.size,1);assert.ok(records.has('fixedCosts/fee'));
 await assert.rejects(a.save('fee',annual));await assert.rejects(a.save('bad',{...annual,paymentMonth:13}));
 const stored=records.get('fixedCosts/fee');
 readCount=0;readHook=(count)=>{if(count===2)records.set('fixedCosts/fee',{...stored,amount:2000,updatedAt:stamp()})};
 await assert.rejects(a.load(),/取得中に変更/);readHook=null;
 records.set('annualFixedCosts/fee',{...stored,...annual});
 await assert.rejects(a.load(),/同じID/);
 records.delete('annualFixedCosts/fee');
 active=false;await assert.rejects(a.load(),/切り替わり/);
 assert.ok(calls.every(path=>['fixedCosts','annualFixedCosts'].includes(path)));
});


test('明示対応付けは元の情報を保持し、独立集計から除外して解除で復元する',()=>{
 const row={kind:'guides',key:'guides~rent',revision:3,data:{id:'rent',title:'家賃',amount:100000,costBasis:'月額固定費（確定）',detail:'元のメモ'}};
 const ledger=[{id:'ledger-rent',name:'家賃',amount:100000,active:true}];
 const plan=planSharedFixedCostLink([row],ledger,row.key,'ledger-rent');
 assert.equal(plan.revision,3);assert.equal(plan.record.data.detail,'元のメモ');assert.equal(plan.record.data.amount,100000);assert.equal(row.data.ledgerFixedCostLink,undefined);
 assert.equal(livingCosts([plan.record]).confirmedAnnual,0);assert.equal(livingCosts([plan.record]).linkedCount,1);
 assert.equal(previewSharedFixedCostMigration([plan.record],[]).entries[0].status,'linked-missing');
 assert.equal(previewSharedFixedCostMigration([plan.record],[{...ledger[0],amount:110000}]).entries[0].status,'linked');
 assert.throws(()=>planSharedFixedCostLink([row],[{...ledger[0],amount:110000}],row.key,'ledger-rent'));
 const unlinked=planSharedFixedCostUnlink([plan.record],row.key);assert.deepEqual(unlinked.record.data,row.data);assert.equal(livingCosts([unlinked.record]).confirmedAnnual,1200000);
});

import {boundedLedgerRead} from '../src/shared-fixed-cost-timeout.js';
test('接続の待機期限で拒否し、遅れて返る応答を成功として扱わない',async()=>{
 let finish;const pending=new Promise(resolve=>{finish=resolve});
 await assert.rejects(boundedLedgerRead(()=>pending,5,'ledger/auth-timeout'),{code:'ledger/auth-timeout'});
 finish('late');
 assert.equal(await boundedLedgerRead(()=>Promise.resolve('ok'),100,'timeout'),'ok');
 await assert.rejects(boundedLedgerRead(()=>{throw Error('sync')},100,'timeout'),/sync/);
});

import {ledgerRedirectIntent} from '../src/ledger-redirect-intent.js';
test('連携のリダイレクトは期限・本人・操作種別を検証しGoogle IDトークンを一度だけ渡す',()=>{
 const map=new Map(),storage={getItem:k=>map.get(k)??null,setItem:(k,v)=>map.set(k,v),removeItem:k=>map.delete(k)};
 let clock=1000;const flow=ledgerRedirectIntent(storage,()=>clock);
 const result={operationType:'reauthenticate',user:{uid:'demo',emailVerified:true}},cred={providerId:'google.com',idToken:'fake-provider-id-token'};
 flow.begin('demo');assert.equal(JSON.stringify([...map]).includes(cred.idToken),false);
 const intent=flow.takeIntent();assert.equal(flow.takeIntent(),null);
 assert.throws(()=>flow.complete(intent,result,cred,'wrong'),{code:'ledger/redirect-invalid'});
 assert.throws(()=>flow.complete(intent,{...result,operationType:'signIn'},cred,'demo'),{code:'ledger/redirect-invalid'});
 assert.equal(flow.complete(intent,result,cred,'demo'),'demo');assert.equal(flow.takeCredential('demo'),cred.idToken);
 assert.throws(()=>flow.takeCredential('demo'),{code:'ledger/redirect-invalid'});
 flow.begin('demo');clock+=600001;assert.equal(flow.takeIntent(),null);
 flow.begin('demo');flow.complete(flow.takeIntent(),result,cred,'demo');clock+=120001;assert.throws(()=>flow.takeCredential('demo'),{code:'ledger/redirect-invalid'});
});

test('再認証直後でもアカウントが切り替われば未使用credentialを破棄する',()=>{
 const map=new Map(),storage={getItem:k=>map.get(k)??null,setItem:(k,v)=>map.set(k,v),removeItem:k=>map.delete(k)};
 const flow=ledgerRedirectIntent(storage,()=>1000);
 flow.begin('demo');flow.complete(flow.takeIntent(),{operationType:'reauthenticate',user:{uid:'demo',emailVerified:true}},{providerId:'google.com',idToken:'fake'},'demo');
 flow.discardUnless('another');assert.throws(()=>flow.takeCredential('demo'),{code:'ledger/redirect-invalid'});
});

test('個別の商品読み取りでは別名や名前不明の見出しをまたいで価格・型番を混ぜない',()=>{
 const first='商品名: 架空デスク';
 const other='型番: CH-200\n税込価格: 15,900円\n送料: 900円';
 for(const heading of ['製品名: 架空チェア','商品名:\n架空チェア','商品名:','商 品 名：']){
  const parsed=parseScreenshot('items',[first,heading,other].join('\n'));
  assert.deepEqual(parsed,{requiresBulk:true},heading);
  assert.deepEqual(intakePatch('items',{name:'架空デスク',offers:[]},parsed,'test'),{});
 }
 const repeated=parseScreenshot('items',first+'\n商品タイトル:\n架空デスク\n型番: DK-100\n税込価格: 7,600円');
 assert.equal(repeated.product,'DK-100');
 assert.equal(repeated.price,7600);
 const separated=parseBulkScreenshot(first+'\n型番: DK-100\n製品名: 架空チェア\n'+other,'items');
 assert.deepEqual(separated.candidates.map(x=>[x.data.name,x.data.product,x.data.price]),[['架空デスク','DK-100',null],['架空チェア','CH-200',15900]]);
});

test('予約金・内金・頭金を商品代全体と取り違えず、別記の販売価格は残す',()=>{
 const item='商品名：架空冷蔵庫\n型番：ACX-101\n';
 const retail='架空冷蔵庫 (ACX-101)\n商品コード：1234567890\n';
 const sale='\n販売価格：39,800円';
 for(const partial of ['予約金：5,000円','内 金：\n5,000円','頭金\n税込価格：\n5,000円','デポジット（税込）：5,000円','5,000円（手付金）']){
  for(const prefix of [item,retail]){
   assert.equal(parseScreenshot('items',prefix+partial).price,null,partial);
   assert.equal(parseScreenshot('items',prefix+partial+sale).price,39800,partial);
  }
  assert.equal(parseBulkScreenshot(item+partial+sale,'items').candidates[0].data.price,39800,partial);
  for(const priceOnly of [false,true])assert.deepEqual(extractPriceHints(partial,{priceOnly}),[],partial);
  assert.deepEqual(extractPriceHints(partial+sale).map(x=>x.amount),[39800],partial);
 }
 assert.deepEqual(extractPriceHints('5,000円').map(x=>x.amount),[5000]);
});

test('座標OCRでは内金のみ除外し、別列と明記された販売価格は残す',()=>{
 const c=['架空洗濯機','架空冷蔵庫'].map(name=>({kind:'items',data:{name}}));
 const l=(text,x,y)=>({text,bbox:{x0:x,x1:x+110,y0:y,y1:y+15}});
 const base=[l('商品名：架空洗濯機',0,0),l('商品名：架空冷蔵庫',150,0),l('内 金',0,30)];
 assert.deepEqual(spatialPriceHints(c,[...base,l('税込：',0,47),l('5,000円',0,65),l('24,000円',150,65)]),[{index:1,amount:24000,uncertain:true}]);
 assert.deepEqual(spatialPriceHints(c,[...base,l('販売価格：',0,47),l('39,800円',0,65)]),[{index:0,amount:39800,uncertain:true}]);
});

test('残金を全額と取り違えず、通常の販売価格や他列を保持する',()=>{
 const item='商品名：架空冷蔵庫\n型番：ACX-101\n';
 const retail='架空冷蔵庫 (ACX-101)\n商品コード：1234567890\n';
 const sale='\n販売価格：39,800円';
 for(const partial of ['残金：34,800円','残 額（税込）：\n34,800円','残りのお支払い額\n税込価格：\n34,800円','34,800円（残金）','残金\n価格：\n34,800円','内金\n価格：\n5,000円']){
  for(const prefix of [item,retail]){
   assert.equal(parseScreenshot('items',prefix+partial).price,null,partial);
   assert.equal(parseScreenshot('items',prefix+partial+sale).price,39800,partial);
  }
  assert.equal(parseBulkScreenshot(item+partial,'items').candidates[0].data.price,null,partial);
  assert.equal(parseBulkScreenshot(item+partial+sale,'items').candidates[0].data.price,39800,partial);
  for(const priceOnly of [false,true])assert.deepEqual(extractPriceHints(partial,{priceOnly}),[],partial);
  assert.deepEqual(extractPriceHints(partial+sale).map(x=>x.amount),[39800],partial);
 }
 assert.deepEqual(extractPriceHints('34,800円').map(x=>x.amount),[34800]);
 assert.deepEqual(extractPriceHints('残金\n販売価格：\n39,800円').map(x=>x.amount),[39800]);
 const c=['架空洗濯機','架空冷蔵庫'].map(name=>({kind:'items',data:{name}}));
 const l=(text,x,y)=>({text,bbox:{x0:x,x1:x+110,y0:y,y1:y+15}});
 const base=[l('商品名：架空洗濯機',0,0),l('商品名：架空冷蔵庫',150,0),l('残 金',0,30)];
 assert.deepEqual(spatialPriceHints(c,[...base,l('価格：',0,47),l('34,800円',0,65),l('24,000円',150,65)]),[{index:1,amount:24000,uncertain:true}]);
});

test('準備の期限絞り込みは超過・当日・7日後・未確定を区別し、完了条件と組み合わせる',()=>{
 const rows=[
  {kind:'tasks',key:'late',data:{title:'架空超過',due:'2028-02-28'}},
  {kind:'delivery',key:'today',data:{target:'架空当日',date:'2028-02-29'}},
  {kind:'tasks',key:'week',data:{title:'架空7日後',due:'2028-03-07'}},
  {kind:'tasks',key:'later',data:{title:'架空8日後',due:'2028-03-08'}},
  {kind:'tasks',key:'done',data:{title:'架空完了',due:'2028-02-28',completed:true}},
  {kind:'tasks',key:'relative',data:{title:'架空未確定',dueOffsetDays:-1}},
  {kind:'measurements',key:'measure',data:{title:'架空採寸'}},
 ];
 const meta={moveInDate:'2028-03-01',moveInConfirmed:false},today='2028-02-29';
 const keys=(entries,deadline,status='open')=>filterPreparation(entries,{deadline,status,today}).map(e=>e.row.key);
 const entries=preparationRows(rows,meta);
 assert.deepEqual(keys(entries,'soon'),['late','today','week']);
 assert.deepEqual(keys(entries,'overdue'),['late']);
 assert.deepEqual(keys(entries,'unset'),['relative','measure']);
 assert.deepEqual(keys(entries,'overdue','done'),['done']);
 assert.deepEqual(keys(preparationRows(rows,{...meta,moveInConfirmed:true}),'soon'),['late','relative','today','week']);
});

test('準備の担当は明示登録した手続きだけで絞り込み、採寸や配送を未設定扱いしない',()=>{
 const rows=[
 {kind:'tasks',key:'a',data:{title:'架空A',assignee:' Ａ ',due:'2028-02-29'}},
 {kind:'tasks',key:'b',data:{title:'架空B',assignee:'A',due:'2028-03-09'}},
 {kind:'tasks',key:'c',data:{title:'架空C',assignee:'B',completed:true}},
 {kind:'tasks',key:'d',data:{title:'架空D'}},
 {kind:'delivery',key:'e',data:{target:'架空配送'}},
 {kind:'measurements',key:'f',data:{title:'架空採寸'}},
 ];
 const entries=preparationRows(rows);
 assert.deepEqual(preparationAssignees(entries),['A','B']);
 const keys=(assignee,extra={})=>filterPreparation(entries,{assignee,...extra}).map(e=>e.row.key);
 assert.deepEqual(keys('person:A'),['a','b']);
 assert.deepEqual(keys('person:A',{deadline:'soon',today:'2028-02-29'}),['a']);
 assert.deepEqual(keys('unset'),['d']);
 assert.deepEqual(keys('person:B'),[]);
 assert.deepEqual(keys('person:B',{status:'done'}),['c']);
 assert.equal(keys('').length,5);
});

import {createReviewStore} from '../src/review-demo.js';
test('review demo is isolated, validates revisions and resets with a new store',async()=>{
 const store=createReviewStore('2026-12-10');
 const first=(await store.readAll()).find(row=>row.kind==='items');
 const other=createReviewStore('2026-12-10');
 let seen=[];
 const stop=store.subscribeRows(rows=>{seen=rows});
 await store.save([{record:{...first,data:{...first.data,name:'架空の編集'}},revision:first.revision}]);
 assert.equal(seen.find(row=>row.key===first.key).data.name,'架空の編集');
 assert.equal((await other.readAll()).find(row=>row.key===first.key).data.name,first.data.name);
 await assert.rejects(store.save([{record:first,revision:first.revision}]));
 const current=(await store.readAll()).find(row=>row.key===first.key);
 await assert.rejects(store.save([{record:{...current,data:{...current.data,name:'変更しない'}},revision:current.revision},{record:first,revision:0}]));
 assert.equal((await store.readAll()).find(row=>row.key===first.key).data.name,'架空の編集');
 stop();
});


test('手動品目だけ商品名・型番の空欄を品目名で補完しOCRの検証を維持する',async()=>{
 const manual={kind:'items',manualItem:true,data:{name:'架空の手動照明'}};
 const plan=previewBulk([manual],[]);
 assert.equal(plan[0].blocked,undefined);
 assert.equal(plan[0].data.product,'架空の手動照明');
 assert.equal((await bulkChanges(plan,[0]))[0].record.data.offers[0].product,'架空の手動照明');
 assert.equal(previewBulk([{...manual,manualItem:false}],[])[0].blocked,'商品名・型番を入力してください。');
 assert.equal(previewBulk([{...manual,data:{name:'',product:'架空型番'}}],[])[0].blocked,'名前を入力してください。');
 const explicit=previewBulk([{...manual,data:{...manual.data,product:'REVIEW-123'}}],[]);
 assert.equal(explicit[0].data.product,'REVIEW-123');
});

test('新規品の購入対象化を価格採用から分離し金額未入力を保つ',async()=>{
 const candidate={kind:'items',manualItem:true,data:{name:'架空の金額未定照明'}};
 const [comparison]=await bulkChanges(previewBulk([candidate],[]),[0]);
 assert.equal(comparison.record.data.purchasePlanned,false);
 const [planned]=await bulkChanges(previewBulk([{...candidate,purchasePlanned:true}],[]),[0]);
 assert.equal(planned.record.data.purchasePlanned,true);
 assert.equal(hasEstimate(planned.record.data),false);
 assert.equal(missingEstimateCount([planned.record.data]),1);
 assert.equal(planned.record.data.actualPrice,null);
 const priced={...candidate,purchasePlanned:true,data:{...candidate.data,price:12000}};
 const [notAdopted]=await bulkChanges(previewBulk([priced],[]),[0]);
 assert.equal(hasEstimate(notAdopted.record.data),false);
 const [adopted]=await bulkChanges(previewBulk([{...priced,adoptBudget:true}],[]),[0]);
 assert.equal(adopted.record.data.estimatedPrice,12000);
 assert.equal(adopted.record.data.purchasePlanned,true);
 assert.ok(previewBulk([{...priced,purchasePlanned:false,adoptBudget:true}],[])[0].blocked);
 const row=bulkRow('items','existing',{name:candidate.data.name,category:'家電',status:'検討中',purchasePlanned:true,estimatedPrice:9999,qty:1,actualPrice:null});
 const [updated]=await bulkChanges(previewBulk([{...priced,purchasePlanned:false}],[row]),[0]);
 assert.equal(updated.record.data.purchasePlanned,true);
 assert.equal(updated.record.data.estimatedPrice,9999);
 assert.equal(updated.record.data.category,'家電');
 const second={...priced,purchasePlanned:false,data:{...priced.data,product:'別の商品',price:20000}};
 await assert.rejects(()=>bulkChanges(previewBulk([priced,second],[]),[0,1]),/購入対象の選択が一致/);
});

 test('手続きの明示操作は状況と完了を同時に更新し、既存の不整合を勝手に解釈しない',()=>{
 const legacy={status:'完了',completed:false};
 assert.equal(listComplete('tasks',legacy),false);
 assert.deepEqual(taskProgressPatch(legacy,'status','完了'),{status:'完了',completed:true});
 assert.deepEqual(taskProgressPatch({status:'完了',completed:true},'status','対応中'),{status:'対応中',completed:false});
 assert.deepEqual(taskProgressPatch({status:'完了',completed:true},'completed',false),{completed:false,status:'未着手'});
 assert.deepEqual(legacy,{status:'完了',completed:false});
});

// Event date logic is independent of existing move-in records and persistence.
test('ライフイベントは複数基準日・未確定・手動期限・日程変更を独立して扱う',async()=>{
 const {eventDeadline,eventCompletionPatch}=await import('../src/event-deadlines.js');
 const anchors=[{id:'a',day:'2028-03-01',confirmed:true},{id:'b',day:'2028-04-10',confirmed:true},{id:'c',day:'2028-05-01',confirmed:false}];
 const task={anchorId:'a',offsetDays:-1};
 assert.deepEqual(eventDeadline(task,anchors),{day:'2028-02-29',source:'relative'});
 assert.deepEqual(eventDeadline({...task,anchorId:'b'},anchors),{day:'2028-04-09',source:'relative'});
 for(const anchorId of ['c','missing',''])assert.deepEqual(eventDeadline({...task,anchorId},anchors),{day:'',source:'unresolved'});
 assert.deepEqual(eventDeadline(task,[...anchors,anchors[0]]),{day:'',source:'unresolved'});
 assert.deepEqual(eventDeadline({...task,offsetDays:1.5},anchors),{day:'',source:'unresolved'});
 assert.deepEqual(eventDeadline({...task,offsetDays:Number.MAX_SAFE_INTEGER},anchors),{day:'',source:'unresolved'});
 assert.deepEqual(eventDeadline({...task,manualDue:'2028-01-01'},anchors),{day:'2028-01-01',source:'manual'});
 assert.deepEqual(eventDeadline({...task,manualDue:'2028-02-31'},anchors),{day:'',source:'invalid-manual'});
 assert.deepEqual(eventDeadline({...task,excluded:true},anchors),{day:'',source:'excluded'});
 const completed={...task,...eventCompletionPatch(task,anchors,true)};
 const moved=anchors.map(a=>a.id==='a'?{...a,day:'2028-03-10'}:a);
 assert.equal(eventDeadline(task,moved).day,'2028-03-09');
 assert.equal(eventDeadline({...task,manualDue:'2028-01-01'},moved).day,'2028-01-01');
 assert.deepEqual(eventDeadline(completed,moved),{day:'2028-02-29',source:'completed'});
 assert.deepEqual(eventCompletionPatch(completed,moved,true),{});
 assert.equal(eventDeadline({...completed,...eventCompletionPatch(completed,moved,false)},moved).day,'2028-03-09');
 const unknown={anchorId:'c',offsetDays:-1};
 assert.deepEqual(eventDeadline({...unknown,...eventCompletionPatch(unknown,anchors,true)},moved),{day:'',source:'completed'});
 assert.throws(()=>eventCompletionPatch({...task,excluded:true},anchors,true));
 assert.equal(effectiveDay('tasks',{dueOffsetDays:-1},{moveInDate:'2028-03-01',moveInConfirmed:true}),'2028-02-29');
});

 test('イベント別予算は参考価格、採用額、見積、契約、未取得支払を分ける',async()=>{
 const {summarizeEventBudget}=await import('../src/event-budget.js');
 const items=[{id:'a',eventId:'event-a',included:true,referenceLow:1000,referenceHigh:3000,budget:2000,quote:1800,contract:1500},{id:'b',eventId:'event-a',included:true,budget:500,contract:0},{id:'c',eventId:'event-a',included:false,budget:9000},{id:'d',eventId:'event-b',included:true,budget:4000},{id:'e',eventId:'event-a',included:true,referenceLow:400,referenceHigh:800}];
 const a=summarizeEventBudget({id:'event-a',budgetGoal:5000},items);
 assert.deepEqual(a.totals,{budget:2500,quote:1800,contract:1500,forecast:1500});
 assert.deepEqual(a.counts,{budget:2,quote:1,contract:2,forecast:2,referenceOnly:1});
 assert.equal(a.included,3);assert.equal(a.excluded,1);assert.equal(a.missingForecast,1);assert.equal(a.remaining,null);assert.equal(a.paid,null);
 const known=items.map(i=>i.id==='e'?{...i,budget:1000}:i);
 assert.equal(summarizeEventBudget({id:'event-a',budgetGoal:5000},known).remaining,2500);
 assert.equal(summarizeEventBudget({id:'event-b',budgetGoal:3000},items).remaining,-1000);
 assert.equal(summarizeEventBudget({id:'event-b'},items).goal,null);
 assert.throws(()=>summarizeEventBudget({id:'event-a'},[...items,items[0]]),/重複/);
 for(const value of [-1,1.5,'100',Infinity])assert.throws(()=>summarizeEventBudget({id:'event-a'},[{id:'x',eventId:'event-a',included:true,budget:value}]));
 assert.throws(()=>summarizeEventBudget({id:'event-a'},[{id:'x',eventId:'event-a',included:true,referenceLow:10,referenceHigh:5}]));
 assert.throws(()=>summarizeEventBudget({id:'event-a'},[{id:'x',eventId:'event-a'}]));
 assert.throws(()=>summarizeEventBudget({id:'event-a'},[{id:'x',eventId:'event-a',included:true,budget:Number.MAX_SAFE_INTEGER},{id:'y',eventId:'event-a',included:true,budget:1}]));
 assert.equal(items[0].budget,2000);
 });


test('イベント追加時の任意期限・金額種別を厳格に検証する',async()=>{
 const {makeReviewEvent,appendReviewTask,appendReviewCost}=await import('../src/event-review-records.js');
 const {encodeEvent}=await import('../src/event-storage-contract.js');
 const e=makeReviewEvent([],'e','架空');
 assert.equal(appendReviewTask(e,'t','任意').tasks[0].anchorId,'');
 assert.equal(appendReviewTask(e,'t','手動',{deadline:'manual',day:'2027-01-01'}).tasks[0].manualDue,'2027-01-01');
 assert.equal(appendReviewTask(e,'t','相対',{deadline:'relative',anchorId:'date',offset:'0'}).tasks[0].offsetDays,0);
 assert.throws(()=>appendReviewTask(e,'t','手動',{deadline:'manual',day:'2027-02-31'}));
 assert.throws(()=>appendReviewTask(e,'t','相対',{deadline:'relative',anchorId:'date',offset:''}));
 assert.throws(()=>appendReviewTask(e,'t','相対',{deadline:'relative',anchorId:'other',offset:'0'}));
 const cost=appendReviewCost(e,'c','無料',{amountState:'known',amountType:'quote',amount:'0'});
 assert.equal(cost.costs[0].quote,0);assert.equal(cost.costs[0].budget,null);
 assert.doesNotThrow(()=>encodeEvent(cost));
 assert.equal(appendReviewCost(e,'c','未定',{amountState:'undecided'}).costs[0].undecided,true);
 assert.throws(()=>appendReviewCost(e,'c','費用',{amountState:'known',amount:''}));
 assert.throws(()=>appendReviewCost(e,'c','費用',{amountState:'known',amount:'10'}));
 assert.throws(()=>appendReviewCost(e,'c','費用',{amountState:'known',amountType:'quote',amount:'-1'}));
});

// Discover all unit-test files under tests/ while keeping the reviewed npm entry.
// The two direct runners must not be imported twice; rules.test.js requires the
// separately executed Firestore emulator. Playwright .spec.js is also separate.
const {readdirSync}=await import('node:fs');
const {join}=await import('node:path');
const {fileURLToPath,pathToFileURL}=await import('node:url');
const testDir=fileURLToPath(new URL('./',import.meta.url));
const separate=new Set(['model.test.js','purchase-transfer.test.js','rules.test.js']);
function discoverUnitTests(dir,prefix=''){
 return readdirSync(dir,{withFileTypes:true}).flatMap(entry=>{
  const relative=prefix+entry.name;
  if(entry.isDirectory())return discoverUnitTests(join(dir,entry.name),relative+'/');
  if(entry.isFile()&&entry.name.endsWith('.test.js')&&!separate.has(relative))return [relative];
  return [];
 }).sort();
}
const discovered=discoverUnitTests(testDir);
assert.ok(discovered.length>=3,'Expected the existing event regression files');
for(const path of discovered)await import(pathToFileURL(join(testDir,path)).href);
console.log('UNIT_TEST_DISCOVERY direct=2 discovered='+discovered.length+' files='+discovered.join(','));
test('既存イベント回帰試験と新規単体ファイルを自動発見する',()=>{
 for(const path of ['event-record-links.test.js','event-budget-undecided.test.js','event-reference-envelope.test.js'])assert.ok(discovered.includes(path),path);
 assert.equal(new Set(discovered).size,discovered.length);
});

test('所有と今回の未注文を区別する表示判定は予算や既存状態を書き換えない',()=>{
 const item={status:'所有',owned:true,purchasePlanned:true,completed:false,estimatedPrice:1200};const original={...item};
 assert.equal(ownedWithPendingPurchase(item),true);assert.equal(itemDisplayStatus(item),'owned');assert.deepEqual(purchaseIssues(item),['buy']);assert.equal(budget([item]).pending,1200);assert.deepEqual(item,original);
 for(const filter of ['owned','goods','buy'])assert.equal(listMatchesStatus('items',item,filter),true,filter);
 for(const filter of ['consider','wishlist','skipped','receive','amount'])assert.equal(listMatchesStatus('items',item,filter),false,filter);
 const excluded={...item,purchasePlanned:false};assert.equal(listMatchesStatus('items',excluded,'owned'),true);assert.equal(listMatchesStatus('items',excluded,'buy'),false);assert.equal(budget([excluded]).pending,0);
 for(const other of [{...item,purchasePlanned:false},{...item,purchasePlanned:undefined},{...item,status:'見送り'},{...item,status:'注文済み'},{...item,status:'購入済み'}])assert.equal(ownedWithPendingPurchase(other),false);
});


test('引っ越し参考資料の追加候補は独立した確認内容に限定し既存完了と別名を尊重する',()=>{
 const rows=[{key:'a',kind:'measurements',data:{title:'冷蔵庫置き場',checked:true}},{key:'b',kind:'tasks',data:{title:'郵便転送',completed:true}},{key:'c',kind:'tasks',data:{title:'住所変更',completed:true}},{key:'d',kind:'questions',data:{title:'照明・電源確認'}},{key:'e',kind:'tasks',deleted:true,data:{title:'初日用品の確認'}},{key:'f',kind:'items',data:{name:'冷蔵庫',owned:true}}];
 const before=JSON.stringify(rows),suggestions=preparationSuggestions(preparationRows(rows));
 assert.equal(new Set(suggestions.map(s=>s.id)).size,20);
 assert.deepEqual(suggestions.filter(s=>s.registered).map(s=>s.id),['address','postal','fridge','outlets']);
 for(const id of ['internet','kitchen','laundry-space','delivery-arrangement','first-day'])assert.equal(suggestions.find(s=>s.id===id).registered,false);
 for(const s of suggestions){assert.ok(['tasks','measurements','questions'].includes(s.kind));assert.ok(['before','purchase','day','after'].includes(preparationStage({kind:s.kind,data:s.data})));assert.equal(s.data.due,undefined);assert.equal(s.data.dueOffsetDays,undefined);}
 assert.equal(JSON.stringify(rows),before);
 assert.ok(suggestions.find(s=>s.id==='first-day').data.detail.includes('必要な不足分だけ'));
});


import {duplicateReview} from '../src/duplicate-review.js';
test('全登録の重複整理は完全一致と関連を分離し、削除・改善要望・異なる金額を保護する',()=>{
 const row=(key,kind,data)=>({key,kind,data:{id:key,...data}});
 const rows=[row('a','tasks',{title:'架空の手続き',completed:false,detail:'架空'}),row('b','tasks',{detail:'架空',completed:false,title:'架空の手続き'}),row('c','items',{name:'架空冷蔵庫',estimatedPrice:100}),row('d','items',{name:'架空冷蔵庫',estimatedPrice:200}),row('e','tasks',{title:'架空洗濯機の設置確認'}),row('f','measurements',{title:'架空防水パンの内寸'}),row('g','questions',{title:'架空洗濯機の置き場確認'}),{...row('h','tasks',{title:'架空の手続き',completed:false,detail:'架空'}),deleted:true},row('i','questions',{title:'架空洗濯機の置き場確認',to:feedbackMarker})];
 const before=JSON.stringify(rows),audit=duplicateReview(rows);
 assert.equal(audit.scanned,7);assert.equal(audit.matched,7);
 assert.deepEqual(audit.groups.map(g=>[g.type,g.items.map(r=>r.key)]),[['exact',['a','b']],['related',['c','d']],['related',['e','f','g']]]);
 assert.equal(JSON.stringify(rows),before);assert.deepEqual(duplicateReview([]),{scanned:0,groups:[],matched:0});
});


test('同名に完全一致と異なる記録が混ざっても全件を同じ組で確認する',()=>{
 const row=(key,kind,data)=>({key,kind,data:{id:key,...data}});
 const a=row('a','tasks',{title:'架空項目',detail:'同じ'}),b=row('b','tasks',{title:'架空項目',detail:'同じ'}),c=row('c','tasks',{title:'架空項目',detail:'別内容'});
 const audit=duplicateReview([a,b,c]);assert.equal(audit.groups.length,1);assert.equal(audit.groups[0].type,'related');assert.equal(audit.groups[0].exactSubset,true);assert.equal(audit.matched,3);
 const related=duplicateReview([row('d','tasks',{title:'架空洗濯機の置き場確認'}),row('e','measurements',{title:'置き場は室内か屋外か',area:'洗濯機'})]);assert.equal(related.matched,2);assert.equal(related.groups[0].type,'related');
});


import {bulkTrashChanges,bulkTrashUndoPlan} from '../src/bulk-trash.js';
test('一括ゴミ箱は全件のリビジョンを検証し元データを変更しない',()=>{
 const rows=[{key:'a',kind:'tasks',revision:3,data:{id:'a',title:'架空A'}},{key:'b',kind:'measurements',revision:4,data:{id:'b',title:'架空B'}}];const before=JSON.stringify(rows),selection=rows.map(({key,revision})=>({key,revision}));
 const changes=bulkTrashChanges(rows,selection);assert.equal(changes.length,2);assert.ok(changes.every(c=>c.record.deleted));assert.equal(JSON.stringify(rows),before);
 assert.throws(()=>bulkTrashChanges(rows,[selection[0],{key:'b',revision:3}]));assert.throws(()=>bulkTrashChanges(rows,[selection[0],selection[0]]));assert.throws(()=>bulkTrashChanges(rows,[{key:'missing',revision:1}]));assert.throws(()=>bulkTrashChanges(rows,[]));assert.throws(()=>bulkTrashChanges(rows,Array(51).fill(selection[0])));
});
test('一括ゴミ箱の直後取り消しは未変更の項目だけを戻し変更済みは件数だけ数える',()=>{
 const receipt=[{key:'a',revision:3},{key:'b',revision:4},{key:'c',revision:1},{key:'d',revision:2},{key:'e',revision:5}];
 const rows=[
  {key:'a',kind:'tasks',revision:4,deleted:true,data:{id:'a',title:'架空A'}},
  {key:'b',kind:'tasks',revision:6,deleted:true,data:{id:'b',title:'架空B・他端末で更新'}},
  {key:'c',kind:'items',revision:2,deleted:false,data:{id:'c',name:'架空C・復元済み'}},
  {key:'e',kind:'meta',revision:6,deleted:true,data:{id:'e'}},
 ];
 const plan=bulkTrashUndoPlan(rows,receipt);
 assert.equal(plan.ready,1);assert.equal(plan.stale,4);
 assert.deepEqual(plan.changes.map(c=>[c.record.key,c.record.deleted,c.revision]),[['a',false,4]]);
 assert.equal(rows[0].deleted,true);
 const all=bulkTrashUndoPlan(rows.slice(0,1),receipt.slice(0,1));
 assert.equal(all.ready,1);assert.equal(all.stale,0);
});


test('重複判定は更新メタデータを無視し、写真・購入候補等の実データ差を保持する',()=>{
 const a={key:'a',kind:'items',revision:1,updatedAt:1,updatedBy:'架空A',data:{id:'a',name:'架空家電',offers:[{id:'offer',price:100}],thumbnail:'架空画像A'}};
 const b={...a,key:'b',revision:3,updatedAt:2,updatedBy:'架空B',data:{...a.data,id:'b'}};
 assert.equal(duplicateReview([a,b]).groups[0].type,'exact');
 assert.equal(duplicateReview([a,{...b,data:{...b.data,thumbnail:'架空画像B'}}]).groups[0].type,'related');
 assert.equal(duplicateReview([a,{...b,data:{...b.data,offers:[{id:'offer',price:200}]}}]).groups[0].type,'related');
});

 test('購入状態の表示3区分は旧状態・実額・受取待ち・追加購入の集計を変えない',()=>{
 const rows=[{status:'検討中',estimatedPrice:500},{status:'ordered',estimatedPrice:1000,actualPrice:0},{status:'受取済み',estimatedPrice:2000,actualPrice:0,actualPriceRecorded:true},{status:'所有',purchasePlanned:true,estimatedPrice:300},{status:'owned',estimatedPrice:400},{status:'skipped',purchasePlanned:true,estimatedPrice:900},{status:'検討中',purchasePlanned:false,wishCandidate:true,estimatedPrice:800}];
 const original=structuredClone(rows),before=budget(rows),issues=rows.map(purchaseIssues);
 assert.deepEqual(rows.map(purchaseDisplayGroup),['plan-buy','plan-arranged','plan-arranged','plan-buy','plan-arranged','plan-skipped','plan-buy']);
 for(const item of rows)assert.equal(['plan-buy','plan-arranged','plan-skipped'].filter(status=>listMatchesStatus('items',item,status)).length,1);
 assert.deepEqual(budget(rows),before);assert.deepEqual(rows.map(purchaseIssues),issues);assert.deepEqual(rows,original);
 assert.deepEqual(issues[1],['receive','amount']);assert.deepEqual(issues[2],[]);assert.deepEqual(issues[3],['buy']);assert.equal(listMatchesStatus('items',rows[3],'plan-buy'),true);assert.equal(listMatchesStatus('items',rows[3],'plan-arranged'),false);assert.equal(purchaseDisplayGroup({...rows[3],purchasePlanned:false}),'plan-arranged');assert.equal(before.pending,1800);assert.equal(before.missingActual,1);
 });


test('explicit ISO dates in measurement and confirmation timing are fixed deadlines, not move-in offsets',()=>{
 const rows=[{key:'m',kind:'measurements',data:{title:'架空の幅',when:'2028-02-29',checked:false}},{key:'q',kind:'questions',data:{title:'架空の設備',when:'2028-02-29',checked:false}},{key:'free',kind:'measurements',data:{title:'架空の確認',when:'購入前',checked:false}},{key:'invalid',kind:'measurements',data:{title:'架空の確認2',when:'2028-02-30',checked:false}}];
 const before=JSON.stringify(rows),meta={moveInDate:'2028-03-10',moveInConfirmed:false};
 const entries=preparationRows(rows,meta,true);
 assert.equal(entries.find(e=>e.row.key==='m').day,'2028-02-29');
 assert.equal(entries.find(e=>e.row.key==='q').day,'2028-02-29');
 assert.equal(entries.find(e=>e.row.key==='free').day,'');
 assert.equal(entries.find(e=>e.row.key==='free').stage,'purchase');
 assert.equal(entries.find(e=>e.row.key==='invalid').day,'');
 assert.deepEqual(filterPreparation(entries,{deadline:'soon',today:'2028-02-23'}).map(e=>e.row.key),['m','q']);
 const confirmed=preparationRows(rows,{moveInDate:'2028-03-12',moveInConfirmed:true},true);
 assert.equal(confirmed.find(e=>e.row.key==='m').day,'2028-02-29');
 assert.equal(confirmed.find(e=>e.row.key==='m').stage,'before');
 assert.equal(JSON.stringify(rows),before);
});


test('追加の居室・玄関・洗面収納採寸候補は同範囲の別名だけ照合し完了項目を尊重する',()=>{
 const rows=[{key:'a',kind:'measurements',data:{title:'ベッド置き場の採寸',checked:true,answer:'200',unit:'cm'}},{key:'b',kind:'measurements',data:{title:'玄関収納の採寸',checked:false}},{key:'c',kind:'measurements',deleted:true,data:{title:'洗面収納の採寸'}},{key:'d',kind:'measurements',data:{title:'洗濯機置き場',checked:true}}];
 const before=JSON.stringify(rows),suggestions=preparationSuggestions(preparationRows(rows));
 const find=id=>suggestions.find(s=>s.id===id);
 assert.equal(find('room-layout').registered,false);
 const narrow=['ベッド設置スペース','居室の採寸','洗面台収納の寸法','靴箱の採寸'];
 const narrowRows=narrow.map((title,i)=>({key:'n'+i,kind:'measurements',data:{title,checked:true}}));
 const narrowCandidates=preparationSuggestions(preparationRows(narrowRows));
 for(const id of ['room-layout','entry-storage','washroom-storage'])assert.equal(narrowCandidates.find(s=>s.id===id).registered,false);
 const broadRows=['居室の家具配置の採寸','玄関収納の寸法','洗面所収納の寸法'].map((title,i)=>({key:'w'+i,kind:'measurements',data:{title,checked:true}}));
 const broadCandidates=preparationSuggestions(preparationRows(broadRows));
 for(const id of ['room-layout','entry-storage','washroom-storage'])assert.equal(broadCandidates.find(s=>s.id===id).registered,true);
 assert.equal(find('entry-storage').registered,true);
 assert.equal(find('washroom-storage').registered,false);
 assert.equal(find('washer').registered,true);
 for(const id of ['room-layout','entry-storage','washroom-storage']){
  const s=find(id);assert.equal(s.kind,'measurements');assert.equal(preparationStage(s),'purchase');assert.equal(s.data.answer,undefined);assert.equal(s.data.checked,undefined);assert.equal(s.data.due,undefined);assert.equal(s.data.dueOffsetDays,undefined);
 }
 assert.equal(JSON.stringify(rows),before);
});

test('購入状況を所有・見送りに変更したときは購入対象を既定OFFにし、明示的な再ONや既存値は保持する',()=>{
 assert.deepEqual(itemStatusPatch({status:'検討中',purchasePlanned:true},'status','所有'),{status:'所有',purchasePlanned:false});
 assert.deepEqual(itemStatusPatch({status:'検討中',purchasePlanned:true},'status','所有済み'),{status:'所有済み',purchasePlanned:false});
 assert.deepEqual(itemStatusPatch({status:'検討中',purchasePlanned:true},'status','見送り'),{status:'見送り',purchasePlanned:false});
 assert.deepEqual(itemStatusPatch({status:'検討中',purchasePlanned:true},'status','不要'),{status:'不要',purchasePlanned:false});
 assert.deepEqual(itemStatusPatch({status:'所有',purchasePlanned:true},'status','注文済み'),{status:'注文済み'});
 assert.deepEqual(itemStatusPatch({status:'見送り',purchasePlanned:false},'status','検討中'),{status:'検討中'});
 assert.deepEqual(itemStatusPatch({status:'検討中',purchasePlanned:true},'owned',true),{owned:true,purchasePlanned:false});
 assert.deepEqual(itemStatusPatch({status:'検討中',purchasePlanned:false},'owned',true),{owned:true});
 assert.deepEqual(itemStatusPatch({status:'所有',purchasePlanned:true},'owned',true),{owned:true});
 assert.deepEqual(itemStatusPatch({status:'所有',purchasePlanned:true},'owned',false),{owned:false});
 assert.throws(()=>itemStatusPatch({},'other',true));
 // 既存データの意味（所有＋追加購入予定）は読み込みや判定では変わらない。
 const legacy={id:'i1',name:'架空の備品',status:'所有',owned:true,purchasePlanned:true,estimatedPrice:1000};
 assert.equal(ownedWithPendingPurchase(legacy),true);
 assert.equal(purchaseDisplayGroup(legacy),'plan-buy');
});
