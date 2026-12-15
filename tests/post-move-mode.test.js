import assert from 'node:assert/strict';
import {test} from 'node:test';
import {moveInTransition,remainingMoveInBudget} from '../src/post-move-mode.js';

test('入居後の提案は確定日の翌日以降だけ、日付やモードの変更はしない',()=>{
 const meta={moveInDate:'2028-02-29',moveInConfirmed:true};
 const original=JSON.stringify(meta);
 for(const today of ['2028-02-28','2028-02-29','2027-02-29','']){
  assert.equal(moveInTransition({meta,today}).showProposal,false);
 }
 assert.deepEqual(moveInTransition({meta,today:'2028-03-01'}),{eligible:true,showProposal:true,needsDateReview:false,invalidMode:false});
 assert.equal(moveInTransition({meta:{...meta,moveInConfirmed:false},today:'2028-03-01'}).showProposal,false);
 assert.equal(moveInTransition({meta:{...meta,moveInConfirmed:'true'},today:'2028-03-01'}).showProposal,false);
 assert.equal(JSON.stringify(meta),original);
});
test('保留は同じ入居日だけ、新しい確定日・別端末では再提案できる',()=>{
 const meta={moveInDate:'2028-02-29',moveInConfirmed:true},today='2028-03-03';
 assert.equal(moveInTransition({meta,today,deferredForDate:'2028-02-29'}).showProposal,false);
 assert.equal(moveInTransition({meta,today,deferredForDate:'2028-02-28'}).showProposal,true);
 assert.equal(moveInTransition({meta,today}).showProposal,true);
 assert.equal(moveInTransition({meta:{...meta,moveInDate:'2028-03-02'},today,deferredForDate:'2028-02-29'}).showProposal,true);
});
test('日常モードで日付を変更・未確定化しても自動復帰せず再確認だけ求める',()=>{
 const meta={moveInDate:'2028-02-29',moveInConfirmed:true},today='2028-03-03',mode='daily',switchedForDate='2028-02-29';
 assert.deepEqual(moveInTransition({meta,today,mode,switchedForDate}),{eligible:true,showProposal:false,needsDateReview:false,invalidMode:false});
 for(const next of [{...meta,moveInDate:'2028-04-01'},{...meta,moveInConfirmed:false},{...meta,moveInDate:''}]){
  const result=moveInTransition({meta:next,today,mode,switchedForDate});
  assert.equal(result.showProposal,false);
  assert.equal(result.needsDateReview,true);
 }
 assert.equal(moveInTransition({meta,today,mode:'broken'}).invalidMode,true);
 assert.equal(moveInTransition({meta,today,mode:'broken'}).showProposal,false);
});
test('残り見込みは購入対象の未実額の仮予算、未入力と確定0円を区別する',()=>{
 const row=(data,extra={})=>({kind:'items',data:{status:'検討中',...data},...extra});
 const rows=[
  row({estimatedPrice:8000,actualPrice:7000}),
  row({estimatedPrice:5000,status:'注文済み',actualPrice:0}),
  row({estimatedPrice:0}),
  row({estimatedPrice:null}),
  row({estimatedPrice:9000,status:'見送り'}),
  row({estimatedPrice:8000,owned:true}),
  row({estimatedPrice:4000},{deleted:true}),
  row({estimatedPrice:3000,purchasePlanned:false}),
  row({estimatedPrice:2000,actualPrice:0,actualPriceRecorded:true}),
  row({estimatedPrice:9000},{kind:'tasks'}),
 ];
 assert.deepEqual(remainingMoveInBudget(rows),{actual:7000,knownRemaining:5000,missingEstimateCount:1});
 assert.deepEqual(remainingMoveInBudget([row({estimatedPrice:null})]),{actual:0,knownRemaining:null,missingEstimateCount:1});
 assert.deepEqual(remainingMoveInBudget([row({estimatedPrice:0}),row({estimatedPrice:null})]),{actual:0,knownRemaining:0,missingEstimateCount:1});
 assert.deepEqual(remainingMoveInBudget([]),{actual:0,knownRemaining:0,missingEstimateCount:0});
});
