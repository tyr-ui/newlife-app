import {test} from 'node:test';
import assert from 'node:assert/strict';
import {recordKey} from '../src/model.js';
import {encodeReferenceEnvelope,decodeReferenceEnvelope} from '../src/event-reference-envelope.js';

const key=recordKey('items','item-1');
const baseContext={scope:'shared',eventIds:new Set(['ev-1']),recordKeys:new Set([key])};
const baseValue={version:1,scope:'shared',links:[{eventId:'ev-1',kind:'items',recordId:'item-1'}],allocations:[]};

test('contextのscope不正やeventIds・recordKeysがSetでない場合、ownerUidの過不足で例外になる',()=>{
 assert.throws(()=>encodeReferenceEnvelope(baseValue,{...baseContext,scope:'public'}));
 assert.throws(()=>encodeReferenceEnvelope(baseValue,{...baseContext,eventIds:['ev-1']}));
 assert.throws(()=>encodeReferenceEnvelope(baseValue,{...baseContext,recordKeys:[key]}));
 assert.throws(()=>encodeReferenceEnvelope({...baseValue,scope:'personal',ownerUid:'u-1'},{...baseContext,scope:'personal',ownerUid:''}));
 assert.throws(()=>encodeReferenceEnvelope(baseValue,{...baseContext,ownerUid:'u-1'}));
});

test('version違い・scope不一致・余分や欠落キー・非配列・451件上限超えで例外になる',()=>{
 assert.throws(()=>encodeReferenceEnvelope({...baseValue,version:2},baseContext));
 assert.throws(()=>encodeReferenceEnvelope({...baseValue,scope:'personal'},baseContext));
 assert.throws(()=>encodeReferenceEnvelope({...baseValue,extra:true},baseContext));
 const {allocations:_,...missing}=baseValue;
 assert.throws(()=>encodeReferenceEnvelope(missing,baseContext));
 assert.throws(()=>encodeReferenceEnvelope({...baseValue,links:{}},baseContext));
 assert.throws(()=>encodeReferenceEnvelope({...baseValue,allocations:{}},baseContext));
 const manyKeys=Array.from({length:451},(_,i)=>recordKey('items',`item-${i}`));
 const manyLinks=Array.from({length:451},(_,i)=>({eventId:'ev-1',kind:'items',recordId:`item-${i}`}));
 assert.throws(()=>encodeReferenceEnvelope({...baseValue,links:manyLinks},{...baseContext,recordKeys:new Set(manyKeys)}));
});

test('linkのkind不正・recordId空白・eventId形式不正（空白や129文字）で例外になる',()=>{
 assert.throws(()=>encodeReferenceEnvelope({...baseValue,links:[{eventId:'ev-1',kind:'notes',recordId:'item-1'}]},baseContext));
 assert.throws(()=>encodeReferenceEnvelope({...baseValue,links:[{eventId:'ev-1',kind:'items',recordId:'   '}]},baseContext));
 assert.throws(()=>encodeReferenceEnvelope({...baseValue,links:[{eventId:'ev 1',kind:'items',recordId:'item-1'}]},{...baseContext,eventIds:new Set(['ev 1'])}));
 const longId='a'.repeat(129);
 assert.throws(()=>encodeReferenceEnvelope({...baseValue,links:[{eventId:longId,kind:'items',recordId:'item-1'}]},{...baseContext,eventIds:new Set([longId])}));
});

test('decodeの非文字列・不正JSON・空linksとallocationsの往復を検証する',()=>{
 assert.throws(()=>decodeReferenceEnvelope(123,baseContext));
 assert.throws(()=>decodeReferenceEnvelope('{invalid',baseContext));
 const empty={version:1,scope:'shared',links:[],allocations:[]};
 assert.deepEqual(decodeReferenceEnvelope(encodeReferenceEnvelope(empty,baseContext),baseContext),empty);
});
