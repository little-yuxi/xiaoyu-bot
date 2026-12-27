import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { AssetPackManager, gamePluginsFor } from '../src/asset-packs.mjs';
import { clearPluginAssetRoots, pluginAssetRoot } from '../src/asset-roots.mjs';

const logger = { debug() {}, info() {}, warn() {}, error() {}, child() { return this; } };

function sha256 (buffer) {
  return crypto.createHash('sha256').update(buffer).digest('hex');
}

function makePack (srcRoot, files) {
  const packRoot = fs.mkdtempSync(path.join(srcRoot, 'pack-'));
  const tops = new Set();
  for (const [rel, content] of Object.entries(files)) {
    const full = path.join(packRoot, rel);
    fs.mkdirSync(path.dirname(full), { recursive: true });
    fs.writeFileSync(full, content);
    tops.add(rel.split('/')[0]);
  }
  const archive = path.join(srcRoot, `pack-${crypto.randomBytes(4).toString('hex')}.tar.gz`);
  execFileSync('tar', ['-czf', archive, '-C', packRoot, ...tops]);
  const buffer = fs.readFileSync(archive);
  return {
    file: path.basename(archive),
    archivePath: archive,
    size: buffer.length,
    uncompressedSize: Object.values(files).reduce((sum, item) => sum + Buffer.byteLength(item), 0),
    sha256: sha256(buffer),
  };
}

async function startFileServer (dir) {
  const server = http.createServer((req, res) => {
    const name = path.basename(decodeURIComponent(req.url || '').split('?')[0]);
    const file = path.join(dir, name);
    if (!fs.existsSync(file)) {
      res.writeHead(404); res.end('not found');
      return;
    }
    res.writeHead(200, { 'content-type': 'application/gzip', 'content-length': fs.statSync(file).size });
    fs.createReadStream(file).pipe(res);
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  return { server, url: `http://127.0.0.1:${server.address().port}` };
}

async function waitIdle (manager, ms = 10000) {
  const start = Date.now();
  while (manager.status().operation) {
    if (Date.now() - start > ms) throw new Error('timed out waiting for asset pack operation');
    await new Promise((resolve) => setTimeout(resolve, 20));
  }
}

test('按需素材包：自动带公共底座、安装后切根路径、依赖卸载保护与移除', async () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'yc-assets-'));
  const srcRoot = path.join(tmp, 'src');
  fs.mkdirSync(srcRoot, { recursive: true });
  const common = makePack(srcRoot, {
    'official.catalog/NOTICE.md': '# catalog notice\n',
    'official.guide/manifest.json': JSON.stringify({ cards: [] }) + '\n',
    'official.miyoushe/card-art/index.json': '{"a":1}\n',
  });
  const gs = makePack(srcRoot, {
    'official.catalog/gs-weapons/manifest.json': JSON.stringify({ cards: [] }) + '\n',
    'official.guide/gs/card.json': JSON.stringify({ name: '女皇' }) + '\n',
    'official.miyoushe/gs-profile/index.json': '{"gs":true}\n',
  });
  const sr = makePack(srcRoot, {
    'official.catalog/sr-weapons/manifest.json': JSON.stringify({ cards: [] }) + '\n',
    'official.guide/sr/card.json': JSON.stringify({ name: '艾莲' }) + '\n',
    'official.miyoushe/hsr-profile/index.json': '{"sr":true}\n',
  });
  const meta = {
    schema: 2,
    version: 'test',
    repo: 'little-yuxi/xiaoyu-bot',
    releaseTag: 'assets-2',
    order: ['common', 'gs', 'sr'],
    packs: {
      common: { name: '公共底座', aliases: ['公共', 'common'], deps: [], required: true, file: common.file, size: common.size, uncompressedSize: common.uncompressedSize, sha256: common.sha256, paths: ['official.catalog/NOTICE.md', 'official.guide/manifest.json', 'official.miyoushe/card-art/index.json'] },
      gs: { name: '原神素材包', game: '原神', aliases: ['原神', 'gs'], deps: ['common'], description: '原神素材', file: gs.file, size: gs.size, uncompressedSize: gs.uncompressedSize, sha256: gs.sha256, paths: ['official.catalog/gs-weapons/manifest.json', 'official.guide/gs/card.json', 'official.miyoushe/gs-profile/index.json'] },
      sr: { name: '崩铁素材包', game: '崩坏：星穹铁道', aliases: ['崩铁', 'sr'], deps: ['common'], file: sr.file, size: sr.size, uncompressedSize: sr.uncompressedSize, sha256: sr.sha256, paths: ['official.catalog/sr-weapons/manifest.json', 'official.guide/sr/card.json', 'official.miyoushe/hsr-profile/index.json'] },
    },
  };
  const root = path.join(tmp, 'root');
  const pluginsDir = path.join(root, 'plugins');
  const dataDir = path.join(tmp, 'data');
  fs.mkdirSync(path.join(root, 'scripts'), { recursive: true });
  fs.mkdirSync(pluginsDir, { recursive: true });
  fs.writeFileSync(path.join(root, 'scripts', 'assets-meta.json'), JSON.stringify(meta, null, 2));
  const { server, url } = await startFileServer(srcRoot);
  let changes = 0;
  const manager = new AssetPackManager({
    root, pluginsDir, dataDir, env: { XIAOYU_ASSETS_BASE_URL: url }, logger, onChange: () => { changes += 1; },
  });
  try {
    const initial = manager.status();
    assert.equal(initial.metaError, '');
    assert.equal(initial.legacy.present, false);
    assert.deepEqual(initial.packs.map((p) => p.id), ['common', 'gs', 'sr']);
    assert.equal(initial.packs[0].required, true);
    assert.equal(initial.packs[1].deps[0], 'common');

    // 没装游戏包时清空根路径映射（回退旧目录）。
    clearPluginAssetRoots();
    manager.applyRoots();
    assert.equal(pluginAssetRoot('official.catalog', '/legacy'), '/legacy');

    const started = manager.startInstall('gs');
    assert.equal(started.started, true);
    assert.deepEqual(started.queue, ['common', 'gs']);
    assert.ok(manager.status().operation);
    await waitIdle(manager);
    const after = manager.status();
    assert.equal(after.operation, null);
    assert.equal(after.lastError, null);
    assert.deepEqual(manager.installedIds().sort(), ['common', 'gs']);
    assert.deepEqual(manager.installedGamePacks(), ['gs']);
    assert.equal(pluginAssetRoot('official.catalog', '/legacy'), path.join(dataDir, 'game-assets', 'official.catalog'));
    assert.ok(fs.existsSync(path.join(dataDir, 'game-assets', 'official.catalog', 'gs-weapons', 'manifest.json')));
    assert.ok(fs.existsSync(path.join(dataDir, 'game-assets', 'official.guide', 'gs', 'card.json')));
    assert.ok(fs.existsSync(path.join(dataDir, 'game-assets', 'official.miyoushe', 'gs-profile', 'index.json')));
    assert.equal(JSON.parse(fs.readFileSync(path.join(dataDir, 'asset-packs.json'), 'utf8')).packs.gs !== undefined, true);
    assert.ok(changes >= 1);

    const again = manager.startInstall('gs');
    assert.equal(again.alreadyInstalled, true);

    await assert.rejects(() => manager.remove('common'), /先卸载依赖/);
    const removedGs = await manager.remove('gs');
    assert.equal(removedGs.removed, true);
    assert.equal(fs.existsSync(path.join(dataDir, 'game-assets', 'official.catalog', 'gs-weapons')), false);
    // common 仍在，但已没有游戏包：根路径映射清空，回退旧目录。
    assert.equal(pluginAssetRoot('official.catalog', '/legacy'), '/legacy');
    assert.deepEqual(manager.installedIds(), ['common']);
    const removedCommon = await manager.remove('common');
    assert.equal(removedCommon.removed, true);
    assert.deepEqual(manager.installedIds(), []);
  } finally {
    await manager.remove('gs').catch(() => {});
    clearPluginAssetRoots();
    await new Promise((resolve) => server.close(resolve));
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

test('按需素材包：旧版整包素材会被识别，校验失败会记录错误且不落安装状态', async () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'yc-assets-bad-'));
  const srcRoot = path.join(tmp, 'src');
  fs.mkdirSync(srcRoot, { recursive: true });
  const pack = makePack(srcRoot, { 'official.catalog/NOTICE.md': 'hello\n' });
  const root = path.join(tmp, 'root');
  const pluginsDir = path.join(root, 'plugins');
  const dataDir = path.join(tmp, 'data');
  fs.mkdirSync(path.join(root, 'scripts'), { recursive: true });
  fs.mkdirSync(path.join(pluginsDir, 'official.catalog', 'assets', 'gs-weapons'), { recursive: true });
  fs.writeFileSync(path.join(root, 'scripts', 'assets-meta.json'), JSON.stringify({
    schema: 2, version: 'test', repo: 'a/b', releaseTag: 'assets-2', order: ['common'],
    packs: { common: { name: '公共底座', deps: [], required: true, file: pack.file, size: pack.size, uncompressedSize: pack.uncompressedSize, sha256: '0'.repeat(64), paths: ['official.catalog/NOTICE.md'] } },
  }));
  const { server, url } = await startFileServer(srcRoot);
  const manager = new AssetPackManager({ root, pluginsDir, dataDir, env: { XIAOYU_ASSETS_BASE_URL: url }, logger });
  try {
    assert.equal(manager.status().legacy.present, true);
    manager.applyRoots();
    assert.equal(pluginAssetRoot('official.miyoushe', '/legacy'), '/legacy');

    manager.startInstall('common');
    await waitIdle(manager);
    const status = manager.status();
    assert.equal(status.operation, null);
    assert.match(status.lastError.error, /sha256 校验失败/);
    assert.deepEqual(manager.installedIds(), []);
  } finally {
    clearPluginAssetRoots();
    await new Promise((resolve) => server.close(resolve));
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

test('gamePluginsFor 按游戏包对应功能插件', () => {
  assert.deepEqual([...gamePluginsFor(['gs'])].sort(), ['official.calendar', 'official.catalog', 'official.guide', 'official.miyoushe']);
  assert.deepEqual([...gamePluginsFor(['zzz'])].sort(), ['official.calendar', 'official.guide', 'official.miyoushe']);
  assert.deepEqual([...gamePluginsFor(['xbgd'])].sort(), ['official.calendar', 'official.catalog', 'official.miyoushe']);
  assert.deepEqual([...gamePluginsFor(['zzz', 'gs'])].sort(), ['official.calendar', 'official.catalog', 'official.guide', 'official.miyoushe']);
  assert.equal(gamePluginsFor(['common']).size, 0);
});
