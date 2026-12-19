import {test} from 'node:test';import assert from 'node:assert/strict';
import {validateNotebookBackup,planNotebookRestore,stageNotebookRestore,LIMITS,FORMAT,CONSISTENCY,ORDER} from '../experiments/notebook-candidate-backup.js';
const source={projectId:'demo-newlife-notebook-candidate-ui',groupPath:'newlifeGroups/shared',namespace:'notebook'};
const time={seconds:1700000000,nanoseconds:0},m=(id,body='本文')=>({id,body,author:'trial-a',createdAt:time});
const t=(id,messages=[])=>({id,name:'テーマ',createdBy:'trial-a',createdAt:time,messages});
const data=topics=>({format:FORMAT,version:1,consistency:CONSISTENCY,order:ORDER,exportedAt:'2026-12-12T00:00:00.000Z',exportedBy:'trial-a',source,topics});
const json=topics=>JSON.stringify(data(topics));
test('連絡帳バックアップは全件形式・来歴・順序・環境・重複を厳格に確認',()=>{
 const valid=data([t('a',[m('a'),m('b')]),t('b',[m('a')])]);assert.deepEqual(validateNotebookBackup(JSON.stringify(valid),source),valid);
 for(const bad of [{...valid,version:2},{...valid,exportedAt:'2026-02-30T00:00:00.000Z'},{...valid,source:{...source,projectId:'demo-other'}},{...valid,extra:1},data([t('a'),t('a')]),data([t('b'),t('a')]),data([t('a',[m('b'),m('a')])]),data([t('a',[m('a'),m('a')])]),data([t('a',[{...m('a'),createdAt:{seconds:1,nanoseconds:1e9}}])]),data([t('a',[m('a','x'.repeat(4001))])]),data([t('__proto__',[{...m('a'),author:''}])])])assert.throws(()=>validateNotebookBackup(JSON.stringify(bad),source));
 assert.throws(()=>validateNotebookBackup('x'.repeat(LIMITS.bytes+1),source));assert.throws(()=>validateNotebookBackup('{}',source));assert.throws(()=>validateNotebookBackup('{',source));
});
test('復元の事前比較は同一・欠損・競合を分離して書き込まない',()=>{
 const backup=json([t('a',[m('a'),m('b'),m('c')]),t('b',[m('a')])]),current=json([t('a',[m('a'),m('b','別内容'),m('z')]),t('z')]);
 assert.deepEqual(planNotebookRestore(backup,current,source),{topics:{missing:1,identical:1,conflict:0},messages:{missing:2,identical:1,conflict:1},blocked:true,writeCount:0});
 assert.deepEqual(planNotebookRestore(backup,backup,source),{topics:{missing:0,identical:2,conflict:0},messages:{missing:0,identical:4,conflict:0},blocked:false,writeCount:0});
 assert.equal(planNotebookRestore(backup,json([]),source).messages.missing,4);
 assert.throws(()=>planNotebookRestore(backup,current,{...source,projectId:'demo-other'}));
});

test('復元候補は欠損だけ補完し現在側の新着・元作者・時刻を保持する',()=>{
 const backup=json([t('a',[m('a'),m('b')]),t('b',[m('a')])]);
 const current=json([t('a',[m('a'),m('z')]),t('z',[m('z')])]);
 const reviewed=JSON.parse(current);reviewed.exportedAt='2026-12-12T01:00:00.000Z';reviewed.exportedBy='trial-b';
 const staged=stageNotebookRestore(backup,current,JSON.stringify(reviewed),source);
 assert.equal(staged.writeCount,0);assert.equal(staged.addedTopics,1);assert.equal(staged.addedMessages,2);
 assert.deepEqual(staged.topics,[t('a',[m('a'),m('b'),m('z')]),t('b',[m('a')]),t('z',[m('z')])]);
 assert.deepEqual(JSON.parse(current).topics,[t('a',[m('a'),m('z')]),t('z',[m('z')])]);
 const merged=JSON.stringify(data(staged.topics));
 assert.equal(stageNotebookRestore(backup,merged,merged,source).addedMessages,0);
 assert.equal(stageNotebookRestore(backup,merged,merged,source).addedTopics,0);
});
test('比較後の新着・欠損・競合・結合時の上限超過を拒否する',()=>{
 const backup=json([t('a',[m('a'),m('b')])]),current=json([t('a',[m('a')])]);
 assert.throws(()=>stageNotebookRestore(backup,current,json([t('a',[m('a'),m('z')])]),source),/変化/);
 assert.throws(()=>stageNotebookRestore(backup,current,json([]),source),/変化/);
 const conflict=json([t('a',[m('a','変更済み')])]);
 assert.throws(()=>stageNotebookRestore(backup,conflict,conflict,source),/競合/);
 const makeTopics=prefix=>Array.from({length:101},(_,i)=>t(prefix+String(i).padStart(3,'0')));
 const old=json(makeTopics('a')),latest=json(makeTopics('z'));
 assert.throws(()=>stageNotebookRestore(old,latest,latest,source),/テーマ数/);
 assert.equal(JSON.parse(latest).topics.length,101);
});


test('形式v2は名称変更・編集・論理削除の情報を保持し、旧形式との比較や削除状態の脱落を拒否する',()=>{
 const topic={...t('a'),nameRevision:1,nameUpdatedBy:'trial-b',nameUpdatedAt:time,messages:[{...m('a','削除済みの元本文'),revision:2,deleted:true,updatedAt:time},{...m('b'),revision:0,deleted:false,updatedAt:null}]};
 const valid={...data([topic]),version:2},raw=JSON.stringify(valid);
 assert.deepEqual(validateNotebookBackup(raw,source),valid);
 assert.equal(planNotebookRestore(raw,raw,source).blocked,false);
 assert.throws(()=>planNotebookRestore(raw,json([t('a',[m('a')])]),source),/異なる/);
 const changed=structuredClone(valid);changed.topics[0].messages[0].deleted=false;
 assert.equal(planNotebookRestore(raw,JSON.stringify(changed),source).blocked,true);
 assert.throws(()=>stageNotebookRestore(raw,raw,JSON.stringify(changed),source),/変化/);
 for(const mutate of [x=>delete x.topics[0].messages[0].deleted,x=>x.topics[0].messages[0].revision=0,x=>x.topics[0].messages[0].body='',x=>x.topics[0].nameUpdatedBy=null,x=>x.topics[0].messages[0].updatedAt=null,x=>x.topics[0].nameRevision=-1]){const bad=structuredClone(valid);mutate(bad);assert.throws(()=>validateNotebookBackup(JSON.stringify(bad),source))}
});


test('連絡帳の候補環境以外のバックアップは来歴を一致させても拒否する',()=>{
 const valid=data([t('a',[m('a')])]);
 for(const invalidSource of [
  {...source,namespace:'notebookTrial'},
  {...source,groupPath:'newlifeGroups/other'},
  {...source,projectId:'shinseikatsu-a8922'},
  {...source,projectId:'demo-newlife-notebook-ui'},
 ]){
  const raw=JSON.stringify({...valid,source:invalidSource});
  assert.throws(()=>validateNotebookBackup(raw,invalidSource),/別のグループまたは試験環境/);
  assert.throws(()=>planNotebookRestore(raw,raw,invalidSource),/別のグループまたは試験環境/);
 }
 const other={...source,projectId:'demo-newlife-notebook-candidate-other'};
 const raw=JSON.stringify({...valid,source:other});
 assert.throws(()=>validateNotebookBackup(raw,source),/別のグループまたは試験環境/);
 assert.throws(()=>stageNotebookRestore(raw,JSON.stringify(valid),JSON.stringify(valid),source),/別のグループまたは試験環境/);
 assert.deepEqual(validateNotebookBackup(JSON.stringify(valid),source),valid);
});


test('本番用アーカイブと隔離用アーカイブは同じデータでも相互に受理しない',async()=>{
 const {LIVE_FORMAT,validateNotebookArchive}=await import('../src/notebook-archive.js');
 const production={...source,projectId:'shinseikatsu-a8922'},emulator={...source,projectId:'demo-newlife'};
 const trial=data([t('a',[m('a')])]);
 const real={...trial,format:LIVE_FORMAT,source:production};
 assert.deepEqual(validateNotebookArchive(JSON.stringify(real),production,LIVE_FORMAT),real);
 assert.throws(()=>validateNotebookBackup(JSON.stringify(real),production));
 assert.throws(()=>validateNotebookArchive(JSON.stringify(trial),source,LIVE_FORMAT));
 assert.throws(()=>validateNotebookArchive(JSON.stringify(real),emulator,LIVE_FORMAT));
 assert.throws(()=>validateNotebookArchive(JSON.stringify({...real,source:{...production,groupPath:'newlifeGroups/other'}}),{...production,groupPath:'newlifeGroups/other'},LIVE_FORMAT));
 const fake={...real,source:emulator};assert.deepEqual(validateNotebookArchive(JSON.stringify(fake),emulator,LIVE_FORMAT),fake);
 assert.throws(()=>validateNotebookBackup(JSON.stringify(fake),emulator));
});

test('本番・隔離のストア入口は別のFirebase projectを接続前に拒否',async()=>{
 const {createLiveNotebook}=await import('../src/live-notebook-store.js');
 const {createCandidateNotebook}=await import('../experiments/notebook-candidate.js');
 const db=projectId=>({app:{options:{projectId}}});
 for(const id of ['demo-newlife-notebook-candidate-ui','futarikakeibo-f281b','demo-newlife',''])assert.throws(()=>createLiveNotebook(db(id),'user'),/接続先/);
 assert.throws(()=>createLiveNotebook(db('demo-newlife'),'user',{emulator:true}),/開発環境/);
 assert.throws(()=>createLiveNotebook(db('shinseikatsu-a8922'),''),/ログイン/);
 assert.throws(()=>createCandidateNotebook(db('shinseikatsu-a8922'),'user'),/隔離試験/);
});
