import { initializeApp } from 'firebase/app';
import {
  GoogleAuthProvider, browserLocalPersistence, browserPopupRedirectResolver, browserSessionPersistence,
  connectAuthEmulator, getRedirectResult, indexedDBLocalPersistence, initializeAuth, inMemoryPersistence,
  onAuthStateChanged, reauthenticateWithRedirect, signInWithPopup, signInWithRedirect, signOut,
} from 'firebase/auth';
import {ledgerRedirectIntent} from './ledger-redirect-intent.js';
import {boundedLedgerRead} from './shared-fixed-cost-timeout.js';
import { connectFirestoreEmulator, initializeFirestore, memoryLocalCache } from 'firebase/firestore';

const env = import.meta.env;
export const emulator = import.meta.env.DEV && import.meta.env.VITE_USE_EMULATORS === 'true';

function usableStorage(name) {
  try {
    const storage = window[name];
    const key = 'newlife-auth-storage-check';
    storage.setItem(key, '1');
    storage.removeItem(key);
    return true;
  } catch {
    return false;
  }
}

export function setupFirebase() {
  const config = emulator ? { apiKey: 'demo-newlife', projectId: 'demo-newlife', authDomain: location.hostname } : {
    apiKey: env.VITE_FIREBASE_API_KEY,
    projectId: env.VITE_FIREBASE_PROJECT_ID,
    appId: env.VITE_FIREBASE_APP_ID,
    authDomain: env.VITE_FIREBASE_AUTH_DOMAIN,
    // Optional: only Web Push needs these. Missing values disable push, not the app.
    messagingSenderId: env.VITE_FIREBASE_MESSAGING_SENDER_ID || undefined,
  };
  if ([config.apiKey, config.projectId, config.authDomain, ...(emulator ? [] : [config.appId])].some((value) => !value) || config.projectId === 'futarikakeibo-f281b') {
    return { issue: '新生活ノート専用のFirebase設定が必要です。READMEのセットアップをご確認ください。' };
  }
  if (!emulator && (location.protocol !== 'https:' || config.authDomain !== location.host)) {
    return { issue: 'Googleログインのため、設定したFirebase HostingのHTTPS URLを開いてください。' };
  }

  const app = initializeApp(config);
  const auth = initializeAuth(app, {
    persistence: [indexedDBLocalPersistence, browserLocalPersistence, browserSessionPersistence, inMemoryPersistence],
    popupRedirectResolver: browserPopupRedirectResolver,
  });
  const db = initializeFirestore(app, { localCache: memoryLocalCache() });
  if (emulator) {
    connectAuthEmulator(auth, 'http://127.0.0.1:9099', { disableWarnings: true });
    connectFirestoreEmulator(db, '127.0.0.1', 8088);
  }
  const redirectAvailable = !emulator && usableStorage('sessionStorage');
  const ledgerIntent=redirectAvailable?ledgerRedirectIntent(window.sessionStorage):null;
  return {
    app, db, vapidKey: emulator ? '' : (env.VITE_FIREBASE_VAPID_KEY || ''),
    messagingSenderId: emulator ? '' : (config.messagingSenderId || ''),
    redirectAvailable, localAvailable: usableStorage('localStorage'),
    subscribeAuth: (callback) => onAuthStateChanged(auth, user=>{ledgerIntent?.discardUnless(user?.uid);callback(user)}),
    async redirectResult() {
      if(!redirectAvailable)return null;
      const intent=ledgerIntent.takeIntent();
      const result=await (intent?boundedLedgerRead(()=>getRedirectResult(auth),45000,'ledger/auth-timeout'):getRedirectResult(auth));
      if(!intent)return null;
      await boundedLedgerRead(()=>auth.authStateReady(),10000,'ledger/auth-timeout');
      return ledgerIntent.complete(intent,result,result&&GoogleAuthProvider.credentialFromResult(result),auth.currentUser?.uid);
    },
    async beginLedgerRedirect(uid) {
      if(!ledgerIntent||auth.currentUser?.uid!==uid||!auth.currentUser.emailVerified)throw Object.assign(Error('Ledger redirect unavailable'),{code:'ledger/redirect-unavailable'});
      ledgerIntent.begin(uid);
      try{await boundedLedgerRead(()=>reauthenticateWithRedirect(auth.currentUser,new GoogleAuthProvider()),30000,'ledger/redirect-start-timeout');throw Error('Redirect did not start')}catch(error){ledgerIntent.clear();throw error}
    },
    takeLedgerCredential(uid) {
      if(!ledgerIntent||auth.currentUser?.uid!==uid)throw Object.assign(Error('Account changed'),{code:'ledger/redirect-invalid'});
      return ledgerIntent.takeCredential(uid);
    },
    login: (redirect) => redirect && redirectAvailable
      ? signInWithRedirect(auth, new GoogleAuthProvider())
      : signInWithPopup(auth, new GoogleAuthProvider()),
    logout: () => {ledgerIntent?.clear();return signOut(auth)},
  };
}

export function errorMessage(error) {
  switch (error.code) {
    case 'permission-denied': return '共有ノートにアクセスできません。管理者に登録済みのGoogleアカウントを確認してください。';
    case 'unavailable':
    case 'auth/network-request-failed': return '通信できませんでした。接続を確認し、もう一度お試しください。';
    case 'auth/popup-blocked': return 'ログイン画面がブロックされました。Safariの設定を確認するか、同じ画面でのログインをお試しください。';
    case 'auth/popup-closed-by-user': return 'ログイン画面を閉じました。もう一度ログインできます。';
    case 'auth/web-storage-unsupported': return 'ログインに必要なブラウザの保存領域が使えません。Safariの通常タブでお試しください。';
    case 'auth/unauthorized-domain': return 'このURLでのGoogleログインが未承認です。管理者に確認してください。';
    case 'auth/operation-not-allowed': return 'GoogleログインがFirebaseで有効になっていません。管理者に確認してください。';
    case 'resource-exhausted': return 'Firebaseの利用上限に達しました。管理者に確認してください。';
    case 'aborted': return '同時に編集されました。最新の内容を開き直してから保存してください。';
    default: return error instanceof Error && !error.code ? error.message : '処理できませんでした。接続と設定を確認してください。';
  }
}
