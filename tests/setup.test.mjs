import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createApp } from '../src/app.mjs';

const logger = { debug() {}, info() {}, warn() {}, error() {}, child() { return this; } };

async function bootSetup(env = {}) {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'yc-setup-'));
  const configPath = path.join(tmp, 'config.json');
  const dataDir = path.join(tmp, 'data');
  fs.writeFileSync(configPath, JSON.stringify({
    server: { host: '127.0.0.1', port: 0 },
    access: { allowAll: true, allowPrivate: true, allowedUsers: [], allowedGroups: [] },
  }));
  const app = await createApp({ configPath, dataDir, env, logger });
  const base = `http://127.0.0.1:${app.port}`;
  return { tmp, configPath, dataDir, app, base };
}

function postJson(url, body, headers = {}) {
  return fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...headers },
    body: JSON.stringify(body),
  });
}

test('首次启动不生成随机口令；首次设置管理员口令后自动登录，重启后保留', async () => {
  const first = await bootSetup();
  try {
    const tokenFile = path.join(first.dataDir, 'admin-token');
    assert.equal(fs.existsSync(tokenFile), false);

    let res = await fetch(`${first.base}/api/state`);
    let body = await res.json();
    assert.equal(res.status, 401);
    assert.equal(body.setupRequired, true);
    assert.equal(body.setupAllowed, true);

    res = await postJson(`${first.base}/api/login`, { token: '' });
    assert.equal(res.status, 409);
    assert.equal(res.headers.get('set-cookie'), null);

    res = await postJson(`${first.base}/api/setup`, { token: 'new-admin-token' }, { Origin: 'http://evil.example' });
    assert.equal(res.status, 403);
    res = await postJson(`${first.base}/api/setup`, { token: 'new-admin-token' }, { 'X-Forwarded-For': '203.0.113.9' });
    assert.equal(res.status, 403);

    res = await postJson(`${first.base}/api/setup`, { token: 'short' });
    assert.equal(res.status, 400);
    res = await postJson(`${first.base}/api/setup`, { token: ' both-ends ' });
    assert.equal(res.status, 400);
    assert.equal(fs.existsSync(tokenFile), false);

    res = await postJson(`${first.base}/api/setup`, { token: 'new-admin-token' });
    assert.equal(res.status, 200);
    const cookie = res.headers.get('set-cookie').split(';')[0];
    assert.equal(fs.statSync(tokenFile).mode & 0o777, 0o600);
    assert.equal(fs.readFileSync(tokenFile, 'utf8').trim(), 'new-admin-token');

    res = await fetch(`${first.base}/api/state`, { headers: { cookie } });
    body = await res.json();
    assert.equal(res.status, 200);
    assert.equal(body.auth.tokenSource, 'file');

    res = await postJson(`${first.base}/api/setup`, { token: 'another-token-123' });
    assert.equal(res.status, 409);

    await first.app.close();
    const restarted = await createApp({
      configPath: first.configPath,
      dataDir: first.dataDir,
      env: {},
      logger,
    });
    try {
      res = await postJson(`http://127.0.0.1:${restarted.port}/api/login`, { token: 'new-admin-token' });
      assert.equal(res.status, 200);
    } finally {
      await restarted.close();
    }
  } finally {
    await first.app.close().catch(() => {});
    fs.rmSync(first.tmp, { recursive: true, force: true });
  }
});

test('代理转发的首次设置请求被拒绝，setupAllowed=false', async () => {
  const { app, base, tmp } = await bootSetup();
  try {
    const res = await fetch(`${base}/api/state`, { headers: { 'X-Forwarded-For': '203.0.113.9' } });
    const body = await res.json();
    assert.equal(res.status, 401);
    assert.equal(body.setupRequired, true);
    assert.equal(body.setupAllowed, false);
  } finally {
    await app.close();
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

test('环境变量初始口令不触发首次设置', async () => {
  const { app, base, tmp } = await bootSetup({ XIAOYU_BOT_ADMIN_TOKEN: 'env-token-123' });
  try {
    let res = await fetch(`${base}/api/state`);
    let body = await res.json();
    assert.equal(res.status, 401);
    assert.equal(body.setupRequired, undefined);
    res = await postJson(`${base}/api/setup`, { token: 'new-admin-token' });
    assert.equal(res.status, 409);
    res = await postJson(`${base}/api/login`, { token: 'env-token-123' });
    assert.equal(res.status, 200);
  } finally {
    await app.close();
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

test('控制台包含首次设置口令所需的页面元素和请求逻辑', () => {
  const html = fs.readFileSync(new URL('../src/web/console.html', import.meta.url), 'utf8');
  const script = fs.readFileSync(new URL('../src/web/console.js', import.meta.url), 'utf8');
  assert.match(html, /id="tokenConfirmInput"/);
  assert.match(html, /id="loginSubmitBtn"/);
  assert.match(html, /id="loginFineprint"/);
  assert.match(script, /function showSetup\(/);
  assert.match(script, /\/api\/setup/);
  assert.match(script, /setupRequired/);
});
