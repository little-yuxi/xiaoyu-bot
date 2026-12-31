import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { createReadStream } from 'node:fs';
import { spawn } from 'node:child_process';
import { writeJsonAtomic } from './storage.mjs';
import { clearPluginAssetRoots, setPluginAssetRoot } from './asset-roots.mjs';
import { extractTarGz, tarExtractArgs } from './tar.mjs';
import { downloadAssetPack } from './asset-download.mjs';

// 0.5.0 起官方插件拆成 npm 包：米游社 / 日历 / 图鉴 / 攻略合并为 xiaoyubot.miyou。
export const GAME_PLUGIN_IDS = ['xiaoyubot.miyou'];
export const ASSET_PLUGIN_IDS = ['official.catalog', 'official.guide', 'official.miyoushe'];
// 每个游戏素材包对应哪些功能插件：四个游戏素材包都由米游小管家统一使用。
export const GAME_PACK_PLUGINS = Object.freeze({
  gs: ['xiaoyubot.miyou'],
  sr: ['xiaoyubot.miyou'],
  zzz: ['xiaoyubot.miyou'],
  xbgd: ['xiaoyubot.miyou'],
});

export function gamePluginsFor(installedGames = []) {
  const plugins = new Set();
  for (const game of installedGames) {
    for (const id of GAME_PACK_PLUGINS[String(game)] || []) plugins.add(id);
  }
  return plugins;
}
const COMMON_ID = 'common';

export class AssetPackError extends Error {
  constructor(message, statusCode = 400) {
    super(message);
    this.name = 'AssetPackError';
    this.statusCode = statusCode;
  }
}

export function formatPackSize(bytes) {
  const n = Number(bytes) || 0;
  if (n >= 1024 * 1024 * 1024) return `${(n / 1024 / 1024 / 1024).toFixed(1)} GB`;
  if (n >= 1024 * 1024) return `${(n / 1024 / 1024).toFixed(1)} MB`;
  if (n >= 1024) return `${Math.round(n / 1024)} KB`;
  return `${n} B`;
}

function sha256File(file) {
  return new Promise((resolve, reject) => {
    const hash = crypto.createHash('sha256');
    const stream = createReadStream(file);
    stream.on('data', (chunk) => hash.update(chunk));
    stream.on('error', reject);
    stream.on('end', () => resolve(hash.digest('hex')));
  });
}

function readJson(file, fallback) {
  try {
    return JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch {
    return fallback;
  }
}

function rmrf(target) {
  fs.rmSync(target, { recursive: true, force: true });
}

function pruneEmptyDirs(dir) {
  if (!fs.existsSync(dir)) return;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (!entry.isDirectory()) continue;
    const full = path.join(dir, entry.name);
    pruneEmptyDirs(full);
    if (fs.readdirSync(full).length === 0) fs.rmdirSync(full);
  }
}

function runTar(archive, dest) {
  if (process.platform === 'win32') {
    return extractTarGz(archive, dest).catch((err) => {
      throw new Error(`解压素材包失败：${err.message}`);
    });
  }
  return new Promise((resolve, reject) => {
    let child;
    try {
      child = spawn('tar', tarExtractArgs(archive, dest), { stdio: ['ignore', 'ignore', 'pipe'] });
    } catch (err) {
      reject(new Error(`解压素材包需要系统 tar 命令：${err.message}`));
      return;
    }
    let stderr = '';
    child.stderr.on('data', (chunk) => { stderr += String(chunk); });
    child.on('error', (err) => {
      reject(new Error(err.code === 'ENOENT'
        ? '解压素材包需要系统自带的 tar 命令'
        : `解压素材包失败：${err.message}`));
    });
    child.on('close', (code) => {
      if (code === 0) resolve();
      else reject(new Error(`解压素材包失败（tar 退出码 ${code}）${stderr ? `：${stderr.trim().slice(0, 200)}` : ''}`));
    });
  });
}

export class AssetPackManager {
  constructor({ root, pluginsDir, dataDir, env = process.env, logger, metaPath, onChange } = {}) {
    this.root = root;
    this.pluginsDir = pluginsDir;
    this.dataDir = dataDir;
    this.env = env || {};
    this.logger = logger;
    this.metaPath = metaPath || path.join(root, 'scripts', 'assets-meta.json');
    this.onChange = typeof onChange === 'function' ? onChange : null;
    this.storeDir = path.join(dataDir, 'game-assets');
    this.stateFile = path.join(dataDir, 'asset-packs.json');
    this.busy = null;
    this.lastError = null;
    this.meta = { packs: {}, order: [] };
    this.metaError = '';
    this._loadMeta();
    this.state = this._loadState();
  }

  _loadMeta() {
    try {
      const raw = JSON.parse(fs.readFileSync(this.metaPath, 'utf8'));
      if (!raw || typeof raw !== 'object' || !raw.packs || typeof raw.packs !== 'object') {
        throw new Error('assets-meta.json 缺少 packs');
      }
      const packs = {};
      for (const [id, rawPack] of Object.entries(raw.packs)) {
        if (!rawPack || typeof rawPack !== 'object') continue;
        if (typeof rawPack.file !== 'string' || !rawPack.file || rawPack.file.includes('/') || rawPack.file.includes('\\')) {
          throw new Error(`素材包 ${id} 的 file 不合法`);
        }
        const paths = Array.isArray(rawPack.paths) ? rawPack.paths.map(String).filter(Boolean) : [];
        for (const rel of paths) {
          const normalized = path.posix.normalize(rel);
          if (normalized.startsWith('../') || path.isAbsolute(rel) || normalized.includes('..')) {
            throw new Error(`素材包 ${id} 的路径不合法：${rel}`);
          }
        }
        packs[id] = {
          id,
          name: String(rawPack.name || id),
          game: String(rawPack.game || ''),
          description: String(rawPack.description || ''),
          aliases: Array.isArray(rawPack.aliases) ? rawPack.aliases.map(String) : [],
          deps: Array.isArray(rawPack.deps) ? rawPack.deps.map(String) : [],
          file: rawPack.file,
          size: Number(rawPack.size) || 0,
          uncompressedSize: Number(rawPack.uncompressedSize) || Number(rawPack.size) || 0,
          sha256: String(rawPack.sha256 || '').toLowerCase(),
          paths,
          required: rawPack.required === true,
        };
      }
      this.meta = {
        schema: raw.schema || 1,
        version: String(raw.version || ''),
        repo: String(raw.repo || ''),
        releaseTag: String(raw.releaseTag || ''),
        packs,
        order: Array.isArray(raw.order) ? raw.order.filter((id) => packs[id]) : Object.keys(packs),
      };
      this.metaError = '';
    } catch (err) {
      this.metaError = `素材包索引读取失败：${err.message}`;
      this.meta = { packs: {}, order: [] };
    }
  }

  _loadState() {
    const raw = readJson(this.stateFile, {});
    const packs = raw && typeof raw.packs === 'object' && raw.packs ? raw.packs : {};
    const out = {};
    for (const [id, info] of Object.entries(packs)) {
      if (!this.meta.packs[id]) continue;
      if (!info || typeof info !== 'object') continue;
      out[id] = { installedAt: String(info.installedAt || '') };
    }
    return { packs: out };
  }

  _saveState() {
    try {
      writeJsonAtomic(this.stateFile, { schema: 2, packs: this.state.packs });
    } catch (err) {
      this.logger?.warn?.('保存素材包状态失败:', err.message);
    }
  }

  _present(pack) {
    if (!pack || !Array.isArray(pack.paths) || !pack.paths.length) return false;
    return pack.paths.every((rel) => fs.existsSync(path.join(this.storeDir, rel)));
  }

  installedIds() {
    return Object.keys(this.state.packs).filter((id) => this.meta.packs[id] && this._present(this.meta.packs[id]));
  }

  installedGamePacks() {
    return this.installedIds().filter((id) => id !== COMMON_ID);
  }

  get legacy() {
    let present = false;
    try {
      present = [
        path.join(this.pluginsDir, 'official.miyou', 'assets', 'catalog', 'gs-weapons'),
        path.join(this.pluginsDir, 'official.miyou', 'assets', 'guide', 'cards', 'manifest.json'),
        path.join(this.pluginsDir, 'official.miyou', 'assets', 'miyoushe', 'card-art'),
        path.join(this.pluginsDir, 'official.catalog', 'assets', 'gs-weapons'),
        path.join(this.pluginsDir, 'official.guide', 'assets', 'cards', 'manifest.json'),
        path.join(this.pluginsDir, 'official.miyoushe', 'assets', 'card-art'),
      ].some((p) => fs.existsSync(p));
    } catch {}
    return {
      present,
      message: present
        ? '检测到旧版本地整包素材（plugins/official.miyou/assets 或 plugins/*/assets）。没有下载新素材包时会继续读取它；新素材包装到数据目录的 game-assets/ 后优先用新包，旧目录可手动删除。'
        : '',
    };
  }

  applyRoots() {
    clearPluginAssetRoots();
    const installed = new Set(this.installedIds());
    // 公共底座（common）里带有官方插件共用的模板/字体等，装好后就设置素材根。
    // 只有真正下载了游戏包后才把对应目录交给插件；common 已经包含部分目录时也允许根存在。
    if (!installed.has(COMMON_ID) && this.installedGamePacks().length === 0) return;
    for (const id of ASSET_PLUGIN_IDS) {
      setPluginAssetRoot(id, path.join(this.storeDir, id));
    }
  }

  // 0.7.0 起公共底座随本体自动装好（首次启动时后台下载）。
  ensureCommon() {
    try {
      if (this.installedIds().includes(COMMON_ID)) return { alreadyInstalled: true, packId: COMMON_ID };
      return this.startInstall(COMMON_ID);
    } catch (err) {
      this.logger?.warn?.('公共底座素材自动安装跳过:', err.message);
      return null;
    }
  }

  list() {
    const installed = new Set(this.installedIds());
    const busy = this.busy;
    return this.meta.order.map((id) => {
      const pack = this.meta.packs[id];
      const isInstalled = installed.has(id);
      const installing = Boolean(busy && busy.queue.includes(id) && !isInstalled);
      return {
        id,
        name: pack.name,
        game: pack.game,
        description: pack.description,
        aliases: pack.aliases,
        deps: pack.deps,
        required: pack.required,
        size: pack.size,
        sizeText: formatPackSize(pack.size),
        uncompressedSize: pack.uncompressedSize,
        uncompressedText: formatPackSize(pack.uncompressedSize),
        installed: isInstalled,
        installedAt: isInstalled ? (this.state.packs[id]?.installedAt || '') : '',
        installing,
      };
    });
  }

  status() {
    const installed = this.installedIds();
    return {
      packs: this.list(),
      operation: this.busy ? {
        target: this.busy.target,
        queue: [...this.busy.queue],
        current: this.busy.current,
        phase: this.busy.phase,
        received: this.busy.received,
        total: this.busy.total,
      } : null,
      lastError: this.lastError,
      legacy: this.legacy,
      metaError: this.metaError,
      installed: installed,
    };
  }

  _urlsFor(pack) {
    const base = String(this.env.XIAOYU_ASSETS_BASE_URL || '').trim();
    if (base) return [`${base.replace(/\/+$/, '')}/${pack.file}`];
    if (!this.meta.repo || !this.meta.releaseTag) return [];
    const direct = `https://github.com/${this.meta.repo}/releases/download/${this.meta.releaseTag}/${pack.file}`;
    if (this.env.XIAOYU_ASSETS_MIRROR === 'off') return [direct];
    const custom = String(this.env.XIAOYU_ASSETS_MIRRORS || '').trim();
    const mirrors = custom
      ? custom.split(/[\s,]+/).filter(Boolean)
      : ['https://gh-proxy.com', 'https://ghproxy.net'];
    const urls = [];
    for (const mirror of mirrors) {
      const clean = mirror.replace(/\/+$/, '');
      if (mirror.includes('{url}')) urls.push(mirror.replaceAll('{url}', direct));
      else if (mirror.includes('{file}')) urls.push(mirror.replaceAll('{file}', pack.file));
      else if (/^https?:\/\//i.test(mirror)) urls.push(`${clean}/${direct}`);
      else urls.push(`${clean}/${pack.file}`);
    }
    // 多源测速后选择更快的源；完整性由 size / sha256 校验保证。
    urls.push(direct);
    return [...new Set(urls.filter(Boolean))];
  }

  async _obtainArchive(pack, cachePath) {
    if (fs.existsSync(cachePath)) {
      try {
        const st = fs.statSync(cachePath);
        if ((!pack.size || st.size === pack.size) && (!pack.sha256 || (await sha256File(cachePath)) === pack.sha256)) {
          return;
        }
      } catch {}
      rmrf(cachePath);
    }
    const urls = this._urlsFor(pack);
    if (!urls.length) throw new Error('没有可用的素材包下载地址（assets-meta.json 缺少 repo/releaseTag）');
    if (this.busy) {
      this.busy.phase = 'downloading';
      this.busy.received = 0;
      this.busy.total = pack.size || 0;
    }
    await downloadAssetPack({
      urls,
      dest: cachePath,
      size: pack.size,
      sha256: pack.sha256,
      logger: this.logger,
      onProgress: (received, total) => {
        if (!this.busy) return;
        this.busy.phase = 'downloading';
        this.busy.received = received;
        this.busy.total = total || pack.size || 0;
      },
    });
  }

  async _downloadAndExtract(pack) {
    const cacheDir = path.join(this.storeDir, '.cache');
    fs.mkdirSync(cacheDir, { recursive: true });
    const cachePath = path.join(cacheDir, pack.file);
    await this._obtainArchive(pack, cachePath);
    if (this.busy) {
      this.busy.phase = 'extracting';
      this.busy.received = 0;
      this.busy.total = 0;
    }
    const tmp = path.join(this.storeDir, `.tmp-${pack.id}-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`);
    fs.mkdirSync(tmp, { recursive: true });
    try {
      await runTar(cachePath, tmp);
      const missing = pack.paths.filter((rel) => !fs.existsSync(path.join(tmp, rel)));
      if (missing.length) {
        throw new Error(`素材包内容不完整（缺少 ${missing.slice(0, 3).join('、')}${missing.length > 3 ? ' 等' : ''}）`);
      }
      for (const id of ASSET_PLUGIN_IDS) {
        const src = path.join(tmp, id);
        if (!fs.existsSync(src)) continue;
        const dest = path.join(this.storeDir, id);
        fs.mkdirSync(path.dirname(dest), { recursive: true });
        fs.cpSync(src, dest, { recursive: true, force: true });
      }
    } finally {
      rmrf(tmp);
    }
    try { fs.rmSync(cachePath, { force: true }); } catch {}
    try {
      const left = fs.readdirSync(cacheDir);
      if (!left.length) fs.rmdirSync(cacheDir);
    } catch {}
  }

  async _run(queue) {
    for (const id of queue) {
      if (this.installedIds().includes(id)) continue;
      const pack = this.meta.packs[id];
      if (!pack) throw new AssetPackError(`素材包不存在：${id}`, 404);
      this.busy.current = id;
      this.busy.phase = 'downloading';
      this.busy.received = 0;
      this.busy.total = pack.size || 0;
      await this._downloadAndExtract(pack);
      this.state.packs[id] = { installedAt: new Date().toISOString() };
      this._saveState();
      this.logger?.info?.(`素材包 ${id} 安装完成`);
    }
    if (this.busy) this.busy.phase = 'done';
  }

  startInstall(packId) {
    const id = String(packId || '');
    if (this.metaError) throw new AssetPackError(this.metaError, 500);
    if (!this.meta.packs[id]) throw new AssetPackError(`素材包不存在：${id}`, 404);
    if (this.busy) throw new AssetPackError('已有素材包正在下载，请等它完成再试', 409);
    const installed = new Set(this.installedIds());
    if (installed.has(id)) return { alreadyInstalled: true, packId: id, queue: [] };
    const queue = [];
    const visit = (current) => {
      const pack = this.meta.packs[current];
      if (!pack) return;
      for (const dep of pack.deps || []) visit(dep);
      if (!installed.has(current) && !queue.includes(current)) queue.push(current);
    };
    visit(id);
    this.lastError = null;
    this.busy = { target: id, queue: [...queue], current: null, phase: 'starting', received: 0, total: 0 };
    this._run(queue)
      .catch((err) => {
        const message = err?.message || String(err);
        this.lastError = { packId: this.busy?.current || id, error: message, at: new Date().toISOString() };
        this.logger?.error?.(`素材包 ${this.busy?.current || id} 安装失败:`, message);
      })
      .finally(async () => {
        this.busy = null;
        this.applyRoots();
        if (this.onChange) {
          try { await this.onChange(this.status()); } catch (err) { this.logger?.error?.('素材包变更回调失败:', err.message); }
        }
      });
    return { started: true, packId: id, queue: [...queue], alreadyInstalled: false };
  }

  async remove(packId) {
    const id = String(packId || '');
    if (this.metaError) throw new AssetPackError(this.metaError, 500);
    const pack = this.meta.packs[id];
    if (!pack) throw new AssetPackError(`素材包不存在：${id}`, 404);
    if (this.busy) throw new AssetPackError('正在下载素材包，等它完成后再卸载', 409);
    const installed = new Set(this.installedIds());
    if (!installed.has(id)) return { removed: false, alreadyAbsent: true, packId: id };
    const dependents = Object.keys(this.meta.packs).filter((other) => other !== id
      && installed.has(other)
      && (this.meta.packs[other].deps || []).includes(id));
    if (dependents.length) {
      const names = dependents.map((other) => this.meta.packs[other].name || other).join('、');
      throw new AssetPackError(`请先卸载依赖「${pack.name}」的游戏素材包：${names}`, 400);
    }
    for (const rel of pack.paths) rmrf(path.join(this.storeDir, rel));
    delete this.state.packs[id];
    this._saveState();
    pruneEmptyDirs(this.storeDir);
    try {
      if (fs.existsSync(this.storeDir) && fs.readdirSync(this.storeDir).length === 0) fs.rmdirSync(this.storeDir);
    } catch {}
    this.applyRoots();
    if (this.onChange) {
      try { await this.onChange(this.status()); } catch (err) { this.logger?.error?.('素材包变更回调失败:', err.message); }
    }
    return { removed: true, packId: id };
  }
}

export function createAssetPackManager(options) {
  return new AssetPackManager(options);
}
