import {test} from 'node:test';
import assert from 'node:assert/strict';
import {recordKey} from '../src/model.js';
import {encodeReferenceEnvelope,decodeReferenceEnvelope} from '../src/event-reference-envelope.js';
const key=recordKey('items','i/1'),taskKey=recordKey('tasks','t');
const context={scope:'shared',eventIds:new Set(['a','b']),recordKeys:new Set([key,taskKey])};
const links=[{eventId:'a',kind:'items',recordId:'i/1'},{eventId:'b',kind:'items',recordId:'i/1'},{eventId:'a',kind:'tasks',recordId:'t'}];
const value={version:1,scope:'shared',links,allocations:[{eventId:'a',recordId:'i/1'}]};
test('複数参照と一意の計上先を往復する。計上なしは許可する',()=>{
 assert.deepEqual(decodeReferenceEnvelope(encodeReferenceEnvelope(value,context),context),value);
 const unassigned={...value,allocations:[]};
 assert.deepEqual(decodeReferenceEnvelope(encodeReferenceEnvelope(unassigned,context),context),unassigned);
 assert.throws(()=>encodeReferenceEnvelope({...value,links:[...links,links[0]]},context));
 assert.throws(()=>encodeReferenceEnvelope({...value,allocations:[...value.allocations,{eventId:'b',recordId:'i/1'}]},context));
 assert.throws(()=>encodeReferenceEnvelope({...value,links:links.slice(1)},context));
 assert.throws(()=>encodeReferenceEnvelope({...value,allocations:[{eventId:'a',recordId:'t'}]},context));
});
test('保存境界が許可していないイベントと記録、別の本人領域、未知の項目を拒否する',()=>{
 const personal={...value,scope:'personal',ownerUid:'member-a'};
 const own={...context,scope:'personal',ownerUid:'member-a'};
 assert.deepEqual(decodeReferenceEnvelope(encodeReferenceEnvelope(personal,own),own),personal);
 assert.throws(()=>encodeReferenceEnvelope(personal,context));
 assert.throws(()=>encodeReferenceEnvelope(personal,{...own,ownerUid:'member-b'}));
 assert.throws(()=>encodeReferenceEnvelope(value,{...context,eventIds:new Set(['a'])}));
 assert.throws(()=>encodeReferenceEnvelope(value,{...context,recordKeys:new Set([taskKey])}));
 assert.throws(()=>encodeReferenceEnvelope({...value,ownerUid:'member-a'},context));
 assert.throws(()=>encodeReferenceEnvelope({...value,links:[{...links[0],title:'private'}]},context));
});
