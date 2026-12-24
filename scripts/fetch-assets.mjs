#!/usr/bin/env node
// 下载并安装官方插件素材包（三大素材目录不进 git 仓库，统一放在 GitHub Release）。
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { createReadStream } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const META_FILE = path.join(ROOT, 'scripts', 'assets-meta.json');
const MARKER_FILE = path.join(ROOT, '.assets-installed.json');
const ASSET_DIRS = [
  'plugins/official.catalog/assets',
  'plugins/official.guide/assets',
  'plugins/official.miyoushe/assets',
];
const CACHE_DIR = process.env.XIAOYU_ASSETS_CACHE_DIR
  || path.join(os.homedir(), '.cache', 'xiaoyu-bot', 'assets');

function readMeta() {
  return JSON.parse(fs.readFileSync(META_FILE, 'utf8'));
}

function readMarker() {
  try {
    return JSON.parse(fs.readFileSync(MARKER_FILE, 'utf8'));
  } catch {
    return null;
  }
}

function dirsPresent() {
  return ASSET_DIRS.every((dir) => {
    const full = path.join(ROOT, dir);
    try {
      return fs.statSync(full).isDirectory() && fs.readdirSync(full).length > 0;
    } catch {
      return false;
    }
  });
}

function writeMarker(meta) {
  fs.writeFileSync(MARKER_FILE, JSON.stringify({
    asset: meta.asset,
    sha256: meta.sha256,
    installedAt: new Date().toISOString(),
  }, null, 2) + '\n');
}

export function assetsInstalled(meta = readMeta()) {
  const marker = readMarker();
  return Boolean(marker && marker.sha256 === meta.sha256 && dirsPresent());
}

function sha256File(file) {
  return new Promise((resolve, reject) => {
    const hash = createHash('sha256');
    const stream = createReadStream(file);
    stream.on('data', (chunk) => hash.update(chunk));
    stream.on('error', reject);
    stream.on('end', () => resolve(hash.digest('hex')));
  });
}

function formatMB(bytes) {
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}

async function download(url, dest, meta) {
  const tmp = `${dest}.part`;
  fs.mkdirSync(path.dirname(dest), { recursive: true });
  const response = await fetch(url, {
    headers: { 'user-agent': 'xiaoyu-bot-fetch-assets' },
    signal: AbortSignal.timeout(45 * 60 * 1000),
  }).catch((error) => {
    throw new Error(`下载素材包失败（${url}）：${error.message}`);
  });
  if (!response.ok || !response.body) {
    throw new Error(`下载素材包失败：HTTP ${response.status} ${response.statusText}`);
  }
  const total = Number(response.headers.get('content-length')) || meta.size || 0;
  const hash = createHash('sha256');
  let received = 0;
  let lastLog = 0;
  const out = fs.createWriteStream(tmp);
  try {
    for await (const chunk of response.body) {
      const buffer = Buffer.from(chunk);
      received += buffer.length;
      hash.update(buffer);
      if (!out.write(buffer)) await new Promise((resolve) => out.once('drain', resolve));
      const now = Date.now();
      if (now - lastLog > 5000) {
        lastLog = now;
        process.stderr.write(`下载素材包中：${formatMB(received)}${total ? ` / ${formatMB(total)}` : ''}\n`);
      }
    }
    await new Promise((resolve, reject) => out.end((error) => (error ? reject(error) : resolve())));
  } catch (error) {
    out.destroy();
    fs.rmSync(tmp, { force: true });
    throw new Error(`下载素材包中断：${error.message}`);
  }
  if (received !== Number(meta.size || 0)) {
    fs.rmSync(tmp, { force: true });
    throw new Error(`素材包大小不符：期望 ${meta.size} 字节，实际 ${received} 字节`);
  }
  const actual = hash.digest('hex');
  if (actual !== meta.sha256) {
    fs.rmSync(tmp, { force: true });
    throw new Error(`素材包校验失败：期望 ${meta.sha256}，实际 ${actual}`);
  }
  fs.renameSync(tmp, dest);
  return actual;
}

function extractPack(archive) {
  for (const dir of ASSET_DIRS) {
    fs.rmSync(path.join(ROOT, dir), { recursive: true, force: true });
  }
  const result = spawnSync('tar', ['-xzf', archive, '-C', ROOT], { stdio: 'inherit' });
  if (result.error) throw new Error(`解压素材包失败，需要系统自带 tar 命令：${result.error.message}`);
  if (result.status !== 0) throw new Error(`解压素材包失败，tar 退出码 ${result.status}`);
  if (!dirsPresent()) throw new Error('解压后没有找到三大官方素材目录，素材包内容不完整');
}

export async function ensureAssets({ force = false, quiet = false } = {}) {
  const meta = readMeta();
  const marker = readMarker();
  if (!force && marker && marker.sha256 === meta.sha256 && dirsPresent()) {
    if (!quiet) console.log('官方素材已是当前版本，跳过下载。');
    return { skipped: true, ...meta };
  }
  if (!force && !marker && dirsPresent()) {
    writeMarker(meta);
    if (!quiet) console.log('检测到本地已有官方素材，已登记为当前素材包（跳过下载）。');
    return { skipped: true, ...meta };
  }

  const url = process.env.XIAOYU_ASSETS_URL
    || `https://github.com/${meta.repo}/releases/download/${meta.releaseTag}/${meta.asset}`;
  const cached = path.join(CACHE_DIR, meta.asset);
  let archive = cached;
  let needsDownload = force;

  if (!needsDownload && fs.existsSync(cached)) {
    try {
      const stat = fs.statSync(cached);
      if (stat.size === Number(meta.size || 0) && (await sha256File(cached)) === meta.sha256) {
        if (!quiet) console.log(`使用缓存的素材包：${cached}`);
      } else {
        fs.rmSync(cached, { force: true });
        needsDownload = true;
      }
    } catch {
      needsDownload = true;
    }
  } else if (!needsDownload) {
    needsDownload = true;
  }

  if (needsDownload) {
    if (!quiet) {
      console.log(`官方素材包未安装或已更新（约 ${formatMB(meta.size)}），开始下载：${url}`);
    }
    await download(url, cached, meta);
  }

  if (!quiet) console.log(`正在解压素材包到 ${ROOT} ...`);
  extractPack(archive);
  writeMarker(meta);
  if (!quiet) console.log(`官方素材安装完成：${meta.asset}（sha256 ${meta.sha256.slice(0, 12)}…）`);
  return { skipped: false, ...meta };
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
