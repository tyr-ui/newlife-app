// Product offers are independent of the item's actual/estimated purchase totals.
export const costFields = [['price','商品代（税込・必要数量分）'], ['shipping','送料'], ['fees','設置・その他手数料'], ['discount','値引き']];
export const offerTextFields = [['manufacturer','メーカー'], ['product','商品名・型番'], ['store','購入店舗・サイト'], ['method','購入・受取方法'], ['url','商品URL'], ['date','価格確認日'], ['notes','比較・推奨理由']];
export const MAX_OFFERS = 20;
export const MAX_OFFER_AMOUNT = 1_000_000_000;
const money = value => Number.isSafeInteger(value) && value >= 0 && value <= MAX_OFFER_AMOUNT;
export const invalidOfferAmount = value => value != null && !money(value);
export function offerTotal(offer) {
  if (!costFields.every(([key]) => money(offer[key]))) return null;
  const total = offer.price + offer.shipping + offer.fees - offer.discount;
  return total >= 0 ? total : null;
}
// Reference only: future points are not cash or a confirmed discount.
export function offerAfterPoints(offer) {
  const total = offerTotal(offer);
  return total !== null && money(offer.points) && offer.points <= total ? total - offer.points : null;
}
export function missingOfferCosts(offer) {
  return costFields.filter(([key]) => !money(offer[key])).map(([,label]) => label);
}
// Only fully known cash totals participate in the comparison. Points are not cash.
export function summarizeOffers(offers) {
  const entries = offers.map(offer => ({
    offer,
    total: offerTotal(offer),
    missing: missingOfferCosts(offer),
  }));
  const totals = entries.flatMap(entry => entry.total === null ? [] : [entry.total]);
  const minimum = totals.length ? Math.min(...totals) : null;
  const ordered = entries.sort((a,b) => (a.total ?? Infinity) - (b.total ?? Infinity))
    .map(entry => ({ ...entry, difference: entry.total === null ? null : entry.total - minimum }));
  return { ordered, minimum, completeCount: totals.length, incompleteCount: entries.length - totals.length };
}
// Only report a contradiction when all cash amounts are known.
export function offerDiscountError(offer, total = offerTotal(offer)) {
  return total === null && costFields.every(([key]) => money(offer[key]))
    ? '値引き額が支払額を超えています。' : '';
}
export function validateOffers(offers) {
  if (!Array.isArray(offers) || offers.length > MAX_OFFERS) throw new Error('購入候補は20件までです。');
  const ids = new Set();
  for (const o of offers) {
    if (!o || typeof o !== 'object' || Array.isArray(o) || typeof o.id !== 'string' || !o.id || o.id.length > 100 || ids.has(o.id)) throw new Error('購入候補のIDが不正です。');
    ids.add(o.id);
    if (typeof o.product !== 'string' || !o.product.trim()) throw new Error('候補の商品名・型番を入力してください。');
    for (const [key] of offerTextFields) {
      if (o[key] != null && (typeof o[key] !== 'string' || o[key].length > 3000)) throw new Error('購入候補の文字数・形式を確認してください。');
    }
    for (const key of [...costFields.map(([k]) => k), 'points']) {
      if (invalidOfferAmount(o[key])) throw new Error('候補の金額は0以上の整数で入力してください。');
    }
    if (o.recommended != null && typeof o.recommended !== 'boolean') throw new Error('推奨候補の形式が不正です。');
    if (o.url) {
      let url; try { url = new URL(o.url); } catch { throw new Error('候補URLを確認してください。'); }
      if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password) throw new Error('候補URLはhttpまたはhttpsにしてください。');
    }
    const discountError = offerDiscountError(o);
    if (discountError) throw new Error(discountError);
  }
}
export const feedbackMarker = 'アプリ改善要望';

// A provisional estimate uses known cash costs, not future points.
// Unknown shipping/fees/discount remain unknown; disclose incomplete estimates.
export function offerBudget(offer){
 if(!offer||!money(offer.price))return null;
 for(const key of ['shipping','fees','discount'])if(offer[key]!=null&&offer[key]!==''&&!money(offer[key]))return null;
 const amount=offer.price+(offer.shipping||0)+(offer.fees||0)-(offer.discount||0);
 return money(amount)?{amount,complete:offerTotal(offer)!==null}:null;
}
