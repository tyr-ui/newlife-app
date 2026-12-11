import { test } from 'node:test';
import assert from 'node:assert/strict';
import { itemComparisonUrl, comparisonUrl } from '../src/comparison-links.js';

test('NFKC正規化と連続空白の1スペース化を行い、価格検索URLを生成する', () => {
  const itemUrl = itemComparisonUrl({ name: '　全角ＡＢＣ１２３　　掃除機\nモデル　' });
  assert.equal(itemUrl, `https://search.kakaku.com/${encodeURIComponent('全角ABC123 掃除機 モデル')}/`);

  const offerUrl = comparisonUrl({ manufacturer: '　メーカーＸ　', product: '　型番Ｙ－１　' });
  assert.equal(offerUrl, `https://search.kakaku.com/${encodeURIComponent('メーカーX 型番Y-1')}/`);
});

test('結合後のクエリが180文字を超える場合は180文字で切り詰める', () => {
  const exact180 = 'い'.repeat(180);
  assert.equal(itemComparisonUrl({ name: exact180 }), `https://search.kakaku.com/${encodeURIComponent(exact180)}/`);

  const overItem = itemComparisonUrl({ name: 'あ'.repeat(185) });
  const decodedItem = decodeURIComponent(overItem.slice('https://search.kakaku.com/'.length, -1));
  assert.equal(decodedItem.length, 180);
  assert.equal(decodedItem, 'あ'.repeat(180));

  const overOffer = comparisonUrl({ manufacturer: 'M'.repeat(100), product: 'P'.repeat(100) });
  const decodedOffer = decodeURIComponent(overOffer.slice('https://search.kakaku.com/'.length, -1));
  assert.equal(decodedOffer.length, 180);
  assert.equal(decodedOffer, `${'M'.repeat(100)} ${'P'.repeat(79)}`);
});

test('空文字・空白のみ・非文字列の入力では空文字を返す', () => {
  assert.equal(itemComparisonUrl({ name: '' }), '');
  assert.equal(itemComparisonUrl({ name: '   \u3000\t  ' }), '');
  assert.equal(itemComparisonUrl({ name: null }), '');
  assert.equal(itemComparisonUrl({ name: 12345 }), '');

  assert.equal(comparisonUrl({ manufacturer: '架空社', product: '' }), '');
  assert.equal(comparisonUrl({ manufacturer: '架空社', product: '   \u3000  ' }), '');
  assert.equal(comparisonUrl({ manufacturer: '架空社', product: null }), '');
  assert.equal(comparisonUrl({ manufacturer: '架空社', product: 999 }), '');
});

test('manufacturer欠落時はproductのみで生成し、特殊文字をエンコードする', () => {
  const expected = `https://search.kakaku.com/${encodeURIComponent('架空洗濯機 8kg')}/`;
  assert.equal(comparisonUrl({ product: '架空洗濯機 8kg' }), expected);
  assert.equal(comparisonUrl({ manufacturer: undefined, product: '架空洗濯機 8kg' }), expected);
  assert.equal(comparisonUrl({ manufacturer: '   ', product: '架空洗濯機 8kg' }), expected);
  assert.equal(comparisonUrl({ manufacturer: 123, product: '架空洗濯機 8kg' }), expected);

  const special = itemComparisonUrl({ name: 'A&B/C?D=E#F 50%' });
  assert.equal(special, `https://search.kakaku.com/${encodeURIComponent('A&B/C?D=E#F 50%')}/`);
  assert.equal(decodeURIComponent(special.slice('https://search.kakaku.com/'.length, -1)), 'A&B/C?D=E#F 50%');
});
