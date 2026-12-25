import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { Storage } from '../src/storage.mjs';

function makeStorage() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'xiaoyu-storage-'));
  return { dir, storage: new Storage(dir) };
}

test('storage.update：并发读改写不会丢失更新', async () => {
  const { dir, storage } = makeStorage();
  try {
    const store = storage.pluginStore('demo');
    store.set('counter', 0);
    const bump = async () => {
      await new Promise((resolve) => setImmediate(resolve));
      return store.update('counter', (value) => (value ?? 0) + 1, 0);
    };
    await Promise.all(Array.from({ length: 20 }, () => bump()));
    assert.equal(store.get('counter', 0), 20);
    assert.equal(storage.pluginStore('demo').get('counter', 0), 20);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('storage.update：支持 fallback、返回 undefined 删除键，并拒绝异步更新函数', () => {
  const { dir, storage } = makeStorage();
  try {
    const store = storage.pluginStore('demo');
    assert.equal(store.update('missing', (value) => {
      assert.equal(value, 'fallback');
      return 'created';
    }, 'fallback'), 'created');
    assert.equal(store.get('missing'), 'created');
    assert.equal(store.update('missing', () => undefined), undefined);
    assert.equal(Object.hasOwn(store.all(), 'missing'), false);
    assert.throws(() => store.update('bad', async () => 1), /同步/);
    assert.equal(store.get('bad'), undefined);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
