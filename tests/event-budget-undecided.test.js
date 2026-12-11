import {test} from 'node:test';
import assert from 'node:assert/strict';
import {summarizeEventBudget} from '../src/event-budget.js';
import {encodeEvent,decodeEvent} from '../src/event-storage-contract.js';
const event={id:'e',budgetGoal:1000};
const cost=(id,patch={})=>({id,eventId:'e',included:true,budget:null,quote:null,contract:null,...patch});
test('明示未定と未入力と0円と対象外を区別する',()=>{
 const summary=summarizeEventBudget(event,[cost('a'),cost('b',{undecided:true}),cost('c',{budget:0}),cost('d',{included:false,undecided:true})]);
 assert.equal(summary.missingForecast,2);
 assert.equal(summary.undecidedForecast,1);
 assert.equal(summary.counts.forecast,1);
 assert.equal(summary.excluded,1);
 assert.equal(summary.remaining,null);
 assert.equal(summarizeEventBudget(event,[cost('a',{budget:0})]).remaining,1000);
 assert.throws(()=>summarizeEventBudget(event,[cost('a',{budget:0,undecided:true})]));
 assert.throws(()=>summarizeEventBudget(event,[cost('a',{undecided:'true'})]));
});


test('試験保存形式は明示未定と既存形式を往復し、矛盾は対象外でも拒否する',()=>{
 const fixture={...event,name:'架空イベント',anchors:[],tasks:[],costs:[cost('a',{name:'未定の費用',undecided:true}),cost('b',{name:'旧形式の費用',budget:0}),cost('c',{name:'対象外の費用',included:false,undecided:true})]};
 assert.deepEqual(decodeEvent(fixture.id,encodeEvent(fixture)),fixture);
 for(const patch of [{undecided:'true'},{undecided:true,budget:0},{undecided:true,quote:100,included:false}]){
  assert.throws(()=>encodeEvent({...fixture,costs:[{...fixture.costs[0],...patch}]}));
 }
});
