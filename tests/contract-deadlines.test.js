import {test} from 'node:test';
import assert from 'node:assert/strict';
import {contractDeadlineRows,contractCandidates,nearestContractDeadline,applyContractInfo,readContractInfo,emptyContract,suggestedContractKind} from '../src/contract-deadlines.js';
import {pack,unpack,createBackup,parseImport,recordKey} from '../src/model.js';
const row=(kind,id,data={},deleted=false)=>({kind,key:recordKey(kind,id),data:{id,...data},deleted,revision:1});
const info=(kind,endDate='',cancelBy='',itemId='')=>({kind,endDate,cancelBy,itemId});
test('明示した契約だけを期限順に表示し、満了と解約申出を分離する',()=>{
 const rows=[row('guides','legacy',{title:'保険メモ',topic:'保険',amount:5000}),row('guides','a',{title:'架空の契約',contractInfo:info('contract','2027-01-01','2026-12-20')}),row('guides','b',{title:'架空の保証',contractInfo:info('warranty','','','washer')}),row('items','washer',{name:'架空の洗濯機'}),row('guides','trash',{contractInfo:info('insurance','2026-12-01')},true)];
 const before=structuredClone(rows),r=contractDeadlineRows(rows);
 assert.deepEqual(r.entries.map(e=>[e.row.data.id,e.label,e.day]),[['a','解約申出期限','2026-12-20'],['a','契約満了日','2027-01-01'],['b','保証終了日','']]);
 assert.equal(r.entries[2].item.data.name,'架空の洗濯機');assert.deepEqual(rows,before);
 assert.equal(contractDeadlineRows(rows.filter(r=>r.kind!=='items')).entries[2].itemMissing,true);
});
test('期限・種類の不正値を拒否し既存の費用・メモ・IDは変更しない',()=>{
 const source={id:'a',title:'架空',costBasis:'集計対象外',amount:9000,detail:'保持'};
 const stored=applyContractInfo(source,info('insurance','2028-02-29','2028-01-31'));
 assert.deepEqual(applyContractInfo(stored,emptyContract()),source);
 assert.equal(source.contractInfo,undefined);
 for(const v of [info('insurance','2027-02-29'),info('warranty','','2027-01-01'),info('contract','','','item'),info('unknown')])assert.throws(()=>applyContractInfo(source,v));
 const corrupt={...source,contractInfo:{kind:'unknown'}};
 assert.equal(readContractInfo(corrupt).invalid,true);
 assert.equal(contractDeadlineRows([row('guides','a',corrupt)]).invalidRows.length,1);
});
test('既存の保存とJSONバックアップ往復で明示した期限を保持する',()=>{
 const data=applyContractInfo({id:'a',title:'架空',detail:'保持',amount:1000},info('warranty','2027-02-28','','item'));
 const packed=pack({kind:'guides',data}),r=unpack(packed.key,{...packed,revision:1});
 const restored=parseImport(JSON.stringify(createBackup([r])));
 assert.deepEqual(restored[0].data,data);
});

test('不整合な契約・重複備品で他の期限表示を停止せず、元の記録を維持する',()=>{
 const good=row('guides','good',{title:'正規の契約',contractInfo:info('contract','2027-01-01')});
 const duplicate=row('guides','dup',{contractInfo:info('insurance','2027-02-01')});
 const warranty=row('guides','warranty',{contractInfo:info('warranty','','','washer')});
 const washer=row('items','washer',{name:'架空の洗濯機'});
 const rows=[good,duplicate,{...duplicate},{...good,key:'broken'},warranty,washer,{...washer}];
 const before=structuredClone(rows),result=contractDeadlineRows(rows);
 assert.deepEqual(result.entries.map(e=>e.row.data.id),['good','warranty']);
 assert.equal(result.invalidRows.length,3);
 assert.equal(result.entries[1].itemMissing,true);
 assert.deepEqual(rows,before);
});


test('解約申出期限は満了日以前。同日・片方未定は許容し、不正データは保持する',()=>{
 const source={id:'date-check',title:'架空契約',detail:'保持'};
 const reversed=info('contract','2027-01-01','2027-02-01');
 assert.throws(()=>applyContractInfo(source,reversed),/満了日以前/);
 assert.deepEqual(source,{id:'date-check',title:'架空契約',detail:'保持'});
 for(const value of [info('insurance','2027-01-01','2027-01-01'),info('contract','','2027-01-01'),info('contract','2027-01-01','')])assert.deepEqual(applyContractInfo(source,value).contractInfo,value);
 const bad=row('guides','date-check',{...source,contractInfo:reversed});
 const result=contractDeadlineRows([bad]);assert.equal(result.entries.length,0);assert.deepEqual(result.invalidRows,[bad]);
});

test('期限未登録の契約らしいメモ・固定費は候補として正本一覧に出し、元の記録は変えない',()=>{
 const rows=[
  row('guides','memo',{title:'火災保険のメモ',topic:'保険',costBasis:'集計対象外'}),
  row('guides','cost',{title:'通信契約',topic:'固定費',amount:5000,costBasis:'月額固定費（確定）'}),
  row('guides','plain',{title:'設備の使い方',topic:'設備',costBasis:'集計対象外'}),
  row('guides','done',{title:'自動車保険',contractInfo:info('insurance','2027-03-01')}),
  row('guides','trash',{title:'保証メモ',topic:'保証'},true),
 ];
 const before=structuredClone(rows);
 assert.deepEqual(contractCandidates(rows).map(r=>r.data.id),['memo','cost']);
 assert.deepEqual(rows,before);
 // Setting the deadline on the candidate makes the canonical list show it,
 // while the original amount/memo fields stay as they were.
 const promoted={...rows[1],data:applyContractInfo(rows[1].data,info('contract','2027-02-01','2027-01-15'))};
 const next=[rows[0],promoted,rows[2],rows[3]];
 assert.deepEqual(contractCandidates(next).map(r=>r.data.id),['memo']);
 assert.equal(promoted.data.amount,5000);
 assert.deepEqual(contractDeadlineRows(next).entries.map(e=>[e.row.data.id,e.day]),
  [['cost','2027-01-15'],['cost','2027-02-01'],['done','2027-03-01']]);
 assert.equal(nearestContractDeadline(next).day,'2027-01-15');
 assert.equal(nearestContractDeadline([rows[2]]),null);
});

test('契約候補の仮分類は明示的な入口用で、既存値や曖昧な候補を推測しない',()=>{
 const cases=[
  [{title:'架空の火災保険',topic:'契約'},'insurance'],
  [{title:'製品保証',topic:'契約'},'warranty'],
  [{title:'通信契約',topic:'固定費'},'contract'],
  [{title:'住宅費の見積もり',topic:'固定費'},''],
  [{title:'保険と保証を比較',topic:'契約'},''],
  [{title:'火災保険',topic:'保証'},''],
  [{title:'契約',topic:'保険'},'insurance'],
  [{title:'保険',contractInfo:info('contract')},''],
  [{title:'保険',contractInfo:{kind:'unknown'}},''],
  [{title:'設備',detail:'火災保険',amount:1000},''],
 ];
 for(const [data,kind] of cases){
  const before=structuredClone(data);
  assert.equal(suggestedContractKind(data),kind);
  assert.deepEqual(data,before);
 }
});
