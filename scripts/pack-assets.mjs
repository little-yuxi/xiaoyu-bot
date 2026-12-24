#!/usr/bin/env node
// 打包三大官方素材目录并生成 scripts/assets-meta.json；加 --publish 上传到 GitHub Release 的素材包 tag。
import fs from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { Readable } from 'node:stream';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const META_FILE = path.join(ROOT, 'scripts', 'assets-meta.json');
const ASSET_DIRS = [
  'plugins/official.catalog/assets',
  'plugins/official.guide/assets',
  'plugins/official.miyoushe/assets',
];

const args = process.argv.slice(2);
function argValue(name) {
  const index = args.indexOf(name);
  return index >= 0 ? args[index + 1] : undefined;
}
if (args.includes('--help') || args.includes('-h')) {
  console.log(`用法：node scripts/pack-assets.mjs [--source <仓库目录>] [--name <文件名>] [--publish] [--repo owner/repo] [--release-tag assets-1]

生成单包素材压缩包到 dist/assets/ 并更新 scripts/assets-meta.json。
--publish 需要环境变量 GITHUB_TOKEN，并把压缩包上传到指定 tag 对应的 GitHub Release（需先创建该 Release）。`);
  process.exit(0);
}

const source = path.resolve(argValue('--source') || ROOT);
const oldMeta = (() => {
  try {
    return JSON.parse(fs.readFileSync(META_FILE, 'utf8'));
  } catch {
    return {};
  }
})();
const repo = argValue('--repo') || oldMeta.repo || 'little-yuxi/xiaoyu-bot';
const releaseTag = argValue('--release-tag') || oldMeta.releaseTag || 'assets-1';
const now = new Date();
const pad = (n) => String(n).padStart(2, '0');
const stamp = `${now.getFullYear()}${pad(now.getMonth() + 1)}${pad(now.getDate())}`;
const assetName = argValue('--name')
  || `xiaoyu-bot-assets-${stamp}-${pad(now.getHours())}${pad(now.getMinutes())}${pad(now.getSeconds())}.tar.gz`;
const outDir = path.join(ROOT, 'dist', 'assets');
const outFile = path.join(outDir, assetName);

for (const dir of ASSET_DIRS) {
  const full = path.join(source, dir);
  if (!fs.existsSync(full) || !fs.statSync(full).isDirectory()) {
    console.error(`[pack-assets] 找不到素材目录：${full}`);
    process.exit(1);
  }
}
fs.mkdirSync(outDir, { recursive: true });
console.log(`[pack-assets] 打包 ${ASSET_DIRS.length} 个素材目录 -> ${outFile}`);
const tar = spawnSync('tar', ['-czf', outFile, '-C', source, ...ASSET_DIRS], { stdio: 'inherit' });
if (tar.error) {
  console.error(`[pack-assets] 打包失败（需要系统 tar）：${tar.error.message}`);
  process.exit(1);
}
if (tar.status !== 0) {
  console.error(`[pack-assets] tar 退出码 ${tar.status}`);
  process.exit(1);
}

const hash = createHash('sha256');
const stream = fs.createReadStream(outFile);
for await (const chunk of stream) hash.update(chunk);
const sha256 = hash.digest('hex');
const size = fs.statSync(outFile).size;
const meta = { repo, releaseTag, asset: assetName, sha256, size };
console.log(`[pack-assets] 大小 ${(size / 1024 / 1024).toFixed(1)} MB，sha256 ${sha256}`);

if (args.includes('--publish')) {
  const token = process.env.GITHUB_TOKEN;
  if (!token) {
    console.error('[pack-assets] --publish 需要环境变量 GITHUB_TOKEN');
    process.exit(1);
  }
  const headers = {
    authorization: `Bearer ${token}`,
    accept: 'application/vnd.github+json',
    'user-agent': 'xiaoyu-bot-pack-assets',
  };
  const releaseRes = await fetch(`https://api.github.com/repos/${repo}/releases/tags/${releaseTag}`, { headers });
  if (!releaseRes.ok) {
    console.error(`[pack-assets] 找不到 Release tag ${releaseTag}（HTTP ${releaseRes.status}），请先创建该素材包 Release`);
    process.exit(1);
  }
  const release = await releaseRes.json();
  console.log(`[pack-assets] 上传到 Release ${releaseTag}（id ${release.id}）...`);
  const uploadUrl = `https://uploads.github.com/repos/${repo}/releases/${release.id}/assets?name=${encodeURIComponent(assetName)}`;
  const upload = await fetch(uploadUrl, {
    method: 'POST',
    headers: {
      ...headers,
      'content-type': 'application/gzip',
      'content-length': String(size),
    },
    body: Readable.toWeb(fs.createReadStream(outFile)),
    duplex: 'half',
    signal: AbortSignal.timeout(45 * 60 * 1000),
  });
  const uploaded = await upload.json().catch(() => ({}));
  if (!upload.ok) {
    console.error(`[pack-assets] 上传失败 HTTP ${upload.status}：${uploaded.message || '未知错误'}`);
    process.exit(1);
  }
  console.log(`[pack-assets] 上传完成：${uploaded.name}（${uploaded.size} 字节）`);
  if (uploaded.size !== size) {
    console.error('[pack-assets] 上传后远端大小与本地不一致，未更新 meta');
    process.exit(1);
  }
}

fs.writeFileSync(META_FILE, JSON.stringify(meta, null, 2) + '\n');
console.log(`[pack-assets] 已更新 ${META_FILE}`);
