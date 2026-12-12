import test from 'node:test';
import assert from 'node:assert/strict';
import {quickRecord,typesFor,normalizeQuickAmount} from '../src/quick-create-review.js';
import {includesPurchase,isWishlistItem} from '../src/model.js';
test('新規追加は既存kindのみを生成し未対応の組合せを拒否する',()=>{
 const make=patch=>quickRecord({category:'goods',categoryName:'家具・家電',title:'架空',id:'synthetic',type:'wish',...patch});
 assert.equal(isWishlistItem(make({amount:'0'}).data),true);assert.equal(includesPurchase(make({type:'purchase',amount:'0'}).data),true);
 assert.equal(make({type:'wish',amount:''}).data.estimatedPrice,null);
 assert.deepEqual(make({category:'travel',categoryName:'旅行・趣味',type:'task',day:'2027-01-10'}).data,{id:'synthetic',title:'架空',stage:'旅行・趣味',dailyTask:true,status:'未着手',completed:false,due:'2027-01-10'});
 assert.equal(make({category:'finance',categoryName:'家計・資産',type:'fixed',amount:'1200',cycle:'annual'}).data.costBasis,'年額固定費（見込み）');
 for(const p of [{title:' '},{category:'unknown'},{category:'health',type:'fixed'},{amount:'-1'},{amount:'1.5'},{amount:'1000000001'},{category:'travel',type:'task',day:'2027-02-30'}])assert.throws(()=>make(p));
 assert.deepEqual(typesFor('food'),['task','memo']);
});

test('金額は全角・桁区切り・円表記を正規化し不正な桁区切りは拒否する',()=>{for(const value of ['12,000','１２０００','１２，０００円','12000 円'])assert.equal(normalizeQuickAmount(value),'12000');for(const value of ['1,2','12.3','-1','1e3','1000000001'])assert.throws(()=>normalizeQuickAmount(value));assert.equal(normalizeQuickAmount(''),'');assert.equal(normalizeQuickAmount('0円'),'0')});
