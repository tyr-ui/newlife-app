import {ContractFields} from './contract-deadline-list.jsx';
import {readContractInfo,applyContractInfo,suggestedContractKind} from './contract-deadlines.js';
import {validatePurposeCatalog,supportsPurpose} from './shared-purpose-catalog.js';
import { useEffect, useId, useRef, useState } from 'react';
import { fieldSpec, metaFields, tables } from './schema.js';
import {linkedFixedCostId} from './list-organize.js';
import {isPlainGuideMemo} from './memo-entry.js';
import { includesPurchase, actualPriceHint, itemStatusPatch, safeUrl, validDay, canAdoptOfferBudget, isWishlistItem, taskProgressPatch, shiftCalendarDay, todayIn } from './model.js';
import { ItemThumbnail } from './item-thumbnail.jsx';
import { OfferEditor } from './offers.jsx';
import { DimensionCheck } from './dimensions.jsx';
import { PurchaseHandoff } from './purchase-handoff.jsx';
import { ScreenshotIntake } from './screenshot-intake.jsx';
import { intakePatch } from './screenshot-intake.js';
import { feedbackMarker, validateOffers } from './offers.js';
import {canClassifyTodo,todoClassification,todoClassifications,classifyTodo} from './todo-classification.js';
import {normalizeSearch} from './list-search.js';
import {telHref} from './contact-actions.js';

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
  const urlNoticeId = useId();
  const { label, type, options, min, max } = fieldSpec(field);
  if (categoryDropdown) return <CategorySelect label={label} value={value} set={set} categories={categories}/>;
  if (type === 'offers') return <OfferEditor value={value} set={set} adoptBudget={adoptBudget} reviewTarget={reviewTarget}/>;
  if (type === 'checkbox') {
    return <label className="check-field"><input type="checkbox" aria-describedby={describedBy} checked={value === true} onChange={(event) => set(event.target.checked)} />{label}</label>;
  }
  if (type === 'choice') {
    const choices = value && !options.includes(value) ? [value, ...options] : options;
    return <label>{label}<select aria-label={label} aria-describedby={describedBy} value={value} onChange={(event) => set(event.target.value)}>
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
  const href = name === 'url' ? safeUrl(value) : '';
  // A URL without http(s):// only failed at save time with a message at the
  // foot of the form; the partner-facing link simply never appears. Warn
  // under the field while typing so the fix is obvious before saving.
  const invalidUrl = name === 'url' && String(value ?? '').trim() !== '' && !href;
  return <><label>{label}<input ref={inputRef} name={name} aria-invalid={invalid||undefined} aria-describedby={invalidUrl ? urlNoticeId : describedBy} type={inputType} min={value === initial && initial < min ? initial : min} max={value === initial && initial > max ? initial : max} step={type === 'number' ? 1 : undefined}
    inputMode={name === 'url' ? 'url' : name === 'phone' ? 'tel' : undefined}
    value={value} required={required} list={categoryField&&categories.length?'editor-category-options':undefined} onChange={(event) => set(event.target.value)} /></label>{href&&<p className="muted"><a href={href} target="_blank" rel="noopener noreferrer">リンクを開く ↗</a></p>}{invalidUrl&&<p className="notice" id={urlNoticeId} role="status">このURLはリンクとして開けません。http:// または https:// から始まるURLに直すと、一覧から開けるようになります。</p>}</>;
}

const memoFields={title:'題名（任意）',detail:{...tables.guides.fields.detail,label:'本文'},url:'URL（任意）',topic:'分類（任意）'};

const purchaseGroups = [
  { key: 'basic', label: '基本情報・購入状況', keys: [] },
  { key: 'product', label: '商品・店舗・購入候補', keys: ['product','manufacturer','store','url','offers','candidates'] },
  { key: 'delivery', label: '購入時期・配送・担当', keys: ['phase','delivery','buyer','owner','check'] },
];

export function Editor({ kind, row, stores, actor, save, close, online, busy, error, stale=false, feedback = false, draft, measurements = [], categories=[], reviewDemo=false, live=false, remove, noteSettings={}, relativeDeadlineCount=0, relativeDeadlineOffsets=[], focusMoveDate=false, focusDue=false, purposeEnabled=false, contractEnabled=false, contractItems=[], contractStartOpen=false, initialReadOnly=false, memoOnly=false, onDuplicate, existingTitles=[] }) {
  const [reading,setReading]=useState(Boolean(row&&kind==='measurements'&&initialReadOnly));
  const measurementTitleRef=useRef(null),measurementReadRef=useRef(null),focusMeasurementEdit=useRef(false);
  useEffect(()=>{if(!reading&&focusMeasurementEdit.current){focusMeasurementEdit.current=false;const field=measurementTitleRef.current;field?.focus({preventScroll:true});field?.scrollIntoView({block:'center'});}},[reading]);
  const initial = kind === 'meta' ? row?.data.settings ?? {} : row?.data ?? draft ?? {};
  const plainMemo=kind==='guides'&&!feedback&&memoOnly&&(!row||isPlainGuideMemo(initial));
  const baseFields = feedback ? {title:'要望のタイトル',current:{label:'改善したい内容',type:'textarea'},answer:{label:'対応メモ',type:'textarea'},checked:{label:'対応済み',type:'checkbox'}} : kind === 'meta' ? metaFields : plainMemo ? memoFields : tables[kind].fields;
  const titleField = kind === 'meta' ? 'title' : tables[kind].title;
  const classifiable=live&&!feedback&&canClassifyTodo({kind,data:initial});
  const initialClass=classifiable?todoClassification({kind,data:initial}):'';
  const [classification,setClassification]=useState(initialClass);
  const fields = kind === 'tasks'
    ? { ...baseFields, stage: '分類（任意・未分類でよい）', ...(classification === 'todo' ? { title: 'ToDo名' } : {}) } : baseFields;
  // Read-only until a valid shared catalog is supplied. No inferred assignments.
  let purposeCatalog=[];
  try{purposeCatalog=validatePurposeCatalog(noteSettings.purposeCatalog??[])}catch{}
  const purposeEditable=purposeEnabled&&live&&!feedback&&supportsPurpose({kind,data:initial})&&purposeCatalog.length>0;
  const initialPurpose=typeof initial.purposeId==='string'?initial.purposeId:'';
  const [purpose,setPurpose]=useState(initialPurpose);
  const purposeChanged=purposeEditable&&purpose!==initialPurpose;
  const contractEditable=contractEnabled&&live&&!feedback&&kind==='guides';
  const [originalContract]=useState(()=>readContractInfo(initial));
  // Only the dedicated deadline entrance offers a tentative kind; closing
  // without editing never saves it and ordinary memo editors remain unchanged.
  const [suggestedKind]=useState(()=>contractEditable&&contractStartOpen&&row?suggestedContractKind(initial):'');
  const [initialContractDraft]=useState(()=>suggestedKind?{...originalContract.value,kind:suggestedKind}:originalContract.value);
  const [contract,setContract]=useState(initialContractDraft);
  const contractDirty=contractEditable&&!originalContract.invalid&&JSON.stringify(contract)!==JSON.stringify(initialContractDraft);
  const contractChanged=contractEditable&&!originalContract.invalid&&JSON.stringify(contract)!==JSON.stringify(originalContract.value);
  const contractForm=contractEditable&&!plainMemo&&(contractStartOpen||Boolean(contract.kind));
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
      qty: 1, purchasePlanned: includesPurchase(initial), status: kind === 'items' ? '検討中' : kind === 'tasks' ? '未着手' : '',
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
  // A mistyped year/month silently becomes an overdue item on save; warn
  // inline (without blocking legitimate past-due records) while editing.
  const effectiveDue=validDay(fixedDate)?fixedDate:relativeDate;
  const pastDue=kind==='tasks'&&validDay(effectiveDue)&&effectiveDue<todayIn(noteSettings.timezone)&&values.completed!==true&&values.status!=='完了';
  // Mirror of the past-date warning: a due date more than five years out
  // (a mistyped year) keeps the task out of every urgent count until then,
  // so the partner reads it as not needed for a long time. Deliberate
  // long-term renewals stay saveable.
  const daysUntilDue=kind==='tasks'&&validDay(effectiveDue)?Math.round((Date.parse(effectiveDue+'T00:00:00Z')-Date.parse(todayIn(noteSettings.timezone)+'T00:00:00Z'))/86400000):NaN;
  const farDue=Number.isFinite(daysUntilDue)&&daysUntilDue>1825&&values.completed!==true&&values.status!=='完了';
  const pastDueId=useId();
  const pastDueNotice=pastDue?<p className="notice" id={pastDueId} role="status">期限（{effectiveDue.replaceAll('-','/')}）は過去です。保存すると期限超過になります。</p>:farDue?<p className="notice" id={pastDueId} role="status">期限（{effectiveDue.replaceAll('-','/')}）は約{Math.round(daysUntilDue/365)}年先です。日付を確認してください。</p>:null;
  // A phone value that cannot become a tel: link (typo, kana, too few
  // digits) otherwise saves silently and the partner only finds plain text
  // where a call button was expected. Extensions/short codes are also
  // plain text by design, so warn without blocking the save.
  const phoneText=kind==='contacts'?String(values.phone??'').trim():'';
  const phoneNotice=phoneText&&!telHref(phoneText);
  const phoneNoticeId=useId();
  // A carry-in verdict or a checked mark with no measured value leaves no
  // basis in the record; the partner reads it as a settled judgement.
  const measureNotice=kind==='measurements'&&!String(values.answer??'').trim()&&(['搬入可','要調整'].includes(values.carryIn)||values.checked===true);
  const measureNoticeId=useId();
  // Changing/confirming the move-in date shifts every relative deadline at
  // once; some can silently land in the past and turn overdue on save.
  const relativeOffsets=Array.isArray(relativeDeadlineOffsets)?relativeDeadlineOffsets.filter(Number.isInteger):[];
  const relativeCount=relativeOffsets.length||relativeDeadlineCount;
  const shiftedRelative=kind==='meta'&&validDay(values.moveInDate)?relativeOffsets.map(offset=>shiftCalendarDay(values.moveInDate,offset)).filter(validDay):[];
  const pastRelative=shiftedRelative.filter(day=>day<todayIn(values.timezone||noteSettings.timezone)).sort();
  const moveDateNoticeId=useId();
  // Mirror of the past-shift warning: a move-in date years out (a mistyped
  // year) pushes every relative deadline out with it, so nothing surfaces
  // as urgent and the partner reads the whole move as far away. A genuinely
  // distant move stays saveable.
  const daysUntilMove=kind==='meta'&&validDay(values.moveInDate)?Math.round((Date.parse(values.moveInDate+'T00:00:00Z')-Date.parse(todayIn(values.timezone||noteSettings.timezone)+'T00:00:00Z'))/86400000):NaN;
  const farMoveDate=Number.isFinite(daysUntilMove)&&daysUntilMove>730;
  const farMoveDateId=useId();
  // A zero quantity still counts its full estimate/actual in the purchase
  // budget, so the partner sees money committed to an item of 0 pieces.
  const qtyAmount=Number(values.actualPrice)>0?Number(values.actualPrice):Number(values.estimatedPrice);
  const qtyNotice=kind==='items'&&values.qty!==''&&Number(values.qty)===0&&includesPurchase(values)&&qtyAmount>0;
  const qtyNoticeId=useId();
  // A question marked checked with no answer recorded leaves the open list
  // as if settled; the partner cannot tell what was actually confirmed.
  const questionNotice=kind==='questions'&&!feedback&&values.checked===true&&!String(values.answer??'').trim();
  const questionNoticeId=useId();
  // A skipped status overrides the purchase-planned flag in the budget, so
  // a recorded actual amount silently drops out of the spending totals.
  const skippedActual=kind==='items'&&values.status==='見送り'&&Number(values.actualPrice)>0?Number(values.actualPrice):0;
  const skippedActualId=useId();
  // A contact marked checked with neither phone nor URL leaves the partner
  // a name and a check mark but no way to reach the contact.
  const contactNotice=kind==='contacts'&&values.checked===true&&!String(values.phone??'').trim()&&!String(values.url??'').trim();
  const contactNoticeId=useId();
  // Mirror of the answered-question warning: a contact whose phone/URL is
  // recorded but left unchecked stays in the unconfirmed count as if the
  // contact details were not yet verified; the partner may re-check them.
  const contactReadyNotice=kind==='contacts'&&values.checked!==true&&Boolean(telHref(phoneText)||safeUrl(String(values.url??'').trim()));
  const contactReadyId=useId();
  // A fixed-cost guide counts only when both amount and cost basis are set;
  // either one alone saves silently and stays out of the monthly totals.
  const costBasisSet=['月額固定費（確定）','月額固定費（見込み）','年額固定費（確定）','年額固定費（見込み）'].includes(values.costBasis);
  const fixedCostNotice=kind==='guides'&&!plainMemo&&!linkedGuide&&((costBasisSet&&(values.amount===''||values.amount==null))||(!values.costBasis&&Number(values.amount)>0));
  const fixedCostNoticeId=useId();
  // An explicit 0 yen with a fixed-cost basis counts in the totals as a
  // settled zero, unlike the empty-amount warning above; a mistyped or
  // not-yet-decided amount then reads as a free contract to the partner.
  const fixedCostZeroNotice=kind==='guides'&&!plainMemo&&!linkedGuide&&costBasisSet&&values.amount!==''&&values.amount!=null&&Number(values.amount)===0;
  const fixedCostZeroId=useId();
  // A purely numeric measurement with no unit reads as a bare number in the
  // list; the partner cannot tell cm from mm at carry-in time. Answers that
  // carry their own unit in text (幅80cmなど) need no warning.
  const measureAnswerText=kind==='measurements'?String(values.answer??'').trim():'';
  const unitNotice=Boolean(measureAnswerText&&/[0-9０-９]/.test(measureAnswerText)&&/^[0-9０-９.,\s×xX*\/-]+$/.test(measureAnswerText)&&!String(values.unit??'').trim());
  const unitNoticeId=useId();
  // Mirror of the missing-unit warning: an answer that already carries one
  // unit (幅80cm) with a different unit in the unit field (mm) shows both
  // in the list, so the partner cannot tell which dimension is right.
  // Mixed-unit answers (幅80cm 奥行400mm) are legitimate, so only warn
  // when the answer carries exactly one recognised unit.
  const unitTokens=[['mm',/mm|㎜|ミリ/i],['cm',/cm|㎝|センチ/i],['m',/(?<![a-z])m(?![a-z])|メートル/i]];
  const answerUnits=unitTokens.filter(([,pattern])=>pattern.test(measureAnswerText)).map(([unit])=>unit);
  const fieldUnits=unitTokens.filter(([,pattern])=>pattern.test(String(values.unit??''))).map(([unit])=>unit);
  const unitConflictNotice=kind==='measurements'&&answerUnits.length===1&&fieldUnits.length>0&&!fieldUnits.includes(answerUnits[0]);
  const unitConflictId=useId();
  // An actual amount recorded while still 'considering' counts in the
  // budget as spent, yet the list still reads 検討中・未注文, so the
  // partner cannot tell whether it was bought. Warn without blocking
  // (a deposit or a quote mistakenly entered as actual stays possible).
  const consideringActual=kind==='items'&&values.status==='検討中'&&includesPurchase(values)&&Number(values.actualPrice)>0?Number(values.actualPrice):0;
  const consideringActualId=useId();
  // An ordered/received item with a recorded actual amount but the
  // purchase-planned flag off drops out of every budget total (and out of
  // purchaseIssues) with only a generic muted note; a mistyped uncheck
  // then hides money already spent from the partner. Owned legacy items
  // are excluded: their past actuals are deliberately out of scope.
  const unplannedActual=kind==='items'&&values.purchasePlanned!==true&&['注文済み','受取済み'].includes(values.status)&&Number(values.actualPrice)>0?Number(values.actualPrice):0;
  const unplannedActualId=useId();
  // An item marked owned but with status 見送り displays as skipped/unneeded
  // (itemDisplayStatus checks skipped first) and stays out of the budget, so
  // the partner reads an owned item as one that was given up on.
  const ownedSkippedNotice=kind==='items'&&values.owned===true&&values.status==='見送り';
  const ownedSkippedId=useId();
  // An amount with cost basis 集計対象外 stays out of the monthly/yearly
  // totals just like the one-sided cases above, but no warning fired; a
  // mistyped basis then hides a real fixed cost from the partner.
  const excludedAmount=kind==='guides'&&!plainMemo&&!linkedGuide&&values.costBasis==='集計対象外'&&Number(values.amount)>0?Number(values.amount):0;
  const excludedAmountId=useId();
  // An explicit 0 yen estimate counts as entered, so the item leaves the
  // missing-amount count and reads as free; likewise a received item with
  // an explicit 0 yen actual settles as spent-nothing and leaves the
  // missing-actual count. Empty means not-yet-entered, so warn without
  // blocking genuinely free items. An unrecorded legacy 0 actual is not
  // settled, so only warn when the 0 will actually be recorded.
  const zeroActualNotice=kind==='items'&&includesPurchase(values)&&['注文済み','受取済み'].includes(values.status)&&values.actualPrice!==''&&values.actualPrice!=null&&Number(values.actualPrice)===0&&(!row||initial.actualPriceRecorded===true||Number(initial.actualPrice)!==0);
  const zeroActualId=useId();
  const zeroEstimateNotice=kind==='items'&&includesPurchase(values)&&!zeroActualNotice&&values.estimatedPrice!==''&&values.estimatedPrice!=null&&Number(values.estimatedPrice)===0&&(values.actualPrice===''||values.actualPrice==null);
  const zeroEstimateId=useId();
  // A measurement marked checked while its carry-in verdict is still
  // 要調整/確認待ち drops out of the unconfirmed count as if settled;
  // the adjustment the verdict calls for can be forgotten. The empty-
  // answer case already warns above, so only warn when a value exists.
  const carryInPendingNotice=kind==='measurements'&&values.checked===true&&['要調整','確認待ち'].includes(values.carryIn)&&String(values.answer??'').trim()!=='';
  const carryInPendingId=useId();
  // A measurement marked checked with a value recorded but no carry-in
  // verdict at all also drops out of the unconfirmed count; the empty-
  // answer and pending-verdict warnings above do not cover the unset case,
  // so at carry-in time the partner finds a settled record with no verdict.
  const carryInUnsetNotice=kind==='measurements'&&values.checked===true&&!values.carryIn&&String(values.answer??'').trim()!=='';
  const carryInUnsetId=useId();
  // A question with an answer recorded but left unchecked stays in the
  // open list and home counts as if unanswered; the partner may ask the
  // same question again. Warn without blocking a provisional answer.
  const questionAnsweredNotice=kind==='questions'&&!feedback&&values.checked!==true&&String(values.answer??'').trim()!=='';
  const questionAnsweredId=useId();
  // A measurement whose carry-in verdict is already 搬入可 but left
  // unchecked stays in the unconfirmed count as if undecided; the partner
  // may re-measure or hold the delivery. Mirror of the answered-question
  // warning. 要調整/確認待ち unchecked is the correct pending state.
  const carryInDecidedNotice=kind==='measurements'&&values.checked!==true&&values.carryIn==='搬入可'&&String(values.answer??'').trim()!=='';
  const carryInDecidedId=useId();
  // A new item defaults to purchase-planned, so recording an already-owned
  // item with status 所有 alone still counts its estimate in the budget and
  // the to-buy count; the partner reads it as something to buy again. An
  // intentional replacement/additional purchase stays saveable.
  const ownedPlannedNotice=kind==='items'&&values.status==='所有'&&values.purchasePlanned===true;
  const ownedPlannedId=useId();
  // The items 完了 checkbox is only the confirmation task (list label
  // 確認作業); checking it while still 検討中/注文済み leaves the item in
  // the to-buy/receiving counts, so a partner still sees it as not bought.
  const completedPendingNotice=kind==='items'&&values.completed===true&&includesPurchase(values)&&['検討中','注文済み'].includes(values.status);
  const completedPendingId=useId();
  // The owned-status warning above does not cover the 所有している checkbox:
  // checking it while status stays 検討中 and purchase-planned stays on
  // (the new-item default) still counts the item in the to-buy count and
  // budget, so the partner reads an owned item as one to buy. An intentional
  // replacement purchase stays saveable.
  const ownedCheckedPlannedNotice=kind==='items'&&values.owned===true&&values.status==='検討中'&&values.purchasePlanned===true;
  const ownedCheckedPlannedId=useId();
  // The unplanned-actual warning above needs a recorded amount over 0 yen;
  // an ordered/received item with no actual yet and the purchase-planned
  // flag off also drops out of the receiving/missing-actual counts
  // (purchaseIssues requires includesPurchase), so a mistyped uncheck hides
  // a pending delivery and its amount check from the partner. An intentional
  // personal purchase stays saveable.
  const unplannedOrderedNotice=kind==='items'&&values.purchasePlanned!==true&&['注文済み','受取済み'].includes(values.status)&&(values.actualPrice===''||values.actualPrice==null||Number(values.actualPrice)===0);
  const unplannedOrderedId=useId();
  // A mistyped timezone only failed at save time with a message at the foot
  // of the settings form, blocking the whole save (move-in date included)
  // without pointing at the field. Warn under the field while typing, like
  // the URL fields; the save-time validation itself is unchanged.
  // Checking ほしい物候補 on a purchase-planned (or owned/completed/
  // actual-recorded) item only failed at save time with a message at the
  // foot of the long form, without pointing at the checkbox. Warn under
  // the flags while editing, like the timezone field; the save-time
  // validation itself is unchanged. Promoting an existing wishlist item
  // by checking purchase-planned is deliberate and already explained.
  const wishCandidateNotice=kind==='items'&&values.wishCandidate===true&&initial.wishCandidate!==true&&(values.purchasePlanned===true||values.owned===true||values.completed===true||!['','未検討','検討中','比較中','寸法待ち'].includes(values.status??'')||(values.actualPrice!==''&&values.actualPrice!=null));
  const wishCandidateNoticeId=useId();
  // A skipped item's estimate drops out of the budget and to-buy count
  // even with purchase-planned on (includesPurchase checks skipped
  // first); only a recorded actual warned before, so a mistyped status
  // silently hid the planned money from the partner.
  const skippedEstimate=kind==='items'&&values.status==='見送り'&&values.purchasePlanned===true&&values.owned!==true&&!(Number(values.actualPrice)>0)&&Number(values.estimatedPrice)>0?Number(values.estimatedPrice):0;
  const skippedEstimateId=useId();
  // The unplanned warnings above cover ordered/received items; a
  // considering item with the purchase-planned flag off (a mistyped
  // uncheck of the new-item default) also drops its estimate/actual out
  // of the budget and to-buy count while the list still reads 検討中.
  // Wishlist candidates and owned items are deliberately out of scope.
  const unplannedConsideringAmount=kind==='items'&&values.status==='検討中'&&values.purchasePlanned!==true&&values.owned!==true&&values.wishCandidate!==true?(Number(values.actualPrice)>0?Number(values.actualPrice):Number(values.estimatedPrice)>0?Number(values.estimatedPrice):0):0;
  const unplannedConsideringId=useId();
  // An ordered item with no delivery method recorded leaves the partner
  // unable to tell how/when it arrives; the delivery field sits in a
  // collapsed section, so warn beside the status in the basic section.
  const orderedDeliveryNotice=kind==='items'&&values.status==='注文済み'&&!String(values.delivery??'').trim();
  const orderedDeliveryId=useId();
  // Mirror of the delivery-method warning: an ordered/received item with
  // no buyer recorded leaves the partner unable to tell who ordered or
  // paid, risking a duplicate order or an unsettled split; the buyer field
  // sits in the same collapsed section, so warn beside the status.
  const orderedBuyerNotice=kind==='items'&&['注文済み','受取済み'].includes(values.status)&&!String(values.buyer??'').trim();
  const orderedBuyerId=useId();
  // A task marked 対応中 with no assignee leaves both partners unsure who
  // is handling it; each may assume the other has it. Warn without
  // blocking a task either person may pick up.
  const taskAssigneeNotice=kind==='tasks'&&values.status==='対応中'&&values.completed!==true&&!String(values.assignee??'').trim();
  const taskAssigneeId=useId();
  // An actual amount an order of magnitude away from the estimate (an
  // extra or missing zero) silently swings the shared budget by that
  // amount; no warning fired before. A genuine price change of that size
  // stays saveable.
  const estimateAmount=Number(values.estimatedPrice),actualAmount=Number(values.actualPrice);
  const amountGapNotice=kind==='items'&&estimateAmount>0&&actualAmount>0&&(actualAmount>=estimateAmount*10||estimateAmount>=actualAmount*10);
  const amountGapId=useId();
  let timezoneNotice=false;
  if(kind==='meta'&&values.timezone){try{new Intl.DateTimeFormat('ja',{timeZone:values.timezone}).format()}catch{timezoneNotice=true}}
  const timezoneNoticeId=useId();
  const [id] = useState(() => row?.data.id ?? (kind === 'meta' ? null : crypto.randomUUID()));
  const [changed, setChanged] = useState({});
  const [validation, setValidation] = useState('');
  const [invalidField,setInvalidField]=useState('');
  const missingTitleMessage = () => plainMemo ? '題名か本文を入力してください。' : `${fieldSpec(fields[titleField]).label}を入力してください。`;
  const moveDateRef=useRef(null),titleRef=useRef(null),dueRef=useRef(null),validationId=useId();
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
  const [detailsOpen,setDetailsOpen] = useState(()=>Boolean(row)||(kind==='tasks'&&Boolean(initial.completed)!==(initial.status==='完了')));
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
  const dirty = JSON.stringify(values) !== initialSignature || classification!==initialClass || purposeChanged || contractDirty || ocrPending || thumbnailPending;
  // Keep ToDo's discard decision inside the editor: mobile browsers may suppress native confirm.
  const [closeConfirm,setCloseConfirm]=useState(false);
  const closeDecisionRef=useRef(null),lastEditFocus=useRef(null),saveErrorRef=useRef(null);
  // Keep the discard decision inside the editor for every kind: mobile
  // browsers may suppress native confirm, which would trap or drop input.
  const inlineClose=true;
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
  // Validation and save errors render at the foot of a long form; bring the
  // message (or the empty title field itself) into view instead of leaving
  // the user staring at an unchanged screen.
  const titleError=validation!==''&&validation===missingTitleMessage();
  useEffect(()=>{
    if(!validation||moveDateError)return;
    // Offer validation already landed on the invalid candidate field;
    // do not steal that focus to the message at the foot of the form.
    if(document.activeElement?.getAttribute?.('aria-invalid')==='true')return;
    const target=titleError?(titleRef.current??measurementTitleRef.current)
      :invalidField?saveErrorRef.current?.closest('form')?.querySelector('input[name="'+invalidField+'"]')??saveErrorRef.current
      :saveErrorRef.current;
    target?.focus({preventScroll:true});
    target?.scrollIntoView({block:'center'});
  },[validation,titleError,moveDateError,invalidField]);
  const previousError=useRef('');
  useEffect(()=>{
    if(error&&error!==previousError.current&&!busy){
      saveErrorRef.current?.focus({preventScroll:true});
      saveErrorRef.current?.scrollIntoView({block:'center'});
    }
    previousError.current=error;
  },[error,busy]);
  useEffect(()=>{
    if(showCloseConfirm&&!busy&&(error||validation)){
      saveErrorRef.current?.focus({preventScroll:true});
      saveErrorRef.current?.scrollIntoView({block:'nearest'});
    }
  },[showCloseConfirm,busy,error,validation]);
  const requestClose = useUnsavedClose(dirty||handoffPending, close,inlineClose?()=>{
    if(showCloseConfirm)resumeEditing();else setCloseConfirm(true);
  }:undefined);
  const duplicateId=useId();
  const duplicateCount=!feedback&&kind!=='meta'&&!plainMemo&&['items','tasks','contacts','measurements','questions','delivery','network','guides'].includes(kind)&&String(values[titleField]??'').trim()
    ?existingTitles.filter(entry=>entry.id!==row?.data?.id&&normalizeSearch(entry.title)===normalizeSearch(values[titleField])).length:0;
  const renderField = (key, field) => <Field key={key} name={key} field={contractForm&&key==='amount'?{...fieldSpec(field),label:'支払額（円）'}:field}
    required={key === titleField && kind !== 'meta' && !plainMemo}
    reviewTarget={key==='offers'?offerHeading:undefined}
    inputRef={kind==='meta'&&key==='moveInDate'?moveDateRef:key==='due'&&kind==='tasks'?dueRef:key===titleField?(kind==='measurements'?measurementTitleRef:titleRef):undefined} invalid={key==='moveInDate'&&moveDateError||key===titleField&&titleError||key===invalidField} describedBy={key==='moveInDate'&&moveDateError||key===titleField&&titleError||key===invalidField?validationId:key===titleField&&duplicateCount>0?duplicateId:(pastDue||farDue)&&((validDay(fixedDate)&&key==='due')||(!validDay(fixedDate)&&key==='dueOffsetDays'))?pastDueId:phoneNotice&&key==='phone'?phoneNoticeId:measureNotice&&key==='carryIn'?measureNoticeId:pastRelative.length>0&&key==='moveInDate'?moveDateNoticeId:farMoveDate&&key==='moveInDate'?farMoveDateId:qtyNotice&&key==='qty'?qtyNoticeId:questionNotice&&key==='checked'?questionNoticeId:skippedActual>0&&key==='status'?skippedActualId:skippedEstimate>0&&key==='status'?skippedEstimateId:consideringActual>0&&key==='status'?consideringActualId:carryInPendingNotice&&key==='checked'?carryInPendingId:carryInUnsetNotice&&key==='checked'?carryInUnsetId:questionAnsweredNotice&&key==='checked'?questionAnsweredId:carryInDecidedNotice&&key==='checked'?carryInDecidedId:contactNotice&&key==='checked'?contactNoticeId:contactReadyNotice&&key==='checked'?contactReadyId:orderedDeliveryNotice&&key==='status'?orderedDeliveryId:orderedBuyerNotice&&key==='status'?orderedBuyerId:taskAssigneeNotice&&key==='assignee'?taskAssigneeId:fixedCostNotice&&key==='costBasis'?fixedCostNoticeId:fixedCostZeroNotice&&key==='costBasis'?fixedCostZeroId:unitNotice&&key==='unit'?unitNoticeId:unitConflictNotice&&key==='unit'?unitConflictId:unplannedActual>0&&key==='purchasePlanned'?unplannedActualId:unplannedOrderedNotice&&key==='purchasePlanned'?unplannedOrderedId:unplannedConsideringAmount>0&&key==='purchasePlanned'?unplannedConsideringId:timezoneNotice&&key==='timezone'?timezoneNoticeId:ownedSkippedNotice&&key==='status'?ownedSkippedId:excludedAmount>0&&key==='costBasis'?excludedAmountId:zeroEstimateNotice&&key==='estimatedPrice'?zeroEstimateId:zeroActualNotice&&key==='actualPrice'?zeroActualId:amountGapNotice&&key==='actualPrice'?amountGapId:ownedPlannedNotice&&key==='purchasePlanned'?ownedPlannedId:completedPendingNotice&&key==='completed'?completedPendingId:ownedCheckedPlannedNotice&&key==='owned'?ownedCheckedPlannedId:wishCandidateNotice&&key==='wishCandidate'?wishCandidateNoticeId:undefined}
    initial={initial[key]} value={values[key]} stores={stores} plainCandidates={plainCandidates} categories={categories} categoryField={!feedback&&kind!=='meta'&&key===tables[kind].group} categoryDropdown={kind==='items'&&key==='category'||kind==='tasks'&&key==='stage'}
    adoptBudget={kind==='items'&&key==='offers'&&canAdoptOfferBudget({...values,actualPrice:values.actualPrice===''?null:Number(values.actualPrice),actualPriceRecorded:changed.actualPrice?values.actualPrice!=='':initial.actualPriceRecorded})?({amount,complete})=>{
      const before=values.estimatedPrice;
      if(!window.confirm('仮予算を '+(before===''?'未入力':Number(before).toLocaleString('ja-JP')+'円')+' → '+amount.toLocaleString('ja-JP')+'円に変更します。'+(!complete?' 未確認費用は含みません。':'')+(!values.purchasePlanned?' 今回の購入対象にも追加します。':'')+' 保存するまで共有されません。'))return;
      setValues(previous=>({...previous,estimatedPrice:amount,purchasePlanned:true}));
      setChanged(previous=>({...previous,estimatedPrice:true,purchasePlanned:true}));
    }:undefined}
    set={value => {
      if(key===titleField&&validation===missingTitleMessage()&&value.trim())setValidation('');
      if(key===invalidField){setInvalidField('');setValidation('');}
      if(moveDateError&&['moveInDate','moveInConfirmed'].includes(key))setValidation('');
      if(kind==='items'&&['status','owned'].includes(key)){
        const patch=itemStatusPatch(values,key,value);
        setValues(previous=>({...previous,...itemStatusPatch(previous,key,value)}));
        setChanged(previous=>({...previous,...Object.fromEntries(Object.keys(patch).map(k=>[k,true]))}));
      }else if(kind==='tasks'&&['status','completed'].includes(key)){
        setValues(previous=>({...previous,...taskProgressPatch(previous,key,value)}));
        setChanged(previous=>({...previous,status:true,completed:true}));
      }else{
        setValues(previous => ({ ...previous, [key]:value }));
        setChanged(previous => ({ ...previous, [key]:true }));
      }
    }} />;
  // Reveal a hidden invalid field before native constraint validation focuses it.
  const revealInvalid = event => {
    // An empty title would otherwise show only the browser's native bubble,
    // which mobile browsers may not render; use the inline message instead.
    if(event.target===titleRef.current||event.target===measurementTitleRef.current){
      event.preventDefault();
      setValidation(missingTitleMessage());
      return;
    }
    const section = event.target.closest('details[data-purchase-group], details[data-editor-details]');
    if (section && !section.open) {
      section.open = true;
      if(section.dataset.purchaseGroup)setExpanded(previous => ({...previous,[section.dataset.purchaseGroup]:true}));
      if(section.dataset.editorDetails)setDetailsOpen(true);
    }
    // Number/range and other native constraint failures would otherwise
    // show only the browser bubble, which mobile browsers may not render
    // and which leaves no persistent, labelled message in the form.
    const target=event.target;
    if(target instanceof HTMLInputElement){
      event.preventDefault();
      const label=target.getAttribute('aria-label')||target.labels?.[0]?.childNodes[0]?.textContent?.trim()||'入力欄';
      const spec=target.name&&fields[target.name]?fieldSpec(fields[target.name]):null;
      setInvalidField(target.name||'');
      setValidation(target.validity.valueMissing?label+'を入力してください。'
        :target.type==='number'?label+'は'+(spec?.min??target.min??0)+'〜'+Number(spec?.max??target.max??1000000000).toLocaleString('ja-JP')+'の整数で入力してください。'
        :label+'の入力を確認してください。');
    }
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
        if (!next[titleField]?.trim() && plainMemo) next[titleField] = String(next.detail ?? '').split('\n').map(line=>line.trim()).find(Boolean)?.slice(0,80) ?? '';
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
    <Modal title={reading?'採寸結果':feedback ? (row ? '改善要望を編集' : '改善要望を追加') : kind === 'meta' ? 'ノート設定' : plainMemo ? (row?'メモを編集':'メモを追加') : row ? '項目を編集' : kind==='guides'&&contractStartOpen?'保険・契約・保証を追加' : kind==='guides'&&initial.topic==='固定費'?'固定費の見積もりを追加' : kind==='guides'&&initial.costBasis==='集計対象外'?'生活メモを追加' : kind==='items'&&initial.wishCandidate===true?'ほしい物に追加':classifiable&&selectedClassLabel?`${selectedClassLabel}に追加`:`${tables[kind].label}に追加`} close={requestClose} busy={busy||handoffCopying||thumbnailPending} initialFocusRef={focusMoveDate?moveDateRef:focusDue?dueRef:kind==='measurements'?(reading?measurementReadRef:measurementTitleRef):!row&&['tasks','items'].includes(kind)?titleRef:undefined}>
      {reading?<section className="measurement-read" aria-label="採寸の閲覧">
        <p ref={measurementReadRef} tabIndex={-1} className="muted">閲覧中・内容は変更されません。</p>
        {stale&&<p role="alert">別の端末で更新されました。閉じて最新の記録を開き直してください。</p>}
        {!online&&<p role="status" className="muted">同期・通信または編集権限を確認できないため、現在は閲覧のみ可能です。</p>}
        <dl>{Object.entries(fields).filter(([key])=>key!=='unit'&&(['title','answer','checked'].includes(key)||String(initial[key]??'').trim())).map(([key,field])=><div key={key}><dt>{fieldSpec(field).label}</dt><dd>{key==='checked'?(initial.checked===true?'確認済み':'未確認'):key==='answer'?(String(initial.answer??'').trim()?[initial.answer,initial.unit].filter(v=>v!=null&&v!=='').join(' '):'未入力'+(initial.unit?'（単位：'+initial.unit+'）':'')):String(initial[key]??'').trim()||'未入力'}</dd></div>)}</dl>
        <button type="button" className="button primary" disabled={!online||busy||stale} onClick={()=>{focusMeasurementEdit.current=true;setReading(false)}}>編集する</button>
      </section>:<form className={kind==='measurements'?'measurement-editor':contractForm?'contract-editor':undefined} onSubmit={submit} onInvalidCapture={revealInvalid} onFocusCapture={event=>{if(!event.target.closest('[data-todo-close-confirm]'))lastEditFocus.current=event.target;}}>
        {showCloseConfirm&&<section className="data-card" aria-label="未保存の変更の確認" data-todo-close-confirm>
          <p role="alert">{dirty?'未保存の入力があります。保存するか、破棄して閉じるかを選んでください。':'連携用の未コピー入力があります。'}</p>
          <div className="record-actions">
            <button ref={closeDecisionRef} type="button" className="button secondary" disabled={busy} onClick={resumeEditing}>編集に戻る</button>
            <button type="button" className="button text-danger" disabled={busy||handoffCopying||thumbnailPending} onClick={close}>破棄して閉じる</button>
            <button type="submit" className="button primary" disabled={busy||!online||stale||ocrPending||thumbnailPending||handoffCopying||trashConfirm}>保存して閉じる</button>
          </div>
        </section>}
        {reviewDemo&&contractForm&&<p className="muted">架空デモ：保存しても本番データには反映されず、再読み込みで初期化されます。</p>}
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
        {kind==='tasks'&&Boolean(values.completed)!==(values.status==='完了')&&<p className="notice">状況と完了チェックが不一致です。選び直すと揃えて保存できます。</p>}
        <fieldset className="editor-fields" disabled={busy}>
          {contractEditable&&<ContractFields startOpen={contractStartOpen} suggestedKind={suggestedKind} value={contract} set={next=>{setContract(next);if(validation==='解約申出期限は満了日以前に設定してください。'&&(!next.cancelBy||!next.endDate||next.cancelBy<=next.endDate))setValidation('');}} invalid={originalContract.invalid} items={contractItems}/>}
          {kind!=='items'&&kind!=='tasks'&&purposeEditable&&<label>大分類（目的）<select aria-label="大分類（目的）" value={purpose} onChange={event=>setPurpose(event.target.value)}><option value="">未分類</option>{purpose&&!purposeCatalog.some(p=>p.id===purpose)&&<option value={purpose}>以前の分類（要確認）</option>}{purposeCatalog.map(p=><option key={p.id} value={p.id}>{p.name}</option>)}</select></label>}
          {kind!=='tasks'&&classifiable&&<label>ToDoの種類<select aria-label="ToDoの種類" aria-describedby={showClassificationHelp?classificationHelpId:undefined} value={classification} onChange={event=>{
            if(kind==='tasks'&&validation===missingTitleMessage())setValidation('');
            setClassification(event.target.value);
          }}>{todoClassifications.map(([key,label])=><option key={key} value={key}>{label}</option>)}</select></label>}
          {kind!=='tasks'&&showClassificationHelp&&<p className="muted" id={classificationHelpId}>
            {classificationChanged?'保存すると一覧では「'+selectedClassLabel+'」に表示されます。':'一覧では「'+selectedClassLabel+'」に表示しています。'}
            {retainsOriginalFields?'この画面では元の'+originalClassLabel+'用の入力欄を引き続き使います。':''}
            {classificationChanged?'入力済みの内容・期限・確認状態は変わりません。':''}
          </p>}
          {kind==='items' ? purchaseGroups.map(group => group.key==='basic' ?
            <section className="purchase-edit-section" key={group.key} aria-label={group.label}>
              <h3>{group.label}</h3>
              {renderField('name',fields.name)}
              <div className="purchase-field-pair">{['category','status'].map(key=>renderField(key,fields[key]))}</div>
              {purposeEditable&&<label>大分類（目的）<select aria-label="大分類（目的）" value={purpose} onChange={event=>setPurpose(event.target.value)}><option value="">未分類</option>{purpose&&!purposeCatalog.some(p=>p.id===purpose)&&<option value={purpose}>以前の分類（要確認）</option>}{purposeCatalog.map(p=><option key={p.id} value={p.id}>{p.name}</option>)}</select></label>}
              {skippedActual>0&&<p className="notice" id={skippedActualId} role="status">「見送り」のため、実額 {skippedActual.toLocaleString('ja-JP')}円は予算・合計に入りません。</p>}{skippedEstimate>0&&<p className="notice" id={skippedEstimateId} role="status">「見送り」のため、仮予算 {skippedEstimate.toLocaleString('ja-JP')}円は予算・未購入件数に入りません。</p>}
              {consideringActual>0&&<p className="notice" id={consideringActualId} role="status">「検討中」で実額 {consideringActual.toLocaleString('ja-JP')}円が入力されています（予算に計上されます）。</p>}{ownedSkippedNotice&&<p className="notice" id={ownedSkippedId} role="status">「所有している」がオンですが、状況が「見送り」のため見送り表示になります。</p>}
              {orderedDeliveryNotice&&<p className="notice" id={orderedDeliveryId} role="status">「注文済み」ですが受取方法が未入力です。</p>}{orderedBuyerNotice&&<p className="notice" id={orderedBuyerId} role="status">「{values.status}」ですが購入者が未入力です。</p>}
              <div className="purchase-price-block">
                <h4>予算・支払額</h4>
                <div className="purchase-field-pair">{['estimatedPrice','actualPrice'].map(key=>renderField(key,fields[key]))}</div>
                <p className="muted">数量分の合計。空欄は未入力、0円は0円。</p>
                <p className="muted" data-actual-price-hint>{actualPriceHint(values)}</p>
                {zeroEstimateNotice&&<p className="notice" id={zeroEstimateId} role="status">仮予算0円は未入力と区別されます。未定なら空欄にしてください。</p>}
                {zeroActualNotice&&<p className="notice" id={zeroActualId} role="status">実額0円として確定します。未定なら空欄にしてください。</p>}
                {amountGapNotice&&<p className="notice" id={amountGapId} role="status">実額 {actualAmount.toLocaleString('ja-JP')}円は仮予算 {estimateAmount.toLocaleString('ja-JP')}円と10倍以上離れています。桁を確認してください。</p>}
                {values.offers.length>0&&<button type="button" className="button secondary" onClick={jumpToOffers}>購入候補の金額を確認する</button>}
                <p className="muted" data-purchase-target={includesPurchase(values)?'in':'out'}>{includesPurchase(values)?'購入対象（予算に含めます）。':'購入対象外（予算に含めません）。'}</p>
                {unplannedActual>0&&<p className="notice" id={unplannedActualId} role="status">「今回の購入に含める」がオフのため、実額 {unplannedActual.toLocaleString('ja-JP')}円は予算・合計に入りません。</p>}
              </div>
              <div>{renderField('qty',fields.qty)}{qtyNotice&&<p className="notice" id={qtyNoticeId} role="status">数量0点ですが金額（{Number(values.actualPrice)>0?'実額':'仮予算'} {qtyAmount.toLocaleString('ja-JP')}円）が予算に計上されます。</p>}</div>
              {initial.wishCandidate===true&&<>{renderField('url',fields.url)}<ItemThumbnail value={values.thumbnail} onPending={setThumbnailPending} disabled={busy||!online} onChange={value=>{setValues(old=>({...old,thumbnail:value}));setChanged(old=>({...old,thumbnail:true}))}}/></>}
              <details className="purchase-edit-section" data-editor-details="items" open={detailsOpen} onToggle={event=>{
                const open=event.currentTarget.open;
                setDetailsOpen(previous=>previous===open?previous:open);
              }}>
                <summary>詳細設定</summary>
                <div className="editor-fields">
                  <div className="purchase-flags" role="group" aria-label="購入対象・確認状況">
                    {['purchasePlanned','wishCandidate','owned','completed'].map(key=>renderField(key,fields[key]))}
                    <p className="muted">所有・購入対象・確認完了は別項目です。</p>{ownedPlannedNotice&&<p className="notice" id={ownedPlannedId} role="status">「所有」で「今回の購入に含める」がオンのため、予算・未購入件数に入ります。</p>}{completedPendingNotice&&<p className="notice" id={completedPendingId} role="status">「完了」は確認作業のみです。状況は「{values.status}」のまま残ります。</p>}{ownedCheckedPlannedNotice&&<p className="notice" id={ownedCheckedPlannedId} role="status">「所有している」がオンですが、購入対象のため予算・未購入件数に入ります。</p>}{unplannedOrderedNotice&&<p className="notice" id={unplannedOrderedId} role="status">「今回の購入に含める」がオフのため、受取待ち・実額未入力の件数に入りません。</p>}
                    {unplannedConsideringAmount>0&&<p className="notice" id={unplannedConsideringId} role="status">「今回の購入に含める」がオフのため、{unplannedConsideringAmount.toLocaleString('ja-JP')}円は予算・未購入件数に入りません。</p>}
                    {values.wishCandidate&&<p className="muted">ほしい物は予算対象外。購入対象オンで計画へ移ります。</p>}{wishCandidateNotice&&<p className="notice" id={wishCandidateNoticeId} role="status">ほしい物にするには購入対象を外し、未購入・未所有・未完了・実額未入力にしてください。</p>}
                  </div>
                  {renderField('notes',fields.notes)}
                </div>
              </details>
            </section> :
            <details className="purchase-edit-section" key={group.key} data-purchase-group={group.key} ref={group.key==='product'?productSection:null}
              open={expanded[group.key]} onToggle={event=>{
                const open=event.currentTarget.open;
                setExpanded(previous=>previous[group.key]===open?previous:{...previous,[group.key]:open});
              }}>
              <summary>{group.label}{group.key==='product'&&values.offers.length>0&&`（候補${values.offers.length}件）`}</summary>
              <div className="editor-fields">{group.keys.filter(key=>!(initial.wishCandidate===true&&key==='url')).map(key=>renderField(key,fields[key]))}{group.key==='product'&&initial.wishCandidate!==true&&<ItemThumbnail value={values.thumbnail} onPending={setThumbnailPending} disabled={busy||!online} onChange={value=>{setValues(old=>({...old,thumbnail:value}));setChanged(old=>({...old,thumbnail:true}))}}/>}</div>
            </details>
          ) : kind==='tasks' ? <>
            {renderField('title',fields.title)}
            <div>{renderField('due',fields.due)}{validDay(fixedDate)&&pastDueNotice}</div>
            <div>{renderField('assignee',fields.assignee)}{taskAssigneeNotice&&<p className="notice" id={taskAssigneeId} role="status">「対応中」ですが担当が未入力です。</p>}</div>
            {purposeEditable&&<label>大分類（目的）<select aria-label="大分類（目的）" value={purpose} onChange={event=>setPurpose(event.target.value)}><option value="">未分類</option>{purpose&&!purposeCatalog.some(p=>p.id===purpose)&&<option value={purpose}>以前の分類（要確認）</option>}{purposeCatalog.map(p=><option key={p.id} value={p.id}>{p.name}</option>)}</select></label>}
            {renderField('status',fields.status)}
            <details className="purchase-edit-section" data-editor-details="tasks" open={detailsOpen} onToggle={event=>{
              const open=event.currentTarget.open;
              setDetailsOpen(previous=>previous===open?previous:open);
            }}>
              <summary>詳細設定</summary>
              <div className="editor-fields">
                {renderField('stage',fields.stage)}
                {classifiable&&<label>ToDoの種類<select aria-label="ToDoの種類" aria-describedby={showClassificationHelp?classificationHelpId:undefined} value={classification} onChange={event=>{
                  if(validation===missingTitleMessage())setValidation('');
                  setClassification(event.target.value);
                }}>{todoClassifications.map(([key,label])=><option key={key} value={key}>{label}</option>)}</select></label>}
                {showClassificationHelp&&<p className="muted" id={classificationHelpId}>
                  {classificationChanged?'保存すると一覧では「'+selectedClassLabel+'」に表示されます。':'一覧では「'+selectedClassLabel+'」に表示しています。'}
                  {retainsOriginalFields?'この画面では元の'+originalClassLabel+'用の入力欄を引き続き使います。':''}
                  {classificationChanged?'入力済みの内容・期限・確認状態は変わりません。':''}
                </p>}
                {renderField('phase',fields.phase)}
                {initial.dailyTask!==true&&<div>{renderField('dueOffsetDays',fields.dueOffsetDays)}<p className="muted" aria-live="polite">{relativeHelp}</p>{!validDay(fixedDate)&&pastDueNotice}</div>}
                {renderField('contact',fields.contact)}
                {renderField('url',fields.url)}
                {renderField('detail',fields.detail)}
                {(row||Boolean(values.completed)!==(values.status==='完了'))&&renderField('completed',fields.completed)}
              </div>
            </details>
          </> : Object.entries(fields).filter(([key])=>!lockedGuideField(key)&&!(kind==='tasks'&&initial.dailyTask===true&&key==='dueOffsetDays')).map(([key,field])=>key==='dueOffsetDays'?<div key={key}>{renderField(key,field)}<p className="muted" aria-live="polite">{relativeHelp}</p>{!validDay(fixedDate)&&pastDueNotice}</div>:key==='due'&&kind==='tasks'?<div key={key}>{renderField(key,field)}{validDay(fixedDate)&&pastDueNotice}</div>:key==='assignee'&&kind==='tasks'?<div key={key}>{renderField(key,field)}{taskAssigneeNotice&&<p className="notice" id={taskAssigneeId} role="status">「対応中」ですが担当が未入力です。</p>}</div>:key==='phone'&&kind==='contacts'?<div key={key}>{renderField(key,field)}{phoneNotice&&<p className="notice" id={phoneNoticeId} role="status">この電話番号は一覧で「電話する」ボタンにならず、文字として表示されます。数字の入力間違いでないか確認してください。内線・短縮番号など意図した表記なら、そのまま保存できます。</p>}</div>:key==='unit'&&kind==='measurements'?<div key={key}>{renderField(key,field)}{unitNotice&&<p className="notice" id={unitNoticeId} role="status">採寸結果が数字だけ（{measureAnswerText}）で単位が未入力です。保存すると一覧では数字だけが表示され、共有相手にはcmかmmか伝わりません。単位を入力するか、単位が分かる記録として意図している場合は、そのまま保存できます。</p>}{unitConflictNotice&&<p className="notice" id={unitConflictId} role="status">採寸結果（{measureAnswerText}）の単位は{answerUnits[0]}ですが、単位欄は「{String(values.unit).trim()}」です。保存すると一覧では両方が表示され、共有相手にはどちらが正しい寸法か伝わりません。単位欄を{answerUnits[0]}に直すか、意図した表記なら、そのまま保存できます。</p>}</div>:key==='carryIn'&&kind==='measurements'?<div key={key}>{renderField(key,field)}{measureNotice&&<p className="notice" id={measureNoticeId} role="status">採寸結果が未入力のまま{values.carryIn?`搬入判定「${values.carryIn}」`:''}{values.carryIn&&values.checked===true?'と':''}{values.checked===true?'確認済み':''}になっています。根拠の寸法が記録に残らないため、共有相手には判定だけが伝わります。採寸結果を入力するか、現地で確認した意図した判定なら、そのまま保存できます。</p>}</div>:key==='checked'&&kind==='measurements'?<div key={key}>{renderField(key,field)}{carryInPendingNotice&&<p className="notice" id={carryInPendingId} role="status">搬入判定が「{values.carryIn}」のまま確認済みになっています。保存すると未確認の件数から外れ、{values.carryIn==='要調整'?'調整が必要なこと':'判定が済んでいないこと'}が埋もれます。{values.carryIn==='要調整'?'調整が終わるまで確認済みを外すか、判定を「搬入可」へ変えてください。':'判定が決まるまで確認済みを外すか、判定を変えてください。'}意図した記録なら、そのまま保存できます。</p>}{carryInUnsetNotice&&<p className="notice" id={carryInUnsetId} role="status">搬入判定が未設定のまま確認済みになっています。保存すると未確認の件数から外れ、搬入できるかどうかが記録に残りません。判定を選ぶか、判定が不要な採寸として意図している場合は、そのまま保存できます。</p>}{carryInDecidedNotice&&<p className="notice" id={carryInDecidedId} role="status">搬入判定が「搬入可」になっていますが確認済みになっていません。保存すると未確認の件数に残り、共有相手にはまだ判定が済んでいないように見えます。確認が済んだ採寸なら確認済みにしてください。共有相手の確認待ちなど意図している場合は、そのまま保存できます。</p>}</div>:key==='checked'&&kind==='questions'&&!feedback?<div key={key}>{renderField(key,field)}{questionNotice&&<p className="notice" id={questionNoticeId} role="status">回答が未入力のまま確認済みになっています。保存すると未対応の一覧から消え、共有相手には何が確認できたのか伝わりません。回答を入力するか、口頭で確認済みなど意図した記録なら、そのまま保存できます。</p>}{questionAnsweredNotice&&<p className="notice" id={questionAnsweredId} role="status">回答を入力していますが確認済みになっていません。保存すると未対応の一覧と件数に残り、共有相手にはまだ答えが出ていないように見えます。確認が済んだ内容なら確認済みにしてください。回答が途中・最終確認待ちの場合は、そのまま保存できます。</p>}</div>:key==='checked'&&kind==='contacts'?<div key={key}>{renderField(key,field)}{contactNotice&&<p className="notice" id={contactNoticeId} role="status">電話番号もURLも未入力のまま確認済みになっています。保存すると一覧では「確認済み」とだけ表示され、共有相手はこの連絡先へ連絡できません。電話番号かURLを入力するか、窓口名だけの記録として意図している場合は、そのまま保存できます。</p>}{contactReadyNotice&&<p className="notice" id={contactReadyId} role="status">電話番号またはURLを入力していますが確認済みになっていません。保存すると未完了・未確認の件数に残り、共有相手には連絡先がまだ確認できていないように見えます。確認が済んだ連絡先なら確認済みにしてください。番号の最終確認待ちなどの場合は、そのまま保存できます。</p>}</div>:key==='costBasis'&&kind==='guides'?<div key={key}>{renderField(key,field)}{fixedCostNotice&&<p className="notice" id={fixedCostNoticeId} role="status">{costBasisSet?'集計区分を選んでいますが金額が未入力のため、この固定費は月額・年額の集計に入りません。金額を入力するか、金額が決まるまでの記録として意図している場合は、そのまま保存できます。':'金額を入力していますが集計区分が未設定のため、この固定費は月額・年額の集計に入りません。集計区分を選ぶか、集計対象外の記録として意図している場合は、そのまま保存できます。'}</p>}{fixedCostZeroNotice&&<p className="notice" id={fixedCostZeroId} role="status">金額が0円のまま集計区分を選んでいます。保存すると月額・年額の集計に0円として入り、共有相手には無料の契約のように見えます。金額が決まっていないなら空欄に戻し、入力間違いでないか確認してください。実際に0円の契約なら、そのまま保存できます。</p>}{excludedAmount>0&&<p className="notice" id={excludedAmountId} role="status">金額 {excludedAmount.toLocaleString('ja-JP')}円を入力していますが、集計区分が「集計対象外」のため、月額・年額の集計に入りません。固定費として数えるなら集計区分を月額・年額固定費へ変えてください。参考金額のメモとして意図している場合は、そのまま保存できます。</p>}</div>:key==='timezone'&&kind==='meta'?<div key={key}>{renderField(key,field)}{timezoneNotice&&<p className="notice" id={timezoneNoticeId} role="status">このタイムゾーンは認識できないため、このままでは保存できません。Asia/Tokyo のように入力してください。</p>}</div>:key==='moveInConfirmed'?<div key={key}>{renderField(key,field)}{relativeCount>0&&<p className="muted" aria-live="polite">未完了の相対期限 {relativeCount}件は、{!validDay(values.moveInDate)?'入居日を入力・確定して保存するまで要対応の期限集計に含まれません。':values.moveInConfirmed?'この設定を保存すると要対応の期限集計の対象になります。':'入居日を確定して保存するまで要対応の期限集計に含まれません。'}</p>}{pastRelative.length>0&&<p className="notice" id={moveDateNoticeId} role="status">{values.moveInConfirmed?'この設定を保存すると':'入居日を確定して保存すると'}、未完了の相対期限{relativeCount}件のうち{pastRelative.length}件は期限が過去（最古 {pastRelative[0].replaceAll('-','/')}）になり、期限超過として表示されます。入居日の入力間違いでないか確認してください。意図した日付なら、そのまま保存できます。</p>}{farMoveDate&&<p className="notice" id={farMoveDateId} role="status">入居日（{values.moveInDate.replaceAll('-','/')}）は約{Math.round(daysUntilMove/365)}年先です。保存すると相対期限もその分先になり、要対応の件数に入らないため、共有相手には引っ越し自体が当面先のことのように見えます。年・月の入力間違いでないか確認してください。意図した日付なら、そのまま保存できます。</p>}</div>:renderField(key,field))}
        </fieldset>
        {categories.length>0&&<datalist id="editor-category-options">{categories.map(name=><option key={name} value={name}/>)}</datalist>}
        {kind==='guides'&&!linkedGuide&&!plainMemo&&<p className="muted">{contractForm?'支払額には保険料・契約料などを入力し、補償額は詳細に記録してください。定期支払いは家計簿の固定費で管理します。月額・年額を区別し、契約条件や補償額を固定費に含めないでください。':'生活費は契約額・実際の固定費、仮試算は見込みとして区分を選んでください。月額・年額を区別します。集計区分を指定しない旧データは自動集計しません。'}</p>}
        {kind==='items'&&<p className="muted">仮予算・実額は数量分の合計。空欄は未入力、0円は0円として扱います。</p>}
        {kind==='items'&&<DimensionCheck rows={measurements}/>}
        {!reviewDemo&&kind==='items'&&row&&<PurchaseHandoff item={initial} dirty={stale||Object.keys(changed).length>0} onPending={setHandoffPending} onCopying={setHandoffCopying}/>}
        {row?.updatedAt && <p className="muted">更新 {row.updatedAt.toDate().toLocaleString('ja-JP')}・{row.updatedBy === actor ? '自分' : '共有相手'}</p>}
        {kind==='tasks'&&initial.dailyTask===true&&!validDay(fixedDate)&&pastDueNotice}
        {duplicateCount>0&&<p id={duplicateId} className="notice" role="status">同じ名前の{classifiable&&selectedClassLabel?selectedClassLabel:tables[kind].label}が既に{duplicateCount}件あります。2人で別々に登録した二重登録でないか確認してください。別の記録として必要な場合は、そのまま保存できます。</p>}
        {(validation || error) && <p id={validationId} className="alert" role="alert" ref={saveErrorRef} tabIndex={-1}>{validation || error}</p>}
        {!online && <p className="muted">通信が戻ると保存できます。</p>}
        {ocrPending&&<p className="muted" role="status">画像の読み取り中、または未反映の文字・金額の選択があります。取り込みを完了するか、未反映の内容を取り消してから保存してください。</p>}
        {canTrash&&trashConfirm&&<section className="data-card" aria-label="編集項目のゴミ箱移動確認"><p>「{initial[titleField]||'無題'}」をゴミ箱へ移動します。{reviewDemo?'移動した直後はこの画面で取り消せます。それ以外は再読み込みで初期化されます。':'移動した直後はこの画面で取り消せます。それ以外は設定のゴミ箱から復元できます。'}</p>{(dirty||handoffPending)&&<p className="alert">未保存の入力は反映せず、保存済みの内容をゴミ箱へ移動します。</p>}<div className="record-actions"><button type="button" className="button secondary" disabled={busy} onClick={()=>setTrashConfirm(false)}>キャンセル</button><button type="button" className="button text-danger" disabled={busy||!online||stale||ocrPending||thumbnailPending||handoffCopying} onClick={()=>void remove(row)}>ゴミ箱へ移動する</button></div></section>}
        {row&&kind!=='meta'&&!feedback&&onDuplicate&&<p className="muted">複製は保存済みの内容から新規作成の下書きを開きます。完了状態・日付・実額は引き継ぎません。{dirty?'未保存の変更があるため、先に保存するか破棄してください。':''}</p>}
        <div className="dialog-foot">{row&&kind!=='meta'&&!feedback&&onDuplicate&&<button type="button" className="button secondary" disabled={busy||dirty||handoffPending||ocrPending||thumbnailPending||handoffCopying||trashConfirm} onClick={()=>onDuplicate(kind,row)}>複製して新規作成</button>}{canTrash&&!trashConfirm&&<button type="button" className="button text-danger" disabled={busy||!online||stale||ocrPending||thumbnailPending||handoffCopying} onClick={()=>setTrashConfirm(true)}>ゴミ箱へ移動</button>}<button className="button primary" disabled={busy || !online || stale || ocrPending || thumbnailPending || handoffCopying||trashConfirm}>{busy ? '保存中…' : '保存'}</button></div>
      </form>}
    </Modal>
  );
}
