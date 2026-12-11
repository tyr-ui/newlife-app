import test from 'node:test';
import assert from 'node:assert/strict';
import { lengthMm, measurementLength, clearance } from '../src/dimensions.js';

test('lengthMmの単位換算と全角NFKC・小数3桁境界', () => {
  assert.equal(lengthMm('150', 'mm'), 150);
  assert.equal(lengthMm('12.345', 'cm'), 123.45);
  assert.equal(lengthMm('１．２５', 'Ｍ'), 1250);
  assert.equal(lengthMm('10.1234', 'mm'), null);
});

test('lengthMmの0・allowZero・上限1000000mm・不正表記でnull', () => {
  assert.equal(lengthMm('0', 'mm'), null);
  assert.equal(lengthMm('0', 'cm', { allowZero: true }), 0);
  assert.equal(lengthMm('1000000', 'mm'), 1000000);
  assert.equal(lengthMm('1000000.001', 'mm'), null);
  assert.equal(lengthMm('1001', 'm'), null);
  assert.equal(lengthMm('100-200', 'mm'), null);
  assert.equal(lengthMm('10', 'inch'), null);
});

test('measurementLengthの種別・削除・未確認の欠落判定', () => {
  const valid = { kind: 'measurements', deleted: false, data: { checked: true, answer: '85', unit: 'cm' } };
  assert.equal(measurementLength(valid), 850);
  assert.equal(measurementLength({ ...valid, kind: 'notes' }), null);
  assert.equal(measurementLength({ ...valid, deleted: true }), null);
  assert.equal(measurementLength({ ...valid, data: { checked: false, answer: '85', unit: 'cm' } }), null);
  assert.equal(measurementLength(null), null);
});

test('clearanceの余裕境界と欠落時null', () => {
  const row = { kind: 'measurements', deleted: false, data: { checked: true, answer: '100', unit: 'cm' } };
  assert.deepEqual(clearance(row, '90', 'cm', '10'), { available: 1000, required: 1000, difference: 0 });
  assert.deepEqual(clearance(row, '80', 'cm', '0'), { available: 1000, required: 800, difference: 200 });
  assert.deepEqual(clearance(row, '95', 'cm', '10'), { available: 1000, required: 1050, difference: -50 });
  assert.equal(clearance(row, '0', 'cm', '10'), null);
});
