import { useRef, useState } from 'react';
import { bumpCounter, counterActorOn, counterColor, counterColors, counterCountOn, counterMonth, counterPresets, monthSwipeDelta, toggleCounterDay } from './counters.js';
import './counters.css';

// One-tap calendar marks, shared by both members. Pick an item, then tap
// dates to mark them (tap again to clear); or tap a date first and toggle
// items in that day's list. Saving goes through the normal record store
// (revision-checked); a conflict asks for a retry.
export function Counters({ rows, today, save, remove, enabled, busy, actor = '' }) {
  const [month, setMonth] = useState(today.slice(0, 7));
  const monthGesture = useRef(null);
  const [selectedKey, setSelectedKey] = useState(null);
  const [selectedDate, setSelectedDate] = useState(today);
  const [notice, setNotice] = useState('');
  const [undo, setUndo] = useState(null);
  const [form, setForm] = useState(null); // {key|null, title, color}
  const active = rows.filter((r) => r.data.active);
  const stopped = rows.filter((r) => !r.data.active);
  const selected = active.find((r) => r.key === selectedKey) ?? null;
  const [y, m] = month.split('-').map(Number);
  const first = new Date(Date.UTC(y, m - 1, 1)).getUTCDay();
  const last = new Date(Date.UTC(y, m, 0)).getUTCDate();
  const cells = [...Array(first).fill(null), ...Array.from({ length: last }, (_, i) => i + 1)];

  async function act(fn, ok) {
    setNotice('');
    try {
      const done = await fn();
      setNotice(done ? ok : '保存できませんでした。最新状態を確認して再試行してください。');
      return done;
    } catch { setNotice('保存できませんでした。最新状態を確認して再試行してください。'); return false; }
  }
  const toggle = (row, date) => {
    const marked = counterCountOn(row.data, date) > 0;
    void act(async () => {
      const ok = await save({ ...row, data: toggleCounterDay(row.data, date, actor) }, row.revision);
      if (ok) setUndo({ row, date });
      return ok;
    }, marked ? `${date}の「${row.data.title}」を消しました。` : `${date}に「${row.data.title}」を入れました。`);
  };
  const decrement = (row, date) => void act(
    () => save({ ...row, data: bumpCounter(row.data, date, -1, actor) }, row.revision),
    `${date}の「${row.data.title}」を1回減らしました。`);
  const undoLast = () => {
    if (!undo) return;
    const { row, date } = undo;
    // Restore only the exact revision produced by our mark/unmark. Using
    // the latest revision would overwrite a partner's intervening update.
    const expectedRevision = row.revision + 1;
    const current = rows.find((r) => r.key === row.key);
    if (!current || current.revision > expectedRevision) {
      setUndo(null);
      setNotice('別の更新があるため取り消せません。最新の記録を確認してください。');
      return;
    }
    void act(async () => {
      const ok = await save(row, expectedRevision);
      if (ok) setUndo(null);
      return ok;
    }, `${date}の変更を取り消しました。`);
  };
  const tapDate = (date) => {
    setSelectedDate(date);
    if (selected) toggle(selected, date);
  };
  const shiftMonth = (delta) => {
    const next = new Date(Date.UTC(y, m - 1 + delta, 1));
    const nextMonth = next.toISOString().slice(0, 7);
    const nextLast = new Date(Date.UTC(next.getUTCFullYear(), next.getUTCMonth()+1, 0)).getUTCDate();
    const day = Math.min(Number(selectedDate.slice(8)), nextLast);
    setMonth(nextMonth);
    setSelectedDate(nextMonth + '-' + String(day).padStart(2,'0'));
  };
  const openAdd = (preset) => setForm({ key: null, title: preset?.title ?? '', color: preset?.color ?? 'blue' });
  const submitForm = () => {
    const title = form.title.trim();
    if (!title) return;
    if (form.key) {
      const row = rows.find((r) => r.key === form.key);
      if (!row) return;
      void act(async () => {
        const ok = await save({ ...row, data: { ...row.data, title, color: form.color } }, row.revision);
        if (ok) setForm(null);
        return ok;
      }, '項目を更新しました。');
    } else {
      void act(async () => {
        const id = crypto.randomUUID();
        const ok = await save({ kind: 'counters', data: { id, title, color: form.color, active: true, days: [] } }, 0);
        if (ok) { setForm(null); setSelectedKey('counters~' + id); }
        return ok;
      }, '項目を追加しました。');
    }
  };
  const setActive = (row, next) => void act(
    () => save({ ...row, data: { ...row.data, active: next } }, row.revision),
    next ? '再開しました。' : '停止しました。履歴は残ります。');

  const monthLabel = (row) => { const m = counterMonth(row.data, month, today); return '実績' + m.total + '回' + (m.planned ? '・予定' + m.planned + '回' : ''); };
  const recorderLabel = (row, date) => { const who = counterActorOn(row.data, date); return who ? (who === actor ? '自分' : '共有相手') : '記録者不明（旧記録）'; };
  const chip = (row) => {
    const color = counterColor(row.data);
    const on = selectedKey === row.key;
    return <button key={row.key} type="button" className={'counter-chip' + (on ? ' on' : '')}
      aria-pressed={on} disabled={!enabled || busy}
      aria-label={row.data.title + (on ? 'を選択中。日付をタップで入れる・消す' : 'を選ぶ')}
      onClick={() => setSelectedKey(on ? null : row.key)}>
      <span className="counter-dot" style={{ background: color.value }} aria-hidden="true" />
      {row.data.title}
      <small>{monthLabel(row)}</small>
    </button>;
  };
  const marksOn = (date) => active.filter((r) => counterCountOn(r.data, date) > 0);
  const dayLabel = (date) => {
    const names = marksOn(date).map((r) => r.data.title + (date > today ? '（予定）' : ''));
    return date + (names.length ? ' ' + names.join('・') : ' 記録なし')
      + (selected ? `。押すと「${selected.data.title}」を${counterCountOn(selected.data, date) ? '消す' : '入れる'}` : '。押すとその日の項目を表示');
  };
  const dateHeading = (() => {
    const [yy, mm, dd] = selectedDate.split('-').map(Number);
    const dow = '日月火水木金土'[new Date(Date.UTC(yy, mm - 1, dd)).getUTCDay()];
    return `${yy}年${mm}月${dd}日（${dow}）`;
  })();

  return <section aria-label="ワンタップ記録" className="counters">
    <h2>ワンタップ記録</h2>
    <p className="muted">項目を選んで日付をタップ。もう一度で消えます。</p>
    {notice && <p role="status" className="counter-notice">{notice}
      {undo && <button type="button" className="button secondary" disabled={!enabled || busy} onClick={undoLast}>取り消す</button>}
    </p>}

    <div className="counter-chips" role="group" aria-label="項目を選ぶ">
      {active.map(chip)}
      <button type="button" className="counter-chip add" disabled={!enabled || busy} onClick={() => openAdd()}>＋ 項目を追加</button>
    </div>
    {!active.length && <div className="counter-empty">
      <p>まず項目を追加してください。</p>
      <div className="counter-chips">
        {counterPresets.map((p) => <button key={p.title} type="button" className="counter-chip" disabled={!enabled || busy} onClick={() => openAdd(p)}>
          <span className="counter-dot" style={{ background: counterColors.find((c) => c.id === p.color).value }} aria-hidden="true" />{p.title}を追加
        </button>)}
      </div>
    </div>}
    <p className="muted">{selected
      ? `「${selected.data.title}」を選択中`
      : '日付をタップすると、その日の項目が出ます。'}</p>

    <div className="counter-monthbar">
      <button type="button" className="button secondary" aria-label="前月" onClick={() => shiftMonth(-1)}>‹ 前月</button>
      <strong className="counter-month-swipe" title="左右にスワイプして月を移動" onPointerDown={event=>{
        if (event.button !== 0 || !event.isPrimary) return;
        monthGesture.current = { id: event.pointerId, x: event.clientX, y: event.clientY };
        try { event.currentTarget.setPointerCapture(event.pointerId); } catch { /* cancelled pointer */ }
      }} onPointerUp={event=>{
        const start = monthGesture.current;
        monthGesture.current = null;
        if (!start || start.id !== event.pointerId) return;
        const delta = monthSwipeDelta(event.clientX - start.x, event.clientY - start.y);
        if (delta) shiftMonth(delta);
      }} onPointerCancel={()=>{monthGesture.current=null}} onLostPointerCapture={()=>{monthGesture.current=null}}>{y}年{m}月</strong>
      <button type="button" className="button secondary" aria-label="翌月" onClick={() => shiftMonth(1)}>翌月 ›</button>
    </div>
    <p className="counter-swipe-hint">年月を左右にスワイプして月移動</p>
    <div className="counter-cal" role="grid" aria-label={`${y}年${m}月のカレンダー`}>
      {['日', '月', '火', '水', '木', '金', '土'].map((d) => <span key={d} className="counter-dow" aria-hidden="true">{d}</span>)}
      {cells.map((day, i) => {
        if (!day) return <span key={'x' + i} aria-hidden="true" />;
        const date = month + '-' + String(day).padStart(2, '0');
        return <button key={date} type="button"
          className={'counter-day' + (date === today ? ' today' : '') + (date === selectedDate ? ' sel' : '')}
          disabled={!enabled || busy} aria-label={dayLabel(date)} aria-pressed={date === selectedDate}
          onClick={() => tapDate(date)}>
          <span className="counter-daynum">{day}</span>
          <span className="counter-marks" aria-hidden="true">
            {marksOn(date).map((r) => {
              const count = counterCountOn(r.data, date);
              return <span key={r.key} className="counter-mark" style={{ background: counterColor(r.data).value }}>
                {[...r.data.title.trim()][0]}{count > 1 && <sup>{count}</sup>}
              </span>;
            })}
          </span>
        </button>;
      })}
    </div>
    {active.length > 0 && <p className="counter-legend">表示月（未来日は予定で、実績に含めません）：
      {active.map((r) => <span key={r.key}><span className="counter-dot" style={{ background: counterColor(r.data).value }} aria-hidden="true" />{r.data.title} {monthLabel(r)}</span>)}
    </p>}

    <div className="counter-daydetail">
      <h3>選択日：{dateHeading}の項目</h3>
      {active.length ? active.map((row) => {
        const count = counterCountOn(row.data, selectedDate);
        return <div key={row.key} className="counter-detailrow">
          <span className="counter-detailname">
            <span className="counter-dot" style={{ background: counterColor(row.data).value }} aria-hidden="true" />
            {row.data.title}{count > 0 && <small> {count}回{selectedDate > today ? '（予定・実績に含めません）' : ''} ／ 記録：{recorderLabel(row, selectedDate)}</small>}
          </span>
          {count > 1 && <button type="button" className="button secondary" disabled={!enabled || busy}
            aria-label={`${selectedDate}の${row.data.title}を1回減らす`} onClick={() => decrement(row, selectedDate)}>1減らす</button>}
          <button type="button" className="button secondary" disabled={!enabled || busy}
            aria-label={`${selectedDate}に${row.data.title}を${count ? '削除' : '追加'}`}
            onClick={() => toggle(row, selectedDate)}>{count ? '削除' : '追加'}</button>
        </div>;
      }) : <p className="muted">項目を追加すると、ここからその日に入れられます。</p>}
    </div>

    {form && <form className="counter-form" onSubmit={(e) => { e.preventDefault(); submitForm(); }}>
      <h3>{form.key ? '項目を編集' : '項目を追加'}</h3>
      {!form.key && <div className="counter-chips" role="group" aria-label="例から選ぶ">
        {counterPresets.map((p) => <button key={p.title} type="button" className="counter-chip" disabled={!enabled || busy}
          onClick={() => setForm({ key: null, title: p.title, color: p.color })}>
          <span className="counter-dot" style={{ background: counterColors.find((c) => c.id === p.color).value }} aria-hidden="true" />{p.title}
        </button>)}
      </div>}
      <label>項目名<input value={form.title} maxLength={80} disabled={!enabled || busy}
        onChange={(e) => setForm({ ...form, title: e.target.value })} /></label>
      <fieldset>
        <legend>色</legend>
        <div className="counter-colors">
          {counterColors.map((c) => <button key={c.id} type="button"
            className={'counter-color' + (form.color === c.id ? ' on' : '')}
            style={{ background: c.value }} disabled={!enabled || busy}
            aria-label={'色 ' + c.label} aria-pressed={form.color === c.id}
            onClick={() => setForm({ ...form, color: c.id })}>{form.color === c.id ? '✓' : ''}</button>)}
        </div>
      </fieldset>
      <p className="counter-preview">プレビュー
        <span className="counter-chip on"><span className="counter-dot"
          style={{ background: counterColors.find((c) => c.id === form.color).value }} aria-hidden="true" />{form.title.trim() || '項目名'}</span>
      </p>
      <div className="counter-formactions">
        <button type="submit" className="button primary" disabled={!enabled || busy || !form.title.trim()}>{form.key ? '保存する' : '追加する'}</button>
        <button type="button" className="button secondary" disabled={busy} onClick={() => setForm(null)}>キャンセル</button>
      </div>
    </form>}

    {active.length > 0 && <div className="counter-manage">
      <h3>項目一覧</h3>
      {active.map((row) => <div key={row.key} className="counter-detailrow">
        <span className="counter-detailname">
          <span className="counter-dot" style={{ background: counterColor(row.data).value }} aria-hidden="true" />
          {row.data.title}<small> 表示月{monthLabel(row)}</small>
        </span>
        <button type="button" className="button secondary" disabled={!enabled || busy}
          aria-label={row.data.title + 'を編集'}
          onClick={() => setForm({ key: row.key, title: row.data.title, color: counterColor(row.data).id })}>編集</button>
        <button type="button" className="button secondary" disabled={!enabled || busy}
          onClick={() => setActive(row, false)}>停止する</button>
        <button type="button" className="button text-danger" disabled={!enabled || busy}
          aria-label={row.data.title + 'をゴミ箱へ移動'} onClick={() => remove(row)}>ゴミ箱へ</button>
      </div>)}
    </div>}
    {stopped.length > 0 && <div className="counter-manage">
      <h3>停止中</h3>
      {stopped.map((row) => <div key={row.key} className="counter-detailrow">
        <span className="counter-detailname">
          <span className="counter-dot" style={{ background: counterColor(row.data).value }} aria-hidden="true" />
          {row.data.title}<small> 履歴は残っています</small>
        </span>
        <button type="button" className="button secondary" disabled={!enabled || busy}
          onClick={() => setActive(row, true)}>再開する</button>
        <button type="button" className="button text-danger" disabled={!enabled || busy}
          aria-label={row.data.title + 'をゴミ箱へ移動'} onClick={() => remove(row)}>ゴミ箱へ</button>
      </div>)}
    </div>}
  </section>;
}
