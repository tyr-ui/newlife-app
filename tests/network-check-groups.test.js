import {test} from 'node:test';
import assert from 'node:assert/strict';
import {networkCheckGroups} from '../src/network-check-groups.js';
test('未確認の住まい項目を表示だけで分け、曖昧な項目を失わない',()=>{
 const record=(id,title,area='',checked=false,kind='network',deleted=false)=>({id,kind,deleted,data:{title,area,checked}});
 const rows=[record('a','Wi-Fiルーター'),record('b','玄関の鍵'),record('c','ネット・防犯両方'),record('d','その他の確認'),record('e','光回線','',true),record('f','鍵','','','tasks'),record('g','防犯','','','network',true)];
 const before=JSON.stringify(rows);
 assert.deepEqual(networkCheckGroups(rows).map(g=>g.rows.map(r=>r.id)),[['a'],['b'],['c','d']]);
 assert.equal(JSON.stringify(rows),before);
});

test('LAN端子・ポート・コンセントの表記をネット回線に分類する',()=>{
 const rows=['LAN端子','LANポート','ＬＡＮコンセント','LANポートと防犯カメラ','収納コンセント'].map((title,id)=>({id,kind:'network',data:{title}}));
 assert.deepEqual(networkCheckGroups(rows).map(g=>g.rows.map(r=>r.id)),[[0,1,2],[],[3,4]]);
});
