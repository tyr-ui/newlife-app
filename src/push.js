// ToDo due-date Web Push (FCM). The VAPID public key is not a secret; when it
// is not configured at build time the feature stays off and the app is unaffected.
import { deleteDoc, doc, serverTimestamp, setDoc } from 'firebase/firestore';

const deviceKey = 'newlife-push-device-id';
const registeredKey = 'newlife-push-registered';

export function pushSupport(env = globalThis) {
  return Boolean(env.Notification && env.PushManager && env.navigator?.serviceWorker);
}

export function pushConfigured(firebase) {
  return Boolean(firebase?.vapidKey && firebase?.messagingSenderId && firebase?.app && firebase?.db);
}

function storage() {
  try { return globalThis.localStorage; } catch { return null; }
}

export function deviceId(store = storage()) {
  let id = null;
  try { id = store?.getItem(deviceKey); } catch { /* fall through */ }
  if (!id || !/^[A-Za-z0-9_-]{8,100}$/.test(id)) {
    id = globalThis.crypto?.randomUUID?.() || `device-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
    try { store?.setItem(deviceKey, id); } catch { /* token doc still works for this session */ }
  }
  return id;
}

export function wasRegistered(store = storage()) {
  try { return store?.getItem(registeredKey) === '1'; } catch { return false; }
}

function markRegistered(value, store = storage()) {
  try {
    if (value) store?.setItem(registeredKey, '1');
    else store?.removeItem(registeredKey);
  } catch { /* ignore */ }
}

async function messagingFor(firebase) {
  const { getMessaging, getToken, deleteToken, onMessage, isSupported } = await import('firebase/messaging');
  if (!(await isSupported().catch(() => false))) throw Object.assign(Error('この端末では通知を利用できません。'), { code: 'push/unsupported' });
  return { messaging: getMessaging(firebase.app), getToken, deleteToken, onMessage };
}

async function shellRegistration() {
  // Reuse the app-shell worker (scope /) so push handling lives in /sw.js and
  // no second service worker competes for the same scope.
  const registration = await navigator.serviceWorker.register('/sw.js');
  await navigator.serviceWorker.ready;
  return registration;
}

let foregroundBound = false;
function bindForeground(onMessage, messaging, registration) {
  if (foregroundBound) return;
  foregroundBound = true;
  onMessage(messaging, (payload) => {
    const title = payload?.notification?.title || payload?.data?.title || '新生活ノート';
    const body = payload?.notification?.body || payload?.data?.body || '';
    registration.showNotification(title, {
      body, icon: '/icon-192.png', badge: '/icon-192.png',
      tag: payload?.data?.tag || 'newlife-todo', data: { url: payload?.data?.url || '/' },
    }).catch(() => {});
  });
}

// Must be called from a user gesture: iOS only shows the permission prompt
// inside the installed home-screen app after a tap.
export async function enablePush(firebase, uid) {
  if (!pushSupport()) throw Object.assign(Error('ホーム画面に追加したアプリから開いてください。'), { code: 'push/unsupported' });
  if (!pushConfigured(firebase)) throw Object.assign(Error('通知の設定がまだ完了していません。'), { code: 'push/unconfigured' });
  const permission = await Notification.requestPermission();
  if (permission !== 'granted') throw Object.assign(Error('通知が許可されませんでした。'), { code: 'push/denied' });
  return registerPush(firebase, uid);
}

export async function registerPush(firebase, uid) {
  const { messaging, getToken, onMessage } = await messagingFor(firebase);
  const registration = await shellRegistration();
  const token = await getToken(messaging, { vapidKey: firebase.vapidKey, serviceWorkerRegistration: registration });
  if (!token) throw Object.assign(Error('通知の登録に失敗しました。'), { code: 'push/no-token' });
  // Own device only: Rules allow reading/writing just the document whose
  // uid matches the signed-in member, so the partner cannot see this token.
  await setDoc(doc(firebase.db, 'pushDevices', deviceId()), {
    uid, token, updatedAt: serverTimestamp(),
  });
  markRegistered(true);
  bindForeground(onMessage, messaging, registration);
  return token;
}

export async function disablePush(firebase, uid) {
  try { await deleteDoc(doc(firebase.db, 'pushDevices', deviceId())); } catch { /* already gone */ }
  markRegistered(false);
  if (pushConfigured(firebase) && pushSupport()) {
    try {
      const { messaging, deleteToken } = await messagingFor(firebase);
      await deleteToken(messaging);
    } catch { /* local permission can still be revoked in iOS settings */ }
  }
  void uid;
}
