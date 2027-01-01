// 控制台插件市场：官方内置插件归类展示 + npm 关键词 xiaoyu-bot-plugin 发现第三方插件。
// 安装/更新不需要用户手动跑 npm：控制台自己下载 npm tarball、校验、解压到数据目录。
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { createRequire } from 'node:module';
import { extractTarGz } from './tar.mjs';
import { resolveWithin, safeId } from './storage.mjs';
import { normalizeManifest, PLUGIN_PACKAGE_PREFIX, PLUGIN_SDK_PACKAGE } from './plugin-host.mjs';

export const MARKET_KEYWORD = 'xiaoyu-bot-plugin';
export const PLUGIN_CATEGORIES = ['游戏助手', '资讯推送', '聊天娱乐', '实用工具', '其他'];
export const OFFICIAL_CATEGORIES = {
  'xiaoyubot.miyou': '游戏助手',
  'xiaoyubot.bili-dynamic': '资讯推送',
  'xiaoyubot.hotnews': '资讯推送',
};
// 菜单随本体内置，旧图鉴包已移除，不再作为市场插件展示。
export const HIDDEN_MARKET_PACKAGES = new Set(['xiaoyu-bot-plugin-menu', 'xiaoyu-bot-plugin-gallery']);

const DEFAULT_REGISTRIES = ['https://registry.npmjs.org', 'https://registry.npmmirror.com'];
const CACHE_TTL_MS = 5 * 60 * 1000;
const MAX_TARBALL_BYTES = 30 * 1024 * 1024;
const MAX_EXTRACTED_BYTES = 80 * 1024 * 1024;
const MAX_FILES = 5000;

function marketError(message, statusCode = 400) {
  const err = new Error(message);
  err.statusCode = statusCode;
  return err;
}

export function compareVersions(a, b) {
  const parse = (v) => {
    const [core, pre = ''] = String(v || '').replace(/^v/, '').split('-');
    const nums = core.split('.').map((x) => Number.parseInt(x, 10) || 0);
    return { nums: [nums[0] || 0, nums[1] || 0, nums[2] || 0], pre };
  };
  const x = parse(a);
  const y = parse(b);
  for (let i = 0; i < 3; i++) {
    if (x.nums[i] !== y.nums[i]) return x.nums[i] > y.nums[i] ? 1 : -1;
  }
  if (x.pre === y.pre) return 0;
  if (!x.pre) return 1;
  if (!y.pre) return -1;
  return x.pre > y.pre ? 1 : -1;
}

export function normalizeCategory(value) {
  const raw = String(value || '').trim();
  if (!raw) return '';
  if (PLUGIN_CATEGORIES.includes(raw)) return raw;
  const lower = raw.toLowerCase();
  const aliases = [
    ['游戏助手', ['game', 'games', '游戏', '原神', '星铁', '崩铁', '绝区零', '米游']],
    ['资讯推送', ['news', 'feed', 'rss', '资讯', '推送', '热榜', '动态', 'b站', 'bilibili']],
    ['聊天娱乐', ['chat', 'fun', 'ai', '聊天', '娱乐', '表情', '整活', '群聊']],
    ['实用工具', ['tool', 'tools', 'utility', 'utils', '工具', '实用', '助手', '管理']],
  ];
  for (const [cat, keys] of aliases) {
    if (keys.some((k) => lower.includes(k))) return cat;
  }
  return '';
}

export function inferCategory({ id = '', category = '', keywords = [], name = '', description = '' } = {}) {
  if (OFFICIAL_CATEGORIES[id]) return OFFICIAL_CATEGORIES[id];
  const explicit = normalizeCategory(category);
  if (explicit) return explicit;
  const kw = Array.isArray(keywords) ? keywords : [];
  for (const item of kw) {
    const hit = normalizeCategory(item);
    if (hit) return hit;
  }
  const text = [name, description, ...kw].join(' ').toLowerCase();
  const rules = [
    ['游戏助手', /(游戏助手|游戏|原神|星穹|星铁|崩铁|绝区零|米游|genshin|starrail|honkai|zzz|miyoushe|mihoyo)/i],
    ['资讯推送', /(资讯|推送|热榜|动态|新闻|b站|bilibili|知乎|rss|feed|news)/i],
    ['聊天娱乐', /(聊天|娱乐|对话|ai|陪聊|群聊|整活|表情|meme|chat|fun)/i],
    ['实用工具', /(工具|实用|签到|提醒|管理|utility|tool|helper)/i],
  ];
  for (const [cat, re] of rules) if (re.test(text)) return cat;
  return '其他';
}

function authorName(author) {
  if (!author) return '';
  if (typeof author === 'string') return author;
  if (typeof author === 'object') return String(author.name || '');
  return '';
}

function repoUrl(repository) {
  if (!repository) return '';
  let u = typeof repository === 'string' ? repository : (typeof repository === 'object' ? String(repository.url || '') : '');
  u = u.trim().replace(/^git\+/, '').replace(/^git:\/\//, 'https://').replace(/^ssh:\/\/git@([^/]+)\//, 'https://$1/').replace(/\.git$/, '');
  return /^https?:\/\//i.test(u) ? u : '';
}

function verifyIntegrity(buffer, dist) {
  const integrity = dist?.integrity;
  if (integrity) {
    const candidates = String(integrity).trim().split(/\s+/).map((item) => {
      const [algo, expected] = item.split('-');
      return { algo, expected };
    }).filter((x) => x.algo && x.expected);
    const order = ['sha512', 'sha384', 'sha256', 'sha1'];
    for (const algo of order) {
      const item = candidates.find((x) => x.algo === algo);
      if (!item) continue;
      const actual = crypto.createHash(algo).update(buffer).digest(item.algo === 'sha1' ? 'hex' : 'base64');
      if (actual !== item.expected) throw marketError('插件包校验失败（integrity 不匹配）', 502);
      return;
    }
  }
  if (dist?.shasum) {
    const actual = crypto.createHash('sha1').update(buffer).digest('hex');
    if (actual !== dist.shasum) throw marketError('插件包校验失败（shasum 不匹配）', 502);
    return;
  }
  throw marketError('npm 没有提供插件包的校验信息，已拒绝安装', 502);
}

function scanExtractedTree(rootDir) {
  let files = 0;
  let bytes = 0;
  const walk = (dir) => {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name);
      if (entry.isSymbolicLink()) throw marketError('插件包里不允许符号链接');
      if (entry.isDirectory()) {
        walk(full);
      } else if (entry.isFile()) {
        files += 1;
        bytes += fs.statSync(full).size;
        if (files > MAX_FILES) throw marketError('插件包文件数量过多');
        if (bytes > MAX_EXTRACTED_BYTES) throw marketError('插件包解压后体积过大');
      } else {
        throw marketError('插件包包含不支持的文件类型');
      }
    }
  };
  walk(rootDir);
  return { files, bytes };
}

export class PluginMarket {
  constructor({ root, dataDir, host, config, logger, fetchImpl, env = process.env, sdkDir, registries } = {}) {
    this.root = path.resolve(root);
    this.dataDir = path.resolve(dataDir);
    this.host = host;
    this.config = config;
    this.logger = logger || console;
    this.fetchImpl = fetchImpl || globalThis.fetch;
    this.marketDir = path.join(this.dataDir, 'plugin-market');
    this.pluginsDir = path.join(this.marketDir, 'plugins');
    this.tmpDir = path.join(this.marketDir, 'tmp');
    this.sdkDir = sdkDir || '';
    const custom = env.XIAOYU_PLUGIN_REGISTRY || env.XIAOYU_BOT_PLUGIN_REGISTRY || '';
    const list = registries || [...(custom ? [custom] : []), ...DEFAULT_REGISTRIES];
    this.registries = [...new Set(list.map((x) => String(x).replace(/\/+$/, '')).filter(Boolean))];
    this.searchCache = null;
    this.latestCache = new Map();
    this.sdkLinkReady = false;
  }

  logWarn(...args) {
    if (typeof this.logger.warn === 'function') this.logger.warn(...args);
  }

  ensureLayout() {
    fs.mkdirSync(this.pluginsDir, { recursive: true });
    fs.mkdirSync(this.tmpDir, { recursive: true });
    if (this.sdkLinkReady) return;
    let target = this.sdkDir || path.join(this.root, 'sdk');
    if (!fs.existsSync(path.join(target, 'package.json'))) {
      target = '';
      try {
        const req = createRequire(path.join(this.root, 'package.json'));
        target = path.dirname(fs.realpathSync(req.resolve(`${PLUGIN_SDK_PACKAGE}/package.json`)));
      } catch {}
    }
    if (!target || !fs.existsSync(target)) {
      this.logWarn('未找到 xiaoyu-bot-plugin-sdk，插件市场安装的插件可能无法加载');
      return;
    }
    const nodeModules = path.join(this.marketDir, 'node_modules');
    fs.mkdirSync(nodeModules, { recursive: true });
    const link = path.join(nodeModules, PLUGIN_SDK_PACKAGE);
    const targetReal = fs.realpathSync(target);
    let needCreate = true;
    try {
      const stat = fs.lstatSync(link);
      if (stat.isSymbolicLink()) {
        try {
          if (fs.realpathSync(link) === targetReal) needCreate = false;
          else fs.unlinkSync(link);
        } catch {
          fs.unlinkSync(link);
        }
      } else if (stat.isDirectory()) {
        needCreate = false;
      }
    } catch {}
    if (needCreate) {
      fs.symlinkSync(targetReal, link, process.platform === 'win32' ? 'junction' : 'dir');
    }
    this.sdkLinkReady = true;
  }

  async fetchJson(url, options = {}) {
    const { headers = {}, timeoutMs = 12000 } = options;
    const res = await this.fetchImpl(url, {
      headers: { 'User-Agent': 'xiaoyu-bot-market/1.0', ...headers },
      signal: typeof AbortSignal !== 'undefined' && AbortSignal.timeout ? AbortSignal.timeout(timeoutMs) : undefined,
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return res.json();
  }

  async searchPackages({ refresh = false } = {}) {
    if (!refresh && this.searchCache && Date.now() - this.searchCache.at < CACHE_TTL_MS) return this.searchCache;
    let lastErr;
    let emptyFallback = null;
    for (const registry of this.registries) {
      try {
        const url = `${registry}/-/v1/search?text=keywords%3A${encodeURIComponent(MARKET_KEYWORD)}&size=100`;
        const data = await this.fetchJson(url);
        const items = [];
        const seen = new Set();
        for (const obj of data?.objects || []) {
          const pkg = obj?.package;
          if (!pkg || typeof pkg.name !== 'string') continue;
          if (!pkg.name.startsWith(PLUGIN_PACKAGE_PREFIX) || pkg.name === PLUGIN_SDK_PACKAGE) continue;
          if (HIDDEN_MARKET_PACKAGES.has(pkg.name)) continue;
          if (seen.has(pkg.name)) continue;
          seen.add(pkg.name);
          items.push(pkg);
        }
        if (!items.length && this.registries.length > 1) {
          emptyFallback = { at: Date.now(), items, registry, error: '' };
          continue;
        }
        this.searchCache = { at: Date.now(), items, registry, error: '' };
        return this.searchCache;
      } catch (err) {
        lastErr = err;
      }
    }
    if (emptyFallback) {
      this.searchCache = emptyFallback;
      return this.searchCache;
    }
    this.searchCache = { at: Date.now(), items: [], registry: '', error: lastErr?.message || 'npm 搜索失败' };
    throw new Error(this.searchCache.error);
  }

  async fetchLatest(name, { refresh = false } = {}) {
    if (!/^xiaoyu-bot-plugin-[a-z0-9][a-z0-9._-]*$/i.test(name) || name === PLUGIN_SDK_PACKAGE) {
      throw marketError('插件包名不合法（需以 xiaoyu-bot-plugin- 开头）');
    }
    const cached = this.latestCache.get(name);
    if (!refresh && cached && Date.now() - cached.at < CACHE_TTL_MS) return cached.data;
    let lastErr;
    for (const registry of this.registries) {
      try {
        const doc = await this.fetchJson(`${registry}/${encodeURIComponent(name)}`, {
          headers: { Accept: 'application/vnd.npm.install-v1+json' },
        });
        const version = doc?.['dist-tags']?.latest;
        const vdoc = version ? doc?.versions?.[version] : null;
        if (!version || !vdoc?.dist?.tarball) throw new Error('npm 元数据缺少 latest 版本或 tarball');
        const data = {
          name,
          version,
          dist: vdoc.dist,
          dependencies: vdoc.dependencies || {},
          description: vdoc.description || '',
          author: vdoc.author,
          license: vdoc.license,
          homepage: vdoc.homepage,
          repository: vdoc.repository,
          registry,
          size: Number(vdoc.dist?.unpackedSize) || 0,
          fileCount: Number(vdoc.dist?.fileCount) || 0,
          updatedAt: doc?.modified || '',
        };
        this.latestCache.set(name, { at: Date.now(), data });
        return data;
      } catch (err) {
        lastErr = err;
      }
    }
    throw marketError(`查询 ${name} 的 npm 元数据失败：${lastErr?.message || '未知错误'}`, 502);
  }

  async downloadTarball(dist, dest) {
    if (!dist?.tarball || !/^https?:\/\//.test(dist.tarball)) throw marketError('npm 元数据中的下载地址不合法');
    const res = await this.fetchImpl(dist.tarball, {
      headers: { 'User-Agent': 'xiaoyu-bot-market/1.0' },
      signal: typeof AbortSignal !== 'undefined' && AbortSignal.timeout ? AbortSignal.timeout(60000) : undefined,
    });
    if (!res.ok) throw marketError(`下载插件包失败：HTTP ${res.status}`, 502);
    const buffer = Buffer.from(await res.arrayBuffer());
    if (buffer.length > MAX_TARBALL_BYTES) throw marketError('插件包太大（超过 30MB）');
    verifyIntegrity(buffer, dist);
    fs.writeFileSync(dest, buffer);
    return buffer.length;
  }

  async preparePackage(name, { latest, refresh = false, onProgress } = {}) {
    const report = (percent, message) => {
      try { onProgress?.(percent, message); } catch {}
    };
    report(5, '查询 npm 元数据…');
    this.ensureLayout();
    const meta = latest || await this.fetchLatest(name, { refresh });
    const extraDeps = Object.keys(meta.dependencies || {}).filter((dep) => dep !== PLUGIN_SDK_PACKAGE);
    if (extraDeps.length) {
      throw marketError(`该插件声明了市场暂不自动安装的依赖（${extraDeps.join('、')}），请让作者把依赖打包进插件或只依赖 xiaoyu-bot-plugin-sdk`);
    }
    const tmpRoot = fs.mkdtempSync(path.join(this.tmpDir, `pkg-${safeId(name)}-`));
    const cleanup = () => {
      try { fs.rmSync(tmpRoot, { recursive: true, force: true }); } catch {}
    };
    try {
      const tarball = path.join(tmpRoot, 'package.tgz');
      report(20, `下载 ${name}@${meta.version}…`);
      const tarBytes = await this.downloadTarball(meta.dist, tarball);
      report(45, '解压插件包…');
      const extractDir = path.join(tmpRoot, 'extract');
      fs.mkdirSync(extractDir, { recursive: true });
      await extractTarGz(tarball, extractDir);
      let rootDir = path.join(extractDir, 'package');
      if (!fs.existsSync(path.join(rootDir, 'package.json'))) rootDir = extractDir;
      if (!fs.existsSync(path.join(rootDir, 'package.json'))) throw marketError('插件包缺少 package.json');
      report(60, '校验插件包…');
      const { files, bytes } = scanExtractedTree(rootDir);
      let pkg;
      try { pkg = JSON.parse(fs.readFileSync(path.join(rootDir, 'package.json'), 'utf8')); } catch { throw marketError('插件包 package.json 解析失败'); }
      if (pkg.name !== name) throw marketError(`插件包 name 不一致（${pkg.name || '空'}）`);
      if (pkg.version !== meta.version) throw marketError(`插件包版本不一致（${pkg.version || '空'}）`);
      if (!Array.isArray(pkg.keywords) || !pkg.keywords.includes(MARKET_KEYWORD)) {
        throw marketError(`该包未在 package.json 的 keywords 中声明 ${MARKET_KEYWORD}，不是小鱼机器人插件`);
      }
      const extraPkgDeps = Object.keys(pkg.dependencies || {}).filter((dep) => dep !== PLUGIN_SDK_PACKAGE);
      if (extraPkgDeps.length) throw marketError(`该插件声明了市场暂不自动安装的依赖（${extraPkgDeps.join('、')}）`);
      if (!fs.existsSync(path.join(rootDir, 'plugin.json'))) throw marketError('插件包缺少 plugin.json');
      let manifest;
      try {
        manifest = normalizeManifest(JSON.parse(fs.readFileSync(path.join(rootDir, 'plugin.json'), 'utf8')), rootDir);
      } catch (err) {
        throw marketError(`plugin.json 不合法：${err.message}`);
      }
      const entryPath = resolveWithin(rootDir, manifest.entry);
      if (!fs.existsSync(entryPath) || !fs.statSync(entryPath).isFile()) throw marketError(`插件入口不存在：${manifest.entry}`);
      const category = inferCategory({
        id: manifest.id,
        category: manifest.category,
        keywords: pkg.keywords,
        name: manifest.name,
        description: manifest.description || pkg.description || '',
      });
      const plan = {
        name,
        version: meta.version,
        id: manifest.id,
        title: manifest.name,
        description: manifest.description || pkg.description || '',
        author: manifest.author || authorName(pkg.author),
        license: manifest.license || pkg.license || '',
        homepage: manifest.homepage || pkg.homepage || meta.homepage || '',
        repository: repoUrl(pkg.repository) || repoUrl(pkg.homepage) || repoUrl(meta.repository) || repoUrl(meta.homepage),
        permissions: manifest.permissions,
        category,
        keywords: pkg.keywords,
        tarballBytes: tarBytes,
        files,
        bytes,
      };
      report(70, '插件包检查完成');
      return { plan, rootDir, tmpRoot, cleanup };
    } catch (err) {
      cleanup();
      throw err;
    }
  }

  installedPackageInfo(id) {
    const info = this.host.manifests.get(id);
    if (!info) return null;
    let pkg = null;
    try { pkg = JSON.parse(fs.readFileSync(path.join(info.dir, 'package.json'), 'utf8')); } catch {}
    return { info, pkg };
  }

  installedItems() {
    const plugins = this.host.listPlugins();
    return plugins.map((p) => {
      const { info, pkg } = this.installedPackageInfo(p.id) || { info: null, pkg: null };
      const category = inferCategory({
        id: p.id,
        category: p.category,
        keywords: pkg?.keywords || [],
        name: p.name,
        description: p.description || pkg?.description || '',
      });
      return {
        id: p.id,
        name: p.name,
        title: p.name,
        packageName: pkg?.name || '',
        version: p.version,
        latestVersion: p.version,
        description: p.description || pkg?.description || '',
        author: p.author || authorName(pkg?.author) || '',
        license: p.license || pkg?.license || '',
        homepage: p.homepage || pkg?.homepage || repoUrl(pkg?.repository) || '',
        repository: repoUrl(pkg?.repository) || p.homepage || '',
        permissions: p.permissions || [],
        pages: p.pages || [],
        category,
        source: p.source || 'builtin',
        installed: true,
        enabled: Boolean(p.enabled),
        loaded: Boolean(p.loaded),
        error: p.error || null,
        updateAvailable: false,
        canUninstall: p.source === 'market',
        canUpdate: p.source === 'market',
        hidden: p.hidden === true,
        dir: info?.dir || '',
      };
    });
  }

  async list({ refresh = false, onProgress } = {}) {
    const report = (percent, message) => {
      try { onProgress?.(percent, message); } catch {}
    };
    this.ensureLayout();
    if (refresh) {
      this.searchCache = null;
      this.latestCache.clear();
    }
    report(5, '刷新插件市场…');
    const installed = this.installedItems();
    const installedNames = new Set(installed.map((x) => x.packageName).filter(Boolean));
    let registryError = '';
    let registry = '';
    let available = [];
    const searchedMeta = new Map();
    try {
      const found = await this.searchPackages({ refresh });
      registry = found.registry;
      for (const pkg of found.items) {
        searchedMeta.set(pkg.name, pkg);
        if (installedNames.has(pkg.name)) continue;
        if (pkg.name === PLUGIN_SDK_PACKAGE) continue;
        available.push({
          id: null,
          name: pkg.name,
          title: pkg.name,
          packageName: pkg.name,
          version: pkg.version,
          latestVersion: pkg.version,
          description: pkg.description || '',
          author: authorName(pkg.author) || pkg.publisher?.username || '',
          license: pkg.license || '',
          homepage: pkg.links?.homepage || pkg.links?.npm || '',
          repository: repoUrl(pkg.repository) || pkg.links?.repository || '',
          permissions: [],
          pages: [],
          category: inferCategory({ keywords: pkg.keywords || [], name: pkg.name, description: pkg.description || '' }),
          source: 'available',
          installed: false,
          enabled: false,
          loaded: false,
          error: null,
          updateAvailable: false,
          canUninstall: false,
          canUpdate: false,
          downloads: Number(pkg.downloads?.monthly) || 0,
          downloadsWeekly: Number(pkg.downloads?.weekly) || 0,
          publishedAt: pkg.date || '',
          updatedAt: pkg.updated || pkg.date || '',
          size: 0,
          fileCount: 0,
        });
      }
    } catch (err) {
      registryError = err.message;
    }
    report(30, '查询已安装插件更新…');
    for (const item of installed) {
      const searchItem = searchedMeta.get(item.packageName);
      if (searchItem) {
        item.downloads = Number(searchItem.downloads?.monthly) || 0;
        item.downloadsWeekly = Number(searchItem.downloads?.weekly) || 0;
        item.publishedAt = searchItem.date || item.publishedAt || '';
        item.updatedAt = searchItem.updated || searchItem.date || item.updatedAt || '';
      }
      if (item.source !== 'market' || !item.packageName) continue;
      try {
        const latest = await this.fetchLatest(item.packageName, { refresh });
        item.size = latest.size || item.size || 0;
        item.fileCount = latest.fileCount || item.fileCount || 0;
        if (!item.updatedAt) item.updatedAt = latest.updatedAt || '';
        if (compareVersions(latest.version, item.version) > 0) {
          item.latestVersion = latest.version;
          item.updateAvailable = true;
        }
      } catch (err) {
        if (!registryError) registryError = err.message;
      }
    }
    // 可安装插件的体积等元数据来自 npm 元数据；小批量并发拉取，失败不影响市场列表。
    if (available.length) {
      report(55, '查询可安装插件详情…');
      const concurrency = 6;
      for (let i = 0; i < available.length; i += concurrency) {
        const batch = available.slice(i, i + concurrency);
        await Promise.all(batch.map(async (item) => {
          try {
            const latest = await this.fetchLatest(item.packageName, { refresh });
            item.size = latest.size || 0;
            item.fileCount = latest.fileCount || 0;
            if (!item.publishedAt) item.publishedAt = latest.updatedAt || '';
            if (!item.updatedAt) item.updatedAt = latest.updatedAt || '';
            if (!item.description && latest.description) item.description = latest.description;
          } catch {}
        }));
        report(55 + Math.round(((i + batch.length) / available.length) * 30), '查询可安装插件详情…');
      }
    }
    report(100, '插件市场刷新完成');
    return { categories: [...PLUGIN_CATEGORIES], plugins: [...installed, ...available], registry, registryError, refreshAt: Date.now() };
  }

  async install(name, { confirm = false, reload = true, keepDisabled = false, onProgress } = {}) {
    const report = (percent, message) => {
      try { onProgress?.(percent, message); } catch {}
    };
    const prep = await this.preparePackage(name, {
      onProgress: (percent, message) => report(Math.round(percent * 0.7), message),
    });
    try {
      const installed = this.installedItems();
      const conflict = installed.find((x) => x.id === prep.plan.id || (x.packageName && x.packageName === prep.plan.name));
      if (conflict) {
        throw marketError(conflict.source === 'market'
          ? `插件 ${conflict.id} 已安装，请在插件卡片上点更新`
          : `已存在相同 id 或同名的插件（${conflict.id}，来源：${conflict.source === 'builtin' ? '内置' : '本地'}），不能重复安装`);
      }
      if (prep.plan.id === 'xiaoyubot.menu' || prep.plan.name === 'xiaoyu-bot-plugin-menu') {
        throw marketError('指令菜单随本体内置，不能通过插件市场安装');
      }
      if (!confirm) return { needsConfirm: true, plan: prep.plan };
      const target = path.join(this.pluginsDir, safeId(name));
      report(74, '写入插件目录…');
      fs.rmSync(target, { recursive: true, force: true });
      fs.renameSync(prep.rootDir, target);
      let moved = true;
      try {
        this.host.scan();
        if (!this.host.manifests.has(prep.plan.id)) throw marketError('安装后无法识别插件清单', 500);
        const disabled = new Set(this.config.plugins.disabled || []);
        if (!keepDisabled) disabled.delete(prep.plan.id);
        this.config.plugins.disabled = [...disabled];
        this.host.persistConfig();
        report(86, '加载插件…');
        if (reload) await this.host.reloadPlugins([prep.plan.id]);
        report(100, '插件安装完成');
        const plugin = this.installedItems().find((x) => x.id === prep.plan.id);
        return { installed: true, plugin };
      } catch (err) {
        if (moved) {
          try { fs.rmSync(target, { recursive: true, force: true }); } catch {}
          try { this.host.scan(); await this.host.reloadPlugins([prep.plan.id]); } catch {}
        }
        throw err;
      }
    } finally {
      prep.cleanup();
    }
  }

  async update(id, { onProgress } = {}) {
    const report = (percent, message) => {
      try { onProgress?.(percent, message); } catch {}
    };
    const info = this.host.manifests.get(id);
    if (!info) throw marketError(`插件不存在：${id}`);
    if (this.host.pluginSource(info.dir) !== 'market') throw marketError('只有从插件市场安装的插件才能在线更新；内置插件随本体更新，本地插件请手动替换');
    const { pkg } = this.installedPackageInfo(id) || {};
    if (!pkg?.name) throw marketError('插件目录缺少 package.json，无法更新');
    const latest = await this.fetchLatest(pkg.name, { refresh: true });
    if (compareVersions(latest.version, info.manifest.version) <= 0) throw marketError(`已经是最高版本 v${info.manifest.version} 啦`);
    report(5, `准备更新 ${id}…`);
    const prep = await this.preparePackage(pkg.name, {
      latest,
      onProgress: (percent, message) => report(Math.round(percent * 0.7), message),
    });
    if (prep.plan.id !== id) throw marketError('新版本插件 id 发生变化，已取消更新');
    const target = path.resolve(info.dir);
    resolveWithin(this.pluginsDir, path.relative(this.pluginsDir, target));
    const backup = path.join(this.tmpDir, `backup-${safeId(id)}-${Date.now()}`);
    report(74, '替换插件文件…');
    await this.host.unloadPlugin(id);
    fs.renameSync(target, backup);
    try {
      fs.renameSync(prep.rootDir, target);
      this.host.scan();
      if (!this.host.manifests.has(id)) throw marketError('更新后无法识别插件清单', 500);
      report(86, '加载新版本插件…');
      await this.host.reloadPlugins([id]);
      try { fs.rmSync(backup, { recursive: true, force: true }); } catch {}
      report(100, '插件更新完成');
      const plugin = this.installedItems().find((x) => x.id === id);
      return { updated: true, plugin };
    } catch (err) {
      try { fs.rmSync(target, { recursive: true, force: true }); } catch {}
      try { fs.renameSync(backup, target); } catch {}
      try { this.host.scan(); await this.host.reloadPlugins([id]); } catch {}
      throw err;
    } finally {
      prep.cleanup();
    }
  }

  async uninstall(id, { onProgress } = {}) {
    const report = (percent, message) => {
      try { onProgress?.(percent, message); } catch {}
    };
    const info = this.host.manifests.get(id);
    if (!info) throw marketError(`插件不存在：${id}`);
    if (this.host.pluginSource(info.dir) !== 'market') throw marketError('只能卸载插件市场安装的插件；内置插件随本体，本地插件请删 plugins/<目录>');
    const target = path.resolve(info.dir);
    resolveWithin(this.pluginsDir, path.relative(this.pluginsDir, target));
    report(20, '卸载插件…');
    await this.host.forgetPlugin(id);
    this.config.plugins.disabled = (this.config.plugins.disabled || []).filter((x) => x !== id);
    this.host.persistConfig();
    report(70, '删除插件文件…');
    fs.rmSync(target, { recursive: true, force: true });
    report(100, '插件已卸载');
    return { removed: id };
  }
}

export function createPluginMarket(options) {
  return new PluginMarket(options);
}
