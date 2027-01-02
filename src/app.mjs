import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { Transform } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { fileURLToPath } from 'node:url';
import {
  PROJECT_ROOT,
  ACCESS_ID_RE,
  defaultConfigPath,
  loadConfig,
  loadOfficialCredentials,
  normalizeAccessId,
  officialCredentialsFile,
  saveConfig,
  saveOfficialCredentials,
  sanitizePrefixes,
  sanitizeTheme,
  deepMerge,
  themeCss,
} from './config.mjs';
import { attachLogBuffer, createLogBuffer, createLogger as defaultCreateLogger } from './logger.mjs';
import { createLogFileWriter, LOG_RETENTION_DAYS } from './log-files.mjs';
import { Storage } from './storage.mjs';
import { Scheduler } from './scheduler.mjs';
import { createAdapter } from './adapters/index.mjs';
import { maskWsUrl, probeOneBot } from './adapters/onebot.mjs';
import { PluginHost } from './plugin-host.mjs';
import { createPluginMarket } from './plugin-market.mjs';
import { checkForUpdate } from './update.mjs';
import { UpdateService } from './update-service.mjs';
import { createNapcatManager } from './napcat.mjs';
import { createAssetPackManager, GAME_PLUGIN_IDS, gamePluginsFor } from './asset-packs.mjs';
import { createTaskCenter } from './task-center.mjs';
import { createEventHub } from './event-hub.mjs';
import { createSystemInfo } from './system-info.mjs';
import {
  backupsDirFor,
  listBackups,
  resolveBackupFile,
  createBackup,
  restoreBackup,
  BACKUP_NAME_RE,
  MAX_BACKUP_UPLOAD_BYTES,
} from './backup.mjs';
import {
  configureCardArt,
  cardArtState,
  parseCardArtSettings,
  saveCustomCardArt,
  removeCustomCardArt,
  removeBuiltinCardArt,
  restoreBuiltinCardArt,
  getCardArtFile,
  MAX_CARD_ART_BYTES,
} from './card-art.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const WEB_DIR = path.join(HERE, 'web');
const SESSION_COOKIE = 'yc_session';
const SESSION_TTL_MS = 7 * 24 * 60 * 60 * 1000;
const CARD_ART_BODY_LIMIT = Math.ceil(MAX_CARD_ART_BYTES * 4 / 3) + 64 * 1024;

function readPackageVersion(root) {
  try {
    return JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8')).version;
  } catch {
    return '0.0.0';
  }
}

function localDayKey(date = new Date()) {
  const pad = (n) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

function summarizeMessageText(value, max = 80) {
  const text = String(value ?? '').replace(/[\u0000-\u001f\u007f]+/g, ' ').replace(/\s+/g, ' ').trim();
  if (!text) return '[非文本消息]';
  return text.length > max ? `${text.slice(0, max)}…` : text;
}

function parseCookies(header = '') {
  const out = {};
  for (const part of String(header).split(';')) {
    const idx = part.indexOf('=');
    if (idx < 0) continue;
    const k = part.slice(0, idx).trim();
    const v = part.slice(idx + 1).trim();
    if (k) {
      try {
        out[k] = decodeURIComponent(v);
      } catch {
        out[k] = v;
      }
    }
  }
  return out;
}

function safeEqual(a, b) {
  const x = Buffer.from(String(a || ''));
  const y = Buffer.from(String(b || ''));
  return x.length === y.length && crypto.timingSafeEqual(x, y);
}

function isSameOriginRequest(req) {
  const origin = req.headers.origin;
  if (!origin) return true;
  let parsed;
  try {
    parsed = new URL(origin);
  } catch {
    return false;
  }
  const forwardedHost = String(req.headers['x-forwarded-host'] || '').split(',')[0].trim();
  const hostHeader = forwardedHost || String(req.headers.host || '');
  if (!hostHeader) return false;
  return parsed.host.toLowerCase() === hostHeader.toLowerCase();
}

function normalizeSocketAddress(value) {
  const text = String(value || '').trim().toLowerCase();
  return text.startsWith('::ffff:') ? text.slice(7) : text;
}

function isPrivateOrLoopbackAddress(value) {
  const addr = normalizeSocketAddress(value);
  if (!addr) return false;
  if (addr === '::1' || addr === 'localhost' || addr.endsWith('.localhost')) return true;
  if (/^127\./.test(addr) || /^10\./.test(addr) || /^192\.168\./.test(addr)) return true;
  if (/^172\.(1[6-9]|2\d|3[01])\./.test(addr)) return true;
  if (/^fe[89ab][0-9a-f]:/.test(addr) || /^f[cd][0-9a-f]{2}:/.test(addr)) return true;
  return false;
}

function isLocalSetupRequest(req) {
  if (!isSameOriginRequest(req)) return false;
  for (const header of ['x-forwarded-for', 'x-real-ip', 'forwarded', 'via', 'x-forwarded-host', 'cf-connecting-ip']) {
    if (req.headers[header]) return false;
  }
  if (!isPrivateOrLoopbackAddress(req.socket?.remoteAddress)) return false;
  const hostHeader = String(req.headers.host || '').trim();
  if (!hostHeader) return false;
  let hostname;
  try {
    hostname = new URL(`http://${hostHeader}`).hostname;
  } catch {
    return false;
  }
  return isPrivateOrLoopbackAddress(hostname.replace(/^\[|\]$/g, ''));
}

function readBody(req, limit = 1_000_000) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;
    req.on('data', (chunk) => {
      size += chunk.length;
      if (size > limit) {
        reject(Object.assign(new Error('请求体过大'), { statusCode: 413 }));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => {
      const text = Buffer.concat(chunks).toString('utf8').trim();
      if (!text) return resolve({});
      try {
        resolve(JSON.parse(text));
      } catch {
        reject(Object.assign(new Error('请求体不是合法 JSON'), { statusCode: 400 }));
      }
    });
    req.on('error', reject);
  });
}

async function writeUploadToFile(req, dest, limit = MAX_BACKUP_UPLOAD_BYTES) {
  let size = 0;
  const limiter = new Transform({
    transform(chunk, encoding, callback) {
      size += chunk.length;
      if (size > limit) {
        const err = new Error('上传文件过大');
        err.statusCode = 413;
        callback(err);
        return;
      }
      callback(null, chunk);
    },
  });
  try {
    await pipeline(req, limiter, fs.createWriteStream(dest, { mode: 0o600 }));
  } catch (err) {
    try { fs.rmSync(dest, { force: true }); } catch {}
    throw err;
  }
  return size;
}

function send(res, status, body, headers = {}) {
  const h = {
    'Content-Type': 'text/plain; charset=utf-8',
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff',
    'X-Frame-Options': 'SAMEORIGIN',
    'Referrer-Policy': 'same-origin',
    ...headers,
  };
  res.writeHead(status, h);
  if (body === undefined || body === null || status === 204 || status === 304) return res.end();
  res.end(Buffer.isBuffer(body) ? body : String(body));
}

function sendJson(res, status, data, headers = {}) {
  send(res, status, JSON.stringify(data), { 'Content-Type': 'application/json; charset=utf-8', ...headers });
}

function serveFile(res, file, { status = 200, cache = false } = {}) {
  let data;
  try {
    data = fs.readFileSync(file);
  } catch {
    return send(res, 404, 'Not found');
  }
  const ext = path.extname(file).toLowerCase();
  const mime = {
    '.html': 'text/html; charset=utf-8',
    '.css': 'text/css; charset=utf-8',
    '.js': 'text/javascript; charset=utf-8',
    '.mjs': 'text/javascript; charset=utf-8',
    '.svg': 'image/svg+xml',
    '.json': 'application/json; charset=utf-8',
    '.webmanifest': 'application/manifest+json; charset=utf-8',
    '.png': 'image/png',
    '.jpg': 'image/jpeg',
    '.jpeg': 'image/jpeg',
    '.webp': 'image/webp',
  }[ext] || 'application/octet-stream';
  return send(res, status, data, {
    'Content-Type': mime,
    'Cache-Control': cache ? 'public, max-age=3600' : 'no-store',
  });
}

function validateBrand(brand = {}) {
  const out = {};
  const limits = { name: 32, englishName: 32, tagline: 120, footer: 120 };
  for (const [key, max] of Object.entries(limits)) {
    if (typeof brand[key] === 'string') out[key] = brand[key].trim().slice(0, max);
  }
  return out;
}

function badRequest(message) {
  return Object.assign(new Error(message), { statusCode: 400 });
}

function parseIdList(value, label, unit) {
  const raw = Array.isArray(value) ? value : String(value ?? '').split(/[\s,，;；]+/);
  const out = [];
  for (const item of raw) {
    const rawItem = String(item ?? '').trim();
    if (!rawItem) continue;
    const id = normalizeAccessId(rawItem);
    if (!ACCESS_ID_RE.test(id)) {
      throw badRequest(`${label}只能填纯数字${unit}或 32 位十六进制 openid（发现「${rawItem.slice(0, 20)}」）`);
    }
    if (!out.includes(id)) out.push(id);
  }
  if (out.length > 500) throw badRequest(`${label}一次最多 500 个`);
  return out;
}

function validateWsUrl(value) {
  const s = String(value ?? '').trim();
  if (!s) throw badRequest('请先填写 NapCat 的 WebSocket 地址，例如 ws://127.0.0.1:3001');
  if (s.length > 512) throw badRequest('WebSocket 地址太长了（最多 512 个字符）');
  let u;
  try {
    u = new URL(s);
  } catch {
    throw badRequest('WebSocket 地址格式不对，示例：ws://127.0.0.1:3001');
  }
  if (u.protocol !== 'ws:' && u.protocol !== 'wss:') throw badRequest('WebSocket 地址必须以 ws:// 或 wss:// 开头');
  if (!u.hostname) throw badRequest('WebSocket 地址缺少主机名');
  return s;
}

export async function createApp({
  root = PROJECT_ROOT,
  configPath,
  dataDir,
  env = process.env,
  logger,
  pluginsDir,
  host,
  port,
  adminToken,
  platform,
  arch,
  adapterFactory = createAdapter,
  supervised,
  updateNotify: customUpdateNotify,
  home,
  marketOptions = {},
  autoCommonPack = true,
  backupsDir: customBackupsDir,
} = {}) {
  const resolvedConfigPath = configPath || defaultConfigPath(env);
  const config = loadConfig({ configPath: resolvedConfigPath, env });
  if (adminToken) config.server.adminToken = adminToken;
  if (host) config.server.host = host;
  if (port !== undefined) config.server.port = port;
  const envHost = env.XIAOYU_BOT_HOST || env.MIYOUCABIN_HOST || env.YUCABIN_HOST || '';
  const hostLockedBy = host ? 'option' : (envHost ? 'env' : '');
  let actualPort = 0;
  let boundHost = '';
  let serverClosed = false;
  let hostRebindQueue = Promise.resolve();

  const resolvedDataDir = dataDir || env.XIAOYU_BOT_DATA_DIR || env.XIAOYU_BOT_DATA || env.MIYOUCABIN_DATA_DIR || env.MIYOUCABIN_DATA || env.YUCABIN_DATA_DIR || env.YUCABIN_DATA || path.join(root, 'data');
  const dataDirExisted = fs.existsSync(resolvedDataDir);
  const needsMarketMigration = dataDirExisted && config.plugins.marketMigrated !== true;
  fs.mkdirSync(resolvedDataDir, { recursive: true });
  const savedOfficial = loadOfficialCredentials(resolvedDataDir);
  if (savedOfficial) {
    if (savedOfficial.appId) config.adapter.appId = savedOfficial.appId;
    if (savedOfficial.appSecret) config.adapter.appSecret = savedOfficial.appSecret;
  }
  configureCardArt({ dataDir: resolvedDataDir, config, assetsDir: path.join(PROJECT_ROOT, 'assets') });
  const adminTokenFile = path.join(resolvedDataDir, 'admin-token');
  let tokenSource = 'config';
  if (adminToken) {
    config.server.adminToken = String(adminToken);
    tokenSource = 'explicit';
  } else {
    let fileToken = '';
    let hasTokenFile = false;
    try {
      hasTokenFile = fs.existsSync(adminTokenFile);
      if (hasTokenFile) fileToken = fs.readFileSync(adminTokenFile, 'utf8').trim();
    } catch {}
    const envToken = String(env.XIAOYU_BOT_ADMIN_TOKEN || env.MIYOUCABIN_ADMIN_TOKEN || env.YUCABIN_ADMIN_TOKEN || '');
    if (hasTokenFile) {
      config.server.adminToken = fileToken;
      tokenSource = fileToken ? 'file' : 'setup';
    } else if (envToken) {
      config.server.adminToken = envToken;
      tokenSource = 'env';
    } else if (config.server.adminToken) {
      tokenSource = 'config';
    } else {
      config.server.adminToken = '';
      tokenSource = 'setup';
    }
  }
  const logBuffer = createLogBuffer({ capacity: 500 });
  const log = attachLogBuffer(logger || defaultCreateLogger(), logBuffer);
  const logFiles = createLogFileWriter({
    dir: path.join(resolvedDataDir, 'logs'),
    retentionDays: LOG_RETENTION_DAYS,
    onError: (err) => {
      try { log.warn('日志文件写入失败，本次运行暂停写入日志文件:', err.message); } catch {}
    },
  });
  const restoredLogs = logFiles.readRecent({ limit: 500 });
  if (restoredLogs.length) logBuffer.restore(restoredLogs);
  const messageLog = typeof log.child === 'function' ? log.child('message') : log;
  const startedAt = Date.now();
  const daily = { date: localDayKey(), received: 0, denied: 0, failed: 0 };
  const version = readPackageVersion(root);
  const eventHub = createEventHub({ logger: typeof log.child === 'function' ? log.child('events') : log });
  const taskCenter = createTaskCenter({
    logger: typeof log.child === 'function' ? log.child('tasks') : log,
    onChange: (task) => eventHub.publish('task', task),
  });
  logBuffer.subscribe((entry) => {
    logFiles.write(entry);
    eventHub.publish('log', entry);
  });
  const managedHome = (home || env.XIAOYU_BOT_HOME) ? path.resolve(home || env.XIAOYU_BOT_HOME) : '';
  const storage = new Storage(resolvedDataDir);
  const scheduler = new Scheduler({
    logger: log,
    onChange: (event) => eventHub.publish('job', event),
  });
  const sessions = new Map();
  const sessionFile = path.join(resolvedDataDir, 'sessions.json');
  const sessionStoreKey = (sid) => crypto.createHash('sha256').update(String(sid || '')).digest('hex');
  function loadSessionsFromDisk() {
    try {
      const data = JSON.parse(fs.readFileSync(sessionFile, 'utf8'));
      const saved = data && typeof data === 'object' && data.sessions && typeof data.sessions === 'object' ? data.sessions : {};
      const now = Date.now();
      for (const [key, exp] of Object.entries(saved)) {
        if (/^[a-f0-9]{64}$/.test(key) && Number.isFinite(Number(exp)) && Number(exp) > now) sessions.set(key, Number(exp));
      }
    } catch {}
  }
  function saveSessionsToDisk() {
    try {
      const now = Date.now();
      const out = {};
      for (const [key, exp] of [...sessions]) {
        if (exp > now) out[key] = exp;
        else sessions.delete(key);
      }
      const tmp = `${sessionFile}.tmp-${process.pid}`;
      fs.writeFileSync(tmp, JSON.stringify({ version: 1, sessions: out }), { mode: 0o600 });
      fs.renameSync(tmp, sessionFile);
      try { fs.chmodSync(sessionFile, 0o600); } catch {}
    } catch (err) {
      log.warn('保存登录会话失败:', err.message);
    }
  }
  loadSessionsFromDisk();
  const updateNotify = typeof customUpdateNotify === 'function'
    ? customUpdateNotify
    : (typeof process.send === 'function'
      ? (message) => new Promise((resolve, reject) => {
        try {
          process.send(message, (err) => (err ? reject(err) : resolve()));
        } catch (err) {
          reject(err);
        }
      })
      : null);
  const supervisedMode = supervised ?? (env.XIAOYU_BOT_SUPERVISED === '1');
  const updateService = new UpdateService({
    dataDir: resolvedDataDir,
    installDir: managedHome,
    manifestUrl: config.update.manifestUrl,
    currentVersion: version,
    supervised: supervisedMode,
    notify: updateNotify,
    logger: typeof log.child === 'function' ? log.child('update') : log,
  });
  const canAutoRestart = Boolean(supervisedMode && updateNotify && managedHome);
  function scheduleSupervisorRestart(reason = 'restore') {
    if (!canAutoRestart) return false;
    const requestId = `restart-${Date.now().toString(36)}-${crypto.randomBytes(3).toString('hex')}`;
    setTimeout(() => {
      Promise.resolve(updateNotify({ type: 'xiaoyu-bot:restart-request', action: reason, requestId }))
        .catch((err) => log.warn('通知看护进程重启失败:', err.message));
    }, 1200).unref?.();
    return true;
  }
  let manager;
  let market;
  const resolvedPluginsDir = pluginsDir || path.resolve(root, config.plugins.dir || 'plugins');
  const resolvedMarketDir = path.join(resolvedDataDir, 'plugin-market');
  const resolvedBackupsDir = customBackupsDir ? path.resolve(customBackupsDir) : backupsDirFor(resolvedDataDir);
  const systemInfo = createSystemInfo({
    version,
    dataDir: resolvedDataDir,
    configPath: resolvedConfigPath,
    root,
    pluginsDir: resolvedPluginsDir,
    marketDir: resolvedMarketDir,
    backupsDir: resolvedBackupsDir,
    startedAt,
  });
  function startBackupTask(includeGameAssets = true) {
    return taskCenter.create({
      type: 'backup',
      title: '创建数据备份',
      queue: 'maintenance',
      run: ({ progress }) => createBackup({
        dataDir: resolvedDataDir,
        configPath: resolvedConfigPath,
        backupsDir: resolvedBackupsDir,
        appVersion: version,
        includeGameAssets,
        onProgress: (percent, message) => progress(percent, message),
      }),
    });
  }
  function startRestoreTask(archivePath, label, cleanupPath = '') {
    return taskCenter.create({
      type: 'backup-restore',
      title: `恢复备份 ${label}`,
      queue: 'maintenance',
      run: async ({ progress }) => {
        try {
          const result = await restoreBackup({
            archivePath,
            dataDir: resolvedDataDir,
            configPath: resolvedConfigPath,
            backupsDir: resolvedBackupsDir,
            onProgress: (percent, message) => progress(percent, message),
          });
          const restart = { required: true, requested: false, hint: '' };
          if (scheduleSupervisorRestart('restore')) {
            restart.requested = true;
            restart.hint = '已通知看护进程重启，稍候会自动恢复服务。';
          } else {
            restart.hint = '当前不是看护进程托管模式，请手动重启小鱼机器人，让恢复的数据生效。';
          }
          log.warn(`已从备份恢复数据（${label}），${restart.requested ? '正在通知看护进程重启' : '需要手动重启'}`);
          return { ...result, restart };
        } finally {
          if (cleanupPath) {
            try { fs.rmSync(cleanupPath, { force: true }); } catch {}
          }
        }
      },
    });
  }
  const gameAssets = createAssetPackManager({
    root,
    pluginsDir: resolvedPluginsDir,
    dataDir: resolvedDataDir,
    env,
    logger: typeof log.child === 'function' ? log.child('asset-packs') : log,
    onChange: () => handleAssetPacksChanged(),
  });
  gameAssets.applyRoots();
  const adapterHooks = {
    logger: log,
    onMessage: (message) => {
      handleIncoming(message).catch((err) => log.error('处理入站消息失败:', err.stack || err));
    },
    onEvent: (event) => {
      handleIncomingEvent(event).catch((err) => log.error('处理入站事件失败:', err.stack || err));
    },
  };
  let adapter = adapterFactory(config.adapter, adapterHooks);
  manager = new PluginHost({
    root,
    pluginsDir: resolvedPluginsDir,
    marketDir: resolvedMarketDir,
    config,
    storage,
    scheduler,
    taskCenter,
    eventHub,
    systemInfo,
    backupsDir: resolvedBackupsDir,
    adapter,
    logger: log,
    version,
    onConfigChange: () => saveConfig(resolvedConfigPath, config),
    assetPacks: gameAssets,
  });
  market = createPluginMarket({
    ...marketOptions,
    root,
    dataDir: resolvedDataDir,
    host: manager,
    config,
    env,
    logger: typeof log.child === 'function' ? log.child('plugin-market') : log,
  });
  market.ensureLayout();
  if (needsMarketMigration) {
    const oldDisabled = new Set(config.plugins.disabled || []);
    const plan = [
      ['xiaoyu-bot-plugin-bili-dynamic', 'xiaoyubot.bili-dynamic', oldDisabled.has('xiaoyubot.bili-dynamic')],
      ['xiaoyu-bot-plugin-hotnews', 'xiaoyubot.hotnews', oldDisabled.has('xiaoyubot.hotnews')],
      ['xiaoyu-bot-plugin-miyou', 'xiaoyubot.miyou', oldDisabled.has('xiaoyubot.miyou') && oldDisabled.has('xiaoyubot.gallery')],
    ];
    const officialIds = new Set(['xiaoyubot.menu', 'xiaoyubot.gallery', 'xiaoyubot.hotnews', 'xiaoyubot.miyou', 'xiaoyubot.bili-dynamic']);
    // 0.6.0 及以前：已安装的官方插件自动搬到插件市场目录，保留原来的启用/停用状态。
    const keep = new Set((config.plugins.disabled || []).filter((id) => !officialIds.has(id)));
    for (const [, id, disabled] of plan) if (disabled) keep.add(id);
    config.plugins.disabled = [...keep];
    const installedPackages = new Set(market.installedItems().filter((x) => x.source === 'market').map((x) => x.packageName));
    let migratedAll = true;
    for (const [pkg, id, disabled] of plan) {
      if (installedPackages.has(pkg)) continue;
      try {
        await market.install(pkg, { confirm: true, reload: false, keepDisabled: disabled });
      } catch (err) {
        migratedAll = false;
        log.warn(`旧版官方插件自动迁移失败（${pkg}），下次启动会重试：`, err.message);
        break;
      }
    }
    if (migratedAll) {
      config.plugins.disabled = [...keep];
      config.plugins.marketMigrated = true;
      try { saveConfig(resolvedConfigPath, config); } catch (err) { log.warn('保存插件迁移标记失败:', err.message); }
    }
  } else if (config.plugins.marketMigrated !== true) {
    config.plugins.marketMigrated = true;
    try { saveConfig(resolvedConfigPath, config); } catch (err) { log.warn('保存插件迁移标记失败:', err.message); }
  }
  await manager.loadAll();
  await adapter.start();
  if (autoCommonPack && process.env.NODE_TEST_CONTEXT === undefined && env.XIAOYU_DISABLE_AUTO_ASSETS !== '1') {
    try { gameAssets.ensureCommon(); } catch (err) { log.debug('公共底座素材自动下载跳过:', err.message); }
  }

  const napcat = createNapcatManager({
    dataDir: resolvedDataDir,
    logger: typeof log.child === 'function' ? log.child('napcat') : log,
    onLoggedIn: () => autoSwitchToNapcat(),
    ...(platform ? { platform } : {}),
    ...(arch ? { arch } : {}),
  });

  function isOwner(message) {
    if (!message?.userId) return false;
    return (config.access.ownerUsers || []).map(normalizeAccessId).includes(normalizeAccessId(message.userId));
  }

  async function handleAssetPacksChanged() {
    if (!manager) return;
    gameAssets.applyRoots();
    // 0.7.0 起官方插件由用户自行安装，本体不再根据素材包自动启停某个插件。
    await manager.reloadPlugins([...GAME_PLUGIN_IDS]);
  }

  function isAllowed(message) {
    if (message.platform === 'mock') return true;
    if (config.access.allowAll) return true;
    // 主人 QQ 的私聊始终放行，方便不额外占白名单也能管理人指令；群聊仍按 allowedGroups。
    if (!message.groupId && isOwner(message)) return true;
    const users = new Set((config.access.allowedUsers || []).map(normalizeAccessId));
    const groups = new Set((config.access.allowedGroups || []).map(normalizeAccessId));
    if (message.groupId) return groups.has(normalizeAccessId(message.groupId));
    return config.access.allowPrivate !== false && users.has(normalizeAccessId(message.userId));
  }

  function isAllowedEvent(event) {
    if (event?.platform === 'mock') return true;
    if (!event?.groupId) return false;
    if (config.access.allowAll) return true;
    const groups = new Set((config.access.allowedGroups || []).map(normalizeAccessId));
    return groups.has(normalizeAccessId(event.groupId));
  }

  function parseAdapterPayload(body) {
    const mode = body.mode === undefined ? config.adapter.type : String(body.mode);
    if (mode !== 'mock' && mode !== 'onebot' && mode !== 'official') {
      throw badRequest('mode 只能是 mock、onebot 或 official');
    }
    const wsInput = body.wsUrl !== undefined ? String(body.wsUrl ?? '').trim() : String(config.adapter.wsUrl || '').trim();
    let wsUrl = '';
    if (mode === 'onebot') wsUrl = validateWsUrl(wsInput);
    else if (mode === 'official') wsUrl = String(config.adapter.wsUrl || '').trim();
    else if (wsInput) wsUrl = validateWsUrl(wsInput);
    const typedToken = typeof body.accessToken === 'string' ? body.accessToken.trim() : '';
    const clearToken = body.clearAccessToken === true;
    if (typedToken && clearToken) throw badRequest('访问 token 和「清除已保存的 token」不能同时设置');
    if (typedToken.length > 512) throw badRequest('访问 token 太长了（最多 512 个字符）');
    const typedAppId = body.appId !== undefined ? String(body.appId ?? '').trim() : String(config.adapter.appId || '').trim();
    const typedAppSecret = typeof body.appSecret === 'string' ? body.appSecret.trim() : '';
    if (typedAppId.length > 64) throw badRequest('AppID 太长了（最多 64 个字符）');
    if (typedAppSecret.length > 256) throw badRequest('AppSecret 太长了（最多 256 个字符）');
    const saveCredentials = mode === 'official';
    let appId = String(config.adapter.appId || '').trim();
    let appSecret = String(config.adapter.appSecret || '').trim();
    if (saveCredentials) {
      if (!typedAppId) throw badRequest('官方机器人需要填写 AppID');
      if (typedAppId !== appId && !typedAppSecret) throw badRequest('更换 AppID 时需要同时重新填写 AppSecret');
      appId = typedAppId;
      appSecret = typedAppSecret || appSecret;
      if (!appSecret) throw badRequest('官方机器人需要填写 AppSecret');
    }
    const accessIn = body.access && typeof body.access === 'object' && !Array.isArray(body.access) ? body.access : {};
    const allowedUsers = parseIdList(accessIn.allowedUsers, '允许私聊的 QQ 号', 'QQ 号');
    const allowedGroups = parseIdList(accessIn.allowedGroups, '允许的群号', '群号');
    const ownerUsers = accessIn.ownerUsers === undefined
      ? [...(config.access.ownerUsers || [])].map(String)
      : parseIdList(accessIn.ownerUsers, '主人 QQ 号', 'QQ 号');
    // 留空表示保持已保存的 token；勾选「清除」才清空。
    const accessToken = clearToken ? '' : (typedToken || String(config.adapter.accessToken || ''));
    return {
      mode,
      wsUrl,
      accessToken,
      appId,
      appSecret,
      saveCredentials,
      access: {
        allowAll: typeof accessIn.allowAll === 'boolean' ? accessIn.allowAll : Boolean(config.access.allowAll),
        allowPrivate: typeof accessIn.allowPrivate === 'boolean' ? accessIn.allowPrivate : config.access.allowPrivate !== false,
        allowedUsers,
        allowedGroups,
        ownerUsers,
      },
    };
  }

  async function applyAdapterConfig(parsed) {
    const nextAdapterConfig = {
      ...config.adapter,
      type: parsed.mode,
      wsUrl: parsed.wsUrl,
      accessToken: parsed.accessToken,
    };
    if (parsed.saveCredentials) {
      nextAdapterConfig.appId = parsed.appId;
      nextAdapterConfig.appSecret = parsed.appSecret;
    }
    let next;
    try {
      next = adapterFactory(nextAdapterConfig, adapterHooks);
    } catch (err) {
      return { ok: false, status: 400, error: err.message };
    }
    const previousAdapter = adapter;
    const previousAdapterConfig = JSON.parse(JSON.stringify(config.adapter));
    const previousAccess = JSON.parse(JSON.stringify(config.access));
    const credentialsFile = officialCredentialsFile(resolvedDataDir);
    let previousCredentialsRaw = null;
    if (parsed.saveCredentials) {
      try { previousCredentialsRaw = fs.readFileSync(credentialsFile); } catch {}
    }
    try {
      await previousAdapter.stop();
    } catch (err) {
      log.debug?.('停止旧适配器失败:', err.message);
    }
    adapter = next;
    manager.adapter = next;
    config.adapter.type = parsed.mode;
    config.adapter.wsUrl = parsed.wsUrl;
    config.adapter.accessToken = parsed.accessToken;
    if (parsed.saveCredentials) {
      config.adapter.appId = parsed.appId;
      config.adapter.appSecret = parsed.appSecret;
    }
    config.access = { ...config.access, ...parsed.access };
    let credentialsSaved = false;
    try {
      if (parsed.saveCredentials) {
        saveOfficialCredentials(resolvedDataDir, { appId: parsed.appId, appSecret: parsed.appSecret });
        credentialsSaved = true;
      }
      saveConfig(resolvedConfigPath, config, { adapterToken: config.adapter.accessToken });
    } catch (err) {
      if (credentialsSaved) {
        try {
          if (previousCredentialsRaw) fs.writeFileSync(credentialsFile, previousCredentialsRaw, { mode: 0o600 });
          else fs.rmSync(credentialsFile, { force: true });
        } catch (rollbackErr) {
          log.debug?.('回滚官方机器人凭据失败:', rollbackErr.message);
        }
      }
      adapter = previousAdapter;
      manager.adapter = previousAdapter;
      config.adapter = previousAdapterConfig;
      config.access = previousAccess;
      try { await previousAdapter.start(); } catch {}
      log.error('保存适配器配置失败:', err.stack || err);
      return { ok: false, status: 500, error: `保存配置失败：${err.message}` };
    }
    try {
      await next.start();
    } catch (err) {
      log.error('新适配器启动失败:', err.stack || err);
      return { ok: false, status: 500, error: `配置已保存，但新适配器启动失败：${err.message}` };
    }
    log.info(`适配器已切换：${parsed.mode}${parsed.mode === 'onebot' ? `（${maskWsUrl(parsed.wsUrl)}）` : parsed.mode === 'official' ? '（官方机器人）' : ''}`);
    return { ok: true };
  }

  async function autoSwitchToNapcat() {
    if (config.adapter.type === 'official') return { ok: true, skipped: true };
    const target = napcat.wsUrl;
    if (config.adapter.type === 'onebot' && config.adapter.wsUrl === target && !config.adapter.accessToken) {
      return { ok: true, already: true };
    }
    const result = await applyAdapterConfig({
      mode: 'onebot',
      wsUrl: target,
      accessToken: '',
      access: {
        allowAll: Boolean(config.access.allowAll),
        allowPrivate: config.access.allowPrivate !== false,
        allowedUsers: [...(config.access.allowedUsers || [])].map(String),
        allowedGroups: [...(config.access.allowedGroups || [])].map(String),
        ownerUsers: [...(config.access.ownerUsers || [])].map(String),
      },
    });
    return result.ok ? { ok: true } : { ok: false, error: result.error };
  }

  function ensureDaily() {
    const key = localDayKey();
    if (daily.date !== key) {
      daily.date = key;
      daily.received = 0;
      daily.denied = 0;
      daily.failed = 0;
    }
  }

  function healthSnapshot() {
    ensureDaily();
    const memory = process.memoryUsage();
    return {
      startedAt: new Date(startedAt).toISOString(),
      uptime: Math.round(process.uptime()),
      memory: { rss: memory.rss, heapUsed: memory.heapUsed, heapTotal: memory.heapTotal },
      node: process.version,
      messages: { date: daily.date, received: daily.received, denied: daily.denied, failed: daily.failed },
    };
  }

  async function handleIncoming(message) {
    ensureDaily();
    daily.received += 1;
    if (!isAllowed(message)) {
      daily.denied += 1;
      log.debug(`拒绝未授权消息: platform=${message.platform} user=${message.userId} group=${message.groupId}`);
      return { ok: true, denied: true };
    }
    const where = message.groupId ? `群 ${message.groupId}` : '私聊';
    messageLog.info(`${where} · QQ ${message.userId || '未知'}：${summarizeMessageText(message.text)}`);
    try {
      const result = await manager.dispatchIncoming(message);
      return { ok: true, ...result };
    } catch (err) {
      daily.failed += 1;
      throw err;
    }
  }

  async function handleIncomingEvent(event) {
    if (!isAllowedEvent(event)) {
      log.debug(`拒绝未授权事件: type=${event?.noticeType || event?.kind || '?'} group=${event?.groupId || '-'}`);
      return { ok: true, denied: true };
    }
    try {
      const result = await manager.dispatchEvent(event);
      return { ok: true, ...result };
    } catch (err) {
      log.error('处理入站事件失败:', err.stack || err);
      return { ok: false, error: err.message };
    }
  }

  function getSession(req) {
    const cookies = parseCookies(req.headers.cookie || '');
    const sid = cookies[SESSION_COOKIE];
    if (!sid) return null;
    const key = sessionStoreKey(sid);
    const exp = sessions.get(key);
    if (!exp) return null;
    if (exp < Date.now()) {
      sessions.delete(key);
      saveSessionsToDisk();
      return null;
    }
    sessions.set(key, Date.now() + SESSION_TTL_MS);
    return key;
  }

  function requireAuth(req, res) {
    if (!config.server.adminToken) {
      sendJson(res, 401, { ok: false, error: '请先登录', setupRequired: true, setupAllowed: isLocalSetupRequest(req) });
      return false;
    }
    if (getSession(req)) return true;
    sendJson(res, 401, { ok: false, error: '请先登录' });
    return false;
  }

  function issueSessionCookie() {
    const sid = crypto.randomBytes(24).toString('hex');
    sessions.set(sessionStoreKey(sid), Date.now() + SESSION_TTL_MS);
    saveSessionsToDisk();
    return `${SESSION_COOKIE}=${sid}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${Math.floor(SESSION_TTL_MS / 1000)}`;
  }

  function publicStats() {
    const plugins = manager.listPlugins().filter((p) => !p.hidden);
    const pages = manager.listPages().filter((p) => !p.hidden);
    return {
      pluginsTotal: plugins.length,
      pluginsEnabled: plugins.filter((p) => p.enabled).length,
      commands: manager.listCommands().length,
      pages: pages.length,
      jobs: scheduler.list().length,
    };
  }

  function apiState() {
    const status = typeof adapter?.status === 'function' ? adapter.status() : {};
    return {
      ok: true,
      version,
      brand: config.brand,
      auth: { tokenSource },
      theme: config.theme,
      command: { prefixes: config.command.prefixes, disabled: [...(config.command.disabled || [])] },
      features: config.features,
      update: {
        manifestUrl: config.update.manifestUrl,
        channel: config.update.channel,
        ...updateService.getStatus(),
      },
      access: {
        allowAll: Boolean(config.access.allowAll),
        allowPrivate: config.access.allowPrivate !== false,
        allowedUsers: [...(config.access.allowedUsers || [])].map(String),
        allowedGroups: [...(config.access.allowedGroups || [])].map(String),
        ownerUsers: [...(config.access.ownerUsers || [])].map(String),
      },
      adapter: {
        type: config.adapter.type,
        wsUrl: String(config.adapter.wsUrl || ''),
        hasAccessToken: Boolean(config.adapter.accessToken),
        appId: String(config.adapter.appId || ''),
        hasAppSecret: Boolean(config.adapter.appSecret),
        markdownSupport: config.adapter.markdownSupport === true,
      },
      connection: {
        state: status.state || (config.adapter.type === 'mock' ? 'mock' : 'idle'),
        connectedAt: status.connectedAt || null,
        lastConnectAt: status.lastConnectAt || null,
        lastDisconnectAt: status.lastDisconnectAt || null,
        lastMessageAt: status.lastMessageAt || null,
        lastError: status.lastError || '',
        reconnectAttempts: status.reconnectAttempts || 0,
      },
      health: healthSnapshot(),
      stats: publicStats(),
      plugins: manager.listPlugins(),
      commands: manager.listCommands(),
      pages: manager.listPages(),
      assetPacks: gameAssets.status(),
      cardArt: cardArtState(),
    };
  }

  function isLoopbackHost(hostname) {
    const h = String(hostname || '').trim().replace(/^\[|\]$/g, '').toLowerCase();
    if (!h) return false;
    return h === 'localhost' || h.endsWith('.localhost') || h === '::1' || h === '127.0.0.1' || h.startsWith('127.');
  }

  function lanConsoleUrls(port) {
    const found = [];
    const seen = new Set();
    let interfaces = {};
    try {
      interfaces = os.networkInterfaces();
    } catch {
      return found;
    }
    for (const [name, addresses] of Object.entries(interfaces)) {
      for (const info of addresses || []) {
        if (!info || info.internal) continue;
        if (info.family !== 'IPv4' && info.family !== 4) continue;
        const address = String(info.address || '');
        if (!address || address === '0.0.0.0' || address.startsWith('169.254.')) continue;
        if (seen.has(address)) continue;
        seen.add(address);
        found.push({ name, address, url: `http://${address}:${port}/console/` });
      }
    }
    const rank = (address) => (address.startsWith('192.168.') ? 0 : address.startsWith('10.') ? 1 : /^172\.(1[6-9]|2\d|3[0-1])\./.test(address) ? 2 : 3);
    found.sort((a, b) => rank(a.address) - rank(b.address) || a.address.localeCompare(b.address));
    return found;
  }

  function consoleAccessStatus() {
    const hostName = (server.listening ? boundHost : '') || config.server.host || '127.0.0.1';
    const lan = lanConsoleUrls(actualPort);
    return {
      ok: true,
      host: hostName,
      port: actualPort,
      mobileAccess: !isLoopbackHost(hostName),
      canToggle: !hostLockedBy,
      lockedBy: hostLockedBy || null,
      lanUrls: lan.map((item) => item.url),
      interfaces: lan,
    };
  }

  function listenOn(hostName, portNumber) {
    return new Promise((resolve, reject) => {
      const onError = (err) => {
        server.off('listening', onListening);
        reject(err);
      };
      const onListening = () => {
        server.off('error', onError);
        try {
          boundHost = String(server.address()?.address || '').replace(/^::ffff:/, '') || boundHost;
        } catch {}
        resolve();
      };
      server.once('error', onError);
      server.once('listening', onListening);
      try {
        server.listen(portNumber, hostName);
      } catch (err) {
        server.off('error', onError);
        server.off('listening', onListening);
        reject(err);
      }
    });
  }

  function closeListener() {
    return new Promise((resolve) => {
      if (!server.listening) return resolve();
      let settled = false;
      const finish = () => {
        if (settled) return;
        settled = true;
        boundHost = '';
        clearTimeout(safety);
        resolve();
      };
      const safety = setTimeout(finish, 2500);
      safety.unref?.();
      server.close(finish);
      try {
        server.closeAllConnections?.();
      } catch {}
    });
  }

  function scheduleHostRebind(nextHost, previousHost) {
    hostRebindQueue = hostRebindQueue.then(async () => {
      if (serverClosed) return;
      await closeListener();
      try {
        await listenOn(nextHost, actualPort);
        log.info(`控制台监听地址已切换为 ${nextHost}：http://${nextHost}:${actualPort}/console/`);
      } catch (err) {
        log.error(`监听地址切换失败（${nextHost}）：${err.message}`);
        config.server.host = previousHost;
        try { saveConfig(resolvedConfigPath, config); } catch {}
        try {
          await listenOn(previousHost, actualPort);
        } catch (restoreErr) {
          log.error(`恢复原监听地址失败（${previousHost}）：${restoreErr.message}`);
        }
      }
    }).catch((err) => {
      log.error('监听地址切换异常:', err.message);
    });
    return hostRebindQueue;
  }

  async function handle(req, res) {
    const url = new URL(req.url, 'http://localhost');
    let pathname;
    try {
      pathname = decodeURIComponent(url.pathname);
    } catch {
      return sendJson(res, 400, { ok: false, error: 'URL 编码无效' });
    }
    const method = req.method.toUpperCase();

    if (pathname === '/healthz' && method === 'GET') {
      return sendJson(res, 200, {
        ok: true,
        name: 'xiaoyu-bot',
        version,
        adapter: config.adapter.type,
        uptime: Math.round(process.uptime()),
      });
    }

    if (pathname === '/console' && method === 'GET') return send(res, 302, '', { Location: '/console/' });
    if (pathname === '/console/' && method === 'GET') return serveFile(res, path.join(WEB_DIR, 'console.html'));
    if (pathname === '/console/console.css' && method === 'GET') return serveFile(res, path.join(WEB_DIR, 'console.css'));
    if (pathname === '/console/console.js' && method === 'GET') return serveFile(res, path.join(WEB_DIR, 'console.js'));
    if (pathname === '/console/hero-bg.jpg' && method === 'GET') return serveFile(res, path.join(WEB_DIR, 'hero-bg.jpg'));
    if (pathname === '/console/uqr.mjs' && method === 'GET') return serveFile(res, path.join(WEB_DIR, 'uqr.mjs'));
    if (pathname === '/console/manifest.webmanifest' && method === 'GET') return serveFile(res, path.join(WEB_DIR, 'manifest.webmanifest'), { cache: true });
    if (pathname === '/console/sw.js' && method === 'GET') return serveFile(res, path.join(WEB_DIR, 'sw.js'));
    if (pathname.startsWith('/console/icons/') && !pathname.startsWith('/console/icons/fanfan/') && method === 'GET') {
      const iconName = pathname.slice('/console/icons/'.length);
      if (!['icon-192.png', 'icon-512.png', 'apple-touch-icon.png', 'avatar.jpg'].includes(iconName)) return send(res, 404, 'Not found');
      return serveFile(res, path.join(WEB_DIR, 'icons', iconName), { cache: true });
    }
    if (pathname.startsWith('/console/icons/fanfan/') && method === 'GET') {
      const iconName = pathname.slice('/console/icons/fanfan/'.length);
      if (!/^[a-z0-9-]+\.svg$/.test(iconName)) return send(res, 404, 'Not found');
      return serveFile(res, path.join(WEB_DIR, 'icons', 'fanfan', iconName), { cache: true });
    }

    if (pathname.startsWith('/api/')) {
      if (pathname === '/api/setup' && method === 'POST') {
        if (config.server.adminToken) {
          return sendJson(res, 409, { ok: false, error: '管理员口令已经设置，请直接登录' });
        }
        if (!isLocalSetupRequest(req)) {
          return sendJson(res, 403, { ok: false, error: '首次设置口令仅允许在本机或局域网进行；也可以用 XIAOYU_BOT_ADMIN_TOKEN 设置初始口令后重启' });
        }
        const body = await readBody(req, 64 * 1024);
        if (config.server.adminToken) {
          return sendJson(res, 409, { ok: false, error: '管理员口令已经设置，请直接登录' });
        }
        const newToken = String(body.token ?? '');
        if (newToken.length < 8 || newToken.length > 256) {
          return sendJson(res, 400, { ok: false, error: '口令长度需为 8 到 256 个字符' });
        }
        if (newToken !== newToken.trim()) {
          return sendJson(res, 400, { ok: false, error: '口令不能以空格开头或结尾' });
        }
        const tmp = `${adminTokenFile}.tmp-${process.pid}`;
        fs.writeFileSync(tmp, newToken + '\n', { mode: 0o600 });
        fs.renameSync(tmp, adminTokenFile);
        try { fs.chmodSync(adminTokenFile, 0o600); } catch {}
        config.server.adminToken = newToken;
        tokenSource = 'file';
        sessions.clear();
        log.info('已通过控制台完成首次管理员口令设置');
        return sendJson(res, 200, { ok: true }, { 'Set-Cookie': issueSessionCookie() });
      }
      if (pathname === '/api/login' && method === 'POST') {
        if (!config.server.adminToken) {
          return sendJson(res, 409, { ok: false, error: '还没有设置管理员口令，请先在控制台完成首次设置', setupRequired: true, setupAllowed: isLocalSetupRequest(req) });
        }
        const body = await readBody(req);
        if (!safeEqual(body.token, config.server.adminToken)) {
          await new Promise((r) => setTimeout(r, 120));
          return sendJson(res, 401, { ok: false, error: '口令不对' });
        }
        return sendJson(res, 200, { ok: true }, { 'Set-Cookie': issueSessionCookie() });
      }
      if (pathname === '/api/logout' && method === 'POST') {
        const cookies = parseCookies(req.headers.cookie || '');
        if (cookies[SESSION_COOKIE]) {
          sessions.delete(sessionStoreKey(cookies[SESSION_COOKIE]));
          saveSessionsToDisk();
        }
        return sendJson(res, 200, { ok: true }, { 'Set-Cookie': `${SESSION_COOKIE}=; Path=/; Max-Age=0` });
      }
      if (!requireAuth(req, res)) return;

      if (pathname === '/api/meta' && method === 'GET') {
        return sendJson(res, 200, {
          ok: true,
          name: 'xiaoyu-bot',
          version,
          consoleApi: 1,
          capabilities: {
            sseEvents: true,
            tasks: true,
            marketAsync: true,
            marketProgress: true,
            marketMetadata: true,
            marketIndex: true,
            marketTiers: true,
            marketGithub: true,
            pluginConfig: true,
            jobsList: true,
            jobsTrigger: true,
            systemInfo: true,
            backupRestore: true,
            backupDownload: true,
            supervisorRestart: canAutoRestart,
            consoleAccess: true,
          },
          endpoints: {
            events: '/api/events',
            tasks: '/api/tasks',
            market: '/api/market',
            jobs: '/api/jobs',
            system: '/api/system',
            backups: '/api/backups',
            consoleAccess: '/api/console/access',
          },
        });
      }
      if (pathname === '/api/console/access' && method === 'GET') {
        return sendJson(res, 200, consoleAccessStatus());
      }
      if (pathname === '/api/console/access' && method === 'POST') {
        if (!isSameOriginRequest(req)) return sendJson(res, 403, { ok: false, error: '请求来源不合法' });
        const body = await readBody(req);
        if (typeof body?.enabled !== 'boolean') {
          return sendJson(res, 400, { ok: false, error: 'enabled 必须是布尔值' });
        }
        if (hostLockedBy) {
          return sendJson(res, 409, {
            ok: false,
            error: '监听地址由启动参数或环境变量固定，请修改 XIAOYU_BOT_HOST / 启动参数后再试',
          });
        }
        const nextHost = body.enabled ? '0.0.0.0' : '127.0.0.1';
        const previousHost = config.server.host || '127.0.0.1';
        if (nextHost === previousHost) {
          return sendJson(res, 200, consoleAccessStatus());
        }
        config.server.host = nextHost;
        try {
          saveConfig(resolvedConfigPath, config);
        } catch (err) {
          config.server.host = previousHost;
          return sendJson(res, 500, { ok: false, error: `保存监听设置失败：${err.message}` });
        }
        const status = consoleAccessStatus();
        res.once('finish', () => {
          const timer = setTimeout(() => {
            void scheduleHostRebind(nextHost, previousHost);
          }, 30);
          timer.unref?.();
        });
        return sendJson(res, 200, { ...status, previousHost, targetHost: nextHost, rebinding: true });
      }
      if (pathname === '/api/events' && method === 'GET') {
        eventHub.attach(req, res);
        eventHub.send('ready', { ok: true, version, time: new Date().toISOString() });
        return;
      }
      if (pathname === '/api/system' && method === 'GET') {
        const snapshot = await systemInfo.snapshot({ refresh: url.searchParams.get('refresh') === '1' });
        const plugins = manager.listPlugins();
        return sendJson(res, 200, {
          ...snapshot,
          plugins: { total: plugins.length, enabled: plugins.filter((p) => p.enabled).length },
          commands: manager.listCommands().length,
          jobs: scheduler.list().length,
          tasks: taskCenter.list({ limit: 1 }).total,
          events: eventHub.size,
          update: updateService.getStatus(),
        });
      }
      if (pathname === '/api/tasks' && method === 'GET') {
        return sendJson(res, 200, { ok: true, ...taskCenter.list({ limit: url.searchParams.get('limit') }) });
      }
      const taskMatch = pathname.match(/^\/api\/tasks\/([^/]+)$/);
      if (taskMatch && method === 'GET') {
        const task = taskCenter.get(decodeURIComponent(taskMatch[1]));
        if (!task) return sendJson(res, 404, { ok: false, error: '任务不存在' });
        return sendJson(res, 200, { ok: true, task });
      }
      if (pathname === '/api/jobs' && method === 'GET') {
        return sendJson(res, 200, { ok: true, jobs: scheduler.list() });
      }
      const jobTrigger = pathname.match(/^\/api\/jobs\/(.+)\/trigger$/);
      if (jobTrigger && method === 'POST') {
        if (!isSameOriginRequest(req)) return sendJson(res, 403, { ok: false, error: '请求来源不合法' });
        try {
          const { job, completed } = scheduler.trigger(decodeURIComponent(jobTrigger[1]));
          Promise.resolve(completed).catch((err) => log.warn('手动触发 job 失败:', err.message));
          return sendJson(res, 202, { ok: true, job });
        } catch (err) {
          return sendJson(res, err.statusCode || 400, { ok: false, error: err.message });
        }
      }
      if (pathname === '/api/state' && method === 'GET') return sendJson(res, 200, apiState());
      if (pathname === '/api/logs' && method === 'GET') {
        return sendJson(res, 200, {
          ok: true,
          ...logBuffer.list({
            since: url.searchParams.get('since'),
            level: url.searchParams.get('level') || '',
            source: url.searchParams.get('source') || '',
            limit: url.searchParams.get('limit'),
          }),
          retentionDays: LOG_RETENTION_DAYS,
        });
      }
      if (pathname === '/api/plugins' && method === 'GET') return sendJson(res, 200, { ok: true, plugins: manager.listPlugins() });
      if (pathname === '/api/pages' && method === 'GET') return sendJson(res, 200, { ok: true, pages: manager.listPages() });
      if (pathname === '/api/market' && method === 'GET') {
        try {
          const result = await market.list({ refresh: url.searchParams.get('refresh') === '1' });
          return sendJson(res, 200, { ok: true, ...result });
        } catch (err) {
          return sendJson(res, err.statusCode || 502, { ok: false, error: err.message });
        }
      }
      if (pathname === '/api/market/install' && method === 'POST') {
        try {
          const body = await readBody(req);
          const name = String(body?.name || '').trim();
          if (!name) return sendJson(res, 400, { ok: false, error: '缺少插件包名 name' });
          const options = { confirm: body?.confirm === true };
          if (body?.async === true) {
            const task = taskCenter.create({
              type: 'market-install',
              title: `安装插件 ${name}`,
              queue: 'maintenance',
              run: ({ progress }) => market.install(name, { ...options, onProgress: (p, m) => progress(p, m) }),
            });
            return sendJson(res, 202, { ok: true, task });
          }
          const result = await market.install(name, options);
          return sendJson(res, 200, { ok: true, ...result });
        } catch (err) {
          return sendJson(res, err.statusCode || 400, { ok: false, error: err.message });
        }
      }
      if (pathname === '/api/market/update' && method === 'POST') {
        try {
          const body = await readBody(req);
          const id = String(body?.id || '').trim();
          if (!id) return sendJson(res, 400, { ok: false, error: '缺少插件 id' });
          if (body?.async === true) {
            const task = taskCenter.create({
              type: 'market-update',
              title: `更新插件 ${id}`,
              queue: 'maintenance',
              run: ({ progress }) => market.update(id, { onProgress: (p, m) => progress(p, m) }),
            });
            return sendJson(res, 202, { ok: true, task });
          }
          const result = await market.update(id);
          return sendJson(res, 200, { ok: true, ...result });
        } catch (err) {
          return sendJson(res, err.statusCode || 400, { ok: false, error: err.message });
        }
      }
      if (pathname === '/api/market/uninstall' && method === 'POST') {
        try {
          const body = await readBody(req);
          const id = String(body?.id || '').trim();
          if (!id) return sendJson(res, 400, { ok: false, error: '缺少插件 id' });
          if (body?.async === true) {
            const task = taskCenter.create({
              type: 'market-uninstall',
              title: `卸载插件 ${id}`,
              queue: 'maintenance',
              run: ({ progress }) => market.uninstall(id, { onProgress: (p, m) => progress(p, m) }),
            });
            return sendJson(res, 202, { ok: true, task });
          }
          const result = await market.uninstall(id);
          return sendJson(res, 200, { ok: true, ...result });
        } catch (err) {
          return sendJson(res, err.statusCode || 400, { ok: false, error: err.message });
        }
      }

      if (pathname === '/api/card-art' && method === 'GET') return sendJson(res, 200, { ok: true, cardArt: cardArtState() });
      if (pathname === '/api/card-art/config' && method === 'POST') {
        try {
          const body = await readBody(req, 64 * 1024);
          config.cardArt = parseCardArtSettings(body);
          saveConfig(resolvedConfigPath, config);
          return sendJson(res, 200, { ok: true, cardArt: cardArtState() });
        } catch (err) {
          return sendJson(res, err.statusCode || 400, { ok: false, error: err.message });
        }
      }
      if (pathname === '/api/card-art/upload' && method === 'POST') {
        try {
          const body = await readBody(req, CARD_ART_BODY_LIMIT);
          const uploaded = saveCustomCardArt({ name: body.name, dataUrl: body.dataUrl });
          return sendJson(res, 200, { ok: true, uploaded, cardArt: cardArtState() });
        } catch (err) {
          return sendJson(res, err.statusCode || 400, { ok: false, error: err.message });
        }
      }
      if (pathname === '/api/card-art/remove' && method === 'POST') {
        try {
          const body = await readBody(req);
          const rawId = typeof body?.id === 'string' ? body.id.trim() : '';
          const removed = rawId.startsWith('builtin:') ? removeBuiltinCardArt(rawId) : removeCustomCardArt(rawId);
          let configChanged = false;
          if (config.cardArt.selectedId === removed.id) {
            config.cardArt.selectedId = '';
            if (config.cardArt.mode === 'fixed') config.cardArt.mode = 'random';
            configChanged = true;
          }
          if (removed.kind === 'builtin' && Array.isArray(config.cardArt.disabledBuiltin)) {
            const next = config.cardArt.disabledBuiltin.filter((name) => name !== removed.name);
            if (next.length !== config.cardArt.disabledBuiltin.length) {
              config.cardArt.disabledBuiltin = next;
              configChanged = true;
            }
          }
          if (configChanged) saveConfig(resolvedConfigPath, config);
          return sendJson(res, 200, { ok: true, removed, cardArt: cardArtState() });
        } catch (err) {
          return sendJson(res, err.statusCode || 400, { ok: false, error: err.message });
        }
      }
      if (pathname === '/api/card-art/restore' && method === 'POST') {
        try {
          const body = await readBody(req);
          const restored = restoreBuiltinCardArt(body?.id);
          return sendJson(res, 200, { ok: true, restored, cardArt: cardArtState() });
        } catch (err) {
          return sendJson(res, err.statusCode || 400, { ok: false, error: err.message });
        }
      }
      if (pathname.startsWith('/api/card-art/image/') && method === 'GET') {
        const rest = pathname.slice('/api/card-art/image/'.length);
        const idx = rest.indexOf('/');
        if (idx < 1) return send(res, 404, 'Not found');
        const file = getCardArtFile(rest.slice(0, idx), rest.slice(idx + 1));
        if (!file) return send(res, 404, 'Not found');
        return serveFile(res, file.filePath, { cache: true });
      }
      if (pathname === '/api/asset-packs' && method === 'GET') return sendJson(res, 200, { ok: true, ...gameAssets.status() });

      const packAction = pathname.match(/^\/api\/asset-packs\/([^/]+)\/(install|remove)$/);
      if (packAction && method === 'POST') {
        const [, packId, action] = packAction;
        try {
          if (action === 'install') {
            const result = gameAssets.startInstall(packId);
            return sendJson(res, 200, { ok: true, ...result, assetPacks: gameAssets.status() });
          }
          const result = await gameAssets.remove(packId);
          return sendJson(res, 200, { ok: true, ...result, assetPacks: gameAssets.status() });
        } catch (err) {
          return sendJson(res, err.statusCode || 400, { ok: false, error: err.message });
        }
      }

      if (pathname === '/api/adapter/test' && method === 'POST') {
        const body = await readBody(req);
        let parsed;
        try {
          parsed = parseAdapterPayload({ ...body, mode: 'onebot' });
        } catch (err) {
          return sendJson(res, err.statusCode || 400, { ok: false, error: err.message });
        }
        const tested = await probeOneBot({
          wsUrl: parsed.wsUrl,
          accessToken: parsed.accessToken,
          timeoutMs: 5000,
        });
        return sendJson(res, 200, { ok: true, tested });
      }

      if (pathname === '/api/adapter/config' && method === 'POST') {
        const body = await readBody(req);
        let parsed;
        try {
          parsed = parseAdapterPayload(body);
        } catch (err) {
          return sendJson(res, err.statusCode || 400, { ok: false, error: err.message });
        }
        const result = await applyAdapterConfig(parsed);
        if (!result.ok) return sendJson(res, result.status || 500, { ok: false, error: result.error });
        return sendJson(res, 200, apiState());
      }

      if (pathname === '/api/napcat/status' && method === 'GET') {
        await napcat.poll();
        return sendJson(res, 200, { ok: true, ...napcat.status() });
      }
      if (pathname === '/api/napcat/install' && method === 'POST') {
        try {
          const result = napcat.startInstall();
          return sendJson(res, 202, { ok: true, ...result });
        } catch (err) {
          return sendJson(res, err.statusCode || 400, { ok: false, error: err.message });
        }
      }
      if (pathname === '/api/napcat/start' && method === 'POST') {
        try {
          const result = await napcat.start();
          return sendJson(res, 200, { ok: true, ...result });
        } catch (err) {
          return sendJson(res, err.statusCode || 400, { ok: false, error: err.message });
        }
      }
      if (pathname === '/api/napcat/stop' && method === 'POST') {
        try {
          const result = await napcat.stop();
          return sendJson(res, 200, { ok: true, ...result });
        } catch (err) {
          return sendJson(res, err.statusCode || 400, { ok: false, error: err.message });
        }
      }
      if (pathname === '/api/napcat/refresh-qr' && method === 'POST') {
        try {
          const result = await napcat.refreshQr();
          return sendJson(res, 200, { ok: true, ...result });
        } catch (err) {
          return sendJson(res, err.statusCode || 502, { ok: false, error: err.message });
        }
      }

      const toggle = pathname.match(/^\/api\/plugins\/([^/]+)\/toggle$/);
      if (toggle && method === 'POST') {
        const id = toggle[1];
        const body = await readBody(req);
        if (typeof body.enabled !== 'boolean') return sendJson(res, 400, { ok: false, error: 'enabled 必须是布尔值' });
        try {
          await manager.setEnabled(id, body.enabled);
          saveConfig(resolvedConfigPath, config);
          return sendJson(res, 200, { ok: true, plugin: manager.listPlugins().find((p) => p.id === id) });
        } catch (err) {
          return sendJson(res, 400, { ok: false, error: err.message });
        }
      }

      const pluginConfig = pathname.match(/^\/api\/plugins\/([^/]+)\/config$/);
      if (pluginConfig && (method === 'GET' || method === 'POST')) {
        const id = decodeURIComponent(pluginConfig[1]);
        try {
          if (method === 'GET') {
            const configData = manager.getPluginConfig(id);
            const defaults = manager.manifests.get(id)?.manifest?.configDefaults || {};
            return sendJson(res, 200, { ok: true, id, config: configData, defaults });
          }
          if (!isSameOriginRequest(req)) return sendJson(res, 403, { ok: false, error: '请求来源不合法' });
          const body = await readBody(req, 256 * 1024);
          if (!body?.config || typeof body.config !== 'object' || Array.isArray(body.config)) {
            return sendJson(res, 400, { ok: false, error: '请求体需要 config 对象' });
          }
          const saved = manager.setPluginConfig(id, body.config);
          const reload = body.reload !== false;
          if (reload) await manager.reloadPlugins([id]);
          return sendJson(res, 200, { ok: true, id, config: saved, reloaded: reload });
        } catch (err) {
          return sendJson(res, err.statusCode || 400, { ok: false, error: err.message });
        }
      }

      if (pathname === '/api/settings' && method === 'POST') {
        const body = await readBody(req);
        if (body.brand && typeof body.brand === 'object') {
          config.brand = { ...config.brand, ...validateBrand(body.brand) };
        }
        if (body.theme && typeof body.theme === 'object') {
          config.theme = sanitizeTheme({ ...config.theme, ...body.theme });
        }
        if (body.command && typeof body.command === 'object') {
          config.command.prefixes = sanitizePrefixes(body.command.prefixes);
        }
        if (body.features && typeof body.features === 'object') {
          if (typeof body.features.mockChat === 'boolean') config.features.mockChat = body.features.mockChat;
        }
        saveConfig(resolvedConfigPath, config);
        return sendJson(res, 200, apiState());
      }

      if (pathname === '/api/admin-token' && method === 'POST') {
        const body = await readBody(req);
        const currentToken = String(body.currentToken ?? '');
        const newToken = String(body.newToken ?? '');
        if (!safeEqual(currentToken, config.server.adminToken)) {
          await new Promise((r) => setTimeout(r, 120));
          return sendJson(res, 400, { ok: false, error: '当前口令不正确' });
        }
        if (newToken.length < 8 || newToken.length > 256) {
          return sendJson(res, 400, { ok: false, error: '新口令长度需为 8 到 256 个字符' });
        }
        if (safeEqual(newToken, currentToken)) {
          return sendJson(res, 400, { ok: false, error: '新口令不能和当前口令相同' });
        }
        const tmp = `${adminTokenFile}.tmp-${process.pid}`;
        fs.writeFileSync(tmp, newToken + '\n', { mode: 0o600 });
        fs.renameSync(tmp, adminTokenFile);
        try { fs.chmodSync(adminTokenFile, 0o600); } catch {}
        config.server.adminToken = newToken;
        tokenSource = 'file';
        const currentSid = parseCookies(req.headers.cookie || '')[SESSION_COOKIE];
        const currentKey = currentSid ? sessionStoreKey(currentSid) : null;
        for (const key of [...sessions.keys()]) {
          if (key !== currentKey) sessions.delete(key);
        }
        saveSessionsToDisk();
        log.info('管理员口令已修改');
        return sendJson(res, 200, { ok: true, changed: true });
      }

      if (pathname === '/api/dev/mock-message' && method === 'POST') {
        if (!config.features.mockChat || config.adapter.type !== 'mock') {
          return sendJson(res, 403, { ok: false, error: '模拟聊天仅在 mock 适配器和 mockChat 开启时可用' });
        }
        const body = await readBody(req);
        const text = String(body.text || '').trim();
        if (!text) return sendJson(res, 400, { ok: false, error: '内容不能为空' });
        const message = {
          platform: 'mock',
          kind: 'message',
          userId: String(body.userId || 'demo'),
          groupId: body.groupId ? String(body.groupId) : null,
          nickname: String(body.nickname || '演练用户'),
          messageId: `mock-${Date.now()}`,
          text,
        };
        const before = adapter.sent.length;
        const result = await handleIncoming(message);
        const replies = adapter.sent.slice(before);
        return sendJson(res, 200, { ok: true, result, replies });
      }

      if (pathname === '/api/update' && method === 'GET') {
        if (!config.update.manifestUrl) return sendJson(res, 200, { configured: false, currentVersion: version });
        try {
          const result = await checkForUpdate({ currentVersion: version, manifestUrl: config.update.manifestUrl });
          return sendJson(res, 200, { ok: true, ...result });
        } catch (err) {
          return sendJson(res, 200, { ok: false, configured: true, currentVersion: version, error: err.message });
        }
      }
      if (pathname === '/api/update/job' && method === 'GET') {
        return sendJson(res, 200, { ok: true, ...updateService.getStatus() });
      }
      if (pathname === '/api/update/apply' && method === 'POST') {
        if (!isSameOriginRequest(req)) return sendJson(res, 403, { ok: false, error: '请求来源不合法' });
        try {
          await readBody(req, 64 * 1024);
        } catch (err) {
          return sendJson(res, err.statusCode || 400, { ok: false, error: err.message });
        }
        try {
          const job = updateService.startUpdate();
          return sendJson(res, 202, { ok: true, job, ...updateService.getStatus() });
        } catch (err) {
          return sendJson(res, err.statusCode || 400, { ok: false, error: err.message });
        }
      }
      if (pathname === '/api/update/rollback' && method === 'POST') {
        if (!isSameOriginRequest(req)) return sendJson(res, 403, { ok: false, error: '请求来源不合法' });
        try {
          await readBody(req, 64 * 1024);
        } catch (err) {
          return sendJson(res, err.statusCode || 400, { ok: false, error: err.message });
        }
        try {
          const job = updateService.startRollback();
          return sendJson(res, 202, { ok: true, job, ...updateService.getStatus() });
        } catch (err) {
          return sendJson(res, err.statusCode || 400, { ok: false, error: err.message });
        }
      }

      if (pathname === '/api/backups' && method === 'GET') {
        return sendJson(res, 200, {
          ok: true,
          backups: listBackups(resolvedBackupsDir),
          limits: { maxUploadBytes: MAX_BACKUP_UPLOAD_BYTES },
          autoRestart: canAutoRestart,
        });
      }
      if (pathname === '/api/backups/create' && method === 'POST') {
        if (!isSameOriginRequest(req)) return sendJson(res, 403, { ok: false, error: '请求来源不合法' });
        if (updateService.getStatus().active) {
          return sendJson(res, 409, { ok: false, error: '有更新任务正在进行，请稍后再备份' });
        }
        try {
          const body = await readBody(req, 64 * 1024);
          const task = startBackupTask(body?.includeGameAssets !== false);
          return sendJson(res, 202, { ok: true, task });
        } catch (err) {
          return sendJson(res, err.statusCode || 400, { ok: false, error: err.message });
        }
      }
      if (pathname === '/api/backups/download' && method === 'GET') {
        try {
          const file = resolveBackupFile(resolvedBackupsDir, url.searchParams.get('name'));
          const stat = fs.statSync(file);
          res.writeHead(200, {
            'Content-Type': 'application/gzip',
            'Content-Length': stat.size,
            'Content-Disposition': `attachment; filename="${path.basename(file)}"`,
            'Cache-Control': 'no-store',
            'X-Content-Type-Options': 'nosniff',
          });
          fs.createReadStream(file).on('error', (err) => {
            log.warn('读取备份文件失败:', err.message);
            res.destroy();
          }).pipe(res);
          return;
        } catch (err) {
          return sendJson(res, err.statusCode || 400, { ok: false, error: err.message });
        }
      }
      if (pathname === '/api/backups/restore' && method === 'POST') {
        if (!isSameOriginRequest(req)) return sendJson(res, 403, { ok: false, error: '请求来源不合法' });
        if (updateService.getStatus().active) {
          return sendJson(res, 409, { ok: false, error: '有更新任务正在进行，请稍后恢复备份' });
        }
        const contentType = String(req.headers['content-type'] || '').toLowerCase();
        if (contentType.includes('application/json')) {
          try {
            const body = await readBody(req, 64 * 1024);
            const label = String(body?.name || '').trim();
            const archivePath = resolveBackupFile(resolvedBackupsDir, label);
            const task = startRestoreTask(archivePath, label);
            return sendJson(res, 202, { ok: true, task });
          } catch (err) {
            return sendJson(res, err.statusCode || 400, { ok: false, error: err.message });
          }
        }
        const uploadName = `upload-${Date.now().toString(36)}-${crypto.randomBytes(3).toString('hex')}.tar.gz`;
        fs.mkdirSync(resolvedBackupsDir, { recursive: true });
        const uploaded = path.join(resolvedBackupsDir, uploadName);
        try {
          const size = await writeUploadToFile(req, uploaded, MAX_BACKUP_UPLOAD_BYTES);
          if (!size) {
            try { fs.rmSync(uploaded, { force: true }); } catch {}
            return sendJson(res, 400, { ok: false, error: '上传文件为空' });
          }
          const task = startRestoreTask(uploaded, uploadName, uploaded);
          return sendJson(res, 202, { ok: true, task });
        } catch (err) {
          return sendJson(res, err.statusCode || 400, { ok: false, error: err.message });
        }
      }

      const pluginApi = pathname.match(/^\/api\/plugins\/([^/]+)(\/.*)$/);
      if (pluginApi) {
        const pluginId = pluginApi[1];
        const pluginPath = pluginApi[2];
        const plugin = manager.listPlugins().find((p) => p.id === pluginId);
        if (!plugin || !plugin.enabled) return sendJson(res, 404, { ok: false, error: '插件不存在或未启用' });
        const matched = manager.matchRoute(pluginId, method, pluginPath);
        if (!matched) return sendJson(res, 404, { ok: false, error: '插件路由不存在' });
        const body = method === 'GET' || method === 'HEAD' ? {} : await readBody(req);
        const result = await matched.route.handler({
          method,
          path: pluginPath,
          params: matched.params,
          query: Object.fromEntries(url.searchParams.entries()),
          body,
          headers: req.headers,
        });
        if (result && typeof result === 'object' && ('status' in result || 'headers' in result || 'body' in result || '__raw' in result)) {
          return send(res, result.status || 200, result.body, result.headers || {});
        }
        return sendJson(res, 200, result ?? { ok: true });
      }

      return sendJson(res, 404, { ok: false, error: '接口不存在' });
    }

    const pageMatch = pathname.match(/^\/p\/([^/]+)\/([^/]+)$/);
    if (pageMatch && method === 'GET') {
      if (!requireAuth(req, res)) return;
      const page = manager.getPage(pageMatch[1], pageMatch[2]);
      if (!page) return send(res, 404, '页面不存在');
      let html = page.html;
      const style = `<style>${themeCss(config.theme)}</style>`;
      html = html.includes('</head>') ? html.replace('</head>', `${style}</head>`) : `${style}${html}`;
      return send(res, 200, html, { 'Content-Type': 'text/html; charset=utf-8' });
    }

    if (pathname === '/' && method === 'GET') return send(res, 302, '', { Location: '/console/' });
    return send(res, 404, 'Not found');
  }

  const server = http.createServer((req, res) => {
    handle(req, res).catch((err) => {
      const status = err?.statusCode || 500;
      if (status >= 500) log.error('HTTP 处理失败:', err.stack || err);
      if (!res.headersSent) sendJson(res, status, { ok: false, error: status >= 500 ? '服务器内部错误' : err.message });
      else res.end();
    });
  });

  await listenOn(config.server.host, config.server.port);
  const address = server.address();
  actualPort = typeof address === 'object' && address ? address.port : config.server.port;
  log.info(`小鱼机器人已启动：http://${config.server.host}:${actualPort}/console/`);
  if (tokenSource === 'setup') log.info('还没有管理员口令：请打开控制台完成首次设置（仅本机或局域网允许）');

  return {
    config,
    configPath: resolvedConfigPath,
    dataDir: resolvedDataDir,
    version,
    manager,
    market,
    storage,
    scheduler,
    adapter,
    napcat,
    assetPacks: gameAssets,
    updateService,
    logBuffer,
    server,
    port: actualPort,
    adminToken: config.server.adminToken,
    handleIncoming,
    handleIncomingEvent,
    async close() {
      serverClosed = true;
      await hostRebindQueue.catch(() => {});
      await manager.shutdown();
      scheduler.stopAll();
      await adapter.stop();
      try { await napcat.close(); } catch {}
      try { eventHub.close(); } catch {}
      await closeListener();
    },
  };
}
