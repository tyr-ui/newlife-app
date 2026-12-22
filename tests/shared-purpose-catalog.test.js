import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readPurposeCatalog,planPurposeCatalog,planPurposeAssignment,explicitPurposeAssignments,sharedPurposeActions,readSharedPurposeActions,readSharedPurchaseTotals,planPurchasePurposeBatch} from '../src/shared-purpose-catalog.js';
import {purchasePurposeTotals} from '../src/purchase-purpose-totals.js';
import {pack,unpack,createBackup,parseImport,recordKey} from '../src/model.js';
import {dailyActionCounts,actionEntries} from '../src/todo-period.js';
const catalog=[{id:'move',name:'引っ越し'},{id:'wedding',name:'結婚'}];
const row=(kind,id,data={},revision=1)=>({kind,key:recordKey(kind,id),data:{id,...data},revision});
const meta={kind:'meta',key:'meta',revision:4,data:{settings:{title:'架空',moveInDate:'2027-01-16',customField:'keep'},extras:{unknown:42}}};
const stored=(plan)=>{const p=pack(plan.record);return unpack(p.key,{...p,revision:plan.revision+1})};
test('明示的な分類作成と改名は既存metaを保持し、ID削除や重複を拒否する',()=>{
 assert.deepEqual(readPurposeCatalog(meta),[]);
 const before=structuredClone(meta),created=stored(planPurposeCatalog(meta,catalog));
 assert.deepEqual(meta,before);assert.equal(created.data.settings.customField,'keep');assert.deepEqual(created.data.extras,{unknown:42});
 const renamed=stored(planPurposeCatalog(created,[{id:'move',name:'新居準備'},catalog[1]]));
 assert.equal(readPurposeCatalog(renamed)[0].name,'新居準備');
 assert.throws(()=>planPurposeCatalog(created,[catalog[1]]));
 assert.throws(()=>planPurposeCatalog(created,[...catalog,{id:'same',name:'結婚'}]));
 assert.throws(()=>planPurposeCatalog(created,[...catalog,{id:'unclassified',name:'予約済ID'}]));
});
test('明示した購入とToDoの分類は同じIDで保存・バックアップ往復し、他の値を変更しない',()=>{
 const m=stored(planPurposeCatalog(meta,catalog)),item=row('items','a',{name:'架空の品物',estimatedPrice:1200,purchasePlanned:true,notes:'keep'}),task=row('tasks','b',{title:'架空のToDo',completed:false});
 const a=stored(planPurposeAssignment(item,'move',catalog)),b=stored(planPurposeAssignment(task,'move',catalog));
 assert.equal(a.data.notes,'keep');assert.equal(item.data.purposeId,undefined);
 assert.equal(planPurposeAssignment(item,'move',catalog).revision,item.revision);
 const restored=parseImport(JSON.stringify(createBackup([m,a,b])));
 const restoredItem=restored.find(r=>r.kind==='items');
 assert.equal(restoredItem.data.purposeId,'move');
 assert.deepEqual(restored.find(r=>r.kind==='meta').data.settings.purposeCatalog,catalog);
 assert.equal(purchasePurposeTotals([a,b],catalog,explicitPurposeAssignments([a,b])).groups[0].pending,1200);
 assert.equal(stored(planPurposeAssignment(a,null,catalog)).data.purposeId,undefined);
 assert.throws(()=>planPurposeAssignment(a,'missing',catalog));
 assert.throws(()=>planPurposeAssignment({...a,deleted:true},'move',catalog));
 assert.throws(()=>planPurposeAssignment({...a,key:'items~other'},'move',catalog));
 assert.throws(()=>planPurposeCatalog(m,[...catalog,{id:'reserved',name:'未分類'}]));
 assert.throws(()=>planPurposeAssignment(row('guides','memo',{title:'架空メモ'}),'move',catalog));
});
test('通常ToDoは旧種別を失わず、期限別件数・全件・未分類が従来表示と一致する',()=>{
 const entries=[
 {row:row('tasks','a',{title:'A',purposeId:'move'}),group:'today'},
 {row:row('measurements','b',{title:'B',purposeId:'missing'}),group:'unset'},
 {row:row('delivery','c',{target:'C'}),group:'soon'},
 {row:row('network','d',{title:'D'}),group:'overdue'},
 {row:row('chores','e',{title:'E'}),group:'later'},
 ];
 const before=structuredClone(entries),all=sharedPurposeActions(entries,catalog);
 assert.deepEqual(all.counts,dailyActionCounts(actionEntries(entries,true)));
 assert.deepEqual(all.entries.map(e=>e.row.key),entries.slice(0,4).map(e=>e.row.key));
 assert.equal(all.unclassified,3);
 assert.equal(sharedPurposeActions(entries,catalog,{purposeId:'move'}).counts.all,1);
 assert.equal(sharedPurposeActions(entries,catalog,{purposeId:null}).counts.all,3);
 assert.equal(sharedPurposeActions(entries,catalog,{period:'soon'}).entries.length,3);
 assert.equal(sharedPurposeActions(entries,catalog,{separateChores:false}).counts.all,5);
 assert.deepEqual(entries,before);
});

test('目的分類の不整合時も既存ToDoを保持し、曖昧な購入内訳だけを停止する',()=>{
 const first={row:row('tasks','a',{title:'A',purposeId:'move'}),group:'today'};
 const second={row:row('tasks','b',{title:'B'}),group:'unset'};
 const duplicated=[first,second,{...second}];
 const snapshot=structuredClone(duplicated);
 const result=readSharedPurposeActions(duplicated,catalog);
 assert.equal(result.invalid,true);assert.equal(result.available,false);
 assert.deepEqual(result.entries,actionEntries(duplicated,true));
 assert.deepEqual(duplicated,snapshot);
 const invalidCatalog=readSharedPurposeActions([first],null);
 assert.equal(invalidCatalog.invalid,true);assert.equal(invalidCatalog.entries.length,1);
 const item=row('items','x',{name:'架空',purchasePlanned:true,estimatedPrice:1200,purposeId:'move'});
 for(const rows of [[item,item],[{...item,key:'wrong'}]]){
  const before=structuredClone(rows);
  assert.deepEqual(readSharedPurchaseTotals(rows,catalog),{totals:null,invalid:true});
  assert.deepEqual(rows,before);
 }
 assert.equal(readSharedPurchaseTotals([item],catalog).totals.total.pending,1200);
 assert.equal(readSharedPurposeActions([first,second],catalog).available,true);
});

test('購入の一括目的変更は選択したrevisionを全件保持し、金額・商品分類・既存値・他レコードに影響しない',()=>{
 const a=row('items','a',{name:'架空品A',category:'家具',estimatedPrice:1200,purchasePlanned:true,notes:'keep'},2);
 const b=row('items','b',{name:'架空品B',category:'家電',actualPrice:500,purchasePlanned:true,purposeId:'wedding'},3);
 const c=row('items','c',{name:'架空品C',category:'家電',estimatedPrice:900,purchasePlanned:false},4);
 const task=row('tasks','d',{title:'架空手続き',completed:false,purposeId:'move'},5);
 const rows=[a,b,c,task],selected=[{key:a.key,revision:2},{key:b.key,revision:3}];
 const prior=structuredClone(rows),before=purchasePurposeTotals(rows,catalog,explicitPurposeAssignments(rows));
 const plan=planPurchasePurposeBatch(rows,selected,'wedding',catalog);
 assert.equal(plan.changedCount,1);assert.equal(plan.changes.length,2); // no-op revision guard too
 assert.deepEqual(plan.changes.map(p=>p.revision),[2,3]);
 assert.deepEqual(plan.changes[0].record.data,{...a.data,purposeId:'wedding'});
 assert.deepEqual(plan.changes[1].record.data,b.data);
 const changed=[stored(plan.changes[0]),stored(plan.changes[1]),c,task];
 const result=purchasePurposeTotals(changed,catalog,explicitPurposeAssignments(changed));
 assert.deepEqual(result.total,before.total);assert.equal(result.groups.find(g=>g.id==='wedding').count,2);
 assert.deepEqual(rows,prior);
 const cleared=planPurchasePurposeBatch(changed,changed.slice(0,2).map(r=>({key:r.key,revision:r.revision})),null,catalog);
 assert.equal(cleared.changedCount,2);assert.ok(cleared.changes.every(p=>!Object.hasOwn(p.record.data,'purposeId')));
 assert.equal(cleared.changes[0].record.data.category,'家具');
 for(const [rs,sel,dest] of [[rows,[...selected,selected[0]],'move'],[rows,[{key:a.key,revision:1}], 'move'],
  [rows,[{key:'items~missing',revision:1}], 'move'],[rows,[{key:task.key,revision:5}], 'move'],[[{...a,deleted:true},b],selected,'move'],[rows,selected,'missing'],[rows,[],'move'],[[...rows,a],selected,'move']]){
  assert.throws(()=>planPurchasePurposeBatch(rs,sel,dest,catalog));
 }
});
