import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { renderGachaHtml } from '../plugins/official.miyou/lib/miyoushe/gacha-html.mjs';

function findChrome() {
  if (process.env.CHROME_BIN) return process.env.CHROME_BIN;
  try {
    const base = path.join(os.homedir(), '.cache', 'ms-playwright');
    for (const name of fs.readdirSync(base).sort().reverse()) {
      if (!name.startsWith('chromium-')) continue;
      for (const sub of fs.readdirSync(path.join(base, name))) {
        const bin = path.join(base, name, sub, 'chrome');
        if (fs.existsSync(bin)) return bin;
      }
    }
  } catch {}
  for (const name of ['chromium', 'chromium-browser', 'google-chrome', 'google-chrome-stable']) {
    for (const dir of String(process.env.PATH || '').split(path.delimiter)) {
      if (dir && fs.existsSync(path.join(dir, name))) return path.join(dir, name);
    }
  }
  return null;
}

function pngSize(buf) {
  assert.equal(buf.subarray(0, 8).toString('hex'), '89504e470d0a1a0a');
  return { width: buf.readUInt32BE(16), height: buf.readUInt32BE(20) };
}

const chrome = findChrome();

test('抽卡记录 HTML：三游戏总览按自用口径出图', { skip: chrome ? false : '本机没有可用的 Chromium；CI 由纯 Node 测试兜底' }, async () => {
  const gs = await renderGachaHtml({
    kind: 'gacha-overview', uid: '10001', nickname: '芙宁娜',
    summary: { total: 10, fiveTotal: 1, avg: 10, wins: 1, losses: 0, den: 1, seenPools: 1 },
    pools: [{
      gid: '301', name: '角色活动祈愿', total: 10, fiveCount: 1, avg: 10,
      pityDisp: '10', complete: true, wins: 1, losses: 0,
      hist: [{ name: '芙宁娜', pulls: 10, exact: true, off: false }],
    }],
  }, { game: 'gs' });
  const gsSize = pngSize(gs);
  assert.equal(gsSize.width, 1200);
  assert.ok(gsSize.height > 1000);

  const sr = await renderGachaHtml({
    kind: 'sr-overview', uid: '10002', nickname: '三月七',
    summary: { total: 20, fiveTotal: 2, avg: 10, seenPools: 1 },
    pools: [{
      gid: '11', name: '角色活动跃迁', total: 20, fiveCount: 2, avg: 10,
      pityDisp: '0', complete: true,
      records: [{ name: '希儿', pulls: 10, is_up: true, icon_url: '' }],
    }],
  }, { game: 'sr' });
  const srSize = pngSize(sr);
  assert.equal(srSize.width, 1200);
  assert.ok(srSize.height > 1000);

  const zzz = await renderGachaHtml({
    kind: 'zzz-overview', uid: '10003', nickname: '哲',
    summary: { total: 15, sTotal: 1, avg: 15, rate: 6.7, seenPools: 1 },
    pools: [{
      gid: '2001', name: '独家频段', total: 15, sCount: 1, avg: 15,
      pityDisp: '15', complete: true,
      hist: [{ name: '艾莲', pulls: 15, exact: true, off: false, item_type: '代理人' }],
    }],
  }, { game: 'zzz' });
  const zzzSize = pngSize(zzz);
  assert.equal(zzzSize.width, 1200);
  assert.ok(zzzSize.height > 1000);
});
