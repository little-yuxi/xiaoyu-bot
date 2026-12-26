import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { setTimeout as sleep } from 'node:timers/promises';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { screenshotHtml, getShotStats, shutdownShot } from '../plugins/official.hotnews/lib/html-shot.mjs';

const hasChrome = Boolean(process.env.CHROME_BIN) || ['chromium', 'chromium-browser', 'google-chrome', 'google-chrome-stable']
  .some((name) => spawnSync('which', [name]).status === 0);

after(async () => { await shutdownShot(); });

const html = (label, color = '#37c') => `<!DOCTYPE html><html><body style="margin:0">
<div class="frame" style="width:600px;height:320px;background:${color};font-size:28px">${label}</div>
</body></html>`;

async function waitFor(fn, timeoutMs = 3000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    if (fn()) return true;
    await sleep(30);
  }
  return false;
}

test('相同内容命中缓存，直接复用上次 PNG', { skip: !hasChrome }, async () => {
  await shutdownShot();
  const base = getShotStats();
  const png1 = await screenshotHtml(html('cache-same'), { width: 600, scale: 2 });
  const s1 = getShotStats();
  assert.equal(s1.browserStarts, base.browserStarts + 1);
  assert.equal(s1.renders, base.renders + 1);
  assert.equal(s1.cacheMisses, base.cacheMisses + 1);
  assert.equal(png1.subarray(0, 8).toString('hex'), '89504e470d0a1a0a');

  const png2 = await screenshotHtml(html('cache-same'), { width: 600, scale: 2 });
  const s2 = getShotStats();
  assert.ok(png1.equals(png2));
  assert.equal(s2.renders, s1.renders);
  assert.equal(s2.cacheHits, s1.cacheHits + 1);
  assert.equal(s2.browserPid, s1.browserPid);
});

test('不同内容顺序出图复用同一个常驻浏览器', { skip: !hasChrome }, async () => {
  await shutdownShot();
  const base = getShotStats();
  const png1 = await screenshotHtml(html('reuse-a', '#e33'), { width: 600, scale: 2 });
  const s1 = getShotStats();
  const png2 = await screenshotHtml(html('reuse-b', '#3e3'), { width: 600, scale: 2 });
  const s2 = getShotStats();
  assert.ok(png1.length > 1000);
  assert.ok(png2.length > 1000);
  assert.equal(s2.browserStarts, base.browserStarts + 1);
  assert.equal(s1.browserPid, s2.browserPid);
  assert.equal(s2.renders, base.renders + 2);
});

test('三张卡片可以并行出图', { skip: !hasChrome }, async () => {
  await shutdownShot();
  const base = getShotStats();
  const pngs = await Promise.all([
    screenshotHtml(html('parallel-1', '#f80'), { width: 600, scale: 2 }),
    screenshotHtml(html('parallel-2', '#08f'), { width: 600, scale: 2 }),
    screenshotHtml(html('parallel-3', '#8f0'), { width: 600, scale: 2 }),
  ]);
  const s = getShotStats();
  for (const png of pngs) {
    assert.equal(png.subarray(0, 8).toString('hex'), '89504e470d0a1a0a');
    assert.ok(png.length > 1000);
  }
  assert.equal(s.browserStarts, base.browserStarts + 1);
  assert.equal(s.renders, base.renders + 3);
  assert.equal(s.active, 0);
});

test('浏览器崩溃后下一次截图自动重启并恢复', { skip: !hasChrome }, async () => {
  await shutdownShot();
  const first = await screenshotHtml(html('crash-warm'), { width: 600, scale: 2 });
  assert.ok(first.length > 1000);
  const before = getShotStats();
  assert.ok(before.browserPid);
  process.kill(before.browserPid, 'SIGKILL');
  const crashed = await waitFor(() => getShotStats().browserCrashes >= before.browserCrashes + 1);
  assert.ok(crashed, '浏览器退出后应被记入崩溃计数');

  const recovered = await screenshotHtml(html('crash-recover'), { width: 600, scale: 2 });
  const s = getShotStats();
  assert.ok(recovered.length > 1000);
  assert.equal(s.browserStarts, before.browserStarts + 1);
  assert.notEqual(s.browserPid, before.browserPid);
  assert.ok(s.browserPid);
  assert.ok(s.browserCrashes >= before.browserCrashes + 1);
});

test('外部本地资源改动会让缓存失效', { skip: !hasChrome }, async () => {
  await shutdownShot();
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'xiaoyu-shot-res-'));
  const img = path.join(dir, 'dot.svg');
  const css = path.join(dir, 'style.css');
  const svg = (color) => `<svg xmlns="http://www.w3.org/2000/svg" width="10" height="10"><rect width="10" height="10" fill="${color}"/></svg>`;
  fs.writeFileSync(img, svg('red'));
  fs.writeFileSync(css, '.frame{background-image:url("dot.svg")}');
  const page = '<!DOCTYPE html><html><head><link rel="stylesheet" href="style.css"></head><body style="margin:0"><div class="frame" style="width:600px;height:320px;background:#eee">res</div></body></html>';
  const opts = { width: 600, scale: 2, baseDir: dir };
  try {
    await screenshotHtml(page, opts);
    const s1 = getShotStats();
    await screenshotHtml(page, opts);
    const s2 = getShotStats();
    assert.equal(s2.cacheHits, s1.cacheHits + 1);
    assert.equal(s2.renders, s1.renders);

    fs.writeFileSync(img, svg('blue'));
    fs.utimesSync(img, new Date(), new Date(Date.now() + 2000));
    await screenshotHtml(page, opts);
    const s3 = getShotStats();
    assert.equal(s3.cacheMisses, s2.cacheMisses + 1);
    assert.equal(s3.renders, s2.renders + 1);
    assert.equal(s3.cacheHits, s2.cacheHits);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('缺少 Chromium 时错误信息提示部署者安装', async () => {
  await shutdownShot();
  const prev = process.env.CHROME_BIN;
  process.env.CHROME_BIN = path.join(os.tmpdir(), 'xiaoyu-bot-chromium-missing');
  try {
    await assert.rejects(
      screenshotHtml(html('missing-chromium'), { width: 600, scale: 2 }),
      /找不到可用的 Chromium.*请部署者.*安装.*Chromium/,
    );
  } finally {
    if (prev === undefined) delete process.env.CHROME_BIN;
    else process.env.CHROME_BIN = prev;
  }
});
