import {test} from 'node:test';
import assert from 'node:assert/strict';
import {buildLiveConsultation} from '../src/live-ai-consult.js';
const rows=[{key:'item-1',kind:'items',data:{name:'架空購入品',estimatedPrice:1200,note:'PRIVATE_NOTE',url:'https://example.invalid/SECRET',ownerUid:'PRIVATE_UID'}},{key:'item-2',kind:'items',data:{name:'非選択の記録'}},{key:'contact-1',kind:'contacts',data:{name:'PRIVATE_CONTACT'}},{key:'deleted',kind:'items',deleted:true,data:{name:'DELETED'}}];
const base={purpose:'budget',scope:'live-selected',rows,selected:['item-1'],meta:{timezone:'Asia/Tokyo'}};
test('実記録相談は明示選択と許可項目に限定し名称を初期状態で省く',()=>{
 const text=buildLiveConsultation(base);
 assert.ok(text.includes('項目番号'));
 assert.ok(!text.includes('架空購入品'));
 assert.ok(buildLiveConsultation({...base,includeNames:true}).includes('架空購入品'));
 for(const secret of ['PRIVATE_NOTE','PRIVATE_UID','SECRET','PRIVATE_CONTACT','非選択の記録','item-1','DELETED'])assert.ok(!buildLiveConsultation({...base,includeNames:true}).includes(secret),secret);
});
test('対象なし、対象外、削除、重複、範囲の不一致は相談文を作らない',()=>{
 for(const selected of [[],['contact-1'],['deleted'],['missing'],['item-1','item-1'],['item-1','contact-1'],Array.from({length:21},(_,i)=>String(i))])assert.equal(buildLiveConsultation({...base,selected}),'');
 assert.equal(buildLiveConsultation({...base,scope:'review-demo'}),'');
 assert.equal(buildLiveConsultation({...base,purpose:'invalid'}),'');
});

test('自由相談は明示入力だけでも作成でき、未選択記録を含めない',()=>{
 const args={...base,purpose:'free',selected:[],question:'旅行の準備について相談'};
 const text=buildLiveConsultation(args);assert.ok(text.includes(args.question));assert.ok(!text.includes('架空購入品'));assert.ok(!text.includes('PRIVATE'));
 for(const purpose of ['meal','finance','travel','contract'])assert.ok(buildLiveConsultation({...args,purpose}));
 assert.equal(buildLiveConsultation({...args,question:' '}),'');assert.equal(buildLiveConsultation({...args,question:'a'.repeat(2001)}),'');
 assert.equal(buildLiveConsultation({...args,purpose:'budget'}),'');
});
