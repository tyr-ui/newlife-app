import assert from 'node:assert/strict';
import {test} from 'node:test';
import {RAIL_GROUPS, RAIL_AUTO_LINE_NAMES, RAIL_BOT_UNCONFIRMED, RAIL_BOT_AGED, fetchRailStatuses, parseBotFeed, normalizeRailConfig, railOfficialSources, railSourceLabel} from '../src/home-rail.js';

const names=['常磐線','常磐線快速','宇都宮線','内房線','外房線'];
const observed=['常磐線[品川～いわき]','常磐線(快速)[品川～取手]','宇都宮線','内房線','外房線'];
const record=(text,at)=>({post:{author:{did:'did:plc:f2nbethp4g7xfdthyv2wipjo'},record:{createdAt:new Date(at).toISOString(),text}}});

test('新規Bot路線は実測した名前に完全一致し、常磐線の2区間を混同しない',()=>{
 const now=Date.UTC(2027,0,1,3);
 const feed=[record(observed.map((name,i)=>name+' : '+(i===1?'🚋平常運転':'🕒ダイヤ乱れ')+'\n架空の案内').join('\n\n'),now)];
 const statuses=parseBotFeed(feed,now);
 for(const [i,line] of names.entries()){
  assert.ok(RAIL_GROUPS['JR東日本'].includes(line));
  assert.ok(RAIL_AUTO_LINE_NAMES.includes(line));
  assert.equal(railSourceLabel(line),'Bot参考');
  assert.equal(statuses[line].status,i===1?'平常運転':'ダイヤ乱れ');
  assert.equal(statuses[line].reference,true);
  assert.equal(railOfficialSources([line])[0].name,'JR東日本');
 }
 const partial=parseBotFeed([record(observed[1]+' : 🕒ダイヤ乱れ\n架空の案内',now)],now);
 assert.equal(partial['常磐線快速'].status,'ダイヤ乱れ');
 assert.equal(partial['常磐線'].status,RAIL_BOT_UNCONFIRMED);
 assert.equal(partial['宇都宮線'].status,RAIL_BOT_UNCONFIRMED);
 assert.equal(parseBotFeed(feed,now+2*60*60*1000)['内房線'].status,RAIL_BOT_AGED);
 assert.equal(railSourceLabel('山手線'),'リンクのみ');
});

test('追加路線の既存カスタムリンクは重複しない別名に保護し、選択順を維持する',()=>{
 const original={lines:['京王新線','宇都宮線','宇都宮線（登録リンク）'],custom:[{name:'宇都宮線',url:'https://example.test/old'},{name:'宇都宮線（登録リンク）',url:'https://example.test/other'}]};
 const config=normalizeRailConfig(original);
 assert.deepEqual(config.lines,['京王新線','宇都宮線（登録リンク2）','宇都宮線（登録リンク）']);
 assert.equal(railOfficialSources([config.lines[1]],config.custom)[0].url,'https://example.test/old');
 assert.equal(railSourceLabel(config.lines[1]),'リンクのみ');
 assert.deepEqual(normalizeRailConfig(config),config);
 assert.deepEqual(normalizeRailConfig({lines:['宇都宮線'],custom:[]}).lines,['宇都宮線']);
});

test('新規Bot路線は既存プロバイダ1回で取得し、未選択路線は結果に混ぜない',async()=>{
 const now=Date.now();let calls=0;
 const response=await fetchRailStatuses(['常磐線快速','外房線','山手線'],async()=>{
  calls++;
  return {ok:true,json:async()=>({feed:[record(observed[1]+' : 🛑運転見合わせ\n架空の案内',now)]})};
 });
 assert.equal(calls,1);
 assert.deepEqual(Object.keys(response.statuses),['常磐線快速','外房線']);
 assert.equal(response.statuses['常磐線快速'].status,'運転見合わせ');
 assert.equal(response.statuses['外房線'].status,RAIL_BOT_UNCONFIRMED);
 assert.deepEqual(response.failedLines,[]);
});
