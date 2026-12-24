import test from 'node:test';
import assert from 'node:assert/strict';
import {parseTodoInput} from '../src/todo-url.js';
import {existingRestockPurchase,restockPurchaseData} from '../src/restock-purchase.js';

test('ToDo入力のURLを題名と分けて保持し、外部取得なしで題名候補を作る',()=>{
  assert.deepEqual(parseTodoInput('病院を予約する'),{title:'病院を予約する',url:'',detail:''});
  assert.deepEqual(parseTodoInput('病院を予約する https://example.com/reserve'),
    {title:'病院を予約する',url:'https://example.com/reserve',detail:''});
  assert.deepEqual(parseTodoInput('https://example.com/guide/reserve-page の確認'),
    {title:'の確認',url:'https://example.com/guide/reserve-page',detail:''});
  // URLだけならパスから題名候補を作り、句読点はURLへ含めない。
  assert.deepEqual(parseTodoInput('https://example.com/%E4%BA%88%E7%B4%84%E6%89%8B%E9%A0%86。'),
    {title:'予約手順',url:'https://example.com/%E4%BA%88%E7%B4%84%E6%89%8B%E9%A0%86',detail:''});
  assert.equal(parseTodoInput('https://example.com/12345').title,'example.com を確認');
  // 2件目以降のURLは捨てずメモへ回す。認証情報付きURLはリンク化しない。
  const two=parseTodoInput('確認 https://a.example/x https://b.example/y');
  assert.equal(two.url,'https://a.example/x');
  assert.equal(two.detail,'https://b.example/y');
  assert.equal(parseTodoInput('https://user:pass@example.com/').url,'');
  assert.equal(parseTodoInput('   '),null);
});

test('買い足しから作る購入品は金額を推定せず、未注文の同名品があれば重複させない',()=>{
  const data=restockPurchaseData({title:'架空の洗剤',url:'https://example.com/item'},'id-1');
  assert.equal(data.name,'架空の洗剤');
  assert.equal(data.estimatedPrice,null);
  assert.equal(data.actualPrice,null);
  assert.equal(data.purchasePlanned,true);
  assert.equal(data.url,'https://example.com/item');
  const rows=[
    {kind:'items',key:'a',deleted:false,data:{name:'架空の洗剤',status:'検討中',purchasePlanned:true}},
    {kind:'items',key:'b',deleted:false,data:{name:'架空の柔軟剤',status:'受取済み',owned:true,purchasePlanned:false}},
  ];
  assert.equal(existingRestockPurchase(rows,'架空の洗剤')?.key,'a');
  assert.equal(existingRestockPurchase(rows,'架空の柔軟剤'),null);
  assert.equal(existingRestockPurchase(rows,''),null);
});
