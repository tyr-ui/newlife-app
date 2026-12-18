import test from 'node:test';
import assert from 'node:assert/strict';
import {projectEventLinks} from '../src/event-record-links.js';

const ev = (id) => ({id});

test('projectEventLinks の入力検証: eventId空白・前後空白、links451件上限、primary非Map、重複・key不一致で例外', () => {
  assert.throws(() => projectEventLinks('', [], []));
  assert.throws(() => projectEventLinks('   ', [], []));
  assert.throws(() => projectEventLinks(' e1 ', [], []));
  assert.throws(() => projectEventLinks('e1', [], [], {}, {}));

  const tooManyLinks = Array.from({length: 451}, (_, i) => ({eventId: 'e1', kind: 'tasks', recordId: `t${i}`}));
  assert.throws(() => projectEventLinks('e1', tooManyLinks, []));

  const dupLinks = [{eventId: 'e1', kind: 'tasks', recordId: 't1'}, {eventId: 'e1', kind: 'tasks', recordId: 't1'}];
  assert.throws(() => projectEventLinks('e1', dupLinks, []));

  const dupRecords = [
    {kind: 'tasks', key: 'tasks~t1', data: {id: 't1', title: 'A'}},
    {kind: 'tasks', key: 'tasks~t1', data: {id: 't1', title: 'B'}},
  ];
  assert.throws(() => projectEventLinks('e1', [], dupRecords));

  const badKeyRecord = [{kind: 'tasks', key: 'tasks~wrong', data: {id: 't1', title: 'A'}}];
  assert.throws(() => projectEventLinks('e1', [], badKeyRecord));
});

test('projectEventLinks のフィルタと不可用: 対象外kind無視、visibleEvents外link除外、missing/deleted は unavailable', () => {
  const records = [
    {kind: 'delivery', key: 'ignored', data: {id: 'd1'}},
    {kind: 'tasks', key: 'tasks~tDel', deleted: true, data: {id: 'tDel', title: '削除済み', completed: false}},
    {kind: 'tasks', key: 'tasks~tHidden', data: {id: 'tHidden', title: '非表示', completed: false}},
  ];
  const links = [
    {eventId: 'e1', kind: 'tasks', recordId: 'tMissing'},
    {eventId: 'e1', kind: 'tasks', recordId: 'tDel'},
    {eventId: 'eHidden', kind: 'tasks', recordId: 'tHidden'},
  ];
  const res = projectEventLinks('e1', links, records, {}, new Map(), [ev('e1')]);
  assert.deepEqual(res.unavailable, [
    {key: 'tasks~tMissing', kind: 'tasks', reason: 'missing'},
    {key: 'tasks~tDel', kind: 'tasks', reason: 'deleted'},
  ]);
  assert.equal(res.uniquePending, 0);
  assert.equal(res.complete, false);
});

test('projectEventLinks の allocation と費用計算: actual負数で例外、estimate文字列数値/小数/負数、4種のallocation', () => {
  const negActual = [{kind: 'items', key: 'items~i0', data: {id: 'i0', name: '負', actualPrice: -1}}];
  assert.throws(() => projectEventLinks('e1', [{eventId: 'e1', kind: 'items', recordId: 'i0'}], negActual, {}, new Map(), [ev('e1')]));

  const records = [
    {kind: 'items', key: 'items~here', data: {id: 'here', name: 'ここ', estimatedPrice: '1200'}},
    {kind: 'items', key: 'items~else', data: {id: 'else', name: '他', estimatedPrice: 12.5}},
    {kind: 'items', key: 'items~rev', data: {id: 'rev', name: '未割当', estimatedPrice: -5}},
    {kind: 'items', key: 'items~excl', data: {id: 'excl', name: '対象外', purchasePlanned: false, estimatedPrice: 500}},
  ];
  const links = [
    {eventId: 'e1', kind: 'items', recordId: 'here'},
    {eventId: 'e1', kind: 'items', recordId: 'else'},
    {eventId: 'e2', kind: 'items', recordId: 'else'},
    {eventId: 'e1', kind: 'items', recordId: 'rev'},
    {eventId: 'e1', kind: 'items', recordId: 'excl'},
  ];
  const primary = new Map([['items~here', 'e1'], ['items~else', 'e2']]);
  const res = projectEventLinks('e1', links, records, {}, primary, [ev('e1'), ev('e2')]);

  const byKey = Object.fromEntries(res.costs.map(c => [c.key, c]));
  assert.equal(byKey['items~here'].allocation, 'here');
  assert.equal(byKey['items~here'].estimate, 1200);
  assert.equal(byKey['items~here'].forecast, 1200);

  assert.equal(byKey['items~else'].allocation, 'elsewhere');
  assert.equal(byKey['items~else'].estimate, null);

  assert.equal(byKey['items~rev'].allocation, 'review');
  assert.equal(byKey['items~rev'].estimate, null);

  assert.equal(byKey['items~excl'].allocation, 'excluded');
});

test('projectEventLinks の集計境界: forecast合計・missingForecast・unassigned・complete・paid:null・uniquePending', () => {
  const records = [
    {kind: 'items', key: 'items~a', data: {id: 'a', name: 'A', actualPrice: 3000}},
    {kind: 'items', key: 'items~b', data: {id: 'b', name: 'B'}},
    {kind: 'tasks', key: 'tasks~t1', data: {id: 't1', title: '未完了', completed: false}},
    {kind: 'tasks', key: 'tasks~t2', data: {id: 't2', title: '完了', completed: true}},
  ];
  const links = [
    {eventId: 'e1', kind: 'items', recordId: 'a'},
    {eventId: 'e1', kind: 'items', recordId: 'b'},
    {eventId: 'e1', kind: 'tasks', recordId: 't1'},
    {eventId: 'e2', kind: 'tasks', recordId: 't1'},
    {eventId: 'e1', kind: 'tasks', recordId: 't2'},
  ];
  const primary = new Map([['items~a', 'e1'], ['items~b', 'e1']]);
  const res = projectEventLinks('e1', links, records, {}, primary, [ev('e1'), ev('e2')]);
  assert.equal(res.forecast, 3000);
  assert.equal(res.missingForecast, 1);
  assert.equal(res.unassigned, 0);
  assert.equal(res.uniquePending, 1);
  assert.equal(res.complete, false);
  assert.equal(res.paid, null);
});
