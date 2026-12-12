import test from 'node:test';
import assert from 'node:assert/strict';
import {cleanupPlanChanges,cleanupPlanType} from '../src/cleanup-plan.js';
const a={id:'a',title:'架空の手続き',completed:true,status:'完了',detail:'架空メモ'},b={id:'b',title:'架空の確認',checked:false};
const rows=[{key:'tasks~a',kind:'tasks',data:a,deleted:false,revision:2},{key:'questions~b',kind:'questions',data:b,deleted:false,revision:3}];
const plan={type:cleanupPlanType,version:1,operations:[{kind:'tasks',before:a,after:{...a,completed:false,status:'未着手'},deleted:false,reason:'完了の誤登録'},{kind:'questions',before:b,after:b,deleted:true,reason:'重複'},{kind:'items',before:null,after:{id:'c',name:'架空の品'},deleted:false,reason:'不足'}]};
test('整理計画は変更前の完全一致と新規IDを照合し対象だけ変更する',()=>{
 const snapshot=JSON.stringify(rows),result=cleanupPlanChanges(plan,rows);
 assert.deepEqual(result.changes.map(c=>[c.record.kind,c.record.deleted,c.revision]),[['tasks',false,2],['questions',true,3],['items',false,0]]);
 assert.deepEqual(result.entries.map(e=>e.action),['修正','ゴミ箱','追加']);
 assert.equal(JSON.stringify(rows),snapshot);
 assert.equal(cleanupPlanChanges(plan,[{...rows[0],data:Object.fromEntries(Object.entries(a).reverse())},rows[1]]).changes.length,3);
});
test('整理計画は古いバックアップ・新規ID衝突・削除済みの再追加を全件拒否',()=>{
 for(const invalid of [[{...rows[0],data:{...a,detail:'他端末の追記'}},rows[1]], [rows[0],{...rows[1],deleted:true}], [...rows,{key:'items~c',kind:'items',deleted:true,data:{id:'c',name:'架空の品'},revision:1}]])assert.throws(()=>cleanupPlanChanges(plan,invalid),/全件を中止/);
 assert.throws(()=>cleanupPlanChanges({...plan,operations:[plan.operations[0],plan.operations[0]]},rows));
 assert.throws(()=>cleanupPlanChanges({...plan,operations:[{...plan.operations[1],after:{...b,title:'変更'}}]},rows));
 assert.throws(()=>cleanupPlanChanges({...plan,operations:[{kind:'guides',before:null,after:{id:'x',title:'架空',ledgerFixedCostLink:{version:1,id:'linked'}},reason:'追加',deleted:false}]},rows));
});
