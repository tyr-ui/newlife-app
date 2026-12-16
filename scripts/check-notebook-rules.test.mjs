import {test} from 'node:test';
import assert from 'node:assert/strict';
import {verifyRules} from './check-notebook-rules.mjs';
const project='projects/shinseikatsu-a8922',release=project+'/releases/cloud.firestore',name=project+'/rulesets/reviewed-1',source='rules_version = \'2\';\n';
function fixture({content=source,conflict=false,changed=false,foreign=false,multi=false,denied=false}={}){
 let rounds=0;const calls=[];
 const fetcher=async(url,options)=>{
  assert.equal(options.method,'GET');assert.equal(options.redirect,'error');assert.equal(options.headers.Authorization,'Bearer mock-token');
  assert.ok(url.startsWith('https://firebaserules.googleapis.com/v1/'));calls.push(url);
  const path=url.split('/v1/')[1];
  const reply=(status,body)=>({status,ok:status>=200&&status<300,json:async()=>body});
  if(path===release){rounds++;return denied?reply(403,{}):reply(200,{name:release,rulesetName:foreign?'projects/other/rulesets/x':changed&&rounds>1?project+'/rulesets/changed':name})}
  if(path===release+'/(default)')return conflict?reply(200,{name:path,rulesetName:project+'/rulesets/other'}):reply(404,{});
  assert.equal(path,name);
  return reply(200,{name,source:{files:multi?[{name:'firestore.rules',content},{name:'other.rules',content}]:[{name:'firestore.rules',content}]}});
 };
 return {calls,fetcher};
}
test('read-only exact match, hashes only and recheck live release',async()=>{
 const f=fixture();const result=await verifyRules({token:'mock-token',expected:source,fetcher:f.fetcher});
 assert.equal(result.match,true);assert.equal(result.expectedSha256,result.deployedSha256);assert.equal(f.calls.length,5);assert.equal(result.rulesetId,'reviewed-1');assert.ok(!JSON.stringify(result).includes('mock-token'));assert.ok(!JSON.stringify(result).includes(source));
});
test('whitespace or content mismatch fails closed without revealing source',async()=>{
 const f=fixture({content:source+'\n'});const result=await verifyRules({token:'mock-token',expected:source,fetcher:f.fetcher});assert.equal(result.match,false);assert.notEqual(result.expectedSha256,result.deployedSha256);
});
test('different project, ambiguous release, changed release, denied access and extra files reject',async()=>{
 for(const options of [{foreign:true},{conflict:true},{changed:true},{denied:true},{multi:true}])await assert.rejects(()=>verifyRules({token:'mock-token',expected:source,fetcher:fixture(options).fetcher}));
});
