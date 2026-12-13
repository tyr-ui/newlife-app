import {test} from 'node:test';
import assert from 'node:assert/strict';
import {canClassifyTodo,todoClassification,classifyTodo,todoClassifications} from '../src/todo-classification.js';
import {pack,parseImport,createBackup} from '../src/model.js';
import {preparationRows,filterPreparation} from '../src/preparation.js';
import {feedbackMarker} from '../src/offers.js';

test('ToDoの分類変更は元のID、種類、期限、詳細、完了状態を維持する',()=>{
 const sources=[
  {kind:'tasks',data:{id:'t',title:'架空の手続き',date:'2027-01-16',completed:true,status:'完了',detail:'保存済み',legacy:1}},
  {kind:'tasks',data:{id:'d',title:'架空ToDo',dailyTask:true,completed:false}},
  {kind:'measurements',data:{id:'m',title:'架空の採寸',answer:'90',unit:'cm',area:'玄関',checked:false,notes:'架空メモ'}},
  {kind:'questions',data:{id:'q',title:'架空の確認',answer:'確認済',checked:true,to:'窓口'}}
 ];
 assert.deepEqual(sources.map(todoClassification),['tasks','todo','measurements','questions']);
 for(const source of sources){
  let record=source;
  for(const [category] of todoClassifications){
   record={...record,data:classifyTodo(record,category)};
   assert.equal(todoClassification(record),category);
   assert.equal(pack(record).key,pack(source).key);
   const {todoClassification:ignored,...fields}=record.data;
   assert.deepEqual(fields,source.data);
   assert.deepEqual(parseImport(JSON.stringify(createBackup([record]))),[record]);
  }
 }
});
test('分類に従って準備の絞り込みが変わり、元の記録は変わらない',()=>{
 const row={kind:'measurements',key:'measurements~m',data:{id:'m',title:'架空',checked:false}};
 const changed={...row,data:classifyTodo(row,'questions')};
 const entries=preparationRows([changed],{},false,true);
 assert.equal(filterPreparation(entries,{kind:'questions',byClassification:true}).length,1);
 assert.equal(filterPreparation(entries,{kind:'measurements',byClassification:true}).length,0);
 assert.equal(filterPreparation(entries,{kind:'measurements'}).length,1);
 assert.equal(preparationRows([{...changed,data:classifyTodo(changed,'todo')}],{},false,true).length,0);
 assert.equal(preparationRows([{...changed,data:classifyTodo(changed,'todo')}],{},true,true).length,1);
 const feedback={kind:'questions',data:{to:feedbackMarker}};
 assert.equal(canClassifyTodo(feedback),false);
 assert.throws(()=>classifyTodo(feedback,'tasks'));
 assert.throws(()=>classifyTodo(row,'unknown'));
 assert.equal(todoClassification({...row,data:{...row.data,todoClassification:'unknown'}}),'measurements');
});
