import {test} from 'node:test';
import assert from 'node:assert/strict';
import {encodeEvent,decodeEvent} from '../src/event-storage-contract.js';

const baseEvent=()=>({
 id:'ev-1',
 name:'架空イベント',
 budgetGoal:10000,
 anchors:[{id:'date',name:'実施日',day:'2026-05-01',confirmed:true}],
 tasks:[{id:'t-1',name:'準備',anchorId:'date',offsetDays:-7,completed:false}],
 costs:[{id:'c-1',eventId:'ev-1',name:'会場費',included:true,budget:5000,quote:null,contract:null}]
});

test('id・name形式不正、budgetGoal境界外、未知キー、配列不正・101件・重複idで例外になる',()=>{
 assert.throws(()=>encodeEvent({...baseEvent(),id:'ev 1'}));
 assert.throws(()=>encodeEvent({...baseEvent(),name:' 架空'}));
 assert.throws(()=>encodeEvent({...baseEvent(),name:'あ'.repeat(81)}));
 assert.throws(()=>encodeEvent({...baseEvent(),budgetGoal:-1}));
 assert.throws(()=>encodeEvent({...baseEvent(),budgetGoal:10.5}));
 assert.throws(()=>encodeEvent({...baseEvent(),budgetGoal:100000001}));
 assert.throws(()=>encodeEvent({...baseEvent(),unknown:1}));
 assert.throws(()=>encodeEvent({...baseEvent(),tasks:{}}));
 const manyTasks=Array.from({length:101},(_,i)=>({id:`t-${i}`,name:`作業${i}`,anchorId:'',offsetDays:null,completed:false}));
 assert.throws(()=>encodeEvent({...baseEvent(),tasks:manyTasks}));
 assert.throws(()=>encodeEvent({...baseEvent(),tasks:[{id:'t-1',name:'A',anchorId:'',offsetDays:null,completed:false},{id:'t-1',name:'B',anchorId:'',offsetDays:null,completed:false}]}));
});

test('anchorのconfirmed=trueでday空・confirmed非boolean、taskの境界違反で例外になる',()=>{
 assert.throws(()=>encodeEvent({...baseEvent(),anchors:[{id:'date',name:'実施日',day:'',confirmed:true}]}));
 assert.throws(()=>encodeEvent({...baseEvent(),anchors:[{id:'date',name:'実施日',day:'2026-05-01',confirmed:'yes'}]}));
 assert.throws(()=>encodeEvent({...baseEvent(),tasks:[{id:'t-1',name:'作業',anchorId:'missing',offsetDays:0,completed:false}]}));
 assert.throws(()=>encodeEvent({...baseEvent(),tasks:[{id:'t-1',name:'作業',anchorId:'date',offsetDays:3651,completed:false}]}));
 assert.throws(()=>encodeEvent({...baseEvent(),tasks:[{id:'t-1',name:'作業',anchorId:'date',offsetDays:-3651,completed:false}]}));
 assert.throws(()=>encodeEvent({...baseEvent(),tasks:[{id:'t-1',name:'作業',anchorId:'',offsetDays:null,completed:true,excluded:true}]}));
 assert.throws(()=>encodeEvent({...baseEvent(),tasks:[{id:'t-1',name:'作業',anchorId:'',offsetDays:null,completed:false,completedDue:'2026-05-01'}]}));
 assert.throws(()=>encodeEvent({...baseEvent(),tasks:[{id:'t-1',name:'作業',anchorId:'',offsetDays:null,completed:false,manualDue:'2026-02-30'}]}));
});

test('costのeventId不一致・included非boolean・undecidedと金額共存・reference逆転・負数で例外になる',()=>{
 assert.throws(()=>encodeEvent({...baseEvent(),costs:[{id:'c-1',eventId:'ev-2',name:'費',included:true,budget:null,quote:null,contract:null}]}));
 assert.throws(()=>encodeEvent({...baseEvent(),costs:[{id:'c-1',eventId:'ev-1',name:'費',included:'true',budget:null,quote:null,contract:null}]}));
 assert.throws(()=>encodeEvent({...baseEvent(),costs:[{id:'c-1',eventId:'ev-1',name:'費',included:true,undecided:true,budget:100,quote:null,contract:null}]}));
 assert.throws(()=>encodeEvent({...baseEvent(),costs:[{id:'c-1',eventId:'ev-1',name:'費',included:true,budget:null,quote:null,contract:null,referenceLow:500,referenceHigh:400}]}));
 assert.throws(()=>encodeEvent({...baseEvent(),costs:[{id:'c-1',eventId:'ev-1',name:'費',included:true,budget:-1,quote:null,contract:null}]}));
});

test('decodeのid不一致・非文字列・不正JSONで例外になり、正常系は往復できる',()=>{
 const ev=baseEvent();
 const json=encodeEvent(ev);
 assert.deepEqual(decodeEvent('ev-1',json),ev);
 assert.throws(()=>decodeEvent('ev-other',json));
 assert.throws(()=>decodeEvent('ev-1',null));
 assert.throws(()=>decodeEvent('ev-1','{broken'));
});
