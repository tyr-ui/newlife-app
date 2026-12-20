import assert from 'node:assert/strict';
import {test} from 'node:test';
import {readHomeMode,writeHomeMode,readLiveTheme,writeLiveTheme,resolveLiveTheme,readSystemDark,watchSystemTheme} from '../src/home-mode-preference.js';

function memoryStorage(){
 const values=new Map();
 return {getItem:k=>values.get(k)??null,setItem:(k,v)=>values.set(k,v)};
}
test('未設定は新標準で、本人の明示選択は復元し旧版に戻せる',()=>{
 const device=memoryStorage(),otherDevice=memoryStorage();
 assert.equal(readHomeMode('demo-a',device),'split');
 device.setItem('newlife-layout-v1:demo-a','existing-layout');
 assert.equal(writeHomeMode('demo-a','portal',device),true);
 assert.equal(readHomeMode('demo-a',device),'portal');
 assert.equal(readHomeMode('demo-b',device),'split');
 assert.equal(readHomeMode('demo-a',otherDevice),'split');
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
 assert.equal(readLiveTheme('a',device),'system');
 assert.equal(device.getItem('newlife-live-theme-v1:a'),null);
 assert.equal(writeHomeMode('a','portal',device),true);
 assert.equal(writeLiveTheme('a','dark',device),true);
 assert.equal(readLiveTheme('a',device),'dark');
 assert.equal(readLiveTheme('b',device),'system');
 assert.equal(readHomeMode('a',device),'portal');
 assert.equal(writeLiveTheme('a','unknown',device),false);
 assert.equal(writeLiveTheme('a','light',device),true);
 assert.equal(readLiveTheme('a',device),'light');
});

import {normalizeLiveNav,visibleLiveNav,readLiveNav,writeLiveNav,defaultLiveNav} from '../src/live-nav-preference.js';
test('新版下部タブは既定名称・必須入口・端末の本人単位の設定を維持する',()=>{const device=memoryStorage(),other=memoryStorage();assert.deepEqual(visibleLiveNav(null).map(x=>x[2]),['ホーム','ToDo','記録','メモ']);const n=normalizeLiveNav({order:['money','home','money','unknown'],visible:['money','unknown']});assert.deepEqual(visibleLiveNav(n).map(x=>x[0]),['money','home','other']);assert.equal(writeLiveNav('a',n,device),true);assert.deepEqual(readLiveNav('a',device),n);assert.deepEqual(readLiveNav('b',device),normalizeLiveNav(null));assert.deepEqual(readLiveNav('a',other),normalizeLiveNav(null));assert.equal(writeLiveNav('',n,device),false);assert.equal(writeLiveNav('a',n,{setItem(){throw Error('blocked')}}),false);});


test('分離モードの明示選択と復元は他端末・本人以外・既存レイアウトに影響しない',()=>{
 const storage=memoryStorage(),other=memoryStorage();writeHomeMode('a','portal',storage);writeLiveTheme('a','dark',storage);const n=normalizeLiveNav({order:['other','home','actions','quick-add'],visible:['home','other']});writeLiveNav('a',n,storage);
 assert.equal(writeHomeMode('a','split',storage),true);assert.equal(readHomeMode('a',storage),'split');assert.equal(readHomeMode('b',storage),'split');assert.equal(readHomeMode('a',other),'split');assert.equal(readLiveTheme('a',storage),'dark');assert.deepEqual(readLiveNav('a',storage),n);assert.equal(writeHomeMode('a','portal',storage),true);assert.equal(readHomeMode('a',storage),'portal');assert.equal(writeHomeMode('a','legacy',storage),true);assert.equal(readHomeMode('a',storage),'legacy');
});


test('分離モードの初期タブ順はホーム・暮らし・ToDo・記録、明示保存した並びを優先する',()=>{const storage=memoryStorage();assert.deepEqual(visibleLiveNav(defaultLiveNav(true)).map(x=>x[0]),['home','other','actions','quick-add']);assert.deepEqual(readLiveNav('a',storage,true),defaultLiveNav(true));assert.deepEqual(readLiveNav('a',storage,false),defaultLiveNav(false));const custom=normalizeLiveNav({order:['home','quick-add','actions','other'],visible:['home','other','quick-add','actions']});assert.equal(writeLiveNav('a',custom,storage),true);assert.deepEqual(readLiveNav('a',storage,true),custom);assert.deepEqual(readLiveNav('b',storage,true),defaultLiveNav(true));});

import {readDailyHome,writeDailyHome} from '../src/home-mode-preference.js';
test('通常の日常ホームは未設定時に標準となり、他UID・別端末・既存画面設定に影響しない',()=>{
 const device=memoryStorage(),other=memoryStorage();
 assert.equal(readDailyHome('a',device),true);
 assert.equal(writeHomeMode('a','split',device),true);
 assert.equal(writeLiveTheme('a','dark',device),true);
 assert.equal(writeDailyHome('a',true,device),true);
 assert.equal(readDailyHome('a',device),true);
 assert.equal(readDailyHome('b',device),true);
 assert.equal(readDailyHome('a',other),true);
 assert.equal(readHomeMode('a',device),'split');
 assert.equal(readLiveTheme('a',device),'dark');
 assert.equal(writeDailyHome('a',false,device),true);
 assert.equal(readDailyHome('a',device),false);
 device.setItem('newlife-daily-home-v1:a','unknown');
 assert.equal(readDailyHome('a',device),false);
 assert.equal(writeDailyHome('',true,device),false);
 assert.equal(writeDailyHome('a','true',device),false);
 const blocked={getItem(){throw Error('blocked')},setItem(){throw Error('blocked')}};
 assert.equal(readDailyHome('a',blocked),false);
 assert.equal(writeDailyHome('a',true,blocked),false);
 assert.equal(writeDailyHome('a',true,{getItem:()=>null,setItem:()=>{}}),false);
});


test('未設定の新既定は書き込まず、部分設定・空文字・不正値と明示旧値を区別する',()=>{
 const d=memoryStorage();assert.equal(readHomeMode('a',d),'split');assert.equal(readDailyHome('a',d),true);
 assert.equal(d.getItem('newlife-home-mode-v1:a'),null);assert.equal(d.getItem('newlife-daily-home-v1:a'),null);
 writeHomeMode('a','legacy',d);assert.equal(readHomeMode('a',d),'legacy');assert.equal(readDailyHome('a',d),true);
 writeDailyHome('a',false,d);assert.equal(readDailyHome('a',d),false);
 writeHomeMode('a','split',d);assert.equal(readHomeMode('a',d),'split');assert.equal(readDailyHome('a',d),false);
 for(const raw of ['', 'null','unknown']){d.setItem('newlife-home-mode-v1:a',raw);d.setItem('newlife-daily-home-v1:a',raw);assert.equal(readHomeMode('a',d),'legacy');assert.equal(readDailyHome('a',d),false)}
});

test('配色のシステム追随・手動上書き・解除・不正値を区別する',()=>{
 const device=memoryStorage();
 assert.equal(resolveLiveTheme(readLiveTheme('a',device),true),'dark');
 assert.equal(resolveLiveTheme(readLiveTheme('a',device),false),'light');
 assert.equal(writeLiveTheme('a','light',device),true);
 assert.equal(resolveLiveTheme(readLiveTheme('a',device),true),'light');
 assert.equal(writeLiveTheme('a','dark',device),true);
 assert.equal(resolveLiveTheme(readLiveTheme('a',device),false),'dark');
 assert.equal(writeLiveTheme('a','system',device),true);
 assert.equal(resolveLiveTheme(readLiveTheme('a',device),false),'light');
 assert.equal(resolveLiveTheme(readLiveTheme('a',device),true),'dark');
 device.setItem('newlife-live-theme-v1:a','unknown');
 assert.equal(readLiveTheme('a',device),'light');
 assert.equal(readLiveTheme('',device),'light');
 const blocked={getItem(){throw Error('blocked')},setItem(){throw Error('blocked')}};
 assert.equal(readLiveTheme('a',blocked),'light');
 assert.equal(writeLiveTheme('a','system',blocked),false);
});
test('端末の配色変更を購読し、現行・旧Safariのlistenerを解除する',()=>{
 for(const modern of [true,false]){
  let listener=null;
  const media={matches:false,...(modern?{
   addEventListener:(event,cb)=>{assert.equal(event,'change');listener=cb},
   removeEventListener:(event,cb)=>{assert.equal(event,'change');assert.equal(cb,listener);listener=null}
  }:{addListener:cb=>{listener=cb},removeListener:cb=>{assert.equal(cb,listener);listener=null}})};
  const matchMedia=query=>{assert.equal(query,'(prefers-color-scheme: dark)');return media};
  const values=[];assert.equal(readSystemDark(matchMedia),false);
  const close=watchSystemTheme(value=>values.push(value),matchMedia);
  media.matches=true;listener();assert.deepEqual(values,[false,true]);close();assert.equal(listener,null);
 }
 const unsupported=()=>{throw Error('unsupported')};assert.equal(readSystemDark(unsupported),false);watchSystemTheme(()=>assert.fail('unavailable'),unsupported)();
});
