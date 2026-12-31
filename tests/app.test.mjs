import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { createApp } from '../src/app.mjs';
import { officialCredentialsFile } from '../src/config.mjs';
import { currentReleaseVersion, previousReleaseVersion, readUpdateJob, writeUpdateJob } from '../src/update.mjs';

const logger = { debug() {}, info() {}, warn() {}, error() {}, child() { return this; } };

async function startWsServer() {
  const seen = [];
  const sockets = new Set();
  const server = http.createServer((req, res) => { res.writeHead(404); res.end(); });
  server.on('upgrade', (req, socket) => {
    seen.push(req.url);
    sockets.add(socket);
    socket.on('close', () => sockets.delete(socket));
    socket.on('error', () => {});
    const key = String(req.headers['sec-websocket-key'] || '');
    const accept = crypto.createHash('sha1').update(`${key}258EAFA5-E914-47DA-95CA-C5AB0DC85B11`).digest('base64');
    socket.write([
      'HTTP/1.1 101 Switching Protocols',
      'Upgrade: websocket',
      'Connection: Upgrade',
      `Sec-WebSocket-Accept: ${accept}`,
      '', '',
    ].join('\r\n'));
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  return {
    port: server.address().port,
    seen,
    async close() {
      for (const s of sockets) s.destroy();
      await new Promise((resolve) => server.close(resolve));
    },
  };
}

async function boot(extraConfig = {}, appOptions = {}) {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'yc-app-'));
  const configPath = path.join(tmp, 'config.json');
  fs.writeFileSync(configPath, JSON.stringify({
    server: { host: '127.0.0.1', port: 0 },
    access: { allowAll: true, allowPrivate: true, allowedUsers: [], allowedGroups: [] },
    ...extraConfig,
  }));
  const dataDir = path.join(tmp, 'data');
  const app = await createApp({ configPath, dataDir, adminToken: 'unit-token', logger, ...appOptions });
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
    assert.equal((await fetch(`${base}/api/plugins/xiaoyubot.gallery/list`)).status, 401);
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
    assert.equal(state.body.plugins.length, 5);
    assert.equal(state.body.stats.commands, 5);
    assert.equal(state.body.stats.pluginsTotal, 4);
    assert.equal(state.body.plugins.find((p) => p.id === 'xiaoyubot.gallery').hidden, true);
    // 新安装默认只开基础指令菜单，轻量插件和游戏包默认停用待按需启用。
    assert.deepEqual(state.body.plugins.filter((p) => p.enabled).map((p) => p.id), ['xiaoyubot.menu']);
    assert.ok(state.body.plugins.find((p) => p.id === 'xiaoyubot.hotnews').enabled === false);
    assert.deepEqual(state.body.assetPacks.packs.map((p) => p.id), ['common', 'gs', 'sr', 'zzz', 'xbgd']);
    const packList = await call('/api/asset-packs');
    assert.equal(packList.status, 200);
    assert.match(packList.body.metaError, /^$/);
    assert.equal(packList.body.packs.length, 5);

    for (const id of ['xiaoyubot.gallery']) {
      const on = await call(`/api/plugins/${id}/toggle`, { method: 'POST', body: JSON.stringify({ enabled: true }) });
      assert.equal(on.status, 200);
      assert.equal(on.body.plugin.enabled, true);
    }
    const galleryMsg = await call('/api/dev/mock-message', { method: 'POST', body: JSON.stringify({ text: '~gallery' }) });
    assert.equal(galleryMsg.status, 200);
    assert.match(galleryMsg.body.replies[0].text, /抽到一张素材/);

    const gallery = await call('/api/plugins/xiaoyubot.gallery/list');
    assert.equal(gallery.body.count, 6);
    const file = await call(`/api/plugins/xiaoyubot.gallery/file/${encodeURIComponent(gallery.body.items[0].name)}`);
    assert.equal(file.status, 200);
    assert.match(file.headers.get('content-type'), /image\/svg\+xml/);

    const page = await call('/p/xiaoyubot.gallery/index');
    assert.equal(page.status, 200);
    assert.match(page.body, /素材图鉴/);
    const withGallery = await call('/api/state');
    assert.equal(withGallery.body.plugins.find((p) => p.id === 'xiaoyubot.gallery').hidden, true);
    assert.equal(withGallery.body.pages.find((p) => p.pluginId === 'xiaoyubot.gallery').hidden, true);
    assert.equal((await fetch(`${base}/p/xiaoyubot.gallery/index`)).status, 401);
    assert.equal((await fetch(`${base}/console/`, { headers: { cookie: '' } })).status, 200); // 静态控制台壳子
    const consoleHtml = await (await fetch(`${base}/console/`)).text();
    assert.match(consoleHtml, /rel="manifest"/);
    assert.match(consoleHtml, /id="installBtn"/);
    assert.match(consoleHtml, /\/console\/icons\/avatar\.jpg/);
    assert.match(consoleHtml, /id="qqSectionDesc"/);
    assert.match(consoleHtml, /id="qqOfficialGuide"/);
    assert.match(consoleHtml, /id="qqMockGuide"/);
    assert.match(consoleHtml, /id="qqChoices"/);
    assert.match(consoleHtml, /data-qq-mode="onebot"/);
    assert.match(consoleHtml, /data-qq-mode="official"/);
    assert.match(consoleHtml, /微信接入/);
    assert.match(consoleHtml, /开发中/);
    assert.match(consoleHtml, /id="qqOfficialWarning"/);
    assert.match(consoleHtml, /https:\/\/q\.qq\.com\/#\/apps/);
    assert.match(consoleHtml, /创建机器人/);
    assert.match(consoleHtml, /开发设置 \/ 开发管理/);
    assert.match(consoleHtml, /AppSecret 通常只完整显示一次/);
    assert.match(consoleHtml, /32 位 openid/);
    assert.doesNotMatch(consoleHtml, /白名单可填 QQ 号或 32 位官方 openid/);
    assert.match(consoleHtml, /name="appId"/);
    assert.match(consoleHtml, /name="appSecret"/);
    assert.doesNotMatch(consoleHtml, /name="mode"/);
    assert.match(consoleHtml, /id="downloadAppBtn"/);
    assert.match(consoleHtml, /id="appDownloadModal"/);
    assert.match(consoleHtml, /id="appDownloadQr"/);
    assert.match(consoleHtml, /releases\/latest/);
    const consoleJs = await (await fetch(`${base}/console/console.js`)).text();
    assert.match(consoleJs, /releases\/latest\/download\/xiaoyu-bot-console\.apk/);
    assert.match(consoleJs, /function openAppDownload/);
    const manifest = await fetch(`${base}/console/manifest.webmanifest`);
    assert.equal(manifest.status, 200);
    assert.match(manifest.headers.get('content-type'), /application\/manifest\+json/);
    const manifestBody = await manifest.json();
    assert.equal(manifestBody.start_url, '/console/');
    assert.equal(manifestBody.icons.length, 2);
    assert.equal((await fetch(`${base}/console/sw.js`)).status, 200);
    assert.equal((await fetch(`${base}/console/icons/icon-192.png`)).status, 200);
    assert.equal((await fetch(`${base}/console/icons/icon-512.png`)).status, 200);
    const avatarRes = await fetch(`${base}/console/icons/avatar.jpg`);
    assert.equal(avatarRes.status, 200);
    assert.match(avatarRes.headers.get('content-type'), /image\/jpeg/);
    const heroBgRes = await fetch(`${base}/console/hero-bg.jpg`);
    assert.equal(heroBgRes.status, 200);
    assert.match(heroBgRes.headers.get('content-type'), /image\/jpeg/);
    const heroBgBytes = Buffer.from(await heroBgRes.arrayBuffer());
    const heartArt = fs.readFileSync(new URL('../assets/card-art/20261220-hoodie-peace-sign.jpg', import.meta.url));
    assert.equal(heroBgBytes.length, heartArt.length);
    assert.equal(crypto.createHash('sha256').update(heroBgBytes).digest('hex'), crypto.createHash('sha256').update(heartArt).digest('hex'));
    assert.doesNotMatch(consoleHtml, /class="hero-art"/);
    const consoleCss = await (await fetch(`${base}/console/console.css`)).text();
    assert.match(consoleCss, /url\('\/console\/hero-bg\.jpg'\)/);
    assert.equal((await fetch(`${base}/console/icons/missing.png`)).status, 404);
  } finally { await app.close(); }
});

test('插件开关持久化：启用后指令可用，停用后指令消失，重复启用后恢复', async () => {
  const { app, call, configPath } = await boot();
  try {
    const initial = await call('/api/state');
    assert.equal(initial.body.stats.commands, 5);
    assert.ok(initial.body.plugins.find((p) => p.id === 'xiaoyubot.gallery').enabled === false);
    const on = await call('/api/plugins/xiaoyubot.gallery/toggle', { method: 'POST', body: JSON.stringify({ enabled: true }) });
    assert.equal(on.status, 200);
    assert.equal(on.body.plugin.enabled, true);
    const enabled = await call('/api/dev/mock-message', { method: 'POST', body: JSON.stringify({ text: '~gallery' }) });
    assert.match(enabled.body.replies[0].text, /抽到一张素材/);
    const off = await call('/api/plugins/xiaoyubot.gallery/toggle', { method: 'POST', body: JSON.stringify({ enabled: false }) });
    assert.equal(off.status, 200);
    assert.equal(off.body.plugin.enabled, false);
    const afterOff = await call('/api/state');
    assert.equal(afterOff.body.stats.commands, 5);
    const galleryOff = await call('/api/dev/mock-message', { method: 'POST', body: JSON.stringify({ text: '~gallery' }) });
    assert.deepEqual(galleryOff.body.replies, []);
    const saved = JSON.parse(fs.readFileSync(configPath, 'utf8'));
    assert.ok(saved.plugins.disabled.includes('xiaoyubot.gallery'));
    const again = await call('/api/plugins/xiaoyubot.gallery/toggle', { method: 'POST', body: JSON.stringify({ enabled: true }) });
    assert.equal(again.body.plugin.enabled, true);
    const restored = await call('/api/dev/mock-message', { method: 'POST', body: JSON.stringify({ text: '~gallery' }) });
    assert.match(restored.body.replies[0].text, /抽到一张素材/);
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
    const res = await call('/api/plugins/xiaoyubot.gallery/file/..%2F..%2Fpackage.json');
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
    assert.equal(fs.existsSync(path.join(preferred, 'admin-token')), false);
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

test('控制台 QQ 接入：校验输入、保存配置与热切换适配器', async () => {
  const wsServer = await startWsServer();
  const { app, call, configPath } = await boot();
  const wsUrl = `ws://127.0.0.1:${wsServer.port}/onebot`;
  try {
    const badMode = await call('/api/adapter/config', { method: 'POST', body: JSON.stringify({ mode: 'other', wsUrl }) });
    assert.equal(badMode.status, 400);
    const noWs = await call('/api/adapter/config', { method: 'POST', body: JSON.stringify({ mode: 'onebot', wsUrl: '' }) });
    assert.equal(noWs.status, 400);
    assert.match(noWs.body.error, /WebSocket 地址/);
    const badUsers = await call('/api/adapter/config', {
      method: 'POST',
      body: JSON.stringify({ mode: 'onebot', wsUrl, access: { allowedUsers: ['abc'], allowedGroups: [] } }),
    });
    assert.equal(badUsers.status, 400);
    assert.match(badUsers.body.error, /纯数字/);
    assert.equal(JSON.parse(fs.readFileSync(configPath, 'utf8')).adapter?.type ?? 'mock', 'mock');

    const saved = await call('/api/adapter/config', {
      method: 'POST',
      body: JSON.stringify({
        mode: 'onebot',
        wsUrl,
        accessToken: 'http-token-secret',
        access: { allowedUsers: '123456789\n987654321,111', allowedGroups: '555 666', allowPrivate: true, allowAll: false },
      }),
    });
    assert.equal(saved.status, 200);
    assert.equal(saved.body.adapter.type, 'onebot');
    assert.equal(saved.body.adapter.wsUrl, wsUrl);
    assert.equal(saved.body.adapter.hasAccessToken, true);
    assert.equal('accessToken' in saved.body.adapter, false);
    assert.deepEqual(saved.body.access.allowedUsers, ['123456789', '987654321', '111']);
    assert.deepEqual(saved.body.access.allowedGroups, ['555', '666']);
    assert.equal(saved.body.access.allowAll, false);
    assert.equal(saved.body.connection.state, 'connecting');
    let disk = JSON.parse(fs.readFileSync(configPath, 'utf8'));
    assert.equal(disk.adapter.type, 'onebot');
    assert.equal(disk.adapter.wsUrl, wsUrl);
    assert.equal(disk.adapter.accessToken, 'http-token-secret');
    assert.equal(disk.server.adminToken, '');
    assert.deepEqual(disk.access.allowedUsers, ['123456789', '987654321', '111']);

    let live;
    for (let i = 0; i < 60; i += 1) {
      live = await call('/api/state');
      if (live.body.connection.state === 'connected') break;
      await new Promise((r) => setTimeout(r, 25));
    }
    assert.equal(live.body.connection.state, 'connected');
    assert.ok(live.body.connection.connectedAt);
    assert.ok(wsServer.seen.some((u) => u.includes('access_token=http-token-secret')));
    assert.doesNotMatch(JSON.stringify(live.body), /http-token-secret/);

    const keep = await call('/api/adapter/config', {
      method: 'POST',
      body: JSON.stringify({
        mode: 'onebot',
        wsUrl,
        accessToken: '',
        access: { allowedUsers: '123456789', allowedGroups: '', allowPrivate: true, allowAll: false },
      }),
    });
    assert.equal(keep.status, 200);
    assert.equal(keep.body.adapter.hasAccessToken, true);
    assert.equal(JSON.parse(fs.readFileSync(configPath, 'utf8')).adapter.accessToken, 'http-token-secret');

    const cleared = await call('/api/adapter/config', {
      method: 'POST',
      body: JSON.stringify({
        mode: 'onebot',
        wsUrl,
        accessToken: '',
        clearAccessToken: true,
        access: { allowedUsers: '123456789', allowedGroups: '', allowPrivate: true, allowAll: false },
      }),
    });
    assert.equal(cleared.status, 200);
    assert.equal(cleared.body.adapter.hasAccessToken, false);
    assert.equal(JSON.parse(fs.readFileSync(configPath, 'utf8')).adapter.accessToken, '');

    const both = await call('/api/adapter/config', {
      method: 'POST',
      body: JSON.stringify({ mode: 'onebot', wsUrl, accessToken: 'new-token', clearAccessToken: true }),
    });
    assert.equal(both.status, 400);
    assert.match(both.body.error, /不能同时/);

    const backMock = await call('/api/adapter/config', {
      method: 'POST',
      body: JSON.stringify({
        mode: 'mock',
        wsUrl,
        access: { allowedUsers: '123456789', allowedGroups: '', allowPrivate: true, allowAll: false },
      }),
    });
    assert.equal(backMock.status, 200);
    assert.equal(backMock.body.adapter.type, 'mock');
    assert.equal(backMock.body.connection.state, 'mock');
    assert.equal(backMock.body.adapter.wsUrl, wsUrl);
    disk = JSON.parse(fs.readFileSync(configPath, 'utf8'));
    assert.equal(disk.adapter.type, 'mock');
    assert.equal(disk.adapter.wsUrl, wsUrl);
    assert.equal(disk.server.adminToken, '');
    await call('/api/plugins/xiaoyubot.gallery/toggle', { method: 'POST', body: JSON.stringify({ enabled: true }) });
    const gallery = await call('/api/dev/mock-message', { method: 'POST', body: JSON.stringify({ text: '~gallery' }) });
    assert.equal(gallery.status, 200);
    assert.match(gallery.body.replies[0].text, /抽到一张素材/);
  } finally {
    await app.close();
    await wsServer.close();
  }
});

test('控制台测试 QQ 连接：错误地址 400，正常握手返回延迟且不泄露 token，不改配置', async () => {
  const wsServer = await startWsServer();
  const { app, call } = await boot();
  try {
    const bad = await call('/api/adapter/test', {
      method: 'POST',
      body: JSON.stringify({ mode: 'onebot', wsUrl: 'http://127.0.0.1:3001', accessToken: '' }),
    });
    assert.equal(bad.status, 400);
    assert.match(bad.body.error, /ws:\/\/ 或 wss:\/\//);

    const wsUrl = `ws://127.0.0.1:${wsServer.port}/onebot`;
    const okRes = await call('/api/adapter/test', {
      method: 'POST',
      body: JSON.stringify({ mode: 'onebot', wsUrl, accessToken: 'probe-secret' }),
    });
    assert.equal(okRes.status, 200);
    assert.equal(okRes.body.tested.ok, true);
    assert.ok(okRes.body.tested.latencyMs >= 0);
    assert.equal(okRes.body.tested.url, `ws://127.0.0.1:${wsServer.port}/onebot?access_token=***`);
    assert.ok(wsServer.seen.some((u) => u.includes('access_token=probe-secret')));
    assert.doesNotMatch(JSON.stringify(okRes.body), /probe-secret/);

    const failRes = await call('/api/adapter/test', {
      method: 'POST',
      body: JSON.stringify({ mode: 'onebot', wsUrl: 'ws://127.0.0.1:1', accessToken: '' }),
    });
    assert.equal(failRes.status, 200);
    assert.equal(failRes.body.tested.ok, false);
    assert.ok(failRes.body.tested.error);

    const state = await call('/api/state');
    assert.equal(state.body.adapter.type, 'mock');
  } finally {
    await app.close();
    await wsServer.close();
  }
});

test('控制台官方机器人：凭据可页面直填并单独落盘，接口和配置不回显 AppSecret', async () => {
  const seen = [];
  const adapterFactory = (cfg) => {
    seen.push({ ...cfg });
    return {
      async start() {},
      async stop() {},
      status() { return { state: cfg.type === 'mock' ? 'mock' : 'connected' }; },
      async sendMessage() {},
      async sendImage() {},
    };
  };
  const { app, call, configPath, dataDir } = await boot({}, { adapterFactory });
  try {
    const noId = await call('/api/adapter/config', { method: 'POST', body: JSON.stringify({ mode: 'official' }) });
    assert.equal(noId.status, 400);
    assert.match(noId.body.error, /AppID/);
    const noSecret = await call('/api/adapter/config', { method: 'POST', body: JSON.stringify({ mode: 'official', appId: 'app-1' }) });
    assert.equal(noSecret.status, 400);
    assert.match(noSecret.body.error, /AppSecret/);
    assert.equal((await call('/api/state')).body.adapter.type, 'mock');

    const saved = await call('/api/adapter/config', {
      method: 'POST',
      body: JSON.stringify({ mode: 'official', appId: ' app-1 ', appSecret: 'page-secret-1' }),
    });
    assert.equal(saved.status, 200);
    assert.equal(saved.body.adapter.type, 'official');
    assert.equal(saved.body.adapter.appId, 'app-1');
    assert.equal(saved.body.adapter.hasAppSecret, true);
    assert.doesNotMatch(JSON.stringify(saved.body), /page-secret-1/);
    assert.equal(seen.at(-1).type, 'official');
    assert.equal(seen.at(-1).appId, 'app-1');
    assert.equal(seen.at(-1).appSecret, 'page-secret-1');
    const credFile = officialCredentialsFile(dataDir);
    assert.equal(fs.statSync(credFile).mode & 0o777, 0o600);
    assert.deepEqual(JSON.parse(fs.readFileSync(credFile, 'utf8')), { appId: 'app-1', appSecret: 'page-secret-1' });
    const diskText = fs.readFileSync(configPath, 'utf8');
    assert.equal(JSON.parse(diskText).adapter.appId, 'app-1');
    assert.equal(JSON.parse(diskText).adapter.appSecret, '');
    assert.equal(diskText.includes('page-secret-1'), false);

    const keep = await call('/api/adapter/config', {
      method: 'POST',
      body: JSON.stringify({ mode: 'official', appId: 'app-1', appSecret: '' }),
    });
    assert.equal(keep.status, 200);
    assert.equal(JSON.parse(fs.readFileSync(credFile, 'utf8')).appSecret, 'page-secret-1');

    const changed = await call('/api/adapter/config', {
      method: 'POST',
      body: JSON.stringify({ mode: 'official', appId: 'app-2', appSecret: '' }),
    });
    assert.equal(changed.status, 400);
    assert.match(changed.body.error, /更换 AppID/);
    assert.equal(JSON.parse(fs.readFileSync(credFile, 'utf8')).appId, 'app-1');
    assert.equal((await call('/api/state')).body.adapter.type, 'official');

    const changed2 = await call('/api/adapter/config', {
      method: 'POST',
      body: JSON.stringify({ mode: 'official', appId: 'app-2', appSecret: 'page-secret-2' }),
    });
    assert.equal(changed2.status, 200);
    assert.deepEqual(JSON.parse(fs.readFileSync(credFile, 'utf8')), { appId: 'app-2', appSecret: 'page-secret-2' });

    const badLength = await call('/api/adapter/config', {
      method: 'POST',
      body: JSON.stringify({ mode: 'official', appId: 'x'.repeat(65), appSecret: 'y'.repeat(257) }),
    });
    assert.equal(badLength.status, 400);
    assert.match(badLength.body.error, /AppID 太长/);
  } finally {
    await app.close();
  }
});

test('启动时页面保存的官方机器人凭据优先于环境变量', async () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'yc-official-boot-'));
  const configPath = path.join(tmp, 'config.json');
  const dataDir = path.join(tmp, 'data');
  fs.writeFileSync(configPath, JSON.stringify({ server: { host: '127.0.0.1', port: 0 }, adapter: { type: 'mock' } }));
  fs.mkdirSync(dataDir, { recursive: true });
  const credFile = officialCredentialsFile(dataDir);
  fs.writeFileSync(credFile, JSON.stringify({ appId: 'page-app', appSecret: 'page-secret' }), { mode: 0o600 });
  const seen = [];
  const app = await createApp({
    configPath,
    dataDir,
    env: {
      ...process.env,
      XIAOYU_BOT_APP_ID: 'env-app',
      XIAOYU_BOT_APP_SECRET: 'env-secret',
      XIAOYU_BOT_ADAPTER: 'official',
    },
    logger,
    adapterFactory: (cfg) => {
      seen.push({ ...cfg });
      return {
        async start() {},
        async stop() {},
        status() { return { state: 'connected' }; },
        async sendMessage() {},
        async sendImage() {},
      };
    },
  });
  try {
    assert.equal(seen[0].type, 'official');
    assert.equal(seen[0].appId, 'page-app');
    assert.equal(seen[0].appSecret, 'page-secret');
    assert.equal(fs.readFileSync(configPath, 'utf8').includes('page-secret'), false);
  } finally {
    await app.close();
  }
});

test('登录会话持久化：重启后旧 cookie 仍有效，退出登录后失效，磁盘不存原始令牌', async () => {
  const first = await boot();
  let app2;
  let app3;
  try {
    const sid = first.cookie.split('=')[1];
    const sessionFile = path.join(first.dataDir, 'sessions.json');
    assert.equal(fs.statSync(sessionFile).mode & 0o777, 0o600);
    assert.equal(fs.readFileSync(sessionFile, 'utf8').includes(sid), false);
    await first.app.close();

    app2 = await createApp({ configPath: first.configPath, dataDir: first.dataDir, adminToken: 'unit-token', logger });
    const base2 = `http://127.0.0.1:${app2.port}`;
    const state = await fetch(`${base2}/api/state`, { headers: { cookie: first.cookie } });
    assert.equal(state.status, 200);
    const logout = await fetch(`${base2}/api/logout`, { method: 'POST', headers: { cookie: first.cookie } });
    assert.equal(logout.status, 200);
    await app2.close();
    app2 = null;

    app3 = await createApp({ configPath: first.configPath, dataDir: first.dataDir, adminToken: 'unit-token', logger });
    const base3 = `http://127.0.0.1:${app3.port}`;
    const afterLogout = await fetch(`${base3}/api/state`, { headers: { cookie: first.cookie } });
    assert.equal(afterLogout.status, 401);
  } finally {
    await first.app.close().catch(() => {});
    if (app2) await app2.close().catch(() => {});
    if (app3) await app3.close().catch(() => {});
  }
});

test('更新 API：需登录、拒绝跨站来源；看护模式下可一键更新并回滚，状态可查询', async () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'yc-update-api-'));
  const installDir = path.join(tmp, 'app');
  const dataDir = path.join(tmp, 'data');
  const releases = path.join(installDir, 'releases');
  fs.mkdirSync(path.join(releases, '0.0.1'), { recursive: true });
  fs.writeFileSync(path.join(releases, '0.0.1', 'package.json'), JSON.stringify({ name: 'xiaoyu-bot', version: '0.0.1' }));
  fs.symlinkSync(path.join('releases', '0.0.1'), path.join(installDir, 'current'), 'dir');
  fs.mkdirSync(dataDir, { recursive: true });
  const build = path.join(tmp, 'build');
  const archiveRoot = path.join(build, 'xiaoyu-bot');
  fs.mkdirSync(archiveRoot, { recursive: true });
  fs.writeFileSync(path.join(archiveRoot, 'package.json'), JSON.stringify({ name: 'xiaoyu-bot', version: '99.0.0' }));
  const archive = path.join(tmp, 'xiaoyu-bot-99.0.0.tar.gz');
  execFileSync('tar', ['-czf', archive, '-C', build, 'xiaoyu-bot']);
  const manifestFile = path.join(tmp, 'update.json');
  fs.writeFileSync(manifestFile, JSON.stringify({
    version: '99.0.0',
    url: path.basename(archive),
    sha256: crypto.createHash('sha256').update(fs.readFileSync(archive)).digest('hex'),
    size: fs.statSync(archive).size,
  }));
  const configPath = path.join(tmp, 'config.json');
  fs.writeFileSync(configPath, JSON.stringify({
    server: { host: '127.0.0.1', port: 0 },
    update: { manifestUrl: manifestFile },
    access: { allowAll: true, allowPrivate: true },
  }));
  const updateNotify = async (message) => {
    const job = readUpdateJob(dataDir);
    writeUpdateJob(dataDir, {
      ...job,
      status: message.action === 'rollback' ? 'rolled_back' : 'success',
      message: message.action === 'rollback' ? '已回滚' : '已更新',
      rolledBackTo: message.action === 'rollback' ? message.targetVersion : '',
      percent: 100,
      finishedAt: new Date().toISOString(),
    });
  };
  const app = await createApp({ configPath, dataDir, adminToken: 'unit-token', home: installDir, supervised: true, updateNotify, logger });
  const base = `http://127.0.0.1:${app.port}`;
  try {
    assert.equal((await fetch(`${base}/api/update/job`)).status, 401);
    const login = await fetch(`${base}/api/login`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ token: 'unit-token' }) });
    const cookie = login.headers.get('set-cookie').split(';')[0];
    const call = async (url, opts = {}) => {
      const res = await fetch(base + url, { ...opts, headers: { ...(opts.body ? { 'Content-Type': 'application/json' } : {}), cookie, ...(opts.headers || {}) } });
      const text = await res.text();
      let body = text;
      try { body = JSON.parse(text); } catch {}
      return { status: res.status, body, headers: res.headers };
    };
    const check = await call('/api/update');
    assert.equal(check.status, 200);
    assert.equal(check.body.ok, true);
    assert.equal(check.body.available, true);
    assert.equal(check.body.latestVersion, '99.0.0');

    const cross = await call('/api/update/apply', { method: 'POST', body: '{}', headers: { Origin: 'http://evil.example' } });
    assert.equal(cross.status, 403);
    assert.equal(cross.body.ok, false);

    const started = await call('/api/update/apply', { method: 'POST', body: '{}', headers: { Origin: base } });
    assert.equal(started.status, 202);
    assert.equal(started.body.ok, true);
    assert.equal(started.body.supervised, true);
    assert.equal(started.body.managed, true);
    let job;
    for (let i = 0; i < 100; i++) {
      const poll = await call('/api/update/job');
      job = poll.body.job;
      if (job && job.status === 'success') break;
      await new Promise((resolve) => setTimeout(resolve, 30));
    }
    assert.equal(job.status, 'success');
    assert.equal(job.targetVersion, '99.0.0');
    assert.equal(currentReleaseVersion(installDir), '99.0.0');
    assert.equal(previousReleaseVersion(installDir), '0.0.1');
    const afterState = await call('/api/state');
    assert.equal(afterState.body.update.previousVersion, '0.0.1');
    assert.equal(afterState.body.update.job.status, 'success');

    const rollback = await call('/api/update/rollback', { method: 'POST', body: '{}', headers: { Origin: base } });
    assert.equal(rollback.status, 202);
    for (let i = 0; i < 100; i++) {
      const poll = await call('/api/update/job');
      job = poll.body.job;
      if (job && job.status === 'rolled_back') break;
      await new Promise((resolve) => setTimeout(resolve, 30));
    }
    assert.equal(job.status, 'rolled_back');
    assert.equal(job.rolledBackTo, '0.0.1');
    assert.equal(currentReleaseVersion(installDir), '0.0.1');
    assert.equal(previousReleaseVersion(installDir), '99.0.0');
  } finally {
    await app.close();
  }
});

test('更新 API：非看护模式返回明确提示，不创建任务', async () => {
  const { app, call } = await boot();
  try {
    const state = await call('/api/update/job');
    assert.equal(state.status, 200);
    assert.equal(state.body.supervised, false);
    const apply = await call('/api/update/apply', { method: 'POST', body: '{}' });
    assert.equal(apply.status, 409);
    assert.match(apply.body.error, /看护进程/);
    const rollback = await call('/api/update/rollback', { method: 'POST', body: '{}' });
    assert.equal(rollback.status, 409);
  } finally {
    await app.close();
  }
});
