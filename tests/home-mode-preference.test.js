import assert from 'node:assert/strict';
import {test} from 'node:test';
import {readHomeMode,writeHomeMode,readLiveTheme,writeLiveTheme} from '../src/home-mode-preference.js';

function memoryStorage(){
 const values=new Map();
 return {getItem:k=>values.get(k)??null,setItem:(k,v)=>values.set(k,v)};
}
test('新版は本人の端末で明示選択した場合だけ復元し旧版に戻せる',()=>{
 const device=memoryStorage(),otherDevice=memoryStorage();
 assert.equal(readHomeMode('demo-a',device),'legacy');
 device.setItem('newlife-layout-v1:demo-a','existing-layout');
 assert.equal(writeHomeMode('demo-a','portal',device),true);
 assert.equal(readHomeMode('demo-a',device),'portal');
 assert.equal(readHomeMode('demo-b',device),'legacy');
 assert.equal(readHomeMode('demo-a',otherDevice),'legacy');
 assert.equal(writeHomeMode('demo-a','legacy',device),true);
 assert.equal(readHomeMode('demo-a',device),'legacy');
 assert.equal(device.getItem('newlife-layout-v1:demo-a'),'existing-layout');
});
test('未知の設定・利用者なし・ストレージ障害では新版を暗黙に選ばない',()=>{
 const device=memoryStorage();
 device.setItem('newlife-home-mode-v1:demo-a','future-version');
 assert.equal(readHomeMode('demo-a',device),'legacy');
 assert.equal(writeHomeMode('demo-a','invalid',device),false);
 assert.equal(device.getItem('newlife-home-mode-v1:demo-a'),'future-version');
 assert.equal(writeHomeMode('','portal',device),false);
 assert.equal(readHomeMode(null,device),'legacy');
 const blocked={getItem(){throw Error('blocked')},setItem(){throw Error('blocked')}};
 assert.equal(readHomeMode('demo-a',blocked),'legacy');
 assert.equal(writeHomeMode('demo-a','portal',blocked),false);
 const ignored={getItem:()=>null,setItem:()=>{}};
 assert.equal(writeHomeMode('demo-a','portal',ignored),false);
});

test('通常版の配色は本人・端末単位で保存しホームモードとは独立する',()=>{
 const device=memoryStorage();
 assert.equal(readLiveTheme('a',device),'light');
 assert.equal(writeHomeMode('a','portal',device),true);
 assert.equal(writeLiveTheme('a','dark',device),true);
 assert.equal(readLiveTheme('a',device),'dark');
 assert.equal(readLiveTheme('b',device),'light');
 assert.equal(readHomeMode('a',device),'portal');
 assert.equal(writeLiveTheme('a','unknown',device),false);
 assert.equal(writeLiveTheme('a','light',device),true);
 assert.equal(readLiveTheme('a',device),'light');
});
