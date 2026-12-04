// Shared-save integration experiment: use the existing revision-protected store.
// Do not expose v2 to production UI until the receiving ledger supports it.
import {confirmPurchaseReceipt,copyConfirmedPurchaseReceipt} from './purchase-receipt-v2.js';
export async function saveConfirmedPurchaseReceipt(store,row,date,merchant,category,createId){
 if(row?.kind!=='items'||row.deleted||!Number.isSafeInteger(row.revision)||row.revision<1)throw Error('保存済みの購入品を開き直してください。');
 const data=confirmPurchaseReceipt(row.data,date,merchant,category,createId);
 // Even when data is unchanged, store.save verifies the current revision first.
 await store.save([{record:{...row,data},revision:row.revision}]);
 // Caller must refresh the row after save; no speculative updated revision is returned.
 return copyConfirmedPurchaseReceipt(data);
}
