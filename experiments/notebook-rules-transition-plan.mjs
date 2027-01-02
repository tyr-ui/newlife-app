// Pure review candidate ONLY. No fetch, CLI, authorization, workflow entry or writes.
// Request descriptors below are proposals, not permission to execute them.
import {createHash} from 'node:crypto';

export const fixedPins=Object.freeze({
 project:'shinseikatsu-a8922',projectNumber:'648692031563',repositoryId:'1474403092',
 baselineRef:'5add92e3094c3fd399857244ac2dc9a33a376c4c',baselineBlob:'089adedd3f261d3d686b61b945d7a2317cb2dbaf',
 candidateRef:'6b11632f05fda1a4cde674c8999bb603e8da68b6',candidateBlob:'1faf7894352790f48c8d98da24098cc87c87b572'
});
export const LIVE_EXECUTION_ENABLED=false;
const sha=/^[a-f0-9]{40}$/;
const id=/^[a-zA-Z0-9_-]{1,128}$/;
const iso=v=>typeof v==='string'&&/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d{1,9})?Z$/.test(v)&&Number.isFinite(Date.parse(v));
const fail=message=>{throw Error(message)};
const need=(ok,message)=>{if(!ok)fail(message)};
export function gitBlobSha(text){
 need(typeof text==='string'&&text.length>0,'Rules source missing');
 const b=Buffer.from(text,'utf8');
 need(b.length<=1024*1024&&b.toString('utf8')===text,'Rules source UTF-8 invalid');
 return createHash('sha1').update('blob '+b.length+'\0').update(b).digest('hex');
}
export function makeRulesTransitionPlanner(pins=fixedPins){
 const p=Object.freeze({...pins});
 const projects=[p.project,p.projectNumber], root='projects/'+p.project;
 const suffixes=['cloud.firestore','cloud.firestore/(default)'];
 const canonicalRuleset=rid=>root+'/rulesets/'+rid;
 const canonicalRelease=suffix=>root+'/releases/'+suffix;
 const parseName=(name,kind)=>{
  if(typeof name!=='string')return null;
  for(const project of projects){
   const prefix='projects/'+project+'/'+kind+'/';
   if(name.startsWith(prefix))return name.slice(prefix.length);
  }
  return null;
 };
 const rulesetId=name=>{const value=parseName(name,'rulesets');return id.test(value??'')?value:null};
 const validIndex=index=>index?.project===p.project&&index.database==='(default)'&&index.match===true&&
  index.compositeCount===0&&index.expectedOverrideCount===5&&index.emptyExplicitCount===5&&index.unexpectedOverrides===0&&
  index.ttlCount===0&&index.defaultMatch===true&&index.pendingOperationCount===0&&index.operationNamesValid===true;
 function validateSource(reply,expected,expectedId){
  const actualId=rulesetId(reply?.name), files=reply?.source?.files;
  need(actualId&&(!expectedId||actualId===expectedId),'Ruleset identity mismatch');
  need(Array.isArray(files)&&files.length===1&&files[0]?.name==='firestore.rules'&&files[0].content===expected,'Ruleset source mismatch');
  // Canonical resource names are locally reconstructed, never trusted from responses.
  return actualId;
 }
 // Each of the two GETs must explicitly return 200/404. Both installed
 // representations, even if equal, are ambiguous for this write candidate.
 function resolveRelease(rows){
  need(Array.isArray(rows)&&rows.length===2&&rows.every((r,i)=>r?.suffix===suffixes[i]&&
   (r.status===404&&!r.value||r.status===200&&r.value)), 'Release resolution incomplete');
  const active=rows.filter(r=>r.status===200);
  need(active.length===1,'Release resolution ambiguous');
  const {suffix,value}=active[0], rid=rulesetId(value.rulesetName);
  need(parseName(value.name,'releases')===suffix&&rid&&iso(value.updateTime),'Release response invalid');
  return Object.freeze({suffix,rulesetId:rid,updateTime:value.updateTime});
 }
 function release(snapshot){
  // Required evidence: GET both representations, GET the immutable Ruleset,
  // then re-GET both. The planner does not perform these GETs itself.
  const before=resolveRelease(snapshot?.releases), after=resolveRelease(snapshot?.releasesAfter);
  need(sameRelease(before,after),'Release changed during readback');
  return before;
 }
 function sameRelease(a,b){return a.suffix===b.suffix&&a.rulesetId===b.rulesetId&&a.updateTime===b.updateTime}
 function context(request,e){
  need(request&&['publish','restore'].includes(request.mode)&&request.projectOverride===''&&request.deploy===false&&request.hostingOnly===false,'Deployment mode mixed or missing');
  need(e?.project===p.project&&e.projectNumber===p.projectNumber&&e.repositoryId===p.repositoryId&&e.ref==='refs/heads/main'&&
   e.event==='workflow_dispatch'&&e.workflowPath==='.github/workflows/deploy-firebase.yml','Wrong deployment context');
  need(sha.test(e.checkedOutSha??'')&&e.latestMainSha===e.checkedOutSha&&e.ciSha===e.checkedOutSha&&e.ciConclusion==='success','Current main / CI evidence mismatch');
  need(e.mainRulesBlob===p.candidateBlob||(request.mode==='restore'&&e.mainRulesBlob===p.baselineBlob),'Unapproved main Rules blob');
 }
 function pinSources(s){
  need(s?.baselineRef===p.baselineRef&&s.candidateRef===p.candidateRef&&gitBlobSha(s.baseline)===p.baselineBlob&&gitBlobSha(s.candidate)===p.candidateBlob,'Fixed Rules source mismatch');
  return {baseline:s.baseline,candidate:s.candidate};
 }
 function requireIndex(e){need(validIndex(e),'Index evidence mismatch')}
 function descriptor(method,path,body){return Object.freeze({method,path,...(body?{body}:{}),execute:false})}
 function begin({request,context:ctx,sources,before,index,oldRuleset,oldRulesetId}){
  context(request,ctx);
  requireIndex(index);
  const source=pinSources(sources), current=release(before);
  const isPublish=request.mode==='publish';
  need(isPublish?oldRulesetId===current.rulesetId:id.test(oldRulesetId??'')&&oldRulesetId!==current.rulesetId,'Recovery ID missing or invalid');
  // Publish must observe the baseline under the exact old ID. Restore must
  // observe the candidate and explicitly reuse a separately retained old ID.
  validateSource(before.ruleset,isPublish?source.baseline:source.candidate,current.rulesetId);
  validateSource(oldRuleset,source.baseline,oldRulesetId);
  return Object.freeze({
   mode:request.mode,mainSha:ctx.checkedOutSha,original:current,oldRulesetId,source,
   next:isPublish?descriptor('POST',root+'/rulesets',{source:{files:[{name:'firestore.rules',content:source.candidate}]}}):null
  });
 }
 function preparePatch({request,context:ctx,sources,initial,beforePatch,index,oldRuleset,targetRuleset,created}){
  // Reconstruct rather than trust supplied descriptors; source pin checks are
  // repeated. Unknown/failed create responses never lead to a release PATCH.
  context(request,ctx);requireIndex(index);
  const source=pinSources(sources);
  need(initial?.mode===request.mode&&initial.mainSha===ctx.checkedOutSha&&
   source.baseline===initial.source?.baseline&&source.candidate===initial.source?.candidate,'Transition context changed');
  const current=release(beforePatch);
  need(sameRelease(current,initial.original),'Release changed; stop without patch');
  const isPublish=request.mode==='publish';
  validateSource(beforePatch.ruleset,isPublish?source.baseline:source.candidate,current.rulesetId);
  need(id.test(initial.oldRulesetId??'')&&(isPublish?initial.oldRulesetId===current.rulesetId:initial.oldRulesetId!==current.rulesetId),'Recovery ID missing or invalid');
  validateSource(oldRuleset,source.baseline,initial.oldRulesetId);
  let targetId=initial.oldRulesetId;
  if(isPublish){
   need(created?.status===200,'Create response unknown or failed; stop');
   targetId=validateSource(created.value,source.candidate);
   need(targetId!==current.rulesetId&&targetId!==initial.oldRulesetId,'Create Ruleset ID invalid');
   validateSource(targetRuleset,source.candidate,targetId);
  }else{
   need(created===undefined,'Restore must never create a Ruleset');
   validateSource(targetRuleset,source.baseline,targetId);
  }
  const name=canonicalRelease(current.suffix);
  return Object.freeze({mode:request.mode,original:current,targetId,oldRulesetId:initial.oldRulesetId,
   next:descriptor('PATCH',name,{release:{name,rulesetName:canonicalRuleset(targetId)},updateMask:'rulesetName'})});
 }
 function inspectOutcome({prepared,sources,after,index,patch}){
  // Only observe after an ambiguous response. Never output another write.
  try{
   const source=pinSources(sources), current=release(after);
   const sameEndpoint=current.suffix===prepared.original.suffix;
   const target=isTarget(prepared,current,after,source);
   const unchanged=sameRelease(current,prepared.original)&&sourceMatches(after,prepared.mode==='publish'?source.baseline:source.candidate,current.rulesetId);
   const responseOk=patch?.status===200&&parseName(patch.value?.name,'releases')===current.suffix&&rulesetId(patch.value?.rulesetName)===prepared.targetId;
   const state=sameEndpoint&&target?(responseOk&&validIndex(index)?'target-confirmed':'target-observed-needs-review'):unchanged?'original-observed-needs-review':'unknown-needs-review';
   return {state,rulesetId:current.rulesetId,indexMatch:validIndex(index),next:null};
  }catch{return {state:'unknown-needs-review',next:null}}
 }
 function sourceMatches(snapshot,expected,rid){try{validateSource(snapshot.ruleset,expected,rid);return true}catch{return false}}
 function isTarget(prepared,current,after,source){return current.rulesetId===prepared.targetId&&sourceMatches(after,prepared.mode==='publish'?source.candidate:source.baseline,current.rulesetId)}
 return Object.freeze({begin,preparePatch,inspectOutcome});
}
export const fixedPlanner=makeRulesTransitionPlanner();
