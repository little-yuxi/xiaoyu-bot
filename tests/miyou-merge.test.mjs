import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import { createApp } from '../src/app.mjs';
import { loadConfig } from '../src/config.mjs';
import { Storage } from '../src/storage.mjs';

const require = createRequire(import.meta.url);
const logger = { debug() {}, info() {}, warn() {}, error() {}, child() { return this; } };

test('xiaoyubot.miyou 插件包清单包含 63 个去重指令与 cookies 页面', () => {
  const manifestPath = require.resolve('xiaoyu-bot-plugin-miyou/plugin.json');
  const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
  assert.equal(manifest.id, 'xiaoyubot.miyou');
  assert.equal(manifest.name, '米游小管家');
  assert.equal(manifest.contributes.commands.length, 63);
  assert.equal(new Set(manifest.contributes.commands).size, 63);
  assert.deepEqual(manifest.contributes.pages, ['cookies']);
  assert.equal(fs.existsSync(new URL('../plugins', import.meta.url)), false, '主仓 plugins 目录已拆分出去');
});

test('旧四插件配置迁移为 xiaoyubot.miyou：全禁用→禁用，任一启用→启用，配置键改名', () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'yc-miyou-config-'));
  try {
    const configPath = path.join(tmp, 'config.json');
    fs.writeFileSync(configPath, JSON.stringify({
      plugins: {
        disabled: ['official.calendar', 'official.catalog', 'official.guide', 'official.miyoushe'],
        config: { 'official.miyoushe': { pollMax: 123 } },
      },
    }));
    const allOff = loadConfig({ configPath });
    assert.ok(allOff.plugins.disabled.includes('xiaoyubot.miyou'));
    assert.ok(!allOff.plugins.disabled.some((id) => ['official.calendar', 'official.catalog', 'official.guide', 'official.miyoushe', 'official.miyou'].includes(id)));
    assert.deepEqual(allOff.plugins.config['xiaoyubot.miyou'], { pollMax: 123 });
    assert.equal(allOff.plugins.config['official.miyoushe'], undefined);

    fs.writeFileSync(configPath, JSON.stringify({
      plugins: {
        disabled: ['official.calendar', 'official.catalog', 'official.guide'],
      },
    }));
    const oneOn = loadConfig({ configPath });
    assert.ok(!oneOn.plugins.disabled.includes('xiaoyubot.miyou'));
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

test('旧 official.miyoushe 存储首次读取迁移到 xiaoyubot.miyou，旧文件改名留底', () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'yc-miyou-storage-'));
  try {
    const dir = path.join(tmp, 'plugins');
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(path.join(dir, 'official.miyoushe.json'), JSON.stringify({ 'binding:123': { uid: '10001' } }));
    const storage = new Storage(tmp);
    const store = storage.pluginStore('xiaoyubot.miyou');
    assert.deepEqual(store.get('binding:123'), { uid: '10001' });
    assert.ok(fs.existsSync(path.join(dir, 'xiaoyubot.miyou.json')));
    assert.ok(!fs.existsSync(path.join(dir, 'official.miyoushe.json')));
    assert.ok(fs.existsSync(path.join(dir, 'official.miyoushe.json.legacy')));
    store.set('new-key', 1);
    assert.equal(JSON.parse(fs.readFileSync(path.join(dir, 'official.miyoushe.json.legacy'), 'utf8'))['new-key'], undefined);
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

test('带旧配置启动时四合一插件能加载、页面与指令可用', async () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'yc-miyou-app-'));
  let app;
  try {
    const configPath = path.join(tmp, 'config.json');
    fs.writeFileSync(configPath, JSON.stringify({
      server: { host: '127.0.0.1', port: 0 },
      access: { allowAll: true, allowPrivate: true, allowedUsers: [], allowedGroups: [] },
      plugins: {
        disabled: ['official.calendar', 'official.catalog', 'official.guide', 'official.gallery', 'official.hotnews', 'official.bili-dynamic'],
        config: { 'official.miyoushe': { pollMax: 7 } },
      },
    }));
    app = await createApp({ configPath, dataDir: path.join(tmp, 'data'), adminToken: 'unit-token', logger });
    const base = `http://127.0.0.1:${app.port}`;
    const login = await fetch(`${base}/api/login`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ token: 'unit-token' }) });
    const cookie = login.headers.get('set-cookie').split(';')[0];
    const call = async (url, opts = {}) => {
      const res = await fetch(base + url, { ...opts, headers: { cookie, ...(opts.body ? { 'Content-Type': 'application/json' } : {}) } });
      const text = await res.text();
      let body = text;
      try { body = JSON.parse(text); } catch {}
      return { status: res.status, body };
    };
    const state = await call('/api/state');
    assert.equal(state.status, 200);
    const ids = state.body.plugins.map((p) => p.id);
    assert.equal(ids.length, 5);
    assert.ok(ids.includes('xiaoyubot.miyou'));
    assert.ok(!ids.some((id) => ['official.calendar', 'official.catalog', 'official.guide', 'official.miyoushe', 'official.miyou'].includes(id)));
    assert.equal(state.body.plugins.find((p) => p.id === 'xiaoyubot.miyou').enabled, true);
    assert.equal(state.body.stats.commands, 68);
    assert.equal(state.body.stats.pages, 1);
    assert.equal(state.body.plugins.find((p) => p.id === 'xiaoyubot.miyou').pages[0].slug, 'cookies');

    const page = await fetch(`${base}/p/xiaoyubot.miyou/cookies`, { headers: { cookie } });
    assert.equal(page.status, 200);
    assert.match(await page.text(), /Cookie 管理/);
    const api = await call('/api/plugins/xiaoyubot.miyou/cookies');
    assert.equal(api.status, 200);
    assert.equal(api.body.total, 0);
    const calendar = await call('/api/dev/mock-message', { method: 'POST', body: JSON.stringify({ text: '~日历' }) });
    assert.equal(calendar.status, 200);
    assert.match(calendar.body.replies[0].text, /素材包还没下载|要带游戏名/);
  } finally {
    if (app) await app.close();
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});
