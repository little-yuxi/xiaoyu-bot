import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import plugin from '../plugins/official.catalog/index.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const ASSETS = path.join(ROOT, 'plugins', 'official.catalog', 'assets');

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

function assertWebp(image) {
  assert.equal(image.contentType, 'image/webp');
  assert.equal(image.buffer.subarray(0, 4).toString('ascii'), 'RIFF');
  assert.equal(image.buffer.subarray(8, 12).toString('ascii'), 'WEBP');
}

test('official.catalog 支持 ~武器名直出与显式命令，发 WebP 图鉴卡', async () => {
  const state = createCtx();
  await plugin.setup(state.ctx);
  assert.equal(state.listeners.has('message'), true);
  assert.deepEqual([...state.commands.keys()], ['武器', '原神武器', '圣遗物', '原神圣遗物', '料理', '原神料理']);

  await say(state, '~雾切');
  assert.equal(state.replies.at(-1).text, '原神武器「雾切之回光」来啦～');
  assertWebp(state.images.at(-1).image);

  await say(state, '~天空弓');
  assert.equal(state.replies.at(-1).text, '原神武器「天空之翼」来啦～');
  assert.equal(state.images.length, 1);

  const explicit = await state.commands.get('武器').handler({}, '雾切');
  assert.equal(explicit.text, '原神武器「雾切之回光」来啦～');
  assertWebp(explicit.image);
  const legacy = await state.commands.get('原神武器').handler({}, '天空之翼');
  assertWebp(legacy.image);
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

test('official.catalog 原神圣遗物支持全名/简称直出和旧写法', async () => {
  const state = createCtx();
  await plugin.setup(state.ctx);

  await say(state, '~绝缘');
  assert.equal(state.replies.at(-1).text, '原神圣遗物「绝缘之旗印」来啦～');
  assertWebp(state.images.at(-1).image);

  await say(state, '~翠绿之影');
  assert.equal(state.replies.at(-1).text, '原神圣遗物「翠绿之影」来啦～');
  assert.equal(state.images.length, 1);

  // 与角色别称冲突的「少女」「长夜」不做直出，显式命令仍可查
  await say(state, '~少女');
  assert.equal(state.replies.length, 0);
  assert.equal(state.images.length, 0);
  const blocked = await state.commands.get('圣遗物').handler({}, '少女');
  assert.equal(blocked.text, '原神圣遗物「被怜爱的少女」来啦～');

  const explicit = await state.commands.get('圣遗物').handler({}, '绝缘');
  assert.equal(explicit.text, '原神圣遗物「绝缘之旗印」来啦～');
  assertWebp(explicit.image);
  const legacy = await state.commands.get('原神圣遗物').handler({}, '绝缘之旗印');
  assertWebp(legacy.image);
  assert.match(await state.commands.get('圣遗物').handler({}, ''), /用法/);
  assert.match(await state.commands.get('圣遗物').handler({}, '不存在的套装'), /没有找到/);
});

test('official.catalog 原神料理支持默认/品质前缀/特色料理与旧写法', async () => {
  const state = createCtx();
  await plugin.setup(state.ctx);

  await say(state, '~仙跳墙');
  assert.equal(state.replies.at(-1).text, '原神料理「美味的仙跳墙」来啦～');
  assertWebp(state.images.at(-1).image);

  await say(state, '~普通的仙跳墙');
  assert.equal(state.replies.at(-1).text, '原神料理「普通的仙跳墙」来啦～');
  assertWebp(state.images.at(-1).image);

  await say(state, '~奇怪的仙跳墙');
  assert.equal(state.replies.at(-1).text, '原神料理「奇怪的仙跳墙」来啦～');
  await say(state, '~美味的仙跳墙');
  assert.equal(state.replies.at(-1).text, '原神料理「美味的仙跳墙」来啦～');

  // 特色料理只有一种成品，不加品质前缀
  await say(state, '~蒙德往事');
  assert.equal(state.replies.at(-1).text, '原神料理「蒙德往事」来啦～');
  assertWebp(state.images.at(-1).image);
  await say(state, '~「蒙德往事」');
  assert.equal(state.replies.at(-1).text, '原神料理「蒙德往事」来啦～');
  await say(state, '~美味的蒙德往事');
  assert.equal(state.images.length, 0);
  assert.equal(state.replies.length, 0);

  const explicit = await state.commands.get('料理').handler({}, '普通的两份仙跳墙');
  assert.match(explicit, /没有找到/);
  const normal = await state.commands.get('料理').handler({}, '仙跳墙');
  assert.equal(normal.text, '原神料理「美味的仙跳墙」来啦～');
  assertWebp(normal.image);
  const legacy = await state.commands.get('原神料理').handler({}, '普通的仙跳墙');
  assert.equal(legacy.text, '原神料理「普通的仙跳墙」来啦～');
});

test('official.catalog 索引数量与 WebP 成品完整', () => {
  const expected = { 'gs-weapons': 260, 'gs-artifacts': 65, 'gs-foods': 1014 };
  for (const [dir, count] of Object.entries(expected)) {
    const root = path.join(ASSETS, dir);
    const raw = JSON.parse(fs.readFileSync(path.join(root, 'manifest.json'), 'utf8'));
    assert.equal(raw.cards.length, count, `${dir} cards`);
    for (const card of raw.cards) {
      const file = path.join(root, card.file);
      assert.ok(fs.existsSync(file), `missing ${dir}/${card.file}`);
      const stat = fs.statSync(file);
      assert.ok(stat.size > 10000, `too small ${dir}/${card.file}`);
      const fd = fs.openSync(file, 'r');
      const head = Buffer.alloc(16);
      fs.readSync(fd, head, 0, 16, 0);
      fs.closeSync(fd);
      assert.equal(head.subarray(0, 4).toString('ascii'), 'RIFF', `bad riff ${dir}/${card.file}`);
      assert.equal(head.subarray(8, 12).toString('ascii'), 'WEBP', `bad webp ${dir}/${card.file}`);
      assert.match(card.file, /\.webp$/);
    }
  }
  const foods = JSON.parse(fs.readFileSync(path.join(ASSETS, 'gs-foods', 'manifest.json'), 'utf8')).cards;
  assert.equal(foods.filter((x) => x.quality).length, 909);
  assert.equal(foods.filter((x) => x.owner).length, 105);
  assert.equal(foods.filter((x) => x.name === '美味的仙跳墙').length, 1);
  assert.equal(foods.filter((x) => x.name === '普通的仙跳墙').length, 1);
  assert.equal(foods.filter((x) => x.name === '奇怪的仙跳墙').length, 1);
});
