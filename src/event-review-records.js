import {validDay} from './model.js';
// Fictional prototype only; no storage or authorization contract.
const normalized=s=>s.normalize('NFKC').trim().replace(/\s+/g,' ').toLocaleLowerCase('ja-JP');
function nameFor(rows,name,id){
 if(typeof name!=='string'||!name.trim()||name.trim().length>80||typeof id!=='string'||!id||rows.length>=100||rows.some(r=>r.id===id||normalized(r.name)===normalized(name)))throw Error('名称・重複・登録件数（最大100件）を確認してください。');
 return name.trim();
}
export function makeReviewEvent(events,id,name){
 return {id,name:nameFor(events,name,id),budgetGoal:null,anchors:[{id:'date',name:'実施日',day:'',confirmed:false}],tasks:[],costs:[]};
}
export function appendReviewTask(event,id,name,{deadline='none',day='',anchorId='',offset=''}={}){
 let due={anchorId:'',offsetDays:null};
 if(deadline==='manual'){
  if(!validDay(day))throw Error('手動期限の日付を確認してください。');
  due={...due,manualDue:day};
 }else if(deadline==='relative'){
  const n=Number(offset);
  if(!event.anchors.some(a=>a.id===anchorId)||typeof offset!=='string'||!offset.trim()||!Number.isSafeInteger(n)||Math.abs(n)>3650)throw Error('基準日と相対日数を確認してください。');
  due={anchorId,offsetDays:n};
 }else if(deadline!=='none')throw Error('期限の種類を確認してください。');
 return {...event,tasks:[...event.tasks,{id,name:nameFor(event.tasks,name,id),...due,completed:false}]};
}
export function appendReviewCost(event,id,name,{amountState='blank',amountType='',amount=''}={}){
 const fields={budget:null,quote:null,contract:null};
 if(!['blank','undecided','known'].includes(amountState))throw Error('金額の状態を確認してください。');
 if(amountState==='known'){
  const n=Number(amount);
  if(!['budget','quote','contract'].includes(amountType)||typeof amount!=='string'||!amount.trim()||!Number.isSafeInteger(n)||n<0||n>100000000)throw Error('金額の種別と金額を確認してください。');
  fields[amountType]=n;
 }
 return {...event,costs:[...event.costs,{id,eventId:event.id,name:nameFor(event.costs,name,id),included:true,...fields,...(amountState==='undecided'?{undecided:true}:{})}]};
}
