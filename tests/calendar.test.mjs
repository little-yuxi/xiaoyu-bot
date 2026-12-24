import test from 'node:test';
import assert from 'node:assert/strict';
import plugin from '../plugins/official.calendar/index.mjs';
import { renderCalendarCard } from '../plugins/official.calendar/lib/render.mjs';

function sampleData() {
  const now = Date.parse('2026-12-22T12:00:00+08:00');
  const item = (title, endMs, extra = {}) => ({
    title, start: '12-20 04:00', end: '12-31 03:59', startMs: now - 86400000, endMs,
    label: '12-31 03:59 结束 · 8 天后', ongoing: true, upcoming: false, ...extra,
  });
  return {
    game: 'gs', name: '原神', nowText: '2026-12-22 12:00:00', nowMs: now,
    startText: '2026-12-16 00:00:00', endText: '2026-12-28 23:59:59',
    summary: { ongoing: [1, 2], endingSoon: [], upcoming: [3] },
    categories: [
      {
        key: 'character', label: '角色祈愿',
        items: [item('「极夜初晓时」祈愿：「霜冕昭苏·安娜丝塔夏(冰)」概率UP！', now + 86400000 * 10)],
      },
      {
        key: 'event', label: '活动',
        items: [item('「砺行修远」：勤修馈赠', now + 86400000 * 20), item('「幽境危战」活动：紊乱地脉挑战', now + 86400000 * 30, { ongoing: false, upcoming: true, label: '12-23 10:00 开始' })],
      },
    ],
  };
}

test('official.calendar 注册 ~日历 指令并提示游戏名', async () => {
  const commands = new Map();
  const ctx = {
    command(name, def) { commands.set(name, { name, ...def }); },
    fetch: globalThis.fetch,
    logger: { warn() {} },
  };
  await plugin.setup(ctx);
  const command = commands.get('日历');
  assert.equal(command.name, '日历');
  assert.deepEqual(command.aliases, ['calendar']);
  assert.match(await command.handler({}, ''), /~日历 原神/);
  assert.match(await command.handler({}, '不存在的游戏'), /~日历 原神/);
  for (const name of ['原神日历', '崩铁日历', '星铁日历', '绝区零日历', '星布谷地日历']) {
    assert.ok(commands.has(name), `missing command ${name}`);
    assert.equal(typeof commands.get(name).handler, 'function');
  }
});

test('日历卡片渲染为合法 PNG', () => {
  const png = renderCalendarCard(sampleData());
  assert.equal(png.subarray(0, 8).toString('hex'), '89504e470d0a1a0a');
  const width = png.readUInt32BE(16);
  const height = png.readUInt32BE(20);
  assert.equal(width, 1200);
  assert.ok(height > 800 && height < 3000, `unexpected height ${height}`);
  assert.ok(png.length > 10000);
});
