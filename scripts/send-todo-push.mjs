// Send one Web Push per member for each ToDo due today (Asia/Tokyo by
// default). Runs from GitHub Actions with a short-lived WIF access token;
// no stored keys, no Cloud Functions. Logs contain counts only, never
// titles, tokens, or UIDs.
import { createHash } from 'node:crypto';
import { pathToFileURL } from 'node:url';

export const project = 'shinseikatsu-a8922';
const firestoreBase = `https://firestore.googleapis.com/v1/projects/${project}/databases/(default)/documents`;

export function validDay(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const day = new Date(`${value}T00:00:00Z`);
  return Number.isFinite(+day) && day.toISOString().slice(0, 10) === value;
}

export function shiftCalendarDay(date, offset) {
  if (!validDay(date) || !Number.isSafeInteger(offset)) return '';
  const day = new Date(`${date}T00:00:00Z`);
  day.setUTCDate(day.getUTCDate() + offset);
  return Number.isFinite(+day) ? day.toISOString().slice(0, 10) : '';
}

export function todayIn(timezone, now = new Date()) {
  try {
    const parts = new Intl.DateTimeFormat('en-CA', {
      timeZone: timezone || 'Asia/Tokyo', year: 'numeric', month: '2-digit', day: '2-digit',
    }).formatToParts(now);
    return ['year', 'month', 'day'].map((type) => parts.find((part) => part.type === type).value).join('-');
  } catch {
    return todayIn('Asia/Tokyo', now);
  }
}

// Mirror src/model.js effectiveDay for tasks: fixed due wins, otherwise the
// confirmed move-in date plus the relative offset.
export function effectiveDue(data, meta) {
  if (validDay(data?.due)) return data.due;
  if (!meta?.moveInConfirmed) return '';
  return shiftCalendarDay(meta.moveInDate, data?.dueOffsetDays);
}

export function dueTasks(records, today) {
  let meta = {};
  const tasks = [];
  for (const record of records) {
    if (record.deleted) continue;
    if (record.kind === 'meta') meta = record.data?.settings ?? {};
    else if (record.kind === 'tasks') tasks.push(record);
  }
  return tasks.filter((record) => record.data?.completed !== true
    && record.data?.status !== '完了'
    && effectiveDue(record.data, meta) === today);
}

export function metaTimezone(records) {
  const meta = records.find((record) => record.kind === 'meta' && !record.deleted);
  return meta?.data?.settings?.timezone || 'Asia/Tokyo';
}

export function claimId(uid, taskKey, date) {
  return createHash('sha256').update(`${uid}|${taskKey}|${date}`).digest('hex');
}

export function groupDevices(devices) {
  const byUid = new Map();
  for (const device of devices) {
    if (!device.uid || !device.token) continue;
    if (!byUid.has(device.uid)) byUid.set(device.uid, new Map());
    byUid.get(device.uid).set(device.token, device.name);
  }
  return byUid;
}

function decodeFields(fields = {}) {
  const out = {};
  for (const [key, value] of Object.entries(fields)) {
    if ('stringValue' in value) out[key] = value.stringValue;
    else if ('booleanValue' in value) out[key] = value.booleanValue;
    else if ('integerValue' in value) out[key] = Number(value.integerValue);
    else if ('timestampValue' in value) out[key] = value.timestampValue;
  }
  return out;
}

export function parseRecord(document) {
  const fields = decodeFields(document.fields);
  let data = {};
  try { data = JSON.parse(fields.json || '{}'); } catch { data = {}; }
  return {
    key: document.name.split('/').at(-1),
    kind: fields.kind, deleted: fields.deleted === true, data,
  };
}

export function parseDevice(document) {
  const fields = decodeFields(document.fields);
  return { name: document.name, uid: fields.uid, token: fields.token };
}

export function parseSharedMemberUids(document) {
  const values = document?.fields?.memberUids?.arrayValue?.values;
  if (!Array.isArray(values) || values.length !== 2) {
    throw Error('Invalid shared group membership');
  }
  const uids = values.map((entry) => entry?.stringValue);
  if (uids.some((uid) => typeof uid !== 'string' || !uid) || uids[0] === uids[1]) {
    throw Error('Invalid shared group membership');
  }
  return new Set(uids);
}

async function api(fetchImpl, token, url, options = {}) {
  const response = await fetchImpl(url, {
    ...options,
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json', ...(options.headers || {}) },
    signal: AbortSignal.timeout(30000),
  });
  const text = await response.text();
  let body = {};
  try { body = text ? JSON.parse(text) : {}; } catch { body = {}; }
  return { status: response.status, ok: response.ok, body };
}

async function fetchAllowedMembers(fetchImpl, token) {
  const { ok, status, body } = await api(fetchImpl, token, `${firestoreBase}/newlifeGroups/shared`);
  if (!ok) throw Error(`Firestore get failed (${status}) for newlifeGroups/shared`);
  return parseSharedMemberUids(body);
}

async function listAll(fetchImpl, token, collectionPath) {
  const documents = [];
  let pageToken = '';
  do {
    const url = `${firestoreBase}/${collectionPath}?pageSize=1000${pageToken ? `&pageToken=${encodeURIComponent(pageToken)}` : ''}`;
    const { ok, status, body } = await api(fetchImpl, token, url);
    if (!ok) throw Error(`Firestore list failed (${status}) for ${collectionPath}`);
    documents.push(...(body.documents || []));
    pageToken = body.nextPageToken || '';
  } while (pageToken);
  return documents;
}

export async function sendTodoPush({ token, fetchImpl = fetch, now = new Date(), dryRun = false, log = console.log }) {
  if (!token) throw Error('GOOGLE_ACCESS_TOKEN is required');
  const initialMembers = await fetchAllowedMembers(fetchImpl, token);
  const records = (await listAll(fetchImpl, token, 'newlifeGroups/shared/records')).map(parseRecord);
  const today = todayIn(metaTimezone(records), now);
  const due = dueTasks(records, today);
  const allDevices = groupDevices((await listAll(fetchImpl, token, 'pushDevices')).map(parseDevice));
  const devices = new Map();
  let excludedMembers = 0;
  for (const [uid, tokens] of allDevices) {
    if (initialMembers.has(uid)) devices.set(uid, tokens);
    else excludedMembers++;
  }
  const summary = {
    date: today, due: due.length, members: devices.size, excludedMembers,
    sent: 0, skipped: 0, failed: 0, unrecorded: 0, pruned: 0, dryRun,
  };
  if (dryRun || due.length === 0 || devices.size === 0) { log(JSON.stringify(summary)); return summary; }

  for (const [uid, tokens] of devices) {
    // Re-check live membership right before sending to each member.
    const currentMembers = await fetchAllowedMembers(fetchImpl, token);
    if (!currentMembers.has(uid)) {
      summary.excludedMembers++;
      continue;
    }
    for (const task of due) {
      const id = claimId(uid, task.key, today);
      // Check first without writing: only record a successful send so a
      // crash or mid-flight failure never leaves a blocking claim behind.
      let existing;
      try {
        existing = await api(fetchImpl, token, `${firestoreBase}/pushNotificationLog/${id}`);
      } catch {
        summary.failed++;
        continue;
      }
      if (existing.ok) { summary.skipped++; continue; }
      if (existing.status !== 404) { summary.failed++; continue; }

      const title = String(task.data?.title || 'ToDo').slice(0, 80);
      let delivered = 0;
      for (const [deviceToken, deviceName] of tokens) {
        let result;
        try {
          result = await api(fetchImpl, token,
            `https://fcm.googleapis.com/v1/projects/${project}/messages:send`,
            { method: 'POST', body: JSON.stringify({ message: {
              token: deviceToken,
              notification: { title: '今日のToDo', body: title },
              data: { url: '/', tag: `todo-${id.slice(0, 16)}` },
              webpush: {
                notification: { icon: '/icon-192.png', badge: '/icon-192.png', tag: `todo-${id.slice(0, 16)}` },
                fcm_options: { link: `https://${project}.web.app/` },
              },
            } }) });
        } catch {
          continue;
        }
        if (result.ok) { delivered++; continue; }
        const errorStatus = result.body?.error?.status || '';
        const details = JSON.stringify(result.body?.error?.details || []);
        if (errorStatus === 'NOT_FOUND' || details.includes('UNREGISTERED')) {
          // Stale subscription: prune it so later runs stay clean.
          const removed = await api(fetchImpl, token,
            `https://firestore.googleapis.com/v1/${deviceName}`, { method: 'DELETE' }).catch(() => ({ ok: false }));
          if (removed.ok) summary.pruned++;
        }
      }
      if (delivered === 0) {
        summary.failed++;
        continue;
      }
      summary.sent++;
      const recorded = await api(fetchImpl, token,
        `${firestoreBase}/pushNotificationLog?documentId=${id}`,
        { method: 'POST', body: JSON.stringify({ fields: {
          date: { stringValue: today }, createdAt: { timestampValue: now.toISOString() },
        } }) }).catch(() => ({ ok: false, status: 0 }));
      if (!recorded.ok && recorded.status !== 409) summary.unrecorded++;
    }
  }
  log(JSON.stringify(summary));
  return summary;
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  const dryRun = process.argv.includes('--dry-run') || (!process.argv.includes('--send') && process.env.GITHUB_EVENT_NAME !== 'schedule');
  sendTodoPush({ token: process.env.GOOGLE_ACCESS_TOKEN, dryRun })
    .then((summary) => { if (summary.failed > 0 && summary.sent === 0) process.exitCode = 1; })
    .catch((error) => { console.error(error.message); process.exitCode = 1; });
}
