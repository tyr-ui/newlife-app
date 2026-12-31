import test from 'node:test';
import assert from 'node:assert/strict';
import {normalizeHomeShortcuts,readHomeShortcuts,writeHomeShortcuts} from '../src/home-shortcuts.js';

const storageOf=entries=>{const store=new Map(Object.entries(entries));return{store,getItem:k=>store.get(k)??null,setItem:(k,v)=>store.set(k,v)}};

test('既定は連絡帳を含む6項目を表示し、連絡先は初期非表示',()=>{
 assert.deepEqual(normalizeHomeShortcuts(null).visible,['housing','goods','chores','fixed','contracts','notebook']);
});
test('未編集（保存なし）の端末は新既定に追随する',()=>{
 const storage=storageOf({});
 assert.deepEqual(readHomeShortcuts('u1',storage).visible,['housing','goods','chores','fixed','contracts','notebook']);
 assert.equal(storage.store.size,0,'読み取りだけでは保存しない（未編集のまま）');
});
test('明示編集した端末は旧既定のままでも上書きされない',()=>{
 // Stored by an explicit edit under the previous default (contacts shown,
 // notebook hidden). Reading must return it unchanged, not the new default.
 const saved=JSON.stringify({order:['housing','goods','chores','fixed','contracts','contacts','notebook','counters','memo','preparation','money'],visible:['housing','goods','chores','fixed','contracts','contacts']});
 const storage=storageOf({'newlife-home-shortcuts-v1:u1':saved});
 const read=readHomeShortcuts('u1',storage);
 assert.deepEqual(read.visible,['housing','goods','chores','fixed','contracts','contacts']);
 assert.deepEqual(read.order,['housing','goods','chores','fixed','contracts','contacts','notebook','counters','memo','preparation','money']);
 assert.equal(storage.store.get('newlife-home-shortcuts-v1:u1'),saved,'読み取りで保存内容を書き換えない');
});
test('明示編集した表示・並び順はそのまま保持される',()=>{
 const storage=storageOf({});
 assert.equal(writeHomeShortcuts('u1',{order:['contacts','notebook'],visible:['contacts']},storage),true);
 const read=readHomeShortcuts('u1',storage);
 assert.deepEqual(read.visible,['contacts']);
 assert.deepEqual(read.order.slice(0,2),['contacts','notebook']);
});
test('不明なIDと重複を除き、未指定項目を後ろへ補う',()=>{
 const n=normalizeHomeShortcuts({order:['memo','memo','unknown','goods'],visible:['memo','unknown']});
 assert.equal(n.order[0],'memo');
 assert.equal(new Set(n.order).size,n.order.length);
 assert.deepEqual(n.visible,['memo']);
});
test('端末保存を読み書きでき、uidなしでは保存しない',()=>{
 const storage=storageOf({});
 assert.equal(writeHomeShortcuts('u1',{order:['notebook'],visible:['notebook','memo']},storage),true);
 assert.deepEqual(readHomeShortcuts('u1',storage).visible,['notebook','memo']);
 assert.equal(writeHomeShortcuts('',{visible:[]},storage),false);
});
test('壊れた保存値は新既定へ戻る',()=>{
 const storage=storageOf({'newlife-home-shortcuts-v1:u1':'{broken'});
 assert.deepEqual(readHomeShortcuts('u1',storage).visible,['housing','goods','chores','fixed','contracts','notebook']);
});
