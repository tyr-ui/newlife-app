import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  defaultTabs,
  homeSections,
  normalizeOrder,
  normalizeLayout,
  moveItem,
  readLayout,
  writeLayout,
} from '../src/layout-preferences.js';

const defaultTabKeys = defaultTabs.map(([key]) => key);
const defaultHomeKeys = homeSections.map(([key]) => key);

function withMockStorage(mock, fn) {
  const previous = globalThis.localStorage;
  Object.defineProperty(globalThis, 'localStorage', {
    value: mock,
    configurable: true,
    writable: true,
  });
  try {
    return fn();
  } finally {
    if (previous === undefined) {
      delete globalThis.localStorage;
    } else {
      Object.defineProperty(globalThis, 'localStorage', {
        value: previous,
        configurable: true,
        writable: true,
      });
    }
  }
}

test('normalizeOrderとnormalizeLayoutは重複・未知キー・非配列を除外し、欠落キーを規定順で補完する', () => {
  assert.deepEqual(
    normalizeOrder(['other', 'unknown', 'home', 'other', 123], defaultTabs),
    ['other', 'home', 'items', 'chores', 'guides'],
  );
  assert.deepEqual(normalizeOrder(null, defaultTabs), defaultTabKeys);
  assert.deepEqual(normalizeOrder('home', defaultTabs), defaultTabKeys);
  assert.deepEqual(normalizeOrder({ 0: 'home' }, defaultTabs), defaultTabKeys);

  assert.deepEqual(normalizeLayout(null), { tabs: defaultTabKeys, home: defaultHomeKeys });
  assert.deepEqual(normalizeLayout(undefined), { tabs: defaultTabKeys, home: defaultHomeKeys });
  assert.deepEqual(
    normalizeLayout({ tabs: ['guides', 'guides'], home: ['living', 'invalid', 'move'] }),
    {
      tabs: ['guides', 'home', 'items', 'chores', 'other'],
      home: ['living', 'move', 'upcoming', 'budget', 'purchase', 'progress', 'chores'],
    },
  );
});

test('moveItemは上下移動で新しい配列を返し、先頭・末尾・未知キー・不正directionでは元配列をそのまま返す', () => {
  const original = ['a', 'b', 'c'];

  const movedUp = moveItem(original, 'b', -1);
  assert.deepEqual(movedUp, ['b', 'a', 'c']);
  assert.notEqual(movedUp, original);
  assert.deepEqual(original, ['a', 'b', 'c']);

  const movedDown = moveItem(original, 'b', 1);
  assert.deepEqual(movedDown, ['a', 'c', 'b']);
  assert.notEqual(movedDown, original);
  assert.deepEqual(original, ['a', 'b', 'c']);

  assert.equal(moveItem(original, 'a', -1), original);
  assert.equal(moveItem(original, 'c', 1), original);
  assert.equal(moveItem(original, 'missing', 1), original);
  assert.equal(moveItem(original, 'b', 0), original);
  assert.equal(moveItem(original, 'b', 2), original);
  assert.equal(moveItem(original, 'b', -2), original);
});

test('readLayoutは保存済みJSONを正規化して読み込み、未保存・壊れたJSON・例外時はデフォルトを返す', () => {
  const seenKeys = [];
  withMockStorage(
    {
      getItem(key) {
        seenKeys.push(key);
        return null;
      },
    },
    () => {
      assert.deepEqual(readLayout('user-1'), { tabs: defaultTabKeys, home: defaultHomeKeys });
    },
  );
  assert.deepEqual(seenKeys, ['newlife-layout-v1:user-1']);

  withMockStorage(
    {
      getItem() {
        return JSON.stringify({ tabs: ['chores', 'unknown'], home: ['living'] });
      },
    },
    () => {
      assert.deepEqual(readLayout('user-1'), {
        tabs: ['chores', 'home', 'items', 'guides', 'other'],
        home: ['living', 'move', 'upcoming', 'budget', 'purchase', 'progress', 'chores'],
      });
    },
  );

  withMockStorage(
    {
      getItem() {
        return '{broken';
      },
    },
    () => {
      assert.deepEqual(readLayout('user-1'), { tabs: defaultTabKeys, home: defaultHomeKeys });
    },
  );

  withMockStorage(
    {
      getItem() {
        throw new Error('storage disabled');
      },
    },
    () => {
      assert.deepEqual(readLayout('user-1'), { tabs: defaultTabKeys, home: defaultHomeKeys });
    },
  );
});

test('writeLayoutは正規化してlocalStorageへ保存し、例外時はfalseを返す', () => {
  const store = new Map();
  withMockStorage(
    {
      getItem(key) {
        return store.has(key) ? store.get(key) : null;
      },
      setItem(key, value) {
        store.set(key, value);
      },
    },
    () => {
      const ok = writeLayout('user-2', { tabs: ['other', 'other', 'bad'], home: ['progress'] });
      assert.equal(ok, true);

      const expected = {
        tabs: ['other', 'home', 'items', 'chores', 'guides'],
        home: ['progress', 'move', 'upcoming', 'budget', 'purchase', 'chores', 'living'],
      };
      assert.deepEqual(JSON.parse(store.get('newlife-layout-v1:user-2')), expected);
      assert.deepEqual(readLayout('user-2'), expected);
    },
  );

  withMockStorage(
    {
      setItem() {
        throw new Error('quota exceeded');
      },
    },
    () => {
      assert.equal(writeLayout('user-2', { tabs: defaultTabKeys, home: defaultHomeKeys }), false);
    },
  );
});
