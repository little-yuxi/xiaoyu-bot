import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {
  ACCESS_ID_RE,
  configForDisk,
  loadConfig,
  loadOfficialCredentials,
  normalizeAccessId,
  officialCredentialsFile,
  saveConfig,
  saveOfficialCredentials,
} from '../src/config.mjs';
import {
  OfficialAdapter,
  createOfficialAdapter,
  normalizeOfficialMessage,
} from '../src/adapters/official.mjs';

const logger = { debug() {}, info() {}, warn() {}, error() {} };
const OPENID = '0a1b2c3d4e5f60718293a4b5c6d7e8f9';

class FakeBot {
  constructor() {
    this.listeners = new Map();
    this.sent = [];
    this.started = false;
    this.stopped = false;
    this.run = new Promise((resolve) => { this.resolveRun = resolve; });
  }

  on(event, fn) {
    if (!this.listeners.has(event)) this.listeners.set(event, []);
    this.listeners.get(event).push(fn);
    return this;
  }

  emit(event, ...args) {
    for (const fn of this.listeners.get(event) || []) fn(...args);
  }

  start() {
    this.started = true;
    return this.run;
  }

  stop() {
    this.stopped = true;
    this.resolveRun();
    return Promise.resolve();
  }

  async sendText(target, text) {
    this.sent.push({ kind: 'text', target, text });
    return { id: 'fake-text' };
  }

  async sendImage(target, image) {
    this.sent.push({ kind: 'image', target, image });
    return { id: 'fake-image' };
  }
}

const tick = () => new Promise((resolve) => setImmediate(resolve));

test('normalizeOfficialMessage 只归一化单聊和群聊', () => {
  const c2c = {
    kind: 'c2c',
    author: { id: OPENID },
    content: '你好',
    messageId: 'm-c2c',
  };
  const msg = normalizeOfficialMessage(c2c);
  assert.deepEqual(msg, {
    platform: 'qq',
    kind: 'message',
    userId: OPENID,
    groupId: null,
    messageId: 'm-c2c',
    nickname: '',
    text: '你好',
    raw: c2c,
  });
  const group = normalizeOfficialMessage({
    kind: 'group',
    author: { id: OPENID, name: '群友' },
    groupOpenid: 'ABCDEF0123456789ABCDEF0123456789',
    content: '~help',
    messageId: 'm-group',
  });
  assert.equal(group.groupId, 'ABCDEF0123456789ABCDEF0123456789');
  assert.equal(group.nickname, '群友');
  assert.equal(normalizeOfficialMessage({ kind: 'guild', author: { id: 'x' } }), null);
  assert.equal(normalizeOfficialMessage({ kind: 'dm', author: { id: 'x' } }), null);
  assert.equal(normalizeOfficialMessage({ kind: 'group', author: { id: 'x' }, groupOpenid: '' }), null);
  assert.equal(normalizeOfficialMessage(null), null);
});

test('OfficialAdapter 启动、状态切换、收消息与回复', async () => {
  const bot = new FakeBot();
  let factoryOptions = null;
  const received = [];
  const adapter = createOfficialAdapter({
    appId: '1906823973',
    appSecret: 'fake-secret',
    markdownSupport: true,
    logger,
    onMessage: async (message) => { received.push(message); },
    botFactory: async (options) => { factoryOptions = options; return bot; },
  });
  const startP = adapter.start();
  await tick();
  assert.equal(bot.started, true);
  assert.equal(factoryOptions.appId, '1906823973');
  assert.equal(factoryOptions.markdownSupport, true);
  assert.equal(adapter.status().state, 'connecting');
  bot.emit('ready');
  await startP;
  assert.equal(adapter.status().state, 'connected');
  assert.ok(adapter.status().connectedAt);

  bot.emit('connection', 'resuming');
  assert.equal(adapter.status().state, 'reconnecting');
  bot.emit('resumed');
  assert.equal(adapter.status().state, 'connected');
  bot.emit('connection', 'disconnected');
  bot.emit('disconnected', { message: 'network down' });
  assert.equal(adapter.status().state, 'disconnected');
  assert.equal(adapter.status().lastError, '连接已断开：network down');
  bot.emit('error', new Error('boom'));
  assert.match(adapter.status().lastError, /boom/);
  bot.emit('ready');
  assert.equal(adapter.status().lastError, '');

  const c2cRaw = {
    kind: 'c2c',
    author: { id: OPENID, name: '主人' },
    content: '~help',
    messageId: 'm1',
    replyTarget: { scope: 'c2c', targetId: 'C2C-TARGET', msgId: 'M1' },
  };
  bot.emit('message', {}, c2cRaw);
  await tick();
  assert.equal(received.length, 1);
  assert.equal(received[0].platform, 'qq');
  assert.equal(received[0].userId, OPENID);
  assert.equal(received[0].nickname, '主人');
  assert.equal(received[0].text, '~help');
  assert.equal(received[0].raw, c2cRaw);

  await adapter.sendMessage(received[0], '这是回复');
  assert.deepEqual(bot.sent[0], {
    kind: 'text',
    target: { scope: 'c2c', targetId: 'C2C-TARGET', msgId: 'M1' },
    text: '这是回复',
  });
  const buffer = Buffer.from([1, 2, 3]);
  await adapter.sendImage(received[0], { buffer });
  assert.deepEqual(bot.sent[1], {
    kind: 'image',
    target: { scope: 'c2c', targetId: 'C2C-TARGET', msgId: 'M1' },
    image: { buffer },
  });

  const groupRaw = {
    kind: 'group',
    author: { id: OPENID },
    groupOpenid: 'GROUP-OPENID',
    content: '@小鱼 你好',
    messageId: 'm2',
  };
  bot.emit('message', {}, groupRaw);
  await tick();
  assert.equal(received.length, 2);
  assert.equal(received[1].groupId, 'GROUP-OPENID');
  await adapter.sendMessage(received[1], '群回复');
  assert.deepEqual(bot.sent[2].target, { scope: 'group', targetId: 'GROUP-OPENID', msgId: 'm2' });

  await adapter.stop();
  assert.equal(adapter.status().state, 'stopped');
  assert.equal(bot.stopped, true);
  assert.equal(adapter.bot, null);
});

test('OfficialAdapter 缺少凭据或 SDK 启动失败时报清楚错误', async () => {
  let called = false;
  const missing = new OfficialAdapter({
    appId: '',
    appSecret: 's',
    logger,
    botFactory: async () => { called = true; },
  });
  await assert.rejects(() => missing.start(), /adapter\.type=official 时必须设置 adapter\.appId/);
  assert.equal(called, false);

  const broken = {
    on() {},
    start: () => Promise.reject(new Error('bad secret')),
    stop() {},
  };
  const adapter = createOfficialAdapter({
    appId: 'appid',
    appSecret: 'secret',
    logger,
    botFactory: async () => broken,
  });
  await assert.rejects(() => adapter.start(), /官方机器人运行失败：bad secret/);
  assert.equal(adapter.status().state, 'disconnected');
  assert.match(adapter.status().lastError, /bad secret/);
});

test('配置支持官方 AppID/AppSecret 环境变量，AppSecret 不落盘', () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'yc-official-config-'));
  const configPath = path.join(tmp, 'config.json');
  const cfg = loadConfig({
    configPath,
    env: {
      XIAOYU_BOT_APP_ID: ' 1906823973 ',
      XIAOYU_BOT_APP_SECRET: 's3cret',
      XIAOYU_BOT_ADAPTER: 'official',
      XIAOYU_BOT_OWNER_USERS: '',
    },
  });
  assert.equal(cfg.adapter.type, 'official');
  assert.equal(cfg.adapter.appId, '1906823973');
  assert.equal(cfg.adapter.appSecret, 's3cret');
  assert.equal(cfg.adapter.markdownSupport, false);
  assert.equal(configForDisk(cfg).adapter.appSecret, '');

  saveConfig(configPath, cfg);
  const disk = JSON.parse(fs.readFileSync(configPath, 'utf8'));
  assert.equal(disk.adapter.type, 'official');
  assert.equal(disk.adapter.appId, '1906823973');
  assert.equal('appSecret' in disk.adapter, true);
  assert.equal(disk.adapter.appSecret, '');

  assert.equal(ACCESS_ID_RE.test(OPENID), true);
  assert.equal(ACCESS_ID_RE.test('810590512'), true);
  assert.equal(normalizeAccessId(OPENID), OPENID.toUpperCase());
});

test('官方机器人凭据单独保存为 0600，且不写进 config.json', () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'yc-official-cred-'));
  const dataDir = path.join(tmp, 'data');
  assert.equal(loadOfficialCredentials(dataDir), null);
  const file = saveOfficialCredentials(dataDir, { appId: ' 1906823973 ', appSecret: ' page-secret ' });
  assert.equal(file, officialCredentialsFile(dataDir));
  assert.equal(fs.statSync(file).mode & 0o777, 0o600);
  assert.deepEqual(loadOfficialCredentials(dataDir), { appId: '1906823973', appSecret: 'page-secret' });

  const configPath = path.join(tmp, 'config.json');
  const cfg = loadConfig({
    configPath,
    env: { XIAOYU_BOT_APP_ID: 'env-app', XIAOYU_BOT_APP_SECRET: 'env-secret', XIAOYU_BOT_ADAPTER: 'official' },
  });
  saveConfig(configPath, cfg);
  const disk = JSON.parse(fs.readFileSync(configPath, 'utf8'));
  assert.equal(disk.adapter.appId, 'env-app');
  assert.equal(disk.adapter.appSecret, '');
  assert.equal(fs.readFileSync(configPath, 'utf8').includes('page-secret'), false);
  assert.equal(fs.readFileSync(configPath, 'utf8').includes('env-secret'), false);
});
