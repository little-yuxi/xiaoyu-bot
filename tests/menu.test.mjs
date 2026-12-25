import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { buildMenuContent, renderMenuCardHtml } from '../plugins/official.menu/lib/render-html.mjs';
import plugin from '../plugins/official.menu/index.mjs';

const hasChrome = Boolean(process.env.CHROME_BIN) || ['chromium', 'chromium-browser', 'google-chrome', 'google-chrome-stable']
  .some((name) => spawnSync('which', [name]).status === 0);

function sample () {
  const commands = [
    { name: '原神名片', pluginId: 'official.miyoushe', description: '查询原神旅人名片', permission: null },
    { name: '原神抽卡记录', pluginId: 'official.miyoushe', description: '抽卡记录', permission: null },
    { name: '绝区零深渊', pluginId: 'official.miyoushe', description: '式舆防卫战', permission: null },
    { name: '绝区零抽卡记录', pluginId: 'official.miyoushe', description: '绝区零抽卡', permission: null },
    { name: '绳匠', pluginId: 'official.miyoushe', description: '绳匠名片', permission: null },
    { name: '杏鲍菇名片', pluginId: 'official.miyoushe', description: '种星人名片', permission: null },
    { name: '原神日历', pluginId: 'official.calendar', description: '原神日历', permission: null },
    { name: '崩铁日历', pluginId: 'official.calendar', description: '崩铁日历', permission: null },
    { name: '绝区零日历', pluginId: 'official.calendar', description: '绝区零日历', permission: null },
    { name: '星布谷地日历', pluginId: 'official.calendar', description: '星布谷地日历', permission: null },
    { name: 'dice', pluginId: 'official.dice', description: '掷骰子', permission: null },
    { name: 'gallery', pluginId: 'official.gallery', description: '随机图', permission: null },
    { name: '热搜', pluginId: 'official.hotnews', description: '今日热榜', permission: null },
    { name: 'help', pluginId: 'official.menu', description: '帮助', permission: null },
    { name: 'status', pluginId: 'official.menu', description: '状态', permission: null },
    { name: '备份', pluginId: 'custom.owner', description: '仅主人可用', permission: 'owner' },
  ];
  const plugins = [
    { id: 'official.miyoushe', enabled: true }, { id: 'official.calendar', enabled: true },
    { id: 'official.guide', enabled: true }, { id: 'official.catalog', enabled: true },
    { id: 'official.dice', enabled: true }, { id: 'official.gallery', enabled: true },
    { id: 'official.hotnews', enabled: true }, { id: 'official.menu', enabled: true },
  ];
  return { commands, plugins };
}

test('指令菜单卡按启用插件动态生成，不包含仅主人指令和主人联系方式', () => {
  const { commands, plugins } = sample();
  const html = buildMenuContent({ commands, plugins, now: new Date('2026-12-25T05:00:00Z') });
  assert.match(html, /小鱼指令菜单/);
  assert.match(html, /原神名片/);
  assert.match(html, /绝区零深渊/);
  assert.match(html, /星布谷地日历/);
  assert.match(html, /女皇攻略/);
  assert.match(html, /雾切/);
  assert.match(html, /~dice 2d6/);
  assert.match(html, /~热搜/);
  assert.doesNotMatch(html, /主人|仅主人生效|810590512/);
  assert.doesNotMatch(html, /备份/);

  const off = buildMenuContent({
    commands,
    plugins: plugins.filter((p) => !['official.calendar', 'official.guide', 'official.catalog'].includes(p.id)),
    now: new Date('2026-12-25T05:00:00Z'),
  });
  assert.doesNotMatch(off, /原神日历/);
  assert.doesNotMatch(off, /女皇攻略/);
  assert.doesNotMatch(off, /雾切/);
});

test('菜单 HTML 卡片输出 1520px PNG', { skip: !hasChrome }, async () => {
  const { commands, plugins } = sample();
  const png = await renderMenuCardHtml({ commands, plugins, art: '20261220-night-hoodie' });
  assert.equal(png.subarray(0, 8).toString('hex'), '89504e470d0a1a0a');
  assert.equal(png.readUInt32BE(16), 1520);
  assert.ok(png.length > 10000);
});

test('~help 在 HTML 截图失败时回退文字菜单', async () => {
  const commands = new Map();
  const ctx = {
    command(name, def) { commands.set(name, { name, ...def }); },
    listCommands: () => [],
    listPlugins: () => [],
    logger: { warn() {} },
  };
  await plugin.setup(ctx);
  const prev = process.env.XIAOYU_DISABLE_HTML_CARD;
  process.env.XIAOYU_DISABLE_HTML_CARD = '1';
  try {
    const result = await commands.get('help').handler({});
    assert.equal(typeof result, 'string');
    assert.match(result, /小鱼机器人指令菜单/);
  } finally {
    if (prev === undefined) delete process.env.XIAOYU_DISABLE_HTML_CARD;
    else process.env.XIAOYU_DISABLE_HTML_CARD = prev;
  }
});
