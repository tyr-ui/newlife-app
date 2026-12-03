import {hasActual,includesPurchase,validDay} from './model.js';
export const purchaseCategories=[['furniture','家具・家電'],['moving','引っ越し・初期費用'],['daily','日用品'],['other','その他']];
// Only suggest unambiguous existing category labels; never infer a payment date.
export function suggestedPurchaseCategory(category){
 const label=typeof category==='string'?category.normalize('NFKC').trim():'';
 if(['家具・家電','家具','家電'].includes(label))return 'furniture';
 if(['引っ越し・初期費用','引っ越し','初期費用'].includes(label))return 'moving';
 if(['日用品','消耗品'].includes(label))return 'daily';
 return '';
}
const purchased=['注文済み','注文済','注文','受取済み','受取済','受取','受領済み','購入済み','購入済','購入','購入完了','ordered','received','purchased'];
export function canHandoff(item){
 return Boolean(item&&includesPurchase(item)&&purchased.includes(item.status)&&hasActual(item)&&Number.isSafeInteger(item.actualPrice)&&item.actualPrice>0&&item.actualPrice<=100000000);
}
export function formatPurchaseHandoff(item,date,store,category){
 if(!canHandoff(item))throw Error('注文・購入済みで正の実額が記録された購入対象だけ連携できます。');
 if(!validDay(date)||date<'2000-01-01'||date>'2099-12-31')throw Error('実際の支払日を入力してください。');
 if(typeof store!=='string'||!store.trim()||store.trim().length>50||/[\x00-\x1f\x7f\u2028\u2029]/.test(store))throw Error('店舗名は50文字以内で入力してください。');
 if(!purchaseCategories.some(([k])=>k===category))throw Error('費目を選択してください。');
 const payload={version:1,currency:'JPY',date,store:store.trim(),receiptTotal:item.actualPrice,category};
 return date+'\n合計 '+item.actualPrice+'円\nNewLife purchase v1 '+JSON.stringify(payload);
}
