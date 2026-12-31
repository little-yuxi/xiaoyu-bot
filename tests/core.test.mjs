import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import {
  deepMerge, sanitizePrefixes, sanitizeTheme, saveConfig, configForDisk, themeCss,
} from '../src/config.mjs';
import { parseCron, nextCronTime, Scheduler } from '../src/scheduler.mjs';
import { compareVersions, validateManifest, extractRelease, rollbackUpdate } from '../src/update.mjs';
import { resolveWithin, safeId } from '../src/storage.mjs';
import { normalizeOneBotMessage } from '../src/adapters/onebot.mjs';

const logger = { debug() {}, info() {}, warn() {}, error() {}, child() { return this; } };

test('config 深度合并不污染默认值，并拒绝原型链键', () => {
  const base = { a: { b: 1 }, list: [1] };
  const out = deepMerge(base, { a: { c: 2 }, ['__proto__']: { polluted: true } });
  assert.equal(out.a.b, 1);
  assert.equal(out.a.c, 2);
  assert.equal(base.a.c, undefined);
  assert.equal({}.polluted, undefined);
});

test('主题、前缀与磁盘配置做白名单清洗', () => {
  const t = sanitizeTheme({ accent: '#112233', background: 'url(javascript:)', radius: 999, font: 'Arial; } body{display:none}' });
  assert.equal(t.accent, '#112233');
  assert.notEqual(t.background, 'url(javascript:)');
  assert.equal(t.radius, 32);
  assert.equal(t.font.includes(';'), false);
  assert.deepEqual(sanitizePrefixes(['~', '~', '   ', '///', '/', 'long']), ['~', '///', '/']);
  const disk = configForDisk({ server: { adminToken: 'secret' }, adapter: { accessToken: 'token' } });
  assert.equal(disk.server.adminToken, '');
  assert.equal(disk.adapter.accessToken, '');
  assert.match(themeCss(t), /--yc-accent:#112233/);
});

test('resolveWithin 与 safeId 阻止路径穿越', () => {
  const base = fs.mkdtempSync(path.join(os.tmpdir(), 'yc-path-'));
  assert.throws(() => resolveWithin(base, '../etc/passwd'), /路径越界/);
  assert.throws(() => resolveWithin(base, '/etc/passwd'), /路径/);
  assert.equal(safeId('xiaoyubot.gallery'), 'xiaoyubot.gallery');
  assert.equal(safeId('../bad').includes('/'), false);
  assert.equal(safeId('../bad').includes('..'), false);
});

test('cron 解析、下一次触发计算与调度器注册/注销', () => {
  const from = new Date(2026, 11, 20, 10, 30, 5);
  const next = nextCronTime('*/15 * * * *', from);
  assert.equal(next.getMinutes(), 45);
  assert.equal(next.getHours(), 10);
  assert.equal(next.getSeconds(), 0);
  assert.throws(() => parseCron('* * *'), /5 段/);
  assert.throws(() => parseCron('61 * * * *'), /越界/);
  assert.equal(parseCron('0 12 * * 7').match(new Date(2026, 11, 20, 12, 0)), true);
  const sched = new Scheduler({ logger });
  let fired = 0;
  sched.register({ id: 't', pluginId: 'x', intervalMs: 20, handler: () => { fired += 1; } });
  return new Promise((resolve) => setTimeout(() => {
    sched.unregister('t');
    assert.ok(fired >= 1);
    assert.equal(sched.jobs.size, 0);
    resolve();
  }, 70));
});

test('版本比较与更新清单校验', () => {
  assert.equal(compareVersions('0.2.0', '0.1.9'), 1);
  assert.equal(compareVersions('1.0.0-beta.1', '1.0.0'), -1);
  assert.equal(compareVersions('1.0.0', '1.0.0'), 0);
  assert.throws(() => compareVersions('v1', '1.0.0'), /版本号/);
  const good = validateManifest({ version: '0.2.0', url: 'https://example.com/a.tgz', sha256: 'a'.repeat(64) });
  assert.equal(good.version, '0.2.0');
  assert.throws(() => validateManifest({ version: '0.2.0', url: '' }), /url/);
  assert.throws(() => validateManifest({ version: '0.2.0', url: 'x', sha256: 'abc' }), /sha256/);
});

test('更新包校验 sha256、原子切换版本、保留 previous 并支持回滚', async () => {
  const work = fs.mkdtempSync(path.join(os.tmpdir(), 'yc-update-'));
  const build = path.join(work, 'pkg');
  fs.mkdirSync(build, { recursive: true });
  const v1 = { name: 'xiaoyu-bot', version: '0.1.0' };
  const v2 = { name: 'xiaoyu-bot', version: '0.2.0' };
  const archive1 = path.join(work, 'v1.tar.gz');
  const archive2 = path.join(work, 'v2.tar.gz');
  fs.writeFileSync(path.join(build, 'package.json'), JSON.stringify(v1));
  execFileSync('tar', ['-czf', archive1, '-C', build, '.']);
  fs.writeFileSync(path.join(build, 'package.json'), JSON.stringify(v2));
  execFileSync('tar', ['-czf', archive2, '-C', build, '.']);
  const sha = (f) => createHash('sha256').update(fs.readFileSync(f)).digest('hex');
  const installDir = path.join(work, 'install');
  const m1 = { version: '0.1.0', sha256: sha(archive1) };
  const m2 = { version: '0.2.0', sha256: sha(archive2) };
  await assert.rejects(extractRelease({ archivePath: archive2, manifest: m1, installDir }), /sha256/);
  const r1 = await extractRelease({ archivePath: archive1, manifest: m1, installDir });
  assert.equal(JSON.parse(fs.readFileSync(path.join(r1.current, 'package.json'))).version, '0.1.0');
  assert.equal(r1.previous, null);
  const r2 = await extractRelease({ archivePath: archive2, manifest: m2, installDir });
  assert.equal(JSON.parse(fs.readFileSync(path.join(r2.current, 'package.json'))).version, '0.2.0');
  assert.equal(JSON.parse(fs.readFileSync(path.join(r2.previous, 'package.json'))).version, '0.1.0');
  const rb = rollbackUpdate(installDir);
  assert.equal(JSON.parse(fs.readFileSync(path.join(rb.current, 'package.json'))).version, '0.1.0');
  assert.equal(JSON.parse(fs.readFileSync(path.join(rb.previous, 'package.json'))).version, '0.2.0');
});

test('OneBot 消息归一化与 @ 训练', () => {
  const msg = normalizeOneBotMessage({
    post_type: 'message', message_type: 'group', self_id: 1, group_id: 123, user_id: 456, message_id: 99,
    sender: { nickname: '小明' },
    message: [{ type: 'at', data: { qq: '1' } }, { type: 'text', data: { text: ' ~help' } }],
  });
  assert.equal(msg.platform, 'qq');
  assert.equal(msg.groupId, '123');
  assert.equal(msg.userId, '456');
  assert.equal(msg.text.trim(), '@1 ~help');
  const privateMsg = normalizeOneBotMessage({
    post_type: 'message', message_type: 'private', self_id: 1, user_id: 456, message_id: 100, sender: { nickname: '小明' }, raw_message: 'hi',
  });
  assert.equal(privateMsg.groupId, null);
  assert.equal(privateMsg.userId, '456');
  assert.equal(normalizeOneBotMessage({ post_type: 'meta_event' }), null);
});
