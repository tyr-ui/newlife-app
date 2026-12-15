import {test} from 'node:test';
import assert from 'node:assert/strict';
import {actionPeriodMatches,actionEntries,dailyActionCounts} from '../src/todo-period.js';

const entries=['overdue','today','soon','later','unset'].flatMap((group,i)=>[
 {group,row:{kind:'tasks',key:'task'+i}},
 {group,row:{kind:'chores',key:'chore'+i}}
]);
test('日常ホームとToDo一覧は同じ期間判定を使い、家事を混ぜない',()=>{
 const snapshot=JSON.stringify(entries),todo=actionEntries(entries,true);
 assert.equal(actionEntries(entries,false),entries);
 assert.equal(todo.length,5);
 assert.ok(todo.every(e=>e.row.kind!=='chores'));
 const counts=dailyActionCounts(todo);
 assert.deepEqual(counts,{all:5,'due-now':2,future:2,unset:1});
 for(const period of Object.keys(counts))assert.equal(todo.filter(e=>actionPeriodMatches(e,period)).length,counts[period]);
 assert.equal(counts.all,counts['due-now']+counts.future+counts.unset);
 assert.equal(JSON.stringify(entries),snapshot);
 assert.deepEqual(dailyActionCounts([]),{all:0,'due-now':0,future:0,unset:0});
});
test('従来の期限フィルタと7日以内の意味を変えない',()=>{
 const expected={all:10,overdue:2,today:2,soon:6,upcoming:2,later:2,unset:2,'due-now':4,future:4};
 for(const [period,count] of Object.entries(expected))assert.equal(entries.filter(e=>actionPeriodMatches(e,period)).length,count);
 assert.equal(entries.filter(e=>actionPeriodMatches(e,'unknown')).length,0);
});
