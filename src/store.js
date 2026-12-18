import {
  collection, doc, getDocFromServer, getDocsFromServer, onSnapshot, query, runTransaction, serverTimestamp, where,
} from 'firebase/firestore';
import { pack, unpack } from './model.js';
import { createSnapshotRowsReader } from './snapshot-rows.js';

export class EditConflict extends Error {
  constructor() {
    super('別の編集が先に保存されました。入力内容を控え、最新の項目を開き直してください。');
  }
}

export function createStore(db, uid) {
  const records = collection(db, 'newlifeGroups/shared/records');
  const readRows = (snapshot) => snapshot.docs.map((entry) => unpack(entry.id, entry.data()));
  function subscribe(target, callback, onError, convert, observeRows = false) {
    // Diagnostic only: local dev emulator, explicitly enabled by synthetic browser tests.
    const evidence=kind=>{if(observeRows&&import.meta.env?.DEV&&import.meta.env?.VITE_USE_EMULATORS==='true'&&globalThis.__newlifeSyncEvidence===true)console.debug('SYNC_EMULATOR_CALLBACK '+kind)};
    evidence('subscribe');
    return onSnapshot(target, { includeMetadataChanges: true }, (snapshot) => {
      evidence((snapshot.metadata.fromCache?'cached':'server')+(snapshot.metadata.hasPendingWrites?'-pending':'-clean'));
      try {
        callback(convert(snapshot), snapshot.metadata.fromCache);
      } catch {
        evidence('decode-error');
        onError(new Error('共有データを読み取れません。管理者に確認してください。'));
      }
    }, issue=>{evidence('error');onError(issue)});
  }
  return {
    subscribeRows: (callback, onError) => subscribe(
      query(records, where('kind', '!=', 'floorplan')), callback, onError, createSnapshotRowsReader(unpack), true,
    ),
    subscribeImage: (callback, onError) => subscribe(
      doc(records, 'floorplan'), callback, onError,
      (entry) => entry.exists() ? unpack(entry.id, entry.data()) : null,
    ),
    readAll: async () => readRows(await getDocsFromServer(records)),
    async save(changes) {
      const writes = changes.map(({ record, revision }) => {
        const { key, ...payload } = pack(record);
        return { ref: doc(records, key), payload, revision };
      });
      if (!writes.length) return;
      try {
        await runTransaction(db, async (transaction) => {
          const snapshots = await Promise.all(writes.map(({ ref }) => transaction.get(ref)));
          for (const [index, { ref, payload, revision }] of writes.entries()) {
            const latest = snapshots[index].data();
            if ((latest?.revision ?? 0) !== revision) throw new EditConflict();
            if (latest?.json === payload.json && latest.deleted === payload.deleted) continue;
            transaction.set(ref, {
              ...payload, revision: revision + 1, updatedBy: uid, updatedAt: serverTimestamp(),
            });
          }
        });
      } catch (issue) {
        // Rules can reject a stale revision before the API reports a transaction conflict.
        // A fresh, still-authorized read distinguishes that from revoked access.
        if (issue.code === 'permission-denied') {
          const latest = await Promise.allSettled(writes.map(({ ref }) => getDocFromServer(ref)));
          const changed = latest.some((result, index) => result.status === 'fulfilled' &&
            (result.value.data()?.revision ?? 0) !== writes[index].revision);
          if (changed) throw new EditConflict();
        }
        throw issue;
      }
    },
  };
}
