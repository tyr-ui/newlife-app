import { useEffect, useState } from 'react';
import { disablePush, enablePush, pushConfigured, pushSupport, registerPush, wasRegistered } from './push.js';

// One short line of explanation; each person enables notifications on their
// own device. Unconfigured builds show the state and never break the app.
export function PushSettings({ firebase, uid, disabled }) {
  const supported = pushSupport();
  const configured = pushConfigured(firebase);
  const [permission, setPermission] = useState(() => (supported ? Notification.permission : 'unsupported'));
  const [registered, setRegistered] = useState(() => wasRegistered());
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState('');

  // Keep the token fresh when this device already granted permission.
  useEffect(() => {
    if (!supported || !configured || permission !== 'granted' || !registered) return;
    let live = true;
    registerPush(firebase, uid).catch(() => { if (live) setNotice('通知の登録を更新できませんでした。'); });
    return () => { live = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const enable = async () => {
    setBusy(true); setNotice('');
    try {
      await enablePush(firebase, uid);
      setPermission('granted'); setRegistered(true);
      setNotice('この端末で通知を受け取ります。');
    } catch (error) {
      if (supported) setPermission(Notification.permission);
      setNotice(error instanceof Error ? error.message : '通知を許可できませんでした。');
    } finally { setBusy(false); }
  };
  const disable = async () => {
    setBusy(true); setNotice('');
    try {
      await disablePush(firebase, uid);
      setRegistered(false);
      setNotice('この端末の通知を止めました。');
    } finally { setBusy(false); }
  };

  return <section className="section" aria-label="ToDoの通知">
    <h2>ToDoの通知</h2>
    <p className="muted">期限当日にToDoを1回通知します（この端末のみ）。</p>
    {!supported
      ? <p role="status">ホーム画面に追加したアプリから開くと許可できます。</p>
      : !configured
        ? <p role="status">通知の設定がまだ完了していません。</p>
        : permission === 'denied'
          ? <p role="status">通知が拒否されています。端末の設定で許可してください。</p>
          : registered && permission === 'granted'
            ? <><p role="status">この端末で通知を受け取ります。</p>
              <button type="button" className="button secondary" disabled={disabled || busy} onClick={disable}>この端末の通知を止める</button></>
            : <button type="button" className="button secondary" disabled={disabled || busy} onClick={enable}>通知を許可</button>}
    {notice && <p role="status">{notice}</p>}
  </section>;
}
