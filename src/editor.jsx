import { useEffect, useRef, useState } from 'react';
import { defaultStores, fieldSpec, metaFields, tables } from './schema.js';
import { includesPurchase, safeUrl, validDay } from './model.js';
import { OfferEditor } from './offers.jsx';
import { PurchaseHandoff } from './purchase-handoff.jsx';
import { ScreenshotIntake } from './screenshot-intake.jsx';
import { intakePatch } from './screenshot-intake.js';
import { feedbackMarker, validateOffers } from './offers.js';

// Only warn while an unsaved draft exists; do not persist private input.
export function useUnsavedClose(dirty, close) {
  useEffect(() => {
    if (!dirty) return;
    const warn = event => { event.preventDefault(); event.returnValue = ''; };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [dirty]);
  return () => {
    if (!dirty || window.confirm('未保存の入力があります。破棄して閉じますか？')) close();
  };
}

export function Modal({ title, close, busy, children }) {
  const dialog = useRef(null);
  useEffect(() => {
    const element = dialog.current;
    element.showModal();
    return () => element.close();
  }, []);
  return (
    <dialog ref={dialog} aria-labelledby="dialog-title" onCancel={(event) => {
      event.preventDefault();
      if (!busy) close();
    }}>
      <div className="dialog-head">
        <h2 id="dialog-title">{title}</h2>
        <button className="button secondary" type="button" onClick={close} disabled={busy}>閉じる</button>
      </div>
      {children}
    </dialog>
  );
}

function Field({ name, field, initial, value, set, required, stores, plainCandidates }) {
  const { label, type, options, min, max } = fieldSpec(field);
  if (type === 'offers') return <OfferEditor value={value} set={set}/>;
  if (type === 'checkbox') {
    return <label className="check-field"><input type="checkbox" checked={value === true} onChange={(event) => set(event.target.checked)} />{label}</label>;
  }
  if (type === 'choice') {
    const choices = value && !options.includes(value) ? [value, ...options] : options;
    return <label>{label}<select value={value} onChange={(event) => set(event.target.value)}>
      <option value="">未設定</option>
      {choices.map((choice) => <option key={choice}>{choice}</option>)}
    </select></label>;
  }
  if (type === 'store') {
    return <fieldset className="store-field"><legend>{label}</legend>
      <label>店舗を選ぶ<select value={stores.includes(value) ? value : ''} onChange={(event) => {
        if (event.target.value) set(event.target.value);
      }}>
        <option value="">選択してください</option>
        {stores.map((store) => <option key={store}>{store}</option>)}
      </select></label>
      <label>店舗名を入力<input value={value} onChange={(event) => set(event.target.value)} /></label>
    </fieldset>;
  }
  if (type === 'textarea' || type === 'json') {
    return <label>{type === 'json' && plainCandidates ? '候補リスト（1行に1件）' : label}<textarea rows={type === 'json' ? 2 : 3} value={value} onChange={(event) => set(event.target.value)} /></label>;
  }
  const inputType = type === 'date' && initial && !validDay(initial) ? 'text' : type === 'date' || type === 'number' ? type : 'text';
  return <label>{label}<input type={inputType} min={value === initial && initial < min ? initial : min} max={value === initial && initial > max ? initial : max} step={type === 'number' ? 1 : undefined}
    inputMode={name === 'url' ? 'url' : name === 'phone' ? 'tel' : undefined}
    value={value} required={required} onChange={(event) => set(event.target.value)} /></label>;
}

export function Editor({ kind, row, stores, actor, save, close, online, busy, error, feedback = false, draft }) {
  const fields = feedback ? {title:'要望のタイトル',current:{label:'改善したい内容',type:'textarea'},answer:{label:'対応メモ',type:'textarea'},checked:{label:'対応済み',type:'checkbox'}} : kind === 'meta' ? metaFields : tables[kind].fields;
  const titleField = kind === 'meta' ? 'title' : tables[kind].title;
  const initial = kind === 'meta' ? row?.data.settings ?? {} : row?.data ?? (kind==='items'?draft:undefined) ?? {};
  const plainCandidates = (Array.isArray(initial.candidates) ? initial.candidates : []).every((candidate) => typeof candidate === 'string' && !candidate.includes('\n'));
  const [values, setValues] = useState(() => Object.fromEntries(Object.entries(fields).map(([key, field]) => {
    const { type } = fieldSpec(field);
    const value = initial[key];
    const fallback = {
      qty: 1, purchasePlanned: includesPurchase(initial), status: kind === 'items' ? '検討中' : '',
      timezone: 'Asia/Tokyo',
    };
    if (key === 'purchasePlanned') return [key, fallback.purchasePlanned];
    if (type === 'offers') return [key, Array.isArray(value) ? value : []];
    if (type === 'checkbox') return [key, value === true];
    if (type === 'json') return [key, plainCandidates ? (Array.isArray(value) ? value : []).join('\n') : JSON.stringify(value ?? [], null, 2)];
    return [key, value ?? (!row ? fallback[key] : '') ?? ''];
  })));
  const [id] = useState(() => row?.data.id ?? (kind === 'meta' ? null : crypto.randomUUID()));
  const [changed, setChanged] = useState({});
  const [validation, setValidation] = useState('');
  const [initialSignature] = useState(() => JSON.stringify(values));
  const [ocrPending,setOcrPending] = useState(false);
  const dirty = JSON.stringify(values) !== initialSignature || ocrPending;
  const requestClose = useUnsavedClose(dirty, close);
  const submit = async (event) => {
    event.preventDefault();
    const next = { ...initial, ...(feedback ? {to:feedbackMarker} : {}) };
    try {
      for (const [key, field] of Object.entries(fields)) {
        if (row && !Object.hasOwn(changed, key)) continue;
        const { type, nullable } = fieldSpec(field);
        const value = values[key];
        if (type === 'number') next[key] = value === '' ? (nullable ? null : 0) : Number(value);
        else if (type === 'offers') { validateOffers(value); next[key] = value; }
        else if (type === 'json' && plainCandidates) next[key] = value.split('\n').map((line) => line.trim()).filter(Boolean);
        else if (type === 'json') {
          let parsed;
          try { parsed = JSON.parse(value || '[]'); } catch { throw new Error('候補一覧をJSON配列で入力してください。'); }
          if (!Array.isArray(parsed)) throw new Error('候補一覧をJSON配列で入力してください。');
          next[key] = parsed;
        } else next[key] = value;
      }
      if (kind === 'items' && (changed.actualPrice || !row)) next.actualPriceRecorded = next.actualPrice !== null;
      if (kind !== 'meta' || changed.title) {
        if (!next[titleField]?.trim()) throw new Error(`${fieldSpec(fields[titleField]).label}を入力してください。`);
        next[titleField] = next[titleField].trim();
      }
      if (changed.url && next.url && !safeUrl(next.url)) throw new Error('URLは http:// または https:// から入力してください。');
      if (kind === 'meta') {
        if (next.moveInConfirmed && !validDay(next.moveInDate)) throw new Error('確定した入居日を入力してください。');
        if (changed.timezone && next.timezone) {
          try { new Intl.DateTimeFormat('ja', { timeZone: next.timezone }).format(); }
          catch { throw new Error('タイムゾーンを Asia/Tokyo のように入力してください。'); }
        }
      }
    } catch (issue) {
      setValidation(issue.message);
      return;
    }
    setValidation('');
    await save({
      kind, data: kind === 'meta'
        ? { settings: next, extras: row?.data.extras ?? {} }
        : { ...next, id },
    }, row?.revision ?? 0);
  };
  return (
    <Modal title={feedback ? (row ? '改善要望を編集' : '改善要望を追加') : kind === 'meta' ? 'ノート設定' : row ? '項目を編集' : `${tables[kind].label}に追加`} close={requestClose} busy={busy}>
      <form onSubmit={submit}>
        {dirty&&<p className="muted" role="status">未保存の入力があります。</p>}
        {['items','contacts'].includes(kind)&&<ScreenshotIntake kind={kind} disabled={busy} onPending={setOcrPending} apply={parsed=>{
          const patch=intakePatch(kind,values,parsed,crypto.randomUUID());
          if(!Object.keys(patch).length)return false;
          setValues(previous=>({...previous,...patch}));
          setChanged(previous=>({...previous,...Object.fromEntries(Object.keys(patch).map(key=>[key,true]))}));
          return true;
        }}/>}
        <fieldset className="editor-fields" disabled={busy}>
          {Object.entries(fields).map(([key, field]) => (
            <Field key={key} name={key} field={field} required={key === titleField && kind !== 'meta'}
              initial={initial[key]} value={values[key]} stores={stores} plainCandidates={plainCandidates}
              set={(value) => {
                setValues((previous) => ({ ...previous, [key]: value }));
                setChanged((previous) => ({ ...previous, [key]: true }));
              }}
            />
          ))}
        </fieldset>
        {kind==='items'&&<p className="muted">仮予算・実額は数量分の合計を入力してください。今回の購入対象で実額を保存すると予算集計に反映されます。空欄は未入力、明示した0円は実額0円です。購入状況や完了チェックだけでは実額になりません。</p>}
        {kind==='items'&&row&&<PurchaseHandoff item={initial} dirty={Object.keys(changed).length>0}/>}
        {row?.updatedAt && <p className="muted">更新 {row.updatedAt.toDate().toLocaleString('ja-JP')}・{row.updatedBy === actor ? '自分' : '共有相手'}</p>}
        {(validation || error) && <p className="alert" role="alert">{validation || error}</p>}
        {!online && <p className="muted">通信が戻ると保存できます。</p>}
        <div className="dialog-foot"><button className="button primary" disabled={busy || !online}>{busy ? '保存中…' : '保存'}</button></div>
      </form>
    </Modal>
  );
}
