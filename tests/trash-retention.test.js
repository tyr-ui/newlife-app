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
