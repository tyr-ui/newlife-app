import {test} from 'node:test';import assert from 'node:assert/strict';import {wishlistDraft,isWishlistItem,isBoughtItem,safeThumbnail,includesPurchase,budget,listMatchesStatus,pack} from '../src/model.js';
test('explicit candidates preserve existing budgets and do not reclassify old records',()=>{
 const old={id:'old',name:'既存品',purchasePlanned:false,status:'検討中',estimatedPrice:100};
 const wish=wishlistDraft({id:'wish',name:'候補',estimatedPrice:200});
 assert.equal(isWishlistItem(old),false);assert.equal(isWishlistItem(wish),true);assert.equal(includesPurchase(wish),false);
 assert.equal(budget([old,wish]).pending,0);assert.equal(listMatchesStatus('items',wish,'wishlist'),true);assert.equal(listMatchesStatus('items',wish,'goods'),false);assert.equal(listMatchesStatus('items',old,'goods'),true);
 assert.equal(JSON.parse(pack({kind:'items',data:wish}).json).wishCandidate,true);
 const promoted={...wish,purchasePlanned:true,wishCandidate:false};assert.equal(isWishlistItem(promoted),false);assert.equal(budget([old,promoted]).pending,200);
 for(const patch of [{owned:true},{completed:true},{status:'注文済み'},{status:'見送り'},{actualPrice:0,actualPriceRecorded:true}])assert.equal(isWishlistItem({...wish,...patch}),false);
});

test('旧クライアントが候補フラグを残して購入対象にしても品目と予算が一致する',()=>{
 const stale={...wishlistDraft({name:'候補',estimatedPrice:200}),purchasePlanned:true};
 assert.equal(listMatchesStatus('items',stale,'wishlist'),false);
 assert.equal(listMatchesStatus('items',stale,'goods'),true);
 assert.equal(includesPurchase(stale),true);assert.equal(budget([stale]).pending,200);
 const converted={...stale,purchasePlanned:false};
 assert.equal(listMatchesStatus('items',converted,'wishlist'),true);assert.equal(budget([converted]).pending,0);
});

test('購入済み表示は注文待ちや所有のみと区別し、写真は安全な縮小JPEGに限定',()=>{
 for(const item of [{status:'注文済み'},{status:'所有',owned:true},{status:'見送り',actualPrice:100},{status:'検討中'}])assert.equal(isBoughtItem(item),false);
 for(const item of [{status:'受取済み'},{status:'購入済み'},{actualPrice:100}])assert.equal(isBoughtItem(item),true);
 for(const input of ['https://example.invalid/photo.jpg','data:image/svg+xml;base64,AAAA','data:image/jpeg;base64,AAAA','data:image/jpeg;base64,'+'A'.repeat(20000)])assert.equal(safeThumbnail(input),'');
 assert.throws(()=>pack({kind:'items',data:{id:'bad',thumbnail:'https://example.invalid/photo.jpg'}}),/商品写真/);
});

import {createReviewStore} from '../src/review-demo.js';
test('壊れた架空写真seedでも商品・金額・他の記録を保持する',async()=>{
 const rows=await createReviewStore('2026-12-12',false,false,true,'data:image/jpeg;base64,AAAA').readAll();const lamp=rows.find(r=>r.data.id==='review-wish-lamp');assert.equal(lamp.data.thumbnail,'');assert.equal(lamp.data.estimatedPrice,4800);assert.ok(rows.some(r=>r.kind==='tasks'));assert.equal(rows.filter(r=>r.kind==='items'&&isWishlistItem(r.data)).length,2);
});
