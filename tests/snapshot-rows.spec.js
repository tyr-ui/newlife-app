import {expect,test} from '@playwright/test';
import {createSnapshotRowsReader} from '../src/snapshot-rows.js';

const snap=(entries,changed=[])=>({
  docs:entries.map(([id,value])=>({id,data:()=>value})),
  docChanges:opts=>{
    expect(opts.includeMetadataChanges).toBe(false);
    return changed.map(id=>({doc:{id}}));
  },
});

test('共有ノートの一覧で、変更があった行だけ再変換する',()=>{
  let decodes=0;
  const read=createSnapshotRowsReader((id,value)=>{decodes++;return {id,...JSON.parse(value)}});
  const entries=Array.from({length:200},(_,i)=>['r'+i,JSON.stringify({count:i})]);
  const first=read(snap(entries));
  expect(decodes).toBe(200);
  expect(read(snap(entries))).toBe(first);
  expect(decodes).toBe(200);
  const reordered=[['new','{"count":9}'],...entries.slice(1).reverse()];
  reordered[1]=['r199','{"count":42}'];
  const next=read(snap(reordered,['r0','new','r199']));
  expect(decodes).toBe(202);
  expect(next.map(r=>r.id)).toEqual(reordered.map(e=>e[0]));
  expect(next[1].count).toBe(42);
  expect(next[2]).toBe(first[198]);
  expect(read(snap(reordered))).toBe(next);
});

test('不正な行があった後は、変更通知がなくても一式を再検証する',()=>{
  const read=createSnapshotRowsReader((id,value)=>({id,...JSON.parse(value)}));
  read(snap([['a','{"ok":true}']]));
  expect(()=>read(snap([['a','broken']],['a']))).toThrow();
  expect(()=>read(snap([['a','broken']]))).toThrow();
  expect(read(snap([['a','{"ok":false}']]))).toEqual([{id:'a',ok:false}]);
  expect(read(snap([],['a']))).toEqual([]);
});
