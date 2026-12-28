import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createApp } from '../src/app.mjs';
import { attachLogBuffer, createLogBuffer } from '../src/logger.mjs';

const logger = { debug() {}, info() {}, warn() {}, error() {}, child() { return this; } };

async function boot(extraConfig = {}) {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'yc-console-health-'));
  const configPath = path.join(tmp, 'config.json');
  fs.writeFileSync(configPath, JSON.stringify({
    server: { host: '127.0.0.1', port: 0 },
    access: { allowAll: true, allowPrivate: true, allowedUsers: [], allowedGroups: [] },
    ...extraConfig,
  }));
  const dataDir = path.join(tmp, 'data');
  const app = await createApp({ configPath, dataDir, adminToken: 'unit-token', logger });
  const base = `http://127.0.0.1:${app.port}`;
  const login = await fetch(`${base}/api/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ token: 'unit-token' }),
  });
  const cookie = login.headers.get('set-cookie').split(';')[0];
  const call = async (url, opts = {}) => {
    const res = await fetch(base + url, {
      ...opts,
      headers: { ...(opts.body ? { 'Content-Type': 'application/json' } : {}), cookie, ...(opts.headers || {}) },
    });
    const text = await res.text();
    let body = text;
    try { body = JSON.parse(text); } catch {}
    return { status: res.status, body };
  };
  return { app, base, cookie, call };
}

test('createLogBuffer 只保留最近 N 条，支持级别筛选和增量序号', () => {
  const buffer = createLogBuffer({ capacity: 3 });
  buffer.push('debug', 'd1', 1000);
  buffer.push('info', 'i1', 2000);
  buffer.push('warn', 'w1', 3000);
  buffer.push('error', 'e1', 4000);

  const all = buffer.list({ since: 0, level: '', limit: 10 });
  assert.deepEqual(all.entries.map((entry) => entry.message), ['i1', 'w1', 'e1']);
  assert.equal(all.total, 3);
  assert.equal(all.capacity, 3);
  assert.equal(all.lastSeq, 4);
  assert.equal(all.entries.find((entry) => entry.message === 'e1').level, 'error');
  assert.equal(all.entries.find((entry) => entry.message === 'e1').time, new Date(4000).toISOString());

  assert.deepEqual(buffer.list({ level: 'warn' }).entries.map((entry) => entry.message), ['w1', 'e1']);
  assert.deepEqual(buffer.list({ level: 'error' }).entries.map((entry) => entry.message), ['e1']);
  assert.deepEqual(buffer.list({ level: 'debug' }).entries.map((entry) => entry.message), ['i1', 'w1', 'e1']);
  assert.deepEqual(buffer.list({ level: 'nope' }).entries.map((entry) => entry.message), ['i1', 'w1', 'e1']);

  assert.deepEqual(buffer.list({ since: 2 }).entries.map((entry) => entry.message), ['w1', 'e1']);
  assert.equal(buffer.list({ since: 4 }).entries.length, 0);
  assert.deepEqual(buffer.list({ limit: 1 }).entries.map((entry) => entry.message), ['e1']);
});

test('attachLogBuffer 记录所有级别，子记录器带上前缀并透传原 logger', () => {
  const buffer = createLogBuffer();
  const calls = [];
  const base = {
    debug: (...args) => calls.push(['debug', ...args]),
    info: (...args) => calls.push(['info', ...args]),
    warn: (...args) => calls.push(['warn', ...args]),
    error: (...args) => calls.push(['error', ...args]),
    child() { return base; },
  };
  const log = attachLogBuffer(base, buffer);
  log.debug('调试 %s', '消息');
  log.child('asset').info('子日志');
  log.error(new Error('炸了'));

  const entries = buffer.list({ limit: 10 }).entries;
  assert.equal(entries.length, 3);
  assert.equal(entries[0].level, 'debug');
  assert.equal(entries[0].message, '调试 消息');
  assert.equal(entries[1].message, '[asset] 子日志');
  assert.equal(entries[2].level, 'error');
  assert.match(entries[2].message, /炸了/);
  assert.equal(calls.length, 3);
  assert.deepEqual(calls[0], ['debug', '调试 %s', '消息']);
});

test('/api/state 带运行健康数据，/api/logs 需要登录并支持级别筛选与增量拉取', async () => {
  const { app, base, call } = await boot();
  try {
    assert.equal((await fetch(`${base}/api/logs`)).status, 401);

    const state = await call('/api/state');
    assert.equal(state.status, 200);
    const health = state.body.health;
    assert.ok(health.startedAt);
    assert.ok(Number.isFinite(health.uptime));
    assert.ok(health.memory.rss > 0);
    assert.equal(health.messages.received, 0);
    assert.equal(health.messages.failed, 0);
    assert.match(health.messages.date, /^\d{4}-\d{2}-\d{2}$/);

    const logs = await call('/api/logs');
    assert.equal(logs.status, 200);
    assert.ok(logs.body.entries.length > 0);
    assert.match(logs.body.entries.map((entry) => entry.message).join('\n'), /小鱼机器人已启动/);
    assert.ok(logs.body.entries.every((entry) => entry.seq > 0 && entry.time && entry.level && typeof entry.message === 'string'));

    const after = await call(`/api/logs?since=${logs.body.lastSeq}`);
    assert.equal(after.body.entries.length, 0);

    app.logBuffer.push('error', '示例错误');
    app.logBuffer.push('debug', '示例调试');
    const errors = await call('/api/logs?level=error&since=0');
    assert.deepEqual(errors.body.entries.map((entry) => entry.message), ['示例错误']);
    const everything = await call('/api/logs?level=debug&since=0');
    assert.ok(everything.body.entries.some((entry) => entry.message === '示例调试'));
    const limited = await call('/api/logs?level=debug&since=0&limit=1');
    assert.equal(limited.body.entries.length, 1);
    assert.equal(limited.body.entries[0].message, '示例调试');
  } finally {
    await app.close();
  }
});

test('消息计数统计收到、处理失败与未授权拒绝', async () => {
  const { app, call } = await boot();
  try {
    const res = await call('/api/dev/mock-message', { method: 'POST', body: JSON.stringify({ text: '~help' }) });
    assert.equal(res.status, 200);

    const originalDispatch = app.manager.dispatchIncoming.bind(app.manager);
    app.manager.dispatchIncoming = async () => { throw new Error('boom'); };
    await assert.rejects(
      app.handleIncoming({ platform: 'mock', kind: 'message', userId: 'demo', groupId: null, text: 'x' }),
      /boom/,
    );
    app.manager.dispatchIncoming = originalDispatch;

    const state = await call('/api/state');
    assert.equal(state.body.health.messages.received, 2);
    assert.equal(state.body.health.messages.failed, 1);
  } finally {
    await app.close();
  }
});

test('未授权消息计为已拒绝且不算失败', async () => {
  const { app, call } = await boot({ access: { allowAll: false, allowPrivate: false, allowedUsers: [], allowedGroups: [] } });
  try {
    const result = await app.handleIncoming({ platform: 'onebot', kind: 'message', userId: 'stranger', groupId: null, text: 'hi' });
    assert.equal(result.denied, true);
    const state = await call('/api/state');
    assert.equal(state.body.health.messages.received, 1);
    assert.equal(state.body.health.messages.denied, 1);
    assert.equal(state.body.health.messages.failed, 0);
  } finally {
    await app.close();
  }
});

test('控制台前端包含日志页签、筛选控件与运行健康元素', () => {
  const html = fs.readFileSync(new URL('../src/web/console.html', import.meta.url), 'utf8');
  const js = fs.readFileSync(new URL('../src/web/console.js', import.meta.url), 'utf8');
  const css = fs.readFileSync(new URL('../src/web/console.css', import.meta.url), 'utf8');
  assert.match(html, /data-tab="logs"/);
  assert.match(html, /id="view-logs"/);
  assert.match(html, /id="logList"/);
  assert.match(html, /id="logLevel"/);
  assert.match(html, /id="logPauseBtn"/);
  assert.match(html, /id="logClearBtn"/);
  assert.match(html, /id="healthBanner"/);
  assert.match(html, /id="healthGrid"/);
  assert.match(js, /function renderHealth\(\)/);
  assert.match(js, /function fetchLogs\(/);
  assert.match(js, /\/api\/logs\?/);
  assert.match(js, /activeTab === 'logs'/);
  assert.match(css, /\.log-list \{/);
  assert.match(css, /\.health-banner \{/);
});
