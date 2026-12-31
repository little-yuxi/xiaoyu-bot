import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const PROJECT_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

// 新装默认只启用基础指令菜单；轻量插件、米游小管家和四游戏素材包都在控制台/指令里按需开启或下载。
// 旧版本里米游社 / 日历 / 图鉴 / 攻略是四个独立插件；0.4.20 起合并为 official.miyou；0.5.0 起官方插件独立成 npm 包，ID 统一改为 xiaoyubot.*。
export const LEGACY_MIYOU_PLUGIN_IDS = [
  'official.calendar',
  'official.catalog',
  'official.guide',
  'official.miyoushe',
];

export const LEGACY_OFFICIAL_PLUGIN_IDS = {
  'official.menu': 'xiaoyubot.menu',
  'official.gallery': 'xiaoyubot.gallery',
  'official.hotnews': 'xiaoyubot.hotnews',
  'official.bili-dynamic': 'xiaoyubot.bili-dynamic',
  'official.miyou': 'xiaoyubot.miyou',
};

export const DEFAULT_DISABLED_PLUGINS = [
  'xiaoyubot.gallery',
  'xiaoyubot.hotnews',
  'xiaoyubot.miyou',
  'xiaoyubot.bili-dynamic',
];

export const DEFAULTS = {
  brand: {
    name: '小鱼机器人',
    englishName: 'XiaoyuBot',
    tagline: '可自托管、插件化的 QQ 群生活助理平台',
    footer: '本地优先 · 数据在你手里',
  },
  theme: {
    accent: '#5b9bff',
    accentSoft: '#eaf4ff',
    background: '#f3f9ff',
    surface: '#ffffff',
    text: '#1f2e52',
    muted: '#7383a6',
    radius: 24,
    font: "system-ui, -apple-system, 'PingFang SC', 'Noto Sans SC', sans-serif",
  },
  cardArt: {
    mode: 'random',
    selectedId: '',
    disabledBuiltin: [],
  },
  server: {
    host: '127.0.0.1',
    port: 8730,
    adminToken: '',
  },
  adapter: {
    type: 'mock',
    wsUrl: '',
    accessToken: '',
    appId: '',
    appSecret: '',
    markdownSupport: false,
  },
  access: {
    allowAll: false,
    allowPrivate: true,
    allowedUsers: [],
    allowedGroups: [],
    ownerUsers: [],
  },
  command: {
    prefixes: ['~', '/', '！', '!'],
    disabled: [],
  },
  plugins: {
    dir: 'plugins',
    disabled: [...DEFAULT_DISABLED_PLUGINS],
    config: {},
  },
  features: {
    mockChat: true,
  },
  update: {
    manifestUrl: 'https://github.com/little-yuxi/xiaoyu-bot/releases/latest/download/update.json',
    channel: 'stable',
  },
};

const isObject = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);

export function clone(value) {
  return JSON.parse(JSON.stringify(value));
}

export function deepMerge(base, patch) {
  if (!isObject(patch)) return isObject(base) ? clone(base) : clone(patch);
  const out = isObject(base) ? clone(base) : {};
  for (const [key, value] of Object.entries(patch)) {
    if (key === '__proto__' || key === 'constructor' || key === 'prototype') continue;
    if (isObject(value) && isObject(out[key])) out[key] = deepMerge(out[key], value);
    else if (value !== undefined) out[key] = clone(value);
  }
  return out;
}

// 把旧四插件的启用状态 / 插件配置迁到 official.miyou。
// - 四插件都被禁用 => official.miyou 也禁用；只要任意一个启用过 => official.miyou 启用。
// - plugins.config['official.miyoushe'] 改名为 plugins.config['official.miyou']。
export function migrateMergedMiyouConfig(cfg) {
  const plugins = cfg?.plugins;
  if (!isObject(plugins)) return cfg;
  if (Array.isArray(plugins.disabled)) {
    const list = plugins.disabled;
    const hadLegacy = LEGACY_MIYOU_PLUGIN_IDS.some((id) => list.includes(id));
    if (hadLegacy) {
      const anyEnabled = LEGACY_MIYOU_PLUGIN_IDS.some((id) => !list.includes(id));
      const next = list.filter((id) => !LEGACY_MIYOU_PLUGIN_IDS.includes(id));
      if (!anyEnabled && !next.includes('official.miyou')) next.push('official.miyou');
      plugins.disabled = [...new Set(next)];
    }
  }
  if (isObject(plugins.config) && plugins.config['official.miyoushe'] !== undefined) {
    if (plugins.config['official.miyou'] === undefined) {
      plugins.config['official.miyou'] = plugins.config['official.miyoushe'];
    }
    delete plugins.config['official.miyoushe'];
  }
  return cfg;
}

// 0.5.0：官方插件从主仓拆到独立 npm 包，插件 ID 去掉 official. 前缀。
export function migrateLegacyPluginIds(cfg) {
  const plugins = cfg?.plugins;
  if (!isObject(plugins)) return cfg;
  if (Array.isArray(plugins.disabled)) {
    const next = [];
    for (const id of plugins.disabled) {
      const mapped = LEGACY_OFFICIAL_PLUGIN_IDS[id] || id;
      if (!next.includes(mapped)) next.push(mapped);
    }
    plugins.disabled = next;
  }
  if (isObject(plugins.config)) {
    for (const [oldId, newId] of Object.entries(LEGACY_OFFICIAL_PLUGIN_IDS)) {
      if (plugins.config[oldId] === undefined) continue;
      if (plugins.config[newId] === undefined) plugins.config[newId] = plugins.config[oldId];
      delete plugins.config[oldId];
    }
  }
  return cfg;
}

export function defaultConfigPath(env = process.env) {
  return env.XIAOYU_BOT_CONFIG || env.MIYOUCABIN_CONFIG || env.YUCABIN_CONFIG || path.join(PROJECT_ROOT, 'config.json');
}

export function loadConfig({ configPath = defaultConfigPath(), env = process.env } = {}) {
  let fileConfig = {};
  if (fs.existsSync(configPath)) {
    try {
      fileConfig = JSON.parse(fs.readFileSync(configPath, 'utf8'));
    } catch (err) {
      throw new Error(`配置文件解析失败：${configPath}: ${err.message}`);
    }
  }
  const cfg = deepMerge(DEFAULTS, fileConfig);
  migrateMergedMiyouConfig(cfg);
  migrateLegacyPluginIds(cfg);
  const pick = (key) => env[`XIAOYU_BOT_${key}`] || env[`MIYOUCABIN_${key}`] || env[`YUCABIN_${key}`];
  if (pick('HOST')) cfg.server.host = pick('HOST');
  if (pick('PORT')) cfg.server.port = Number(pick('PORT'));
  if (pick('ADMIN_TOKEN')) cfg.server.adminToken = pick('ADMIN_TOKEN');
  if (pick('UPDATE_URL')) cfg.update.manifestUrl = pick('UPDATE_URL');
  if (pick('ADAPTER')) cfg.adapter.type = pick('ADAPTER');
  if (pick('APP_ID')) cfg.adapter.appId = String(pick('APP_ID')).trim();
  if (pick('APP_SECRET')) cfg.adapter.appSecret = String(pick('APP_SECRET')).trim();
  cfg.adapter.markdownSupport = cfg.adapter.markdownSupport === true;
  cfg.theme = sanitizeTheme(cfg.theme);
  cfg.cardArt = sanitizeCardArt(cfg.cardArt);
  cfg.server.port = Number.isInteger(cfg.server.port) && cfg.server.port >= 0 ? cfg.server.port : 8730;
  cfg.command.prefixes = sanitizePrefixes(cfg.command.prefixes);
  cfg.command.disabled = sanitizeCommandNames(cfg.command.disabled);
  cfg.access.ownerUsers = sanitizeOwnerUsers(cfg.access.ownerUsers);
  if (!Array.isArray(cfg.plugins.disabled)) cfg.plugins.disabled = [];
  return cfg;
}

export function configForDisk(config) {
  const out = clone(config);
  // 令牌只从环境变量或 data/admin-token 读取，不写进可提交的配置。
  out.server.adminToken = '';
  out.adapter.accessToken = '';
  out.adapter.appSecret = '';
  return out;
}

export function saveConfig(configPath, config, { adapterToken } = {}) {
  const dir = path.dirname(configPath);
  fs.mkdirSync(dir, { recursive: true });
  const tmp = `${configPath}.tmp-${process.pid}`;
  const out = configForDisk(config);
  // 读取磁盘上已有的适配器令牌，避免控制台保存普通设置时把它抹掉。
  // 传入 adapterToken（可为空字符串）时按给定值写入，用于「QQ 接入」页保存或清除令牌。
  let previous = null;
  try {
    previous = JSON.parse(fs.readFileSync(configPath, 'utf8'));
  } catch {}
  if (typeof adapterToken === 'string') out.adapter.accessToken = adapterToken;
  else if (typeof previous?.adapter?.accessToken === 'string' && previous.adapter.accessToken) {
    out.adapter.accessToken = previous.adapter.accessToken;
  }
  fs.writeFileSync(tmp, JSON.stringify(out, null, 2) + '\n', { mode: 0o600 });
  fs.renameSync(tmp, configPath);
}

// 官方机器人凭据单独落盘，不写进 config.json（避免被顺手提交、备份或截图带出）。
// 控制台保存的凭据优先于环境变量；环境变量可作首次启动的初始值。
export function officialCredentialsFile(dataDir) {
  return path.join(dataDir, 'official-credentials.json');
}

export function loadOfficialCredentials(dataDir) {
  if (!dataDir) return null;
  try {
    const data = JSON.parse(fs.readFileSync(officialCredentialsFile(dataDir), 'utf8'));
    if (!data || typeof data !== 'object' || Array.isArray(data)) return null;
    const appId = typeof data.appId === 'string' ? data.appId.trim() : '';
    const appSecret = typeof data.appSecret === 'string' ? data.appSecret.trim() : '';
    if (!appId && !appSecret) return null;
    return { appId, appSecret };
  } catch {
    return null;
  }
}

export function saveOfficialCredentials(dataDir, { appId = '', appSecret = '' } = {}) {
  const file = officialCredentialsFile(dataDir);
  fs.mkdirSync(dataDir, { recursive: true });
  const tmp = `${file}.tmp-${process.pid}`;
  const out = {
    appId: String(appId ?? '').trim(),
    appSecret: String(appSecret ?? '').trim(),
  };
  fs.writeFileSync(tmp, JSON.stringify(out, null, 2) + '\n', { mode: 0o600 });
  try { fs.chmodSync(tmp, 0o600); } catch {}
  fs.renameSync(tmp, file);
  try { fs.chmodSync(file, 0o600); } catch {}
  return file;
}

const COLOR_RE = /^#[0-9a-fA-F]{6}$/;

export function sanitizeTheme(theme = {}) {
  const out = { ...DEFAULTS.theme };
  for (const key of ['accent', 'accentSoft', 'background', 'surface', 'text', 'muted']) {
    if (typeof theme[key] === 'string' && COLOR_RE.test(theme[key])) out[key] = theme[key];
  }
  if (Number.isFinite(Number(theme.radius))) out.radius = Math.min(32, Math.max(8, Math.round(Number(theme.radius))));
  if (typeof theme.font === 'string') {
    const font = theme.font.replace(/[;{}<>]/g, '').slice(0, 180).trim();
    if (font) out.font = font;
  }
  return out;
}

export function sanitizeCardArt(cardArt = {}) {
  const src = isObject(cardArt) ? cardArt : {};
  const mode = src.mode === 'fixed' ? 'fixed' : 'random';
  const selectedId = typeof src.selectedId === 'string' ? src.selectedId.trim().slice(0, 160) : '';
  const disabledBuiltin = [...new Set(
    (Array.isArray(src.disabledBuiltin) ? src.disabledBuiltin : [])
      .map((name) => String(name ?? '').trim())
      .filter((name) => name.length > 0 && name.length <= 160),
  )];
  return { mode, selectedId, disabledBuiltin };
}

export function sanitizePrefixes(prefixes) {
  if (!Array.isArray(prefixes)) return [...DEFAULTS.command.prefixes];
  const clean = [...new Set(prefixes.map((p) => String(p).trim()).filter((p) => p.length > 0 && p.length <= 3))];
  return clean.length ? clean : [...DEFAULTS.command.prefixes];
}

export function sanitizeCommandNames(names) {
  if (!Array.isArray(names)) return [];
  return [...new Set(names.map((n) => String(n ?? '').trim().toLowerCase()).filter(Boolean))];
}

export const ACCESS_ID_RE = /^(?:\d{1,20}|[0-9a-fA-F]{32})$/;

export function normalizeAccessId(value) {
  const s = String(value ?? '').trim();
  return /^[0-9a-fA-F]{32}$/.test(s) ? s.toUpperCase() : s;
}

export function sanitizeOwnerUsers(value) {
  const raw = Array.isArray(value) ? value : String(value ?? '').split(/[\s,，;；]+/);
  return [...new Set(
    raw
      .map((id) => normalizeAccessId(id))
      .filter((id) => ACCESS_ID_RE.test(id)),
  )];
}

export function themeCss(theme) {
  const t = sanitizeTheme(theme);
  return `:root{--yc-accent:${t.accent};--yc-accent-soft:${t.accentSoft};--yc-bg:${t.background};--yc-surface:${t.surface};--yc-text:${t.text};--yc-muted:${t.muted};--yc-radius:${t.radius}px;--yc-font:${t.font};}`;
}

export function publicState(config) {
  return {
    brand: config.brand,
    theme: config.theme,
    command: { prefixes: config.command.prefixes, disabled: config.command.disabled },
    features: config.features,
    access: config.access,
    update: { manifestUrl: config.update.manifestUrl, channel: config.update.channel },
  };
}
