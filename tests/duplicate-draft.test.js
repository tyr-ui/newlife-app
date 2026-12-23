import test from 'node:test';
import assert from 'node:assert/strict';
import { duplicateDraft } from '../src/duplicate-draft.js';

test('購入品の複製は実額・所有・完了を引き継がない', () => {
  const draft = duplicateDraft('items', { id: 'a', name: '洗剤', category: '日用品', status: '受取済み', owned: true, completed: true, wishCandidate: true, purchasePlanned: false, estimatedPrice: 500, actualPrice: 480, actualPriceRecorded: true, store: '架空店' });
  assert.equal(draft.id, undefined);
  assert.equal(draft.name, '洗剤（複製）');
  assert.equal(draft.status, '検討中');
  assert.equal(draft.owned, false);
  assert.equal(draft.completed, false);
  assert.equal(draft.purchasePlanned, true);
  assert.equal(draft.actualPrice, null);
  assert.equal(draft.actualPriceRecorded, false);
  assert.equal(draft.estimatedPrice, 500);
  assert.equal(draft.store, '架空店');
});

test('手続き・固定費の複製は期限と集計を引き継がない', () => {
  const task = duplicateDraft('tasks', { id: 't', title: '更新手続き', status: '完了', completed: true, due: '2026-01-01', dueOffsetDays: -7, contact: '窓口' });
  assert.deepEqual([task.status, task.completed, task.due, task.dueOffsetDays, task.contact], ['未着手', false, '', null, '窓口']);
  const guide = duplicateDraft('guides', { id: 'g', title: '通信費', amount: 4500, costBasis: '月額固定費（確定）', ledgerFixedCostLink: { version: 1, id: 'x' }, contractInfo: { kind: 'x' } });
  assert.equal(guide.amount, null);
  assert.equal(guide.costBasis, '集計対象外');
  assert.equal(guide.ledgerFixedCostLink, undefined);
  assert.equal(guide.contractInfo, undefined);
});
