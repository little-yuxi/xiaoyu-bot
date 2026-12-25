import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createApp } from '../src/app.mjs';

const logger = { debug() {}, info() {}, warn() {}, error() {}, child() { return this; } };

async function boot(extraConfig = {}) {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'yc-app-'));
  const configPath = path.join(tmp, 'config.json');
  fs.writeFileSync(configPath, JSON.stringify({
    server: { host: '127.0.0.1', port: 0 },
    access: { allowAll: true, allowPrivate: true, allowedUsers: [], allowedGroups: [] },
    ...extraConfig,
  }));
  const dataDir = path.join(tmp, 'data');
  const app = await createApp({ configPath, dataDir, adminToken: 'unit-token', logger });
  const base = `http://127.0.0.1:${app.port}`;
  const login = await fetch(`${base}/api/login`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ token: 'unit-token' }) });
  const cookie = login.headers.get('set-cookie').split(';')[0];
  const call = async (url, opts = {}) => {
    const res = await fetch(base + url, { ...opts, headers: { ...(opts.body ? { 'Content-Type': 'application/json' } : {}), cookie, ...(opts.headers || {}) } });
    const text = await res.text();
    let body = text;
    try { body = JSON.parse(text); } catch {}
    return { status: res.status, body, headers: res.headers };
  };
  return { app, base, cookie, call, tmp, configPath, dataDir };
}

test('未登录访问 API 返回 401，错误口令不能登录', async () => {
  const { app, base } = await boot();
  try {
    assert.equal((await fetch(`${base}/api/state`)).status, 401);
    assert.equal((await fetch(`${base}/api/plugins/official.gallery/list`)).status, 401);
    const bad = await fetch(`${base}/api/login`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ token: 'wrong' }) });
    assert.equal(bad.status, 401);
    assert.equal((await fetch(`${base}/healthz`)).status, 200);
  } finally { await app.close(); }
});

test('登录后控制台状态、mock 指令、插件页与图鉴接口可用', async () => {
  const { app, call, base } = await boot();
  try {
    const state = await call('/api/state');
    assert.equal(state.status, 200);
    assert.equal(state.body.plugins.length, 8);
    assert.equal(state.body.stats.commands, 65);
    assert.equal(state.body.plugins.every((p) => p.enabled), true);

    const dice = await call('/api/dev/mock-message', { method: 'POST', body: JSON.stringify({ text: '~dice 2d6' }) });
    assert.equal(dice.status, 200);
    assert.match(dice.body.replies[0].text, /^🎲 \d+ \+ \d+ = \d+$/);

    const gallery = await call('/api/plugins/official.gallery/list');
    assert.equal(gallery.body.count, 6);
    const file = await call(`/api/plugins/official.gallery/file/${encodeURIComponent(gallery.body.items[0].name)}`);
    assert.equal(file.status, 200);
    assert.match(file.headers.get('content-type'), /image\/svg\+xml/);

    const page = await call('/p/official.gallery/index');
    assert.equal(page.status, 200);
    assert.match(page.body, /素材图鉴/);
    assert.equal((await fetch(`${base}/p/official.gallery/index`)).status, 401);
    assert.equal((await fetch(`${base}/console/`, { headers: { cookie: '' } })).status, 200); // 静态控制台壳子
    const consoleHtml = await (await fetch(`${base}/console/`)).text();
    assert.match(consoleHtml, /rel="manifest"/);
    assert.match(consoleHtml, /id="installBtn"/);
    const manifest = await fetch(`${base}/console/manifest.webmanifest`);
    assert.equal(manifest.status, 200);
    assert.match(manifest.headers.get('content-type'), /application\/manifest\+json/);
    const manifestBody = await manifest.json();
    assert.equal(manifestBody.start_url, '/console/');
    assert.equal(manifestBody.icons.length, 2);
    assert.equal((await fetch(`${base}/console/sw.js`)).status, 200);
    assert.equal((await fetch(`${base}/console/icons/icon-192.png`)).status, 200);
    assert.equal((await fetch(`${base}/console/icons/icon-512.png`)).status, 200);
    assert.equal((await fetch(`${base}/console/icons/missing.png`)).status, 404);
  } finally { await app.close(); }
});

test('插件开关持久化：停用后指令消失，重新启用后恢复', async () => {
  const { app, call, configPath } = await boot();
  try {
    const off = await call('/api/plugins/official.dice/toggle', { method: 'POST', body: JSON.stringify({ enabled: false }) });
    assert.equal(off.status, 200);
    assert.equal(off.body.plugin.enabled, false);
    const afterOff = await call('/api/state');
    assert.equal(afterOff.body.stats.commands, 64); // help/status/gallery/日历及自用别名/攻略系列/图鉴/热搜/米游社（含三游戏名片、绳匠、原神深渊/剧诗/幽境、崩铁四终局、绝区零七种玩法）；dice 连同别名一起停用
    assert.equal(off.body.plugin.enabled, false);
    const diceOff = await call('/api/dev/mock-message', { method: 'POST', body: JSON.stringify({ text: '~dice 2d6' }) });
    assert.deepEqual(diceOff.body.replies, []);
    const saved = JSON.parse(fs.readFileSync(configPath, 'utf8'));
    assert.ok(saved.plugins.disabled.includes('official.dice'));
    const on = await call('/api/plugins/official.dice/toggle', { method: 'POST', body: JSON.stringify({ enabled: true }) });
    assert.equal(on.body.plugin.enabled, true);
    const restored = await call('/api/dev/mock-message', { method: 'POST', body: JSON.stringify({ text: '~dice 3d6' }) });
    assert.match(restored.body.replies[0].text, /^🎲/);
  } finally { await app.close(); }
});

test('自定义设置生效并写入磁盘，令牌不会落盘', async () => {
  const { app, call, configPath } = await boot();
  try {
    const res = await call('/api/settings', {
      method: 'POST',
      body: JSON.stringify({
        brand: { name: '我的群助理', englishName: 'MyCabin', tagline: '自定义标语', footer: '页脚' },
        theme: { accent: '#ff6699', background: '#fff7fb', surface: '#ffffff', text: '#332233', radius: 20 },
        command: { prefixes: ['!', '~'] },
      }),
    });
    assert.equal(res.status, 200);
    assert.equal(res.body.brand.name, '我的群助理');
    assert.equal(res.body.theme.accent, '#ff6699');
    assert.deepEqual(res.body.command.prefixes, ['!', '~']);
    const disk = JSON.parse(fs.readFileSync(configPath, 'utf8'));
    assert.equal(disk.server.adminToken, '');
    assert.equal(disk.brand.name, '我的群助理');
    const help = await call('/api/dev/mock-message', { method: 'POST', body: JSON.stringify({ text: '!help' }) });
    assert.equal(help.body.replies.length, 1);
    const menuReply = help.body.replies[0];
    if (menuReply.type === 'image') {
      assert.ok(menuReply.bytes > 1000);
    } else {
      assert.match(menuReply.text, /我的群助理|小鱼机器人指令菜单/);
    }
  } finally { await app.close(); }
});

test('插件路由支持路径参数并阻止目录穿越；未知端点 404', async () => {
  const { app, call } = await boot();
  try {
    const res = await call('/api/plugins/official.gallery/file/..%2F..%2Fpackage.json');
    assert.equal(res.status, 404);
    assert.equal((await call('/nope')).status, 404);
    assert.equal((await call('/api/plugins/no.such/list')).status, 404);
  } finally { await app.close(); }
});

test('XIAOYU_BOT_DATA_DIR 决定数据目录，优先于旧 XIAOYU_BOT_DATA', async () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'yc-data-env-'));
  const configPath = path.join(tmp, 'config.json');
  fs.writeFileSync(configPath, JSON.stringify({ server: { host: '127.0.0.1', port: 0 }, access: { allowAll: true } }));
  const preferred = path.join(tmp, 'preferred-data');
  const legacy = path.join(tmp, 'legacy-data');
  const app = await createApp({
    configPath,
    env: { XIAOYU_BOT_DATA_DIR: preferred, XIAOYU_BOT_DATA: legacy },
    logger,
  });
  try {
    assert.equal(fs.existsSync(path.join(preferred, 'admin-token')), true);
    assert.equal(fs.existsSync(path.join(legacy, 'admin-token')), false);
  } finally {
    await app.close();
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

test('更名后继续兼容 YUCABIN_ 环境变量前缀', async () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'yc-legacy-env-'));
  const configPath = path.join(tmp, 'config.json');
  fs.writeFileSync(configPath, JSON.stringify({ server: { host: '127.0.0.1', port: 0 }, access: { allowAll: true } }));
  const legacy = path.join(tmp, 'legacy-data');
  const app = await createApp({
    configPath,
    env: { YUCABIN_DATA_DIR: legacy, YUCABIN_ADMIN_TOKEN: 'legacy-token' },
    logger,
  });
  try {
    assert.equal(fs.existsSync(path.join(legacy, 'admin-token')), false);
    const res = await fetch(`http://127.0.0.1:${app.port}/api/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ token: 'legacy-token' }),
    });
    assert.equal(res.status, 200);
  } finally {
    await app.close();
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

test('0.3.0 继续兼容上一版 MIYOUCABIN_ 环境变量前缀', async () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'yc-prev-env-'));
  const configPath = path.join(tmp, 'config.json');
  fs.writeFileSync(configPath, JSON.stringify({ server: { host: '127.0.0.1', port: 0 }, access: { allowAll: true } }));
  const legacy = path.join(tmp, 'legacy-data');
  const app = await createApp({
    configPath,
    env: { MIYOUCABIN_DATA_DIR: legacy, MIYOUCABIN_ADMIN_TOKEN: 'prev-token' },
    logger,
  });
  try {
    assert.equal(fs.existsSync(path.join(legacy, 'admin-token')), false);
    const res = await fetch(`http://127.0.0.1:${app.port}/api/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ token: 'prev-token' }),
    });
    assert.equal(res.status, 200);
  } finally {
    await app.close();
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

test('保存设置时保留磁盘上已有 adapter.accessToken，不回写管理员令牌', async () => {
  const { app, call, configPath } = await boot({
    adapter: { type: 'mock', wsUrl: '', accessToken: 'keep-disk-token' },
  });
  try {
    const res = await call('/api/settings', { method: 'POST', body: JSON.stringify({ brand: { name: '保留令牌测试' } }) });
    assert.equal(res.status, 200);
    const disk = JSON.parse(fs.readFileSync(configPath, 'utf8'));
    assert.equal(disk.adapter.accessToken, 'keep-disk-token');
    assert.equal(disk.server.adminToken, '');
  } finally { await app.close(); }
});

test('控制台可自定义管理员口令，新口令立即生效并落盘', async () => {
  const { app, call, tmp, dataDir, base } = await boot();
  try {
    let res = await call('/api/admin-token', { method: 'POST', body: JSON.stringify({ currentToken: 'wrong', newToken: 'new-secret-token' }) });
    assert.equal(res.status, 400);
    res = await call('/api/admin-token', { method: 'POST', body: JSON.stringify({ currentToken: 'unit-token', newToken: 'short' }) });
    assert.equal(res.status, 400);
    res = await call('/api/admin-token', { method: 'POST', body: JSON.stringify({ currentToken: 'unit-token', newToken: 'new-secret-token' }) });
    assert.equal(res.status, 200);
    assert.equal(res.body.ok, true);
    assert.equal(fs.readFileSync(path.join(dataDir, 'admin-token'), 'utf8').trim(), 'new-secret-token');
    const oldLogin = await fetch(`${base}/api/login`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ token: 'unit-token' }) });
    assert.equal(oldLogin.status, 401);
    const newLogin = await fetch(`${base}/api/login`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ token: 'new-secret-token' }) });
    assert.equal(newLogin.status, 200);
  } finally {
    await app.close();
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

test('环境变量可作为初始口令；控制台修改后文件口令优先于环境变量', async () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'yc-token-env-'));
  const configPath = path.join(tmp, 'config.json');
  const dataDir = path.join(tmp, 'data');
  const env = { XIAOYU_BOT_ADMIN_TOKEN: 'env-initial-token', XIAOYU_BOT_DATA_DIR: dataDir };
  fs.writeFileSync(configPath, JSON.stringify({ server: { host: '127.0.0.1', port: 0 }, access: { allowAll: true } }));
  let app = await createApp({ configPath, env, logger });
  let base = `http://127.0.0.1:${app.port}`;
  try {
    const login = await fetch(`${base}/api/login`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ token: 'env-initial-token' }) });
    assert.equal(login.status, 200);
    const cookie = login.headers.get('set-cookie').split(';')[0];
    const changed = await fetch(`${base}/api/admin-token`, { method: 'POST', headers: { 'Content-Type': 'application/json', cookie }, body: JSON.stringify({ currentToken: 'env-initial-token', newToken: 'file-new-token-123' }) });
    assert.equal(changed.status, 200);
    await app.close();
    app = await createApp({ configPath, env, logger });
    base = `http://127.0.0.1:${app.port}`;
    const oldAfterRestart = await fetch(`${base}/api/login`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ token: 'env-initial-token' }) });
    assert.equal(oldAfterRestart.status, 401);
    const newAfterRestart = await fetch(`${base}/api/login`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ token: 'file-new-token-123' }) });
    assert.equal(newAfterRestart.status, 200);
  } finally {
    try { await app.close(); } catch {}
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});
