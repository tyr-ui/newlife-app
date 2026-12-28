import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {renderShellWorker} from '../scripts/app-shell-worker.mjs';

const name=n=>'newlife-shell-'+String(n).padStart(16,'0');
const asset=n=>'/assets/chunk-hash'+String(n).padStart(2,'0')+'.js';
const style=n=>'/assets/style-hash'+String(n).padStart(2,'0')+'.css';
const marker='/__newlife-retained-shells-v1';
const response=(body,type='text/html')=>new Response(body,{headers:{'Content-Type':type}});
const shell=n=>['/','/plain.js','/manifest.webmanifest',asset(n),style(n)];
function fixture(){
 const storage=new Map(),deleted=[];
 const state={windows:[],installing:null,waiting:null,failAdd:false,failPut:false,failDelete:false,version:1,claim:0,skip:0};
 const network=path=>{
  const n=state.version;
  if(path==='/')return response('html-'+n);
  if(path==='/plain.js')return response('plain-'+n,'text/javascript');
  if(path==='/manifest.webmanifest')return response('manifest-'+n,'application/json');
  if(path===asset(n))return response('js-'+n,'application/javascript; charset=utf-8');
  if(path===style(n))return response('css-'+n,'text/css');
  return new Response('network missing',{status:404});
 };
 const caches={
  keys:async()=>[...storage.keys()],has:async key=>storage.has(key),
  async open(key){
   if(!storage.has(key))storage.set(key,new Map());
   const items=storage.get(key);
   return {
    addAll:async paths=>{
     if(state.failAdd)throw Error('quota/network');
     const staged=paths.map(path=>[path,network(path)]);
     if(staged.some(([,r])=>!r.ok))throw Error('asset missing');
     for(const [path,r] of staged)items.set(path,r);
    },
    put:async(path,r)=>{if(state.failPut)throw Error('metadata quota');items.set(path,r.clone())},
   };
  },
  match:async(path,{cacheName})=>storage.get(cacheName)?.get(path)?.clone(),
  delete:async key=>{if(state.failDelete)throw Error('cleanup failed');deleted.push(key);return storage.delete(key)},
 };
 function seed(n,managed=false){
  storage.set(name(n),new Map(shell(n).map(path=>{
   const old=state.version;state.version=n;const r=network(path);state.version=old;return [path,r];
  })));
  if(managed)storage.get(name(n)).set(marker,response('[]','application/json'));
 }
 function worker(n){
  const handlers={};
  const self={
   registration:{get installing(){return state.installing},get waiting(){return state.waiting}},
   location:{origin:'https://fixture.invalid'},
   clients:{matchAll:async()=>state.windows.map(id=>({id})),claim:async()=>{state.claim++}},
   skipWaiting:async()=>{state.skip++},
   addEventListener:(kind,handler)=>{handlers[kind]=handler},
  };
  vm.runInNewContext(renderShellWorker(String(n).padStart(16,'0'),shell(n)),{self,caches,URL,Response,fetch:async req=>network(new URL(req.url).pathname)});
  async function dispatch(kind,data={}){
   const waits=[];let result;
   handlers[kind]({...data,waitUntil:p=>waits.push(p),respondWith:p=>{result=p}});
   await Promise.all(waits);
   return result;
  }
  return {
   install:()=>dispatch('install'),
   activate:()=>dispatch('activate'),
   async request(id){const replies=[];await dispatch('message',{source:{id},data:{type:'newlife-activate-update-v1'},ports:[{postMessage:r=>replies.push(r.type)}]});return replies},
   ready:id=>dispatch('message',{source:{id},data:{type:'newlife-shell-ready-v1'},ports:[]}),
   fetch:(path,{mode='cors',id='',method='GET',origin='https://fixture.invalid'}={})=>dispatch('fetch',{request:{url:origin+path,method,mode},resultingClientId:id}),
  };
 }
 return {storage,deleted,state,caches,seed,worker};
}

test('controlled late old window keeps exact old hashes and drafts; new navigation never uses the old HTML',async()=>{
 const f=fixture();f.seed(1);f.state.version=2;const w=f.worker(2);await w.install();
 f.state.windows=['a'];assert.deepEqual(await w.request('a'),['newlife-update-accepted']);
 // A late old window arrives after the authoritative client check.
 f.state.windows=['a','b'];await w.activate();
 assert.equal(f.state.claim,1);
 assert.deepEqual([...f.storage.keys()],[name(1),name(2)]);
 assert.equal(await (await w.fetch(asset(1))).text(),'js-1');
 assert.equal(await (await w.fetch(style(1))).text(),'css-1');
 assert.equal(await (await w.fetch('/plain.js')).text(),'plain-2');
 assert.equal(await (await w.fetch('/manifest.webmanifest')).text(),'manifest-2');
 assert.equal(await (await w.fetch('/',{mode:'navigate',id:'a2'})).text(),'html-2');
 assert.equal(await w.fetch('/',{mode:'cors'}),undefined);
 assert.equal(await w.fetch(asset(1)+'?old=1'),undefined);
 assert.equal(await w.fetch(asset(1),{mode:'navigate'}),undefined);
 assert.equal(await w.fetch(asset(1),{method:'POST'}),undefined);
 assert.equal(await w.fetch(asset(1),{origin:'https://elsewhere.invalid'}),undefined);
 f.storage.get(name(1)).set(asset(8),response('rewritten old html'));
 assert.equal((await w.fetch(asset(8))).status,404);
 f.storage.get(name(1)).set('/assets/plain.js',response('plain','text/javascript'));
 assert.equal(await w.fetch('/assets/plain.js'),undefined);
 f.state.windows=['a2','b'];await w.ready('b');await w.ready('a2');
 assert.equal(f.storage.has(name(1)),true);
 f.state.windows=['a2'];await w.ready('a2');
 assert.equal(f.storage.has(name(1)),false);
 assert.equal((await w.fetch(asset(1))).status,404);
});

test('an oldest late document can continue using hashes across more than one retained version',async()=>{
 const f=fixture();f.seed(1);f.seed(2,true);f.state.version=3;const w=f.worker(3);await w.install();
 f.state.windows=['oldest'];
 await w.activate();
 assert.equal(await (await w.fetch(asset(1))).text(),'js-1');
 assert.equal(await (await w.fetch(asset(2))).text(),'js-2');
 assert.equal(await (await w.fetch(style(1))).text(),'css-1');
 assert.equal(await (await w.fetch('/',{mode:'navigate',id:'newest'})).text(),'html-3');
 f.state.windows=['oldest','newest'];await w.ready('newest');
 assert.equal(f.storage.size,3);
 f.state.windows=['newest'];await w.ready('newest');
 assert.deepEqual([...f.storage.keys()],[name(3)]);
});

test('retained shells never block install or explicit update; oldest shells are evicted to make room',async()=>{
 const f=fixture();f.seed(1);f.seed(2,true);f.seed(3,true);
 f.storage.set('other-cache',new Map());
 f.state.version=4;const w=f.worker(4);await w.install();
 f.state.windows=['a'];
 // Explicit update is accepted even at capacity (previously refused, which
 // left devices that missed releases stuck on the old shell).
 assert.deepEqual(await w.request('a'),['newlife-update-accepted']);
 assert.equal(f.state.skip,1);
 // A later release still installs at capacity, evicting the oldest shell
 // while keeping the newest previously-activated one.
 f.state.version=5;await f.worker(5).install();
 assert.equal(f.storage.has(name(5)),true);
 assert.equal(f.storage.has(name(1)),false);
 assert.equal(f.storage.has(name(3)),true);
 assert.equal(f.storage.has('other-cache'),true);
 // Closing all clients lets the candidate activate and clean up.
 f.state.version=4;f.state.windows=[];await w.activate();
 assert.deepEqual([...f.storage.keys()].sort(),[name(4),'other-cache'].sort());
});

test('cleanup rejects unknown or restarted clients and defers pending installs; later candidate cache not in snapshot remains',async()=>{
 const f=fixture();f.seed(1);f.state.version=2;const w=f.worker(2);await w.install();
 f.state.windows=['old'];await w.activate();
 await w.ready('old');assert.equal(f.storage.has(name(1)),true);
 const restarted=f.worker(2);await restarted.ready('old');
 assert.equal(f.storage.has(name(1)),true);
 await restarted.fetch('/',{mode:'navigate',id:'fresh'});
 f.state.windows=['fresh'];f.state.version=3;await f.worker(3).install();
 f.state.waiting={};await restarted.ready('fresh');
 assert.deepEqual([...f.storage.keys()],[name(1),name(2),name(3)]);
 f.state.waiting=null;await restarted.ready('fresh');
 assert.deepEqual([...f.storage.keys()],[name(2),name(3)]);
});

test('failed candidate, metadata or cleanup: no destructive recovery and active old hashes remain',async()=>{
 const f=fixture();f.seed(1);f.state.version=2;const w=f.worker(2);
 f.state.failAdd=true;await assert.rejects(w.install(),/quota\/network/);
 assert.deepEqual([...f.storage.keys()],[name(1)]);
 f.state.failAdd=false;await w.install();
 f.state.failAdd=true;await assert.rejects(w.install(),/quota\/network/); // existing cache must remain
 assert.equal(f.storage.has(name(2)),true);
 f.state.failAdd=false;f.state.failPut=true;f.state.windows=['old'];await w.activate();
 assert.equal(f.state.claim,1);assert.equal(await (await w.fetch(asset(1))).text(),'js-1');
 f.state.failPut=false;f.state.failDelete=true;await w.activate();
 await w.fetch('/',{mode:'navigate',id:'new'});f.state.windows=['new'];await w.ready('new');
 assert.equal(f.storage.has(name(1)),true);
 f.state.failDelete=false;await w.ready('new');
 assert.equal(f.storage.has(name(1)),false);
});

test('one legacy migration at capacity never deletes old shells during the new install',async()=>{
 const f=fixture();for(let n=1;n<=4;n++)f.seed(n);
 f.state.version=5;const w=f.worker(5);await w.install();
 f.state.windows=['a'];assert.deepEqual(await w.request('a'),['newlife-update-accepted']);
 f.state.windows=['a','late'];await w.activate();
 assert.equal(f.storage.size,5);assert.equal(f.deleted.length,0);
 assert.equal(await (await w.fetch(asset(1))).text(),'js-1');
});

test('push always shows a notification and click focuses or opens the app',async()=>{
 const handlers={},shown=[],opened=[];let focused=0,closed=0;
 const self={
  registration:{installing:null,waiting:null,showNotification:async(title,options)=>shown.push({title,options})},
  location:{origin:'https://fixture.invalid'},
  clients:{matchAll:async()=>[{id:'a',url:'https://fixture.invalid/',focus:async()=>{focused++}}],claim:async()=>{},openWindow:async url=>opened.push(url)},
  skipWaiting:async()=>{},
  addEventListener:(kind,handler)=>{handlers[kind]=handler},
 };
 vm.runInNewContext(renderShellWorker('0'.repeat(16),shell(1)),{self,caches:{keys:async()=>[]},URL,Response,fetch:async()=>new Response('x')});
 const waits=[];
 handlers.push({data:{json:()=>({notification:{title:'今日のToDo',body:'架空の用事'},data:{url:'/',tag:'todo-x'}})},waitUntil:p=>waits.push(p)});
 await Promise.all(waits);
 assert.equal(shown.length,1);
 assert.equal(shown[0].title,'今日のToDo');
 assert.equal(shown[0].options.body,'架空の用事');
 // Unknown payloads still display (iOS revokes permission otherwise).
 const waits2=[];
 handlers.push({data:{json:()=>{throw Error('bad')}},waitUntil:p=>waits2.push(p)});
 await Promise.all(waits2);
 assert.equal(shown.length,2);
 const waits3=[];
 handlers.notificationclick({notification:{close:()=>{closed++},data:{url:'/'}},waitUntil:p=>waits3.push(p)});
 await Promise.all(waits3);
 assert.equal(closed,1);assert.equal(focused,1);assert.deepEqual(opened,[]);
});
