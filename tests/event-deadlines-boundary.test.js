import test from 'node:test';
import assert from 'node:assert/strict';
import {eventDeadline, eventCompletionPatch} from '../src/event-deadlines.js';

test('eventDeadline の優先順位: excluded が completed・manual より優先され、completed の不正日付は空になる', () => {
  const anchors = [{id: 'a1', day: '2026-04-10', confirmed: true}];
  assert.deepEqual(
    eventDeadline({excluded: true, completed: true, completedDue: '2026-04-01', manualDue: '2026-04-02', anchorId: 'a1', offsetDays: 0}, anchors),
    {day: '', source: 'excluded'},
  );
  assert.deepEqual(
    eventDeadline({completed: true, completedDue: '2026-04-01', manualDue: '2026-04-02'}, anchors),
    {day: '2026-04-01', source: 'completed'},
  );
  assert.deepEqual(
    eventDeadline({completed: true, completedDue: '2026-02-30'}, anchors),
    {day: '', source: 'completed'},
  );
});

test('eventDeadline の manualDue: 空文字・null は相対期限へフォールバックし、不正日付は invalid-manual になる', () => {
  const anchors = [{id: 'a1', day: '2026-04-10', confirmed: true}];
  assert.deepEqual(
    eventDeadline({manualDue: '', anchorId: 'a1', offsetDays: 0}, anchors),
    {day: '2026-04-10', source: 'relative'},
  );
  assert.deepEqual(
    eventDeadline({manualDue: null, anchorId: 'a1', offsetDays: 0}, anchors),
    {day: '2026-04-10', source: 'relative'},
  );
  assert.deepEqual(
    eventDeadline({manualDue: '2026-04-31', anchorId: 'a1', offsetDays: 0}, anchors),
    {day: '', source: 'invalid-manual'},
  );
});

test('eventDeadline の anchor・offsetDays 境界: 未確定・重複・欠落・空白anchorId・非配列は unresolved、月跨ぎ・うるう年・非整数', () => {
  assert.deepEqual(eventDeadline({anchorId: 'a1', offsetDays: 0}, [{id: 'a1', day: '2026-04-10', confirmed: false}]), {day: '', source: 'unresolved'});
  assert.deepEqual(eventDeadline({anchorId: 'a1', offsetDays: 0}, [{id: 'a1', day: '2026-04-10', confirmed: true}, {id: 'a1', day: '2026-04-11', confirmed: true}]), {day: '', source: 'unresolved'});
  assert.deepEqual(eventDeadline({anchorId: 'missing', offsetDays: 0}, [{id: 'a1', day: '2026-04-10', confirmed: true}]), {day: '', source: 'unresolved'});
  assert.deepEqual(eventDeadline({anchorId: '   ', offsetDays: 0}, [{id: '   ', day: '2026-04-10', confirmed: true}]), {day: '', source: 'unresolved'});
  assert.deepEqual(eventDeadline({anchorId: 'a1', offsetDays: 0}, null), {day: '', source: 'unresolved'});

  assert.deepEqual(eventDeadline({anchorId: 'm', offsetDays: 1}, [{id: 'm', day: '2026-01-31', confirmed: true}]), {day: '2026-02-01', source: 'relative'});
  assert.deepEqual(eventDeadline({anchorId: 'l1', offsetDays: 1}, [{id: 'l1', day: '2024-02-28', confirmed: true}]), {day: '2024-02-29', source: 'relative'});
  assert.deepEqual(eventDeadline({anchorId: 'l2', offsetDays: 1}, [{id: 'l2', day: '2025-02-28', confirmed: true}]), {day: '2025-03-01', source: 'relative'});
  assert.deepEqual(eventDeadline({anchorId: 'a1', offsetDays: 1.5}, [{id: 'a1', day: '2026-04-10', confirmed: true}]), {day: '', source: 'unresolved'});
});

test('eventCompletionPatch の境界: 非boolean・excluded で例外、同状態は空patch、完了で凍結・再開でクリア', () => {
  const anchors = [{id: 'a1', day: '2026-04-10', confirmed: true}];
  assert.throws(() => eventCompletionPatch({anchorId: 'a1', offsetDays: 0}, anchors, 'true'), /完了状態が無効/);
  assert.throws(() => eventCompletionPatch({excluded: true, anchorId: 'a1', offsetDays: 0}, anchors, true), /対象外の項目/);
  assert.deepEqual(eventCompletionPatch({completed: true, completedDue: '2026-04-10'}, anchors, true), {});
  assert.deepEqual(eventCompletionPatch({completed: false}, anchors, false), {});
  assert.deepEqual(eventCompletionPatch({completed: false, anchorId: 'a1', offsetDays: 0}, anchors, true), {completed: true, completedDue: '2026-04-10'});
  assert.deepEqual(eventCompletionPatch({completed: true, completedDue: '2026-04-10', anchorId: 'a1', offsetDays: 0}, anchors, false), {completed: false, completedDue: ''});
});
