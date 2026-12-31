import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import plugin from '../plugins/official.miyou/lib/guide.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const CARD_ROOT = path.join(ROOT, 'plugins', 'official.miyou', 'assets', 'guide', 'cards');

function createCtx() {
  const commands = new Map();
  const listeners = new Map();
  const replies = [];
  const images = [];
  const warnings = [];
  return {
    commands,
    listeners,
    replies,
    images,
    warnings,
    ctx: {
      command(name, def) { commands.set(name, { name, ...def }); },
      on(event, handler) { listeners.set(event, handler); },
      async reply(message, text) { replies.push({ message, text }); },
      async sendImage(message, image) { images.push({ message, image }); },
      logger: { warn(...args) { warnings.push(args); } },
    },
  };
}

async function say(state, text) {
  state.replies.length = 0;
  state.images.length = 0;
  await state.listeners.get('message')({ text });
  return state;
}

test('official.guide 支持 ~角色名攻略 与 ~游戏名角色名攻略，发 WebP 攻略卡', async () => {
  const state = createCtx();
  await plugin.setup(state.ctx);
  assert.equal(state.listeners.has('message'), true);
  assert.deepEqual([...state.commands.keys()], ['攻略', '原神攻略', '崩铁攻略', '绝区零攻略']);

  await say(state, '~女皇攻略');
  assert.equal(state.replies.at(-1).text, '原神「安娜丝塔夏」的攻略来啦～');
  assert.equal(state.images.at(-1).image.contentType, 'image/webp');
  assert.equal(state.images.at(-1).image.buffer.subarray(0, 4).toString(), 'RIFF');

  await say(state, '~原神 女皇 攻略');
  assert.equal(state.images.at(-1).image.contentType, 'image/webp');

  await say(state, '~崩铁艾莲攻略');
  assert.equal(state.replies.at(-1).text, '崩铁「艾莲」的攻略来啦～');
  assert.equal(state.images.at(-1).image.contentType, 'image/webp');

  await say(state, '~绝区零艾莲攻略');
  assert.equal(state.replies.at(-1).text, '绝区零「艾莲」的攻略来啦～');
  assert.equal(state.images.at(-1).image.contentType, 'image/webp');
});

test('official.guide 新写法也能提示重名、形态与未找到', async () => {
  const state = createCtx();
  await plugin.setup(state.ctx);

  await say(state, '~艾莲攻略');
  assert.equal(state.images.length, 0);
  assert.match(state.replies.at(-1).text, /崩铁·艾莲/);
  assert.match(state.replies.at(-1).text, /绝区零·艾莲/);
  assert.match(state.replies.at(-1).text, /~崩铁艾莲攻略/);
  assert.match(state.replies.at(-1).text, /~绝区零艾莲攻略/);

  await say(state, '~开拓者攻略');
  assert.equal(state.images.length, 0);
  assert.match(state.replies.at(-1).text, /开拓者•同谐/);
  assert.match(state.replies.at(-1).text, /开拓者•毁灭/);

  await say(state, '~雷霆嘎巴攻略');
  assert.equal(state.images.length, 0);
  assert.match(state.replies.at(-1).text, /还没有找到/);
});

test('official.guide 保留旧前缀写法兼容', async () => {
  const state = createCtx();
  await plugin.setup(state.ctx);

  const woman = await state.commands.get('攻略').handler({}, '女皇');
  assert.equal(woman.text, '原神「安娜丝塔夏」的攻略来啦～');
  assert.equal(woman.image.contentType, 'image/webp');
  assert.equal(woman.image.buffer.subarray(0, 4).toString(), 'RIFF');

  const fixed = await state.commands.get('绝区零攻略').handler({}, '艾莲');
  assert.equal(fixed.text, '绝区零「艾莲」的攻略来啦～');
  assert.equal(fixed.image.contentType, 'image/webp');

  const noArgs = await state.commands.get('攻略').handler({}, '');
  assert.match(noArgs, /~角色名攻略/);
  const notFound = await state.commands.get('攻略').handler({}, '不存在的角色');
  assert.match(notFound, /还没有找到/);
});

test('official.guide 每张索引卡都是 1360px WebP 成品', () => {
  const raw = JSON.parse(fs.readFileSync(path.join(CARD_ROOT, 'manifest.json'), 'utf8'));
  assert.equal(raw.cards.length, 293);
  for (const card of raw.cards) {
    const file = path.join(CARD_ROOT, card.file);
    assert.ok(fs.existsSync(file), `missing ${card.file}`);
    const stat = fs.statSync(file);
    assert.ok(stat.size > 100000, `too small ${card.file}`);
    const fd = fs.openSync(file, 'r');
    const head = Buffer.alloc(30);
    fs.readSync(fd, head, 0, 30, 0);
    fs.closeSync(fd);
    assert.equal(head.subarray(0, 4).toString(), 'RIFF', `bad webp ${card.file}`);
    assert.equal(head.subarray(8, 12).toString(), 'WEBP', `bad webp ${card.file}`);
    const fourcc = head.subarray(12, 16).toString();
    let width = 0;
    if (fourcc === 'VP8X') width = 1 + (head[24] | (head[25] << 8) | (head[26] << 16));
    else if (fourcc === 'VP8 ') width = head.readUInt16LE(26) & 0x3fff;
    assert.equal(width, 1360, `bad width ${card.file}`);
    assert.match(card.file, /\.webp$/);
  }
});
