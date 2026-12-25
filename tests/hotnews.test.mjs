import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import plugin, { getBilibiliHot, getZhihuHot } from '../plugins/official.hotnews/index.mjs';
import { formatHotCount, renderHotCard } from '../plugins/official.hotnews/lib/render.mjs';
import { renderHotCardHtml } from '../plugins/official.hotnews/lib/render-html.mjs';

const hasChrome = Boolean(process.env.CHROME_BIN) || ['chromium', 'chromium-browser', 'google-chrome', 'google-chrome-stable']
  .some((name) => spawnSync('which', [name]).status === 0);

function createCtx(fetchImpl) {
  const commands = new Map();
  const images = [];
  return {
    commands,
    images,
    ctx: {
      command(name, def) { commands.set(name, { name, ...def }); },
      async sendImage(message, image) { images.push({ message, image }); },
      logger: { warn() {} },
      fetch: fetchImpl,
    },
  };
}

function pngSize(buf) {
  assert.equal(buf.subarray(0, 8).toString('hex'), '89504e470d0a1a0a');
  return { width: buf.readUInt32BE(16), height: buf.readUInt32BE(20) };
}

test('official.hotnews ~热搜发 B站与知乎两张 1200px PNG', async () => {
  const state = createCtx(async (url) => {
    if (String(url).includes('bilibili')) {
      return { ok: true, json: async () => ({ code: 0, data: { list: Array.from({ length: 12 }, (_, i) => ({ title: `B站条目${i + 1}`, stat: { view: 12345 + i } })) } }) };
    }
    return { ok: true, json: async () => ({ data: Array.from({ length: 12 }, (_, i) => ({ target: { title: `知乎条目${i + 1}` } })) }) };
  });
  await plugin.setup(state.ctx);
  assert.deepEqual([...state.commands.keys()], ['热搜']);
  await state.commands.get('热搜').handler({});

  assert.equal(state.images.length, 2);
  assert.equal(state.images[0].image.filename, 'hot-bili.png');
  assert.equal(state.images[1].image.filename, 'hot-zhihu.png');
  for (const { image } of state.images) {
    assert.equal(image.contentType, 'image/png');
    const { width, height } = pngSize(image.buffer);
    assert.equal(width, 1200);
    assert.ok(height > 600);
  }
  assert.ok(state.images[0].image.buffer.length > 10000);
  assert.ok(state.images[1].image.buffer.length > 10000);
});

test('B站 popular 失败会回退 ranking，临时失败仍输出提示卡', async () => {
  const calls = [];
  const fallback = createCtx(async (url) => {
    calls.push(String(url));
    if (String(url).includes('popular')) return { ok: true, json: async () => ({ code: -412, message: 'risk' }) };
    if (String(url).includes('ranking')) return { ok: true, json: async () => ({ code: 0, data: { list: [{ title: '回退条目', stat: { view: 23456 } }] } }) };
    return { ok: true, json: async () => ({ data: [{ target: { title: '知乎条目' } }] }) };
  });
  const bili = await getBilibiliHot(fallback.ctx);
  assert.equal(calls.length, 2);
  assert.equal(bili.error, undefined);
  assert.equal(bili.items.length, 1);
  assert.equal(bili.items[0].title, '回退条目');
  assert.equal(bili.items[0].hot, '2万播放');

  const failCtx = { fetch: async () => { throw new Error('boom'); }, logger: { warn() {} } };
  const biliErr = await getBilibiliHot(failCtx);
  const zhihuErr = await getZhihuHot(failCtx);
  assert.equal(biliErr.error, true);
  assert.equal(zhihuErr.error, true);
  const png = renderHotCard({ source: 'zhihu', title: '知乎热搜', items: zhihuErr.items, dateText: '2026年12月24日', stampText: '12月24日 10:35' });
  assert.equal(pngSize(png).width, 1200);
});

test('formatHotCount 取整亿/万，异常值返回空', () => {
  assert.equal(formatHotCount(9999), '9999');
  assert.equal(formatHotCount(12345), '1万');
  assert.equal(formatHotCount(150000000), '2亿');
  assert.equal(formatHotCount(-1), '');
  assert.equal(formatHotCount('abc'), '');
});

test('HTML 热榜卡片输出 1200px PNG', { skip: !hasChrome }, async () => {
  const png = await renderHotCardHtml({
    source: 'bilibili', title: 'B站热搜', badge: '综合热门',
    items: Array.from({ length: 10 }, (_, i) => ({ rank: i + 1, title: `B站条目${i + 1}`, hot: '12.3万播放' })),
    dateText: '2026年12月25日', stampText: '12月25日 13:00', art: '20261220-night-hoodie',
  });
  assert.equal(png.subarray(0, 8).toString('hex'), '89504e470d0a1a0a');
  assert.equal(png.readUInt32BE(16), 1200);
  assert.ok(png.readUInt32BE(20) > 600);
  assert.ok(png.length > 10000);
});
