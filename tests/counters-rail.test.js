import assert from 'node:assert/strict';
import { test } from 'node:test';
import { bumpCounter, counterActorOn, counterColor, counterColors, counterCountOn, counterMonth, counterPresets, monthSwipeDelta, toggleCounterDay, validateCounter } from '../src/counters.js';
import { pack, unpack, createBackup, parseImport } from '../src/model.js';
import { fetchRailStatuses, parseBotFeed, railSourceLabel, RAIL_BOT_UNCONFIRMED, RAIL_BOT_AGED, isQuietRailStatus, summarizeRailView, fetchRailJson, normalizeCustomRail, normalizeRailConfig, readRailConfig, storeRailConfig, RAIL_KEY, RAIL_CONFIG_KEY, railOfficialSources } from '../src/home-rail.js';

test('回数記録は日付別に加減でき、0回の日は消える', () => {
  let d = { id: 'c1', title: '運動', active: true, days: [] };
  d = bumpCounter(d, '2026-12-25', 1);
  d = bumpCounter(d, '2026-12-25', 1);
  d = bumpCounter(d, '2026-12-24', 1);
  assert.equal(counterCountOn(d, '2026-12-25'), 2);
  assert.deepEqual(d.days, [['2026-12-24', 1], ['2026-12-25', 2]]);
  d = bumpCounter(d, '2026-12-24', -1);
  assert.deepEqual(d.days, [['2026-12-25', 2]]);
  assert.equal(counterMonth(d, '2026-12').total, 2);
  assert.throws(() => validateCounter({ ...d, days: [['2026-12-25', 0]] }));
  assert.throws(() => bumpCounter(d, '2026-13-01', 1));
});

test('回数記録は保存・バックアップ往復できる', () => {
  const record = { kind: 'counters', data: { id: 'c1', title: '読書', active: true, days: [['2026-12-25', 3]] } };
  const packed = pack(record);
  assert.equal(packed.key, 'counters~c1');
  assert.deepEqual(unpack(packed.key, { ...packed, revision: 1 }).data, record.data);
  const restored = parseImport(JSON.stringify(createBackup([{ ...record, key: packed.key, deleted: false, revision: 1 }])));
  assert.deepEqual(restored.find((r) => r.kind === 'counters').data, record.data);
  // No counters in the backup when none exist (older imports stay compatible).
  assert.equal('counters' in createBackup([]).data, false);
});

test('運行情報は都営と京王新線・小田急・東京メトロを自動取得し、失敗・欠落を平常としない', async () => {
  const now = new Date().toISOString();
  const ok = async (url) => String(url).includes('bsky')
    ? { ok: true, json: async () => ({ feed: [{ post: { author: { did: 'did:plc:f2nbethp4g7xfdthyv2wipjo' }, record: { createdAt: now, text: '京王新線 : 🕒ダイヤ乱れ\n架空の遅延案内\n\n東京メトロ丸ノ内線 : 🕒ダイヤ乱れ\n架空の遅延案内\n\n東京メトロ千代田線\n : 🚋平常運転➡️🛑運転見合わせ\n架空の見合わせ案内' } } }] }) }
    : { ok: true, json: async () => [{
      'odpt:railway': 'odpt.Railway:Toei.Shinjuku',
      'odpt:trainInformationStatus': { ja: '遅延' },
      'odpt:trainInformationText': { ja: '架空の遅延案内' },
      'dc:date': '2026-12-25T13:00:00+09:00',
    }] };
  const result = await fetchRailStatuses(['新宿線', '京王新線', '小田急小田原線', '千代田線', '丸ノ内線', '銀座線', '山手線'], ok);
  assert.equal(result.statuses['新宿線'].status, '遅延');
  assert.equal(result.statuses['京王新線'].status, 'ダイヤ乱れ');
  assert.equal(result.statuses['千代田線'].status, '運転見合わせ');
  assert.equal(result.statuses['丸ノ内線'].status, 'ダイヤ乱れ');
  assert.equal(result.statuses['銀座線'].status, RAIL_BOT_UNCONFIRMED);
  // 最新一覧に無い路線は運行未確認で、平常とは表示しない。
  assert.equal(result.statuses['小田急小田原線'].status, RAIL_BOT_UNCONFIRMED);
  assert.equal(result.statuses['山手線'], undefined);
  assert.ok(result.fetchedAt);
  await assert.rejects(() => fetchRailStatuses(['新宿線'], async () => ({ ok: false })));
  await assert.rejects(() => fetchRailStatuses(['京王新線'], async () => ({ ok: false })));
  // Botは変化時の投稿。古い一覧を現時点の乱れ・平常として扱わない。
  const twoHoursAgo = new Date(Date.now() - 2 * 60 * 60 * 1000).toISOString();
  const aged = async () => ({ ok: true, json: async () => ({ feed: [{ post: { author: { did: 'did:plc:f2nbethp4g7xfdthyv2wipjo' }, record: { createdAt: twoHoursAgo, text: '京王新線 : 🕒ダイヤ乱れ\n架空の遅延案内' } } }] }) });
  const agedResult = await fetchRailStatuses(['京王新線', '小田急小田原線'], aged);
  assert.equal(agedResult.statuses['京王新線'].status, RAIL_BOT_AGED);
  assert.equal(agedResult.statuses['小田急小田原線'].status, RAIL_BOT_AGED);
  assert.equal(agedResult.fetchedAt, twoHoursAgo);
  const stale = async () => ({ ok: true, json: async () => ({ feed: [{ post: { author: { did: 'did:plc:f2nbethp4g7xfdthyv2wipjo' }, record: { createdAt: '2020-01-01T00:00:00Z', text: '京王新線 : 🕒ダイヤ乱れ\n古い情報' } } }] }) });
  await assert.rejects(() => fetchRailStatuses(['京王新線'], stale));
  const empty = await fetchRailStatuses(['山手線'], async () => { throw Error('must not fetch'); });
  assert.deepEqual(empty.statuses, {});
});

test('遅延なし・平常だけを静かな表示にし、乱れは目立たせる対象にする', () => {
  assert.equal(isQuietRailStatus('遅延情報なし'), true);
  assert.equal(isQuietRailStatus('平常運転'), true);
  assert.equal(isQuietRailStatus('ダイヤ乱れ'), false);
  assert.equal(isQuietRailStatus('運転見合わせ'), false);
  assert.equal(isQuietRailStatus('その他'), false);
  assert.equal(isQuietRailStatus(undefined), false);
});

test('一部プロバイダ失敗時にfailedLinesを返し、遅延と平常が混在しても警告チップを表示する', async () => {
  const partialFetch = async (url) => String(url).includes('bsky')
    ? { ok: false }
    : { ok: true, json: async () => [{
      'odpt:railway': 'odpt.Railway:Toei.Asakusa',
      'odpt:trainInformationStatus': { ja: '平常運転' },
      'dc:date': '2026-12-29T10:00:00+09:00',
    }] };
  const partial = await fetchRailStatuses(['浅草線', '京王新線', '山手線'], partialFetch);
  assert.equal(partial.statuses['浅草線'].status, '平常運転');
  assert.deepEqual(partial.failedLines, ['京王新線']);
  const partialView = summarizeRailView({
    shown: ['浅草線', '京王新線', '山手線'],
    statuses: partial.statuses,
    state: 'ready',
    failedLines: partial.failedLines,
  });
  assert.equal(partialView.showChip, true);
  assert.equal(partialView.chip, '一部取得失敗');
  assert.deepEqual(partialView.quietGroups, [['平常', ['浅草線']]]);
  assert.deepEqual(partialView.failed, ['京王新線']);
  assert.deepEqual(partialView.unfetched, ['山手線']);

  const mixedView = summarizeRailView({
    shown: ['浅草線', '京王新線', '千代田線'],
    statuses: {
      浅草線: { status: '平常運転' },
      京王新線: { status: '遅延' },
      千代田線: { status: '遅延情報なし' },
    },
    state: 'ready',
  });
  assert.equal(mixedView.showChip, true);
  assert.equal(mixedView.chip, '⚠ 1路線に乱れ');
  assert.equal(mixedView.alerts.length, 1);
  assert.deepEqual(mixedView.quietGroups, [['平常', ['浅草線']], ['遅延情報なし', ['千代田線']]]);

  const noDelayView = summarizeRailView({
    shown: ['京王新線', '山手線'],
    statuses: { 京王新線: { status: '遅延情報なし' } },
    state: 'ready',
  });
  assert.equal(noDelayView.chip, '遅延情報なし');
  assert.deepEqual(noDelayView.unfetched, ['山手線']);
  assert.equal(noDelayView.failed.length, 0);

  const failedOnlyView = summarizeRailView({
    shown: ['京王新線', '山手線'],
    statuses: {},
    state: 'failed',
    failedLines: ['京王新線'],
  });
  assert.equal(failedOnlyView.showChip, true);
  assert.equal(failedOnlyView.chip, '取得失敗');
  assert.deepEqual(failedOnlyView.failed, ['京王新線']);
  assert.deepEqual(failedOnlyView.unfetched, ['山手線']);
});

test('ワンタップ記録は色付き項目をカレンダーで入れる・消すことができ、旧データも残る', () => {
  assert.equal(counterColors.length, 8);
  assert.deepEqual(counterPresets, [
    { title: '自分の予定', color: 'blue' },
    { title: '相手', color: 'red' },
    { title: '2人', color: 'orange' },
  ]);
  let d = { id: 'c2', title: '出張', color: 'blue', active: true, days: [] };
  d = toggleCounterDay(d, '2027-01-14');
  d = toggleCounterDay(d, '2027-01-15');
  assert.deepEqual(d.days, [['2027-01-14', 1], ['2027-01-15', 1]]);
  d = toggleCounterDay(d, '2027-01-14');
  assert.deepEqual(d.days, [['2027-01-15', 1]]);
  assert.equal(counterMonth(d, '2027-01').total, 1);
  assert.throws(() => validateCounter({ ...d, color: 'rainbow' }));
  // Legacy records without a colour keep every day and get a stable colour.
  const legacy = { id: 'c3', title: '運動', active: true, days: [['2026-12-25', 3]] };
  validateCounter(legacy);
  assert.equal(counterColor(legacy).id, counterColor({ ...legacy }).id);
  assert.equal(counterCountOn(toggleCounterDay(legacy, '2026-12-26'), '2026-12-25'), 3);
  const packed = pack({ kind: 'counters', data: d });
  assert.deepEqual(unpack(packed.key, { ...packed, revision: 1 }).data, d);
});

test('未来日は予定として分け、実績に計上しない', () => {
  let d = { id: 'c4', title: '出張', color: 'blue', active: true, days: [] };
  d = toggleCounterDay(d, '2026-12-28', 'user-a');
  d = toggleCounterDay(d, '2026-12-31', 'user-a');
  d = bumpCounter(d, '2026-12-31', 1, 'user-b');
  const m = counterMonth(d, '2026-12', '2026-12-28');
  assert.equal(m.total, 1);
  assert.equal(m.planned, 2);
  // Legacy callers without today keep the all-days total.
  assert.equal(counterMonth(d, '2026-12').total, 3);
});

test('記録者を日ごとに保持し、旧記録は不明のまま残る', () => {
  let d = { id: 'c5', title: '運動', active: true, days: [['2026-12-20', 2]] };
  assert.equal(counterActorOn(d, '2026-12-20'), '');
  d = toggleCounterDay(d, '2026-12-21', 'user-a');
  assert.equal(counterActorOn(d, '2026-12-21'), 'user-a');
  // Decrement keeps the original recorder; clearing the day removes it.
  d = bumpCounter(d, '2026-12-20', -1, 'user-b');
  assert.equal(counterActorOn(d, '2026-12-20'), '');
  d = toggleCounterDay(d, '2026-12-21', 'user-b');
  assert.equal(counterActorOn(d, '2026-12-21'), '');
  assert.equal('dayActors' in d, false);
  // Backup round-trip keeps the recorder; invalid recorder maps are rejected.
  const withActor = toggleCounterDay({ id: 'c6', title: '読書', active: true, days: [] }, '2026-12-22', 'user-a');
  const packed = pack({ kind: 'counters', data: withActor });
  const restored = parseImport(JSON.stringify(createBackup([{ kind: 'counters', data: withActor, key: packed.key, deleted: false, revision: 1 }])));
  assert.deepEqual(restored.find((r) => r.kind === 'counters').data, withActor);
  assert.throws(() => validateCounter({ ...withActor, dayActors: { '2026-12-23': 'user-a' } }));
  assert.throws(() => validateCounter({ ...withActor, dayActors: { '2026-12-22': '' } }));
});


test('月移動は横方向のスワイプのみを受け付ける',()=>{
 assert.equal(monthSwipeDelta(-60,5),1);
 assert.equal(monthSwipeDelta(60,5),-1);
 assert.equal(monthSwipeDelta(10,1),0);
 assert.equal(monthSwipeDelta(60,60),0);
 assert.equal(monthSwipeDelta(0,80),0);
 assert.equal(monthSwipeDelta(NaN,0),0);
});

test('選択路線の欠落は取得失敗、未選択路線や不明な情報日時を表示しない',async()=>{
 const fetcher=async()=>({ok:true,json:async()=>[
  {'odpt:railway':'odpt.Railway:Toei.Asakusa','odpt:trainInformationStatus':{ja:'平常運転'}},
  {'odpt:railway':'odpt.Railway:Toei.Mita','odpt:trainInformationStatus':{ja:'遅延'},'dc:date':'2020-01-01T00:00:00Z'}
 ]});
 const r=await fetchRailStatuses(['浅草線','新宿線'],fetcher);
 assert.deepEqual(Object.keys(r.statuses),['浅草線']);
 assert.deepEqual(r.failedLines,['新宿線']);
 assert.equal(r.fetchedAt,null);
 await assert.rejects(()=>fetchRailStatuses(['新宿線'],fetcher));
});
test('応答が停止しても取得がタイムアウトする',async()=>{
 let signal;
 await assert.rejects(()=>fetchRailJson('https://example.test/',(_,options)=>{signal=options.signal;return new Promise(()=>{})},10),/timeout/);
 assert.equal(signal.aborted,true);
});
test('任意路線のリンクはHTTPSのみ、既定路線の上書き・重複は拒否し旧設定を保持する',()=>{
 const custom=normalizeCustomRail('架空線','https://example.test/info');
 assert.deepEqual(custom,{name:'架空線',url:'https://example.test/info'});
 assert.equal(normalizeCustomRail('架空線','javascript:alert(1)'),null);
 assert.equal(normalizeCustomRail('架空線','https://user:pw@example.test/'),null);
 assert.equal(normalizeCustomRail('山手線','https://example.test/info'),null);
 const data=new Map([[RAIL_KEY,JSON.stringify(['山手線'])]]);
 const storage={getItem:key=>data.get(key)??null,setItem:(key,value)=>data.set(key,value)};
 assert.deepEqual(readRailConfig(storage),{lines:['山手線'],custom:[]});
 const config={lines:['架空線','山手線','架空線','未登録線'],custom:[custom,custom]};
 assert.equal(storeRailConfig(storage,config),true);
 assert.deepEqual(readRailConfig(storage),{lines:['架空線','山手線'],custom:[custom]});
 assert.deepEqual(JSON.parse(data.get(RAIL_KEY)),['山手線']);
 assert.equal(railOfficialSources(['架空線'],[custom])[0].name,'登録リンク');
 assert.deepEqual(normalizeRailConfig({lines:[],custom:[custom]}),{lines:[],custom:[]});
 assert.ok(data.has(RAIL_CONFIG_KEY));
});

test('都営の状態コードなしの15分基準案内は閾値付きで表示し、期限切れや曖昧な応答は取得失敗',async()=>{
 const now=Date.now(),future=new Date(now+5*60*1000).toISOString(),past=new Date(now-1).toISOString();
 const date=new Date(now).toISOString();
 const row=(line,text,valid,extra={})=>({'odpt:railway':'odpt.Railway:Toei.'+line,'odpt:trainInformationText':{ja:text},'dc:date':date,'dct:valid':valid,...extra});
 const rows=[
  row('Shinjuku','現在、１５分以上の遅延はありません。',future),
  row('Asakusa','現在、１５分以上の遅延はありません。',past),
  row('Mita','詳細は公式サイトをご確認ください。',future),
  row('Oedo','現在、１５分以上の遅延はありません。',future,{'odpt:trainInformationStatus':{ja:'遅延'}}),
 ];
 const fetcher=async()=>({ok:true,json:async()=>rows});
 const result=await fetchRailStatuses(['新宿線','浅草線','三田線','大江戸線'],fetcher);
 assert.equal(result.statuses['新宿線'].status,'15分以上の遅延なし');
 assert.equal(result.statuses['大江戸線'].status,'遅延');
 assert.deepEqual(result.failedLines,['浅草線','三田線']);
 assert.equal(result.fetchedAt,date);
 const view=summarizeRailView({shown:['新宿線'],statuses:result.statuses,state:'ready'});
 assert.deepEqual(view.quietGroups,[['15分以上の遅延なし',['新宿線']]]);
 assert.equal(view.chip,'15分以上の遅延なし');
 await assert.rejects(()=>fetchRailStatuses(['浅草線'],fetcher));
});

test('実データで照合したJR5路線・東武1路線の別名だけを参考情報として照合する',()=>{
 const now=Date.now(),feed=text=>[{post:{author:{did:'did:plc:f2nbethp4g7xfdthyv2wipjo'},record:{createdAt:new Date(now).toISOString(),text}}}];
 const r=parseBotFeed(feed('中央線(快速)[東京～高尾] : 🕒ダイヤ乱れ\n\n中央総武線(各停) : 🛑運転見合わせ\n\n湘南新宿ライン : 🕒ダイヤ乱れ\n\n南武線[川崎～立川] : 🚋平常運転➡️🕒ダイヤ乱れ\n\n高崎線 : 🚋平常運転\n\n東武スカイツリーライン : 🕒ダイヤ乱れ'),now);
 for(const line of ['中央線快速','中央・総武線各駅停車','湘南新宿ライン','南武線','高崎線','東武スカイツリーライン']){
  assert.equal(r[line].reference,true);assert.equal(railSourceLabel(line),'Bot参考');
 }
 assert.equal(r['南武線'].status,'ダイヤ乱れ');
 assert.equal(r['中央・総武線各駅停車'].status,'運転見合わせ');
 const missing=parseBotFeed(feed('南武線[浜川崎支線] : 🕒ダイヤ乱れ'),now);
 assert.equal(missing['南武線'].status,RAIL_BOT_UNCONFIRMED);
 assert.equal(railSourceLabel('山手線'),'リンクのみ');
 assert.equal(railSourceLabel('新宿線'),'公式API');
 const view=summarizeRailView({shown:['南武線','高崎線','京王新線'],statuses:r,state:'ready'});
 assert.equal(view.alerts.length,1);assert.deepEqual(view.quietGroups,[['Bot参考：平常',['高崎線']]]);
 assert.deepEqual(view.uncertainGroups,[[RAIL_BOT_UNCONFIRMED,['京王新線']]]);
 const aged=parseBotFeed(feed('南武線[川崎～立川] : 🕒ダイヤ乱れ'),now+91*60*1000);
 assert.equal(aged['南武線'].status,RAIL_BOT_AGED);
 assert.equal(summarizeRailView({shown:['南武線'],statuses:aged,state:'ready'}).chip,'運行未確認');
});

test('追加の履歴250件で照合したJR7路線・私鉄4路線の掲載名を区別する',()=>{
 const now=Date.now();
 const pairs={"上野東京ライン":"上野東京ライン","京葉線":"京葉線","東海道線":"東海道本線[東京～熱海]","横須賀線":"横須賀線","総武線快速":"総武線(快速)[東京～千葉]","京浜東北線":"京浜東北根岸線","青梅線":"青梅線","東武東上線":"東武東上線","東急東横線":"東急東横線","京急本線":"京急本線","相鉄線":"相鉄線"};
 const feed=[{post:{author:{did:'did:plc:f2nbethp4g7xfdthyv2wipjo'},record:{createdAt:new Date(now).toISOString(),text:Object.values(pairs).map(name=>name+' : 🕒ダイヤ乱れ').join('\n\n')}}}];
 const result=parseBotFeed(feed,now);
 for(const line of Object.keys(pairs))assert.equal(result[line].status,'ダイヤ乱れ');
 assert.deepEqual(railOfficialSources(['相鉄線']),[{name:'相模鉄道',url:'https://www.sotetsu.co.jp/train/status/',lines:['相鉄線']}]);
});
