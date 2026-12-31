#!/usr/bin/env node
// 可选的开发者 / CI 脚本：把「公共底座 + 4 个游戏包」全部下载并解压进 plugins/official.miyou/assets，供跑测试或离线构建使用。
// 普通用户启动时不再自动下载；按需下载由 src/asset-packs.mjs + 控制台 / ~下载 指令完成。
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { tarExtractArgs } from '../src/tar.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const META_FILE = path.join(ROOT, 'scripts', 'assets-meta.json');
const MARKER_FILE = path.join(ROOT, '.assets-installed.json');
const LEGACY_DIRS = [
  'plugins/official.miyou/assets/catalog',
  'plugins/official.miyou/assets/guide/cards',
  'plugins/official.miyou/assets/miyoushe',
];
const CACHE_DIR = process.env.XIAOYU_ASSETS_CACHE_DIR
  || path.join(os.homedir(), '.cache', 'xiaoyu-bot', 'assets');

function readMeta() {
  const meta = JSON.parse(fs.readFileSync(META_FILE, 'utf8'));
  if (!meta || meta.schema !== 2 || !meta.packs || typeof meta.packs !== 'object') {
    throw new Error('scripts/assets-meta.json 不是按需素材包格式（schema 2）');
  }
  return meta;
}

function readMarker() {
  try { return JSON.parse(fs.readFileSync(MARKER_FILE, 'utf8')); } catch { return null; }
}

function legacyPresent() {
  return LEGACY_DIRS.every((dir) => {
    try {
      const full = path.join(ROOT, dir);
      return fs.statSync(full).isDirectory() && fs.readdirSync(full).length > 0;
    } catch { return false; }
  });
}

function sha256File(file) {
  return new Promise((resolve, reject) => {
    const hash = createHash('sha256');
    const stream = fs.createReadStream(file);
    stream.on('data', (chunk) => hash.update(chunk));
    stream.on('error', reject);
    stream.on('end', () => resolve(hash.digest('hex')));
  });
}

function formatMB(bytes) {
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}

function urlsFor(meta, pack) {
  const base = String(process.env.XIAOYU_ASSETS_BASE_URL || '').trim();
  if (base) return [`${base.replace(/\/+$/, '')}/${pack.file}`];
  const direct = `https://github.com/${meta.repo}/releases/download/${meta.releaseTag}/${pack.file}`;
  const mirror = `https://gh-proxy.com/${direct}`;
  return process.env.XIAOYU_ASSETS_MIRROR === 'off' ? [direct] : [mirror, direct];
}

async function downloadFile(url, dest, pack) {
  const tmp = `${dest}.part`;
  fs.mkdirSync(path.dirname(dest), { recursive: true });
  const response = await fetch(url, {
    headers: { 'user-agent': 'xiaoyu-bot-fetch-assets' },
    signal: AbortSignal.timeout(45 * 60 * 1000),
  }).catch((error) => {
    throw new Error(`下载 ${pack.file} 失败（${url}）：${error.message}`);
  });
  if (!response.ok || !response.body) {
    throw new Error(`下载 ${pack.file} 失败：HTTP ${response.status} ${response.statusText}`);
  }
  const hash = createHash('sha256');
  let received = 0;
  const out = fs.createWriteStream(tmp);
  try {
    for await (const chunk of response.body) {
      const buffer = Buffer.from(chunk);
      received += buffer.length;
      hash.update(buffer);
      if (!out.write(buffer)) await new Promise((resolve) => out.once('drain', resolve));
    }
    await new Promise((resolve, reject) => out.end((error) => (error ? reject(error) : resolve())));
  } catch (error) {
    out.destroy();
    fs.rmSync(tmp, { force: true });
    throw new Error(`下载 ${pack.file} 中断：${error.message}`);
  }
  if (Number(pack.size) && received !== Number(pack.size)) {
    fs.rmSync(tmp, { force: true });
    throw new Error(`${pack.file} 大小不符：期望 ${pack.size} 字节，实际 ${received} 字节`);
  }
  const actual = hash.digest('hex');
  if (pack.sha256 && actual !== pack.sha256) {
    fs.rmSync(tmp, { force: true });
    throw new Error(`${pack.file} 校验失败：期望 ${pack.sha256}，实际 ${actual}`);
  }
  fs.renameSync(tmp, dest);
  return actual;
}

function extractPack(archive, pack) {
  const tmp = path.join(ROOT, '.tmp-assets-extract');
  fs.rmSync(tmp, { recursive: true, force: true });
  fs.mkdirSync(tmp, { recursive: true });
  const tar = spawnSync('tar', tarExtractArgs(archive, tmp), { stdio: 'inherit' });
  if (tar.error) throw new Error(`解压素材包失败，需要系统 tar 命令：${tar.error.message}`);
  if (tar.status !== 0) throw new Error(`解压素材包失败，tar 退出码 ${tar.status}`);
  try {
    for (const rel of pack.paths || []) {
      if (!fs.existsSync(path.join(tmp, rel))) throw new Error(`${pack.file} 缺少 ${rel}`);
    }
    // 素材包仍按旧插件 id 分包；解压后放进 official.miyou/assets 的 catalog / miyoushe / guide 子目录。
    const copy = (srcRel, destRel, recursive = true) => {
      const src = path.join(tmp, srcRel);
      if (!fs.existsSync(src)) return;
      const dest = path.join(ROOT, destRel);
      fs.mkdirSync(path.dirname(dest), { recursive: true });
      fs.cpSync(src, dest, { recursive, force: true });
    };
    // 拆包后单个游戏包不一定包含所有顶层目录（例如 zzz 包没有 official.catalog），缺了就直接跳过。
    for (const dir of ['official.catalog', 'official.miyoushe']) {
      const srcDir = path.join(tmp, dir);
      if (!fs.existsSync(srcDir)) continue;
      const destDir = dir === 'official.catalog' ? 'catalog' : 'miyoushe';
      for (const entry of fs.readdirSync(srcDir, { withFileTypes: true })) {
        if (!entry.name) continue;
        copy(`${dir}/${entry.name}`, `plugins/official.miyou/assets/${destDir}/${entry.name}`, entry.isDirectory());
      }
    }
    copy('official.guide/NOTICE.md', 'plugins/official.miyou/assets/guide/NOTICE.md', false);
    copy('official.guide/manifest.json', 'plugins/official.miyou/assets/guide/cards/manifest.json', false);
    for (const game of ['gs', 'sr', 'zzz']) copy(`official.guide/${game}`, `plugins/official.miyou/assets/guide/cards/${game}`);
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
}

function writeMarker(meta, packs) {
  fs.writeFileSync(MARKER_FILE, JSON.stringify({
    schema: 2,
    version: meta.version,
    packs,
    installedAt: new Date().toISOString(),
  }, null, 2) + '\n');
}

export function assetsInstalled(meta = readMeta()) {
  const marker = readMarker();
  return Boolean(marker && marker.version === meta.version && legacyPresent());
}

export async function ensureAssets({ force = false, quiet = false } = {}) {
  const meta = readMeta();
  const marker = readMarker();
  if (!force && marker && marker.version === meta.version && legacyPresent()) {
    if (!quiet) console.log('官方全量素材已是当前版本，跳过下载。');
    return { skipped: true, version: meta.version, packs: marker.packs || [] };
  }

  const ids = meta.order.filter((id) => meta.packs[id]);
  const archives = [];
  for (const id of ids) {
    const pack = meta.packs[id];
    const cached = path.join(CACHE_DIR, pack.file);
    let ok = false;
    if (!force && fs.existsSync(cached)) {
      try {
        const st = fs.statSync(cached);
        ok = (!pack.size || st.size === Number(pack.size))
          && (!pack.sha256 || (await sha256File(cached)) === pack.sha256);
      } catch { ok = false; }
    }
    if (!ok) {
      if (!quiet) console.log(`下载 ${pack.name || id}（${formatMB(pack.size)}）...`);
      let lastError = null;
      for (const url of urlsFor(meta, pack)) {
        try { await downloadFile(url, cached, pack); lastError = null; break; } catch (err) { lastError = err; }
      }
      if (lastError) throw new Error(`下载 ${id} 失败：${lastError.message}`);
    }
    archives.push({ id, pack, cached });
  }
  for (const { id, pack, cached } of archives) {
    if (!quiet) console.log(`解压 ${pack.name || id} ...`);
    extractPack(cached, pack);
  }
  if (!legacyPresent()) throw new Error('解压后没有找到完整的官方素材目录');
  writeMarker(meta, ids);
  if (!quiet) console.log(`官方全量素材安装完成（${ids.length} 个包，版本 ${meta.version}）`);
  return { skipped: false, version: meta.version, packs: ids };
}

const invokedDirectly = process.argv[1]
  && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);

if (invokedDirectly) {
  const force = process.argv.includes('--force');
  ensureAssets({ force }).catch((error) => {
    console.error(`[fetch-assets] ${error.message}`);
    process.exitCode = 1;
  });
}
