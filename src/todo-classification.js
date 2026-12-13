import {feedbackMarker} from './offers.js';

export const todoClassifications=[['todo','ToDo'],['tasks','手続き'],['measurements','採寸'],['questions','確認事項']];
const supported=new Set(todoClassifications.map(([key])=>key));
export function canClassifyTodo(row){
 return ['tasks','measurements','questions'].includes(row?.kind)&&!(row.kind==='questions'&&row.data?.to===feedbackMarker);
}
export function todoClassification(row){
 if(!canClassifyTodo(row))return row.kind;
 return supported.has(row.data?.todoClassification)?row.data.todoClassification:row.kind==='tasks'&&row.data?.dailyTask===true?'todo':row.kind;
}
export function todoClassificationLabel(row){
 return canClassifyTodo(row)?todoClassifications.find(([key])=>key===todoClassification(row))?.[1]:undefined;
}
export function classifyTodo(row,value){
 if(!canClassifyTodo(row)||!supported.has(value))throw Error('ToDoの分類を選択してください。');
 return todoClassification(row)===value?row.data:{...row.data,todoClassification:value};
}
