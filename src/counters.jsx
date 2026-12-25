import { useState } from 'react';
import { bumpCounter, counterCountOn, counterMonth, counterPresets } from './counters.js';

// One-tap daily counters, shared by both members. Saving goes through the
// normal record store (revision-checked); a conflict asks for a retry.
export function Counters({ rows, today, save, remove, enabled, busy }) {
  const [title, setTitle] = useState('');
  const [preset, setPreset] = useState('');
  const [month, setMonth] = useState(today.slice(0, 7));
  const [openId, setOpenId] = useState(null);
  const [notice, setNotice] = useState('');
  const active = rows.filter((r) => r.data.active);
  const stopped = rows.filter((r) => !r.data.active);

  async function act(fn, ok) {
    setNotice('');
    try { setNotice(await fn() ? ok : '保存できませんでした。最新状態を確認して再試行してください。'); }
    catch { setNotice('保存できませんでした。最新状態を確認して再試行してください。'); }
  }
  const bump = (row, day, delta) => act(
    () => save({ ...row, data: bumpCounter(row.data, day, delta) }, row.revision),
    delta > 0 ? '記録しました。' : '1回減らしました。');
  const create = (name) => {
    const value = name.trim();
    if (!value) return;
    act(async () => {
      const ok = await save({ kind: 'counters', data: { id: crypto.randomUUID(), title: value, active: true, days: [] } }, 0);
      if (ok) { setTitle(''); setPreset(''); }
      return ok;
    }, '項目を追加しました。');
  };
  const shiftMonth = (delta) => {
    const [y, m] = month.split('-').map(Number);
    const next = new Date(Date.UTC(y, m - 1 + delta, 1));
    setMonth(next.toISOString().slice(0, 7));
  };
  const calendar = (row) => {
    const [y, m] = month.split('-').map(Number);
    const first = new Date(Date.UTC(y, m - 1, 1)).getUTCDay();
    const last = new Date(Date.UTC(y, m, 0)).getUTCDate();
    const { total } = counterMonth(row.data, month);
    const cells = [...Array(first).fill(null), ...Array.from({ length: last }, (_, i) => i + 1)];
    return <div>
      <div className="record-actions">
        <button type="button" className="button secondary" onClick={() => shiftMonth(-1)}>‹ 前月</button>
        <strong>{y}年{m}月・合計{total}回</strong>
        <button type="button" className="button secondary" disabled={month >= today.slice(0, 7)} onClick={() => shiftMonth(1)}>翌月 ›</button>
      </div>
      <div role="grid" aria-label={row.data.title + 'の月カレンダー'} style={{ display: 'grid', gridTemplateColumns: 'repeat(7,1fr)', gap: 4 }}>
        {['日', '月', '火', '水', '木', '金', '土'].map((d) => <span key={d} aria-hidden="true" style={{ textAlign: 'center' }}><small>{d}</small></span>)}
        {cells.map((day, i) => {
          if (!day) return <span key={'x' + i} />;
          const date = month + '-' + String(day).padStart(2, '0');
          const count = counterCountOn(row.data, date);
          return <button key={date} type="button" className="button secondary" disabled={!enabled || busy || date > today}
            aria-label={date + ' ' + count + '回。押すと1回追加'} onClick={() => void bump(row, date, 1)}
            style={{ minHeight: 44, padding: 2 }}>
            {day}{count > 0 && <><br /><strong>{count}回</strong></>}
          </button>;
        })}
      </div>
      <p className="muted">日付を押すとその日に1回追加します。減らすときは下の「今日の分を1減らす」か、項目を開き直してください。</p>
    </div>;
  };
  const item = (row) => <article key={row.key} className="data-card">
    <div className="record-actions">
      <strong>{row.data.title}</strong>
      <span>今日 {counterCountOn(row.data, today)}回</span>
      <button type="button" className="button primary" disabled={!enabled || busy} aria-label={row.data.title + 'を今日1回記録'} onClick={() => void bump(row, today, 1)}>＋1回</button>
      <button type="button" className="button secondary" disabled={!enabled || busy || !counterCountOn(row.data, today)} onClick={() => void bump(row, today, -1)}>今日の分を1減らす</button>
      <button type="button" className="button secondary" aria-expanded={openId === row.key} onClick={() => setOpenId(openId === row.key ? null : row.key)}>カレンダーで振り返る</button>
    </div>
    {openId === row.key && calendar(row)}
    <div className="record-actions">
      <button type="button" className="button secondary" disabled={!enabled || busy}
        onClick={() => void act(() => save({ ...row, data: { ...row.data, active: !row.data.active } }, row.revision), row.data.active ? '停止しました。履歴は残ります。' : '再開しました。')}>
        {row.data.active ? '停止する' : '再開する'}
      </button>
      <button type="button" className="button text-danger" disabled={!enabled || busy} onClick={() => remove(row)}>ゴミ箱へ移動</button>
    </div>
  </article>;

  return <section aria-label="ワンタップ回数記録">
    <h2>ワンタップ回数記録</h2>
    <p className="muted">共用（2人とも見える）記録です。個人的な事象は書かないでください。日付ごとに何回起こったかを＋1回で記録し、カレンダーで振り返れます。</p>
    {notice && <p role="status">{notice}</p>}
    {active.map(item)}
    {!active.length && <p>項目がありません。下から追加してください。</p>}
    <form onSubmit={(e) => { e.preventDefault(); create(title); }}>
      <label>項目を追加
        <select aria-label="プリセットから選ぶ" value={preset} disabled={!enabled || busy}
          onChange={(e) => { setPreset(e.target.value); if (e.target.value) setTitle(e.target.value); }}>
          <option value="">プリセットから選ぶ</option>
          {counterPresets.map((p) => <option key={p} value={p}>{p}</option>)}
        </select>
      </label>
      <label>項目名<input value={title} maxLength={80} disabled={!enabled || busy} onChange={(e) => setTitle(e.target.value)} /></label>
      <button type="submit" className="button primary" disabled={!enabled || busy || !title.trim()}>項目を追加</button>
    </form>
    {stopped.length > 0 && <><h3>停止中</h3>{stopped.map(item)}</>}
  </section>;
}
