import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {checkIndexes,gcloudList} from './check-notebook-indexes.mjs';

const config=JSON.parse(readFileSync(new URL('../firestore.indexes.json',import.meta.url),'utf8'));
const root='projects/shinseikatsu-a8922/databases/(default)';
const prefix=root+'/collectionGroups/';
const override=name=>({name:prefix+'records/fields/'+name,indexConfig:{usesAncestorConfig:false,indexes:[]}});
const defaults={name:prefix+'__default__/fields/*',indexConfig:{indexes:['ASCENDING','DESCENDING','CONTAINS'].map(mode=>({queryScope:'COLLECTION',state:'READY',fields:[{fieldPath:'*',...(mode==='CONTAINS'?{arrayConfig:mode}:{order:mode})}]}))}};
const rows=config.fieldOverrides.map(f=>override(f.fieldPath));
const reply=(body,status=200)=>({ok:status===200,status,json:async()=>body});
function mock(changes={}){
 const requests=[];
 const source={indexes:{},fields:{fields:rows},ttl:{},defaults,operations:{},...changes};
 return {requests,fetcher:async(url,init)=>{
  const u=new URL(url);
  assert.equal(u.origin,'https://firestore.googleapis.com');
  assert.equal(init.method,'GET');
  assert.equal(init.redirect,'error');
  assert.equal(init.headers.Authorization,'Bearer mock-token');
  assert.ok(!url.includes('mock-token'));
  assert.ok(u.pathname.startsWith('/v1/'+root+'/'));
  assert.ok(!u.pathname.includes('/documents'));
  requests.push({url,init});
  const key=u.pathname.endsWith('/indexes')?'indexes':u.pathname.endsWith('/operations')?'operations':u.pathname.endsWith('/fields/*')?'defaults':u.searchParams.get('filter')==='ttlConfig:*'?'ttl':'fields';
  const response=source[key];
  return typeof response==='function'?response(u):reply(response);
 }};
}
const run=async changes=>{const m=mock(changes);return checkIndexes({token:'mock-token',config,fetcher:m.fetcher})};

test('exact empty five exclusions, standard database defaults, no TTL/composites/jobs',async()=>{
 const m=mock();
 const r=await checkIndexes({token:'mock-token',config,fetcher:m.fetcher});
 assert.equal(r.match,true);
 assert.equal(r.emptyExplicitCount,5);
 assert.equal(m.requests.length,5);
 const urls=m.requests.map(r=>new URL(r.url));
 assert.equal(urls.filter(u=>u.pathname.endsWith('/collectionGroups/-/indexes')).length,1);
 assert.equal(urls.filter(u=>u.pathname.endsWith('/collectionGroups/-/fields')&&u.searchParams.get('filter')==='indexConfig.usesAncestorConfig:false').length,1);
 assert.equal(urls.filter(u=>u.pathname.endsWith('/collectionGroups/-/fields')&&u.searchParams.get('filter')==='ttlConfig:*').length,1);
 assert.equal(urls.filter(u=>u.pathname.endsWith('/collectionGroups/__default__/fields/*')).length,1);
 assert.equal(urls.filter(u=>u.pathname.endsWith('/operations')).length,1);
 assert.equal((await run({fields:{fields:[...rows,defaults]}})).match,true);
});
test('protobuf omitted empty repeated indexes and false flags are equivalent',async()=>{
 const noFalse=rows.map(f=>({name:f.name,indexConfig:{}}));
 assert.equal((await run({fields:{fields:noFalse}})).match,true);
});
test('pagination is exhaustive across all field and operation pages',async()=>{
 const m=mock({fields:u=>u.searchParams.has('pageToken')?reply({fields:rows.slice(2)}):reply({fields:rows.slice(0,2),nextPageToken:'second'}),operations:u=>u.searchParams.has('pageToken')?reply({operations:[{name:root+'/operations/example'}]}):reply({operations:[{name:root+'/operations/completed',done:true}],nextPageToken:'second'})});
 const r=await checkIndexes({token:'mock-token',config,fetcher:m.fetcher});
 assert.equal(r.expectedOverrideCount,5);
 assert.equal(r.pendingOperationCount,1);
 assert.equal(r.match,false);
 assert.equal(m.requests.length,7);
});
test('blocks duplicate, extra, missing, inherited, reverting, nonempty, TTL and composite definitions',async()=>{
 const bad=[
  {fields:{fields:[...rows,rows[0]]}},
  {fields:{fields:[...rows,override('foreign')]}},
  {fields:{fields:rows.slice(1)}},
  {fields:{fields:[{...rows[0],indexConfig:{usesAncestorConfig:true}},...rows.slice(1)]}},
  {fields:{fields:[{...rows[0],indexConfig:{reverting:true}},...rows.slice(1)]}},
  {fields:{fields:[{...rows[0],indexConfig:{indexes:[{queryScope:'COLLECTION'}]}},...rows.slice(1)]}},
  {ttl:{fields:[{name:rows[0].name,ttlConfig:{state:'ACTIVE'}}]}},
  {indexes:{indexes:[{name:prefix+'records/indexes/example'}]}},
  {defaults:{...defaults,indexConfig:{indexes:[]}}},
  {operations:{operations:[{name:'projects/other/databases/(default)/operations/x',done:true}]}}
 ];
 for(const changes of bad)assert.equal((await run(changes)).match,false);
});
test('authorization/pagination/invalid definitions fail closed without logging tokens or raw response',async()=>{
 await assert.rejects(()=>run({indexes:()=>reply({error:'sensitive fake error'},403)}),/HTTP 403/);
 await assert.rejects(()=>run({fields:()=>reply({fields:[],nextPageToken:'repeat'})}),/ページ継続/);
 await assert.rejects(()=>run({fields:{fields:'not-list'}}),/形式/);
 await assert.rejects(()=>run({fields:{unknown:'not-list'}}),/未知/);
 const m=mock();
 await assert.rejects(()=>checkIndexes({token:'mock-token',config:{...config,indexes:[{}]},fetcher:m.fetcher}),/定義/);
 await assert.rejects(()=>checkIndexes({token:'bad token',config,fetcher:m.fetcher}),/認証/);
 assert.equal(m.requests.length,0);
});

test('uses explicitly listed database defaults without a redundant wildcard GET',async()=>{
 const m=mock({fields:{fields:[...rows,defaults]},defaults:()=>reply({error:'do not call'},400)});
 assert.equal((await checkIndexes({token:'mock-token',config,fetcher:m.fetcher})).match,true);
 assert.equal(m.requests.length,4);
 assert.ok(m.requests.every(r=>!new URL(r.url).pathname.endsWith('/fields/*')));
 assert.equal((await run({fields:{fields:[...rows,defaults,defaults]}})).match,false);
 assert.equal((await run({fields:{fields:[...rows,{...defaults,indexConfig:{indexes:[]}}]}})).match,false);
});
test('reports every failed stage and never prints response body or thrown transport text',async()=>{
 const m=mock({indexes:()=>reply({error:'secret body'},400),ttl:()=>reply({error:'secret body'},403),
  operations:()=>{throw Error('secret transport')},defaults:()=>reply({error:'secret default'},404)});
 await assert.rejects(()=>checkIndexes({token:'mock-token',config,fetcher:m.fetcher}),e=>{
  assert.match(e.message,/composite: .*HTTP 400/);
  assert.match(e.message,/overrides: read-ok/);
  assert.match(e.message,/ttl: .*HTTP 403/);
  assert.match(e.message,/operations: .*接続できません/);
  assert.match(e.message,/defaults: .*HTTP 404/);
  assert.doesNotMatch(e.message,/secret|mock-token|https:/);
  return true;
 });
 assert.equal(m.requests.length,5);
});
test('default missing from overrides still requires successful dedicated GET',async()=>{
 await assert.rejects(()=>run({defaults:()=>reply({error:'secret'},400)}),/defaults: .*HTTP 400/);
});

test('collection-wide GET uses default page size and keeps exhaustive paging',async()=>{
 const m=mock({fields:u=>u.searchParams.has('pageToken')?reply({fields:rows.slice(2)}):reply({fields:rows.slice(0,2),nextPageToken:'continue'})});
 assert.equal((await checkIndexes({token:'mock-token',config,fetcher:m.fetcher})).match,true);
 const urls=m.requests.map(r=>new URL(r.url));
 assert.ok(urls.filter(u=>u.pathname.includes('/collectionGroups/-/')).every(u=>!u.searchParams.has('pageSize')));
 assert.ok(urls.some(u=>u.searchParams.get('pageToken')==='continue'));
});
test('three collection list HTTP 400 responses may use complete fixed read-only CLI results',async()=>{
 const m=mock({indexes:()=>reply({},400),fields:()=>reply({},400),ttl:()=>reply({},400)});
 const calls=[];
 const result=await checkIndexes({token:'mock-token',config,fetcher:m.fetcher,cliList:async stage=>{calls.push(stage);return stage==='overrides'?[...rows,defaults]:[]}});
 assert.equal(result.match,true);
 assert.deepEqual([...calls].sort(),['composite','overrides','ttl']);
 assert.deepEqual(result.collectionListSources,{composite:'gcloud',overrides:'gcloud',ttl:'gcloud',operations:'rest'});
 const mismatch=await checkIndexes({token:'mock-token',config,fetcher:m.fetcher,
  cliList:async stage=>stage==='overrides'?rows:stage==='ttl'?[{name:rows[0].name,ttlConfig:{state:'ACTIVE'}}]:[]});
 assert.equal(mismatch.match,false);
});
test('permission denial, invalid data and incomplete CLI output never pass',async()=>{
 let calls=0;
 for(const status of [401,403,404,500]){
  const m=mock({indexes:()=>reply({},status)});
  await assert.rejects(()=>checkIndexes({token:'mock-token',config,fetcher:m.fetcher,cliList:async()=>{calls++;return []}}),new RegExp('HTTP '+status));
 }
 assert.equal(calls,0);
 const m=mock({fields:()=>reply({},400)});
 for(const rows of [{},Array(10001).fill({}),[null]]){
  await assert.rejects(()=>checkIndexes({token:'mock-token',config,fetcher:m.fetcher,cliList:async()=>rows}),/不完全または不正/);
 }
 await assert.rejects(()=>checkIndexes({token:'mock-token',config,fetcher:m.fetcher,cliList:async()=>{throw Error('secret')}}),e=>/gcloud一覧も失敗/.test(e.message)&&!e.message.includes('secret'));
});
test('CLI uses only three fixed commands and project, never prints raw CLI output on failure',async()=>{
 const commands=[];
 for(const stage of ['composite','overrides','ttl'])assert.deepEqual(await gcloudList(stage,async (command,args,options)=>{
  commands.push(args.slice(0,4));
  assert.equal(command,'gcloud');assert.equal(options.shell,false);
  assert.deepEqual(args.slice(4),['--project=shinseikatsu-a8922','--database=(default)','--limit=10001','--format=json','--quiet']);
  return {stdout:'[]'};
 }),[]);
 assert.deepEqual(commands,[['firestore','indexes','composite','list'],['firestore','indexes','fields','list'],['firestore','fields','ttls','list']]);
 await assert.rejects(()=>gcloudList('delete',async()=>{throw Error('wrong')}),/許可されていない/);
 await assert.rejects(()=>gcloudList('ttl',async()=>{throw Error('secret')}),e=>!e.message.includes('secret'));
 await assert.rejects(()=>gcloudList('ttl',async()=>({stdout:'secret malformed'})),e=>!e.message.includes('secret'));
});
