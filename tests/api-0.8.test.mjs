import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createApp } from '../src/app.mjs';

const logger = { debug() {}, info() {}, warn() {}, error() {}, child() { return this; } };

function writePlugin(pluginsDir) {
  const dir = path.join(pluginsDir, 'custom.cfgplugin');
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, 'plugin.json'), JSON.stringify({
    id: 'custom.cfgplugin',
    name: '配置测试插件',
    version: '0.1.0',
    apiVersion: '1',
    description: '测试插件配置与任务接口',
    entry: './index.mjs',
    permissions: ['messages:read', 'messages:send', 'storage:own', 'scheduler:job'],
    configDefaults: { welcome: 'hello', count: 3, color: '#ffffff' },
    contributes: { commands: ['cfgdemo'] },
  }));
  fs.writeFileSync(path.join(dir, 'index.mjs'), [
    'export default {',
    '  async setup(ctx) {',
    "    ctx.job('tick', { cron: '0 0 1 1 *', handler() { return 'tick'; } });",
    "    ctx.command('cfgdemo', { description: '配置演示', handler() { return JSON.stringify(ctx.config); } });",
    '  },',
    '};',
  ].join('\n'));
}

async function boot(extraConfig = {}) {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'yc-api08-'));
  const configPath = path.join(tmp, 'config.json');
  fs.writeFileSync(configPath, JSON.stringify({
    server: { host: '127.0.0.1', port: 0 },
    access: { allowAll: true, allowPrivate: true, allowedUsers: [], allowedGroups: [] },
    ...extraConfig,
  }));
  const dataDir = path.join(tmp, 'data');
  fs.mkdirSync(dataDir, { recursive: true });
  const pluginsDir = path.join(tmp, 'plugins');
  writePlugin(pluginsDir);
  fs.writeFileSync(path.join(dataDir, 'note.txt'), 'keep');
  const app = await createApp({ configPath, dataDir, pluginsDir, adminToken: 'unit-token', logger });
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
      headers: {
        ...(opts.body && typeof opts.body === 'string' ? { 'Content-Type': 'application/json' } : {}),
        cookie,
        ...(opts.headers || {}),
      },
    });
    const text = await res.text();
    let body = text;
    try { body = JSON.parse(text); } catch {}
    return { status: res.status, body, headers: res.headers };
  };
  return { app, base, cookie, call, tmp, configPath, dataDir };
}

async function waitTask(call, id, timeoutMs = 15000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    const res = await call(`/api/tasks/${encodeURIComponent(id)}`);
    assert.equal(res.status, 200);
    const task = res.body.task;
    if (task.status === 'done') return task;
    if (task.status === 'error' || task.status === 'failed') throw new Error(`任务失败：${task.error}`);
    await new Promise((resolve) => setTimeout(resolve, 30));
  }
  throw new Error('等待任务超时');
}

test('0.8.0 元信息接口：/api/meta、/api/system、/api/tasks、/api/jobs', async () => {
  const { app, call } = await boot();
  try {
    let res = await call('/api/meta');
    assert.equal(res.status, 200);
    assert.equal(res.body.ok, true);
    assert.equal(res.body.consoleApi, 1);
    assert.equal(res.body.capabilities.tasks, true);
    assert.equal(res.body.capabilities.backupRestore, true);
    assert.equal(res.body.capabilities.pluginConfig, true);
    assert.equal(res.body.capabilities.jobsTrigger, true);
    assert.equal(res.body.endpoints.events, '/api/events');

    res = await call('/api/system');
    assert.equal(res.status, 200);
    assert.equal(res.body.ok, true);
    assert.equal(typeof res.body.app.version, 'string');
    assert.ok(res.body.directories);
    assert.ok(res.body.disk);
    assert.ok(res.body.plugins.total >= 1);
    assert.equal(typeof res.body.jobs, 'number');

    res = await call('/api/tasks');
    assert.equal(res.status, 200);
    assert.deepEqual(res.body.tasks, []);

    res = await call('/api/jobs');
    assert.equal(res.status, 200);
    const job = res.body.jobs.find((item) => item.pluginId === 'custom.cfgplugin');
    assert.ok(job, '插件定时任务应出现');
    assert.equal(job.cron, '0 0 1 1 *');
    assert.equal(typeof job.nextRunAt, 'string');
    assert.ok(job.nextRunAt);

    const triggered = await call(`/api/jobs/${encodeURIComponent(job.id)}/trigger`, { method: 'POST', body: JSON.stringify({}) });
    assert.equal(triggered.status, 202);
    assert.equal(triggered.body.ok, true);
    assert.equal(triggered.body.job.id, job.id);
    await new Promise((resolve) => setTimeout(resolve, 100));
    res = await call('/api/jobs');
    const after = res.body.jobs.find((item) => item.id === job.id);
    assert.ok(after.lastRunAt && after.lastRunAt !== null, '手动触发后应有运行记录');
    assert.equal(after.lastTrigger, 'manual');

    const missing = await call('/api/jobs/nope/trigger', { method: 'POST', body: JSON.stringify({}) });
    assert.equal(missing.status, 404);
  } finally { await app.close(); }
});

test('0.8.0 插件配置接口：读取默认值、保存、校验与重载', async () => {
  const { app, call, configPath } = await boot({
    plugins: { config: { 'custom.cfgplugin': { welcome: '你好' } } },
  });
  try {
    let res = await call('/api/plugins/custom.cfgplugin/config');
    assert.equal(res.status, 200);
    assert.deepEqual(res.body.config, { welcome: '你好', count: 3, color: '#ffffff' });
    assert.deepEqual(res.body.defaults, { welcome: 'hello', count: 3, color: '#ffffff' });

    res = await call('/api/plugins/custom.cfgplugin/config', {
      method: 'POST',
      body: JSON.stringify({ config: { welcome: '改了', count: 7 } }),
    });
    assert.equal(res.status, 200);
    assert.equal(res.body.ok, true);
    assert.deepEqual(res.body.config, { welcome: '改了', count: 7, color: '#ffffff' });
    assert.equal(res.body.reloaded, true);
    const disk = JSON.parse(fs.readFileSync(configPath, 'utf8'));
    assert.deepEqual(disk.plugins.config['custom.cfgplugin'], { welcome: '改了', count: 7 });

    res = await call('/api/plugins/custom.cfgplugin/config', {
      method: 'POST',
      body: JSON.stringify({ config: { unknown: 1 } }),
    });
    assert.equal(res.status, 400);
    assert.match(res.body.error, /没有声明配置项/);

    res = await call('/api/plugins/custom.cfgplugin/config', {
      method: 'POST',
      body: JSON.stringify({ config: { count: '7' } }),
    });
    assert.equal(res.status, 400);

    res = await call('/api/plugins/custom.cfgplugin/config', {
      method: 'POST',
      body: JSON.stringify({ config: { color: '#ffffff' }, reload: false }),
    });
    assert.equal(res.status, 200);
    assert.equal(res.body.reloaded, false);
    const disk2 = JSON.parse(fs.readFileSync(configPath, 'utf8'));
    assert.deepEqual(disk2.plugins.config['custom.cfgplugin'], { welcome: '改了', count: 7 });

    res = await call('/api/plugins/nope/config');
    assert.equal(res.status, 404);
  } finally { await app.close(); }
});

test('0.8.0 备份与恢复：创建、下载、恢复、上传恢复与删除', async () => {
  const { app, call, base, cookie, dataDir } = await boot();
  try {
    let res = await call('/api/backups');
    assert.equal(res.status, 200);
    assert.deepEqual(res.body.backups, []);
    assert.ok(res.body.limits.maxUploadBytes > 0);

    res = await call('/api/backups/create', { method: 'POST', body: JSON.stringify({ includeGameAssets: false }) });
    assert.equal(res.status, 202);
    assert.equal(res.body.ok, true);
    const createTask = await waitTask(call, res.body.task.id);
    assert.equal(createTask.status, 'done');
    assert.ok(createTask.result.name.endsWith('.tar.gz'));

    res = await call('/api/backups');
    assert.equal(res.body.backups.length, 1);
    const backupName = res.body.backups[0].name;
    assert.equal(backupName, createTask.result.name);
    assert.ok(res.body.backups[0].size > 100);

    const download = await fetch(`${base}/api/backups/download?name=${encodeURIComponent(backupName)}`, { headers: { cookie } });
    assert.equal(download.status, 200);
    const bytes = Buffer.from(await download.arrayBuffer());
    assert.equal(bytes[0], 0x1f);
    assert.equal(bytes[1], 0x8b);

    const badDownload = await call('/api/backups/download?name=../config.json');
    assert.equal(badDownload.status, 400);

    fs.writeFileSync(path.join(dataDir, 'note.txt'), 'changed');
    fs.writeFileSync(path.join(dataDir, 'extra.txt'), 'extra');
    res = await call('/api/backups/restore', { method: 'POST', body: JSON.stringify({ name: backupName }) });
    assert.equal(res.status, 202);
    const restoreTask = await waitTask(call, res.body.task.id);
    assert.equal(restoreTask.status, 'done');
    assert.equal(restoreTask.result.restart.required, true);
    assert.equal(fs.readFileSync(path.join(dataDir, 'note.txt'), 'utf8'), 'keep');
    assert.equal(fs.existsSync(path.join(dataDir, 'extra.txt')), false);

    res = await call('/api/backups/restore', { method: 'POST', body: JSON.stringify({ name: 'missing.tar.gz' }) });
    assert.equal(res.status, 404);

    res = await fetch(`${base}/api/backups/restore`, {
      method: 'POST',
      headers: { cookie, 'Content-Type': 'application/octet-stream' },
      body: bytes,
    });
    const uploadBody = await res.json();
    assert.equal(res.status, 202);
    const uploadTask = await waitTask(call, uploadBody.task.id);
    assert.equal(uploadTask.status, 'done');
    res = await call('/api/backups');
    assert.ok(res.body.backups.some((item) => item.name === backupName));
    assert.ok(!res.body.backups.some((item) => item.name.startsWith('upload-')), '上传的临时备份恢复后应删除');
  } finally { await app.close(); }
});

test('0.8.0 SSE 事件流：连接后收到 ready 事件', async () => {
  const { app, base, cookie } = await boot();
  const ac = new AbortController();
  try {
    const res = await fetch(`${base}/api/events`, { headers: { cookie }, signal: ac.signal });
    assert.equal(res.status, 200);
    assert.match(res.headers.get('content-type') || '', /text\/event-stream/);
    const reader = res.body.getReader();
    let text = '';
    const deadline = Date.now() + 5000;
    while (!text.includes('ready') && Date.now() < deadline) {
      const { value, done } = await reader.read();
      if (done) break;
      text += Buffer.from(value).toString('utf8');
    }
    assert.match(text, /event: ready/);
    assert.match(text, /"version"/);
    ac.abort();
  } finally {
    ac.abort();
    await app.close();
  }
});
