import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createApp } from '../src/app.mjs';
import { PluginHost } from '../src/plugin-host.mjs';

const logger = { debug() {}, info() {}, warn() {}, error() {}, child() { return this; } };

function writePlugin(root, id, manifest, code) {
  const dir = path.join(root, id);
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, 'plugin.json'), JSON.stringify(manifest));
  fs.writeFileSync(path.join(dir, 'index.mjs'), code);
}

function makePluginsDir() {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'yc-group-plugins-'));
  writePlugin(root, 'custom.groupdemo', {
    id: 'custom.groupdemo', name: '群管测试', version: '0.1.0', apiVersion: '1',
    entry: './index.mjs', permissions: ['messages:read', 'messages:send', 'storage:own', 'group:manage'],
  }, `
export default {
  setup(ctx) {
    ctx.command('groupdemo', {
      handler: async (message) => {
        const groupId = message.groupId;
        await ctx.group.deleteMessage(groupId, '7001');
        await ctx.group.ban(groupId, '200', 60);
        await ctx.group.unban(groupId, '200');
        await ctx.group.kick(groupId, '200', { rejectAddRequest: true });
        const info = await ctx.group.memberInfo(groupId, '200');
        return JSON.stringify(info);
      },
    });
    ctx.on('notice', (event) => {
      ctx.storage.set('notice', { noticeType: event.noticeType, groupId: event.groupId, userId: event.userId });
    });
    ctx.on('message.group', (message) => { ctx.storage.set('groupText', message.text); });
    ctx.on('message.private', (message) => { ctx.storage.set('privateText', message.text); });
  },
};
`);
  writePlugin(root, 'custom.nogrp', {
    id: 'custom.nogrp', name: '无权限测试', version: '0.1.0', apiVersion: '1',
    entry: './index.mjs', permissions: ['messages:read', 'messages:send'],
  }, `
export default {
  setup(ctx) {
    ctx.command('nogroup', {
      handler: async (message) => {
        try {
          await ctx.group.ban(message.groupId, '200', 60);
          return 'unexpected-ok';
        } catch (err) {
          return err.message;
        }
      },
    });
  },
};
`);
  return root;
}

async function boot(extraConfig, pluginsDir) {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'yc-group-app-'));
  const configPath = path.join(tmp, 'config.json');
  fs.writeFileSync(configPath, JSON.stringify({
    server: { host: '127.0.0.1', port: 0 },
    access: { allowAll: true, allowPrivate: true, allowedUsers: [], allowedGroups: [] },
    ...extraConfig,
  }));
  const app = await createApp({ configPath, dataDir: path.join(tmp, 'data'), adminToken: 'unit-token', logger, pluginsDir });
  return { app, tmp };
}

test('插件 ctx.group 能调用群管动作并记录 mock 动作', async () => {
  const pluginsDir = makePluginsDir();
  const { app, tmp } = await boot({}, pluginsDir);
  try {
    await app.handleIncoming({ platform: 'mock', groupId: '10001', userId: '20002', messageId: 'm1', text: '~groupdemo' });
    const actions = app.adapter.drainActions();
    assert.deepEqual(actions.map((a) => a.action), ['deleteMessage', 'banGroupMember', 'banGroupMember', 'kickGroupMember']);
    assert.equal(actions[0].messageId, '7001');
    assert.equal(actions[1].durationSeconds, 60);
    assert.equal(actions[2].durationSeconds, 0);
    assert.equal(actions[3].rejectAddRequest, true);
    const replies = app.adapter.drain();
    const last = replies.at(-1);
    assert.equal(JSON.parse(last.text).role, 'member');
    assert.equal(JSON.parse(last.text).groupId, '10001');

    assert.equal(app.storage.pluginStore('custom.groupdemo').get('groupText'), '~groupdemo');
    await app.handleIncoming({ platform: 'mock', userId: '20002', text: '你好' });
    assert.equal(app.storage.pluginStore('custom.groupdemo').get('privateText'), '你好');
  } finally {
    await app.close();
    fs.rmSync(tmp, { recursive: true, force: true });
    fs.rmSync(pluginsDir, { recursive: true, force: true });
  }
});

test('群通知进插件，mock 消息别名和权限拒绝生效', async () => {
  const pluginsDir = makePluginsDir();
  const { app, tmp } = await boot({}, pluginsDir);
  try {
    const result = await app.handleIncomingEvent({
      platform: 'qq', kind: 'notice', noticeType: 'group_increase', groupId: '10001', userId: '20002',
    });
    assert.equal(result.ok, true);
    assert.deepEqual(app.storage.pluginStore('custom.groupdemo').get('notice'), {
      noticeType: 'group_increase', groupId: '10001', userId: '20002',
    });
    await app.handleIncoming({ platform: 'mock', groupId: '10001', userId: '20002', text: '~nogroup' });
    const reply = app.adapter.drain().at(-1);
    assert.match(reply.text, /未声明权限: group:manage/);
  } finally {
    await app.close();
    fs.rmSync(tmp, { recursive: true, force: true });
    fs.rmSync(pluginsDir, { recursive: true, force: true });
  }
});

test('非 mock 群事件只接受白名单群，PluginHost 群操作白名单判断一致', async () => {
  const pluginsDir = makePluginsDir();
  const { app, tmp } = await boot({ access: { allowAll: false, allowPrivate: true, allowedUsers: [], allowedGroups: ['10001'] } }, pluginsDir);
  try {
    const denied = await app.handleIncomingEvent({ platform: 'qq', kind: 'notice', noticeType: 'group_increase', groupId: '99999', userId: '1' });
    assert.equal(denied.denied, true);
    const accepted = await app.handleIncomingEvent({ platform: 'qq', kind: 'notice', noticeType: 'group_increase', groupId: '10001', userId: '2' });
    assert.equal(accepted.handled, true);
    assert.equal(app.storage.pluginStore('custom.groupdemo').get('notice').groupId, '10001');
    const fakeOneBot = { config: { access: { allowAll: false, allowedGroups: ['10001'] }, adapter: { type: 'onebot' } } };
    assert.equal(PluginHost.prototype.isGroupAllowed.call(fakeOneBot, '10001'), true);
    assert.equal(PluginHost.prototype.isGroupAllowed.call(fakeOneBot, '99999'), false);
    assert.equal(PluginHost.prototype.isGroupAllowed.call({ config: { access: { allowAll: true }, adapter: { type: 'onebot' } } }, '99999'), true);
    assert.equal(PluginHost.prototype.isGroupAllowed.call({ config: { access: { allowAll: false }, adapter: { type: 'mock' } } }, '99999'), true);
  } finally {
    await app.close();
    fs.rmSync(tmp, { recursive: true, force: true });
    fs.rmSync(pluginsDir, { recursive: true, force: true });
  }
});
