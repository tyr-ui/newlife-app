import assert from 'node:assert/strict';
import {test} from 'node:test';
import {projectGroupedLivingPreference as project} from '../src/living-grouped-preference.js';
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
