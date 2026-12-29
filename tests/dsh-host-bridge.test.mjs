import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createApp } from '../src/app.mjs';
import {
  apply,
  createHostRpcHandler,
  ensureHostToken,
  HOST_RPC_CHANNEL,
} from '../src/dsh-plugin.mjs';

const logger = { debug() {}, info() {}, warn() {}, error() {}, child() { return this; } };
const HOST_HEADER = 'x-xiaoyu-host-token';
const HOST_TOKEN = 'host-secret-token';
const PNG_1X1 = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/p9sAAAAASUVORK5CYII=';

async function bootHost(env = {}) {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'yc-dsh-host-'));
  const configPath = path.join(tmp, 'config.json');
  const dataDir = path.join(tmp, 'data');
  fs.writeFileSync(configPath, JSON.stringify({
    server: { host: '127.0.0.1', port: 0 },
    access: { allowAll: true, allowPrivate: true, allowedUsers: [], allowedGroups: [] },
  }));
  const app = await createApp({
    configPath,
    dataDir,
    env: { XIAOYU_BOT_HOST_TOKEN: HOST_TOKEN, ...env },
    logger,
  });
  return { tmp, app, base: `http://127.0.0.1:${app.port}`, dataDir, configPath };
}

async function hostCall(base, pathname, { token = HOST_TOKEN, method = 'GET', body } = {}) {
  const headers = {};
  if (token) headers[HOST_HEADER] = token;
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  const res = await fetch(`${base}${pathname}`, {
    method,
    headers,
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  let data = null;
  try { data = await res.json(); } catch {}
  return { res, data };
}

test('DSH host 路由需要 host token，state 不暴露图片 URL 和口令', async () => {
  const { tmp, app, base } = await bootHost();
  try {
    assert.equal((await fetch(`${base}/api/host/state`)).status, 403);
    assert.equal((await hostCall(base, '/api/host/state', { token: 'wrong-token' })).res.status, 403);

    const { res, data } = await hostCall(base, '/api/host/state');
    assert.equal(res.status, 200);
    assert.equal(data.ok, true);
    const state = data.state;
    assert.equal(typeof state.version, 'string');
    assert.ok(state.brand && state.brand.name);
    assert.ok(state.theme && state.theme.accent);
    assert.ok(Array.isArray(state.command.prefixes));
    assert.ok(state.defaults && state.defaults.brand && state.defaults.theme);
    assert.ok(Array.isArray(state.defaults.prefixes));
    assert.ok(Array.isArray(state.cardArt.builtin) && state.cardArt.builtin.length > 0);
    assert.equal(state.cardArt.builtin.some((item) => 'url' in item), false);
    assert.equal(Object.hasOwn(state, 'adminToken'), false);
    assert.equal(JSON.stringify(state).includes('adminToken'), false);
  } finally {
    await app.close();
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

test('DSH host 可写入品牌、主题、前缀与 mockChat 设置', async () => {
  const { tmp, app, base, configPath } = await bootHost();
  try {
    const { res, data } = await hostCall(base, '/api/host/settings', {
      method: 'POST',
      body: {
        brand: { name: '星辰小鱼', englishName: 'Star', tagline: '看看星星', footer: '页脚' },
        theme: { accent: '#123456', radius: 22 },
        command: { prefixes: ['~', '!'] },
        features: { mockChat: false },
      },
    });
    assert.equal(res.status, 200);
    assert.equal(data.state.brand.name, '星辰小鱼');
    assert.equal(data.state.brand.englishName, 'Star');
    assert.equal(data.state.theme.accent, '#123456');
    assert.equal(data.state.theme.radius, 22);
    assert.deepEqual(data.state.command.prefixes, ['~', '!']);
    assert.equal(data.state.features.mockChat, false);

    const persisted = JSON.parse(fs.readFileSync(configPath, 'utf8'));
    assert.equal(persisted.brand.name, '星辰小鱼');
    assert.equal(persisted.theme.accent, '#123456');
    assert.deepEqual(persisted.command.prefixes, ['~', '!']);
    assert.equal(persisted.features.mockChat, false);
  } finally {
    await app.close();
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

test('DSH host 可首次设置管理员口令，也能校验当前口令后修改', async () => {
  const first = await bootHost();
  try {
    let out = await hostCall(first.base, '/api/host/admin-token', {
      method: 'POST',
      body: { currentToken: '', newToken: 'first-pass-123' },
    });
    assert.equal(out.res.status, 200);
    assert.equal(out.data.changed, true);
    assert.equal(out.data.state.auth.tokenSource, 'file');
    const tokenFile = path.join(first.dataDir, 'admin-token');
    assert.equal(fs.readFileSync(tokenFile, 'utf8').trim(), 'first-pass-123');
    assert.equal(fs.statSync(tokenFile).mode & 0o777, 0o600);
    const login = await fetch(`${first.base}/api/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ token: 'first-pass-123' }),
    });
    assert.equal(login.status, 200);
  } finally {
    await first.app.close();
    fs.rmSync(first.tmp, { recursive: true, force: true });
  }

  const second = await bootHost({ XIAOYU_BOT_ADMIN_TOKEN: 'env-pass-1234' });
  try {
    let out = await hostCall(second.base, '/api/host/admin-token', {
      method: 'POST',
      body: { currentToken: 'wrong-a', newToken: 'next-pass-123' },
    });
    assert.equal(out.res.status, 400);
    out = await hostCall(second.base, '/api/host/admin-token', {
      method: 'POST',
      body: { currentToken: 'env-pass-1234', newToken: 'short' },
    });
    assert.equal(out.res.status, 400);
    out = await hostCall(second.base, '/api/host/admin-token', {
      method: 'POST',
      body: { currentToken: 'env-pass-1234', newToken: 'env-pass-1234' },
    });
    assert.equal(out.res.status, 400);
    out = await hostCall(second.base, '/api/host/admin-token', {
      method: 'POST',
      body: { currentToken: 'env-pass-1234', newToken: 'next-pass-123' },
    });
    assert.equal(out.res.status, 200);
    assert.equal(fs.readFileSync(path.join(second.dataDir, 'admin-token'), 'utf8').trim(), 'next-pass-123');
    const loginOld = await fetch(`${second.base}/api/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ token: 'env-pass-1234' }),
    });
    const loginNew = await fetch(`${second.base}/api/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ token: 'next-pass-123' }),
    });
    assert.equal(loginOld.status, 401);
    assert.equal(loginNew.status, 200);
  } finally {
    await second.app.close();
    fs.rmSync(second.tmp, { recursive: true, force: true });
  }
});

test('DSH host 可读取、配置、上传并删除卡片背景', async () => {
  const { tmp, app, base } = await bootHost();
  try {
    let out = await hostCall(base, '/api/host/state');
    const builtin = out.data.state.cardArt.builtin[0];
    assert.ok(builtin);

    out = await hostCall(base, `/api/host/card-art/image?id=${encodeURIComponent(builtin.id)}`);
    assert.equal(out.res.status, 200);
    assert.match(out.data.dataUrl, /^data:image\//);

    out = await hostCall(base, '/api/host/card-art/config', {
      method: 'POST',
      body: { mode: 'fixed', selectedId: builtin.id, disabledBuiltin: [] },
    });
    assert.equal(out.res.status, 200);
    assert.equal(out.data.state.cardArt.mode, 'fixed');
    assert.equal(out.data.state.cardArt.selectedId, builtin.id);

    out = await hostCall(base, '/api/host/card-art/upload', {
      method: 'POST',
      body: { name: '一颗小星星', dataUrl: PNG_1X1 },
    });
    assert.equal(out.res.status, 200);
    assert.equal(out.data.state.cardArt.custom.length, 1);
    const uploadedId = out.data.uploaded.id;
    assert.equal(Object.hasOwn(out.data.uploaded, 'url'), false);
    assert.equal(out.data.state.cardArt.custom.some((item) => 'url' in item), false);

    out = await hostCall(base, `/api/host/card-art/image?id=${encodeURIComponent(uploadedId)}`);
    assert.equal(out.data.dataUrl, PNG_1X1);

    out = await hostCall(base, '/api/host/card-art/config', {
      method: 'POST',
      body: { mode: 'fixed', selectedId: uploadedId, disabledBuiltin: [] },
    });
    assert.equal(out.data.state.cardArt.selectedId, uploadedId);

    out = await hostCall(base, '/api/host/card-art/remove', {
      method: 'POST',
      body: { id: uploadedId },
    });
    assert.equal(out.res.status, 200);
    assert.equal(out.data.state.cardArt.custom.length, 0);
    assert.equal(out.data.state.cardArt.selectedId, '');
    assert.equal(out.data.state.cardArt.mode, 'random');
  } finally {
    await app.close();
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

test('createHostRpcHandler 映射接口并携带 host token，错误按协议返回', async () => {
  const calls = [];
  const fetchImpl = async (url, init) => {
    calls.push({ url, init });
    return { ok: true, status: 200, json: async () => ({ ok: true, state: { version: '0.4.10' } }) };
  };
  const handle = createHostRpcHandler({
    baseUrl: 'http://127.0.0.1:8730/',
    getToken: async () => HOST_TOKEN,
    fetchImpl,
  });

  let result = await handle('state', {}, new AbortController().signal);
  assert.deepEqual(result, { ok: true, value: { ok: true, state: { version: '0.4.10' } } });
  assert.equal(calls[0].url, 'http://127.0.0.1:8730/api/host/state');
  assert.equal(calls[0].init.method, 'GET');
  assert.equal(calls[0].init.headers[HOST_HEADER], HOST_TOKEN);

  result = await handle('saveSettings', { command: { prefixes: ['~'] } }, new AbortController().signal);
  assert.equal(calls[1].url, 'http://127.0.0.1:8730/api/host/settings');
  assert.equal(calls[1].init.method, 'POST');
  assert.equal(calls[1].init.headers['content-type'], 'application/json');
  assert.equal(calls[1].init.body, JSON.stringify({ command: { prefixes: ['~'] } }));

  result = await handle('unknownEndpoint', {}, new AbortController().signal);
  assert.equal(result.ok, false);
  assert.equal(result.error.code, 'XIAOYU_RPC_UNKNOWN');

  const denied = createHostRpcHandler({
    baseUrl: 'http://127.0.0.1:8730',
    getToken: async () => HOST_TOKEN,
    fetchImpl: async () => ({ ok: false, status: 403, json: async () => ({ error: '宿主凭据无效' }) }),
  });
  result = await denied('state', {});
  assert.equal(result.ok, false);
  assert.equal(result.error.code, 'XIAOYU_HTTP_403');
  assert.equal(result.error.message, '宿主凭据无效');

  const failed = createHostRpcHandler({
    baseUrl: 'http://127.0.0.1:8730',
    getToken: async () => HOST_TOKEN,
    fetchImpl: async () => { throw new Error('bridge down'); },
  });
  result = await failed('state', {});
  assert.equal(result.ok, false);
  assert.equal(result.error.code, 'XIAOYU_BRIDGE_FAILED');
});

test('apply 注册 /xiaoyu-bot RPC 通道，ensureHostToken 持久化 600 权限', async () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'yc-dsh-apply-'));
  try {
    const dataDir = path.join(tmp, 'data');
    const token1 = ensureHostToken(dataDir);
    const token2 = ensureHostToken(dataDir);
    assert.equal(token1, token2);
    assert.match(token1, /^[0-9a-f]{64}$/);
    const tokenFile = path.join(dataDir, 'host-token');
    assert.equal(fs.readFileSync(tokenFile, 'utf8').trim(), token1);
    assert.equal(fs.statSync(tokenFile).mode & 0o777, 0o600);

    const registered = [];
    const cleanups = [];
    let missing = 0;
    const ctx = {
      on(event, callback) {
        if (event === 'dispose') cleanups.push(callback);
      },
      inject(services, callback) {
        callback({
          connection: {
            rpc: {
              handle(channel, handler, options) {
                registered.push({ channel, handler, options });
                return async () => {};
              },
            },
          },
          effect(execute) {
            const cleanup = execute();
            if (typeof cleanup === 'function') cleanups.push(cleanup);
          },
        });
      },
    };

    apply(ctx, {
      autoStart: false,
      dataDir,
      configPath: path.join(tmp, 'config.json'),
      host: '127.0.0.1',
      port: 8730,
    });
    assert.equal(registered.length, 1);
    assert.equal(registered[0].channel, HOST_RPC_CHANNEL);
    assert.equal(typeof registered[0].handler, 'function');
    assert.equal(registered[0].options.authority, 'loopback');
    assert.equal(fs.existsSync(path.join(tmp, 'config.json')), false);
    for (const cleanup of cleanups.reverse()) {
      await cleanup();
    }
    assert.equal(missing, 0);
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});
