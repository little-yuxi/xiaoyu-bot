import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import plugin from '../plugins/official.catalog/index.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const CARD_ROOT = path.join(ROOT, 'plugins', 'official.catalog', 'assets', 'gs-weapons');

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

test('official.catalog 支持 ~武器名直出与显式命令，发 WebP 图鉴卡', async () => {
  const state = createCtx();
  await plugin.setup(state.ctx);
  assert.equal(state.listeners.has('message'), true);
  assert.deepEqual([...state.commands.keys()], ['武器', '原神武器']);

  await say(state, '~雾切');
  assert.equal(state.replies.at(-1).text, '原神武器「雾切之回光」来啦～');
  assert.equal(state.images.at(-1).image.contentType, 'image/webp');
  assert.equal(state.images.at(-1).image.buffer.subarray(0, 4).toString('ascii'), 'RIFF');
  assert.equal(state.images.at(-1).image.buffer.subarray(8, 12).toString('ascii'), 'WEBP');

  await say(state, '~天空弓');
  assert.equal(state.replies.at(-1).text, '原神武器「天空之翼」来啦～');
  assert.equal(state.images.length, 1);

  const explicit = await state.commands.get('武器').handler({}, '雾切');
  assert.equal(explicit.text, '原神武器「雾切之回光」来啦～');
  assert.equal(explicit.image.contentType, 'image/webp');
  const legacy = await state.commands.get('原神武器').handler({}, '天空之翼');
  assert.equal(legacy.image.contentType, 'image/webp');
});

test('official.catalog 处理重名、未找到与角色别称优先', async () => {
  const state = createCtx();
  await plugin.setup(state.ctx);

  await say(state, '~一心传');
  assert.equal(state.images.length, 0);
  assert.match(state.replies.at(-1).text, /「一心传」名刀/);
  assert.match(state.replies.at(-1).text, /笼钓瓶一心/);

  await say(state, '~猎人不触发');
  assert.equal(state.replies.length, 0);
  assert.equal(state.images.length, 0);
  await say(state, '~猎人');
  assert.equal(state.replies.length, 0);
  assert.equal(state.images.length, 0);

  const hunter = await state.commands.get('武器').handler({}, '猎人');
  assert.equal(hunter.text, '原神武器「猎人之径」来啦～');

  assert.match(await state.commands.get('武器').handler({}, '不存在的武器'), /没有找到/);
  assert.match(await state.commands.get('武器').handler({}, ''), /用法/);
  await say(state, '~不存在的武器');
  assert.equal(state.images.length, 0);
});

test('official.catalog 索引 260 张武器图鉴均为 WebP 成品', () => {
  const raw = JSON.parse(fs.readFileSync(path.join(CARD_ROOT, 'manifest.json'), 'utf8'));
  assert.equal(raw.cards.length, 260);
  for (const card of raw.cards) {
    const file = path.join(CARD_ROOT, card.file);
    assert.ok(fs.existsSync(file), `missing ${card.file}`);
    const stat = fs.statSync(file);
    assert.ok(stat.size > 10000, `too small ${card.file}`);
    const fd = fs.openSync(file, 'r');
    const head = Buffer.alloc(16);
    fs.readSync(fd, head, 0, 16, 0);
    fs.closeSync(fd);
    assert.equal(head.subarray(0, 4).toString('ascii'), 'RIFF', `bad riff ${card.file}`);
    assert.equal(head.subarray(8, 12).toString('ascii'), 'WEBP', `bad webp ${card.file}`);
    assert.match(card.file, /\.webp$/);
  }
});
