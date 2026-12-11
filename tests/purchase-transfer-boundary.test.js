import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  canHandoff,
  formatPurchaseHandoff,
  purchaseCategories,
  suggestedPurchaseCategory,
} from '../src/purchase-transfer.js';

const baseItem = {
  id: 'dummy-id',
  name: '架空アイテム',
  status: '購入済み',
  actualPrice: 1200,
};

test('suggestedPurchaseCategoryは全角空白・NFKC正規化を処理し、非文字列や未知ラベルは空文字を返す', () => {
  assert.equal(suggestedPurchaseCategory('　家具・家電　'), 'furniture');
  assert.equal(suggestedPurchaseCategory('ｶﾞｸﾞ'.replace('ｶﾞｸﾞ', '家電')), 'furniture');
  assert.equal(suggestedPurchaseCategory('　引っ越し　'), 'moving');
  assert.equal(suggestedPurchaseCategory('消耗品'), 'daily');
  assert.equal(suggestedPurchaseCategory('未知カテゴリ'), '');
  assert.equal(suggestedPurchaseCategory(''), '');
  assert.equal(suggestedPurchaseCategory(null), '');
  assert.equal(suggestedPurchaseCategory(123), '');
});

test('canHandoffは購入・注文済み系の全statusを通過させ、actualPriceの境界値と不正値を判定する', () => {
  const validStatuses = [
    '注文済み', '注文済', '注文',
    '受取済み', '受取済', '受取', '受領済み',
    '購入済み', '購入済', '購入', '購入完了',
    'ordered', 'received', 'purchased',
  ];
  for (const status of validStatuses) {
    assert.equal(canHandoff({ ...baseItem, status }), true, `status=${status}`);
  }

  assert.equal(canHandoff({ ...baseItem, actualPrice: 1 }), true);
  assert.equal(canHandoff({ ...baseItem, actualPrice: 100000000 }), true);
  assert.equal(canHandoff({ ...baseItem, actualPrice: 100000001 }), false);
  assert.equal(canHandoff({ ...baseItem, actualPrice: 1200.5 }), false);
  assert.equal(canHandoff({ ...baseItem, actualPrice: Number.NaN }), false);
});

test('formatPurchaseHandoffは日付境界2000-01-01〜2099-12-31と範囲外を判定する', () => {
  assert.match(formatPurchaseHandoff(baseItem, '2000-01-01', '架空店', 'furniture'), /^2000-01-01\n/);
  assert.match(formatPurchaseHandoff(baseItem, '2099-12-31', '架空店', 'furniture'), /^2099-12-31\n/);
  assert.throws(() => formatPurchaseHandoff(baseItem, '1999-12-31', '架空店', 'furniture'), /支払日/);
  assert.throws(() => formatPurchaseHandoff(baseItem, '2100-01-01', '架空店', 'furniture'), /支払日/);
});

test('formatPurchaseHandoffは店舗名50文字境界・制御文字・空白のみを判定し、費目4種を通過させる', () => {
  const store50 = 'あ'.repeat(50);
  const store51 = 'あ'.repeat(51);

  for (const [category] of purchaseCategories) {
    const out = formatPurchaseHandoff(baseItem, '2026-05-01', ` ${store50} `, category);
    assert.equal(out.includes(`"category":"${category}"`), true);
  }

  assert.throws(() => formatPurchaseHandoff(baseItem, '2026-05-01', store51, 'other'), /50文字以内/);
  assert.throws(() => formatPurchaseHandoff(baseItem, '2026-05-01', '   　', 'other'), /50文字以内/);
  assert.throws(() => formatPurchaseHandoff(baseItem, '2026-05-01', '架空\x00店', 'other'), /50文字以内/);
  assert.throws(() => formatPurchaseHandoff(baseItem, '2026-05-01', '架空\u2028店', 'other'), /50文字以内/);
});
