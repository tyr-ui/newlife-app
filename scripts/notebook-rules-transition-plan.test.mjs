import test from 'node:test';
import assert from 'node:assert/strict';
import {fixedPins,fixedPlanner,makeRulesTransitionPlanner,gitBlobSha,LIVE_EXECUTION_ENABLED} from '../experiments/notebook-rules-transition-plan.mjs';

const baseline='synthetic baseline Rules body\n',candidate='synthetic candidate Rules body\n';
const pins={...fixedPins,project:'synthetic-project',projectNumber:'123456789012',repositoryId:'1234',
 baselineRef:'1'.repeat(40),candidateRef:'2'.repeat(40),baselineBlob:gitBlobSha(baseline),candidateBlob:gitBlobSha(candidate)};
const planner=makeRulesTransitionPlanner(pins);
const root='projects/'+pins.project,legacy='cloud.firestore',modern='cloud.firestore/(default)';
const oldId='synthetic-old',nextId='synthetic-new',time='2026-01-01T00:00:00.000Z',later='2026-01-01T00:00:01.000Z';
const request={mode:'publish',projectOverride:'',deploy:false,hostingOnly:false};
const context={project:pins.project,projectNumber:pins.projectNumber,repositoryId:pins.repositoryId,ref:'refs/heads/main',event:'workflow_dispatch',
 workflowPath:'.github/workflows/deploy-firebase.yml',checkedOutSha:'3'.repeat(40),latestMainSha:'3'.repeat(40),ciSha:'3'.repeat(40),ciConclusion:'success',mainRulesBlob:pins.candidateBlob};
const sources={baselineRef:pins.baselineRef,candidateRef:pins.candidateRef,baseline,candidate};
const index={project:pins.project,database:'(default)',match:true,compositeCount:0,expectedOverrideCount:5,emptyExplicitCount:5,unexpectedOverrides:0,
 ttlCount:0,defaultMatch:true,pendingOperationCount:0,operationNamesValid:true};
const set=(rid,content)=>({name:root+'/rulesets/'+rid,source:{files:[{name:'firestore.rules',content}]}});
const release=(rid,suffix=legacy,updateTime=time)=>({name:root+'/releases/'+suffix,rulesetName:root+'/rulesets/'+rid,updateTime});
const snapshot=(rid,body,suffix=legacy,at=time)=>{
 const reads=()=>[legacy,modern].map(s=>s===suffix?{suffix:s,status:200,value:release(rid,s,at)}:{suffix:s,status:404});
 return {releases:reads(),ruleset:set(rid,body),releasesAfter:reads()};
};
const oldRuleset=set(oldId,baseline),newRuleset=set(nextId,candidate);
const initialInput={request,context,sources,before:snapshot(oldId,baseline),index,oldRuleset,oldRulesetId:oldId};
const patchInput=initial=>({request,context,sources,initial,beforePatch:snapshot(oldId,baseline),index,oldRuleset,
 targetRuleset:newRuleset,created:{status:200,value:newRuleset}});
const start=overrides=>planner.begin({...initialInput,...overrides});
const patch=(initial,overrides)=>planner.preparePatch({...patchInput(initial),...overrides});
const noWrites=result=>assert.equal(result.next,null);

test('fixed production candidate has no executor and fake source cannot pass its pins',()=>{
 assert.equal(LIVE_EXECUTION_ENABLED,false);
 assert.throws(()=>fixedPlanner.begin(initialInput));
 assert.equal(fixedPins.baselineBlob,'089adedd3f261d3d686b61b945d7a2317cb2dbaf');
 assert.equal(fixedPins.candidateBlob,'1faf7894352790f48c8d98da24098cc87c87b572');
 assert.throws(()=>start({sources:{...sources,baseline:baseline+'\n'}}),/source mismatch/);
 assert.throws(()=>start({sources:{...sources,candidateRef:'4'.repeat(40)}}),/source mismatch/);
});
test('publish plan has exactly one immutable ruleset create, then one release patch',()=>{
 const initial=start();
 assert.deepEqual(initial.next,{method:'POST',path:root+'/rulesets',body:{source:{files:[{name:'firestore.rules',content:candidate}]}},execute:false});
 const prepared=patch(initial);
 assert.deepEqual(prepared.next,{method:'PATCH',path:root+'/releases/'+legacy,body:{release:{name:root+'/releases/'+legacy,rulesetName:root+'/rulesets/'+nextId},updateMask:'rulesetName'},execute:false});
 const out=planner.inspectOutcome({prepared,sources,after:snapshot(nextId,candidate,legacy,later),index,patch:{status:200,value:release(nextId,legacy,later)}});
 assert.equal(out.state,'target-confirmed');noWrites(out);
});
test('mixed, non-main, stale CI and wrong project requests fail closed',()=>{
 for(const changes of [{mode:'none'},{deploy:true},{hostingOnly:true},{projectOverride:'other'}])assert.throws(()=>start({request:{...request,...changes}}));
 for(const changes of [{project:'other'},{projectNumber:'0'},{repositoryId:'0'},{event:'push'},{ref:'refs/heads/feature'},
  {workflowPath:'deploy-other.yml'},{latestMainSha:'4'.repeat(40)},{ciSha:'4'.repeat(40)},{ciConclusion:'failure'},{mainRulesBlob:pins.baselineBlob}])
  assert.throws(()=>start({context:{...context,...changes}}));
});
test('each index exclusion, TTL, operation and default condition is required',()=>{
 for(const changes of [{match:false},{database:'other'},{compositeCount:1},{expectedOverrideCount:4},{emptyExplicitCount:4},{unexpectedOverrides:1},
  {ttlCount:1},{defaultMatch:false},{pendingOperationCount:1},{operationNamesValid:false}])
  assert.throws(()=>start({index:{...index,...changes}}));
});
test('release lookup rejects ambiguous, foreign, denied, unknown and missing-time states',()=>{
 const b=snapshot(oldId,baseline);
 const bad=[
  {...b,releases:[...b.releases.slice(0,1),{suffix:modern,status:200,value:release(oldId,modern)}]},
  {...b,releases:[b.releases[0],{suffix:modern,status:403}]},
  {...b,releases:[b.releases[0]]},
  {...b,releasesAfter:snapshot(oldId,baseline,legacy,later).releasesAfter},
  {...b,releases:[{suffix:legacy,status:404},{suffix:modern,status:404}]},
  {...b,releases:[{suffix:legacy,status:200,value:{...release(oldId),name:'projects/foreign/releases/'+legacy}},b.releases[1]]},
  {...b,releases:[{suffix:legacy,status:200,value:{...release(oldId),updateTime:undefined}},b.releases[1]]}
 ];
 for(const before of bad)assert.throws(()=>start({before}));
 for(const overrides of [{oldRulesetId:'foreign'},{oldRuleset:set(oldId,candidate)},{oldRuleset:{...oldRuleset,source:{files:[...oldRuleset.source.files,{name:'extra',content:'x'}]}}}])
  assert.throws(()=>start(overrides));
});
test('prepatch rechecks release updateTime, main, old and new immutable Rulesets, indexes; failures do not retry',()=>{
 const initial=start();
 const bad=[
  {beforePatch:snapshot(oldId,baseline,legacy,later)},{beforePatch:snapshot(oldId,baseline,modern)},
  {beforePatch:snapshot(nextId,candidate)},{context:{...context,latestMainSha:'4'.repeat(40)}},
  {index:{...index,pendingOperationCount:1}},{oldRuleset:set(oldId,candidate)},{targetRuleset:set(nextId,baseline)},
  {targetRuleset:set('other',candidate)},{created:{status:403}},{created:{status:429}},{created:undefined},
  {created:{status:200,value:set(oldId,candidate)}}
 ];
 for(const overrides of bad)assert.throws(()=>patch(initial,overrides));
});
test('restore only reuses an explicitly retained old baseline ID with a candidate current release',()=>{
 const restore={...request,mode:'restore'};
 const before=snapshot(nextId,candidate);
 const initial=start({request:restore,before});
 assert.equal(initial.next,null);
 const data={request:restore,context,sources,initial,beforePatch:before,index,oldRuleset,targetRuleset:oldRuleset};
 const prepared=planner.preparePatch(data);
 assert.deepEqual(prepared.next,{method:'PATCH',path:root+'/releases/'+legacy,body:{release:{name:root+'/releases/'+legacy,rulesetName:root+'/rulesets/'+oldId},updateMask:'rulesetName'},execute:false});
 assert.throws(()=>planner.preparePatch({...data,created:{status:200,value:oldRuleset}}));
 assert.throws(()=>start({request:restore,before,oldRulesetId:nextId}));
 assert.throws(()=>start({request:restore,before:snapshot(oldId,baseline)}));
});
test('ambiguous response, postcondition mismatch or drift returns observation only',()=>{
 const prepared=patch(start());
 const base={prepared,sources,after:snapshot(nextId,candidate,legacy,later),index,patch:{status:200,value:release(nextId,legacy,later)}};
 for(const [overrides,state] of [
  [{patch:undefined},'target-observed-needs-review'],
  [{patch:{status:500}},'target-observed-needs-review'],
  [{index:{...index,ttlCount:1}},'target-observed-needs-review'],
  [{after:snapshot(oldId,baseline)},'original-observed-needs-review'],
  [{after:snapshot(nextId,baseline,legacy,later)},'unknown-needs-review'],
  [{after:snapshot('other',candidate,legacy,later)},'unknown-needs-review'],
  [{after:snapshot(nextId,candidate,modern,later)},'unknown-needs-review'],
  [{after:undefined},'unknown-needs-review']
 ]){const result=planner.inspectOutcome({...base,...overrides});assert.equal(result.state,state);noWrites(result)}
});

// Mirrors the observed read-only recovery shape without using production IDs or content.
test('two successful GET aliases with the same canonical name cannot authorize publish or restore',()=>{
 const dual=(rid,body,at=time)=>{
  const reads=()=>[legacy,modern].map(suffix=>({suffix,status:200,value:release(rid,legacy,at)}));
  return {releases:reads(),ruleset:set(rid,body),releasesAfter:reads()};
 };
 const old=dual(oldId,baseline),current=dual(nextId,candidate,later);
 assert.throws(()=>start({before:old}),/Release resolution ambiguous/);
 assert.throws(()=>start({request:{...request,mode:'restore'},before:current}),/Release resolution ambiguous/);
 const initial=start();
 assert.throws(()=>patch(initial,{beforePatch:old}),/Release resolution ambiguous/);
 const prepared=patch(initial);
 const result=planner.inspectOutcome({prepared,sources,after:current,index,patch:{status:200,value:release(nextId,legacy,later)}});
 assert.equal(result.state,'unknown-needs-review');noWrites(result);
});
