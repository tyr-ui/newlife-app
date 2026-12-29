import test from 'node:test';
import assert from 'node:assert/strict';
import { claimId, dueTasks, effectiveDue, groupDevices, parseSharedMemberUids, sendTodoPush, todayIn } from './send-todo-push.mjs';

const meta = { kind: 'meta', deleted: false, data: { settings: { moveInDate: '2027-01-16', moveInConfirmed: true, timezone: 'Asia/Tokyo' } } };
const task = (key, data, deleted = false) => ({ key, kind: 'tasks', deleted, data });

test('期限当日だけを対象にし、完了・削除・相対期限を正しく扱う', () => {
  const records = [meta,
    task('tasks~a', { title: '当日', due: '2027-01-16', completed: false }),
    task('tasks~b', { title: '明日', due: '2027-01-17', completed: false }),
    task('tasks~c', { title: '完了', due: '2027-01-16', completed: true }),
    task('tasks~d', { title: '相対', dueOffsetDays: 0, completed: false }),
    task('tasks~e', { title: '固定優先', due: '2027-01-20', dueOffsetDays: 0, completed: false }),
    task('tasks~f', { title: '削除', due: '2027-01-16', completed: false }, true),
  ];
  assert.deepEqual(dueTasks(records, '2027-01-16').map((row) => row.key), ['tasks~a', 'tasks~d']);
  assert.equal(effectiveDue({ dueOffsetDays: -1 }, meta.data.settings), '2027-01-15');
  assert.equal(effectiveDue({ dueOffsetDays: 0 }, { moveInDate: '2027-01-16', moveInConfirmed: false }), '');
});

test('今日は日本時間で判定する', () => {
  assert.equal(todayIn('Asia/Tokyo', new Date('2027-01-15T22:00:00Z')), '2027-01-16');
  assert.equal(todayIn('invalid/zone', new Date('2027-01-15T22:00:00Z')), '2027-01-16');
});

test('claimは本人・ToDo・日付ごとに分かれ、端末はトークンで重複排除される', () => {
  assert.notEqual(claimId('a', 'tasks~x', '2027-01-16'), claimId('b', 'tasks~x', '2027-01-16'));
  assert.notEqual(claimId('a', 'tasks~x', '2027-01-16'), claimId('a', 'tasks~x', '2027-01-17'));
  const grouped = groupDevices([
    { name: 'pushDevices/1', uid: 'a', token: 'same' },
    { name: 'pushDevices/2', uid: 'a', token: 'same' },
    { name: 'pushDevices/3', uid: 'b', token: 'other' },
    { name: 'pushDevices/4', uid: '', token: 'none' },
  ]);
  assert.equal(grouped.get('a').size, 1);
  assert.equal(grouped.size, 2);
});

function sharedGroupDoc(uids = ['member-a', 'member-b']) {
  return {
    name: 'projects/p/databases/(default)/documents/newlifeGroups/shared',
    fields: {
      memberUids: {
        arrayValue: {
          values: uids.map((uid) => ({ stringValue: uid })),
        },
      },
    },
  };
}

function fakeFetch({
  memberSequence,
  devices,
  logGetStatus = 404,
  recordStatus = 200,
  sendStatus = 200,
  sendError = false,
  groupStatus = 200,
} = {}) {
  const calls = [];
  let groupReads = 0;
  const documents = (rows) => ({ documents: rows });
  const recordDoc = (key, kind, data) => ({
    name: `projects/p/databases/(default)/documents/newlifeGroups/shared/records/${key}`,
    fields: { kind: { stringValue: kind }, json: { stringValue: JSON.stringify(data) }, deleted: { booleanValue: false } },
  });
  const deviceDocs = devices ?? [
    { name: 'projects/p/databases/(default)/documents/pushDevices/d1', fields: { uid: { stringValue: 'member-a' }, token: { stringValue: 'token-a' } } },
    { name: 'projects/p/databases/(default)/documents/pushDevices/d2', fields: { uid: { stringValue: 'member-b' }, token: { stringValue: 'token-b' } } },
  ];
  const fetchImpl = async (url, options = {}) => {
    calls.push({ url, method: options.method || 'GET', body: options.body || '' });
    const reply = (status, body) => ({ status, ok: status < 300, text: async () => JSON.stringify(body) });
    if (url.endsWith('/newlifeGroups/shared')) {
      if (groupStatus !== 200) return reply(groupStatus, { error: { status: 'UNAVAILABLE' } });
      const uids = memberSequence ? memberSequence[Math.min(groupReads, memberSequence.length - 1)] : ['member-a', 'member-b'];
      groupReads++;
      return reply(200, sharedGroupDoc(uids));
    }
    if (url.includes('/records?')) return reply(200, documents([
      recordDoc('meta', 'meta', meta.data),
      recordDoc('tasks~a', 'tasks', { title: '架空の用事', due: '2027-01-16', completed: false }),
    ]));
    if (url.includes('/pushDevices?')) return reply(200, documents(deviceDocs));
    if (url.includes('/pushNotificationLog/') && (options.method || 'GET') === 'GET') {
      return reply(logGetStatus, logGetStatus === 200 ? { fields: {} } : { error: { status: 'NOT_FOUND' } });
    }
    if (url.includes('/pushNotificationLog?documentId=')) {
      return reply(recordStatus, recordStatus === 409 ? { error: { status: 'ALREADY_EXISTS' } } : {});
    }
    if (url.includes('messages:send')) {
      if (sendError) throw Error('network reset');
      return reply(sendStatus, sendStatus < 300 ? { name: 'projects/p/messages/1' } : { error: { status: 'UNAVAILABLE' } });
    }
    if ((options.method || 'GET') === 'DELETE') return reply(200, {});
    return reply(404, {});
  };
  return { calls, fetchImpl };
}

test('共有メンバーは異なる2人のみ許可する', () => {
  assert.deepEqual([...parseSharedMemberUids(sharedGroupDoc(['a', 'b']))], ['a', 'b']);
  assert.throws(() => parseSharedMemberUids(sharedGroupDoc(['a'])));
  assert.throws(() => parseSharedMemberUids(sharedGroupDoc(['a', 'a'])));
  assert.throws(() => parseSharedMemberUids(sharedGroupDoc(['a', ''])));
  assert.throws(() => parseSharedMemberUids({}));
});

test('2人へ1回ずつ送信成功後に記録し、ログに件名やトークンを出さない', async () => {
  const { calls, fetchImpl } = fakeFetch();
  const logs = [];
  const summary = await sendTodoPush({ token: 'test-token', fetchImpl, now: new Date('2027-01-15T22:00:00Z'), log: (line) => logs.push(line) });
  assert.deepEqual([summary.due, summary.sent, summary.skipped, summary.failed, summary.excludedMembers, summary.unrecorded], [1, 2, 0, 0, 0, 0]);
  const sendIdx = calls.findIndex((call) => call.url.includes('messages:send'));
  const recordIdx = calls.findIndex((call) => call.url.includes('/pushNotificationLog?documentId='));
  assert.ok(sendIdx >= 0 && recordIdx > sendIdx);
  assert.equal(calls.filter((call) => call.url.includes('messages:send')).length, 2);
  assert.ok(!logs.join(' ').includes('架空の用事'));
  assert.ok(!logs.join(' ').includes('token-a'));
  assert.ok(!logs.join(' ').includes('member-a'));
});

test('メンバー外の登録トークンには送信しない', async () => {
  const { calls, fetchImpl } = fakeFetch({
    devices: [
      { name: 'projects/p/databases/(default)/documents/pushDevices/d1', fields: { uid: { stringValue: 'member-a' }, token: { stringValue: 'token-a' } } },
      { name: 'projects/p/databases/(default)/documents/pushDevices/d3', fields: { uid: { stringValue: 'outsider' }, token: { stringValue: 'token-x' } } },
    ],
  });
  const summary = await sendTodoPush({ token: 'test-token', fetchImpl, now: new Date('2027-01-15T22:00:00Z'), log: () => {} });
  assert.deepEqual([summary.members, summary.excludedMembers, summary.sent], [1, 1, 1]);
  const sentBodies = calls.filter((call) => call.url.includes('messages:send')).map((call) => call.body).join(' ');
  assert.ok(sentBodies.includes('token-a'));
  assert.ok(!sentBodies.includes('token-x'));
});

test('送信直前の再確認でメンバーから外れていれば送信しない', async () => {
  const { calls, fetchImpl } = fakeFetch({
    memberSequence: [
      ['member-a', 'member-b'],
      ['member-a', 'member-b'],
      ['member-a', 'member-c'],
    ],
  });
  const summary = await sendTodoPush({ token: 'test-token', fetchImpl, now: new Date('2027-01-15T22:00:00Z'), log: () => {} });
  assert.deepEqual([summary.sent, summary.excludedMembers], [1, 1]);
  assert.equal(calls.filter((call) => call.url.includes('messages:send')).length, 1);
});

test('共有メンバー情報の取得失敗時は誰にも送らず停止する', async () => {
  const { calls, fetchImpl } = fakeFetch({ groupStatus: 503 });
  await assert.rejects(() => sendTodoPush({ token: 'test-token', fetchImpl, now: new Date('2027-01-15T22:00:00Z'), log: () => {} }));
  assert.equal(calls.filter((call) => call.url.includes('messages:send')).length, 0);
});

test('通知済みログがあれば再送しない', async () => {
  const { calls, fetchImpl } = fakeFetch({ logGetStatus: 200 });
  const summary = await sendTodoPush({ token: 'test-token', fetchImpl, now: new Date('2027-01-15T22:00:00Z'), log: () => {} });
  assert.deepEqual([summary.sent, summary.skipped], [0, 2]);
  assert.equal(calls.filter((call) => call.url.includes('messages:send')).length, 0);
});

test('通知済みログ確認に失敗した時は重複防止のため送らない', async () => {
  const { calls, fetchImpl } = fakeFetch({ logGetStatus: 503 });
  const summary = await sendTodoPush({ token: 'test-token', fetchImpl, now: new Date('2027-01-15T22:00:00Z'), log: () => {} });
  assert.deepEqual([summary.sent, summary.failed], [0, 2]);
  assert.equal(calls.filter((call) => call.url.includes('messages:send')).length, 0);
});

test('送信失敗・通信例外では通知済み記録を作らないので次回再送できる', async () => {
  const failed = fakeFetch({ sendStatus: 503 });
  const summary = await sendTodoPush({ token: 'test-token', fetchImpl: failed.fetchImpl, now: new Date('2027-01-15T22:00:00Z'), log: () => {} });
  assert.deepEqual([summary.sent, summary.failed], [0, 2]);
  assert.equal(failed.calls.filter((call) => call.url.includes('/pushNotificationLog?documentId=')).length, 0);

  const dropped = fakeFetch({ sendError: true });
  const droppedSummary = await sendTodoPush({ token: 'test-token', fetchImpl: dropped.fetchImpl, now: new Date('2027-01-15T22:00:00Z'), log: () => {} });
  assert.deepEqual([droppedSummary.sent, droppedSummary.failed], [0, 2]);
  assert.equal(dropped.calls.filter((call) => call.url.includes('/pushNotificationLog?documentId=')).length, 0);
});

test('dry-runはログ確認・記録・送信をしない', async () => {
  const { calls, fetchImpl } = fakeFetch();
  const summary = await sendTodoPush({ token: 'test-token', fetchImpl, now: new Date('2027-01-15T22:00:00Z'), dryRun: true, log: () => {} });
  assert.deepEqual([summary.due, summary.members, summary.sent], [1, 2, 0]);
  assert.equal(calls.filter((call) => call.method !== 'GET').length, 0);
});
