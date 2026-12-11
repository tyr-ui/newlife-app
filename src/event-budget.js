// Pure prototype contract, not a persistence model or authorization boundary.
// One cost item represents one intended purchase/service; alternatives are
// reference quotes only and must not be supplied as separate included costs.
// A budget goal is never added to its item totals. Actual payments remain
// unknown until an explicitly authorized ledger link is implemented.
const money=value=>Number.isSafeInteger(value)&&value>=0;
const optionalMoney=(value,label)=>{
 if(value===null||value===undefined)return null;
 if(!money(value))throw Error(label+'は0以上の整数円で指定してください。');
 return value;
};
const add=(a,b)=>{const result=a+b;if(!money(result))throw Error('合計金額が上限を超えています。');return result;};

export function summarizeEventBudget(event,items){
 if(typeof event?.id!=='string'||!event.id.trim()||!Array.isArray(items))throw Error('イベントID・費用項目を確認してください。');
 const goal=optionalMoney(event.budgetGoal,'予算目標');
 const ids=new Set(),included=[];
 for(const item of items){
  if(item?.eventId!==event.id)continue;
  if(typeof item.id!=='string'||!item.id.trim()||ids.has(item.id))throw Error('費用項目のIDが未設定または重複しています。');
  ids.add(item.id);
  if(typeof item.included!=='boolean')throw Error('費用の集計対象を明示してください。');
  if(item.included)included.push(item);
 }
 const totals={budget:0,quote:0,contract:0,forecast:0};
 const counts={budget:0,quote:0,contract:0,forecast:0,referenceOnly:0};
 let undecidedForecast=0;
 for(const item of included){
  const low=optionalMoney(item.referenceLow,'参考価格下限'),high=optionalMoney(item.referenceHigh,'参考価格上限');
  if(low!==null&&high!==null&&low>high)throw Error('参考価格の範囲を確認してください。');
  const budget=optionalMoney(item.budget,'採用予算'),quote=optionalMoney(item.quote,'見積額'),contract=optionalMoney(item.contract,'契約額');
  for(const [key,value] of Object.entries({budget,quote,contract})){
   if(value!==null){totals[key]=add(totals[key],value);counts[key]++;}
  }
  // The most concrete known amount wins, including a genuine zero.
  const forecast=contract??quote??budget;
  if(item.undecided!==undefined&&typeof item.undecided!=='boolean')throw Error('金額未定の指定を確認してください。');
  if(item.undecided===true){
   if(forecast!==null)throw Error('金額未定と入力済み金額を同時に指定できません。');
   undecidedForecast++;
  }
  if(forecast!==null){totals.forecast=add(totals.forecast,forecast);counts.forecast++;}
  else if(low!==null||high!==null)counts.referenceOnly++;
 }
 const missingForecast=included.length-counts.forecast;
 return {eventId:event.id,goal,included:included.length,excluded:ids.size-included.length,totals,counts,missingForecast,undecidedForecast,
  // Partial sums remain useful, but are not a complete spending forecast.
  remaining:goal!==null&&missingForecast===0?goal-totals.forecast:null,
  paid:null,paymentStatus:'not-linked'};
}
