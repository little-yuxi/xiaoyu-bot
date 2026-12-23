import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import plugin from '../plugins/official.guide/index.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const CARD_ROOT = path.join(ROOT, 'plugins', 'official.guide', 'assets', 'cards');

function createCtx() {
  const commands = new Map();
  const warnings = [];
  return {
    commands,
    warnings,
    ctx: {
      command(name, def) { commands.set(name, { name, ...def }); },
      logger: { warn(...args) { warnings.push(args); } },
    },
  };
}

test('official.guide 注册四个指令并带出 WebP 攻略卡', async () => {
  const { commands, ctx } = createCtx();
  await plugin.setup(ctx);
  assert.deepEqual([...commands.keys()], ['攻略', '原神攻略', '崩铁攻略', '绝区零攻略']);

  const woman = await commands.get('攻略').handler({}, '女皇');
  assert.equal(woman.text, '原神「安娜丝塔夏」的攻略来啦～');
  assert.equal(woman.image.contentType, 'image/webp');
  assert.equal(woman.image.buffer.subarray(0, 4).toString(), 'RIFF');
  assert.equal(woman.image.buffer.subarray(8, 12).toString(), 'WEBP');

  const fixed = await commands.get('绝区零攻略').handler({}, '艾莲');
  assert.equal(fixed.text, '绝区零「艾莲」的攻略来啦～');
  assert.equal(fixed.image.contentType, 'image/webp');

  const noArgs = await commands.get('攻略').handler({}, '');
  assert.match(noArgs, /~攻略 女皇/);
  const notFound = await commands.get('攻略').handler({}, '不存在的角色');
  assert.match(notFound, /还没有找到/);
});

test('official.guide 重名会给出游戏选项，支持前缀统称', async () => {
  const { commands, ctx } = createCtx();
  await plugin.setup(ctx);

  const ellen = await commands.get('攻略').handler({}, '艾莲');
  assert.equal(typeof ellen, 'string');
  assert.match(ellen, /崩铁·艾莲/);
  assert.match(ellen, /绝区零·艾莲/);

  const traveler = await commands.get('崩铁攻略').handler({}, '开拓者');
  assert.equal(typeof traveler, 'string');
  assert.match(traveler, /开拓者•同谐/);
  assert.match(traveler, /开拓者•毁灭/);

  const withGame = await commands.get('攻略').handler({}, '钟离 原神');
  assert.equal(withGame.text, '原神「钟离」的攻略来啦～');

  const zzzWithGame = await commands.get('攻略').handler({}, '原神 女皇');
  assert.equal(zzzWithGame.text, '原神「安娜丝塔夏」的攻略来啦～');
});

test('official.guide 的每张索引卡都有对应的 WebP 文件', () => {
  const raw = JSON.parse(fs.readFileSync(path.join(CARD_ROOT, 'manifest.json'), 'utf8'));
  assert.equal(raw.cards.length, 293);
  for (const card of raw.cards) {
    const file = path.join(CARD_ROOT, card.file);
    assert.ok(fs.existsSync(file), `missing ${card.file}`);
    assert.equal(fs.readFileSync(file).subarray(8, 12).toString(), 'WEBP', `bad webp ${card.file}`);
  }
});
