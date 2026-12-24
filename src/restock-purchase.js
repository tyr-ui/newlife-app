import {purchaseIssues,safeUrl} from './model.js';
import {normalizeSearch} from './list-search.js';

// A restock flag only says "buy more". Turning it into a purchase record is an
// explicit tap, never automatic, and no price is guessed: the estimate stays
// blank (unentered) until the user fills it in on the purchase list.
export function existingRestockPurchase(rows,title){
  const wanted=normalizeSearch(String(title??'').trim());
  if(!wanted)return null;
  return rows.find(row=>row.kind==='items'&&!row.deleted
    &&normalizeSearch(String(row.data.name??'').trim())===wanted
    &&purchaseIssues(row.data).includes('buy'))??null;
}

export function restockPurchaseData(chore,id){
  const url=safeUrl(chore?.url);
  return {
    id,
    name:String(chore?.title??'').trim(),
    category:'消耗品',
    status:'検討中',
    qty:1,
    estimatedPrice:null,
    actualPrice:null,
    purchasePlanned:true,
    wishCandidate:false,
    owned:false,
    completed:false,
    notes:'消耗品の買い足し（家事・消耗品から登録）',
    ...(url?{url}:{}),
  };
}
