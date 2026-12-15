import assert from 'node:assert/strict';
import {test} from 'node:test';
import {readLivingPreference,writeLivingPreference} from '../src/living-layout-preference.js';
const entries=[{id:'a',name:'A'},{id:'b',name:'B'},{id:'c',name:'C'}];
function storage(){const values=new Map();return {getItem:k=>values.get(k)??null,setItem:(k,v)=>values.set(k,v)}}
test('暮らしの通常用設定は本人の端末でのみ有効、全非表示と従来表示への復帰を保持する',()=>{
 const device=storage(),other=storage(),defaults={enabled:false,order:['a','b','c'],visible:['a','b','c']};
 device.setItem('newlife-portal-layout-v1:one','existing');device.setItem('newlife-review-living-layout-v1','demo');device.setItem('newlife-live-nav-v1:one','nav');
 assert.deepEqual(readLivingPreference('one',entries,device),defaults);
 const custom={enabled:true,order:['c','a','c','unknown'],visible:[]};
 assert.equal(writeLivingPreference('one',custom,entries,device),true);
 assert.deepEqual(readLivingPreference('one',entries,device),{enabled:true,order:['c','a','b'],visible:[]});
 assert.deepEqual(readLivingPreference('two',entries,device),defaults);
 assert.deepEqual(readLivingPreference('one',entries,other),defaults);
 assert.equal(writeLivingPreference('one',{...custom,enabled:false},entries,device),true);
 assert.deepEqual(readLivingPreference('one',entries,device),{enabled:false,order:['c','a','b'],visible:[]});
 assert.equal(device.getItem('newlife-portal-layout-v1:one'),'existing');assert.equal(device.getItem('newlife-review-living-layout-v1'),'demo');assert.equal(device.getItem('newlife-live-nav-v1:one'),'nav');
});
test('未登録の項目・重複・破損・保存失敗では架空表示や暗黙の有効化をしない',()=>{
 const device=storage(),defaults=readLivingPreference('one',entries,device);
 device.setItem('newlife-living-layout-v1:one','{"enabled":true,"order":[]}');
 assert.deepEqual(readLivingPreference('one',entries,device),defaults);
 assert.equal(writeLivingPreference('',defaults,entries,device),false);
 assert.equal(writeLivingPreference('one',{enabled:'true'},entries,device),false);
 const blocked={getItem(){throw Error('blocked')},setItem(){throw Error('blocked')}};
 assert.deepEqual(readLivingPreference('one',entries,blocked),defaults);
 assert.equal(writeLivingPreference('one',{...defaults,enabled:true},entries,blocked),false);
 assert.equal(writeLivingPreference('one',{...defaults,enabled:true},entries,{getItem:()=>null,setItem:()=>{}}),false);
});

test('コンパクトホームの未保存設定だけ準備中を初期非表示にし、明示設定と従来表示を保護する',()=>{
 const device=storage(),categories=[...entries,{id:'future',name:'準備中',planned:'試作'}],options={activeDefaults:true};
 const defaults={enabled:true,order:['a','b','c','future'],visible:['a','b','c']};
 assert.deepEqual(readLivingPreference('one',categories,device,options),defaults);
 assert.equal(device.getItem('newlife-living-layout-v1:one'),null);
 assert.equal(readLivingPreference('one',categories,device).enabled,false);
 const explicit={enabled:true,order:['future','a','b','c'],visible:['future','a']};
 assert.equal(writeLivingPreference('one',explicit,categories,device),true);
 assert.deepEqual(readLivingPreference('one',categories,device,options),explicit);
 assert.equal(writeLivingPreference('one',{...explicit,enabled:false},categories,device),true);
 assert.deepEqual(readLivingPreference('one',categories,device,options),{...explicit,enabled:false});
 assert.deepEqual(readLivingPreference('two',categories,device,options),defaults);
 device.setItem('newlife-living-layout-v1:two','broken');
 assert.equal(readLivingPreference('two',categories,device,options).enabled,false);
 assert.equal(readLivingPreference('two',categories,{getItem(){throw Error('blocked')}},options).enabled,false);
});
