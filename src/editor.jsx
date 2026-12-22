import {ContractFields} from './contract-deadline-list.jsx';
import {readContractInfo,applyContractInfo} from './contract-deadlines.js';
import {validatePurposeCatalog,supportsPurpose} from './shared-purpose-catalog.js';
import { useEffect, useId, useRef, useState } from 'react';
import { fieldSpec, metaFields, tables } from './schema.js';
import {linkedFixedCostId} from './list-organize.js';
import {isPlainGuideMemo} from './memo-entry.js';
import { includesPurchase, safeUrl, validDay, canAdoptOfferBudget, isWishlistItem, taskProgressPatch, shiftCalendarDay } from './model.js';
import { ItemThumbnail } from './item-thumbnail.jsx';
import { OfferEditor } from './offers.jsx';
import { DimensionCheck } from './dimensions.jsx';
import { PurchaseHandoff } from './purchase-handoff.jsx';
import { ScreenshotIntake } from './screenshot-intake.jsx';
import { intakePatch } from './screenshot-intake.js';
import { feedbackMarker, validateOffers } from './offers.js';
import {canClassifyTodo,todoClassification,todoClassifications,classifyTodo} from './todo-classification.js';

// Only warn while an unsaved draft exists; do not persist private input.
export function useUnsavedClose(dirty, close, onDirty) {
  useEffect(() => {
    if (!dirty) return;
    const warn = event => { event.preventDefault(); event.returnValue = ''; };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [dirty]);
  return () => {
    if (!dirty) close();
    else if (onDirty) onDirty();
    else if (window.confirm('未保存の入力があります。破棄して閉じますか？')) close();
  };
}

export function Modal({ title, close, busy, children, initialFocusRef }) {
  const dialog = useRef(null);
  useEffect(() => {
    const element = dialog.current;
    element.showModal();
    if(initialFocusRef?.current){initialFocusRef.current.focus({preventScroll:true});initialFocusRef.current.scrollIntoView({block:'nearest'});}
    return () => element.close();
  }, []);
  return (
    <dialog ref={dialog} aria-labelledby="dialog-title" onCancel={(event) => {
      event.preventDefault();
      if (!busy) close();
    }}>
      <div className="dialog-head">
        <h2 id="dialog-title">{title}</h2>
        <button className="button secondary dialog-close-icon" type="button" onClick={close} disabled={busy} aria-label="閉じる" title="閉じる"><svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true"><path d="m6 6 12 12M18 6 6 18"/></svg></button>
      </div>
      {children}
    </dialog>
  );
}

export function CategorySelect({label,value,set,categories}){
  const [custom,setCustom]=useState(false);
  const choices=[...new Set([...categories.filter(n=>n!=='未分類'),...(value&&!custom?[value]:[])])];
  return <><label>{label}<select aria-label={label} value={custom?'__new_category__':value} onChange={e=>{
    if(e.target.value==='__new_category__'){setCustom(true);set('');}
    else{setCustom(false);set(e.target.value);}
  }}><option value="">未分類</option>{choices.map(n=><option key={n} value={n}>{n}</option>)}<option value="__new_category__">＋ 新しい分類を入力</option></select></label>
  {custom&&<label>新しい分類名<input maxLength={80} value={value} onChange={e=>set(e.target.value)} required/></label>}</>;
}
function Field({ name, field, initial, value, set, required, stores, plainCandidates, categories, categoryField, categoryDropdown, adoptBudget, reviewTarget, inputRef, invalid, describedBy }) {
  const { label, type, options, min, max } = fieldSpec(field);
  if (categoryDropdown) return <CategorySelect label={label} value={value} set={set} categories={categories}/>;
  if (type === 'offers') return <OfferEditor value={value} set={set} adoptBudget={adoptBudget} reviewTarget={reviewTarget}/>;
  if (type === 'checkbox') {
    return <label className="check-field"><input type="checkbox" checked={value === true} onChange={(event) => set(event.target.checked)} />{label}</label>;
  }
  if (type === 'choice') {
    const choices = value && !options.includes(value) ? [value, ...options] : options;
    return <label>{label}<select aria-label={label} value={value} onChange={(event) => set(event.target.value)}>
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
    return <label>{type === 'json' && plainCandidates ? '候補リスト（1行に1件）' : label}<textarea aria-label={type === 'json' && plainCandidates ? '候補リスト（1行に1件）' : label} rows={type === 'json' ? 2 : 3} value={value} onChange={(event) => set(event.target.value)} /></label>;
  }
  const inputType = type === 'date' && initial && !validDay(initial) ? 'text' : type === 'date' || type === 'number' ? type : 'text';
  return <label>{label}<input ref={inputRef} aria-invalid={invalid||undefined} aria-describedby={describedBy} type={inputType} min={value === initial && initial < min ? initial : min} max={value === initial && initial > max ? initial : max} step={type === 'number' ? 1 : undefined}
    inputMode={name === 'url' ? 'url' : name === 'phone' ? 'tel' : undefined}
    value={value} required={required} list={categoryField&&categories.length?'editor-category-options':undefined} onChange={(event) => set(event.target.value)} /></label>;
}

const memoFields={title:'題名',detail:{...tables.guides.fields.detail,label:'本文'},url:'URL（任意）',topic:'分類（任意）'};

const purchaseGroups = [
  { key: 'basic', label: '基本情報・購入状況', keys: [] },
  { key: 'product', label: '商品・店舗・購入候補', keys: ['product','manufacturer','store','url','offers','candidates'] },
  { key: 'delivery', label: '購入時期・配送・担当', keys: ['phase','delivery','buyer','owner','check'] },
];

export function Editor({ kind, row, stores, actor, save, close, online, busy, error, stale=false, feedback = false, draft, measurements = [], categories=[], reviewDemo=false, live=false, remove, noteSettings={}, relativeDeadlineCount=0, focusMoveDate=false, purposeEnabled=false, contractEnabled=false, contractItems=[], contractStartOpen=false, initialReadOnly=false, memoOnly=false }) {
  const [reading,setReading]=useState(Boolean(row&&kind==='measurements'&&initialReadOnly));
  const measurementTitleRef=useRef(null),measurementReadRef=useRef(null),focusMeasurementEdit=useRef(false);
  useEffect(()=>{if(!reading&&focusMeasurementEdit.current){focusMeasurementEdit.current=false;const field=measurementTitleRef.current;field?.focus({preventScroll:true});field?.scrollIntoView({block:'center'});}},[reading]);
  const initial = kind === 'meta' ? row?.data.settings ?? {} : row?.data ?? (['items','tasks','measurements','guides'].includes(kind)?draft:undefined) ?? {};
  const plainMemo=kind==='guides'&&!feedback&&memoOnly&&(!row||isPlainGuideMemo(initial));
  const baseFields = feedback ? {title:'要望のタイトル',current:{label:'改善したい内容',type:'textarea'},answer:{label:'対応メモ',type:'textarea'},checked:{label:'対応済み',type:'checkbox'}} : kind === 'meta' ? metaFields : plainMemo ? memoFields : tables[kind].fields;
  const titleField = kind === 'meta' ? 'title' : tables[kind].title;
  const classifiable=live&&!feedback&&canClassifyTodo({kind,data:initial});
  const initialClass=classifiable?todoClassification({kind,data:initial}):'';
  const [classification,setClassification]=useState(initialClass);
  const fields = kind === 'tasks' && classification === 'todo'
    ? { ...baseFields, title: 'ToDo名' } : baseFields;
  // Read-only until a valid shared catalog is supplied. No inferred assignments.
  let purposeCatalog=[];
  try{purposeCatalog=validatePurposeCatalog(noteSettings.purposeCatalog??[])}catch{}
  const purposeEditable=purposeEnabled&&live&&!feedback&&supportsPurpose({kind,data:initial})&&purposeCatalog.length>0;
  const initialPurpose=typeof initial.purposeId==='string'?initial.purposeId:'';
  const [purpose,setPurpose]=useState(initialPurpose);
  const purposeChanged=purposeEditable&&purpose!==initialPurpose;
  const contractEditable=contractEnabled&&live&&!feedback&&kind==='guides'&&!plainMemo;
  const [originalContract]=useState(()=>readContractInfo(initial));
  const [contract,setContract]=useState(originalContract.value);
  const contractChanged=contractEditable&&!originalContract.invalid&&JSON.stringify(contract)!==JSON.stringify(originalContract.value);
  const classificationHelpId=useId();
  const originalClass=classifiable?todoClassification({kind,data:{...initial,todoClassification:undefined}}):'';
  const selectedClassLabel=todoClassifications.find(([key])=>key===classification)?.[1];
  const originalClassLabel=todoClassifications.find(([key])=>key===originalClass)?.[1];
  const classificationChanged=classification!==initialClass;
  const retainsOriginalFields=classification!==originalClass;
  const showClassificationHelp=classifiable&&(classificationChanged||retainsOriginalFields);
  const linkedGuide=kind==='guides'&&Boolean(linkedFixedCostId(initial));
  const lockedGuideField=key=>linkedGuide&&['title','amount','costBasis'].includes(key);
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
  const offsetValue=values.dueOffsetDays;
  const relativeOffset=offsetValue===''||offsetValue==null?null:Number(offsetValue);
  const relativeDate=Number.isInteger(relativeOffset)&&Math.abs(relativeOffset)<=36500?shiftCalendarDay(noteSettings.moveInDate,relativeOffset):'';
  const fixedDate=kind==='delivery'?values.date:values.due;
  const relativeHelp=validDay(fixedDate)?'固定の期限 '+fixedDate.replaceAll('-','/')+' を優先します。':relativeOffset===null?'相対日数を入力すると入居日から期限を計算します。':!Number.isInteger(relativeOffset)||Math.abs(relativeOffset)>36500?'相対日数は範囲内の整数で入力してください。':relativeDate?(noteSettings.moveInConfirmed?'計算した期限：':'予定：')+relativeDate.replaceAll('-','/')+(noteSettings.moveInConfirmed?'':'（入居日未確定）'):'入居日が未設定、または計算できない日付です。';
  const [id] = useState(() => row?.data.id ?? (kind === 'meta' ? null : crypto.randomUUID()));
  const [changed, setChanged] = useState({});
  const [validation, setValidation] = useState('');
  const missingTitleMessage = () => `${fieldSpec(fields[titleField]).label}を入力してください。`;
  const moveDateRef=useRef(null),validationId=useId();
  const moveDateError=kind==='meta'&&validation==='確定した入居日を入力してください。';
  useEffect(()=>{if(moveDateError){moveDateRef.current?.focus({preventScroll:true});moveDateRef.current?.scrollIntoView({block:'center'})}},[moveDateError]);
  const [trashConfirm,setTrashConfirm]=useState(false);
  const canTrash=Boolean(row&&kind!=='meta'&&!linkedGuide&&remove);
  const [initialSignature] = useState(() => JSON.stringify(values));
  const [ocrPending,setOcrPending] = useState(false);
  const [thumbnailPending,setThumbnailPending]=useState(false);
  const [handoffPending,setHandoffPending] = useState(false);
  const [handoffCopying,setHandoffCopying] = useState(false);
  const [expanded,setExpanded] = useState({ product:false, delivery:false });
  const productSection = useRef(null);
  const offerHeading = useRef(null);
  const focusOffers = target => {
    if (!productSection.current || !target) return;
    productSection.current.open = true;
    setExpanded(previous => previous.product ? previous : {...previous,product:true});
    target.focus({preventScroll:true});
    target.scrollIntoView({block:'center'});
  };
  const jumpToOffers = () => focusOffers(offerHeading.current);
  const dirty = JSON.stringify(values) !== initialSignature || classification!==initialClass || purposeChanged || contractChanged || ocrPending || thumbnailPending;
  // Keep ToDo's discard decision inside the editor: mobile browsers may suppress native confirm.
  const [closeConfirm,setCloseConfirm]=useState(false);
  const closeDecisionRef=useRef(null),lastEditFocus=useRef(null),saveErrorRef=useRef(null);
  // PurchaseHandoff is items-only; its pending-input confirmation stays unchanged.
  const inlineClose=live&&kind==='tasks'&&!feedback;
  const showCloseConfirm=inlineClose&&closeConfirm&&(dirty||handoffPending);
  const resumeEditing=()=>{
    setCloseConfirm(false);
    const target=lastEditFocus.current;
    requestAnimationFrame(()=>{if(target?.isConnected&&!target.disabled)target.focus({preventScroll:true});});
  };
  useEffect(()=>{
    if(closeConfirm&&!dirty&&!handoffPending)setCloseConfirm(false);
  },[closeConfirm,dirty,handoffPending]);
  useEffect(()=>{
    if(showCloseConfirm){closeDecisionRef.current?.focus({preventScroll:true});closeDecisionRef.current?.scrollIntoView({block:'nearest'});}
  },[showCloseConfirm]);
  useEffect(()=>{
    if(showCloseConfirm&&!busy&&(error||validation)){
      saveErrorRef.current?.focus({preventScroll:true});
      saveErrorRef.current?.scrollIntoView({block:'nearest'});
    }
  },[showCloseConfirm,busy,error,validation]);
  const requestClose = useUnsavedClose(dirty||handoffPending, close,inlineClose?()=>{
    if(showCloseConfirm)resumeEditing();else setCloseConfirm(true);
  }:undefined);
  const renderField = (key, field) => <Field key={key} name={key} field={field}
    required={key === titleField && kind !== 'meta'}
    reviewTarget={key==='offers'?offerHeading:undefined}
    inputRef={kind==='meta'&&key==='moveInDate'?moveDateRef:kind==='measurements'&&key===titleField?measurementTitleRef:undefined} invalid={key==='moveInDate'&&moveDateError} describedBy={key==='moveInDate'&&moveDateError?validationId:undefined}
    initial={initial[key]} value={values[key]} stores={stores} plainCandidates={plainCandidates} categories={categories} categoryField={!feedback&&kind!=='meta'&&key===tables[kind].group} categoryDropdown={kind==='items'&&key==='category'||kind==='tasks'&&key==='stage'}
    adoptBudget={kind==='items'&&key==='offers'&&canAdoptOfferBudget({...values,actualPrice:values.actualPrice===''?null:Number(values.actualPrice),actualPriceRecorded:changed.actualPrice?values.actualPrice!=='':initial.actualPriceRecorded})?({amount,complete})=>{
      const before=values.estimatedPrice;
      if(!window.confirm('仮予算を '+(before===''?'未入力':Number(before).toLocaleString('ja-JP')+'円')+' → '+amount.toLocaleString('ja-JP')+'円に変更します。'+(!complete?' 未確認費用は含みません。':'')+(!values.purchasePlanned?' 今回の購入対象にも追加します。':'')+' 保存するまで共有されません。'))return;
      setValues(previous=>({...previous,estimatedPrice:amount,purchasePlanned:true}));
      setChanged(previous=>({...previous,estimatedPrice:true,purchasePlanned:true}));
    }:undefined}
    set={value => {
      if(kind==='tasks'&&key===titleField&&validation===missingTitleMessage()&&value.trim())setValidation('');
      if(moveDateError&&['moveInDate','moveInConfirmed'].includes(key))setValidation('');
      if(kind==='tasks'&&['status','completed'].includes(key)){
        setValues(previous=>({...previous,...taskProgressPatch(previous,key,value)}));
        setChanged(previous=>({...previous,status:true,completed:true}));
      }else{
        setValues(previous => ({ ...previous, [key]:value }));
        setChanged(previous => ({ ...previous, [key]:true }));
      }
    }} />;
  // Reveal a hidden invalid field before native constraint validation focuses it.
  const revealInvalid = event => {
    const section = event.target.closest('details[data-purchase-group]');
    if (!section || section.open) return;
    section.open = true;
    setExpanded(previous => ({...previous,[section.dataset.purchaseGroup]:true}));
  };
  const submit = async (event) => {
    event.preventDefault();
    if(stale||busy||!online||ocrPending||thumbnailPending||handoffCopying)return;
    // Viewing an existing item should not make another member's draft stale.
    if(row&&!dirty){requestClose();return;}
    if(handoffPending&&!window.confirm('家計簿連携用の未コピー入力があります。品目を保存して連携用の入力を破棄しますか？'))return;
    const next = { ...(classifiable?classifyTodo({kind,data:initial},classification):initial), ...(feedback ? {to:feedbackMarker} : {}), ...(plainMemo&&!row?{costBasis:'集計対象外'}:{}) };
    try {
      for (const [key, field] of Object.entries(fields)) {
        if (lockedGuideField(key)||row && !Object.hasOwn(changed, key)) continue;
        const { type, nullable } = fieldSpec(field);
        const value = values[key];
        if (type === 'number') next[key] = value === '' ? (nullable ? null : 0) : Number(value);
        else if (type === 'offers') {
          try { validateOffers(value); }
          catch (issue) {
            focusOffers(productSection.current?.querySelector('.offer-editor input[aria-invalid="true"]'));
            throw issue;
          }
          next[key] = value;
        }
        else if (type === 'json' && plainCandidates) next[key] = value.split('\n').map((line) => line.trim()).filter(Boolean);
        else if (type === 'json') {
          let parsed;
          try { parsed = JSON.parse(value || '[]'); } catch { throw new Error('候補一覧をJSON配列で入力してください。'); }
          if (!Array.isArray(parsed)) throw new Error('候補一覧をJSON配列で入力してください。');
          next[key] = parsed;
        } else next[key] = value;
      }
      if(contractChanged){const patched=applyContractInfo(next,contract);if(Object.hasOwn(patched,'contractInfo'))next.contractInfo=patched.contractInfo;else delete next.contractInfo;}
      if(purposeChanged){
        if(purpose&&!purposeCatalog.some(p=>p.id===purpose))throw new Error('目的の分類を選び直してください。');
        if(purpose)next.purposeId=purpose;else delete next.purposeId;
      }
      if (kind === 'items' && (changed.actualPrice || !row)) next.actualPriceRecorded = next.actualPrice !== null;
      // Promotion is an explicit purchase/ownership/status change. Preserve the record ID and comparison data.
      if(kind==='items'&&next.wishCandidate===true){
        if(changed.wishCandidate && values.wishCandidate===true){
          if(!values.purchasePlanned)next.purchasePlanned=false;
          if(!isWishlistItem(next))throw new Error('ほしい物にするには購入対象を外し、未購入・未所有・未完了で実額未入力の状態にしてください。');
        }else if(!isWishlistItem(next))next.wishCandidate=false;
      }
      if (kind !== 'meta' || changed.title) {
        if (!next[titleField]?.trim()) throw new Error(missingTitleMessage());
        next[titleField] = next[titleField].trim();
      }
      if (changed.url && next.url && !safeUrl(next.url)) throw new Error('URLは http:// または https:// から入力してください。');
      if (kind === 'meta') {
        if (next.moveInConfirmed && !validDay(next.moveInDate)) {
          // A repeated invalid submission must also return focus to the date.
          if(moveDateError){moveDateRef.current?.focus({preventScroll:true});moveDateRef.current?.scrollIntoView({block:'center'})}
          throw new Error('確定した入居日を入力してください。');
        }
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
    // Keep the decision visible on failed saves; successful saves close the Editor in the parent.
    await save({
      kind, data: kind === 'meta'
        ? { settings: next, extras: row?.data.extras ?? {} }
        : { ...next, id },
    }, row?.revision ?? 0);
  };
  return (
    <Modal title={reading?'採寸結果':feedback ? (row ? '改善要望を編集' : '改善要望を追加') : kind === 'meta' ? 'ノート設定' : plainMemo ? (row?'メモを編集':'メモを追加') : row ? '項目を編集' : kind==='guides'&&contractStartOpen?'保険・契約・保証を追加' : kind==='guides'&&initial.topic==='固定費'?'固定費の見積もりを追加' : kind==='guides'&&initial.costBasis==='集計対象外'?'生活メモを追加' : kind==='items'&&initial.wishCandidate===true?'ほしい物に追加':`${tables[kind].label}に追加`} close={requestClose} busy={busy||handoffCopying||thumbnailPending} initialFocusRef={focusMoveDate?moveDateRef:kind==='measurements'?(reading?measurementReadRef:measurementTitleRef):undefined}>
      {reading?<section className="measurement-read" aria-label="採寸の閲覧">
        <p ref={measurementReadRef} tabIndex={-1} className="muted">閲覧中・内容は変更されません。</p>
        {stale&&<p role="alert">別の端末で更新されました。閉じて最新の記録を開き直してください。</p>}
        {!online&&<p role="status" className="muted">同期・通信または編集権限を確認できないため、現在は閲覧のみ可能です。</p>}
        <dl>{Object.entries(fields).filter(([key])=>key!=='unit'&&(['title','answer','checked'].includes(key)||String(initial[key]??'').trim())).map(([key,field])=><div key={key}><dt>{fieldSpec(field).label}</dt><dd>{key==='checked'?(initial.checked===true?'確認済み':'未確認'):key==='answer'?(String(initial.answer??'').trim()?[initial.answer,initial.unit].filter(v=>v!=null&&v!=='').join(' '):'未入力'+(initial.unit?'（単位：'+initial.unit+'）':'')):String(initial[key]??'').trim()||'未入力'}</dd></div>)}</dl>
        <button type="button" className="button primary" disabled={!online||busy||stale} onClick={()=>{focusMeasurementEdit.current=true;setReading(false)}}>編集する</button>
      </section>:<form className={kind==='measurements'?'measurement-editor':undefined} onSubmit={submit} onInvalidCapture={revealInvalid} onFocusCapture={event=>{if(!event.target.closest('[data-todo-close-confirm]'))lastEditFocus.current=event.target;}}>
        {showCloseConfirm&&<section className="data-card" aria-label="未保存の変更の確認" data-todo-close-confirm>
          <p role="alert">{dirty?'未保存の入力があります。保存するか、破棄して閉じるかを選んでください。':'連携用の未コピー入力があります。'}</p>
          <div className="record-actions">
            <button ref={closeDecisionRef} type="button" className="button secondary" disabled={busy} onClick={resumeEditing}>編集に戻る</button>
            <button type="button" className="button text-danger" disabled={busy||handoffCopying||thumbnailPending} onClick={close}>破棄して閉じる</button>
            <button type="submit" className="button primary" disabled={busy||!online||stale||ocrPending||thumbnailPending||handoffCopying||trashConfirm}>保存して閉じる</button>
          </div>
        </section>}
        {dirty&&<p className="muted" role="status">未保存の入力があります。</p>}
        {stale&&<p className="alert" role="alert">別の編集が先に保存されました。入力内容は保持しています。必要な内容を控え、閉じて最新の項目を開き直してください。</p>}
        {['items','contacts'].includes(kind)&&<ScreenshotIntake kind={kind} itemValues={kind==='items'?values:undefined} disabled={busy} onPending={setOcrPending} apply={parsed=>{
          const patch=intakePatch(kind,values,parsed,crypto.randomUUID());
          if(!Object.keys(patch).length)return false;
          if(kind==='items' && Object.hasOwn(patch,'offers'))setExpanded(previous=>({...previous,product:true}));
          setValues(previous=>({...previous,...patch}));
          setChanged(previous=>({...previous,...Object.fromEntries(Object.keys(patch).map(key=>[key,true]))}));
          return true;
        }}/>}
        {linkedGuide&&<p className="muted">家計簿で管理中の固定費です。名称・金額・支払周期は共用固定費画面で変更してください。元の記録は対応付け解除のため保持しています。</p>}
        {kind==='tasks'&&Boolean(values.completed)!==(values.status==='完了')&&<p className="notice">以前の状況と完了記録が一致していません。状況または完了チェックを選び直すと、両方を揃えて保存できます。ほかの項目だけ編集する場合は既存の完了記録を変更しません。</p>}
        <fieldset className="editor-fields" disabled={busy}>
          {contractEditable&&<ContractFields startOpen={contractStartOpen} value={contract} set={setContract} invalid={originalContract.invalid} items={contractItems}/>}
          {purposeEditable&&<label>大分類（目的）<select aria-label="大分類（目的）" value={purpose} onChange={event=>setPurpose(event.target.value)}><option value="">未分類</option>{purpose&&!purposeCatalog.some(p=>p.id===purpose)&&<option value={purpose}>以前の分類（要確認）</option>}{purposeCatalog.map(p=><option key={p.id} value={p.id}>{p.name}</option>)}</select></label>}
          {classifiable&&<label>ToDoの種類<select aria-label="ToDoの種類" aria-describedby={showClassificationHelp?classificationHelpId:undefined} value={classification} onChange={event=>{
            if(kind==='tasks'&&validation===missingTitleMessage())setValidation('');
            setClassification(event.target.value);
          }}>{todoClassifications.map(([key,label])=><option key={key} value={key}>{label}</option>)}</select></label>}
          {showClassificationHelp&&<p className="muted" id={classificationHelpId}>
            {classificationChanged?'保存すると一覧では「'+selectedClassLabel+'」に表示されます。':'一覧では「'+selectedClassLabel+'」に表示しています。'}
            {retainsOriginalFields?'この画面では元の'+originalClassLabel+'用の入力欄を引き続き使います。':''}
            {classificationChanged?'入力済みの内容・期限・確認状態は変わりません。':''}
          </p>}
          {kind==='items' ? purchaseGroups.map(group => group.key==='basic' ?
            <section className="purchase-edit-section" key={group.key} aria-label={group.label}>
              <h3>{group.label}</h3>
              {renderField('name',fields.name)}
              <div className="purchase-field-pair">{['category','status'].map(key=>renderField(key,fields[key]))}</div>
              {renderField('qty',fields.qty)}
              <div className="purchase-price-block">
                <h4>予算・支払額</h4>
                <div className="purchase-field-pair">{['estimatedPrice','actualPrice'].map(key=>renderField(key,fields[key]))}</div>
                <p className="muted">数量分の合計。仮予算・実額ともに空欄は未入力、0円は0円として扱います。</p>
                {values.offers.length>0&&<button type="button" className="button secondary" onClick={jumpToOffers}>購入候補の金額を確認する</button>}
                {!values.purchasePlanned&&<p className="muted">現在は購入対象外のため、ホームの予算合計に含まれません。</p>}
              </div>
              <div className="purchase-flags" role="group" aria-label="購入対象・確認状況">
                {['purchasePlanned','wishCandidate','owned','completed'].map(key=>renderField(key,fields[key]))}
                <p className="muted">所有していること、今回の購入対象、確認作業の完了は別の項目です。買い替え・買い足しの予定がない所有品は「今回の購入に含める」を外してください。</p>
                {values.wishCandidate&&<p className="muted">ほしい物は購入予算の対象外です。購入計画へ移すには「今回の購入に含める」をオンにします。所有・完了・実額ありは候補から外れます。購入記録や実額のない所有品は「購入・所有品」に表示され、「買った物」の実額合計には入りません。</p>}
              </div>
              {initial.wishCandidate===true&&<>{renderField('url',fields.url)}<ItemThumbnail value={values.thumbnail} onPending={setThumbnailPending} disabled={busy||!online} onChange={value=>{setValues(old=>({...old,thumbnail:value}));setChanged(old=>({...old,thumbnail:true}))}}/></>}
              {renderField('notes',fields.notes)}
            </section> :
            <details className="purchase-edit-section" key={group.key} data-purchase-group={group.key} ref={group.key==='product'?productSection:null}
              open={expanded[group.key]} onToggle={event=>{
                const open=event.currentTarget.open;
                setExpanded(previous=>previous[group.key]===open?previous:{...previous,[group.key]:open});
              }}>
              <summary>{group.label}{group.key==='product'&&values.offers.length>0&&`（候補${values.offers.length}件）`}</summary>
              <div className="editor-fields">{group.keys.filter(key=>!(initial.wishCandidate===true&&key==='url')).map(key=>renderField(key,fields[key]))}{group.key==='product'&&initial.wishCandidate!==true&&<ItemThumbnail value={values.thumbnail} onPending={setThumbnailPending} disabled={busy||!online} onChange={value=>{setValues(old=>({...old,thumbnail:value}));setChanged(old=>({...old,thumbnail:true}))}}/>}</div>
            </details>
          ) : Object.entries(fields).filter(([key])=>!lockedGuideField(key)&&!(kind==='tasks'&&initial.dailyTask===true&&key==='dueOffsetDays')).map(([key,field])=>key==='dueOffsetDays'?<div key={key}>{renderField(key,field)}<p className="muted" aria-live="polite">{relativeHelp}</p></div>:key==='moveInConfirmed'?<div key={key}>{renderField(key,field)}{relativeDeadlineCount>0&&<p className="muted" aria-live="polite">未完了の相対期限 {relativeDeadlineCount}件は、{!validDay(values.moveInDate)?'入居日を入力・確定して保存するまで要対応の期限集計に含まれません。':values.moveInConfirmed?'この設定を保存すると要対応の期限集計の対象になります。':'入居日を確定して保存するまで要対応の期限集計に含まれません。'}</p>}</div>:renderField(key,field))}
        </fieldset>
        {categories.length>0&&<datalist id="editor-category-options">{categories.map(name=><option key={name} value={name}/>)}</datalist>}
        {kind==='guides'&&!linkedGuide&&!plainMemo&&<p className="muted">生活費は契約額・実際の固定費、仮試算は見込みとして区分を選んでください。月額・年額を区別します。集計区分を指定しない旧データは自動集計しません。</p>}
        {kind==='items'&&<p className="muted">仮予算・実額は数量分の合計を入力してください。今回の購入対象で実額を保存すると予算集計に反映されます。空欄は未入力、明示した0円は実額0円です。購入状況や完了チェックだけでは実額になりません。</p>}
        {kind==='items'&&<DimensionCheck rows={measurements}/>}
        {!reviewDemo&&kind==='items'&&row&&<PurchaseHandoff item={initial} dirty={stale||Object.keys(changed).length>0} onPending={setHandoffPending} onCopying={setHandoffCopying}/>}
        {row?.updatedAt && <p className="muted">更新 {row.updatedAt.toDate().toLocaleString('ja-JP')}・{row.updatedBy === actor ? '自分' : '共有相手'}</p>}
        {(validation || error) && <p id={validationId} className="alert" role="alert" ref={saveErrorRef} tabIndex={inlineClose?-1:undefined}>{validation || error}</p>}
        {!online && <p className="muted">通信が戻ると保存できます。</p>}
        {ocrPending&&<p className="muted" role="status">画像の読み取り中、または未反映の文字・金額の選択があります。取り込みを完了するか、未反映の内容を取り消してから保存してください。</p>}
        {canTrash&&trashConfirm&&<section className="data-card" aria-label="編集項目のゴミ箱移動確認"><p>「{initial[titleField]||'無題'}」をゴミ箱へ移動します。{reviewDemo?'デモは再読み込みで初期化されます。':'設定のゴミ箱から復元できます。'}</p>{(dirty||handoffPending)&&<p className="alert">未保存の入力は反映せず、保存済みの内容をゴミ箱へ移動します。</p>}<div className="record-actions"><button type="button" className="button secondary" disabled={busy} onClick={()=>setTrashConfirm(false)}>キャンセル</button><button type="button" className="button text-danger" disabled={busy||!online||stale||ocrPending||thumbnailPending||handoffCopying} onClick={()=>void remove(row)}>ゴミ箱へ移動する</button></div></section>}
        <div className="dialog-foot">{canTrash&&!trashConfirm&&<button type="button" className="button text-danger" disabled={busy||!online||stale||ocrPending||thumbnailPending||handoffCopying} onClick={()=>setTrashConfirm(true)}>ゴミ箱へ移動</button>}<button className="button primary" disabled={busy || !online || stale || ocrPending || thumbnailPending || handoffCopying||trashConfirm}>{busy ? '保存中…' : '保存'}</button></div>
      </form>}
    </Modal>
  );
}
