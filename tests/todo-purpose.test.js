import {test} from 'node:test';
import assert from 'node:assert/strict';
import {todoPurposeView} from '../src/todo-purpose.js';
import {feedbackMarker} from '../src/offers.js';

const entry=(kind,id,group,data={},extra={})=>({row:{kind,key:kind+'~'+id,data:{id,...data}},group,...extra});
const purposes=[{id:'move-1',name:'架空の引っ越し'},{id:'daily',name:'日常'}];
const rows=[
 entry('tasks','a','overdue',{stage:'ライフライン',due:'2027-01-01'}),
 entry('measurements','b','unset',{area:'玄関',answer:'90',unit:'cm'}),
 entry('questions','c','later',{to:'窓口'}),
 entry('tasks','d','today',{dailyTask:true}),
 entry('tasks','e','soon',{stage:'引っ越し'}),
 entry('chores','f','today',{active:true}),
 entry('questions','g','unset',{to:feedbackMarker}),
 entry('delivery','h','soon'),
 entry('network','i','unset'),
 entry('tasks','j','overdue',{completed:true},{done:true}),
];
const links=new Map([['tasks~a','move-1'],['measurements~b','move-1'],['questions~c','removed'],['tasks~d','daily']]);

test('家事・旧種別・改善要望・完了を混ぜず内訳が合計に一致する',()=>{
 const v=todoPurposeView(rows,purposes,links);
 assert.deepEqual(v.counts,{total:5,dueNow:2,future:2,unset:1});
 assert.equal(v.unclassified,2);
 assert.deepEqual(v.unknownAssignments,['questions~c']);
 assert.deepEqual(todoPurposeView(rows,purposes,links,{period:'future'}).entries.map(e=>e.row.key),['questions~c','tasks~e']);
 assert.equal(todoPurposeView(rows.slice(0,5),purposes,links).counts.total,5);
});
test('目的・小分類の絞り込み、未分類、改名と既存データ保持',()=>{
 const snapshot=JSON.stringify(rows);
 const v=todoPurposeView(rows,purposes,links,{purposeId:'move-1'});
 assert.equal(v.counts.total,2);
 assert.equal(todoPurposeView(rows,purposes,links,{purposeId:'move-1',classification:'measurements'}).entries[0].row.data.answer,'90');
 assert.equal(todoPurposeView(rows,purposes,links,{purposeId:null}).entries.length,2);
 assert.equal(todoPurposeView(rows,[{id:'move-1',name:'改名済み'},purposes[1]],links,{purposeId:'move-1'}).entries[0].purposeName,'改名済み');
 assert.equal(JSON.stringify(rows),snapshot);
 assert.equal(links.size,4);
 assert.equal(todoPurposeView(rows,purposes,links,{purposeId:'missing'}).counts.total,0);
 assert.throws(()=>todoPurposeView([...rows,rows[0]],purposes,links));
 assert.throws(()=>todoPurposeView(rows,[...purposes,purposes[0]],links));
});
