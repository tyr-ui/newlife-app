import assert from 'node:assert/strict';
import { test } from 'node:test';
import { bumpCounter, counterCountOn, counterMonth, validateCounter } from '../src/counters.js';
import { pack, unpack, createBackup, parseImport } from '../src/model.js';
import { fetchRailStatuses } from '../src/home-rail.js';

test('回数記録は日付別に加減でき、0回の日は消える', () => {
  let d = { id: 'c1', title: '運動', active: true, days: [] };
  d = bumpCounter(d, '2026-12-25', 1);
  d = bumpCounter(d, '2026-12-25', 1);
  d = bumpCounter(d, '2026-12-24', 1);
  assert.equal(counterCountOn(d, '2026-12-25'), 2);
  assert.deepEqual(d.days, [['2026-12-24', 1], ['2026-12-25', 2]]);
  d = bumpCounter(d, '2026-12-24', -1);
  assert.deepEqual(d.days, [['2026-12-25', 2]]);
  assert.equal(counterMonth(d, '2026-12').total, 2);
  assert.throws(() => validateCounter({ ...d, days: [['2026-12-25', 0]] }));
  assert.throws(() => bumpCounter(d, '2026-13-01', 1));
});

test('回数記録は保存・バックアップ往復できる', () => {
  const record = { kind: 'counters', data: { id: 'c1', title: '読書', active: true, days: [['2026-12-25', 3]] } };
  const packed = pack(record);
  assert.equal(packed.key, 'counters~c1');
  assert.deepEqual(unpack(packed.key, { ...packed, revision: 1 }).data, record.data);
  const restored = parseImport(JSON.stringify(createBackup([{ ...record, key: packed.key, deleted: false, revision: 1 }])));
  assert.deepEqual(restored.find((r) => r.kind === 'counters').data, record.data);
  // No counters in the backup when none exist (older imports stay compatible).
  assert.equal('counters' in createBackup([]).data, false);
});

test('運行情報は都営だけ自動取得し、失敗・欠落を平常としない', async () => {
  const ok = async () => ({
    ok: true,
    json: async () => [{
      'odpt:railway': 'odpt.Railway:Toei.Shinjuku',
      'odpt:trainInformationStatus': { ja: '遅延' },
      'odpt:trainInformationText': { ja: '架空の遅延案内' },
      'dc:date': '2026-12-25T13:00:00+09:00',
    }],
  });
  const result = await fetchRailStatuses(['新宿線', '京王新線'], ok);
  assert.equal(result.statuses['新宿線'].status, '遅延');
  assert.equal(result.statuses['京王新線'], undefined);
  assert.ok(result.fetchedAt);
  await assert.rejects(() => fetchRailStatuses(['新宿線'], async () => ({ ok: false })));
  const empty = await fetchRailStatuses(['京王新線'], async () => { throw Error('must not fetch'); });
  assert.deepEqual(empty.statuses, {});
});
