import {test} from 'node:test';
import assert from 'node:assert/strict';
import {trashRetentionPreview,trashUpdatedMillis,TRASH_RETENTION_MS} from '../src/trash-retention.js';
test('30日経過の候補のみ判定し、時刻不明・未来・復元済み・対象外を保護する',()=>{
 const now=Date.UTC(2026,11,11),cut=now-TRASH_RETENTION_MS;
 const row=(ms,patch={})=>({kind:'items',deleted:true,updatedAt:{toMillis:()=>ms},...patch});
 const rows=[row(cut-1),row(cut),row(cut+1),row(now),row(now+1),row(NaN),row(0),row(cut,{updatedAt:null}),row(cut,{updatedAt:{toMillis:()=>{throw Error('invalid')}}}),row(cut,{deleted:false}),row(cut,{kind:'meta'}),row(cut,{kind:'floorplan'})];
 assert.deepEqual(trashRetentionPreview(rows,now),{eligible:2,retained:2,unknown:5});
 assert.equal(rows[0].deleted,true);
 assert.throws(()=>trashRetentionPreview(rows,NaN),/現在時刻/);
});

test('保持期間判定とソート用に取得した時刻を共有し、重複取得しない',()=>{
 let reads=0;const now=Date.UTC(2026,11,11),row={kind:'items',deleted:true,updatedAt:{toMillis(){reads++;return now-TRASH_RETENTION_MS}}};
 const times=new Map([[row,trashUpdatedMillis(row)]]);assert.deepEqual(trashRetentionPreview([row],now,times),{eligible:1,retained:0,unknown:0});assert.equal(reads,1);
});


import {bulkRestoreChanges} from '../src/bulk-restore.js';
test('一括復元は全対象の削除状態・revisionを検証し、内容をそのまま戻す',()=>{
 const rows=[{key:'a',kind:'tasks',deleted:true,revision:3,data:{id:'a',title:'架空手続き',completed:true}},{key:'b',kind:'items',deleted:true,revision:4,data:{id:'b',name:'架空品',actualPrice:500}}];const before=JSON.stringify(rows),selection=rows.map(({key,revision})=>({key,revision}));
 assert.deepEqual(bulkRestoreChanges(rows,selection),rows.map(row=>({record:{...row,deleted:false},revision:row.revision})));assert.equal(JSON.stringify(rows),before);
 for(const invalid of [[],[selection[0],selection[0]],[selection[0],{key:'b',revision:3}],[{key:'missing',revision:1}],Array(51).fill(selection[0])])assert.throws(()=>bulkRestoreChanges(rows,invalid));
 assert.throws(()=>bulkRestoreChanges([{...rows[0],deleted:false}],selection.slice(0,1)));assert.throws(()=>bulkRestoreChanges([{...rows[0],kind:'meta'}],selection.slice(0,1)));
});
