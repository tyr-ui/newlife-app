import {test} from 'node:test';
import assert from 'node:assert/strict';
import {summarizeEventBudget} from '../src/event-budget.js';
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
