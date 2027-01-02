import assert from 'node:assert/strict';
import {test} from 'node:test';
import {postMoveUiState,beginPostMoveConfirmation,confirmPostMoveWrite} from '../src/post-move-ui-state.js';

const metaRow={revision:7,data:{settings:{moveInDate:'2028-02-29',moveInConfirmed:true,timezone:'Asia/Tokyo'}}};
const current={mode:'daily',switchedForDate:'2028-02-29',revision:1,updatedBy:'A',updatedAt:{toMillis:()=>123456}};
const defaults={uid:'A',metaRow,metaVerified:true,observation:{state:'verified',value:null},today:'2028-03-01',canWrite:true};
const verified=value=>({state:'verified',value});
const changedMeta=(patch,revision=7)=>({...metaRow,revision,data:{settings:{...metaRow.data.settings,...patch}}});

test('UIは確定不在と取得未確認・取得不能・破損を区別し後者の提案や操作を許可しない',()=>{
 const ready=postMoveUiState(defaults);
 assert.equal(ready.mode,'preparing');
 assert.equal(ready.revision,0);
 assert.equal(ready.transition.showProposal,true);
 assert.equal(ready.canSwitch,true);
 for(const patch of [{observation:{state:'unverified'}},{observation:{state:'unavailable'}},{observation:verified(undefined)},
  {observation:verified({...current,updatedAt:null})},{metaVerified:false},{metaRow:null},{uid:''}]){
  assert.deepEqual(Object.keys(postMoveUiState({...defaults,...patch})).sort(),['canDefer','canShowProposal','canSwitch','state']);
  assert.equal(postMoveUiState({...defaults,...patch}).canSwitch,false);
  assert.throws(()=>beginPostMoveConfirmation({...defaults,...patch},'daily'),/確認/);
 }
});
test('一度の提案・本人端末の保留と再表示・共有書込停止は別条件',()=>{
 const eligible=postMoveUiState({...defaults,canWrite:false});
 assert.equal(eligible.canSwitch,false);assert.equal(eligible.canDefer,true);
 const deferred=postMoveUiState({...defaults,canWrite:false,deferredForDate:'2028-02-29'});
 assert.equal(deferred.canDefer,false);assert.equal(deferred.canShowProposal,true);
 assert.equal(postMoveUiState({...defaults,deferredForDate:'2028-02-28'}).canDefer,true);
 for(const patch of [{today:'2028-02-29'},{metaRow:changedMeta({moveInConfirmed:false})}]){
  const result=postMoveUiState({...defaults,...patch});assert.equal(result.canDefer,false);assert.equal(result.canShowProposal,false);
  assert.throws(()=>beginPostMoveConfirmation({...defaults,...patch},'daily'),/翌日/);
 }
});
test('確認は本人・専用revision・設定revision・メタ日付を固定し、明示確定だけが保存要求を生成',()=>{
 const before=JSON.stringify(defaults);
 const pending=beginPostMoveConfirmation(defaults,'daily');
 assert.deepEqual(confirmPostMoveWrite(defaults,pending),{
  request:{uid:'A',expectedRevision:0,expectedMetaRevision:7,target:'daily',confirmed:true,undo:null},
  planned:{mode:'daily',switchedForDate:'2028-02-29',revision:1,updatedBy:'A'},before:null,
 });
 assert.throws(()=>confirmPostMoveWrite(defaults,null),/最新/);
 for(const patch of [{uid:'B'},{metaVerified:false},{canWrite:false},{metaRow:changedMeta({},8)},
  {metaRow:changedMeta({moveInDate:'2028-02-28'})},{metaRow:changedMeta({moveInConfirmed:false})},
  {observation:verified(current)},{observation:{state:'unverified'}}]){
  assert.throws(()=>confirmPostMoveWrite({...defaults,...patch},pending),/最新/);
 }
 assert.throws(()=>confirmPostMoveWrite({...defaults,today:'2028-02-29'},pending),/翌日/);
 assert.equal(JSON.stringify(defaults),before);
});
test('同じrevisionでも別状態・別更新者・別サーバ時刻の確認は拒否、日付変更中は日常モードを維持',()=>{
 const daily={...defaults,observation:verified(current)};
 assert.equal(postMoveUiState({...daily,metaRow:changedMeta({moveInDate:'2028-03-02'})}).transition.needsDateReview,true);
 const pending=beginPostMoveConfirmation(daily,'preparing');
 for(const value of [{...current,updatedBy:'B'},{...current,switchedForDate:'2028-02-28'},{...current,updatedAt:{toMillis:()=>789000}},
  {...current,mode:'preparing',switchedForDate:''}]){
  assert.throws(()=>confirmPostMoveWrite({...daily,observation:verified(value)},pending),/最新/);
 }
 assert.deepEqual(confirmPostMoveWrite(daily,pending).planned,{mode:'preparing',switchedForDate:'',revision:2,updatedBy:'A'});
});
test('破損モードの明示復旧と本人の直前undoは既存書込計画を再利用し他人の操作を拒否',()=>{
 const broken={...defaults,observation:verified({...current,mode:'unknown'})};
 assert.equal(postMoveUiState(broken).state,'recoverable');
 assert.equal(postMoveUiState(broken).canDefer,false);
 for(const mode of [undefined,null,'unknown']){
  const state=postMoveUiState({...defaults,observation:verified({...current,mode})});
  assert.equal(state.transition.invalidMode,true);assert.equal(state.transition.showProposal,false);
 }
 assert.deepEqual(confirmPostMoveWrite(broken,beginPostMoveConfirmation(broken,'preparing')).planned,{mode:'preparing',switchedForDate:'',revision:2,updatedBy:'A'});
 const daily={...defaults,observation:verified(current)},undo={actor:'A',revision:1,metaRevision:7,beforeMode:'preparing'};
 const pending=beginPostMoveConfirmation(daily,'preparing',undo);
 assert.equal(confirmPostMoveWrite(daily,pending).request.undo.actor,'A');
 assert.throws(()=>confirmPostMoveWrite({...daily,uid:'B'},pending),/最新/);
 assert.throws(()=>beginPostMoveConfirmation({...daily,uid:'B'},'preparing',undo),/最新/);
});
