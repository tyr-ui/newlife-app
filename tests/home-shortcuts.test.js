import test from 'node:test';
import assert from 'node:assert/strict';
import {normalizeHomeShortcuts,readHomeShortcuts,writeHomeShortcuts} from '../src/home-shortcuts.js';

test('既定は従来の6項目を表示する',()=>{
 assert.deepEqual(normalizeHomeShortcuts(null).visible,['housing','goods','chores','fixed','contracts','contacts']);
});
test('不明なIDと重複を除き、未指定項目を後ろへ補う',()=>{
 const n=normalizeHomeShortcuts({order:['memo','memo','unknown','goods'],visible:['memo','unknown']});
 assert.equal(n.order[0],'memo');
 assert.equal(new Set(n.order).size,n.order.length);
 assert.deepEqual(n.visible,['memo']);
});
test('端末保存を読み書きでき、uidなしでは保存しない',()=>{
 const store=new Map();
 const storage={getItem:k=>store.get(k)??null,setItem:(k,v)=>store.set(k,v)};
 assert.equal(writeHomeShortcuts('u1',{order:['notebook'],visible:['notebook','memo']},storage),true);
 assert.deepEqual(readHomeShortcuts('u1',storage).visible,['notebook','memo']);
 assert.equal(writeHomeShortcuts('',{visible:[]},storage),false);
});
