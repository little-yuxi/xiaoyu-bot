#!/usr/bin/env node
// 把官方素材按「公共底座 + 4 个游戏包」打入 GitHub Release，并生成 scripts/assets-meta.json。
// 生成 5 个包：common / gs / sr / zzz / xbgd；每个包解压后顶层都是插件 id 目录，运行时由 src/asset-packs.mjs 安装到数据目录。
import fs from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { Readable } from 'node:stream';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const META_FILE = path.join(ROOT, 'scripts', 'assets-meta.json');
const OUT_DIR = path.join(ROOT, 'dist', 'assets');
const args = process.argv.slice(2);
function argValue(name) {
  const index = args.indexOf(name);
  return index >= 0 ? args[index + 1] : undefined;
}
if (args.includes('--help') || args.includes('-h')) {
  console.log(`用法：node scripts/pack-assets.mjs [--source <仓库目录>] [--publish] [--repo owner/repo] [--release-tag assets-2] [--version YYYYMMDD] [--only common,gs]

生成 5 个按需素材包到 dist/assets/ 并更新 scripts/assets-meta.json。
--publish 需要环境变量 GITHUB_TOKEN；会创建/复用 release tag，占用同名资产并上传。`);
  process.exit(0);
}

const source = path.resolve(argValue('--source') || ROOT);
const oldMeta = (() => {
  try { return JSON.parse(fs.readFileSync(META_FILE, 'utf8')); } catch { return {}; }
})();
const repo = argValue('--repo') || oldMeta.repo || 'little-yuxi/xiaoyu-bot';
const releaseTag = argValue('--release-tag') || 'assets-2';
const now = new Date();
const pad = (n) => String(n).padStart(2, '0');
const stamp = argValue('--version') || `${now.getFullYear()}${pad(now.getMonth() + 1)}${pad(now.getDate())}`;
const only = argValue('--only') ? new Set(argValue('--only').split(',').filter(Boolean)) : null;

const MIYOUSHE_COMMON = [
  'LICENSE-DroidSansFallback.txt', 'LICENSE-miao-plugin.txt', 'OFL-ZCOOLKuaiLe.txt', 'ZCOOLKuaiLe.ttf',
  'card-art', 'font-body.bin', 'font-body.json', 'regions', 'templates',
];
const GAME = {
  gs: { name: '原神素材包', game: '原神', aliases: ['原神', 'genshin', 'ys', 'gs'], desc: '原神图鉴、角色攻略、米游社名片/抽卡与日历素材' },
  sr: { name: '崩坏：星穹铁道素材包', game: '崩坏：星穹铁道', aliases: ['崩铁', '星铁', '星穹铁道', '崩坏星穹铁道', 'sr', 'hsr'], desc: '崩铁图鉴、角色攻略、米游社名片/战绩与日历素材' },
  zzz: { name: '绝区零素材包', game: '绝区零', aliases: ['绝区零', '绝区', 'zzz'], desc: '绝区零角色攻略、米游社名片/战绩与日历素材' },
  xbgd: { name: '星布谷地素材包', game: '星布谷地', aliases: ['星布谷地', '星谷', '谷地', 'xbgd'], desc: '星布谷地图鉴、米游社名片/签到与日历素材' },
};
const PACK_ORDER = ['common', 'gs', 'sr', 'zzz', 'xbgd'];
const SOURCES = {
  common: [
    ['plugins/official.miyou/assets/catalog/NOTICE.md', 'official.catalog/NOTICE.md'],
    ['plugins/official.miyou/assets/guide/NOTICE.md', 'official.guide/NOTICE.md'],
    ['plugins/official.miyou/assets/guide/cards/manifest.json', 'official.guide/manifest.json'],
    ...MIYOUSHE_COMMON.map((item) => [`plugins/official.miyou/assets/miyoushe/${item}`, `official.miyoushe/${item}`]),
  ],
  gs: [
    ...['gs-artifacts', 'gs-foods', 'gs-monsters', 'gs-weapons'].map((item) => [`plugins/official.miyou/assets/catalog/${item}`, `official.catalog/${item}`]),
    ['plugins/official.miyou/assets/guide/cards/gs', 'official.guide/gs'],
    ['plugins/official.miyou/assets/miyoushe/gs-profile', 'official.miyoushe/gs-profile'],
    ['plugins/official.miyou/assets/miyoushe/gacha-icons', 'official.miyoushe/gacha-icons'],
  ],
  sr: [
    ...['sr-artifacts', 'sr-monsters', 'sr-weapons'].map((item) => [`plugins/official.miyou/assets/catalog/${item}`, `official.catalog/${item}`]),
    ['plugins/official.miyou/assets/guide/cards/sr', 'official.guide/sr'],
    ['plugins/official.miyou/assets/miyoushe/hsr-profile', 'official.miyoushe/hsr-profile'],
  ],
  zzz: [
    ['plugins/official.miyou/assets/guide/cards/zzz', 'official.guide/zzz'],
    ['plugins/official.miyou/assets/miyoushe/zzz-profile', 'official.miyoushe/zzz-profile'],
  ],
  xbgd: [
    ...['xbgd-creatures', 'xbgd-dishes', 'xbgd-friends', 'xbgd-furniture', 'xbgd-outfits', 'xbgd-plants'].map((item) => [`plugins/official.miyou/assets/catalog/${item}`, `official.catalog/${item}`]),
  ],
};
const PATHS = {
  common: SOURCES.common.map(([, dest]) => dest),
  gs: SOURCES.gs.map(([, dest]) => dest),
  sr: SOURCES.sr.map(([, dest]) => dest),
  zzz: SOURCES.zzz.map(([, dest]) => dest),
  xbgd: SOURCES.xbgd.map(([, dest]) => dest),
};

function statTree(target) {
  const st = fs.statSync(target);
  if (st.isFile()) return { files: 1, size: st.size };
  let files = 0;
  let size = 0;
  for (const entry of fs.readdirSync(target)) {
    const sub = statTree(path.join(target, entry));
    files += sub.files;
    size += sub.size;
  }
  return { files, size };
}

function linkTree(src, dest) {
  const st = fs.statSync(src);
  if (st.isDirectory()) {
    fs.mkdirSync(dest, { recursive: true });
    for (const entry of fs.readdirSync(src)) linkTree(path.join(src, entry), path.join(dest, entry));
    return;
  }
  fs.mkdirSync(path.dirname(dest), { recursive: true });
  try {
    fs.linkSync(src, dest);
  } catch {
    fs.copyFileSync(src, dest);
  }
}

function topDirs(id) {
  return [...new Set(PATHS[id].map((rel) => rel.split('/')[0]))];
}

async function sha256File(file) {
  const hash = createHash('sha256');
  for await (const chunk of fs.createReadStream(file)) hash.update(chunk);
  return hash.digest('hex');
}

fs.mkdirSync(OUT_DIR, { recursive: true });
const packs = {};
for (const id of PACK_ORDER) {
  if (only && !only.has(id)) {
    if (oldMeta.packs?.[id]) packs[id] = oldMeta.packs[id];
    continue;
  }
  const stage = path.join(OUT_DIR, `.stage-${id}`);
  fs.rmSync(stage, { recursive: true, force: true });
  fs.mkdirSync(stage, { recursive: true });
  let totalFiles = 0;
  let totalUncompressed = 0;
  for (const [srcRel, destRel] of SOURCES[id]) {
    const src = path.join(source, srcRel);
    if (!fs.existsSync(src)) {
      console.error(`[pack-assets] 缺少素材：${src}`);
      process.exit(1);
    }
    const info = statTree(src);
    totalFiles += info.files;
    totalUncompressed += info.size;
    linkTree(src, path.join(stage, destRel));
  }
  const file = `xiaoyu-bot-assets-${id}-${stamp}.tar.gz`;
  const outFile = path.join(OUT_DIR, file);
  console.log(`[pack-assets] 打包 ${id}：${totalFiles} 个文件，未压缩 ${(totalUncompressed / 1048576).toFixed(1)} MB -> ${file}`);
  const tar = spawnSync('tar', ['-cf', outFile, '-I', 'gzip -1', '-C', stage, ...topDirs(id)], { stdio: 'inherit' });
  if (tar.error || tar.status !== 0) {
    console.error(`[pack-assets] 打包失败（需要系统 tar + gzip）：${tar.error?.message || `退出码 ${tar.status}`}`);
    process.exit(1);
  }
  fs.rmSync(stage, { recursive: true, force: true });
  const size = fs.statSync(outFile).size;
  const sha256 = await sha256File(outFile);
  console.log(`[pack-assets] ${id} 压缩后 ${(size / 1048576).toFixed(1)} MB，sha256 ${sha256.slice(0, 16)}…`);
  if (id === 'common') {
    packs.common = {
      name: '公共底座', game: '', aliases: ['公共', '公共底座', '底座', 'common'], deps: [],
      description: '米游社公共素材（名片/头像底图、字体、模板与许可）与图鉴/攻略公告；下载任意游戏包时自动安装',
      file, size, uncompressedSize: totalUncompressed, sha256, paths: PATHS.common, required: true,
    };
  } else {
    const g = GAME[id];
    packs[id] = {
      name: g.name, game: g.game, aliases: g.aliases, deps: ['common'], description: g.desc,
      file, size, uncompressedSize: totalUncompressed, sha256, paths: PATHS[id], required: false,
    };
  }
}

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
  const api = `https://api.github.com/repos/${repo}/releases`;
  let releaseRes = await fetch(`${api}/tags/${releaseTag}`, { headers });
  let release;
  if (releaseRes.status === 404) {
    console.log(`[pack-assets] 创建 Release tag ${releaseTag} ...`);
    releaseRes = await fetch(api, {
      method: 'POST',
      headers: { ...headers, 'content-type': 'application/json' },
      body: JSON.stringify({ tag_name: releaseTag, target_commitish: 'main', name: `按需游戏素材包 ${releaseTag}`, body: '小鱼机器人按游戏拆分的素材包（公共底座 + 原神 / 崩铁 / 绝区零 / 星布谷地）。由 scripts/pack-assets.mjs 生成。' }),
    });
    if (!releaseRes.ok) {
      console.error(`[pack-assets] 创建 Release 失败 HTTP ${releaseRes.status}：${await releaseRes.text()}`);
      process.exit(1);
    }
  } else if (!releaseRes.ok) {
    console.error(`[pack-assets] 查询 Release 失败 HTTP ${releaseRes.status}`);
    process.exit(1);
  }
  release = await releaseRes.json();
  console.log(`[pack-assets] 上传到 Release ${releaseTag}（id ${release.id}）...`);
  for (const id of PACK_ORDER) {
    if (only && !only.has(id)) continue;
    const pack = packs[id];
    const outFile = path.join(OUT_DIR, pack.file);
    for (const asset of release.assets || []) {
      if (asset.name !== pack.file) continue;
      const del = await fetch(`https://api.github.com/repos/${repo}/releases/assets/${asset.id}`, { method: 'DELETE', headers });
      if (!del.ok && del.status !== 404) {
        console.error(`[pack-assets] 删除旧资产 ${pack.file} 失败 HTTP ${del.status}`);
        process.exit(1);
      }
    }
    console.log(`[pack-assets] 上传 ${pack.file}（${(pack.size / 1048576).toFixed(1)} MB）...`);
    const upload = await fetch(`https://uploads.github.com/repos/${repo}/releases/${release.id}/assets?name=${encodeURIComponent(pack.file)}`, {
      method: 'POST',
      headers: { ...headers, 'content-type': 'application/gzip', 'content-length': String(pack.size) },
      body: Readable.toWeb(fs.createReadStream(outFile)),
      duplex: 'half',
      signal: AbortSignal.timeout(45 * 60 * 1000),
    });
    const uploaded = await upload.json().catch(() => ({}));
    if (!upload.ok) {
      console.error(`[pack-assets] 上传 ${pack.file} 失败 HTTP ${upload.status}：${uploaded.message || '未知错误'}`);
      process.exit(1);
    }
    if (Number(uploaded.size) !== pack.size) {
      console.error(`[pack-assets] ${pack.file} 上传后大小不一致（${uploaded.size} != ${pack.size}）`);
      process.exit(1);
    }
    console.log(`[pack-assets] 上传完成：${uploaded.name}（${uploaded.size} 字节）`);
  }
}

const meta = {
  schema: 2,
  version: stamp,
  repo,
  releaseTag,
  packs,
  order: PACK_ORDER.filter((id) => packs[id]),
};
fs.writeFileSync(META_FILE, JSON.stringify(meta, null, 2) + '\n');
console.log(`[pack-assets] 已更新 ${META_FILE}`);
