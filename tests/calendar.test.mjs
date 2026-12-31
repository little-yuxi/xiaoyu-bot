import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import plugin from '../plugins/official.miyou/lib/calendar.mjs';
import { renderCalendarCard } from '../plugins/official.miyou/lib/calendar/render.mjs';
import { buildCalendarContent, renderCalendarCardHtml } from '../plugins/official.miyou/lib/calendar/render-html.mjs';

const hasChrome = Boolean(process.env.CHROME_BIN) || ['chromium', 'chromium-browser', 'google-chrome', 'google-chrome-stable']
  .some((name) => spawnSync('which', [name]).status === 0);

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

test('原神日历 HTML 把三个深渊玩法放进深渊挑战重点块', () => {
  const data = sampleData();
  const now = data.nowMs;
  const item = (title, extra = {}) => ({
    title, start: '12-20 04:00', end: '12-31 03:59', startMs: now - 86400000, endMs: now + 86400000 * 8,
    label: '12-31 03:59 结束 · 8 天后', ongoing: true, upcoming: false, ...extra,
  });
  data.categories.push(
    { key: 'newAbyss', label: '幻想真境剧诗', items: [item('「幻想真境剧诗」')] },
    { key: 'abyss', label: '深境螺旋', items: [item('「深境螺旋」')] },
  );
  data.days = Array.from({ length: 7 }, (_, i) => ({
    date: `2026-12-${String(22 + i).padStart(2, '0')}`, month: 12, day: 22 + i, wdText: '一二三四五六日'[i], isToday: i === 0,
  }));
  const html = buildCalendarContent(data, 'gs');
  assert.match(html, /深渊挑战/);
  assert.match(html, /3 个玩法/);
  assert.match(html, /深境螺旋/);
  assert.match(html, /幻想真境剧诗/);
  assert.match(html, /幽境危战/);
  assert.match(html, /cgl-modes three/);
  // 三个玩法已从「正在进行 / 即将开始」中移出，只作为重点块出现
  assert.equal((html.match(/class="cgl-mode(?=[ "])/g) || []).length, 3);
  assert.equal((html.match(/title="「幽境危战」活动/g) || []).length, 1);
  assert.equal((html.match(/title="「深境螺旋」/g) || []).length, 1);
  assert.equal((html.match(/title="「幻想真境剧诗」/g) || []).length, 1);
});

test('原神/崩铁日历 HTML 卡片输出 1200px PNG', { skip: !hasChrome }, async () => {
  const gs = sampleData();
  const png = await renderCalendarCardHtml(gs, 'gs', { art: '20261220-night-hoodie' });
  assert.equal(png.subarray(0, 8).toString('hex'), '89504e470d0a1a0a');
  assert.equal(png.readUInt32BE(16), 1200);
  assert.ok(png.readUInt32BE(20) > 800);
  assert.ok(png.length > 10000);
  const srPng = await renderCalendarCardHtml({ ...gs, game: 'sr', name: '崩坏：星穹铁道' }, 'sr', { art: '20261220-night-hoodie' });
  assert.equal(srPng.readUInt32BE(16), 1200);
});
