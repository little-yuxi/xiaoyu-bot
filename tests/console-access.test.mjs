import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createApp } from '../src/app.mjs';
import { resolveConfiguredHost } from '../src/dsh-plugin.mjs';

const logger = { debug() {}, info() {}, warn() {}, error() {}, child() { return this; } };

async function boot({ env = process.env } = {}) {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'yc-console-access-'));
  const configPath = path.join(tmp, 'config.json');
  fs.writeFileSync(configPath, JSON.stringify({
    server: { host: '127.0.0.1', port: 0 },
    access: { allowAll: true, allowPrivate: true, allowedUsers: [], allowedGroups: [] },
  }));
  const dataDir = path.join(tmp, 'data');
  const pluginsDir = path.join(tmp, 'plugins');
  fs.mkdirSync(dataDir, { recursive: true });
  fs.mkdirSync(pluginsDir, { recursive: true });
  const app = await createApp({
    configPath,
    dataDir,
    pluginsDir,
    adminToken: 'unit-token',
    logger,
    env,
    autoCommonPack: false,
  });
  const base = `http://127.0.0.1:${app.port}`;
  const login = await fetch(`${base}/api/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ token: 'unit-token' }),
  });
  assert.equal(login.status, 200);
  const cookie = login.headers.get('set-cookie').split(';')[0];
  const request = async (url, opts = {}) => {
    const res = await fetch(base + url, {
      ...opts,
      headers: {
        ...(opts.body ? { 'Content-Type': 'application/json' } : {}),
        cookie,
        ...(opts.headers || {}),
      },
    });
    const text = await res.text();
    let body = text;
    try { body = JSON.parse(text); } catch {}
    return { status: res.status, body, headers: res.headers };
  };
  return { app, base, request, configPath, tmp };
}

async function waitHost(request, expected, timeoutMs = 6000) {
  const deadline = Date.now() + timeoutMs;
  let last = null;
  while (Date.now() < deadline) {
    try {
      const res = await request('/api/console/access');
      last = res.body;
      if (res.status === 200 && res.body?.host === expected) return res.body;
    } catch {
      // 重绑定的一瞬间连接可能被断开，等一下再查。
    }
    await new Promise((resolve) => setTimeout(resolve, 60));
  }
  throw new Error(`等待监听地址变成 ${expected} 超时，最后状态：${JSON.stringify(last)}`);
}

test('控制台手机访问开关可以实时切换监听地址并保留端口', async () => {
  const { app, request, configPath } = await boot();
  try {
    let res = await request('/api/meta');
    assert.equal(res.status, 200);
    assert.equal(res.body.capabilities.consoleAccess, true);
    assert.equal(res.body.endpoints.consoleAccess, '/api/console/access');

    res = await request('/api/console/access');
    assert.equal(res.status, 200);
    assert.equal(res.body.ok, true);
    assert.equal(res.body.host, '127.0.0.1');
    assert.equal(res.body.mobileAccess, false);
    assert.equal(res.body.canToggle, true);
    assert.equal(res.body.lockedBy, null);
    assert.ok(Array.isArray(res.body.lanUrls));
    assert.equal(res.body.port, app.port);

    res = await request('/api/console/access', {
      method: 'POST',
      body: JSON.stringify({ enabled: true }),
    });
    assert.equal(res.status, 200);
    assert.equal(res.body.rebinding, true);
    assert.equal(res.body.previousHost, '127.0.0.1');
    assert.equal(res.body.targetHost, '0.0.0.0');
    assert.equal(res.body.host, '127.0.0.1');
    assert.equal(res.body.mobileAccess, false);
    let settled = await waitHost(request, '0.0.0.0');
    assert.equal(settled.port, app.port);
    assert.equal(settled.mobileAccess, true);
    assert.equal(JSON.parse(fs.readFileSync(configPath, 'utf8')).server.host, '0.0.0.0');
    // 绑到 0.0.0.0 之后，本机用 127.0.0.1 仍然能打开（电脑自己用的地址不变）。
    assert.equal((await request('/healthz')).status, 200);

    res = await request('/api/console/access', {
      method: 'POST',
      body: JSON.stringify({ enabled: false }),
    });
    assert.equal(res.status, 200);
    assert.equal(res.body.previousHost, '0.0.0.0');
    assert.equal(res.body.targetHost, '127.0.0.1');
    assert.equal(res.body.host, '0.0.0.0');
    assert.equal(res.body.mobileAccess, true);
    await waitHost(request, '127.0.0.1');
    assert.equal(JSON.parse(fs.readFileSync(configPath, 'utf8')).server.host, '127.0.0.1');

    res = await request('/api/console/access', {
      method: 'POST',
      body: JSON.stringify({ enabled: 'yes' }),
    });
    assert.equal(res.status, 400);
    res = await request('/api/console/access', {
      method: 'POST',
      body: JSON.stringify({ enabled: true }),
      headers: { Origin: 'https://evil.example' },
    });
    assert.equal(res.status, 403);
  } finally {
    await app.close();
  }
});

test('用环境变量固定监听地址时，控制台不能切换', async () => {
  const { app, request } = await boot({ env: { ...process.env, XIAOYU_BOT_HOST: '127.0.0.1' } });
  try {
    let res = await request('/api/console/access');
    assert.equal(res.status, 200);
    assert.equal(res.body.canToggle, false);
    assert.equal(res.body.lockedBy, 'env');
    res = await request('/api/console/access', {
      method: 'POST',
      body: JSON.stringify({ enabled: true }),
    });
    assert.equal(res.status, 409);
    assert.match(res.body.error, /监听地址由启动参数或环境变量固定/);
  } finally {
    await app.close();
  }
});

test('DSH 插件只在显式配置时把 host 传给子进程', () => {
  assert.equal(resolveConfiguredHost({}, { XIAOYU_BOT_HOST: '0.0.0.0' }), '0.0.0.0');
  assert.equal(resolveConfiguredHost({ host: '127.0.0.1' }, { XIAOYU_BOT_HOST: '0.0.0.0' }), '127.0.0.1');
  assert.equal(resolveConfiguredHost({ host: '  ' }, { MIYOUCABIN_HOST: '10.0.0.2' }), '10.0.0.2');
  assert.equal(resolveConfiguredHost({}, {}), '');
});
