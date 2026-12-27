import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createApp } from '../src/app.mjs';
import {
  configureCardArt,
  resetCardArtRuntime,
  cardArtState,
  parseCardArtSettings,
  pickArt,
  artCss,
  saveCustomCardArt,
  removeCustomCardArt,
  removeBuiltinCardArt,
  restoreBuiltinCardArt,
  getCardArtFile,
  MAX_CARD_ART_BYTES,
} from '../src/card-art.mjs';

const logger = { debug() {}, info() {}, warn() {}, error() {}, child() { return this; } };
const PNG_BYTES = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAusB9Wl2nXsAAAAASUVORK5CYII=', 'base64');
const PNG_URL = `data:image/png;base64,${PNG_BYTES.toString('base64')}`;

function tmpData() {
  return fs.mkdtempSync(path.join(os.tmpdir(), 'yc-card-art-'));
}

function config(mode = 'random', selectedId = '', disabledBuiltin = []) {
  return { cardArt: { mode, selectedId, disabledBuiltin } };
}

test('内置背景索引、默认随机和设置校验', () => {
  const dataDir = tmpData();
  const cfg = config();
  configureCardArt({ dataDir, config: cfg });
  const state = cardArtState();
  assert.equal(state.builtin.length, 64);
  assert.equal(state.mode, 'random');
  const first = state.builtin[0];
  assert.match(first.id, /^builtin:/);
  assert.match(first.url, /^\/api\/card-art\/image\/builtin\//);

  const parsed = parseCardArtSettings({ mode: 'fixed', selectedId: first.id, disabledBuiltin: [state.builtin[1].name] });
  assert.equal(parsed.mode, 'fixed');
  assert.equal(parsed.selectedId, first.id);
  assert.deepEqual(parsed.disabledBuiltin, [state.builtin[1].name]);

  assert.throws(() => parseCardArtSettings({ mode: 'fixed' }), /要先选一张图/);
  assert.throws(() => parseCardArtSettings({ mode: 'random', disabledBuiltin: ['不存在的背景'] }), /没有这张内置背景/);
  assert.throws(() => parseCardArtSettings({ mode: 'other' }), /只能是 random 或 fixed/);
  assert.throws(() => parseCardArtSettings({ mode: 'fixed', selectedId: first.id, disabledBuiltin: [first.name] }), /已被停用/);
});

test('固定模式、停用内置和随机池', () => {
  const dataDir = tmpData();
  const cfg = config();
  configureCardArt({ dataDir, config: cfg });
  const names = cardArtState().builtin.map((art) => art.name);
  const keep = names[0];
  const disabledBuiltin = names.slice(1);
  const settings = parseCardArtSettings({ mode: 'fixed', selectedId: `builtin:${keep}`, disabledBuiltin });
  assert.equal(settings.selectedId, `builtin:${keep}`);
  cfg.cardArt = settings;
  const picked = pickArt();
  assert.equal(picked.name, keep);
  assert.match(artCss(picked), /background-image:url\("file:\/\//);
  // 全部停用时固定选择会被拒绝；随机模式则自然没有可选池。
  assert.throws(() => parseCardArtSettings({ mode: 'fixed', selectedId: `builtin:${keep}`, disabledBuiltin: names }), /已被停用/);
});

test('自定义背景上传、校验、固定和删除', () => {
  const dataDir = tmpData();
  const cfg = config();
  configureCardArt({ dataDir, config: cfg });
  const uploaded = saveCustomCardArt({ name: '我的背景.png', dataUrl: PNG_URL });
  assert.match(uploaded.id, /^custom:c_/);
  assert.equal(uploaded.name, '我的背景');
  assert.equal(uploaded.bytes, PNG_BYTES.length);
  let state = cardArtState();
  assert.equal(state.custom.length, 1);
  assert.equal(state.custom[0].id, uploaded.id);
  const file = getCardArtFile('custom', uploaded.id.slice('custom:'.length));
  assert.equal(file.mime, 'image/png');
  assert.equal(fs.readFileSync(file.filePath).length, PNG_BYTES.length);

  cfg.cardArt = parseCardArtSettings({ mode: 'fixed', selectedId: uploaded.id, disabledBuiltin: [] });
  const picked = pickArt();
  assert.equal(picked.id, uploaded.id);
  assert.match(artCss(picked), /background-image:url\("file:\/\//);

  assert.throws(() => saveCustomCardArt({ name: '坏的', dataUrl: 'data:image/png;base64,AAAA' }), /不是有效/);
  assert.throws(() => saveCustomCardArt({ name: '格式不符', dataUrl: `data:image/jpeg;base64,${PNG_BYTES.toString('base64')}` }), /不一致/);
  const tooBig = Buffer.concat([PNG_BYTES, Buffer.alloc(MAX_CARD_ART_BYTES + 1 - PNG_BYTES.length)]);
  assert.throws(() => saveCustomCardArt({ name: '太大.png', dataUrl: `data:image/png;base64,${tooBig.toString('base64')}` }), /最大 8 MB/);

  const removed = removeCustomCardArt(uploaded.id);
  assert.equal(removed.id, uploaded.id);
  state = cardArtState();
  assert.equal(state.custom.length, 0);
  assert.equal(getCardArtFile('custom', uploaded.id.slice('custom:'.length)), null);
  assert.throws(() => removeCustomCardArt(uploaded.id), /不存在/);
  resetCardArtRuntime();
});

test('内置背景删除、持久化、与自定义共存和恢复', () => {
  const dataDir = tmpData();
  const cfg = config();
  configureCardArt({ dataDir, config: cfg });
  const before = cardArtState();
  const first = before.builtin[0];
  const second = before.builtin[1];

  cfg.cardArt = parseCardArtSettings({ mode: 'fixed', selectedId: first.id, disabledBuiltin: [second.name] });
  const removed = removeBuiltinCardArt(first.id);
  assert.equal(removed.id, first.id);
  assert.equal(removed.kind, 'builtin');

  let state = cardArtState();
  assert.equal(state.builtin.length, 63);
  assert.deepEqual(state.deletedBuiltin, [first.name]);
  assert.equal(state.selectedId, '');
  assert.equal(state.mode, 'random');
  assert.equal(getCardArtFile('builtin', first.name), null);
  assert.throws(() => parseCardArtSettings({ mode: 'fixed', selectedId: first.id }), /选中的背景不存在/);
  // 已删除的内置不再被视为“停用”，也不会让旧设置保存失败。
  assert.deepEqual(parseCardArtSettings({ mode: 'random', disabledBuiltin: [first.name] }).disabledBuiltin, []);
  assert.throws(() => removeBuiltinCardArt(first.id), /已经删除/);
  assert.throws(() => removeBuiltinCardArt('builtin:不存在的背景'), /不存在/);

  const metaPath = path.join(dataDir, 'card-art', 'index.json');
  let meta = JSON.parse(fs.readFileSync(metaPath, 'utf8'));
  assert.equal(meta.version, 2);
  assert.deepEqual(meta.deletedBuiltin, [first.name]);

  // 删除自定义或上传自定义时，不能把内置删除记录覆盖掉。
  const uploaded = saveCustomCardArt({ name: '共存测试.png', dataUrl: PNG_URL });
  state = cardArtState();
  assert.equal(state.builtin.length, 63);
  assert.deepEqual(state.deletedBuiltin, [first.name]);
  assert.equal(state.custom.length, 1);
  removeCustomCardArt(uploaded.id);
  meta = JSON.parse(fs.readFileSync(metaPath, 'utf8'));
  assert.deepEqual(meta.deletedBuiltin, [first.name]);

  configureCardArt({ dataDir, config: config() });
  assert.equal(cardArtState().builtin.length, 63);
  assert.deepEqual(restoreBuiltinCardArt(first.id), [first.name]);
  state = cardArtState();
  assert.equal(state.builtin.length, 64);
  assert.deepEqual(state.deletedBuiltin, []);
  assert.ok(getCardArtFile('builtin', first.name));
  assert.throws(() => restoreBuiltinCardArt(first.id), /没有被删除/);

  removeBuiltinCardArt(first.id);
  removeBuiltinCardArt(second.id);
  assert.equal(cardArtState().builtin.length, 62);
  assert.deepEqual(new Set(restoreBuiltinCardArt()), new Set([first.name, second.name]));
  assert.equal(cardArtState().builtin.length, 64);
  assert.deepEqual(restoreBuiltinCardArt(), []);
  resetCardArtRuntime();
});

test('控制台背景 API：读取、固定、上传、图片和删除', async () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'yc-app-card-art-'));
  const configPath = path.join(tmp, 'config.json');
  fs.writeFileSync(configPath, JSON.stringify({ server: { host: '127.0.0.1', port: 0 }, access: { allowAll: true } }));
  const app = await createApp({ configPath, dataDir: path.join(tmp, 'data'), adminToken: 'unit-token', logger });
  const base = `http://127.0.0.1:${app.port}`;
  try {
    const login = await fetch(`${base}/api/login`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ token: 'unit-token' }) });
    const cookie = login.headers.get('set-cookie').split(';')[0];
    const call = async (url, opts = {}) => {
      const res = await fetch(base + url, { ...opts, headers: { ...(opts.body ? { 'Content-Type': 'application/json' } : {}), cookie, ...(opts.headers || {}) } });
      const text = await res.text();
      let body = text;
      try { body = JSON.parse(text); } catch {}
      return { status: res.status, body, headers: res.headers };
    };
    const state = await call('/api/state');
    assert.equal(state.status, 200);
    assert.equal(state.body.cardArt.builtin.length, 64);
    assert.equal(state.body.cardArt.mode, 'random');
    assert.equal((await fetch(`${base}/api/card-art/image/builtin/${encodeURIComponent(state.body.cardArt.builtin[0].name)}`)).status, 401);

    const first = state.body.cardArt.builtin[0];
    const image = await call(first.url);
    assert.equal(image.status, 200);
    assert.match(image.headers.get('content-type'), /image\/jpeg/);
    const fixed = await call('/api/card-art/config', { method: 'POST', body: JSON.stringify({ mode: 'fixed', selectedId: first.id, disabledBuiltin: [] }) });
    assert.equal(fixed.status, 200);
    assert.equal(fixed.body.cardArt.mode, 'fixed');
    assert.equal(fixed.body.cardArt.selectedId, first.id);
    assert.equal((await call('/api/card-art/config', { method: 'POST', body: JSON.stringify({ mode: 'fixed' }) })).status, 400);

    const up = await call('/api/card-art/upload', { method: 'POST', body: JSON.stringify({ name: '测试图.png', dataUrl: PNG_URL }) });
    assert.equal(up.status, 200);
    assert.equal(up.body.cardArt.custom.length, 1);
    const uploadedId = up.body.uploaded.id;
    const customImg = await call(`/api/card-art/image/custom/${encodeURIComponent(uploadedId.slice('custom:'.length))}`);
    assert.equal(customImg.status, 200);
    assert.match(customImg.headers.get('content-type'), /image\/png/);
    const fixedCustom = await call('/api/card-art/config', { method: 'POST', body: JSON.stringify({ mode: 'fixed', selectedId: uploadedId, disabledBuiltin: [] }) });
    assert.equal(fixedCustom.status, 200);
    assert.equal(fixedCustom.body.cardArt.selectedId, uploadedId);
    const removed = await call('/api/card-art/remove', { method: 'POST', body: JSON.stringify({ id: uploadedId }) });
    assert.equal(removed.status, 200);
    assert.equal(removed.body.cardArt.custom.length, 0);
    assert.equal(removed.body.cardArt.mode, 'random');
    assert.equal(removed.body.cardArt.selectedId, '');

    const [firstBuiltin, secondBuiltin] = state.body.cardArt.builtin;
    const fixedWithDisabled = await call('/api/card-art/config', {
      method: 'POST',
      body: JSON.stringify({ mode: 'fixed', selectedId: firstBuiltin.id, disabledBuiltin: [secondBuiltin.name] }),
    });
    assert.equal(fixedWithDisabled.status, 200);
    assert.deepEqual(fixedWithDisabled.body.cardArt.disabledBuiltin, [secondBuiltin.name]);
    const removeSecond = await call('/api/card-art/remove', { method: 'POST', body: JSON.stringify({ id: secondBuiltin.id }) });
    assert.equal(removeSecond.status, 200);
    assert.equal(removeSecond.body.removed.kind, 'builtin');
    assert.equal(removeSecond.body.cardArt.builtin.length, 63);
    assert.deepEqual(removeSecond.body.cardArt.deletedBuiltin, [secondBuiltin.name]);
    assert.deepEqual(removeSecond.body.cardArt.disabledBuiltin, []);
    assert.equal((await call(secondBuiltin.url)).status, 404);
    const savedConfig = JSON.parse(fs.readFileSync(configPath, 'utf8'));
    assert.deepEqual(savedConfig.cardArt.disabledBuiltin, []);

    const restore = await call('/api/card-art/restore', { method: 'POST', body: JSON.stringify({}) });
    assert.equal(restore.status, 200);
    assert.deepEqual(restore.body.restored, [secondBuiltin.name]);
    assert.equal(restore.body.cardArt.builtin.length, 64);
    assert.deepEqual(restore.body.cardArt.deletedBuiltin, []);
    assert.equal((await call(secondBuiltin.url)).status, 200);

    const fixFirst = await call('/api/card-art/config', { method: 'POST', body: JSON.stringify({ mode: 'fixed', selectedId: firstBuiltin.id, disabledBuiltin: [] }) });
    assert.equal(fixFirst.status, 200);
    const removeSelected = await call('/api/card-art/remove', { method: 'POST', body: JSON.stringify({ id: firstBuiltin.id }) });
    assert.equal(removeSelected.status, 200);
    assert.equal(removeSelected.body.cardArt.mode, 'random');
    assert.equal(removeSelected.body.cardArt.selectedId, '');
    assert.equal(removeSelected.body.cardArt.builtin.length, 63);
  } finally {
    await app.close();
  }
});
