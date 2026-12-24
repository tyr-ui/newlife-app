import {test} from 'node:test';
import assert from 'node:assert/strict';
import {subscribeInitialRows} from '../src/initial-snapshot-retry.js';

function setup(online=true){
 const listeners=[],events=[];
 let scheduled,cleared=false;
 const stop=subscribeInitialRows((rows,error)=>{
  const l={rows,error,closed:0};listeners.push(l);return()=>{l.closed++};
 },(rows,cached)=>events.push(['rows',rows,cached]),issue=>events.push(['error',issue]),{
  online:()=>online,setTimer:fn=>{scheduled=fn;return 1},clearTimer:()=>{cleared=true},
 });
 return {listeners,events,stop,fire:()=>{if(!cleared){cleared=true;scheduled()}}};
}
test('初回キャッシュだけの場合は1回再購読し、古い購読の通知を破棄する',()=>{
 const s=setup(),first=s.listeners[0];
 first.rows(['cache'],true);
 s.fire();assert.equal(first.closed,1);assert.equal(s.listeners.length,2);
 first.rows(['stale'],false);first.error('stale error');
 s.listeners[1].rows(['fresh'],false);
 s.fire();assert.equal(s.listeners.length,2);
 assert.deepEqual(s.events,[['rows',['cache'],true],['rows',['fresh'],false]]);
 s.stop();assert.equal(s.listeners[1].closed,1);
 s.listeners[1].rows(['after stop'],false);assert.equal(s.events.length,2);
});
test('初回サーバー応答後は再購読せず、後続の通常の同期を受け取る',()=>{
 const s=setup();s.listeners[0].rows(['server'],false);s.fire();
 s.listeners[0].rows(['next'],true);
 assert.equal(s.listeners.length,1);assert.equal(s.events.length,2);s.stop();
});
test('権限エラー、オフライン、アンマウント時は再購読しない',()=>{
 const error=setup();error.listeners[0].error('permission-denied');error.fire();
 assert.deepEqual(error.events,[['error','permission-denied']]);assert.equal(error.listeners.length,1);error.stop();
 const offline=setup(false);offline.fire();assert.equal(offline.listeners.length,1);offline.stop();
 const stopped=setup();stopped.stop();stopped.fire();assert.equal(stopped.listeners.length,1);
});
