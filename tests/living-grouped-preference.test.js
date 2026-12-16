import assert from 'node:assert/strict';
import {test} from 'node:test';
import {projectGroupedLivingPreference as project,readGroupedLivingState as read,writeGroupedLivingState as write} from '../src/living-grouped-preference.js';
const entries=ids=>ids.map(id=>({id,name:id}));
const old=entries(['housing','goods','finance','wedding','family','floorplan','wishlist','budget','contracts']);
const grouped=entries(['housing','goods','finance','life-events','contracts','memo']);
test('統合前の明示表示を保護し最初の構成要素の位置を採用する',()=>{
 const saved={enabled:true,order:['wishlist','finance','family','floorplan','goods','housing','wedding','budget','contracts'],visible:['wishlist','family','floorplan']};
 const original=structuredClone(saved);
 assert.deepEqual(project(saved,old,grouped),{enabled:true,order:['goods','finance','life-events','housing','contracts','memo'],visible:['goods','life-events','housing']});
 assert.deepEqual(saved,original);
});
test('全非表示・従来表示・明示非表示・新規項目を勝手に変更しない',()=>{
 for(const enabled of [true,false]){
  assert.deepEqual(project({enabled,order:[],visible:[]},old,grouped),{enabled,order:grouped.map(c=>c.id),visible:[]});
 }
 const value=project({enabled:true,order:[],visible:['finance','contracts']},old,grouped);
 assert.deepEqual(value.visible,['finance','contracts']);
});
test('未設定・破損は既定の従来表示とし未知IDを混入させない',()=>{
 const defaults={enabled:false,order:grouped.map(c=>c.id),visible:grouped.map(c=>c.id)};
 for(const input of [null,{}, {enabled:true,order:[]}])assert.deepEqual(project(input,old,grouped),defaults);
 assert.deepEqual(project({enabled:true,order:['unknown','budget','budget'],visible:['unknown','wedding','family','budget']},old,grouped).visible,['life-events','goods']);
});
test('独立入口が残る構成では元IDを維持する',()=>{
 const partial=entries(['housing','goods','finance','wedding','family','floorplan','wishlist','budget','contracts']);
 // A shortcut may remain independently selectable until its retirement conditions are met.
 const result=project({enabled:true,order:['family','wedding','budget','floorplan'],visible:['family','wedding','budget','floorplan']},old,partial);
 assert.deepEqual(result.visible,['family','wedding','budget','floorplan']);
});

function device(){const data=new Map();let writes=0;return {getItem:k=>data.get(k)??null,setItem:(k,v)=>{writes++;data.set(k,v)},writes:()=>writes}}
test('初回表示は旧設定を投影して新標準にするが保存しない',()=>{
 const local=device(),key='newlife-living-layout-v1:one';
 const legacy=JSON.stringify({enabled:true,order:['family','wishlist'],visible:['family','wishlist']});
 local.setItem(key,legacy);
 const state=read('one',old,grouped,local);
 assert.equal(state.active,true);
 assert.deepEqual(state.preference.visible,['life-events','goods']);
 assert.equal(local.writes(),1);
 assert.equal(local.getItem('newlife-living-grouped-v1:one'),null);
 assert.equal(local.getItem(key),legacy);
});
test('明示有効化・全非表示・従来表示への復帰・再開を別キーで維持する',()=>{
 const local=device(),legacyKey='newlife-living-layout-v1:one',legacy='{"enabled":true,"order":["finance"],"visible":["finance"]}';
 local.setItem(legacyKey,legacy);
 const state={active:true,preference:{enabled:true,order:['goods','housing'],visible:[]}};
 assert.equal(write('one',state,grouped,local),true);
 assert.deepEqual(read('one',old,grouped,local),{active:true,preference:{enabled:true,order:['goods','housing','finance','life-events','contracts','memo'],visible:[]}});
 const saved=read('one',old,grouped,local);
 assert.equal(write('one',{...saved,active:false},grouped,local),true);
 assert.deepEqual(read('one',old,grouped,local),{...saved,active:false});
 assert.equal(write('one',{...read('one',old,grouped,local),active:true},grouped,local),true);
 assert.deepEqual(read('one',old,grouped,local),saved);
 assert.equal(local.getItem(legacyKey),legacy);
 assert.equal(read('two',old,grouped,local).active,true);
 assert.equal(read('one',old,grouped,device()).active,true);
});
test('破損・保存拒否・書込無効では新しい構成を暗黙に選ばない',()=>{
 const local=device();
 local.setItem('newlife-living-layout-v1:one','{"enabled":true,"order":["family"],"visible":["family"]}');
 local.setItem('newlife-living-grouped-v1:one','{"active":true,"preference":{}}');
 assert.deepEqual(read('one',old,grouped,local).preference.visible,['life-events']);
 assert.equal(read('one',old,grouped,local).active,false);
 const blocked={getItem(){throw Error('blocked')},setItem(){throw Error('blocked')}};
 assert.equal(read('one',old,grouped,blocked).active,false);
 const state={...read('one',old,grouped,local),active:true};
 assert.equal(write('one',state,grouped,blocked),false);
 assert.equal(write('one',state,grouped,{getItem:()=>null,setItem:()=>{}}),false);
 assert.equal(write('',state,grouped,local),false);
 assert.equal(write('one',{active:true},grouped,local),false);
});

test('未設定の初回だけ試用の既定表示を使い、旧設定の明示非表示を上書きしない',()=>{
 const local=device(),defaultVisible=['housing','goods'];
 assert.deepEqual(read('one',old,grouped,local,defaultVisible).preference.visible,defaultVisible);
 assert.equal(local.writes(),0);
 local.setItem('newlife-living-layout-v1:one',JSON.stringify({enabled:false,order:['family'],visible:[]}));
 assert.deepEqual(read('one',old,grouped,local,defaultVisible).preference.visible,[]);
 local.setItem('newlife-living-layout-v1:one',JSON.stringify({enabled:true,order:['family'],visible:['family']}));
 assert.deepEqual(read('one',old,grouped,local,defaultVisible).preference.visible,['life-events']);
});


test('欠落だけ新標準とし、明示オフ・空文字・壊れた設定を旧表示にする',()=>{
 const d=device(),key='newlife-living-grouped-v1:one';assert.equal(read('one',old,grouped,d).active,true);assert.equal(d.writes(),0);
 const preference={enabled:true,order:['finance'],visible:[]};assert.equal(write('one',{active:false,preference},grouped,d),true);assert.equal(read('one',old,grouped,d).active,false);assert.deepEqual(read('one',old,grouped,d).preference.visible,[]);
 for(const raw of ['', 'null','{}','broken']){d.setItem(key,raw);assert.equal(read('one',old,grouped,d).active,false);assert.equal(d.getItem(key),raw)}
});
