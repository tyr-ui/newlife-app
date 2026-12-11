import {test} from 'node:test';
import assert from 'node:assert/strict';
import {recordKey} from '../src/model.js';
import {projectEventLinks} from '../src/event-record-links.js';
const row=(kind,data,deleted=false)=>({kind,key:recordKey(kind,data.id),data,deleted});
const task=row('tasks',{id:'t',title:'架空手続き',status:'未着手',completed:false,due:'2027-01-10'});
const item=row('items',{id:'i',name:'架空購入品',purchasePlanned:true,status:'検討中',estimatedPrice:30000,actualPrice:null});
const events=[{id:'e'},{id:'other'}];
const links=events.flatMap(({id:eventId})=>[{eventId,kind:'tasks',recordId:'t'},{eventId,kind:'items',recordId:'i'}]);
const primary=new Map([[item.key,'e']]);
const project=(event,rows=[task,item],refs=links,owners=primary,visible=events)=>projectEventLinks(event,refs,rows,{},owners,visible);
test('two references use one task and one allocation without modifying original records',()=>{
 const records=[task,item],before=JSON.stringify(records);
 const a=project('e',records),b=project('other',records);
 assert.equal(a.tasks[0].due,'2027-01-10');
 assert.deepEqual(a.tasks,b.tasks);
 assert.equal(a.uniquePending,1);assert.equal(b.uniquePending,1);
 assert.equal(a.forecast+b.forecast,30000);
 assert.equal(a.costs[0].allocation,'here');assert.equal(b.costs[0].allocation,'elsewhere');
 const edited=[{...task,data:{...task.data,completed:true}},{...item,data:{...item.data,actualPrice:4500}}];
 assert.equal(project('e',edited).forecast,4500);
 assert.equal(project('other',edited).tasks[0].completed,true);
 assert.equal(project('e',edited).uniquePending,0);
 assert.equal(project('e',edited).paid,null);
 assert.equal(JSON.stringify(records),before);
});
test('duplicate pairs rejected, removing primary requires explicit selection, no automatic reassignment',()=>{
 assert.throws(()=>project('e',[task,item],[...links,links[1]]));
 const refs=links.filter(l=>!(l.eventId==='e'&&l.kind==='items'));
 const review=project('other',[task,item],refs);
 assert.equal(review.forecast,0);assert.equal(review.unassigned,1);assert.equal(review.complete,false);
 assert.equal(project('other',[task,item],refs,new Map([[item.key,'other']])).forecast,30000);
 const missing=project('e',[task]);assert.equal(missing.complete,false);assert.equal(missing.unavailable[0].reason,'missing');
 const deleted=project('e',[task,{...item,deleted:true}]);assert.equal(deleted.unavailable[0].reason,'deleted');
 const excluded=project('e',[task,{...item,data:{...item.data,purchasePlanned:false}}]);assert.equal(excluded.forecast,0);assert.equal(excluded.costs[0].included,false);
 assert.throws(()=>project('e',[task,item,item]));
});
test('hidden event never reveals its identity; unauthorized links must be removed before projection',()=>{
 const visible=[{id:'other'}],view=project('other',[task,item],links,primary,visible);
 assert.equal(view.costs[0].primaryEventId,null);assert.equal(view.unassigned,1);
 assert.equal(view.forecast,0);
 const privateTask=row('tasks',{id:'private',title:'private'});
 const authorized=[task,item];
 assert.deepEqual(project('other',authorized),project('other',[task,item,privateTask].filter(r=>r.key!==privateTask.key)));
});


test('参照手続きの完了は正本の完了判定と一致する',()=>{
 const inconsistent={...task,data:{...task.data,status:'完了',completed:false}};
 assert.equal(project('e',[inconsistent,item]).tasks[0].completed,false);
 assert.equal(project('other',[inconsistent,item]).uniquePending,1);
});
