import {test} from 'node:test';
import assert from 'node:assert/strict';
import {itemComparisonUrl,comparisonUrl} from '../src/comparison-links.js';

const urlFor=q=>'https://search.kakaku.com/'+encodeURIComponent(q)+'/';

test('価格検索の180 UTF-16境界で有効なサロゲート対を分断しない',()=>{
 const prefix='A'.repeat(179);
 assert.equal(itemComparisonUrl({name:prefix+'😀'}),urlFor(prefix));
 assert.equal(comparisonUrl({manufacturer:'A'.repeat(178),product:'😀'}),urlFor('A'.repeat(178)+' '));
 assert.equal(itemComparisonUrl({name:'A'.repeat(178)+'😀'}),urlFor('A'.repeat(178)+'😀'));
 assert.equal(itemComparisonUrl({name:'あ'.repeat(181)}),urlFor('あ'.repeat(180)));
 assert.equal(itemComparisonUrl({name:'A\uD800'}),'');
});

test('価格検索でルートへ解決されるドットのみのパスを拒否する',()=>{
 for(const name of ['.','..','．','．．','  ..  ']){
  assert.equal(itemComparisonUrl({name}),'');
  assert.equal(comparisonUrl({product:name}),'');
 }
 assert.equal(itemComparisonUrl({name:'A.B'}),urlFor('A.B'));
 assert.equal(comparisonUrl({manufacturer:'ABC',product:'..'}),urlFor('ABC ..'));
});
