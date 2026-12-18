import test from 'node:test';
import assert from 'node:assert/strict';
import { summarizeEventBudget } from '../src/event-budget.js';

test('他eventIdの項目を除外しexcluded数を集計し、included非booleanでエラーになる', () => {
  const summary = summarizeEventBudget(
    { id: 'ev-1', budgetGoal: 100000 },
    [
      { id: 'i-1', eventId: 'ev-1', included: true, budget: 30000 },
      { id: 'i-2', eventId: 'ev-1', included: false, budget: 20000 },
      { id: 'i-other', eventId: 'ev-2', included: true, budget: 50000 },
    ]
  );
  assert.equal(summary.included, 1);
  assert.equal(summary.excluded, 1);
  assert.equal(summary.totals.budget, 30000);

  assert.throws(
    () => summarizeEventBudget({ id: 'ev-1' }, [{ id: 'i-1', eventId: 'ev-1', included: 'yes' }]),
    /費用の集計対象を明示してください/
  );
});

test('forecastはcontract>quote>budgetの優先順位で0円も有効となり、undecidedと金額同時指定はエラーになる', () => {
  const summary = summarizeEventBudget(
    { id: 'ev-1', budgetGoal: 50000 },
    [
      { id: 'i-1', eventId: 'ev-1', included: true, budget: 10000, quote: 8000, contract: 0 },
      { id: 'i-2', eventId: 'ev-1', included: true, budget: 12000, quote: 9000 },
      { id: 'i-3', eventId: 'ev-1', included: true, budget: 5000 },
    ]
  );
  assert.equal(summary.totals.forecast, 14000);
  assert.equal(summary.counts.forecast, 3);
  assert.equal(summary.remaining, 36000);

  assert.throws(
    () => summarizeEventBudget({ id: 'ev-1' }, [{ id: 'i-1', eventId: 'ev-1', included: true, undecided: true, budget: 0 }]),
    /金額未定と入力済み金額を同時に指定できません/
  );
});

test('referenceOnlyとmissingForecastを計上し、goalあり・なしでremainingが切り替わる', () => {
  const withMissing = summarizeEventBudget(
    { id: 'ev-1', budgetGoal: 50000 },
    [
      { id: 'i-1', eventId: 'ev-1', included: true, contract: 10000 },
      { id: 'i-2', eventId: 'ev-1', included: true, referenceLow: 2000, referenceHigh: 5000 },
    ]
  );
  assert.equal(withMissing.counts.referenceOnly, 1);
  assert.equal(withMissing.missingForecast, 1);
  assert.equal(withMissing.remaining, null);

  const withoutGoal = summarizeEventBudget(
    { id: 'ev-1' },
    [{ id: 'i-1', eventId: 'ev-1', included: true, contract: 10000 }]
  );
  assert.equal(withoutGoal.goal, null);
  assert.equal(withoutGoal.missingForecast, 0);
  assert.equal(withoutGoal.remaining, null);
});

test('参考価格low>highや負数・小数・上限超過でエラーになる', () => {
  assert.throws(
    () => summarizeEventBudget({ id: 'ev-1' }, [{ id: 'i-1', eventId: 'ev-1', included: true, referenceLow: 5000, referenceHigh: 4999 }]),
    /参考価格の範囲を確認してください/
  );
  assert.throws(
    () => summarizeEventBudget({ id: 'ev-1' }, [{ id: 'i-1', eventId: 'ev-1', included: true, budget: -1 }]),
    /0以上の整数円で指定してください/
  );
  assert.throws(
    () => summarizeEventBudget({ id: 'ev-1' }, [{ id: 'i-1', eventId: 'ev-1', included: true, quote: 100.5 }]),
    /0以上の整数円で指定してください/
  );
  assert.throws(
    () =>
      summarizeEventBudget({ id: 'ev-1' }, [
        { id: 'i-1', eventId: 'ev-1', included: true, contract: Number.MAX_SAFE_INTEGER },
        { id: 'i-2', eventId: 'ev-1', included: true, contract: 1 },
      ]),
    /合計金額が上限を超えています/
  );
});
