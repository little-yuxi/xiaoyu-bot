import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { downloadAssetPack, planAssetChunks } from '../src/asset-download.mjs';
import { AssetPackManager } from '../src/asset-packs.mjs';

const PROBE_BYTES = 32 * 1024;

function sha256 (buffer) {
  return crypto.createHash('sha256').update(buffer).digest('hex');
}

function parseRange (header, total) {
  const match = /^bytes=(\d+)-(\d*)$/.exec(String(header || ''));
  if (!match) return null;
  const start = Number(match[1]);
  const end = match[2] ? Math.min(total - 1, Number(match[2])) : total - 1;
  if (!Number.isFinite(start) || !Number.isFinite(end) || start > end || start >= total) return null;
  return { start, end, length: end - start + 1 };
}

async function listen (server) {
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  return `http://127.0.0.1:${server.address().port}`;
}

async function close (server) {
  if (typeof server.closeAllConnections === 'function') server.closeAllConnections();
  await new Promise((resolve) => server.close(resolve));
}

test('分片计划覆盖完整文件且片长正确', () => {
  const { chunkSize, chunks } = planAssetChunks(1_100_000, 16);
  assert.equal(chunks.length, 2);
  assert.equal(chunks[0].start, 0);
  assert.equal(chunks[1].end, 1_099_999);
  assert.equal(chunks[0].length + chunks[1].length, 1_100_000);
  assert.ok(chunks.every((chunk) => chunk.length <= chunkSize));
});

test('素材下载源：默认多镜像、自定义镜像、关闭镜像与自建基址', () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'yc-asset-sources-'));
  const root = path.join(tmp, 'root');
  const pluginsDir = path.join(root, 'plugins');
  const dataDir = path.join(tmp, 'data');
  fs.mkdirSync(path.join(root, 'scripts'), { recursive: true });
  fs.mkdirSync(pluginsDir, { recursive: true });
  fs.writeFileSync(path.join(root, 'scripts', 'assets-meta.json'), JSON.stringify({
    schema: 2,
    version: 'test',
    repo: 'a/b',
    releaseTag: 'tag',
    packs: {},
    order: [],
  }));
  const direct = 'https://github.com/a/b/releases/download/tag/p.tar.gz';
  const create = (env) => new AssetPackManager({ root, pluginsDir, dataDir, env, logger: { debug() {}, info() {}, warn() {}, error() {}, child() { return this; } } });
  try {
    assert.deepEqual(create({})._urlsFor({ file: 'p.tar.gz' }), [
      `https://gh-proxy.com/${direct}`,
      `https://ghproxy.net/${direct}`,
      direct,
    ]);
    assert.deepEqual(create({ XIAOYU_ASSETS_MIRROR: 'off' })._urlsFor({ file: 'p.tar.gz' }), [direct]);
    assert.deepEqual(create({ XIAOYU_ASSETS_MIRRORS: 'https://m.example/{url}, https://n.example' })._urlsFor({ file: 'p.tar.gz' }), [
      'https://m.example/https://github.com/a/b/releases/download/tag/p.tar.gz',
      'https://n.example/https://github.com/a/b/releases/download/tag/p.tar.gz',
      direct,
    ]);
    assert.deepEqual(create({ XIAOYU_ASSETS_BASE_URL: 'https://files.example/assets/' })._urlsFor({ file: 'p.tar.gz' }), [
      'https://files.example/assets/p.tar.gz',
    ]);
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

test('素材下载：自动测速选源、分片失败后换源并从断点续传', async () => {
  const payload = crypto.randomBytes(1_100_000);
  const total = payload.length;
  const { chunks } = planAssetChunks(total, 16);
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'yc-asset-download-'));
  const dest = path.join(tmp, 'pack.tar.gz');
  const probeEnd = Math.min(total, PROBE_BYTES) - 1;
  const slowChunk = chunks[1];
  const partialBytes = Math.floor(slowChunk.length / 2);
  const firstRequests = [];
  const secondRequests = [];

  // A：测速快，但下载第二片时只发一半就断流。
  const first = http.createServer((req, res) => {
    const range = parseRange(req.headers.range, total);
    if (!range) {
      res.writeHead(416, { 'content-range': `bytes */${total}` });
      res.end();
      return;
    }
    const isProbe = range.start === 0 && range.end === probeEnd;
    firstRequests.push({ start: range.start, end: range.end, isProbe });
    res.writeHead(206, {
      'content-type': 'application/octet-stream',
      'content-range': `bytes ${range.start}-${range.end}/${total}`,
      'content-length': range.length,
      'accept-ranges': 'bytes',
    });
    if (!isProbe && range.start === slowChunk.start) {
      res.write(payload.subarray(range.start, range.start + partialBytes));
      return;
    }
    res.end(payload.subarray(range.start, range.end + 1));
  });

  // B：测速稍慢，但分片全部正常。
  const second = http.createServer((req, res) => {
    const range = parseRange(req.headers.range, total);
    if (!range) {
      res.writeHead(416, { 'content-range': `bytes */${total}` });
      res.end();
      return;
    }
    const isProbe = range.start === 0 && range.end === probeEnd;
    secondRequests.push({ start: range.start, end: range.end, isProbe });
    const send = () => {
      res.writeHead(206, {
        'content-type': 'application/octet-stream',
        'content-range': `bytes ${range.start}-${range.end}/${total}`,
        'content-length': range.length,
        'accept-ranges': 'bytes',
      });
      res.end(payload.subarray(range.start, range.end + 1));
    };
    if (isProbe) setTimeout(send, 80);
    else send();
  });

  const firstUrl = await listen(first);
  const secondUrl = await listen(second);
  try {
    const result = await downloadAssetPack({
      urls: [firstUrl, secondUrl],
      dest,
      size: total,
      sha256: sha256(payload),
      idleTimeoutMs: 150,
      probeTimeoutMs: 2000,
      probeBytes: PROBE_BYTES,
      concurrency: 1,
      totalTimeoutMs: 30000,
    });
    assert.equal(result.url, secondUrl);
    assert.equal(result.method, 'range');
    assert.deepEqual(fs.readFileSync(dest), payload);
    assert.equal(fs.existsSync(`${dest}.parts`), false);
    assert.ok(firstRequests.some((item) => item.start === 0 && item.end === probeEnd && item.isProbe));
    assert.ok(firstRequests.some((item) => item.start === slowChunk.start));
    assert.ok(secondRequests.some((item) => item.start > slowChunk.start
      && item.start < slowChunk.end
      && item.end === slowChunk.end));
    assert.equal(secondRequests.some((item) => item.start === 0 && item.end === probeEnd && !item.isProbe), false);
  } finally {
    await close(first);
    await close(second);
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});
