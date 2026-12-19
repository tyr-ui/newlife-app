import { test } from 'node:test'
import assert from 'node:assert/strict'
import { classifyChanges, hostingOnly, validatePublicConfig, reviewedDevDependencyPatch, isProtectedHostingPath } from './auto-hosting.mjs'
const css='src/style.css'
test('only an existing stylesheet modification plus optional known docs can publish',()=>{
  assert.equal(classifyChanges('M\0'+css+'\0'),true)
  assert.equal(classifyChanges('M\0README.md\0M\0'+css+'\0'),true)
  for(const path of ['firestore.rules','firestore.indexes.json','package-lock.json','package.json','src/main.jsx','public/app.mjs','.github/workflows/verify.yml','scripts/auto-hosting.mjs','unknown.css']){
    assert.equal(classifyChanges('M\0'+css+'\0M\0'+path+'\0'),false)
  }
  assert.equal(classifyChanges('M\0README.md\0'),false)
  assert.equal(classifyChanges(''),false)
  assert.equal(classifyChanges('D\0'+css+'\0'),false)
  assert.equal(classifyChanges('A\0'+css+'\0'),false)
  assert.throws(()=>classifyChanges('M\0'+css))
})
test('production configuration is pinned and deploy configuration omits rules and hooks',()=>{
  const config={projectId:'shinseikatsu-a8922',appId:'1:648692031563:web:abc123',messagingSenderId:'648692031563',authDomain:'shinseikatsu-a8922.firebaseapp.com',apiKey:'test-only'}
  assert.equal(validatePublicConfig(config),config)
  assert.throws(()=>validatePublicConfig({...config,projectId:'other'}))
  assert.throws(()=>validatePublicConfig({...config,appId:'1:123:web:abc'}))
  const headers=[{source:'**',headers:[{key:'Cache-Control',value:'no-cache'}]}]
  assert.deepEqual(hostingOnly({firestore:{rules:'firestore.rules'},hosting:{public:'dist',target:'old',predeploy:'build',postdeploy:'anything',headers}}),{hosting:{public:'dist',headers,site:'shinseikatsu-a8922'}})
  assert.throws(()=>hostingOnly({hosting:{public:'wrong'}}))
  assert.throws(()=>hostingOnly({hosting:{public:'dist',rewrites:[]}}))
})

import { execFileSync } from 'node:child_process'
import { mkdtempSync, mkdirSync, readFileSync, writeFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, dirname } from 'node:path'
import { fileURLToPath, URL } from 'node:url'
import process from 'node:process'
test('actual git baseline gate stops inactive, risky, and non-ancestor revisions',()=>{
  const dir=mkdtempSync(join(tmpdir(),'auto-hosting-test-'))
  try{
    const git=(...args)=>execFileSync('git',args,{cwd:dir,encoding:'utf8',stdio:['ignore','pipe','pipe']}).trim()
    const script=fileURLToPath(new URL('./auto-hosting.mjs',import.meta.url))
    git('init','-q');git('config','user.name','Fixture');git('config','user.email','fixture@example.invalid')
    mkdirSync(dirname(join(dir,css)),{recursive:true})
    writeFileSync(join(dir,css),'body{}')
    writeFileSync(join(dir,'package-lock.json'),'{}')
    git('add','.');git('commit','-qm','baseline')
    const base=git('rev-parse','HEAD'),out=join(dir,'.output')
    const gate=()=>{writeFileSync(out,'');execFileSync(process.execPath,[script,'gate'],{cwd:dir,env:{...process.env,GITHUB_SHA:git('rev-parse','HEAD'),GITHUB_OUTPUT:out},stdio:['ignore','pipe','pipe']});return readFileSync(out,'utf8')}
    assert.match(gate(),/^eligible=false/)
    git('update-ref','refs/remotes/origin/hosting-approved-base',base)
    assert.match(gate(),/^eligible=false/)
    writeFileSync(join(dir,css),'body{margin:0}');git('add',css);git('commit','-qm','css')
    assert.match(gate(),/^eligible=true/)
    const unrelated=git('commit-tree',git('rev-parse','HEAD^{tree}'),'-m','unrelated')
    git('update-ref','refs/remotes/origin/hosting-approved-base',unrelated)
    assert.match(gate(),/^eligible=false/)
    git('update-ref','refs/remotes/origin/hosting-approved-base',base)
    writeFileSync(join(dir,'firestore.rules'),'fixture');git('add','firestore.rules');git('commit','-qm','rules')
    assert.match(gate(),/^eligible=false/)
    // An explicit approval must not bypass a production Rules change.
    git('update-ref','refs/remotes/origin/hosting-approved-release',git('rev-parse','HEAD'))
    assert.match(gate(),/^eligible=false/)
    git('rm','firestore.rules');git('commit','-qm','restore rules baseline')
    writeFileSync(join(dir,'src','fixture.js'),'export const fixture=1');git('add','src/fixture.js');git('commit','-qm','reviewed feature')
    // An exact tree approval permits a reviewed application change.
    const reviewed=git('rev-parse','HEAD')
    git('update-ref','refs/remotes/origin/hosting-approved-release',reviewed)
    assert.match(gate(),/^eligible=true/)
    assert.match(gate(),new RegExp('approved_release='+reviewed))
    writeFileSync(join(dir,css),'body{color:red}');git('add',css);git('commit','-qm','unreviewed')
    assert.match(gate(),/^eligible=false/)
    git('update-ref','refs/remotes/origin/hosting-approved-release',git('rev-parse','HEAD'))
    assert.match(gate(),/^eligible=true/)
    git('update-ref','refs/remotes/origin/hosting-approved-base',unrelated)
    assert.match(gate(),/^eligible=false/)
    git('update-ref','refs/remotes/origin/hosting-approved-base',base)
    writeFileSync(join(dir,'package-lock.json'),'{"unreviewed":true}');git('add','package-lock.json');git('commit','-qm','unreviewed lock')
    git('update-ref','refs/remotes/origin/hosting-approved-release',git('rev-parse','HEAD'))
    assert.match(gate(),/^eligible=false/)
    git('checkout',base,'--','package-lock.json');git('commit','-qm','restore lock')
    writeFileSync(join(dir,'package.json'),'{"scripts":{"preinstall":"unreviewed"}}');git('add','package.json');git('commit','-qm','unreviewed package')
    git('update-ref','refs/remotes/origin/hosting-approved-release',git('rev-parse','HEAD'))
    assert.match(gate(),/^eligible=false/)
    git('rm','package-lock.json');git('commit','-qm','remove lock')
    assert.match(gate(),/^eligible=false/)
  }finally{rmSync(dir,{recursive:true,force:true})}
})

test('exact tree approval cannot bypass protected paths, including gate changes and renames',()=>{
  const dir=mkdtempSync(join(tmpdir(),'auto-hosting-protected-'))
  try{
    const git=(...args)=>execFileSync('git',args,{cwd:dir,encoding:'utf8',stdio:['ignore','pipe','pipe']}).trim()
    const script=fileURLToPath(new URL('./auto-hosting.mjs',import.meta.url))
    const put=(path,body)=>{mkdirSync(dirname(join(dir,path)),{recursive:true});writeFileSync(join(dir,path),body)}
    const protectedPaths=['firestore.rules','firestore.indexes.json','firebase.json','firebase.production.example.json','.firebaserc','src/firebase.js','src/schema.js','src/store.js','vite.config.js','.github/workflows/verify.yml','.github/actions/release/action.yml','scripts/auto-hosting.mjs','scripts/ledger-web-config.mjs','scripts/setup-github-wif.sh','src/auth/session.js','src/permissions.js','src/migrations/v2.js','src/shared-fixed-cost-connection.js','src/shared-fixed-cost-mode.js','src/ledger-redirect-intent.js','experiments/shared-fixed-cost-edit.js','experiments/shared-fixed-cost-read.js','src/model.js','src/snapshot-rows.js','src/live-notebook-store.js','src/notebook-store.js','src/notebook-archive.js','experiments/notebook-candidate.js','experiments/notebook-candidate-backup.js','experiments/notebook-production.rules.fragment','.env','.env.local','nested/.env.production','test-config.json','config/test-config.js','src/oauth-callback.js','src/session-store.js','src/token-store.js','src/credentials.json','src/login-page.jsx','src/user-schema.js','src/data-migration.js','src/foo-migrations.js','playwright.config.js','vitest.config.js','jest.config.cjs','tsconfig.json','tsconfig.app.json','src/auth_service.js','src/user_schema.js']
    git('init','-q');git('config','user.name','Fixture');git('config','user.email','fixture@example.invalid')
    put(css,'body{}');put('package-lock.json','{}')
    for(const path of protectedPaths){assert.equal(isProtectedHostingPath(path),true,path);put(path,'baseline')}
    git('add','.');git('commit','-qm','baseline')
    const base=git('rev-parse','HEAD'),out=join(dir,'.output')
    git('update-ref','refs/remotes/origin/hosting-approved-base',base)
    const gate=()=>{writeFileSync(out,'');execFileSync(process.execPath,[script,'gate'],{cwd:dir,env:{...process.env,GITHUB_SHA:git('rev-parse','HEAD'),GITHUB_OUTPUT:out},stdio:['ignore','pipe','pipe']});return readFileSync(out,'utf8')}
    const approve=()=>git('update-ref','refs/remotes/origin/hosting-approved-release',git('rev-parse','HEAD'))
    for(const path of protectedPaths){
      git('reset','--hard',base);put(path,'changed');git('add',path);git('commit','-qm','protected change');approve()
      assert.match(gate(),/^eligible=false/,path)
    }
    git('reset','--hard',base);put('.github/workflows/new.yml','added');git('add','.github/workflows/new.yml');git('commit','-qm','new workflow');approve();assert.match(gate(),/^eligible=false/)
    git('reset','--hard',base);git('rm','scripts/auto-hosting.mjs');git('commit','-qm','remove gate');approve();assert.match(gate(),/^eligible=false/)
    git('reset','--hard',base);git('mv','src/schema.js','src/fixture.js');git('commit','-qm','rename protected schema');approve();assert.match(gate(),/^eligible=false/)
    git('reset','--hard',base);put('src/review-concept.jsx','reviewed UI');git('add','src/review-concept.jsx');git('commit','-qm','reviewed UI');approve();assert.match(gate(),/^eligible=true/)
    put(css,'body{margin:0}');git('add',css);git('commit','-qm','unreviewed additional change');assert.match(gate(),/^eligible=false/)
    git('reset','--hard',base);put(css,'body{margin:0}');git('add',css);git('commit','-qm','CSS only');assert.match(gate(),/^eligible=true/)
  }finally{rmSync(dir,{recursive:true,force:true})}
})

test('only exact reviewed security dependency blobs can pass the package check',()=>{
  const reviewed=["18d0dd1c476e8d15429d4a9bd56e1b4efb1ebbdd","e4b66ed1acaf55675fe91a116e98fd09c1105f6a","18d0dd1c476e8d15429d4a9bd56e1b4efb1ebbdd","6401af2795d894668c24283ec3dfa4f69ebe0cce"];
  assert.equal(reviewedDevDependencyPatch(...reviewed),true);
  for(let i=0;i<reviewed.length;i++){const altered=[...reviewed];altered[i]='0'.repeat(40);assert.equal(reviewedDevDependencyPatch(...altered),false)}
  assert.equal(reviewedDevDependencyPatch(...reviewed.slice(0,3)),false);
  assert.equal(reviewedDevDependencyPatch(reviewed[2],reviewed[3],reviewed[0],reviewed[1]),false);
});

import {ledgerBuildEnv,loadLedgerBuildEnv} from './ledger-web-config.mjs';
test('ledger build configuration is pinned; disabled mode makes no request',async()=>{
 const config={projectId:'futarikakeibo-f281b',authDomain:'futarikakeibo-f281b.firebaseapp.com',messagingSenderId:'934078784519',appId:'1:934078784519:web:abcd',apiKey:'fixture'};
 const expected={VITE_LEDGER_API_KEY:'fixture',VITE_LEDGER_APP_ID:config.appId};
 assert.deepEqual(ledgerBuildEnv(config),expected);
 for(const bad of [{projectId:'other'},{authDomain:'other.firebaseapp.com'},{messagingSenderId:'123'},{appId:'1:123:web:abc'},{apiKey:''}])assert.throws(()=>ledgerBuildEnv({...config,...bad}));
 assert.deepEqual(await loadLedgerBuildEnv(()=>{throw Error('unexpected fetch')},'disabled'),{VITE_LEDGER_API_KEY:'',VITE_LEDGER_APP_ID:''});
 assert.deepEqual(await loadLedgerBuildEnv(async(url,options)=>{assert.equal(url,'https://futarikakeibo-f281b.web.app/__/firebase/init.json');assert.equal(options.redirect,'error');return {ok:true,json:async()=>config}},'read-only'),expected);
 await assert.rejects(loadLedgerBuildEnv(async()=>({ok:false}),'read-only'));
});


test('approval history preserves exact reviewed tree across squash merges without force updates',()=>{
 const dir=mkdtempSync(join(tmpdir(),'auto-hosting-approval-history-'))
 try{
  const git=(...args)=>execFileSync('git',args,{cwd:dir,encoding:'utf8',stdio:['ignore','pipe','pipe']}).trim()
  const script=fileURLToPath(new URL('./auto-hosting.mjs',import.meta.url))
  const baseRef='refs/remotes/origin/hosting-approved-base',releaseRef='refs/remotes/origin/hosting-approved-release'
  const out=join(dir,'.output')
  const gate=()=>{writeFileSync(out,'');execFileSync(process.execPath,[script,'gate'],{cwd:dir,env:{...process.env,GITHUB_SHA:git('rev-parse','HEAD'),GITHUB_OUTPUT:out},stdio:['ignore','pipe','pipe']});return readFileSync(out,'utf8')}
  const tree=ref=>git('rev-parse',ref+'^{tree}')
  const commit=(parent,source,message)=>git('commit-tree',tree(source),'-p',parent,'-m',message)
  const put=(path,body)=>{mkdirSync(dirname(join(dir,path)),{recursive:true});writeFileSync(join(dir,path),body)}
  git('init','-q');git('config','user.name','Fixture');git('config','user.email','fixture@example.invalid')
  put(css,'body{}');put('package-lock.json','{}');put('firestore.rules','baseline')
  git('add','.');git('commit','-qm','baseline')
  const initial=git('rev-parse','HEAD')
  git('update-ref',baseRef,initial)
  put('src/fixture.js','export const fixture=1');git('add','src/fixture.js');git('commit','-qm','first reviewed PR')
  const first=git('rev-parse','HEAD')
  git('update-ref',releaseRef,first)
  const published=commit(initial,first,'first squash')
  git('reset','--hard',published)
  assert.notEqual(published,first);assert.equal(tree(published),tree(first));assert.match(gate(),/^eligible=true/)
  // Advance only after the first simulated release, then prepare the next exact tree.
  git('update-ref',baseRef,published,initial)
  put('src/fixture.js','export const fixture=2');git('add','src/fixture.js');git('commit','-qm','second reviewed PR')
  const reviewed=git('rev-parse','HEAD')
  assert.throws(()=>git('merge-base','--is-ancestor',first,reviewed))
  const record=git('commit-tree',tree(reviewed),'-p',first,'-p',reviewed,'-m','fixture independent review record')
  git('merge-base','--is-ancestor',first,record);git('merge-base','--is-ancestor',reviewed,record)
  assert.equal(tree(record),tree(reviewed))
  // A stale writer cannot replace a newer approval record.
  assert.throws(()=>git('update-ref',releaseRef,record,initial))
  git('update-ref',releaseRef,record,first)
  const nextMain=commit(published,reviewed,'second squash')
  git('reset','--hard',nextMain)
  assert.equal(tree(nextMain),tree(reviewed));git('merge-base','--is-ancestor',published,nextMain)
  assert.match(gate(),/^eligible=true/);assert.match(gate(),new RegExp('approved_release='+record))
  put('src/fixture.js','export const fixture=3');git('add','src/fixture.js');git('commit','-qm','unreviewed addition')
  assert.match(gate(),/^eligible=false/)
  // Even an exact tree held by an approval record cannot bypass protected paths.
  git('reset','--hard',nextMain)
  put('firestore.rules','changed');git('add','firestore.rules');git('commit','-qm','protected change')
  const risky=git('rev-parse','HEAD'),riskyRecord=git('commit-tree',tree(risky),'-p',record,'-p',risky,'-m','fixture protected approval')
  git('update-ref',releaseRef,riskyRecord,record)
  assert.equal(tree(riskyRecord),tree(risky));assert.match(gate(),/^eligible=false/)
 }finally{rmSync(dir,{recursive:true,force:true})}
})

test('dependency configuration cannot bypass the actual gate even with exact tree approval',()=>{
 const dir=mkdtempSync(join(tmpdir(),'auto-hosting-dependencies-'));
 try{
  const git=(...args)=>execFileSync('git',args,{cwd:dir,encoding:'utf8',stdio:['ignore','pipe','pipe']}).trim();
  const script=fileURLToPath(new URL('./auto-hosting.mjs',import.meta.url));
  const put=(path,body)=>{mkdirSync(dirname(join(dir,path)),{recursive:true});writeFileSync(join(dir,path),body)};
  const protectedPaths=['.npmrc','nested/.npmrc','npm-shrinkwrap.json','nested/package.json','nested/package-lock.json','.gitmodules','.gitattributes','.yarnrc.yml','yarn.lock','pnpm-lock.yaml','pnpm-workspace.yaml','bun.lock','bun.lockb'];
  const ordinary='src/fixture.js',baseRef='refs/remotes/origin/hosting-approved-base',releaseRef='refs/remotes/origin/hosting-approved-release';
  git('init','-q');git('config','user.name','Fixture');git('config','user.email','fixture@example.invalid');
  put(css,'body{}');put('package.json','{}');put('package-lock.json','{}');put(ordinary,'fixture');
  git('add','.');git('commit','-qm','empty configuration baseline');const empty=git('rev-parse','HEAD');
  for(const path of protectedPaths){assert.equal(isProtectedHostingPath(path),true,path);put(path,'fixture '+path)}
  git('add','.');git('commit','-qm','configuration baseline');const populated=git('rev-parse','HEAD');
  const out=join(dir,'.output');
  const check=(base,eligible,label)=>{
   git('update-ref',baseRef,base);
   const head=git('rev-parse','HEAD');
   git('update-ref',releaseRef,head);
   assert.equal(git('rev-parse',releaseRef+'^{tree}'),git('rev-parse','HEAD^{tree}'));
   writeFileSync(out,'');
   const reason=execFileSync(process.execPath,[script,'gate'],{cwd:dir,env:{...process.env,GITHUB_SHA:head,GITHUB_OUTPUT:out},encoding:'utf8',stdio:['ignore','pipe','pipe']});
   assert.match(readFileSync(out,'utf8'),new RegExp('^eligible='+eligible+'\\n'),label);
   if(!eligible)assert.match(reason,/Protected production configuration changed/,label);
  };
  for(const path of protectedPaths){
   git('reset','--hard',empty);put(path,'added');git('add','--',path);git('commit','-qm','add');check(empty,false,'add '+path);
   git('reset','--hard',populated);put(path,'changed');git('add','--',path);git('commit','-qm','modify');check(populated,false,'modify '+path);
   git('reset','--hard',populated);git('rm','--',path);git('commit','-qm','delete');check(populated,false,'delete '+path);
   git('reset','--hard',populated);git('mv','--',path,'src/renamed-config');git('commit','-qm','rename out');check(populated,false,'rename out '+path);
   git('reset','--hard',empty);mkdirSync(dirname(join(dir,path)),{recursive:true});git('mv','--',ordinary,path);git('commit','-qm','rename in');check(empty,false,'rename in '+path);
  }
  // Keep root package paths on the separate existing exact blob exception route.
  assert.equal(isProtectedHostingPath('package.json'),false);
  assert.equal(isProtectedHostingPath('package-lock.json'),false);
  assert.equal(isProtectedHostingPath(ordinary),false);
  git('reset','--hard',populated);put(ordinary,'reviewed UI');git('add',ordinary);git('commit','-qm','reviewed application');check(populated,true,'reviewed application');
  git('reset','--hard',populated);put(css,'body{margin:0}');git('add',css);git('commit','-qm','CSS');check(populated,true,'CSS only');
 }finally{rmSync(dir,{recursive:true,force:true})}
});

test('env, test-config, auth-adjacent and suffixed schema/migration names are protected without matching lookalikes',()=>{
  for(const path of ['.env','.env.local','nested/.env.production','test-config.json','config/test-config.js','test-config/fixture.js','src/oauth.js','src/session.js','src/token.js','src/credential.js','src/login.js','src/user-schema.js','src/data-migration.js','src/app-schema/v2.js','playwright.config.js','playwright.config.ts','vitest.config.js','vitest.unit.config.ts','jest.config.cjs','nested/jest.config.js','tsconfig.json','tsconfig.app.json','src/auth_service.js','src/user_schema.js','src/login_page.js','src/data_migration.js'])assert.equal(isProtectedHostingPath(path),true,path)
  for(const path of ['src/author.js','src/tokenizer.js','src/environment.js','.envrc','src/logins.js','src/fixture.js','src/style.css'])assert.equal(isProtectedHostingPath(path),false,path)
})

// Run the independent, network-free production Rules readback safety tests in the existing CI command.
import './check-notebook-rules.test.mjs';

// Keep the metadata-only check under the same existing CI gate.
import './check-notebook-indexes.test.mjs';

// Inert Rules transition proposal; synthetic inputs only.
import './notebook-rules-transition-plan.test.mjs';
