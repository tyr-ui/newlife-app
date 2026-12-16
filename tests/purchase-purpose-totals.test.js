import assert from 'node:assert/strict';
import {test} from 'node:test';
import {purchasePurposeTotals} from '../src/purchase-purpose-totals.js';
import {budget,recordKey,missingEstimateCount} from '../src/model.js';
const item=(id,data={},deleted=false)=>({kind:'items',key:recordKey('items',id),data:{id,name:id,purchasePlanned:true,status:'検討中',...data},deleted});
const purposes=[{id:'move',name:'引っ越し'},{id:'wedding',name:'結婚'},{id:'daily',name:'日常'}];
test('目的別の主計上先は一つ、未分類を含め既存の予算合計と一致する',()=>{
 const rows=[item('a',{estimatedPrice:1000}),item('b',{estimatedPrice:900,actualPrice:700}),item('c',{actualPrice:0,actualPriceRecorded:true}),item('d'),item('e',{estimatedPrice:200}),item('wish',{purchasePlanned:false,wishCandidate:true,estimatedPrice:500}),item('deleted',{estimatedPrice:900},true)];
 const primary=new Map([['items~a','move'],['items~b','wedding'],['items~c','wedding'],['items~d','unknown'],['items~wish','move']]);
 const old=structuredClone(rows),links=[...primary];
 const result=purchasePurposeTotals(rows,purposes,primary);
 assert.deepEqual(result.total,{count:5,...budget(rows.filter(r=>!r.deleted).map(r=>r.data)),missingEstimate:missingEstimateCount(rows.filter(r=>!r.deleted).map(r=>r.data))});
 assert.equal(result.total.actual,700);assert.equal(result.total.pending,1200);
 assert.equal(result.total.missingEstimate,1);
 assert.deepEqual(result.groups.map(g=>[g.id,g.count,g.actual,g.pending,g.missingEstimate]),[['move',1,0,1000,0],['wedding',2,700,0,0],['daily',0,0,0,0],[null,2,0,200,1]]);
 for(const field of ['count','initial','actual','pending','missingActual','missingEstimate'])assert.equal(result.groups.reduce((sum,g)=>sum+g[field],0),result.total[field]);
 assert.deepEqual(result.unknownAssignments,['items~d']);
 assert.deepEqual(rows,old);assert.deepEqual([...primary],links);
});
test('見送り・購入対象外・削除済みは除外し、金額未入力をゼロと混同しない',()=>{
 const rows=[item('skip',{status:'見送り',estimatedPrice:300}),item('owned',{owned:true,purchasePlanned:false,actualPrice:500}),item('zero',{estimatedPrice:0}),item('blank',{estimatedPrice:''}),item('deleted',{estimatedPrice:90},true)];
 const result=purchasePurposeTotals(rows,purposes);
 assert.equal(result.total.count,2);assert.equal(result.total.pending,0);assert.equal(result.total.missingEstimate,1);
 assert.equal(result.groups.at(-1).count,2);
});
test('重複IDと不整合参照を拒否し、家計簿などの非品目を集計しない',()=>{
 assert.throws(()=>purchasePurposeTotals([item('a'),item('a')],purposes));
 assert.throws(()=>purchasePurposeTotals([{...item('a'),key:'wrong'}],purposes));
 assert.throws(()=>purchasePurposeTotals([], [...purposes,purposes[0]]));
 assert.equal(purchasePurposeTotals([{kind:'guides',data:{actualPrice:900}}],purposes).total.count,0);
});
