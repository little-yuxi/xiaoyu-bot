import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { spawnSync } from 'node:child_process';

export function isValidVersion(v) {
  return typeof v === 'string' && /^\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?$/.test(v);
}

export function compareVersions(a, b) {
  if (!isValidVersion(a) || !isValidVersion(b)) throw new Error('版本号格式无效，需要 x.y.z');
  const [ac, apre] = a.split('-', 2);
  const [bc, bpre] = b.split('-', 2);
  const ap = ac.split('.').map(Number);
  const bp = bc.split('.').map(Number);
  for (let i = 0; i < 3; i++) if (ap[i] !== bp[i]) return ap[i] > bp[i] ? 1 : -1;
  if (!apre && !bpre) return 0;
  if (!apre) return 1;
  if (!bpre) return -1;
  return apre === bpre ? 0 : apre > bpre ? 1 : -1;
}

export function validateManifest(m) {
  if (!m || typeof m !== 'object') throw new Error('更新清单必须是 JSON 对象');
  if (!isValidVersion(m.version)) throw new Error('更新清单 version 无效');
  if (typeof m.url !== 'string' || !m.url.trim()) throw new Error('更新清单缺少 url');
  if (typeof m.sha256 !== 'string' || !/^[a-f0-9]{64}$/i.test(m.sha256)) throw new Error('更新清单缺少合法 sha256');
  if (m.minVersion && !isValidVersion(m.minVersion)) throw new Error('更新清单 minVersion 无效');
  return {
    version: m.version,
    url: m.url.trim(),
    sha256: m.sha256.toLowerCase(),
    minVersion: m.minVersion || null,
    notes: typeof m.notes === 'string' ? m.notes : '',
    publishedAt: m.publishedAt || null,
    channel: m.channel || 'stable',
  };
}

async function readSource(source) {
  if (/^https?:\/\//i.test(source)) {
    const res = await fetch(source, { headers: { 'user-agent': 'miyoucabin-updater' }, signal: AbortSignal.timeout(20000) });
    if (!res.ok) throw new Error(`下载失败 HTTP ${res.status}: ${source}`);
    return res;
  }
  const p = source.startsWith('file://') ? new URL(source) : path.resolve(source);
  return fs.readFileSync(p);
}

export async function loadManifest(manifestUrl) {
  const raw = await readSource(manifestUrl);
  let parsed;
  try {
    parsed = JSON.parse(typeof raw === 'string' || Buffer.isBuffer(raw) ? raw.toString('utf8') : await raw.text());
  } catch (err) {
    throw new Error(`更新清单 JSON 解析失败: ${err.message}`);
  }
  return validateManifest(parsed);
}

function resolveAssetUrl(manifestUrl, asset) {
  if (/^https?:\/\//i.test(asset)) return asset;
  if (asset.startsWith('file://')) return asset;
  if (/^https?:\/\//i.test(manifestUrl)) return new URL(asset, manifestUrl).toString();
  const base = manifestUrl.startsWith('file://') ? path.dirname(new URL(manifestUrl).pathname) : path.dirname(path.resolve(manifestUrl));
  return path.resolve(base, asset);
}

export function sha256File(file) {
  return crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');
}

export async function checkForUpdate({ currentVersion, manifestUrl }) {
  if (!manifestUrl) return { configured: false, currentVersion };
  const manifest = await loadManifest(manifestUrl);
  if (manifest.minVersion && compareVersions(currentVersion, manifest.minVersion) < 0) {
    throw new Error(`当前版本 ${currentVersion} 低于清单要求的最低版本 ${manifest.minVersion}`);
  }
  return {
    configured: true,
    currentVersion,
    latestVersion: manifest.version,
    available: compareVersions(manifest.version, currentVersion) > 0,
    notes: manifest.notes,
    publishedAt: manifest.publishedAt,
    channel: manifest.channel,
  };
}

export async function downloadUpdate({ manifestUrl, manifest, destFile }) {
  const url = resolveAssetUrl(manifestUrl, manifest.url);
  fs.mkdirSync(path.dirname(destFile), { recursive: true });
  let hash = crypto.createHash('sha256');
  if (/^https?:\/\//i.test(url)) {
    const res = await fetch(url, { signal: AbortSignal.timeout(60000) });
    if (!res.ok) throw new Error(`下载失败 HTTP ${res.status}`);
    const tmp = `${destFile}.part`;
    await pipeline(Readable.fromWeb(res.body), fs.createWriteStream(tmp), new (await import('node:stream')).Transform({
      transform(chunk, _enc, cb) {
        hash.update(chunk);
        cb(null, chunk);
      },
    }));
    if (hash.digest('hex') !== manifest.sha256) {
      fs.rmSync(tmp, { force: true });
      throw new Error('下载文件 sha256 与清单不一致');
    }
    fs.renameSync(tmp, destFile);
  } else {
    const from = url.startsWith('file://') ? new URL(url) : url;
    const bytes = fs.readFileSync(from);
    hash.update(bytes);
    if (hash.digest('hex') !== manifest.sha256) throw new Error('文件 sha256 与清单不一致');
    fs.copyFileSync(from, destFile);
  }
  return destFile;
}

function linkTarget(link) {
  try {
    return fs.readlinkSync(link);
  } catch {
    return null;
  }
}

export function rollbackUpdate(installDir) {
  const current = path.join(installDir, 'current');
  const previous = path.join(installDir, 'previous');
  if (!fs.existsSync(current) || !fs.existsSync(previous)) throw new Error('没有可回滚的 previous 版本');
  const cur = linkTarget(current);
  const prev = linkTarget(previous);
  if (!cur || !prev) throw new Error('current/previous 不是软链接，无法回滚');
  fs.renameSync(current, `${current}.swap`);
  fs.symlinkSync(prev, current, 'dir');
  fs.renameSync(previous, `${previous}.swap`);
  fs.symlinkSync(cur, previous, 'dir');
  fs.rmSync(`${current}.swap`, { recursive: true, force: true });
  fs.rmSync(`${previous}.swap`, { recursive: true, force: true });
  return { current: path.resolve(installDir, prev), previous: path.resolve(installDir, cur) };
}

export function extractRelease({ archivePath, manifest, installDir }) {
  if (sha256File(archivePath) !== manifest.sha256) throw new Error('更新包 sha256 不一致');
  const releases = path.join(installDir, 'releases');
  fs.mkdirSync(releases, { recursive: true });
  const tmp = path.join(releases, `.tmp-${process.pid}-${Date.now()}`);
  fs.mkdirSync(tmp, { recursive: true });
  const r = spawnSync('tar', ['-xzf', archivePath, '-C', tmp], { encoding: 'utf8' });
  if (r.status !== 0) {
    fs.rmSync(tmp, { recursive: true, force: true });
    throw new Error(`解压更新包失败: ${(r.stderr || r.stdout || '').trim()}`);
  }
  const entries = fs.readdirSync(tmp).filter((n) => !n.startsWith('.'));
  const root = entries.length === 1 && fs.statSync(path.join(tmp, entries[0])).isDirectory() ? path.join(tmp, entries[0]) : tmp;
  const pkgFile = path.join(root, 'package.json');
  if (!fs.existsSync(pkgFile)) throw new Error('更新包根目录缺少 package.json');
  const pkg = JSON.parse(fs.readFileSync(pkgFile, 'utf8'));
  if (pkg.version !== manifest.version) throw new Error(`更新包版本 ${pkg.version} 与清单 ${manifest.version} 不一致`);
  const releaseDir = path.join(releases, manifest.version);
  if (fs.existsSync(releaseDir)) fs.rmSync(releaseDir, { recursive: true, force: true });
  fs.renameSync(root, releaseDir);
  if (root === tmp) fs.rmSync(tmp, { recursive: true, force: true });
  else fs.rmSync(tmp, { recursive: true, force: true });
  const current = path.join(installDir, 'current');
  const previous = path.join(installDir, 'previous');
  fs.rmSync(`${current}.tmp-${process.pid}`, { force: true });
  const tmpLink = `${current}.tmp-${process.pid}`;
  fs.symlinkSync(path.join('releases', manifest.version), tmpLink, 'dir');
  if (fs.existsSync(current)) {
    if (fs.existsSync(previous)) fs.rmSync(previous, { recursive: true, force: true });
    fs.renameSync(current, previous);
  }
  fs.renameSync(tmpLink, current);
  return {
    releaseDir,
    current: path.resolve(installDir, linkTarget(current)),
    previous: fs.existsSync(previous) ? path.resolve(installDir, linkTarget(previous)) : null,
    restartRequired: true,
  };
}
