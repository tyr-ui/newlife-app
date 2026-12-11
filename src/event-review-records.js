// Fictional prototype only; no storage or authorization contract.
const normalized=s=>s.normalize('NFKC').trim().replace(/\s+/g,' ').toLocaleLowerCase('ja-JP');
function nameFor(rows,name,id){
 if(typeof name!=='string'||!name.trim()||name.trim().length>80||typeof id!=='string'||!id||rows.length>=100||rows.some(r=>r.id===id||normalized(r.name)===normalized(name)))throw Error('名称・重複・登録件数（最大100件）を確認してください。');
 return name.trim();
}
export function makeReviewEvent(events,id,name){
 return {id,name:nameFor(events,name,id),budgetGoal:null,anchors:[{id:'date',name:'実施日',day:'',confirmed:false}],tasks:[],costs:[]};
}
export function appendReviewTask(event,id,name){
 return {...event,tasks:[...event.tasks,{id,name:nameFor(event.tasks,name,id),anchorId:event.anchors[0]?.id??'',offsetDays:null,completed:false}]};
}
export function appendReviewCost(event,id,name){
 return {...event,costs:[...event.costs,{id,eventId:event.id,name:nameFor(event.costs,name,id),included:true,budget:null,quote:null,contract:null}]};
}
