import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import plugin from '../plugins/official.miyou/lib/catalog.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const ASSETS = path.join(ROOT, 'plugins', 'official.miyou', 'assets', 'catalog');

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
  assert.deepEqual([...state.commands.keys()], [
    '武器', '原神武器', '圣遗物', '原神圣遗物', '料理', '原神料理',
    '光锥', '崩铁光锥', '遗器', '崩铁遗器', '怪物', '原神怪物', '崩铁怪物',
    '植物', '生物', '菜肴', '家具', '服饰', '友邻', '星布谷地',
  ]);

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

test('official.catalog 崩铁光锥支持名称/外号直出、重名和角色别称优先', async () => {
  const state = createCtx();
  await plugin.setup(state.ctx);

  await say(state, '~星海巡航');
  assert.equal(state.replies.at(-1).text, '崩铁光锥「星海巡航」来啦～');
  assertWebp(state.images.at(-1).image);

  await say(state, '~星神陨落');
  assert.equal(state.replies.at(-1).text, '崩铁光锥「记一位星神的陨落」来啦～');
  assertWebp(state.images.at(-1).image);

  await say(state, '~记忆');
  assert.equal(state.images.length, 0);
  assert.match(state.replies.at(-1).text, /有 2 个光锥都叫「记忆」/);
  assert.match(state.replies.at(-1).text, /记忆中的模样/);
  assert.match(state.replies.at(-1).text, /记忆的质料/);

  await say(state, '~点赞');
  assert.equal(state.replies.length, 0);
  assert.equal(state.images.length, 0);
  await say(state, '~鼹鼠党');
  assert.equal(state.replies.length, 0);
  assert.equal(state.images.length, 0);

  const liked = await state.commands.get('光锥').handler({}, '点赞');
  assert.equal(liked.text, '崩铁光锥「点个关注吧！」来啦～');
  assertWebp(liked.image);
  const mole = await state.commands.get('崩铁光锥').handler({}, '鼹鼠党');
  assert.equal(mole.text, '崩铁光锥「鼹鼠党欢迎你」来啦～');
  assertWebp(mole.image);

  const full = await state.commands.get('光锥').handler({}, '星海巡航');
  assertWebp(full.image);
  assert.match(await state.commands.get('光锥').handler({}, ''), /用法/);
  assert.match(await state.commands.get('光锥').handler({}, '不存在的光锥'), /没有找到/);
});

test('official.catalog 崩铁遗器支持直出/旧写法、冲突与跨游戏优先级', async () => {
  const state = createCtx();
  await plugin.setup(state.ctx);

  await say(state, '~过客');
  assert.equal(state.replies.at(-1).text, '崩铁遗器「云无留迹的过客」来啦～');
  assertWebp(state.images.at(-1).image);

  await say(state, '~诗人');
  assert.equal(state.replies.at(-1).text, '崩铁遗器「哀歌覆国的诗人」来啦～');
  assertWebp(state.images.at(-1).image);

  // 原神已有同名简称时，直出仍按自用顺序走原神圣遗物/武器
  await say(state, '~风套');
  assert.equal(state.replies.at(-1).text, '原神圣遗物「翠绿之影」来啦～');
  await say(state, '~乐园');
  assert.equal(state.replies.at(-1).text, '原神圣遗物「乐园遗落之花」来啦～');
  await say(state, '~信使');
  assert.equal(state.replies.at(-1).text, '原神武器「信使」来啦～');

  // 与角色别称冲突的简称不做直出，显式命令仍可查
  for (const word of ['少女', '塔利亚', '零号', '救世主']) {
    await say(state, `~${word}`);
    assert.equal(state.replies.length, 0, `${word} should not direct`);
    assert.equal(state.images.length, 0, `${word} should not send image`);
  }

  const talia = await state.commands.get('遗器').handler({}, '塔利亚');
  assert.equal(talia.text, '崩铁遗器「盗贼公国塔利亚」来啦～');
  assertWebp(talia.image);
  const girl = await state.commands.get('崩铁遗器').handler({}, '少女');
  assert.equal(girl.text, '崩铁遗器「闪耀功勋的魔法少女」来啦～');
  assertWebp(girl.image);
  const wind = await state.commands.get('遗器').handler({}, '风套');
  assert.equal(wind.text, '崩铁遗器「晨昏交界的翔鹰」来啦～');
  assertWebp(wind.image);
  const paradise = await state.commands.get('遗器').handler({}, '乐园');
  assert.match(paradise, /有 2 套遗器都叫「乐园」/);
  assert.match(paradise, /奇想蕉乐园/);
  assert.match(paradise, /妖精织梦的乐园/);
  assert.match(await state.commands.get('遗器').handler({}, ''), /用法/);
  assert.match(await state.commands.get('遗器').handler({}, '不存在的遗器'), /没有找到/);
});

test('official.catalog 原神怪物支持名称直出、与料理/角色别称冲突与显式写法', async () => {
  const state = createCtx();
  await plugin.setup(state.ctx);

  await say(state, '~若陀龙王');
  assert.equal(state.replies.at(-1).text, '原神怪物「若陀龙王」来啦～');
  assertWebp(state.images.at(-1).image);

  await say(state, '~火深渊法师');
  assert.equal(state.replies.at(-1).text, '原神怪物「火深渊法师」来啦～');
  assertWebp(state.images.at(-1).image);

  // 同名异种的异种魔兽只保留一张同名称卡；单字名不直出，但显式命令可用
  await say(state, '~重甲蟹');
  assert.equal(state.replies.at(-1).text, '原神怪物「重甲蟹」来啦～');
  await say(state, '~狐');
  assert.equal(state.replies.length, 0);
  assert.equal(state.images.length, 0);
  const fox = await state.commands.get('怪物').handler({}, '狐');
  assert.equal(fox.text, '原神怪物「狐」来啦～');
  assertWebp(fox.image);

  // 与料理同名的「黄金蟹」按自用顺序先走料理，显式 ~怪物 才查怪物
  await say(state, '~黄金蟹');
  assert.equal(state.replies.at(-1).text, '原神料理「美味的黄金蟹」来啦～');
  const crab = await state.commands.get('怪物').handler({}, '黄金蟹');
  assert.equal(crab.text, '原神怪物「黄金蟹」来啦～');
  assertWebp(crab.image);

  // 「柴犬」同时是五郎的角色别称，直出不触发，显式命令仍可查
  await say(state, '~柴犬');
  assert.equal(state.replies.length, 0);
  assert.equal(state.images.length, 0);
  const dog = await state.commands.get('原神怪物').handler({}, '柴犬');
  assert.equal(dog.text, '原神怪物「柴犬」来啦～');
  assertWebp(dog.image);

  assert.match(await state.commands.get('怪物').handler({}, ''), /用法/);
  assert.match(await state.commands.get('怪物').handler({}, '不存在的怪物'), /没有找到/);
});

test('official.catalog 崩铁怪物支持名称直出、角色名优先与旧写法', async () => {
  const state = createCtx();
  await plugin.setup(state.ctx);

  await say(state, '~银鬃近卫');
  assert.equal(state.replies.at(-1).text, '崩铁怪物「银鬃近卫」来啦～');
  assertWebp(state.images.at(-1).image);
  await say(state, '~可可利亚');
  assert.equal(state.replies.at(-1).text, '崩铁怪物「可可利亚」来啦～');
  assertWebp(state.images.at(-1).image);

  // 角色名/别称优先，直出不触发怪物图鉴
  for (const word of ['史瓦罗', '布洛妮娅', '杰帕德', '流浪者', '银枝']) {
    await say(state, `~${word}`);
    assert.equal(state.replies.length, 0, `${word} should not direct`);
    assert.equal(state.images.length, 0, `${word} should not send image`);
  }

  const steller = await state.commands.get('崩铁怪物').handler({}, '史瓦罗');
  assert.equal(steller.text, '崩铁怪物「史瓦罗」来啦～');
  assertWebp(steller.image);
  const bronya = await state.commands.get('崩铁怪物').handler({}, '布洛妮娅');
  assert.equal(bronya.text, '崩铁怪物「布洛妮娅」来啦～');
  assertWebp(bronya.image);
  const starRail = await state.commands.get('崩铁怪物').handler({}, '可可利亚');
  assertWebp(starRail.image);
  assert.match(await state.commands.get('崩铁怪物').handler({}, ''), /用法/);
  assert.match(await state.commands.get('崩铁怪物').handler({}, '不存在的怪物'), /没有找到/);
});

test('official.catalog 星布谷地支持六类图鉴与名称自动匹配', async () => {
  const state = createCtx();
  await plugin.setup(state.ctx);

  const plant = await state.commands.get('植物').handler({}, '胡萝卜');
  assert.equal(plant.text, '星布谷地植物「胡萝卜」来啦～');
  assertWebp(plant.image);
  const creature = await state.commands.get('生物').handler({}, '机械虾');
  assert.equal(creature.text, '星布谷地生物「机械虾」来啦～');
  assertWebp(creature.image);
  const dish = await state.commands.get('菜肴').handler({}, '时蔬烧烤派对');
  assert.equal(dish.text, '星布谷地菜肴「时蔬烧烤派对」来啦～');
  assertWebp(dish.image);
  const furniture = await state.commands.get('家具').handler({}, '塔法繁英地毯');
  assert.equal(furniture.text, '星布谷地家具「塔法繁英地毯」来啦～');
  assertWebp(furniture.image);
  const outfit = await state.commands.get('服饰').handler({}, '勤咖工匠靴');
  assert.equal(outfit.text, '星布谷地服饰「勤咖工匠靴」来啦～');
  assertWebp(outfit.image);
  const friend = await state.commands.get('友邻').handler({}, '云果');
  assert.equal(friend.text, '星布谷地友邻「云果」来啦～');
  assertWebp(friend.image);

  const autoFriend = await state.commands.get('星布谷地').handler({}, '云果');
  assert.equal(autoFriend.text, '星布谷地友邻「云果」来啦～');
  assertWebp(autoFriend.image);
  const autoPlant = await state.commands.get('星布谷地').handler({}, '植物 胡萝卜');
  assert.equal(autoPlant.text, '星布谷地植物「胡萝卜」来啦～');
  assertWebp(autoPlant.image);
  const autoDish = await state.commands.get('星布谷地').handler({}, '菜肴 时蔬烧烤派对');
  assert.equal(autoDish.text, '星布谷地菜肴「时蔬烧烤派对」来啦～');
  assertWebp(autoDish.image);

  assert.match(await state.commands.get('星布谷地').handler({}, '植物'), /用法/);
  assert.match(await state.commands.get('星布谷地').handler({}, ''), /用法/);
  assert.match(await state.commands.get('植物').handler({}, ''), /用法/);
  assert.match(await state.commands.get('星布谷地').handler({}, '一叶竹溪'), /没找到/);
  assert.match(await state.commands.get('星布谷地').handler({}, '友邻预设'), /没找到/);
  assert.match(await state.commands.get('星布谷地').handler({}, '不存在的植物'), /没找到/);
});

test('official.catalog 索引数量与 WebP 成品完整', () => {
  const expected = {
    'gs-weapons': 260, 'gs-artifacts': 65, 'gs-foods': 1014,
    'sr-weapons': 172, 'sr-artifacts': 64,
    'gs-monsters': 576, 'sr-monsters': 295,
    'xbgd-plants': 265, 'xbgd-creatures': 269, 'xbgd-dishes': 160,
    'xbgd-furniture': 1051, 'xbgd-outfits': 744, 'xbgd-friends': 11,
  };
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
