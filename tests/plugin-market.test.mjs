import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { zipSync, strToU8 } from 'fflate';
import { createApp } from '../src/app.mjs';
import { PLUGIN_CATEGORIES, compareVersions, inferCategory, normalizeCategory } from '../src/plugin-market.mjs';

const logger = { debug() {}, info() {}, warn() {}, error() {}, child() { return this; } };

test('compareVersions 与分类工具', () => {
  assert.equal(compareVersions('1.2.0', '1.10.0'), -1);
  assert.equal(compareVersions('1.2.0', '1.2.0'), 0);
  assert.equal(compareVersions('2.0.0', '1.9.9'), 1);
  assert.equal(compareVersions('1.0.0-beta.1', '1.0.0'), -1);
  assert.equal(normalizeCategory('news'), '资讯推送');
  assert.equal(normalizeCategory('not-a-category'), '');
  assert.deepEqual(PLUGIN_CATEGORIES, ['游戏助手', '资讯推送', '聊天娱乐', '实用工具', '其他']);
  assert.equal(inferCategory({ id: 'xiaoyubot.miyou' }), '游戏助手');
  assert.equal(inferCategory({ keywords: ['xiaoyu-bot-plugin', 'bilibili'] }), '资讯推送');
  assert.equal(inferCategory({ name: '聊天 bot', description: '陪聊群聊' }), '聊天娱乐');
  assert.equal(inferCategory({ keywords: ['xiaoyu-bot-plugin'] }), '其他');
});

function makeTarball(buildRoot, { name, version, pluginId, keywords = ['xiaoyu-bot-plugin', 'demo'], extraDeps = {}, category = '聊天娱乐', entry = null }) {
  const work = fs.mkdtempSync(path.join(buildRoot, 'pkg-'));
  const pkg = path.join(work, 'package');
  fs.mkdirSync(pkg, { recursive: true });
  fs.writeFileSync(path.join(pkg, 'package.json'), JSON.stringify({
    name,
    version,
    main: 'index.mjs',
    type: 'module',
    keywords,
    license: 'MIT',
    dependencies: { 'xiaoyu-bot-plugin-sdk': '^0.1.0', ...extraDeps },
  }));
  const manifest = {
    id: pluginId,
    name: `测试插件 ${pluginId}`,
    version,
    apiVersion: '1',
    description: '插件市场测试用插件',
    entry: './index.mjs',
    permissions: ['messages:read', 'messages:send', 'storage:own'],
    configDefaults: {},
    contributes: { commands: ['markethello'] },
  };
  if (category) manifest.category = category;
  fs.writeFileSync(path.join(pkg, 'plugin.json'), JSON.stringify(manifest));
  fs.writeFileSync(path.join(pkg, 'index.mjs'), entry || `import { pluginAssetRoot } from 'xiaoyu-bot-plugin-sdk/asset-roots';
export default {
  async setup (ctx) {
    ctx.command('markethello', {
      description: '市场测试指令',
      handler () { return 'hello-${version}-' + pluginAssetRoot('custom.marketdemo', 'fallback'); },
    });
  },
};
`);
  const tgz = path.join(work, 'package.tgz');
  execFileSync('tar', ['-czf', tgz, '-C', work, 'package']);
  return fs.readFileSync(tgz);
}

function makeZipPackage(buildRoot, { name, version, pluginId, entry }) {
  const manifest = {
    id: pluginId,
    name: `压缩包插件 ${pluginId}`,
    version,
    apiVersion: '1',
    description: 'GitHub Release 压缩包测试插件',
    entry: './index.mjs',
    permissions: ['messages:read', 'messages:send'],
  };
  const pkg = {
    name,
    version,
    type: 'module',
    main: 'index.mjs',
    license: 'MIT',
    dependencies: { 'xiaoyu-bot-plugin-sdk': '^0.1.0' },
  };
  const code = entry || `export default {
  async setup (ctx) {
    ctx.command('ghhello', { description: '压缩包测试指令', handler () { return 'gh-zip-${version}'; } });
  },
};
`;
  const files = {
    'package.json': strToU8(JSON.stringify(pkg)),
    'plugin.json': strToU8(JSON.stringify(manifest)),
    'index.mjs': strToU8(code),
  };
  const buffer = Buffer.from(zipSync(files));
  return { buffer, sha256: crypto.createHash('sha256').update(buffer).digest('hex'), size: buffer.length };
}

async function startRegistry(buildRoot) {
  const packages = new Map();
  const tarballs = new Map();
  const releases = new Map();
  let indexDoc = null;
  let base = '';
  const json = (res, status, body) => {
    const buf = Buffer.from(JSON.stringify(body));
    res.writeHead(status, { 'content-type': 'application/json', 'content-length': buf.length });
    res.end(buf);
  };
  const server = http.createServer((req, res) => {
    const url = new URL(req.url, base || 'http://127.0.0.1');
    if (url.pathname === '/-/v1/search') {
      const q = url.searchParams.get('text') || '';
      const objects = [];
      if (q.includes('xiaoyu-bot-plugin')) {
        for (const [name, info] of packages) {
          const versions = [...info.versions.keys()].sort(compareVersions);
          const latest = versions[versions.length - 1];
          const meta = info.versions.get(latest);
          objects.push({
            package: {
              name,
              version: latest,
              description: meta.description,
              keywords: meta.metaKeywords,
              author: meta.author,
              license: meta.license,
              links: { homepage: meta.homepage },
              publisher: { username: 'tester' },
              downloads: { monthly: 1234, weekly: 300 },
              date: '2026-11-01T00:00:00.000Z',
              updated: '2026-12-01T00:00:00.000Z',
            },
          });
        }
      }
      return json(res, 200, { objects, total: objects.length });
    }
    if (url.pathname === '/index.json') {
      return json(res, 200, indexDoc || { schema: 1, plugins: [] });
    }
    if (url.pathname.startsWith('/releases/')) {
      const buf = releases.get(decodeURIComponent(url.pathname.slice('/releases/'.length)));
      if (!buf) return json(res, 404, { error: 'not found' });
      res.writeHead(200, { 'content-type': 'application/octet-stream', 'content-length': buf.length });
      return res.end(buf);
    }
    if (url.pathname.startsWith('/tarballs/')) {
      const key = decodeURIComponent(url.pathname.slice('/tarballs/'.length));
      const buf = tarballs.get(key);
      if (!buf) return json(res, 404, { error: 'not found' });
      res.writeHead(200, { 'content-type': 'application/octet-stream', 'content-length': buf.length });
      return res.end(buf);
    }
    const name = decodeURIComponent(url.pathname.slice(1));
    const info = packages.get(name);
    if (!info) return json(res, 404, { error: 'not found' });
    const versions = {};
    for (const [version, item] of info.versions) {
      versions[version] = {
        name,
        version,
        description: item.description,
        keywords: item.metaKeywords,
        license: item.license,
        homepage: item.homepage,
        dependencies: item.dependencies,
        dist: {
          tarball: `${base}/tarballs/${encodeURIComponent(name)}@${encodeURIComponent(version)}.tgz`,
          shasum: crypto.createHash('sha1').update(item.buffer).digest('hex'),
          integrity: `sha512-${crypto.createHash('sha512').update(item.buffer).digest('base64')}`,
          unpackedSize: 123456,
          fileCount: 8,
        },
      };
    }
    const latest = [...info.versions.keys()].sort(compareVersions).at(-1);
    return json(res, 200, { name, modified: '2026-12-02T00:00:00.000Z', 'dist-tags': { latest }, versions });
  });
  await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', resolve);
  });
  base = `http://127.0.0.1:${server.address().port}`;
  return {
    get base() { return base; },
    setIndex(doc) { indexDoc = doc; },
    addRelease(name, buffer) {
      releases.set(name, buffer);
      return `${base}/releases/${name}`;
    },
    add(name, version, opts) {
      const buffer = makeTarball(buildRoot, { name, version, ...opts });
      if (!packages.has(name)) packages.set(name, { versions: new Map() });
      const keywords = opts.keywords || ['xiaoyu-bot-plugin', 'demo'];
      packages.get(name).versions.set(version, {
        buffer,
        description: opts.description || `测试插件 ${name}`,
        metaKeywords: opts.metaKeywords || keywords,
        author: { name: '测试作者' },
        license: 'MIT',
        homepage: `https://example.com/${name}`,
        dependencies: { 'xiaoyu-bot-plugin-sdk': '^0.1.0', ...(opts.extraDeps || {}) },
      });
      tarballs.set(`${name}@${version}.tgz`, buffer);
    },
    async close() {
      await new Promise((resolve) => server.close(resolve));
    },
  };
}

async function boot(registryBase, { indexUrls = [] } = {}) {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'yc-market-app-'));
  const configPath = path.join(tmp, 'config.json');
  fs.writeFileSync(configPath, JSON.stringify({
    server: { host: '127.0.0.1', port: 0 },
    access: { allowAll: true, allowPrivate: true, allowedUsers: [], allowedGroups: [] },
  }));
  const dataDir = path.join(tmp, 'data');
  const app = await createApp({
    configPath,
    dataDir,
    adminToken: 'unit-token',
    logger,
    marketOptions: { registries: [registryBase], indexUrls },
  });
  const base = `http://127.0.0.1:${app.port}`;
  const login = await fetch(`${base}/api/login`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ token: 'unit-token' }) });
  const cookie = login.headers.get('set-cookie').split(';')[0];
  const call = async (url, opts = {}) => {
    const res = await fetch(base + url, {
      ...opts,
      headers: { ...(opts.body ? { 'Content-Type': 'application/json' } : {}), cookie, ...(opts.headers || {}) },
    });
    const text = await res.text();
    let body = text;
    try { body = JSON.parse(text); } catch {}
    return { status: res.status, body, headers: res.headers };
  };
  return { app, base, cookie, call, tmp, dataDir };
}

test('控制台插件市场：分类、两段确认安装、更新、卸载与启停指令', async () => {
  const buildRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'yc-market-build-'));
  const registry = await startRegistry(buildRoot);
  registry.add('xiaoyu-bot-plugin-demo', '0.1.0', { pluginId: 'custom.marketdemo', category: '聊天娱乐', keywords: ['xiaoyu-bot-plugin', 'chat'] });
  const { app, call, dataDir } = await boot(registry.base);
  try {
    let res = await call('/api/market?refresh=1');
    assert.equal(res.status, 200);
    assert.equal(res.body.ok, true);
    assert.deepEqual(res.body.categories, PLUGIN_CATEGORIES);
    assert.equal(res.body.registryError, '');
    const installed = res.body.plugins.filter((p) => p.installed);
    assert.equal(installed.length, 1);
    assert.ok(installed.some((p) => p.id === 'xiaoyubot.menu' && p.source === 'builtin' && p.canUninstall === false));
    const available = res.body.plugins.find((p) => p.packageName === 'xiaoyu-bot-plugin-demo');
    assert.ok(available);
    assert.equal(available.installed, false);
    assert.equal(available.source, 'available');
    assert.equal(available.category, '聊天娱乐');
    assert.equal(available.downloads, 1234);
    assert.equal(available.downloadsWeekly, 300);
    assert.equal(available.publishedAt, '2026-11-01T00:00:00.000Z');
    assert.equal(available.updatedAt, '2026-12-01T00:00:00.000Z');
    assert.equal(available.size, 123456);
    assert.equal(available.fileCount, 8);

    res = await call('/api/market/install', { method: 'POST', body: JSON.stringify({ name: 'xiaoyu-bot-plugin-demo' }) });
    assert.equal(res.status, 200);
    assert.equal(res.body.needsConfirm, true);
    assert.equal(res.body.plan.id, 'custom.marketdemo');
    assert.equal(res.body.plan.title, '测试插件 custom.marketdemo');
    assert.deepEqual(res.body.plan.permissions, ['messages:read', 'messages:send', 'storage:own']);
    assert.equal(res.body.plan.category, '聊天娱乐');
    assert.ok(res.body.plan.files >= 3);
    assert.equal(res.body.plan.repository, 'https://example.com/xiaoyu-bot-plugin-demo');
    const target = path.join(dataDir, 'plugin-market', 'plugins', 'xiaoyu-bot-plugin-demo');
    assert.equal(fs.existsSync(target), false);
    assert.equal(fs.existsSync(path.join(dataDir, 'plugin-market', 'node_modules', 'xiaoyu-bot-plugin-sdk')), true);

    res = await call('/api/market/install', { method: 'POST', body: JSON.stringify({ name: 'xiaoyu-bot-plugin-demo', confirm: true }) });
    assert.equal(res.status, 200);
    assert.equal(res.body.installed, true);
    assert.equal(res.body.plugin.id, 'custom.marketdemo');
    assert.equal(res.body.plugin.source, 'market');
    assert.equal(res.body.plugin.enabled, true);
    assert.equal(fs.existsSync(path.join(target, 'package.json')), true);

    let msg = await call('/api/dev/mock-message', { method: 'POST', body: JSON.stringify({ text: '~markethello' }) });
    assert.equal(msg.status, 200);
    assert.equal(msg.body.replies[0].text, 'hello-0.1.0-fallback');

    registry.add('xiaoyu-bot-plugin-demo', '0.2.0', { pluginId: 'custom.marketdemo', category: '聊天娱乐', keywords: ['xiaoyu-bot-plugin', 'chat'] });
    res = await call('/api/market?refresh=1');
    const item = res.body.plugins.find((p) => p.id === 'custom.marketdemo');
    assert.equal(item.updateAvailable, true);
    assert.equal(item.latestVersion, '0.2.0');
    const samePkg = res.body.plugins.filter((p) => p.packageName === 'xiaoyu-bot-plugin-demo');
    assert.equal(samePkg.length, 1);
    assert.equal(samePkg[0].source, 'market');
    assert.equal(res.body.plugins.some((p) => p.source === 'available' && p.packageName === 'xiaoyu-bot-plugin-demo'), false);

    res = await call('/api/market/update', { method: 'POST', body: JSON.stringify({ id: 'custom.marketdemo' }) });
    assert.equal(res.status, 200);
    assert.equal(res.body.updated, true);
    assert.equal(res.body.plugin.version, '0.2.0');
    msg = await call('/api/dev/mock-message', { method: 'POST', body: JSON.stringify({ text: '~markethello' }) });
    assert.equal(msg.body.replies[0].text, 'hello-0.2.0-fallback');

    res = await call('/api/plugins/custom.marketdemo/toggle', { method: 'POST', body: JSON.stringify({ enabled: false }) });
    assert.equal(res.status, 200);
    assert.equal(res.body.plugin.enabled, false);
    msg = await call('/api/dev/mock-message', { method: 'POST', body: JSON.stringify({ text: '~markethello' }) });
    assert.equal(msg.body.replies.length, 0);

    res = await call('/api/market/uninstall', { method: 'POST', body: JSON.stringify({ id: 'custom.marketdemo', async: true }) });
    assert.equal(res.status, 202);
    assert.equal(res.body.ok, true);
    assert.equal(res.body.task.type, 'market-uninstall');
    let task;
    const deadline = Date.now() + 10000;
    while (Date.now() < deadline) {
      const tr = await call(`/api/tasks/${encodeURIComponent(res.body.task.id)}`);
      task = tr.body.task;
      if (task.status === 'done' || task.status === 'error') break;
      await new Promise((resolve) => setTimeout(resolve, 30));
    }
    assert.equal(task.status, 'done');
    assert.equal(task.result.removed, 'custom.marketdemo');
    assert.equal(fs.existsSync(target), false);
    res = await call('/api/market?refresh=1');
    assert.equal(res.body.plugins.some((p) => p.id === 'custom.marketdemo'), false);
    assert.ok(res.body.plugins.some((p) => p.packageName === 'xiaoyu-bot-plugin-demo'));
  } finally {
    await app.close();
    await registry.close();
  }
});

test('控制台插件市场：依赖拒绝、内置 id 冲突与内置不可卸载', async () => {
  const buildRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'yc-market-build-'));
  const registry = await startRegistry(buildRoot);
  registry.add('xiaoyu-bot-plugin-needsdep', '0.1.0', { pluginId: 'custom.needsdep', extraDeps: { 'left-pad': '^1.0.0' } });
  registry.add('xiaoyu-bot-plugin-dup', '0.1.0', { pluginId: 'xiaoyubot.menu' });
  registry.add('xiaoyu-bot-plugin-nokw', '0.1.0', {
    pluginId: 'custom.nokw',
    keywords: ['xiaoyu-bot-plugin'],
    // 模拟“npm 元数据说有关键词、包内 package.json 没写”的情况
    metaKeywords: ['xiaoyu-bot-plugin'],
  });
  const { app, call } = await boot(registry.base);
  try {
    let res = await call('/api/market/install', { method: 'POST', body: JSON.stringify({ name: 'xiaoyu-bot-plugin-needsdep' }) });
    assert.equal(res.status, 400);
    assert.match(res.body.error, /暂不自动安装的依赖/);

    res = await call('/api/market/install', { method: 'POST', body: JSON.stringify({ name: 'xiaoyu-bot-plugin-dup' }) });
    assert.equal(res.status, 400);
    assert.match(res.body.error, /已存在相同 id 或同名的插件/);

    res = await call('/api/market/install', { method: 'POST', body: JSON.stringify({ name: 'left-pad' }) });
    assert.equal(res.status, 400);
    assert.match(res.body.error, /插件包名不合法/);

    res = await call('/api/market/uninstall', { method: 'POST', body: JSON.stringify({ id: 'xiaoyubot.menu' }) });
    assert.equal(res.status, 400);
    assert.match(res.body.error, /只能卸载插件市场安装的插件/);

    res = await call('/api/market/update', { method: 'POST', body: JSON.stringify({ id: 'xiaoyubot.menu' }) });
    assert.equal(res.status, 400);
    assert.match(res.body.error, /只有从插件市场安装的插件才能在线更新/);
  } finally {
    await app.close();
    await registry.close();
  }
});

test('插件市场索引：官方/社区标签、npm 合并去重与 GitHub Release 安装更新', async () => {
  const buildRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'yc-market-index-'));
  const registry = await startRegistry(buildRoot);
  registry.add('xiaoyu-bot-plugin-indexed', '0.1.0', { pluginId: 'custom.indexed', keywords: ['xiaoyu-bot-plugin'] });
  const zip1 = makeZipPackage(buildRoot, { name: 'xiaoyu-bot-plugin-ghzip', version: '0.1.0', pluginId: 'custom.ghzip' });
  const url1 = registry.addRelease('ghzip-0.1.0.zip', zip1.buffer);
  const baseIndex = (release) => ({
    schema: 1,
    updatedAt: '2026-12-31T00:00:00.000Z',
    plugins: [
      {
        name: 'xiaoyu-bot-plugin-ghzip',
        tier: 'official',
        source: 'github',
        id: 'custom.ghzip',
        title: '压缩包插件',
        description: '从 GitHub Release 安装的测试插件',
        author: 'tester',
        license: 'MIT',
        homepage: 'https://example.com/ghzip',
        repository: 'https://example.com/ghzip',
        category: '实用工具',
        keywords: ['xiaoyu-bot-plugin'],
        permissions: ['messages:read', 'messages:send'],
        release,
      },
      {
        name: 'xiaoyu-bot-plugin-indexed',
        tier: 'community',
        source: 'npm',
        id: 'custom.indexed',
        title: '索引里的 npm 插件',
        description: '索引与 npm 搜索合并',
        category: '聊天娱乐',
      },
    ],
  });
  registry.setIndex(baseIndex({ version: '0.1.0', url: url1, sha256: zip1.sha256, format: 'zip', size: zip1.size, publishedAt: '2026-12-30T00:00:00.000Z' }));
  const { app, call } = await boot(registry.base, { indexUrls: [`${registry.base}/index.json`] });
  try {
    let res = await call('/api/market?refresh=1');
    assert.equal(res.status, 200);
    assert.equal(res.body.indexError, '');
    assert.equal(res.body.indexSource, `${registry.base}/index.json`);
    assert.equal(res.body.indexUpdatedAt, '2026-12-31T00:00:00.000Z');
    const gh = res.body.plugins.find((p) => p.packageName === 'xiaoyu-bot-plugin-ghzip');
    assert.ok(gh);
    assert.equal(gh.tier, 'official');
    assert.equal(gh.marketSource, 'github');
    assert.equal(gh.version, '0.1.0');
    assert.equal(gh.size, zip1.size);
    assert.equal(gh.id, 'custom.ghzip');
    assert.equal(gh.category, '实用工具');
    const indexed = res.body.plugins.filter((p) => p.packageName === 'xiaoyu-bot-plugin-indexed');
    assert.equal(indexed.length, 1);
    assert.equal(indexed[0].tier, 'community');
    assert.equal(indexed[0].id, 'custom.indexed');
    assert.equal(indexed[0].version, '0.1.0');

    res = await call('/api/market/install', { method: 'POST', body: JSON.stringify({ name: 'xiaoyu-bot-plugin-ghzip' }) });
    assert.equal(res.status, 200);
    assert.equal(res.body.needsConfirm, true);
    assert.equal(res.body.plan.source, 'github');
    assert.equal(res.body.plan.tier, 'official');
    assert.equal(res.body.plan.repository, 'https://example.com/ghzip');
    res = await call('/api/market/install', { method: 'POST', body: JSON.stringify({ name: 'xiaoyu-bot-plugin-ghzip', confirm: true }) });
    assert.equal(res.status, 200);
    assert.equal(res.body.installed, true);
    assert.equal(res.body.plugin.version, '0.1.0');
    assert.equal(res.body.plugin.tier, 'official');
    assert.equal(res.body.plugin.marketSource, 'github');
    let msg = await call('/api/dev/mock-message', { method: 'POST', body: JSON.stringify({ text: '~ghhello' }) });
    assert.equal(msg.body.replies[0].text, 'gh-zip-0.1.0');

    const zip2 = makeZipPackage(buildRoot, { name: 'xiaoyu-bot-plugin-ghzip', version: '0.2.0', pluginId: 'custom.ghzip' });
    const url2 = registry.addRelease('ghzip-0.2.0.zip', zip2.buffer);
    registry.setIndex(baseIndex({ version: '0.2.0', url: url2, sha256: zip2.sha256, format: 'zip', size: zip2.size, publishedAt: '2026-12-31T00:00:00.000Z' }));
    res = await call('/api/market?refresh=1');
    const listed = res.body.plugins.find((p) => p.id === 'custom.ghzip');
    assert.equal(listed.updateAvailable, true);
    assert.equal(listed.latestVersion, '0.2.0');
    res = await call('/api/market/update', { method: 'POST', body: JSON.stringify({ id: 'custom.ghzip' }) });
    assert.equal(res.status, 200);
    assert.equal(res.body.updated, true);
    assert.equal(res.body.plugin.version, '0.2.0');
    assert.equal(res.body.plugin.tier, 'official');
    assert.equal(res.body.plugin.marketSource, 'github');
    msg = await call('/api/dev/mock-message', { method: 'POST', body: JSON.stringify({ text: '~ghhello' }) });
    assert.equal(msg.body.replies[0].text, 'gh-zip-0.2.0');

    res = await call('/api/market?refresh=1');
    const after = res.body.plugins.find((p) => p.id === 'custom.ghzip');
    assert.equal(after.updateAvailable, false);
    assert.equal(after.latestVersion, '0.2.0');
  } finally {
    await app.close();
    await registry.close();
    fs.rmSync(buildRoot, { recursive: true, force: true });
  }
});

test('0.6.0 老用户升级：自动迁移已装官方插件到市场并保留启用状态', async () => {
  const buildRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'yc-market-migrate-'));
  const registry = await startRegistry(buildRoot);
  registry.add('xiaoyu-bot-plugin-bili-dynamic', '0.2.0', { pluginId: 'xiaoyubot.bili-dynamic', category: '资讯推送' });
  registry.add('xiaoyu-bot-plugin-hotnews', '0.2.0', { pluginId: 'xiaoyubot.hotnews', category: '资讯推送' });
  registry.add('xiaoyu-bot-plugin-miyou', '0.4.0', { pluginId: 'xiaoyubot.miyou', category: '游戏助手' });
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'yc-market-old-'));
  const configPath = path.join(tmp, 'config.json');
  const dataDir = path.join(tmp, 'data');
  fs.mkdirSync(dataDir, { recursive: true });
  fs.writeFileSync(configPath, JSON.stringify({
    server: { host: '127.0.0.1', port: 0 },
    access: { allowAll: true, allowPrivate: true, allowedUsers: [], allowedGroups: [] },
    plugins: { disabled: ['xiaoyubot.hotnews', 'xiaoyubot.miyou', 'xiaoyubot.gallery'] },
  }));
  const app = await createApp({
    configPath,
    dataDir,
    adminToken: 'unit-token',
    logger,
    marketOptions: { registries: [registry.base], indexUrls: [] },
  });
  try {
    const ids = app.manager.listPlugins().map((p) => p.id);
    assert.deepEqual(ids.sort(), ['xiaoyubot.bili-dynamic', 'xiaoyubot.hotnews', 'xiaoyubot.menu', 'xiaoyubot.miyou']);
    const enabled = app.manager.listPlugins().filter((p) => p.enabled).map((p) => p.id).sort();
    assert.deepEqual(enabled, ['xiaoyubot.bili-dynamic', 'xiaoyubot.menu']);
    const disk = JSON.parse(fs.readFileSync(configPath, 'utf8'));
    assert.equal(disk.plugins.marketMigrated, true);
    assert.deepEqual(disk.plugins.disabled.sort(), ['xiaoyubot.hotnews', 'xiaoyubot.miyou']);
    const miyou = app.manager.listPlugins().find((p) => p.id === 'xiaoyubot.miyou');
    assert.equal(miyou.source, 'market');
  } finally {
    await app.close();
    await registry.close();
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});
