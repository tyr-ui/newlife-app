import {test} from 'node:test';
import assert from 'node:assert/strict';
import {makeReviewEvent,appendReviewTask,appendReviewCost} from '../src/event-review-records.js';

test('名称空・空白のみ・81文字、id空・非文字列、100件上限で例外になる',()=>{
 assert.throws(()=>makeReviewEvent([],'e1',''));
 assert.throws(()=>makeReviewEvent([],'e1','   '));
 assert.throws(()=>makeReviewEvent([],'e1','あ'.repeat(81)));
 assert.throws(()=>makeReviewEvent([],'', '架空'));
 assert.throws(()=>makeReviewEvent([],123,'架空'));
 const full=Array.from({length:100},(_,i)=>makeReviewEvent([],`e-${i}`,`予定${i}`));
 assert.throws(()=>makeReviewEvent(full,'e-100','予定100'));
});

test('全角半角や連続空白を正規化した名称重複は例外になる',()=>{
 const e=makeReviewEvent([],'e1','ＡＢＣ　テスト');
 assert.throws(()=>makeReviewEvent([e],'e2','abc テスト'));
});

test('manual期限の不正日付、relative期限の境界外・存在しないanchorId・種類不正で例外、±3650と0は通過する',()=>{
 const e=makeReviewEvent([],'e1','架空イベント');
 assert.throws(()=>appendReviewTask(e,'t1','作業',{deadline:'manual',day:'2026-02-30'}));
 assert.throws(()=>appendReviewTask(e,'t1','作業',{deadline:'relative',anchorId:'date',offset:''}));
 assert.throws(()=>appendReviewTask(e,'t1','作業',{deadline:'relative',anchorId:'date',offset:'1.5'}));
 assert.throws(()=>appendReviewTask(e,'t1','作業',{deadline:'relative',anchorId:'date',offset:'3651'}));
 assert.throws(()=>appendReviewTask(e,'t1','作業',{deadline:'relative',anchorId:'date',offset:'-3651'}));
 assert.throws(()=>appendReviewTask(e,'t1','作業',{deadline:'relative',anchorId:'missing',offset:'0'}));
 assert.throws(()=>appendReviewTask(e,'t1','作業',{deadline:'unknown'}));
 const okMax=appendReviewTask(e,'t1','上限',{deadline:'relative',anchorId:'date',offset:'3650'});
 const okMin=appendReviewTask(okMax,'t2','下限',{deadline:'relative',anchorId:'date',offset:'-3650'});
 const okZero=appendReviewTask(okMin,'t3','当日',{deadline:'relative',anchorId:'date',offset:'0'});
 assert.equal(okZero.tasks[0].offsetDays,3650);
 assert.equal(okZero.tasks[1].offsetDays,-3650);
 assert.equal(okZero.tasks[2].offsetDays,0);
});

test('金額knownの境界値・不正値、amountState不正・undecided・blankの挙動を検証する',()=>{
 const e=makeReviewEvent([],'e1','架空イベント');
 assert.throws(()=>appendReviewCost(e,'c1','費用',{amountState:'invalid'}));
 assert.throws(()=>appendReviewCost(e,'c1','費用',{amountState:'known',amountType:'other',amount:'100'}));
 assert.throws(()=>appendReviewCost(e,'c1','費用',{amountState:'known',amountType:'budget',amount:'-1'}));
 assert.throws(()=>appendReviewCost(e,'c1','費用',{amountState:'known',amountType:'budget',amount:'10.5'}));
 assert.throws(()=>appendReviewCost(e,'c1','費用',{amountState:'known',amountType:'budget',amount:'100000001'}));
 assert.throws(()=>appendReviewCost(e,'c1','費用',{amountState:'known',amountType:'budget',amount:''}));
 const c0=appendReviewCost(e,'c0','零円',{amountState:'known',amountType:'budget',amount:'0'});
 const cMax=appendReviewCost(c0,'cMax','上限',{amountState:'known',amountType:'contract',amount:'100000000'});
 const cUnd=appendReviewCost(cMax,'cUnd','未定',{amountState:'undecided'});
 const cBlank=appendReviewCost(cUnd,'cBlank','空欄',{amountState:'blank'});
 assert.equal(cBlank.costs[0].budget,0);
 assert.equal(cBlank.costs[1].contract,100000000);
 assert.equal(cBlank.costs[2].undecided,true);
 assert.equal(Object.hasOwn(cBlank.costs[3],'undecided'),false);
});
