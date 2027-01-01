// 数据备份与恢复：把 dataDir（以及 dataDir 外的 config.json）打包成一个 tar.gz。
// 备份里的配置和登录态包含敏感信息，只存放在本机 backups 目录，接口下载也需要管理员会话。
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { createGzip, createGunzip } from 'node:zlib';
import { pipeline } from 'node:stream/promises';
import { packTar, unpackTar } from 'modern-tar/fs';

export const BACKUP_FORMAT = 'xiaoyu-bot-backup';
export const BACKUP_FORMAT_VERSION = 1;
export const BACKUP_NAME_RE = /^[A-Za-z0-9][A-Za-z0-9._-]*\.tar\.gz$/;
export const MAX_BACKUP_UPLOAD_BYTES = 2 * 1024 * 1024 * 1024;
export const MAX_RESTORE_BYTES = 4 * 1024 * 1024 * 1024;
export const MAX_RESTORE_FILES = 100000;

function backupError(message, statusCode = 400) {
  return Object.assign(new Error(message), { statusCode });
}

function toPosix(value) {
  return String(value).split(path.sep).join('/');
}

function isInside(parent, child) {
  const rel = path.relative(path.resolve(parent), path.resolve(child));
  return Boolean(rel) && !rel.startsWith('..') && !path.isAbsolute(rel);
}

function excludedRel(rel, includeGameAssets) {
  if (!rel) return false;
  const parts = toPosix(rel).split('/');
  if (parts[0] === 'backups') return true;
  if (parts[0] === 'plugin-market' && (parts[1] === 'node_modules' || parts[1] === 'tmp')) return true;
  if (!includeGameAssets && parts[0] === 'game-assets') return true;
  return false;
}

function scanSource(root, includeGameAssets) {
  let files = 0;
  let bytes = 0;
  let skipped = 0;
  const walk = (dir) => {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name);
      const rel = toPosix(path.relative(root, full));
      if (excludedRel(rel, includeGameAssets)) continue;
      if (entry.isSymbolicLink()) {
        skipped += 1;
        continue;
      }
      if (entry.isDirectory()) {
        walk(full);
      } else if (entry.isFile()) {
        try {
          files += 1;
          bytes += fs.statSync(full).size;
        } catch {
          skipped += 1;
        }
      } else {
        skipped += 1;
      }
    }
  };
  walk(root);
  return { files, bytes, skipped };
}

function scanExtracted(root) {
  let files = 0;
  let bytes = 0;
  const walk = (dir) => {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name);
      if (entry.isSymbolicLink()) throw backupError('备份文件包含不允许的符号链接');
      if (entry.isDirectory()) {
        walk(full);
      } else if (entry.isFile()) {
        files += 1;
        bytes += fs.statSync(full).size;
        if (files > MAX_RESTORE_FILES) throw backupError('备份文件数量过多，已拒绝恢复');
        if (bytes > MAX_RESTORE_BYTES) throw backupError('备份解压后体积过大，已拒绝恢复');
      } else {
        throw backupError('备份文件包含不支持的文件类型');
      }
    }
  };
  walk(root);
  return { files, bytes };
}

export function backupsDirFor(dataDir) {
  return path.join(dataDir, 'backups');
}

export function listBackups(backupsDir) {
  let entries;
  try {
    entries = fs.readdirSync(backupsDir, { withFileTypes: true });
  } catch {
    return [];
  }
  const out = [];
  for (const entry of entries) {
    if (!entry.isFile() || !BACKUP_NAME_RE.test(entry.name)) continue;
    try {
      const stat = fs.statSync(path.join(backupsDir, entry.name));
      out.push({ name: entry.name, size: stat.size, mtime: stat.mtime.toISOString() });
    } catch {}
  }
  return out.sort((a, b) => (a.mtime < b.mtime ? 1 : -1));
}

export function resolveBackupFile(backupsDir, name) {
  const raw = String(name || '').trim();
  if (!BACKUP_NAME_RE.test(raw)) throw backupError('备份文件名不合法');
  const dir = path.resolve(backupsDir);
  const file = path.resolve(dir, raw);
  if (path.dirname(file) !== dir) throw backupError('备份文件名不合法');
  let stat;
  try {
    stat = fs.statSync(file);
  } catch {
    throw backupError('备份文件不存在', 404);
  }
  if (!stat.isFile()) throw backupError('备份文件不存在', 404);
  return file;
}

export async function createBackup({
  dataDir,
  configPath,
  backupsDir = backupsDirFor(dataDir),
  appVersion = '',
  includeGameAssets = true,
  onProgress,
} = {}) {
  const root = path.resolve(dataDir);
  const dir = path.resolve(backupsDir);
  fs.mkdirSync(dir, { recursive: true });
  const report = (percent, message) => {
    try { onProgress?.(percent, message); } catch {}
  };
  report(5, '扫描数据目录…');
  const stats = scanSource(root, includeGameAssets);
  let configMode = 'none';
  if (configPath && fs.existsSync(configPath)) {
    configMode = isInside(root, configPath) ? 'data' : 'file';
    if (configMode === 'file') {
      // 仅把 config.json 存到顶层；解析失败也照抄，恢复时会再校验。
      try { fs.accessSync(configPath, fs.constants.R_OK); } catch {}
    }
  }
  const now = new Date();
  const stamp = now.toISOString().replace(/[-:]/g, '').replace(/\.\d+Z$/, 'Z');
  const name = `xiaoyu-bot-backup-${stamp}-${crypto.randomBytes(2).toString('hex')}.tar.gz`;
  const dest = path.join(dir, name);
  const tmp = path.join(dir, `.${name}.partial`);
  const manifest = {
    format: BACKUP_FORMAT,
    formatVersion: BACKUP_FORMAT_VERSION,
    appVersion: String(appVersion || ''),
    createdAt: now.toISOString(),
    includes: { data: true, gameAssets: includeGameAssets, config: configMode },
    stats: { files: stats.files, bytes: stats.bytes, skipped: stats.skipped },
  };
  const rootPrefix = root.endsWith(path.sep) ? root : root + path.sep;
  const filter = (entryPath, stat) => {
    const abs = path.resolve(String(entryPath));
    if (abs === root) return true;
    // manifest.json、外部 config.yaml 等显式来源不在这里过滤（它们不在 dataDir 下）
    if (!abs.startsWith(rootPrefix)) return true;
    const rel = toPosix(abs.slice(rootPrefix.length));
    if (excludedRel(rel, includeGameAssets)) return false;
    if (stat?.isSymbolicLink?.()) return false;
    if (stat && !stat.isFile?.() && !stat.isDirectory?.()) return false;
    return true;
  };
  const sources = [
    { type: 'content', content: JSON.stringify(manifest), target: 'manifest.json' },
  ];
  if (configMode === 'file') {
    sources.push({ type: 'file', source: path.resolve(configPath), target: 'config.json' });
  }
  sources.push({ type: 'directory', source: root, target: 'data' });
  try {
    report(30, '打包数据…');
    await pipeline(
      packTar(sources, { filter, concurrency: 4 }),
      createGzip(),
      fs.createWriteStream(tmp, { mode: 0o600 }),
    );
    report(90, '整理备份文件…');
    fs.renameSync(tmp, dest);
    try { fs.chmodSync(dest, 0o600); } catch {}
    const size = fs.statSync(dest).size;
    report(100, '备份完成');
    return {
      name,
      size,
      createdAt: manifest.createdAt,
      includes: manifest.includes,
      stats: manifest.stats,
      manifest,
    };
  } catch (err) {
    try { fs.rmSync(tmp, { force: true }); } catch {}
    throw err;
  }
}

function swapRestore({ extractedDir, dataDir, backupsDir, configPath, manifest }) {
  const root = path.resolve(dataDir);
  const dir = path.resolve(backupsDir);
  const restoredData = path.join(extractedDir, 'data');
  const rollbackDir = fs.mkdtempSync(path.join(dir, '.restore-rollback-'));
  const externalConfig = manifest.includes?.config === 'file' && configPath ? path.resolve(configPath) : '';
  let oldConfig = null;
  let oldConfigExisted = false;
  let configTouched = false;
  let movedNodeModules = false;
  let moved = [];
  try {
    if (externalConfig) {
      const srcCfg = path.join(extractedDir, 'config.json');
      if (!fs.existsSync(srcCfg)) throw backupError('备份缺少 config.json（但仍标记包含外部配置）');
      let parsed;
      try {
        parsed = JSON.parse(fs.readFileSync(srcCfg, 'utf8'));
      } catch {
        throw backupError('备份中的 config.json 不是合法 JSON');
      }
      if (!parsed || typeof parsed !== 'object') throw backupError('备份中的 config.json 内容不合法');
      if (fs.existsSync(externalConfig)) {
        oldConfigExisted = true;
        oldConfig = fs.readFileSync(externalConfig);
      }
    }
    // 1) 移走当前数据目录（backups 保留，回滚目录也保留）
    for (const name of fs.readdirSync(root)) {
      if (name === 'backups') continue;
      fs.renameSync(path.join(root, name), path.join(rollbackDir, name));
      moved.push(name);
    }
    // 2) 放入备份里的数据
    for (const name of fs.readdirSync(restoredData)) {
      fs.renameSync(path.join(restoredData, name), path.join(root, name));
    }
    // 3) 插件市场的 node_modules（SDK 链接）保留原来的；备份通常不包含它。
    const oldNM = path.join(rollbackDir, 'plugin-market', 'node_modules');
    if (fs.existsSync(oldNM)) {
      const newPM = path.join(root, 'plugin-market');
      fs.mkdirSync(newPM, { recursive: true });
      const newNM = path.join(newPM, 'node_modules');
      if (fs.existsSync(newNM)) fs.rmSync(newNM, { recursive: true, force: true });
      fs.renameSync(oldNM, newNM);
      movedNodeModules = true;
    }
    // 4) 外部 config.json 回写（先校验 JSON）
    if (externalConfig) {
      fs.mkdirSync(path.dirname(externalConfig), { recursive: true });
      const tmpCfg = `${externalConfig}.restore-${process.pid}`;
      fs.copyFileSync(path.join(extractedDir, 'config.json'), tmpCfg);
      fs.renameSync(tmpCfg, externalConfig);
      configTouched = true;
    }
    // 5) 敏感文件收紧权限
    for (const rel of ['admin-token', 'sessions.json', 'config.json', 'official-credentials.json']) {
      try {
        const file = path.join(root, ...rel.split('/'));
        if (fs.existsSync(file)) fs.chmodSync(file, 0o600);
      } catch {}
    }
    if (externalConfig) {
      try { fs.chmodSync(externalConfig, 0o600); } catch {}
    }
    fs.rmSync(rollbackDir, { recursive: true, force: true });
    return { configRestored: Boolean(externalConfig) || manifest.includes?.config === 'data' };
  } catch (err) {
    // 回滚：把旧 node_modules 放回 rollback 目录，再清掉新数据、搬回旧数据
    try {
      if (movedNodeModules) {
        const newNM = path.join(root, 'plugin-market', 'node_modules');
        const rollbackPM = path.join(rollbackDir, 'plugin-market');
        const rollbackNM = path.join(rollbackPM, 'node_modules');
        if (fs.existsSync(newNM) && !fs.existsSync(rollbackNM)) {
          fs.mkdirSync(rollbackPM, { recursive: true });
          try { fs.renameSync(newNM, rollbackNM); } catch {}
        }
      }
      for (const name of fs.readdirSync(root)) {
        if (name === 'backups') continue;
        try { fs.rmSync(path.join(root, name), { recursive: true, force: true }); } catch {}
      }
      for (const name of fs.readdirSync(rollbackDir)) {
        try { fs.renameSync(path.join(rollbackDir, name), path.join(root, name)); } catch {}
      }
      if (configTouched && externalConfig) {
        if (oldConfigExisted) {
          try {
            const tmpCfg = `${externalConfig}.restore-rollback-${process.pid}`;
            fs.writeFileSync(tmpCfg, oldConfig, { mode: 0o600 });
            fs.renameSync(tmpCfg, externalConfig);
          } catch {}
        } else {
          try { fs.rmSync(externalConfig, { force: true }); } catch {}
        }
      }
      try { fs.rmSync(rollbackDir, { recursive: true, force: true }); } catch {}
    } catch {}
    throw err;
  }
}

export async function restoreBackup({
  archivePath,
  dataDir,
  configPath,
  backupsDir = backupsDirFor(dataDir),
  onProgress,
} = {}) {
  const root = path.resolve(dataDir);
  const dir = path.resolve(backupsDir);
  fs.mkdirSync(dir, { recursive: true });
  const report = (percent, message) => {
    try { onProgress?.(percent, message); } catch {}
  };
  const archive = path.resolve(String(archivePath || ''));
  let stat;
  try {
    stat = fs.statSync(archive);
  } catch {
    throw backupError('备份文件不存在', 404);
  }
  if (!stat.isFile()) throw backupError('备份文件不存在', 404);
  const extractedDir = fs.mkdtempSync(path.join(dir, '.restore-tmp-'));
  try {
    report(5, '解压备份文件…');
    const filter = (header) => {
      const name = String(header?.name || '').replace(/\\/g, '/');
      if (!name) return false;
      if (name.startsWith('/') || /^[A-Za-z]:/.test(name)) return false;
      const parts = name.split('/').filter((seg) => seg && seg !== '.');
      if (parts.includes('..')) return false;
      if (header.type !== 'file' && header.type !== 'directory') return false;
      return true;
    };
    try {
      await pipeline(
        fs.createReadStream(archive),
        createGunzip(),
        unpackTar(extractedDir, { filter, maxDepth: 64, concurrency: 4 }),
      );
    } catch (err) {
      throw backupError(`备份文件损坏或不是合法的 tar.gz：${err?.message || err}`, 400);
    }
    report(45, '校验备份清单…');
    const manifestPath = path.join(extractedDir, 'manifest.json');
    let manifest;
    try {
      manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
    } catch {
      throw backupError('备份清单缺失或无法解析');
    }
    if (!manifest || manifest.format !== BACKUP_FORMAT || manifest.formatVersion !== BACKUP_FORMAT_VERSION) {
      throw backupError('不是受支持的备份文件格式');
    }
    const restoredData = path.join(extractedDir, 'data');
    let dataStat;
    try {
      dataStat = fs.lstatSync(restoredData);
    } catch {
      throw backupError('备份缺少 data 目录');
    }
    if (!dataStat.isDirectory() || dataStat.isSymbolicLink()) throw backupError('备份缺少 data 目录');
    if (manifest.includes?.config === 'file') {
      const cfgStat = (() => {
        try { return fs.lstatSync(path.join(extractedDir, 'config.json')); } catch { return null; }
      })();
      if (!cfgStat || !cfgStat.isFile() || cfgStat.isSymbolicLink()) throw backupError('备份标记包含外部配置，但缺少 config.json');
      try {
        const parsed = JSON.parse(fs.readFileSync(path.join(extractedDir, 'config.json'), 'utf8'));
        if (!parsed || typeof parsed !== 'object') throw new Error('bad');
      } catch {
        throw backupError('备份中的 config.json 不是合法 JSON');
      }
    }
    const extracted = scanExtracted(extractedDir);
    report(55, '替换数据文件…');
    const swapped = swapRestore({ extractedDir, dataDir: root, backupsDir: dir, configPath, manifest });
    report(95, '整理恢复结果…');
    report(100, '恢复完成');
    return {
      restored: true,
      appVersion: manifest.appVersion || '',
      createdAt: manifest.createdAt || '',
      files: extracted.files,
      bytes: extracted.bytes,
      configRestored: swapped.configRestored,
      manifest,
    };
  } finally {
    try { fs.rmSync(extractedDir, { recursive: true, force: true }); } catch {}
  }
}
