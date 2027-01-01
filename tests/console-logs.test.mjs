import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createApp } from '../src/app.mjs';
import { attachLogBuffer, createLogBuffer } from '../src/logger.mjs';
import { createLogFileWriter, LOG_RETENTION_DAYS, logDayKey } from '../src/log-files.mjs';

const logger = { debug() {}, info() {}, warn() {}, error() {}, child() { return this; } };

test('日志按前缀归类为 bot/napcat/plugin/message，并可按来源筛选', () => {
  const buffer = createLogBuffer({ capacity: 20 });
  buffer.push('info', '普通启动日志', 1000);
  buffer.push('info', '未知前缀日志', 1001, { source: 'weird' });
  const base = { debug() {}, info() {}, warn() {}, error() {}, child() { return base; } };
  const log = attachLogBuffer(base, buffer);
  log.child('napcat').info('NapCat 已连接');
  log.child('plugin:xiaoyubot.miyou').warn('插件提示');
  log.child('message').info('消息摘要');

  const all = buffer.list({ limit: 50 });
  assert.deepEqual(all.entries.map((entry) => entry.source), ['bot', 'bot', 'napcat', 'plugin', 'message']);
  assert.equal(all.entries[0].sourceName, '');
  assert.equal(all.entries[3].sourceName, 'xiaoyubot.miyou');
  assert.deepEqual(buffer.list({ source: 'message' }).entries.map((entry) => entry.message), ['[message] 消息摘要']);
  assert.deepEqual(buffer.list({ source: 'plugin' }).entries.map((entry) => entry.message), ['[plugin:xiaoyubot.miyou] 插件提示']);
  assert.deepEqual(buffer.list({ source: 'napcat' }).entries.map((entry) => entry.message), ['[napcat] NapCat 已连接']);
  assert.equal(buffer.list({ source: 'bot' }).entries.length, 2);
  assert.equal(buffer.list({ source: 'nope' }).entries.length, 5, '未知来源等于不筛选');
});

test('日志文件按天写入 JSONL，只保留最近 7 天，并能读回最近的条目', () => {
  assert.equal(LOG_RETENTION_DAYS, 7);
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'yc-log-files-'));
  try {
    const now = Date.now();
    const dayOffset = (offset) => {
      const date = new Date(now);
      date.setDate(date.getDate() + offset);
      return logDayKey(date);
    };
    for (let offset = -8; offset <= 0; offset += 1) {
      const day = dayOffset(offset);
      fs.writeFileSync(path.join(dir, `${day}.jsonl`), `${JSON.stringify({ time: new Date(now).toISOString(), level: 'info', source: 'bot', message: `旧 ${day}` })}\n`);
    }
    fs.writeFileSync(path.join(dir, 'keep.txt'), 'not a log');
    const writer = createLogFileWriter({ dir, retentionDays: 7 });
    assert.deepEqual(fs.readdirSync(dir).filter((name) => name.endsWith('.jsonl')).sort(), [
      `${dayOffset(-6)}.jsonl`, `${dayOffset(-5)}.jsonl`, `${dayOffset(-4)}.jsonl`, `${dayOffset(-3)}.jsonl`,
      `${dayOffset(-2)}.jsonl`, `${dayOffset(-1)}.jsonl`, `${dayOffset(0)}.jsonl`,
    ].sort());
    assert.equal(fs.existsSync(path.join(dir, 'keep.txt')), true);

    writer.write({ time: new Date(now).toISOString(), level: 'warn', source: 'plugin', sourceName: 'xiaoyubot.pixiv', message: '插件写文件' });
    const day = logDayKey(now);
    const lines = fs.readFileSync(path.join(dir, `${day}.jsonl`), 'utf8').trim().split('\n');
    const written = JSON.parse(lines.at(-1));
    assert.equal(written.level, 'warn');
    assert.equal(written.source, 'plugin');
    assert.equal(written.sourceName, 'xiaoyubot.pixiv');
    assert.equal(written.message, '插件写文件');

    const recent = writer.readRecent({ limit: 3 });
    assert.equal(recent.length, 3);
    assert.equal(recent.at(-1).message, '插件写文件');
    assert.equal('seq' in recent.at(-1), false);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

async function boot({ dataDir, configPath, pluginsDir } = {}) {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'yc-console-logs-'));
  const resolvedConfigPath = configPath || path.join(tmp, 'config.json');
  if (!configPath) {
    fs.writeFileSync(resolvedConfigPath, JSON.stringify({
      server: { host: '127.0.0.1', port: 0 },
      access: { allowAll: false, allowPrivate: true, allowedUsers: [], allowedGroups: ['3003'], ownerUsers: ['1001'] },
      adapter: { type: 'mock' },
    }));
  }
  const resolvedDataDir = dataDir || path.join(tmp, 'data');
  const app = await createApp({
    configPath: resolvedConfigPath,
    dataDir: resolvedDataDir,
    adminToken: 'unit-token',
    logger,
    ...(pluginsDir ? { pluginsDir } : {}),
  });
  const base = `http://127.0.0.1:${app.port}`;
  const login = await fetch(`${base}/api/login`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ token: 'unit-token' }) });
  const cookie = login.headers.get('set-cookie').split(';')[0];
  const call = async (url, opts = {}) => {
    const res = await fetch(base + url, { ...opts, headers: { ...(opts.body ? { 'Content-Type': 'application/json' } : {}), cookie, ...(opts.headers || {}) } });
    const text = await res.text();
    let body = text;
    try { body = JSON.parse(text); } catch {}
    return { status: res.status, body };
  };
  return { app, call, configPath: resolvedConfigPath, dataDir: resolvedDataDir };
}

function onebot(userId, text, groupId = null) {
  return { platform: 'onebot', kind: 'message', userId: String(userId), groupId, nickname: '测试', messageId: `m-${Date.now()}`, text };
}

function makeLogPlugin() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'yc-log-plugin-'));
  const pluginDir = path.join(dir, 'custom.logtest');
  fs.mkdirSync(pluginDir, { recursive: true });
  fs.writeFileSync(path.join(pluginDir, 'plugin.json'), JSON.stringify({
    id: 'custom.logtest',
    name: '日志测试插件',
    version: '0.1.0',
    apiVersion: '1',
    description: '日志测试',
    entry: './index.mjs',
    permissions: ['messages:read', 'messages:send'],
    contributes: { commands: ['logok', 'logfail'] },
  }));
  fs.writeFileSync(path.join(pluginDir, 'index.mjs'), [
    'export default {',
    '  async setup(ctx) {',
    "    ctx.command('logok', { description: '成功指令', handler() { return 'log-ok'; } });",
    "    ctx.command('logfail', { description: '失败指令', handler() { throw new Error('log-boom'); } });",
    '  },',
    '};',
  ].join('\n'));
  return dir;
}

test('聊天与指令日志写入内存并落盘，重启后能读回历史日志', async () => {
  const pluginsDir = makeLogPlugin();
  const { app, call, configPath, dataDir } = await boot({ pluginsDir });
  try {
    const before = app.adapter.sent.length;
    await app.handleIncoming(onebot('1001', '~logok'));
    assert.equal(app.adapter.sent.length, before + 1);
    await app.handleIncoming(onebot('1001', '~logfail'));
    await app.handleIncoming(onebot('1001', '~指令'));
    await app.handleIncoming(onebot('1001', '啊'.repeat(120)));
    await app.handleIncoming(onebot('2002', '群里的消息', '3003'));

    const messages = await call('/api/logs?source=message&since=0&limit=100');
    assert.equal(messages.status, 200);
    assert.equal(messages.body.retentionDays, 7);
    assert.ok(messages.body.entries.every((entry) => entry.source === 'message'));
    const list = messages.body.entries.map((entry) => entry.message);
    assert.ok(list.some((line) => line.includes('私聊 · QQ 1001：~logok')));
    assert.ok(list.some((line) => line.includes('私聊 · QQ 1001：') && line.includes('…') && !line.includes('啊'.repeat(81)), '超长消息应截成 80 字摘要'));
    assert.ok(list.some((line) => line.includes('群 3003 · QQ 2002：群里的消息')));
    assert.ok(list.every((line) => !line.includes('token')));

    const plugins = await call('/api/logs?source=plugin&since=0&limit=100');
    const pluginLines = plugins.body.entries.map((entry) => entry.message);
    assert.ok(pluginLines.some((line) => /^\[plugin:custom\.logtest\] 指令 ~logok 命中插件 custom\.logtest · 回复成功（1 条） · 耗时 \d+ms$/.test(line)));
    assert.ok(pluginLines.some((line) => /^\[plugin:custom\.logtest\] 指令 ~logfail 命中插件 custom\.logtest · 回复失败 · 耗时 \d+ms · log-boom$/.test(line)));
    assert.ok(plugins.body.entries.some((entry) => entry.level === 'error' && entry.sourceName === 'custom.logtest'));

    const botLogs = await call('/api/logs?source=bot&since=0&limit=100');
    assert.ok(botLogs.body.entries.some((entry) => /指令 ~指令 命中本体 · 回复成功 · 耗时 \d+ms/.test(entry.message)));
    const napcatLogs = await call('/api/logs?source=napcat&since=0&limit=100');
    assert.equal(napcatLogs.body.entries.length, 0);

    const file = path.join(dataDir, 'logs', `${logDayKey()}.jsonl`);
    assert.equal(fs.existsSync(file), true);
    const saved = fs.readFileSync(file, 'utf8').trim().split('\n').map((line) => JSON.parse(line));
    assert.ok(saved.some((entry) => entry.source === 'message' && entry.message.includes('~logok')));
    assert.ok(saved.some((entry) => entry.source === 'plugin' && entry.message.includes('回复失败')));
    assert.ok(!JSON.stringify(saved).includes('unit-token'));
  } finally {
    await app.close();
  }

  const second = await boot({ dataDir, configPath, pluginsDir });
  try {
    const restored = await second.call('/api/logs?source=message&since=0&limit=100');
    assert.ok(restored.body.entries.some((entry) => entry.message.includes('私聊 · QQ 1001：~logok')));
    assert.equal(restored.body.retentionDays, 7);
  } finally {
    await second.app.close();
    fs.rmSync(pluginsDir, { recursive: true, force: true });
  }
});

test('fanfan 图标与控制台日志页面资源可以访问', async () => {
  const { app, call } = await boot();
  try {
    const page = await call('/console/');
    assert.match(page.body, /日志小屋/);
    assert.match(page.body, /id="logSources"/);
    assert.match(page.body, /data-log-source="message"/);
    assert.match(page.body, /\/console\/icons\/fanfan\/cat-chat\.svg/);
    const icon = await call('/console/icons/fanfan/cat-chat.svg');
    assert.equal(icon.status, 200);
    assert.match(icon.body, /<svg/);
    const bad = await call('/console/icons/fanfan/..%2F..%2Fconsole.js');
    assert.equal(bad.status, 404);
  } finally {
    await app.close();
  }
});
