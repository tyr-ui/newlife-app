import { fieldSpec, metaFields, tables } from './schema.js';
import { validateOffers } from './offers.js';
import {categoryNameForList,costBasisOptions} from './list-organize.js';
import {validateChore} from './chores.js';
import {validateCounter} from './counters.js';

const encoder = new TextEncoder();
const tableNames = Object.keys(tables);
export const RECORD_BYTES = 64_000;
export const IMAGE_BYTES = 460_800;
export const IMPORT_BYTES = 5_000_000;
export const IMPORT_RECORDS = 450;
export const sizeOf = (value) => encoder.encode(value).length;
const isObject = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);
const MAX_IMAGE_PIXELS = 16_000_000;

export function validDay(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d\d-\d\d$/.test(value)) return false;
  const day = new Date(value + 'T00:00:00Z');
  return Number.isFinite(+day) && day.toISOString().slice(0, 10) === value;
}

export function safeUrl(value) {
  try {
    const url = new URL(value);
    return ['https:', 'http:'].includes(url.protocol) && !url.username && !url.password ? url.href : '';
  } catch {
    return '';
  }
}

function imageDimensions(type, data) {
  const bytes = (offset, count, littleEndian = false) => {
    let value = 0;
    for (let index = 0; index < count; index++) {
      value = value * 256 + data.charCodeAt(offset + (littleEndian ? count - 1 - index : index));
    }
    return value;
  };
  if (type === 'png' && data.startsWith('\x89PNG\r\n\x1a\n') && data.slice(12, 16) === 'IHDR') {
    return [bytes(16, 4), bytes(20, 4)];
  }
  if (type === 'webp' && data.startsWith('RIFF') && data.slice(8, 12) === 'WEBP') {
    const chunk = data.slice(12, 16);
    if (chunk === 'VP8X') return [1 + bytes(24, 3, true), 1 + bytes(27, 3, true)];
    if (chunk === 'VP8L' && bytes(20, 1) === 0x2f && data.length >= 25) {
      const bits = bytes(21, 4, true);
      return [1 + (bits & 0x3fff), 1 + ((bits >>> 14) & 0x3fff)];
    }
    if (chunk === 'VP8 ' && data.slice(23, 26) === '\x9d\x01\x2a' && data.length >= 30) {
      return [bytes(26, 2, true) & 0x3fff, bytes(28, 2, true) & 0x3fff];
    }
  }
  if (type === 'jpeg' && data.startsWith('\xff\xd8') && data.endsWith('\xff\xd9')) {
    const frameMarkers = [0xc0, 0xc1, 0xc2, 0xc3, 0xc5, 0xc6, 0xc7, 0xc9, 0xca, 0xcb, 0xcd, 0xce, 0xcf];
    for (let offset = 2; offset + 8 < data.length;) {
      if (bytes(offset++, 1) !== 0xff) break;
      while (bytes(offset, 1) === 0xff) offset++;
      const marker = bytes(offset++, 1);
      const length = bytes(offset, 2);
      if (marker === 0xda || length < 2 || offset + length > data.length) break;
      if (frameMarkers.includes(marker) && length >= 8) return [bytes(offset + 5, 2), bytes(offset + 3, 2)];
      offset += length;
    }
  }
  return [0, 0];
}

export function validateImage(value) {
  if (value === '' || value === null || value === undefined) return;
  if (typeof value !== 'string' || value.length > Math.ceil(IMAGE_BYTES / 3) * 4 + 32) {
    throw new Error('間取り画像は450 KiBまでです。');
  }
  const parts = /^data:image\/(png|jpeg|webp);base64,([A-Za-z0-9+/]+={0,2})$/.exec(value);
  if (!parts) throw new Error('間取り画像にはPNG・JPEG・WebPを選んでください。');
  let decoded;
  try { decoded = atob(parts[2]); } catch { throw new Error('間取り画像のデータが壊れています。'); }
  if (decoded.length > IMAGE_BYTES || btoa(decoded) !== parts[2]) throw new Error('間取り画像のサイズまたは形式を確認してください。');
  const [width, height] = imageDimensions(parts[1], decoded);
  if (!(width > 0 && height > 0)) throw new Error('間取り画像の内容と拡張子を確認してください。');
  if (width * height > MAX_IMAGE_PIXELS) throw new Error('間取り画像は1,600万画素までです。');
}

export const THUMBNAIL_BYTES=16*1024;
export function safeThumbnail(value){
 if(typeof value!=='string'||!value.startsWith('data:image/jpeg;base64,')||value.length>THUMBNAIL_BYTES)return '';
 try{validateImage(value);const [w,h]=imageDimensions('jpeg',atob(value.slice('data:image/jpeg;base64,'.length)));return w<=256&&h<=256?value:''}catch{return ''}
}

export async function checkImageDecodes(value) {
  validateImage(value);
  if (!value) return;
  const image = new Image();
  image.src = value;
  try {
    await image.decode();
  } catch {
    throw new Error('間取り画像を読み込めません。');
  }
  if (image.naturalWidth * image.naturalHeight > MAX_IMAGE_PIXELS) {
    throw new Error('間取り画像は1,600万画素までです。');
  }
}

export function recordKey(kind, id) {
  if (kind === 'meta' || kind === 'floorplan') return kind;
  if (!Object.hasOwn(tables, kind) || typeof id !== 'string' || !id.trim()) throw new Error('項目IDが無効です。');
  let key;
  try { key = kind + '~' + encodeURIComponent(id); } catch { throw new Error('項目IDに無効な文字があります。'); }
  if (key.length > 1000) throw new Error('項目IDが長すぎます。');
  return key;
}

function validateFields(data, fields) {
  for (const [key, definition] of Object.entries(fields)) {
    const value = data[key];
    if (value === undefined || value === null || value === '') continue;
    const { type } = fieldSpec(definition);
    if (type === 'offers') { validateOffers(value); continue; }
    const valid = type === 'number' ? Number.isSafeInteger(value)
      : type === 'checkbox' ? typeof value === 'boolean'
      : type === 'json' ? Array.isArray(value) : typeof value === 'string';
    if (!valid) throw new Error(`${fieldSpec(definition).label}の型または範囲が正しくありません。`);
  }
}

export function pack(record) {
  const { kind, data, deleted = false } = record;
  if (!isObject(data)) throw new Error('項目の形式が正しくありません。');
  const key = recordKey(kind, data.id);
  if (kind === 'meta') {
    if (!isObject(data.extras ?? {})) throw new Error('バックアップの追加情報が無効です。');
    if (!isObject(data.settings)) throw new Error('ノート設定の形式が無効です。');
    validateFields(data.settings, metaFields);
  } else if (kind === 'floorplan') {
    validateImage(data.value);
  } else if (kind === 'chores') {
    validateChore(data);
  } else if (kind === 'counters') {
    validateCounter(data);
  } else {
    validateFields(data, tables[kind].fields);
    if(kind==='items'&&data.thumbnail&&!safeThumbnail(data.thumbnail))throw Error('商品写真は256px以下・16 KiB以下のJPEGを選択してください。');
  }
  const json = JSON.stringify(data);
  if (sizeOf(json) > (kind === 'floorplan' ? 620_000 : RECORD_BYTES)) {
    throw new Error('1件の保存可能なサイズを超えています。');
  }
  return { key, kind, json, deleted };
}

export function unpack(key, document) {
  const { kind, json, deleted, revision, updatedBy, updatedAt } = document;
  const data = JSON.parse(json);
  if (pack({ kind, data, deleted }).key !== key) throw new Error('保存されたIDが一致しません。');
  return { key, kind, data, deleted, revision, updatedBy, updatedAt };
}

export function parseImport(text) {
  if (sizeOf(text) > IMPORT_BYTES) throw new Error('JSONは5 MBまでです。');
  let root;
  try { root = JSON.parse(text); } catch { throw new Error('JSONの書式を確認してください。'); }
  if (!isObject(root)) throw new Error('JSONの最上位はオブジェクトである必要があります。');
  const data = root.schemaVersion === 2 ? root.data : root;
  const trash = root.schemaVersion === 2 ? root.trash : [];
  if (!isObject(data) || data.schemaVersion !== 1 || !Array.isArray(trash)) {
    throw new Error('初期データ v1 または新生活ノートのバックアップ v2 を選んでください。');
  }
  const { schemaVersion, meta, ...extras } = data;
  if (meta != null && !isObject(meta)) throw new Error('metaの形式を確認してください。');
  const records = [];
  for (const kind of tableNames) {
    const rows = extras[kind];
    delete extras[kind];
    if (rows == null) continue;
    if (!Array.isArray(rows)) throw new Error(`${tables[kind].label}は配列で指定してください。`);
    for (const row of rows) records.push({ kind, data: row });
  }
  for (const entry of trash) {
    if (!isObject(entry) || !Object.hasOwn(tables, entry.kind)) throw new Error('ゴミ箱の形式を確認してください。');
    records.push({ kind: entry.kind, data: entry.data, deleted: true });
  }
  const { floorplanDataUrl, ...metaData } = meta ?? {};
  // The envelope keeps unknown top-level keys separate from unknown meta fields.
  if (Object.keys(metaData).length || Object.keys(extras).length || (meta && floorplanDataUrl === undefined)) {
    records.push({ kind: 'meta', data: { settings: metaData, extras } });
  }
  if (floorplanDataUrl !== undefined) records.push({ kind: 'floorplan', data: { value: floorplanDataUrl } });
  if (records.length > IMPORT_RECORDS) throw new Error('一度に取り込めるのは設定を含め450件までです。');
  const seen = new Set();
  for (const record of records) {
    const packed = pack(record);
    if (seen.has(packed.key)) throw new Error('同じ分類内に同一IDがあります。');
    seen.add(packed.key);
  }
  return records;
}

export function createBackup(records) {
  const data = { schemaVersion: 1 };
  const meta = Object.create(null);
  const trash = [];
  for (const kind of tableNames) if(!['chores','counters'].includes(kind)||records.some(r=>r.kind===kind&&!r.deleted)) data[kind] = [];
  for (const { kind, data: row, deleted } of records) {
    if (kind === 'meta') {
      for (const [key, value] of Object.entries(row.extras ?? {})) {
        if (key !== 'meta' && !Object.hasOwn(data, key)) Object.defineProperty(data, key, { value, enumerable: true });
      }
      data.meta = meta;
      for (const [key, value] of Object.entries(row.settings)) {
        if (key !== 'floorplanDataUrl') meta[key] = value;
      }
    } else if (kind === 'floorplan') {
      data.meta = meta;
      meta.floorplanDataUrl = row.value;
    } else if (deleted) {
      trash.push({ kind, data: row });
    } else {
      data[kind].push(row);
    }
  }
  return { schemaVersion: 2, data, trash };
}

export function backupFiles(records) {
  const ordered = [...records.filter(({ kind }) => kind === 'meta' || kind === 'floorplan'),
    ...records.filter(({ kind }) => kind !== 'meta' && kind !== 'floorplan')];
  const groups = [[]];
  let bytes = 2048;
  for (const record of ordered) {
    const serialized = sizeOf(JSON.stringify(record.data)) + 64;
    let group = groups.at(-1);
    if (group.length >= IMPORT_RECORDS || bytes + serialized > IMPORT_BYTES) {
      group = [];
      groups.push(group);
      bytes = 2048;
    }
    group.push(record);
    bytes += serialized;
  }
  return groups.map((group) => JSON.stringify(createBackup(group)));
}

const ordered = ['注文済み', '注文済', '注文', '受取済み', '受取済', '受取', '受領済み', '購入済み', '購入済', '購入', '購入完了', 'ordered', 'received', 'purchased'];
const skipped = ['見送り', '不要', 'skipped'];
const ownedStatus = ['所有', '所有済み', '所持', 'owned'];

export const ownsItem = (item) => item.owned === true || ownedStatus.includes(item.status);
export const hasActual = (item) => Number.isSafeInteger(item.actualPrice) && (item.actualPrice !== 0 || item.actualPriceRecorded === true);

// Both individual editing and bulk OCR must protect finalized purchases while
// allowing the same legacy provisional statuses.
const provisionalPurchaseStatuses=new Set(['','未検討','検討中','比較中','寸法待ち']);
export function canAdoptOfferBudget(item){
  return Boolean(item)&&!hasActual(item)&&!ownsItem(item)&&item.completed!==true&&provisionalPurchaseStatuses.has(item.status??'');
}

// Only explicitly registered candidates qualify. Legacy non-budget/owned records do not.
export const isWishlistItem=item=>item.wishCandidate===true&&item.purchasePlanned===false&&canAdoptOfferBudget(item);
export const isBoughtItem=item=>!skipped.includes(item.status)&&(hasActual(item)||ordered.includes(item.status)&&!['注文済み','注文済','注文','ordered'].includes(item.status));
export const wishlistDraft=(draft={})=>({...draft,wishCandidate:true,purchasePlanned:false,status:'検討中',owned:false,completed:false});
export function includesPurchase(item) {
  if (skipped.includes(item.status)) return false;
  if (typeof item.purchasePlanned === 'boolean') return item.purchasePlanned;
  return ordered.includes(item.status) || !ownsItem(item);
}

// A blank estimate is not a confirmed zero-yen purchase.
export const hasEstimate = item => item.estimatedPrice != null && String(item.estimatedPrice).trim() !== '' && Number.isFinite(Number(item.estimatedPrice));
// Presentation only (#8/#10): one place decides how a row's amount is
// labelled and whether the item counts toward the purchase budget, so the
// compact and standard rows cannot drift apart. Amounts already recorded
// stay visible even when excluded, marked 集計外 instead of silently
// looking counted; a blank estimate is never shown as 0円.
export function purchaseAmountPresentation(item={}) {
  const target = includesPurchase(item);
  if (hasActual(item)) return { target, label: target ? '実額' : '実額（集計外）', amount: item.actualPrice };
  if (hasEstimate(item)) return { target, label: target ? '仮予算' : '仮予算（集計外）', amount: Number(item.estimatedPrice) };
  return { target, label: target ? '仮予算' : '予算対象外', amount: null };
}
// Editor hint for the actual-price field, by purchase state (#8). The field
// itself stays available in every state (existing records and corrections
// must remain editable); only the guidance changes. Editor values may hold
// the amount as a string, so entered-ness is checked loosely here.
export function actualPriceHint(item={}) {
  const entered = item.actualPrice !== '' && item.actualPrice != null && Number.isFinite(Number(item.actualPrice));
  if (skipped.includes(item.status)) return '見送りのため、実額を入れても予算・合計には入りません。';
  if (!includesPurchase(item)) return '購入対象外のため、実額を入れても予算・合計には入りません。';
  if (ordered.includes(item.status)) return entered
    ? '実額で計上しています（残りの計算に仮予算は使いません）。'
    : '注文・受取後は実額を入力してください。入力すると仮予算から実額へ切り替わります。';
  if (ownsItem(item)) return entered
    ? '所有品の実額として計上しています。'
    : '所有品です。購入時の実額が分かれば入力できます。';
  return '購入前は仮予算が基準です。実額は注文・購入後に入力してください。';
}

export const missingEstimateCount = items => items.filter(item => includesPurchase(item) && !hasActual(item) && !hasEstimate(item)).length;

export function budget(records) {
  return records.reduce((totals, item) => {
    if (!includesPurchase(item)) return totals;
    const estimate = Number(item.estimatedPrice) || 0;
    const actual = Number(item.actualPrice) || 0;
    totals.initial += estimate;
    if (hasActual(item)) {
      totals.actual += actual;
    } else {
      totals.pending += estimate;
      if (ordered.includes(item.status)) totals.missingActual++;
    }
    return totals;
  }, { initial: 0, pending: 0, actual: 0, missingActual: 0 });
}

// The home totals and breakdown share the same inclusion and calculation rules.
export function budgetBreakdown(rows,meta={}) {
  const groups = new Map();
  const categoryOf = categoryNameForList('items',meta);
  for (const row of rows) {
    if (row.kind !== 'items' || row.deleted || !includesPurchase(row.data)) continue;
    const category = categoryOf(row.data);
    if (!groups.has(category)) groups.set(category, []);
    groups.get(category).push(row);
  }
  const order = new Intl.Collator('ja', { numeric: true });
  return [...groups].sort(([a],[b])=>order.compare(a,b)).map(([category,items])=>({
    category,
    items: items.slice().sort((a,b)=>order.compare(a.data.name || '',b.data.name || '')),
    sums: budget(items.map(row=>row.data)),
  }));
}

export function offsetLabel(offset) {
  if (!Number.isInteger(offset)) return '';
  return offset === 0 ? '入居日当日' : `入居日 ${Math.abs(offset)}日${offset < 0 ? '前' : '後'}`;
}

// Calendar-day arithmetic, independent of timezone and daylight-saving time.
export function shiftCalendarDay(date, offset) {
  if (!validDay(date) || !Number.isSafeInteger(offset)) return '';
  const day = new Date(date + 'T00:00:00Z');
  day.setUTCDate(day.getUTCDate() + offset);
  if (!Number.isFinite(+day)) return '';
  const shifted = day.toISOString().slice(0, 10);
  return validDay(shifted) ? shifted : '';
}

export function effectiveDay(kind, data, meta) {
  const explicit = kind === 'delivery' ? data.date : data.due;
  if (validDay(explicit)) return explicit;
  if (!meta.moveInConfirmed) return '';
  return shiftCalendarDay(meta.moveInDate, data.dueOffsetDays);
}

// Compute the sort key once per filtered row. Equal dates keep input order.
export function sortByEffectiveDay(rows,kind,meta) {
  return rows.map(row=>({row,day:effectiveDay(kind,row.data,meta)||'~'}))
    .sort((a,b)=>a.day.localeCompare(b.day)).map(({row})=>row);
}

export function todayIn(timezone) {
  try {
    const parts = new Intl.DateTimeFormat('en-CA', {
      timeZone: timezone || 'Asia/Tokyo', year: 'numeric', month: '2-digit', day: '2-digit',
    }).formatToParts();
    return ['year', 'month', 'day'].map((type) => parts.find((part) => part.type === type).value).join('-');
  } catch {
    return todayIn('Asia/Tokyo');
  }
}

// Purchase status is independent of the generic completion checkbox.
// Do not assume that an estimated price is a confirmed payment.
export function purchaseIssues(item) {
  if (!includesPurchase(item)) return [];
  const issues=[];
  if (!ordered.includes(item.status)) {
    if (!ownsItem(item)||item.purchasePlanned===true) issues.push('buy');
  } else {
    if (['注文済み','注文済','注文','ordered'].includes(item.status)) issues.push('receive');
    if (!hasActual(item)) issues.push('amount');
  }
  return issues;
}
// Presentation only: distinguish ownership from an explicitly planned additional purchase.
export const ownedWithPendingPurchase=item=>ownsItem(item)&&item.purchasePlanned===true&&purchaseIssues(item).includes('buy');
// Presentation only: never rewrite historical status, ownership or budget fields.
export function itemDisplayStatus(item) {
  if (skipped.includes(item.status)) return 'skipped';
  if (['注文済み','注文済','注文','ordered'].includes(item.status)) return 'consider';
  if (ordered.includes(item.status)||ownsItem(item)) return 'owned';
  return 'consider';
}
// Everyday purchase group: a read-only projection, never a persisted status.
export const purchaseGroupLabels={'plan-buy':'検討中','plan-arranged':'手配済み','plan-skipped':'見送り'};
export function purchaseDisplayGroup(item){
 if(skipped.includes(item.status))return 'plan-skipped';
 // An already-owned item with another unplaced purchase belongs in the pending list.
 if(ownedWithPendingPurchase(item))return 'plan-buy';
 if(ordered.includes(item.status)||ownsItem(item))return 'plan-arranged';
 return 'plan-buy';
}
// Only synchronize these legacy fields on an explicit completion/status action.
// Reading, importing or editing an unrelated field never reinterprets old records.
export function taskProgressPatch(data,key,value){
  if(key==='status')return {status:value,completed:value==='完了'};
  if(key==='completed')return {completed:value===true,status:value===true?'完了':data.status==='対応中'?'対応中':'未着手'};
  throw Error('手続きの状態操作が不正です。');
}
// Default purchase inclusion off when explicitly switching to owned/skipped.
// Never mutates stored records on read; users may still re-enable purchasePlanned
// explicitly when planning a replacement or additional purchase.
export function itemStatusPatch(data,key,value){
  if(key==='status'){
    if(ownedStatus.includes(value)||skipped.includes(value)){
      return {status:value,purchasePlanned:false};
    }
    return {status:value};
  }
  if(key==='owned'){
    if(value===true&&(!data?.status||data.status==='検討中')&&data?.purchasePlanned===true){
      return {owned:true,purchasePlanned:false};
    }
    return {owned:value===true};
  }
  throw Error('購入品の状態操作が不正です。');
}
export function listComplete(kind,data) {
  if(kind==='tasks')return data.completed===true;
  if(kind==='delivery')return ['受取済み','受取済','受取','受領済み'].includes(data.status);
  return ['measurements','questions','network','contacts'].includes(kind)&&data.checked===true;
}
export function listDefaultStatus(kind) {
  return ['tasks','measurements','questions','network','delivery'].includes(kind)?'open':'';
}
export function listMatchesStatus(kind,data,status) {
  if(!status)return true;
  if(kind==='guides'){
    const fixed=costBasisOptions.slice(0,4).includes(data.costBasis)||(!data.costBasis&&/生活費|固定費/.test(String(data.topic??'')));
    return status==='guide-cost'?fixed:status==='guide-memo'?!fixed:false;
  }
  if(kind==='items'){
    if(status==='wishlist')return isWishlistItem(data);
    if(status==='goods')return !isWishlistItem(data);
    if(['plan-buy','plan-arranged','plan-skipped'].includes(status))return purchaseDisplayGroup(data)===status;
    if(['consider','owned','skipped'].includes(status))return itemDisplayStatus(data)===status;
    return ['buy','receive','amount'].includes(status)&&purchaseIssues(data).includes(status);
  }
  return status==='open'?!listComplete(kind,data):status==='done'&&listComplete(kind,data);
}
export function purchaseOverview(rows) {
  const active=rows.filter(row=>row.kind==='items'&&!row.deleted);
  const groups={buy:[],receive:[],amount:[]};
  for(const row of active)for(const key of purchaseIssues(row.data))groups[key].push(row);
  return groups;
}
