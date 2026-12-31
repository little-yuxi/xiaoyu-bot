import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createApp } from '../src/app.mjs';

const logger = { debug() {}, info() {}, warn() {}, error() {}, child() { return this; } };

function makePluginDir() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'yc-owner-plugins-'));
  const pluginDir = path.join(dir, 'custom.owner');
  fs.mkdirSync(pluginDir, { recursive: true });
  fs.writeFileSync(path.join(pluginDir, 'plugin.json'), JSON.stringify({
    id: 'custom.owner',
    name: '主人测试',
    version: '0.1.0',
    apiVersion: '1',
    description: '主人权限测试插件',
    entry: './index.mjs',
    permissions: ['messages:read', 'messages:send'],
    contributes: { commands: ['ping', 'secret'] },
  }));
  fs.writeFileSync(path.join(pluginDir, 'index.mjs'), [
    "export default {",
    "  async setup(ctx) {",
    "    ctx.command('ping', { description: '测试公开指令', handler() { return 'pong'; } });",
    "    ctx.command('secret', { aliases: ['sec'], permission: 'owner', description: '仅主人可用', handler(message) { return 'secret-ok:' + ctx.isOwner(message); } });",
    "  },",
    "};",
  ].join('\n'));
  return dir;
}

async function boot({ extraConfig = {}, pluginsDir } = {}) {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'yc-owner-'));
  const configPath = path.join(tmp, 'config.json');
  fs.writeFileSync(configPath, JSON.stringify({
    server: { host: '127.0.0.1', port: 0 },
    access: { allowAll: false, allowPrivate: true, allowedUsers: [], allowedGroups: [], ownerUsers: [] },
    ...extraConfig,
  }));
  const dataDir = path.join(tmp, 'data');
  const app = await createApp({ configPath, dataDir, adminToken: 'unit-token', logger, ...(pluginsDir ? { pluginsDir } : {}) });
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
  const diskConfig = () => JSON.parse(fs.readFileSync(configPath, 'utf8'));
  return { app, call, configPath, diskConfig };
}

function onebot(userId, text, extra = {}) {
  return { platform: 'onebot', kind: 'message', userId: String(userId), groupId: null, nickname: '测试', messageId: `m-${Date.now()}`, text, ...extra };
}

async function incoming(app, userId, text, extra = {}) {
  const before = app.adapter.sent.length;
  const result = await app.handleIncoming(onebot(userId, text, extra));
  const replies = app.adapter.sent.slice(before).map((s) => s.text || `[${s.type}]`);
  return { result, replies };
}

test('控制台保存主人 QQ 白名单并校验，状态接口回传命令开关', async () => {
  const { app, call, diskConfig } = await boot();
  try {
    const saved = await call('/api/adapter/config', {
      method: 'POST',
      body: JSON.stringify({
        mode: 'mock',
        wsUrl: '',
        access: {
          allowedUsers: '123456789',
          allowedGroups: '555666,777',
          ownerUsers: '810590512, 810590513\n810590512',
          allowPrivate: true,
          allowAll: false,
        },
      }),
    });
    assert.equal(saved.status, 200);
    assert.deepEqual(saved.body.access.ownerUsers, ['810590512', '810590513']);
    assert.deepEqual(diskConfig().access.ownerUsers, ['810590512', '810590513']);
    assert.deepEqual(diskConfig().access.allowedGroups, ['555666', '777']);
    assert.equal(diskConfig().server.adminToken, '');

    const bad = await call('/api/adapter/config', {
      method: 'POST',
      body: JSON.stringify({ mode: 'mock', wsUrl: '', access: { allowedUsers: '', allowedGroups: '', ownerUsers: 'abc' } }),
    });
    assert.equal(bad.status, 400);
    assert.match(bad.body.error, /主人 QQ 号/);
    assert.deepEqual(diskConfig().access.ownerUsers, ['810590512', '810590513']);

    const kept = await call('/api/adapter/config', {
      method: 'POST',
      body: JSON.stringify({ mode: 'mock', wsUrl: '', access: { allowedUsers: '123456789', allowedGroups: '', allowPrivate: true, allowAll: false } }),
    });
    assert.equal(kept.status, 200);
    assert.deepEqual(kept.body.access.ownerUsers, ['810590512', '810590513']);

    const state = await call('/api/state');
    assert.deepEqual(state.body.access.ownerUsers, ['810590512', '810590513']);
    assert.deepEqual(state.body.command.disabled, []);
  } finally { await app.close(); }
});

test('官方机器人 openid 可以进白名单并统一大写', async () => {
  const { app, call, diskConfig } = await boot();
  try {
    const openid = '0a1b2c3d4e5f60718293a4b5c6d7e8f9';
    const saved = await call('/api/adapter/config', {
      method: 'POST',
      body: JSON.stringify({
        mode: 'mock',
        wsUrl: '',
        access: {
          allowedUsers: openid,
          allowedGroups: openid.toUpperCase(),
          ownerUsers: `810590512\n${openid}`,
          allowPrivate: true,
          allowAll: false,
        },
      }),
    });
    assert.equal(saved.status, 200);
    assert.deepEqual(saved.body.access.ownerUsers, ['810590512', openid.toUpperCase()]);
    assert.deepEqual(saved.body.access.allowedUsers, [openid.toUpperCase()]);
    assert.deepEqual(diskConfig().access.allowedGroups, [openid.toUpperCase()]);
    assert.equal(app.manager.isOwner({ platform: 'qq', userId: openid }), true);

    const bad = await call('/api/adapter/config', {
      method: 'POST',
      body: JSON.stringify({ mode: 'mock', wsUrl: '', access: { allowedUsers: '', allowedGroups: '', ownerUsers: 'not-an-openid' } }),
    });
    assert.equal(bad.status, 400);
    assert.match(bad.body.error, /纯数字|openid/);
  } finally { await app.close(); }
});

test('主人私聊自动放行、群聊和管理指令只认主人，指令/插件开关写回配置', async () => {
  const pluginsDir = makePluginDir();
  const { app, diskConfig } = await boot({
    pluginsDir,
    extraConfig: {
      access: { allowAll: false, allowPrivate: true, allowedUsers: ['10001'], allowedGroups: ['555666'], ownerUsers: ['810590512'] },
    },
  });
  try {
    assert.match(app.adapter.constructor.name, /Mock/);

    // 主人私聊：不在 allowedUsers 里也自动放行，并能用主人指令。
    const help = await incoming(app, '810590512', '~主人');
    assert.equal(help.result.ok, true);
    assert.equal(help.result.handled, true);
    assert.match(help.replies[0], /主人指令/);
    assert.match(help.replies[0], /810590512/);

    // 非主人私聊：isAllowed 放行白名单用户，但主人指令不执行。
    const sniff = await incoming(app, '10001', '~主人');
    assert.equal(sniff.result.handled, false);
    assert.deepEqual(sniff.replies, []);

    // 未授权私聊被拒；主人群聊也不能用主人指令。
    const denied = await incoming(app, '22222', '~ping');
    assert.equal(denied.result.denied, true);
    assert.deepEqual(denied.replies, []);
    const groupHelp = await incoming(app, '810590512', '~主人', { groupId: '555666' });
    assert.equal(groupHelp.result.handled, false);
    assert.deepEqual(groupHelp.replies, []);
    const groupToggle = await incoming(app, '810590512', '~指令 关闭 ping', { groupId: '555666' });
    assert.equal(groupToggle.result.handled, false);
    assert.equal((diskConfig().command?.disabled || []).length, 0);

    // 公开指令正常；仅主人指令对普通白名单用户静默，对主人可用。
    assert.deepEqual((await incoming(app, '10001', '~ping')).replies, ['pong']);
    assert.deepEqual((await incoming(app, '10001', '~secret')).replies, []);
    assert.equal((await incoming(app, '10001', '~secret')).result.denied, true);
    assert.deepEqual((await incoming(app, '810590512', '~secret')).replies, ['secret-ok:true']);

    // 按别名关闭指令 -> 写盘 -> 主人也触发不了 -> 列表可见 -> 开启恢复。
    const off = await incoming(app, '810590512', '~指令 关闭 sec');
    assert.equal(off.result.handled, true);
    assert.match(off.replies[0], /已关闭.*secret/);
    assert.deepEqual(diskConfig().command.disabled, ['secret']);
    const blocked = await incoming(app, '810590512', '~secret');
    assert.equal(blocked.result.handled, false);
    assert.equal(blocked.result.disabled, true);
    assert.deepEqual(blocked.replies, []);
    const list = await incoming(app, '810590512', '~指令 列表');
    assert.match(list.replies[0], /已关闭：secret/);
    assert.match(list.replies[0], /ping/);
    const reserved = await incoming(app, '810590512', '~指令 关闭 主人');
    assert.match(reserved.replies[0], /不能被关闭/);
    const on = await incoming(app, '810590512', '~指令 开启 secret');
    assert.match(on.replies[0], /已开启.*secret/);
    assert.deepEqual(diskConfig().command.disabled, []);
    assert.deepEqual((await incoming(app, '810590512', '~sec')).replies, ['secret-ok:true']);

    // 主人插件管理：列表、停用、写盘、启用。
    const plugins = await incoming(app, '810590512', '~插件 列表');
    assert.match(plugins.replies[0], /custom\.owner/);
    const disabledPlugin = await incoming(app, '810590512', '~插件 停用 custom.owner');
    assert.match(disabledPlugin.replies[0], /已停用插件 custom\.owner/);
    assert.deepEqual(diskConfig().plugins.disabled, ['xiaoyubot.gallery', 'xiaoyubot.hotnews', 'xiaoyubot.miyou', 'xiaoyubot.bili-dynamic', 'custom.owner']);
    assert.equal(app.manager.listCommands().length, 5);
    assert.equal((await incoming(app, '10001', '~ping')).result.handled, false);
    const nonOwnerPlugin = await incoming(app, '10001', '~插件 启用 custom.owner');
    assert.equal(nonOwnerPlugin.result.handled, false);
    assert.deepEqual(diskConfig().plugins.disabled, ['xiaoyubot.gallery', 'xiaoyubot.hotnews', 'xiaoyubot.miyou', 'xiaoyubot.bili-dynamic', 'custom.owner']);
    const enabledPlugin = await incoming(app, '810590512', '~插件 启用 custom.owner');
    assert.match(enabledPlugin.replies[0], /已启用插件 custom\.owner/);
    assert.deepEqual(diskConfig().plugins.disabled, ['xiaoyubot.gallery', 'xiaoyubot.hotnews', 'xiaoyubot.miyou', 'xiaoyubot.bili-dynamic']);
    assert.deepEqual((await incoming(app, '10001', '~ping')).replies, ['pong']);
  } finally { await app.close(); }
});
