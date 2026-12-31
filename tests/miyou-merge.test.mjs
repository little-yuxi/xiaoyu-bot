import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createApp } from '../src/app.mjs';
import { loadConfig } from '../src/config.mjs';
import { Storage } from '../src/storage.mjs';

const logger = { debug() {}, info() {}, warn() {}, error() {}, child() { return this; } };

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

test('带旧配置启动：旧四插件配置被迁移，未安装新插件时只加载内置菜单', async () => {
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
    const state = await fetch(`${base}/api/state`, { headers: { cookie } });
    const body = await state.json();
    assert.equal(state.status, 200);
    const ids = body.plugins.map((p) => p.id);
    assert.deepEqual(ids, ['xiaoyubot.menu']);
    assert.equal(JSON.parse(fs.readFileSync(configPath, 'utf8')).plugins.config['xiaoyubot.miyou'].pollMax, 7);
  } finally {
    if (app) await app.close();
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});
