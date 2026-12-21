import {test} from 'node:test';
import assert from 'node:assert/strict';
import {verifyRules,verifyRecovery,readToken} from './check-notebook-rules.mjs';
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

const requested=['firebaserules.releases.get','firebaserules.releases.update','firebaserules.rulesets.get','firebaserules.rulesets.create'];
function recoveryFixture({dual=false,changed=false,noTime=false,badTime=false,aliasMismatch=false,canonicalAlias=false,aliasTimeMismatch=false,aliasMissingTime=false,aliasDisappears=false,aliasChanges=false,aliasRulesetMismatch=false,aliasSwapped=false,content=source,returned={permissions:requested},status=200}={}){
 const calls=[];let rounds=0;
 const updateTime='2026-12-19T01:02:03.123456Z';
 const reply=(status,body)=>({status,ok:status>=200&&status<300,json:async()=>body});
 return {calls,fetcher:async(url,options)=>{
  calls.push([url,options.method]);
  assert.equal(options.headers.Authorization,'Bearer mock-token');
  assert.equal(options.redirect,'error');
  if(url==='https://cloudresourcemanager.googleapis.com/v3/projects/648692031563:testIamPermissions'){
   assert.equal(options.method,'POST');assert.deepEqual(JSON.parse(options.body),{permissions:requested});
   return reply(status,returned);
  }
  assert.equal(options.method,'GET');assert.ok(url.startsWith('https://firebaserules.googleapis.com/v1/'));
  const path=url.split('/v1/')[1];
  if(path===release){rounds++;return reply(200,{name:aliasMismatch?release+'/(default)':release,rulesetName:name,...(noTime?{}:{updateTime:badTime?'invalid':changed&&rounds>1?'2026-12-19T01:02:04Z':updateTime})})}
  if(path===release+'/(default)')return dual&&!(aliasDisappears&&rounds>1)?reply(200,{name:canonicalAlias||aliasSwapped||aliasChanges&&rounds>1?release:path,rulesetName:aliasRulesetMismatch?project+'/rulesets/other':name,...(aliasMissingTime?{}:{updateTime:aliasTimeMismatch?'2026-12-19T01:02:05Z':updateTime})}):reply(404,{});
  assert.equal(path,name);return reply(200,{name,source:{files:[{name:'firestore.rules',content}]}});
 }};
}
test('recovery evidence checks only fixed immutable Rules and existing permissions, never allows a write',async()=>{
 const f=recoveryFixture();const r=await verifyRecovery({token:'mock-token',expected:source,fetcher:f.fetcher});
 assert.equal(r.match,true);assert.equal(r.permissionMatch,true);assert.equal(r.writeAuthorized,false);assert.equal(r.releaseTarget,'cloud.firestore');
 assert.deepEqual(Object.keys(r.permissions),requested);
 assert.equal(f.calls.filter(([,m])=>m==='POST').length,1);
 assert.equal(f.calls.length,6);
 assert.ok(!JSON.stringify(r).includes('mock-token'));assert.ok(!JSON.stringify(r).includes(source));
});
test('recovery refuses ambiguous targets, missing/changing timestamps and unexpected permission responses',async()=>{
 for(const opts of [{dual:true,aliasTimeMismatch:true},{dual:true,aliasMissingTime:true},{dual:true,aliasDisappears:true},{dual:true,aliasChanges:true},{dual:true,aliasRulesetMismatch:true},{dual:true,aliasMismatch:true,aliasSwapped:true},{changed:true},{noTime:true},{returned:{permissions:['unexpected']}},{returned:{permissions:null}},{returned:{permissions:[requested[0],requested[0]]}},{returned:{unexpected:true}},{status:403}]){
  const f=recoveryFixture(opts);await assert.rejects(()=>verifyRecovery({token:'mock-token',expected:source,fetcher:f.fetcher}));
  if(opts.dual||opts.changed||opts.noTime)assert.ok(f.calls.every(([,m])=>m==='GET'));
 }
});
test('missing permission is evidence of an incomplete gate; Rules mismatch skips IAM probe',async()=>{
 for(const returned of [{permissions:requested.slice(0,3)},{}]){
  const f=recoveryFixture({returned}),r=await verifyRecovery({token:'mock-token',expected:source,fetcher:f.fetcher});
  assert.equal(r.permissionsChecked,true);assert.equal(r.permissionMatch,false);assert.equal(r.writeAuthorized,false);
 }
 const f=recoveryFixture({content:source+'\n'}),r=await verifyRecovery({token:'mock-token',expected:source,fetcher:f.fetcher});
 assert.equal(r.match,false);assert.equal(r.permissionsChecked,false);assert.equal(r.writeAuthorized,false);
 assert.ok(f.calls.every(([,m])=>m==='GET'));
});

import {readFileSync} from 'node:fs';
import {spawnSync} from 'node:child_process';
const workflow=readFileSync(new URL('../.github/workflows/deploy-firebase.yml',import.meta.url),'utf8');
test('manual readback dispatch rejects any attempt to deploy or override the dedicated project',()=>{
 const marker='      - name: Validate notebook Rules readback mode';
 const block=workflow.split(marker)[1]?.split('      - uses: actions/checkout@')[0];
 assert.ok(block,'missing readback guard');
 const script=block.split('        run: |\n')[1]?.split('\n').filter(line=>line.startsWith('          ')).map(line=>line.slice(10)).join('\n');
 assert.ok(script?.includes('set -euo pipefail'));
 const run=overrides=>spawnSync('bash',['-c',script],{encoding:'utf8',env:{...process.env,RULES_READBACK:'before',DEPLOY:'false',HOSTING_ONLY:'false',PROJECT_OVERRIDE:'',FIREBASE_PROJECT_NUMBER:'648692031563',...overrides}}).status;
 assert.equal(run({}),0);
 assert.equal(run({RULES_READBACK:'after'}),0);
 assert.equal(run({RULES_READBACK:'indexes'}),0);
 assert.equal(run({RULES_READBACK:'recovery'}),0);
 for(const overrides of [{DEPLOY:'true'},{HOSTING_ONLY:'true'},{PROJECT_OVERRIDE:'123'},{FIREBASE_PROJECT_NUMBER:'123'}])assert.notEqual(run({RULES_READBACK:'indexes',...overrides}),0);
 for(const overrides of [{DEPLOY:'true'},{HOSTING_ONLY:'true'},{PROJECT_OVERRIDE:'123'},{FIREBASE_PROJECT_NUMBER:'123'}])assert.notEqual(run({RULES_READBACK:'recovery',...overrides}),0);
 assert.equal(run({RULES_READBACK:'none',DEPLOY:'true'}),0);
 for(const overrides of [{DEPLOY:'true'},{HOSTING_ONLY:'true'},{PROJECT_OVERRIDE:'123'},{FIREBASE_PROJECT_NUMBER:'123'},{RULES_READBACK:'unknown'}])assert.notEqual(run(overrides),0,JSON.stringify(overrides));
 assert.match(workflow,/if: inputs\.notebook_rules_check == 'before' \|\| inputs\.notebook_rules_check == 'after'/);
 assert.match(workflow,/if: inputs\.notebook_rules_check == 'indexes'/);
 assert.match(workflow,/if: inputs\.notebook_rules_check == 'recovery'/);
 assert.match(workflow,/gcloud auth print-access-token --quiet \| node scripts\/check-notebook-rules\.mjs --recovery/);
 assert.match(workflow,/gcloud auth print-access-token --quiet \| node scripts\/check-notebook-indexes\.mjs/);
 assert.equal((workflow.match(/if: inputs\.deploy == true && inputs\.notebook_rules_check == 'none'/g)??[]).length,2);
 assert.match(workflow,/gcloud auth print-access-token --quiet \| node scripts\/check-notebook-rules\.mjs/);
});


import {Readable} from 'node:stream';
test('readback waits for a delayed token piped from another command',()=>{
 const moduleUrl=new URL('./check-notebook-rules.mjs',import.meta.url).href;
 const script=`import {readToken} from ${JSON.stringify(moduleUrl)}; const token=await readToken(); if(token!=='mock-token')process.exitCode=1;`;
 const command='set -o pipefail; { sleep 0.3; printf mock-; sleep 0.1; printf "token\\n"; } | "$1" --input-type=module -e "$2"';
 const result=spawnSync('bash',['-c',command,'readback-test',process.execPath,script],{encoding:'utf8',timeout:5000});
 assert.equal(result.status,0,result.stderr);
 assert.equal(result.stdout,'');
});
test('readback token input is bounded and trims only surrounding whitespace',async()=>{
 assert.equal(await readToken(Readable.from([' mock-','token\n'])),'mock-token');
 await assert.rejects(()=>readToken(Readable.from(['x'.repeat(16385)])),/認証入力が長すぎます/);
});

test('recovery diagnostics identify ambiguity without exposing response values or querying IAM',async()=>{
 for(const [opts,reason] of [[{dual:true,aliasTimeMismatch:true},/別名で更新時刻/],[{aliasMismatch:true},/応答名/],[{noTime:true},/未提供/],[{badTime:true},/形式が不正/]]){
  const f=recoveryFixture(opts);
  await assert.rejects(()=>verifyRecovery({token:'mock-token',expected:source,fetcher:f.fetcher}),reason);
  assert.ok(f.calls.every(([,method])=>method==='GET'));
 }
});

test('documented default database aliases are matching evidence only when both stable timestamps and rulesets agree',async()=>{
 for(const opts of [{dual:true},{dual:true,canonicalAlias:true},{dual:true,aliasMismatch:true}]){
  const f=recoveryFixture(opts),r=await verifyRecovery({token:'mock-token',expected:source,fetcher:f.fetcher});
  assert.equal(r.match,true);assert.equal(r.releaseAliasCount,2);assert.equal(r.releaseTarget,'cloud.firestore');
  assert.equal(r.permissionMatch,true);assert.equal(r.writeAuthorized,false);assert.equal(f.calls.length,6);
  assert.ok(!Object.hasOwn(r,'snapshot'));assert.ok(!JSON.stringify(r).includes(source));
  assert.deepEqual(f.calls.filter(([,m])=>m!=='GET'),[['https://cloudresourcemanager.googleapis.com/v3/projects/648692031563:testIamPermissions','POST']]);
 }
});
