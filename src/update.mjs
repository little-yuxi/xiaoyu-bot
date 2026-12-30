import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { Readable, Transform } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { spawnSync } from 'node:child_process';
import { extractTarGz, tarExtractArgs } from './tar.mjs';

export const UPDATE_JOB_FILE = 'update-job.json';
export const ACTIVE_UPDATE_STATUSES = new Set([
  'queued', 'checking', 'downloading', 'verifying', 'extracting', 'preparing', 'restarting', 'healthcheck',
]);
const STATUSES = new Set([...ACTIVE_UPDATE_STATUSES, 'success', 'failed', 'rolled_back']);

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
  let size = null;
  if (m.size !== undefined && m.size !== null) {
    size = Number(m.size);
    if (!Number.isFinite(size) || size <= 0 || !Number.isInteger(size)) throw new Error('更新清单 size 无效');
  }
  return {
    version: m.version,
    url: m.url.trim(),
    sha256: m.sha256.toLowerCase(),
    size,
    minVersion: m.minVersion || null,
    notes: typeof m.notes === 'string' ? m.notes : '',
    publishedAt: m.publishedAt || null,
    channel: m.channel || 'stable',
  };
}

async function readSource(source) {
  if (/^https?:\/\//i.test(source)) {
    const res = await fetch(source, { headers: { 'user-agent': 'xiaoyu-bot-updater' }, signal: AbortSignal.timeout(20000) });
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
    size: manifest.size,
    publishedAt: manifest.publishedAt,
    channel: manifest.channel,
  };
}

export async function downloadUpdate({ manifestUrl, manifest, destFile, onProgress, timeoutMs = 5 * 60 * 1000 }) {
  const url = resolveAssetUrl(manifestUrl, manifest.url);
  fs.mkdirSync(path.dirname(destFile), { recursive: true });
  const report = typeof onProgress === 'function' ? onProgress : () => {};
  let hash = crypto.createHash('sha256');
  if (/^https?:\/\//i.test(url)) {
    const tmp = `${destFile}.part`;
    fs.rmSync(tmp, { force: true });
    try {
      const res = await fetch(url, {
        headers: { 'user-agent': 'xiaoyu-bot-updater' },
        signal: AbortSignal.timeout(timeoutMs),
      });
      if (!res.ok) throw new Error(`下载失败 HTTP ${res.status}`);
      if (!res.body) throw new Error('下载响应没有内容');
      const total = Number(res.headers.get('content-length')) || Number(manifest.size) || 0;
      let downloaded = 0;
      const progress = new Transform({
        transform(chunk, _enc, cb) {
          hash.update(chunk);
          downloaded += chunk.length;
          const percent = total ? Math.min(100, Math.round(downloaded / total * 100)) : 0;
          report({ downloaded, total, percent });
          cb(null, chunk);
        },
      });
      await pipeline(Readable.fromWeb(res.body), progress, fs.createWriteStream(tmp));
      if (hash.digest('hex') !== manifest.sha256) {
        throw new Error('下载文件 sha256 与清单不一致');
      }
      fs.renameSync(tmp, destFile);
      report({ downloaded, total: total || downloaded, percent: 100 });
    } catch (err) {
      fs.rmSync(tmp, { force: true });
      throw err;
    }
  } else {
    const from = url.startsWith('file://') ? new URL(url) : url;
    const bytes = fs.readFileSync(from);
    hash.update(bytes);
    if (hash.digest('hex') !== manifest.sha256) throw new Error('文件 sha256 与清单不一致');
    fs.copyFileSync(from, destFile);
    report({ downloaded: bytes.length, total: bytes.length, percent: 100 });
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

export function updateJobPath(dataDir) {
  return path.join(dataDir, UPDATE_JOB_FILE);
}

export function isActiveUpdateJob(job) {
  return Boolean(job && ACTIVE_UPDATE_STATUSES.has(job.status));
}

export function normalizeUpdateJob(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const str = (value, max) => (typeof value === 'string' ? value.slice(0, max) : '');
  const job = {
    id: str(raw.id, 80),
    action: raw.action === 'rollback' ? 'rollback' : raw.action === 'update' ? 'update' : '',
    status: STATUSES.has(raw.status) ? raw.status : '',
    currentVersion: str(raw.currentVersion, 64),
    targetVersion: str(raw.targetVersion, 64),
    message: str(raw.message, 500),
    error: str(raw.error, 1000),
    rolledBackTo: str(raw.rolledBackTo, 64),
    startedAt: str(raw.startedAt, 40),
    updatedAt: str(raw.updatedAt, 40),
    finishedAt: str(raw.finishedAt, 40),
  };
  const percent = Number(raw.percent);
  job.percent = Number.isFinite(percent) ? Math.max(0, Math.min(100, Math.round(percent))) : 0;
  if (!job.id || !job.action || !job.status) return null;
  return job;
}

export function readUpdateJob(dataDir) {
  if (!dataDir) return null;
  try {
    return normalizeUpdateJob(JSON.parse(fs.readFileSync(updateJobPath(dataDir), 'utf8')));
  } catch {
    return null;
  }
}

export function writeUpdateJob(dataDir, job) {
  const now = new Date().toISOString();
  const next = normalizeUpdateJob({
    ...job,
    startedAt: job.startedAt || now,
    updatedAt: now,
    finishedAt: statusIsTerminal(job.status) ? (job.finishedAt || now) : (job.finishedAt || ''),
  });
  if (!next) throw new Error('更新任务数据无效');
  fs.mkdirSync(dataDir, { recursive: true });
  const file = updateJobPath(dataDir);
  const tmp = `${file}.tmp-${process.pid}`;
  fs.writeFileSync(tmp, JSON.stringify(next, null, 2) + '\n', { mode: 0o600 });
  fs.renameSync(tmp, file);
  try { fs.chmodSync(file, 0o600); } catch {}
  return next;
}

function statusIsTerminal(status) {
  return status === 'success' || status === 'failed' || status === 'rolled_back';
}

export function symlinkTarget(linkPath) {
  try {
    return fs.readlinkSync(linkPath);
  } catch {
    return null;
  }
}

export function readReleaseVersion(releaseDir) {
  if (!releaseDir) return '';
  try {
    const version = JSON.parse(fs.readFileSync(path.join(releaseDir, 'package.json'), 'utf8')).version;
    return typeof version === 'string' ? version : '';
  } catch {
    return '';
  }
}

export function releaseVersionInSlot(installDir, slot) {
  if (!installDir) return '';
  const target = symlinkTarget(path.join(installDir, slot));
  if (!target) return '';
  return readReleaseVersion(path.resolve(installDir, target));
}

export function currentReleaseVersion(installDir) {
  return releaseVersionInSlot(installDir, 'current');
}

export function previousReleaseVersion(installDir) {
  return releaseVersionInSlot(installDir, 'previous');
}

export async function extractRelease({ archivePath, manifest, installDir }) {
  if (sha256File(archivePath) !== manifest.sha256) throw new Error('更新包 sha256 不一致');
  const releases = path.join(installDir, 'releases');
  fs.mkdirSync(releases, { recursive: true });
  const tmp = path.join(releases, `.tmp-${process.pid}-${Date.now()}`);
  fs.mkdirSync(tmp, { recursive: true });
  try {
    if (process.platform === 'win32') await extractTarGz(archivePath, tmp);
    else {
      const r = spawnSync('tar', tarExtractArgs(archivePath, tmp), { encoding: 'utf8' });
      if (r.status !== 0) throw new Error((r.stderr || r.stdout || '').trim());
    }
  } catch (err) {
    fs.rmSync(tmp, { recursive: true, force: true });
    throw new Error(`解压更新包失败: ${err.message}`);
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
  fs.rmSync(tmp, { recursive: true, force: true });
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
