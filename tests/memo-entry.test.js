import assert from 'node:assert/strict';
import {test} from 'node:test';
import {isPlainGuideMemo} from '../src/memo-entry.js';
import {pack,unpack,listMatchesStatus} from '../src/model.js';

test('メモ簡易編集は明示的な集計対象外のみ、費用・契約・連携を持つ旧記録は詳細編集',()=>{
 const d={id:'memo-fixture',title:'架空メモ',detail:'参照',url:'https://example.invalid',topic:'固定費の参照',costBasis:'集計対象外'};
 const plain=[d,{...d,amount:null},{...d,amount:''}];
 const full=[
  {...d,costBasis:undefined},{...d,costBasis:''},{...d,costBasis:'旧区分'},
  {...d,costBasis:'月額固定費（確定）'},{...d,costBasis:'年額固定費（見込み）'},
  {...d,amount:0},{...d,amount:2500},
  {...d,contractInfo:{kind:'contract',endDate:'2028-03-31',cancelBy:'',itemId:''}},
  {...d,contractInfo:null},{...d,ledgerFixedCostLink:{version:1,id:'fixture-link'}},{...d,ledgerFixedCostLink:null},
 ];
 for(const data of plain){
  assert.equal(isPlainGuideMemo(data),true);
  assert.equal(listMatchesStatus('guides',data,'guide-memo'),true);
  assert.equal(listMatchesStatus('guides',data,'guide-cost'),false);
 }
 for(const data of full)assert.equal(isPlainGuideMemo(data),false);
 for(const data of [...plain,...full]){
  const snapshot=pack({kind:'guides',data});
  const row=unpack(snapshot.key,{...snapshot,revision:1});
  assert.deepEqual(row.data,JSON.parse(JSON.stringify(data)));
  assert.equal(row.key,'guides~memo-fixture');
 }
});
