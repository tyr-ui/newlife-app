import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createListSearchMatcher, normalizeSearch, searchTerms} from '../src/list-search.js';

test('normalizeSearchとsearchTermsがNFKC正規化・大小文字・空白分割を処理する', () => {
  assert.equal(normalizeSearch('ＡＢＣ１２３　ﾃｽﾄ'), 'abc123 テスト');
  assert.equal(normalizeSearch('ｶﾞｷﾞｸﾞ'), 'ガギグ');
  assert.equal(normalizeSearch(null), '');
  assert.equal(normalizeSearch(undefined), '');
  assert.deepEqual(searchTerms('  abc　def\tghi  '), ['abc', 'def', 'ghi']);
  assert.deepEqual(searchTerms('   '), []);
});

test('createListSearchMatcherが空terms・複数語AND・フィールド横断一致を判定する', () => {
  const matcher = createListSearchMatcher();
  const row = {title: '架空ノートＡ', note: '会議用メモ', count: 42};

  assert.equal(matcher({}, '', []), true);
  assert.equal(matcher(row, '仕事', ['仕事', 'ノートa']), true);
  assert.equal(matcher(row, '仕事', ['仕事', 'メモ']), true);
  assert.equal(matcher(row, '仕事', ['仕事', '存在しない語']), false);
  assert.equal(matcher(row, '仕事', ['42']), false);
});

test('配列値フィールドのJSON文字列化とNFKC正規化を通じて一致判定する', () => {
  const matcher = createListSearchMatcher();
  const row = {
    tags: ['ＰＣ', 'ｶﾞｼﾞｪｯﾄ'],
    nested: [{label: '企画書'}],
  };

  assert.equal(matcher(row, '一覧', ['pc', 'ガジェット']), true);
  assert.equal(matcher(row, '一覧', ['企画書']), true);
  assert.equal(matcher(row, '一覧', ['pc', '未登録']), false);
});

test('同一オブジェクトでカテゴリが変更された場合にキャッシュを更新する', () => {
  const matcher = createListSearchMatcher();
  const row = {title: '架空項目'};

  assert.equal(matcher(row, '旧カテゴリ', ['旧カテゴリ']), true);
  assert.equal(matcher(row, '新カテゴリ', ['新カテゴリ']), true);
  assert.equal(matcher(row, '新カテゴリ', ['旧カテゴリ']), false);
  assert.equal(matcher(row, '新カテゴリ', ['架空項目']), true);
});
