import { test } from 'node:test';
import assert from 'node:assert/strict';
import { snoozePatch } from '../src/deadline-snooze.js';

const today = '2026-12-23';
const meta = { moveInDate: '2027-01-16', moveInConfirmed: true };
const task = data => ({ kind: 'tasks', key: 'tasks~x', revision: 1, data: { id: 'x', title: '架空', completed: false, ...data } });

test('期限超過・今日の固定期限は明日／1週間後へ移る', () => {
  assert.deepEqual(snoozePatch(task({ due: '2026-12-20' }), meta, today, 1),
    { patch: { due: '2026-12-24' }, targetDay: '2026-12-24' });
  assert.deepEqual(snoozePatch(task({ due: today }), meta, today, 7),
    { patch: { due: '2026-12-30' }, targetDay: '2026-12-30' });
  // 年跨ぎでも暦日で数える。
  assert.equal(snoozePatch(task({ due: '2026-12-31' }), meta, '2026-12-31', 1).targetDay, '2027-01-01');
});

test('将来の期限・期限なし・完了済みは先送り対象にしない', () => {
  assert.equal(snoozePatch(task({ due: '2026-12-24' }), meta, today, 1), null);
  assert.equal(snoozePatch(task({}), meta, today, 1), null);
  assert.equal(snoozePatch(task({ due: '2026-12-20', completed: true }), meta, today, 1), null);
  assert.equal(snoozePatch({ ...task({ due: '2026-12-20' }), deleted: true }, meta, today, 1), null);
  assert.equal(snoozePatch(task({ due: '2026-12-20' }), meta, today, 3), null);
});

test('相対期限は相対のまま日数だけ増え、入居日未確定では出さない', () => {
  // 入居日2027-01-16の30日前=2026-12-17（超過）。明日2026-12-24は入居日23日前。
  assert.deepEqual(snoozePatch(task({ dueOffsetDays: -30 }), meta, today, 1),
    { patch: { dueOffsetDays: -23 }, targetDay: '2026-12-24' });
  assert.equal(snoozePatch(task({ dueOffsetDays: -30 }), { ...meta, moveInConfirmed: false }, today, 1), null);
  // 予定日が将来の相対期限は対象外。
  assert.equal(snoozePatch(task({ dueOffsetDays: -7 }), meta, today, 1), null);
});

test('配送はdate欄を使い、受取済みは対象外', () => {
  const delivery = data => ({ kind: 'delivery', key: 'delivery~x', revision: 1, data: { id: 'x', target: '架空', ...data } });
  assert.deepEqual(snoozePatch(delivery({ date: '2026-12-22', status: '手配済み' }), meta, today, 7),
    { patch: { date: '2026-12-30' }, targetDay: '2026-12-30' });
  assert.equal(snoozePatch(delivery({ date: '2026-12-22', status: '受取済み' }), meta, today, 1), null);
});
