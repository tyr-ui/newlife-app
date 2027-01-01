import test from 'node:test';
import assert from 'node:assert/strict';
import {normalizeSearch,searchTerms,createListSearchMatcher} from '../src/list-search.js';

test('kana variants fold to the same search key',()=>{
  assert.equal(normalizeSearch('べっど'),normalizeSearch('ベッド'));
  assert.equal(normalizeSearch('ベツド'),normalizeSearch('ベッド'));
  assert.equal(normalizeSearch('てーぶる'),normalizeSearch('テーブル'));
  assert.equal(normalizeSearch('そふぁ'),normalizeSearch('ソファ'));
  assert.equal(normalizeSearch('ｿﾌｧ'),normalizeSearch('ソファ'));
  assert.equal(normalizeSearch('きゃんぷ'),normalizeSearch('キャンプ'));
  assert.equal(normalizeSearch('ヶ丘'),normalizeSearch('ケ丘'));
});

test('non-kana text keeps its previous normalization',()=>{
  assert.equal(normalizeSearch('冷蔵庫ＡＢＣ１２３'),'冷蔵庫abc123');
  assert.notEqual(normalizeSearch('れいぞうこ'),normalizeSearch('冷蔵庫'));
  assert.deepEqual(searchTerms(normalizeSearch('  べっど  家具 ')),['ベツド','家具']);
});

test('matcher finds katakana titles from hiragana queries',()=>{
  const matches=createListSearchMatcher();
  const data={name:'架空のベッド',category:'家具'};
  assert.equal(matches(data,'家具',searchTerms(normalizeSearch('べっど'))),true);
  assert.equal(matches(data,'家具',searchTerms(normalizeSearch('てーぶる'))),false);
});

test('matcher finds numeric fields by amount as displayed',()=>{
  const matches=createListSearchMatcher();
  const data={name:'架空の冷蔵庫',category:'家電',estimatedPrice:68000,actualPrice:null,qty:1};
  for(const query of ['68000','68,000','68,000円','¥68,000','６８０００','冷蔵庫 68,000円']){
    assert.equal(matches(data,'家電',searchTerms(normalizeSearch(query))),true,query);
  }
  assert.equal(matches(data,'家電',searchTerms(normalizeSearch('69000'))),false);
  assert.equal(matches(data,'家電',searchTerms(normalizeSearch('冷蔵庫 家具'))),false);
});

test('matcher finds amounts remembered in man/sen notation',()=>{
  const matches=createListSearchMatcher();
  const data={name:'架空の冷蔵庫',category:'家電',estimatedPrice:68000};
  for(const query of ['6.8万円','6万8千円','6万8000円','冷蔵庫 6.8万円']){
    assert.equal(matches(data,'家電',searchTerms(normalizeSearch(query))),true,query);
  }
  assert.equal(matches(data,'家電',searchTerms(normalizeSearch('6.9万円'))),false);
  const lamp={name:'架空のデスクライト',category:'家具',estimatedPrice:4800};
  assert.equal(matches(lamp,'家具',searchTerms(normalizeSearch('4千8百円'))),true);
  // A title literally containing the notation still matches as plain text.
  const titled={name:'6.8万円の架空品',category:'家具',estimatedPrice:1000};
  assert.equal(matches(titled,'家具',searchTerms(normalizeSearch('6.8万円'))),true);
});

test('matcher finds dates remembered in Japanese notation',()=>{
  const matches=createListSearchMatcher();
  const data={title:'架空の電気契約',due:'2026-12-12'};
  for(const query of ['2026-12-12','12月12日','12/12','2026年12月12日','2026/12/12','電気契約 12月12日']){
    assert.equal(matches(data,'契約',searchTerms(normalizeSearch(query))),true,query);
  }
  assert.equal(matches(data,'契約',searchTerms(normalizeSearch('12月13日'))),false);
  assert.equal(matches(data,'契約',searchTerms(normalizeSearch('2027年12月12日'))),false);
  assert.equal(matches(data,'契約',searchTerms(normalizeSearch('13月40日'))),false);
});

test('matcher finds items by the purchase-state names the screen uses',()=>{
  const matches=createListSearchMatcher();
  const ordered={name:'架空の冷蔵庫',category:'家電',estimatedPrice:68000,actualPrice:null,status:'注文済み',purchasePlanned:true,owned:false};
  for(const query of ['受取待ち','実額未入力','冷蔵庫 受取待ち']){
    assert.equal(matches(ordered,'家電',searchTerms(normalizeSearch(query))),true,query);
  }
  assert.equal(matches(ordered,'家電',searchTerms(normalizeSearch('未注文'))),false);
  const considering={name:'架空のテーブル',category:'家具',estimatedPrice:29800,actualPrice:null,status:'検討中',purchasePlanned:true,owned:false};
  assert.equal(matches(considering,'家具',searchTerms(normalizeSearch('未注文'))),true);
  assert.equal(matches(considering,'家具',searchTerms(normalizeSearch('受取待ち'))),false);
  // Skipped, wishlist and received-with-actual items carry none of the labels.
  const skipped={...considering,status:'見送り',purchasePlanned:false};
  assert.equal(matches(skipped,'家具',searchTerms(normalizeSearch('未注文'))),false);
  const wish={...considering,purchasePlanned:false,wishCandidate:true};
  assert.equal(matches(wish,'家具',searchTerms(normalizeSearch('未注文'))),false);
  const received={...ordered,status:'受取済み',actualPrice:52000};
  assert.equal(matches(received,'家電',searchTerms(normalizeSearch('受取待ち'))),false);
  assert.equal(matches(received,'家電',searchTerms(normalizeSearch('実額未入力'))),false);
  // Non-item records never gain purchase labels.
  const task={title:'架空の手続き',status:'対応中'};
  assert.equal(matches(task,'契約',searchTerms(normalizeSearch('未注文'))),false);
});

test('matcher finds amounts and dates remembered in kanji numerals',()=>{
  const matches=createListSearchMatcher();
  const data={name:'架空の冷蔵庫',category:'家電',estimatedPrice:68000};
  for(const query of ['六万八千円','六万八千','約6.8万円','6.8万円くらい','約六万八千円','冷蔵庫 六万八千円']){
    assert.equal(matches(data,'家電',searchTerms(normalizeSearch(query))),true,query);
  }
  assert.equal(matches(data,'家電',searchTerms(normalizeSearch('六万九千円'))),false);
  const lamp={name:'架空のデスクライト',category:'家具',estimatedPrice:4800};
  assert.equal(matches(lamp,'家具',searchTerms(normalizeSearch('四千八百円'))),true);
  const cheap={name:'架空の小物',category:'家具',estimatedPrice:1500};
  assert.equal(matches(cheap,'家具',searchTerms(normalizeSearch('千五百円'))),true);
  const task={title:'架空の電気契約',due:'2026-12-12'};
  for(const query of ['十二月十二日','二千二十六年十二月十二日','電気契約 十二月十二日']){
    assert.equal(matches(task,'契約',searchTerms(normalizeSearch(query))),true,query);
  }
  assert.equal(matches(task,'契約',searchTerms(normalizeSearch('十二月十三日'))),false);
  // Words starting with 約 keep matching as plain text.
  const titled={name:'架空の約束メモ',category:'家具',estimatedPrice:1000};
  assert.equal(matches(titled,'家具',searchTerms(normalizeSearch('約束'))),true);
});

test('matcher finds records by relative dates (today/tomorrow/day after)',()=>{
  const matches=createListSearchMatcher();
  const today=new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Tokyo',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
  const shift=n=>new Date(Date.parse(today+'T00:00:00Z')+n*86400000).toISOString().slice(0,10);
  const task={title:'架空の電気契約',due:shift(2)};
  for(const query of ['明後日','あさって','電気契約 明後日']){
    assert.equal(matches(task,'契約',searchTerms(normalizeSearch(query))),true,query);
  }
  for(const query of ['今日','明日','あした','昨日']){
    assert.equal(matches(task,'契約',searchTerms(normalizeSearch(query))),false,query);
  }
  const todayTask={title:'架空の手続き',due:shift(0)};
  assert.equal(matches(todayTask,'契約',searchTerms(normalizeSearch('今日'))),true);
  assert.equal(matches(todayTask,'契約',searchTerms(normalizeSearch('明日'))),false);
  // A title literally containing 明日 still matches as plain text.
  const titled={title:'明日の架空メモ',due:shift(5)};
  assert.equal(matches(titled,'メモ',searchTerms(normalizeSearch('明日'))),true);
});

test('matcher finds phone numbers with or without hyphens',()=>{
  const matches=createListSearchMatcher();
  const contact={name:'架空の窓口',phone:'03-1234-5678'};
  for(const query of ['03-1234-5678','0312345678','12345678','+81-3-1234-5678','窓口 0312345678']){
    assert.equal(matches(contact,'住まい',searchTerms(normalizeSearch(query))),true,query);
  }
  assert.equal(matches(contact,'住まい',searchTerms(normalizeSearch('0312345679'))),false);
  // Stored without hyphens, searched with them.
  const bare={name:'架空の窓口2',phone:'09012345678'};
  assert.equal(matches(bare,'住まい',searchTerms(normalizeSearch('090-1234-5678'))),true);
  assert.equal(matches(bare,'住まい',searchTerms(normalizeSearch('09012345678'))),true);
  // Short hyphenated groups stay plain text.
  const coded={name:'架空の小物',code:'123456'};
  assert.equal(matches(coded,'家具',searchTerms(normalizeSearch('123-456'))),false);
});

test('matcher finds records by relative spans (this/next week, weekend, month)',()=>{
  const matches=createListSearchMatcher();
  const today=new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Tokyo',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
  const shift=n=>new Date(Date.parse(today+'T00:00:00Z')+n*86400000).toISOString().slice(0,10);
  const dow=new Date(Date.parse(today+'T00:00:00Z')).getUTCDay();
  const monday=shift(-((dow+6)%7));
  const saturday=new Date(Date.parse(monday+'T00:00:00Z')+5*86400000).toISOString().slice(0,10);
  const thisWeek={title:'架空の電気契約',due:monday};
  for(const query of ['今週','電気契約 今週']){
    assert.equal(matches(thisWeek,'契約',searchTerms(normalizeSearch(query))),true,query);
  }
  for(const query of ['来週','先週','来月','来年']){
    assert.equal(matches(thisWeek,'契約',searchTerms(normalizeSearch(query))),false,query);
  }
  // A Monday can belong to the previous month or year. Test the periods
  // independently, including across calendar boundaries.
  assert.equal(matches(thisWeek,'契約',searchTerms(normalizeSearch('今月'))),monday.slice(0,7)===today.slice(0,7));
  assert.equal(matches(thisWeek,'契約',searchTerms(normalizeSearch('今年'))),monday.slice(0,4)===today.slice(0,4));
  const currentDate={title:'架空の当日予定',due:today};
  for(const query of ['今週','今月','今年']){
    assert.equal(matches(currentDate,'予定',searchTerms(normalizeSearch(query))),true,query);
  }
  const nextWeek={title:'架空の手続き',due:shift(7)};
  assert.equal(matches(nextWeek,'契約',searchTerms(normalizeSearch('来週'))),true);
  assert.equal(matches(nextWeek,'契約',searchTerms(normalizeSearch('今週'))),false);
  const weekend={title:'架空の予定',due:saturday};
  assert.equal(matches(weekend,'予定',searchTerms(normalizeSearch('今週末'))),true);
  assert.equal(matches(weekend,'予定',searchTerms(normalizeSearch('来週末'))),false);
  // A title literally containing 来週 still matches as plain text.
  const titled={title:'来週の架空メモ',due:shift(30)};
  assert.equal(matches(titled,'メモ',searchTerms(normalizeSearch('来週'))),true);
});

test('matcher finds addresses in either 丁目番地 or hyphenated notation',()=>{
  const matches=createListSearchMatcher();
  const hyphen={name:'架空の窓口',notes:'架空町1-2-3'};
  for(const query of ['1丁目2番3号','1丁目2番地3号','一丁目二番三号','1-2-3','窓口 1丁目2番3号']){
    assert.equal(matches(hyphen,'住まい',searchTerms(normalizeSearch(query))),true,query);
  }
  assert.equal(matches(hyphen,'住まい',searchTerms(normalizeSearch('1丁目2番4号'))),false);
  const kanji={name:'架空の窓口2',notes:'架空町4丁目5番6号'};
  assert.equal(matches(kanji,'住まい',searchTerms(normalizeSearch('4-5-6'))),true);
  assert.equal(matches(kanji,'住まい',searchTerms(normalizeSearch('4丁目5番6号'))),true);
  assert.equal(matches(kanji,'住まい',searchTerms(normalizeSearch('4-5-7'))),false);
  // Full dates keep their own handling and are not read as addresses.
  const task={title:'架空の電気契約',due:'2026-12-12'};
  assert.equal(matches(task,'契約',searchTerms(normalizeSearch('2026-12-12'))),true);
});

test('matcher finds records by part-of-month words (中旬・月末・月初)',()=>{
  const matches=createListSearchMatcher();
  const today=new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Tokyo',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
  const[y,m]=today.split('-').map(Number);
  const lastDay=new Date(Date.UTC(y,m,0)).getUTCDate();
  const iso=day=>`${y}-${String(m).padStart(2,'0')}-${String(day).padStart(2,'0')}`;
  const mid={title:'架空の電気契約',due:iso(15)};
  for(const query of ['今月中旬','中旬','前半','電気契約 今月中旬']){
    assert.equal(matches(mid,'契約',searchTerms(normalizeSearch(query))),true,query);
  }
  for(const query of ['上旬','下旬','後半','月初','月末','来月中旬','先月中旬']){
    assert.equal(matches(mid,'契約',searchTerms(normalizeSearch(query))),false,query);
  }
  const end={title:'架空の転居届',due:iso(lastDay)};
  for(const query of ['月末','今月末','下旬','後半']){
    assert.equal(matches(end,'契約',searchTerms(normalizeSearch(query))),true,query);
  }
  assert.equal(matches(end,'契約',searchTerms(normalizeSearch('来月末'))),false);
  const start={title:'架空の鍵受取',due:iso(2)};
  for(const query of ['月初','今月初','上旬','前半']){
    assert.equal(matches(start,'契約',searchTerms(normalizeSearch(query))),true,query);
  }
  assert.equal(matches(start,'契約',searchTerms(normalizeSearch('中旬'))),false);
  // A title literally containing 月末 still matches as plain text.
  const titled={title:'月末の架空メモ',due:iso(15)};
  assert.equal(matches(titled,'メモ',searchTerms(normalizeSearch('月末'))),true);
});

test('matcher finds addresses in the spoken 1の2の3 notation',()=>{
  const matches=createListSearchMatcher();
  const hyphen={name:'架空の窓口',notes:'架空町1-2-3'};
  for(const query of ['1の2の3','一の二の三','窓口 1の2の3']){
    assert.equal(matches(hyphen,'住まい',searchTerms(normalizeSearch(query))),true,query);
  }
  assert.equal(matches(hyphen,'住まい',searchTerms(normalizeSearch('1の2の4'))),false);
  const kanji={name:'架空の窓口2',notes:'架空町4丁目5番6号'};
  assert.equal(matches(kanji,'住まい',searchTerms(normalizeSearch('4の5の6'))),true);
  // Stored in the spoken form, searched in the written forms.
  const spoken={name:'架空の窓口3',notes:'架空町7の8の9'};
  for(const query of ['7-8-9','7丁目8番9号','7の8の9']){
    assert.equal(matches(spoken,'住まい',searchTerms(normalizeSearch(query))),true,query);
  }
  assert.equal(matches(spoken,'住まい',searchTerms(normalizeSearch('7-8-10'))),false);
});

test('matcher finds records by fixed-date occasion names (年末・大晦日・クリスマス)',()=>{
  const matches=createListSearchMatcher();
  const yearEnd={title:'架空の帰省準備',due:'2026-12-31'};
  for(const query of ['年末','大晦日','年末年始','帰省準備 年末']){
    assert.equal(matches(yearEnd,'予定',searchTerms(normalizeSearch(query))),true,query);
  }
  for(const query of ['年始','元日','クリスマス']){
    assert.equal(matches(yearEnd,'予定',searchTerms(normalizeSearch(query))),false,query);
  }
  const newYear={title:'架空の初詣',due:'2027-01-02'};
  for(const query of ['年始','年末年始']){
    assert.equal(matches(newYear,'予定',searchTerms(normalizeSearch(query))),true,query);
  }
  assert.equal(matches(newYear,'予定',searchTerms(normalizeSearch('年末'))),false);
  const xmas={title:'架空の点検',due:'2026-12-25'};
  assert.equal(matches(xmas,'予定',searchTerms(normalizeSearch('クリスマス'))),true);
  assert.equal(matches(xmas,'予定',searchTerms(normalizeSearch('クリスマスイブ'))),false);
  // A title literally containing 年末 still matches as plain text.
  const titled={title:'年末の架空メモ',due:'2026-06-15'};
  assert.equal(matches(titled,'メモ',searchTerms(normalizeSearch('年末'))),true);
});

test('matcher finds records by named weekday in a named week (来週月曜)',()=>{
  const matches=createListSearchMatcher();
  const today=new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Tokyo',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
  const shift=days=>new Date(Date.parse(today+'T00:00:00Z')+days*86400000).toISOString().slice(0,10);
  const dow=new Date(Date.parse(today+'T00:00:00Z')).getUTCDay();
  const monday=shift(-((dow+6)%7));
  const nextMonday={title:'架空の病院予約',due:new Date(Date.parse(monday+'T00:00:00Z')+7*86400000).toISOString().slice(0,10)};
  for(const query of ['来週月曜','来週の月曜日','来週','病院予約 来週月曜']){
    assert.equal(matches(nextMonday,'予定',searchTerms(normalizeSearch(query))),true,query);
  }
  for(const query of ['今週月曜','来週火曜','再来週','再来週月曜','先週月曜']){
    assert.equal(matches(nextMonday,'予定',searchTerms(normalizeSearch(query))),false,query);
  }
  const inTwoWeeks={title:'架空の点検',due:new Date(Date.parse(monday+'T00:00:00Z')+15*86400000).toISOString().slice(0,10)};
  for(const query of ['再来週','再来週火曜']){
    assert.equal(matches(inTwoWeeks,'予定',searchTerms(normalizeSearch(query))),true,query);
  }
  assert.equal(matches(inTwoWeeks,'予定',searchTerms(normalizeSearch('来週'))),false);
});

test('matcher finds records by holiday and long-break names (ゴールデンウィーク・お盆・成人の日)',()=>{
  const matches=createListSearchMatcher();
  const gw={title:'架空の旅行準備',due:'2027-05-03'};
  for(const query of ['ゴールデンウィーク','GW','憲法記念日','旅行準備 ゴールデンウィーク']){
    assert.equal(matches(gw,'予定',searchTerms(normalizeSearch(query))),true,query);
  }
  for(const query of ['お盆','みどりの日','昭和の日']){
    assert.equal(matches(gw,'予定',searchTerms(normalizeSearch(query))),false,query);
  }
  const obon={title:'架空の帰省',due:'2027-08-14'};
  for(const query of ['お盆','盆休み']){
    assert.equal(matches(obon,'予定',searchTerms(normalizeSearch(query))),true,query);
  }
  assert.equal(matches(obon,'予定',searchTerms(normalizeSearch('山の日'))),false);
  // Monday holidays: 成人の日 is the 2nd Monday of January (2027-01-11),
  // 海の日 the 3rd Monday of July (2027-07-19).
  const seijin={title:'架空の式典準備',due:'2027-01-11'};
  assert.equal(matches(seijin,'予定',searchTerms(normalizeSearch('成人の日'))),true);
  assert.equal(matches(seijin,'予定',searchTerms(normalizeSearch('海の日'))),false);
  const umi={title:'架空の海水浴',due:'2027-07-19'};
  assert.equal(matches(umi,'予定',searchTerms(normalizeSearch('海の日'))),true);
  // A title literally containing お盆 still matches as plain text.
  const titled={title:'お盆の架空メモ',due:'2027-06-15'};
  assert.equal(matches(titled,'メモ',searchTerms(normalizeSearch('お盆'))),true);
});

test('matcher finds addresses in mixed notations (1丁目2の3)',()=>{
  const matches=createListSearchMatcher();
  const hyphen={name:'架空の窓口',notes:'架空町1-2-3'};
  for(const query of ['1丁目2の3','1-2の3','1丁目2-3','一丁目二の三']){
    assert.equal(matches(hyphen,'住まい',searchTerms(normalizeSearch(query))),true,query);
  }
  assert.equal(matches(hyphen,'住まい',searchTerms(normalizeSearch('1丁目2の4'))),false);
  const kanji={name:'架空の窓口2',notes:'架空町4丁目5番6号'};
  assert.equal(matches(kanji,'住まい',searchTerms(normalizeSearch('4丁目5の6'))),true);
  // Stored in a mixed notation, searched in the plain forms.
  const mixed={name:'架空の窓口3',notes:'架空町7丁目8の9'};
  for(const query of ['7-8-9','7丁目8番9号','7の8の9','7丁目8の9']){
    assert.equal(matches(mixed,'住まい',searchTerms(normalizeSearch(query))),true,query);
  }
  assert.equal(matches(mixed,'住まい',searchTerms(normalizeSearch('7丁目8の10'))),false);
});
