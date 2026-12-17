import test from 'node:test';
import assert from 'node:assert/strict';
import {preparationOverlapGroups,preparationRows} from '../src/preparation.js';
import {duplicateReview} from '../src/duplicate-review.js';

test('玄関の収納寸法と搬入経路は別件だが、明示された搬入経路と同名行は確認できる',()=>{
 const row=(key,kind,title,area='')=>({key,kind,data:{title,area}});
 const routeTask=row('task','tasks','玄関・廊下の採寸');
 const routeMeasurements=[row('route','measurements','家具家電の搬入経路'),row('width','measurements','玄関の開口幅'),row('corner','measurements','曲がり角の幅','廊下'),row('explicit','measurements','下駄箱前の搬入経路の幅'),row('area-with-route','measurements','通路の幅','玄関収納前の搬入ルート')];
 const storage=[row('entry','measurements','玄関収納の有効寸法','玄関'),row('cabinet','measurements','靴箱の内寸','玄関'),row('shelf','measurements','シューズボックスの幅','玄関'),row('cabinet-task','tasks','玄関収納の幅を測る'),row('area','measurements','棚の開口幅','玄関の収納')];
 const rows=[routeTask,...routeMeasurements,...storage],before=JSON.stringify(rows);
 const move=preparationOverlapGroups(preparationRows(rows)).find(g=>g.label==='搬入経路の採寸関連');
 const review=duplicateReview(rows).groups.find(g=>g.label==='搬入経路・駐停車');
 for(const ids of [move.items.map(e=>e.row.key),review.items.map(r=>r.key)])assert.deepEqual(ids,['task','route','width','corner','explicit','area-with-route']);
 assert.equal(JSON.stringify(rows),before);
 assert.equal(preparationOverlapGroups(preparationRows([routeTask,...storage])).some(g=>g.label==='搬入経路の採寸関連'),false);
 assert.equal(duplicateReview([routeTask,...storage]).groups.some(g=>g.label==='搬入経路・駐停車'),false);
 const sameName=[storage[0],{...storage[0],key:'second'}];
 assert.equal(preparationOverlapGroups(preparationRows(sameName))[0].label,'同名');
 assert.equal(duplicateReview(sameName).groups[0].type,'exact');
});

test('場所と項目名に分かれた玄関収納や靴入れを、通路の寸法と区別する',()=>{
 const task={key:'task',kind:'tasks',data:{title:'玄関・廊下の採寸'}};
 for(const [title,area,isRoute] of [
  ['収納の幅','玄関',false],
  ['収納棚の開口幅','玄関',false],
  ['玄関の靴入れの寸法','',false],
  ['下足入れの幅','玄関',false],
  ['下足箱の幅','玄関・搬入経路',false],
  ['通路の幅','玄関',true],
  ['収納前の搬入経路の幅','玄関',true],
  ['下足入れ前の搬入ルートの幅','玄関',true],
  ['通路の幅','玄関収納前の搬入経路',true],
 ]){
  const rows=[task,{key:'measure',kind:'measurements',data:{title,area}}];
  const label=area+'／'+title;
  assert.equal(preparationOverlapGroups(preparationRows(rows)).some(g=>g.label==='搬入経路の採寸関連'),isRoute,label+'（引っ越し準備）');
  assert.equal(duplicateReview(rows).groups.some(g=>g.label==='搬入経路・駐停車'),isRoute,label+'（重複整理）');
 }
});
