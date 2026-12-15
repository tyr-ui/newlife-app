import assert from 'node:assert/strict';
import {test} from 'node:test';
import {planPostMoveWrite,readPostMoveDefer,writePostMoveDefer,clearPostMoveDefer,reconcilePostMoveObservation,postMovePresentation} from '../src/post-move-write-plan.js';
const metaRow={revision:7,data:{settings:{moveInDate:'2028-02-29',moveInConfirmed:true,title:'架空ノート'}}};
const base={metaRow,expectedRevision:0,expectedMetaRevision:7,target:'daily',today:'2028-03-01',actor:'A',confirmed:true};
const switched={mode:'daily',switchedForDate:'2028-02-29',revision:1,updatedBy:'A',updatedAt:'架空サーバ時刻'};
test('共用切替は明示確認と確定日翌日以降、専用revisionと本人を指定する',()=>{
 assert.deepEqual(planPostMoveWrite(base),{mode:'daily',switchedForDate:'2028-02-29',revision:1,updatedBy:'A'});
 assert.throws(()=>planPostMoveWrite({...base,confirmed:false}),/明示/);
 assert.throws(()=>planPostMoveWrite({...base,today:'2028-02-29'}),/翌日/);
 assert.throws(()=>planPostMoveWrite({...base,actor:''}),/明示/);
 assert.equal(planPostMoveWrite({...base,target:'preparing'}),null);
});
test('別端末の切替・入居日設定の更新が先行した場合は保存しない',()=>{
 assert.throws(()=>planPostMoveWrite({...base,current:switched}),/最新/);
 assert.throws(()=>planPostMoveWrite({...base,metaRow:{...metaRow,revision:8}}),/最新/);
 assert.throws(()=>planPostMoveWrite({...base,current:{...switched,revision:'1'},expectedRevision:1}),/最新/);
 assert.equal(planPostMoveWrite({...base,current:switched,expectedRevision:1}),null);
 assert.deepEqual(metaRow.data.settings,{moveInDate:'2028-02-29',moveInConfirmed:true,title:'架空ノート'});
});
test('不正モードは明示復旧のみ、戻す操作も新しいrevisionと更新者になる',()=>{
 const current={...switched,mode:'unknown'};
 assert.throws(()=>planPostMoveWrite({...base,current,expectedRevision:1,confirmed:false}),/明示/);
 assert.deepEqual(planPostMoveWrite({...base,current,expectedRevision:1,target:'preparing',actor:'B'}),{mode:'preparing',switchedForDate:'',revision:2,updatedBy:'B'});
});
test('undoは自分の直前の切替に限定し相手の変更と設定更新を拒否する',()=>{
 const undo={actor:'A',revision:1,metaRevision:7,beforeMode:'preparing'};
 const next={...base,current:switched,expectedRevision:1,target:'preparing',undo};
 assert.deepEqual(planPostMoveWrite(next),{mode:'preparing',switchedForDate:'',revision:2,updatedBy:'A'});
 assert.throws(()=>planPostMoveWrite({...next,actor:'B'}),/最新/);
 assert.throws(()=>planPostMoveWrite({...next,current:{...switched,revision:2,updatedBy:'B'},expectedRevision:2}),/最新/);
 assert.throws(()=>planPostMoveWrite({...next,metaRow:{...metaRow,revision:8},expectedMetaRevision:8}),/最新/);
});
test('保留は本人端末のみに保存、別人・不正値・保存失敗・解除を区別',()=>{
 const map=new Map(),storage={getItem:k=>map.get(k)??null,setItem:(k,v)=>map.set(k,v),removeItem:k=>map.delete(k)};
 assert.equal(writePostMoveDefer('A','2028-02-29',storage),true);
 assert.equal(readPostMoveDefer('A',storage),'2028-02-29');
 assert.equal(readPostMoveDefer('B',storage),'');
 assert.equal(writePostMoveDefer('A','2027-02-29',storage),false);
 assert.equal(readPostMoveDefer('A',storage),'2028-02-29');
 assert.equal(writePostMoveDefer('A','2028-03-01',{...storage,setItem:()=>{throw Error('full')}}),false);
 assert.equal(writePostMoveDefer('A','2028-03-01',{...storage,setItem:()=>{}}),false);
 assert.equal(clearPostMoveDefer('A',storage),true);
 assert.equal(readPostMoveDefer('A',storage),'');
});

test('保存結果不明の再照合は一致観測・未変化観測・別変更・取得不能を区別し自動再試行しない',()=>{
 const planned=planPostMoveWrite(base),input={planned,expectedRevision:0,expectedMetaRevision:7,metaRevision:7,before:null};
 assert.deepEqual(reconcilePostMoveObservation({...input,current:switched}),{state:'matching-observed',value:switched});
 assert.deepEqual(reconcilePostMoveObservation({...input,current:null}),{state:'unchanged-observed',value:null});
 assert.equal(reconcilePostMoveObservation({...input,current:{...switched,updatedBy:'B'}}).state,'changed');
 assert.equal(reconcilePostMoveObservation({...input,current:{...switched,revision:2}}).state,'changed');
 assert.equal(reconcilePostMoveObservation({...input,current:switched,metaRevision:8}).state,'changed');
 assert.equal(reconcilePostMoveObservation({...input,current:undefined}).state,'unavailable');
 assert.equal(reconcilePostMoveObservation({...input,current:{...switched,revision:'1'}}).state,'unavailable');
});

test('再照合の未変化は直前の状態まで一致したときだけ表示する',()=>{
 const before={...switched},planned={mode:'preparing',switchedForDate:'',revision:2,updatedBy:'A'};
 const input={planned,expectedRevision:1,expectedMetaRevision:7,metaRevision:7,before};
 assert.equal(reconcilePostMoveObservation({...input,current:before}).state,'unchanged-observed');
 assert.equal(reconcilePostMoveObservation({...input,current:{...before,mode:'preparing',switchedForDate:''}}).state,'changed');
 assert.equal(reconcilePostMoveObservation({...input,current:{...before,updatedBy:'B'}}).state,'changed');
 assert.equal(reconcilePostMoveObservation({...input,current:before,before:undefined}).state,'unavailable');
});
test('表示用の専用設定は確定不在と不正データを区別する',()=>{
 const valid={...switched,updatedAt:{toMillis:()=>123456}};
 assert.deepEqual(postMovePresentation(null),{state:'ready',mode:'preparing',revision:0,switchedForDate:''});
 assert.equal(postMovePresentation(undefined).state,'invalid');
 assert.equal(postMovePresentation(valid).state,'ready');
 assert.deepEqual(postMovePresentation({...valid,mode:'unknown'}),{state:'recoverable',revision:1});
 for(const value of [{...valid,revision:'1'},{...valid,updatedBy:''},{...valid,updatedAt:null},{...valid,updatedAt:{toMillis:()=>NaN}},{...valid,mode:'daily',switchedForDate:'2028-02-31'},{...valid,mode:'preparing'}])assert.equal(postMovePresentation(value).state,'invalid');
});
