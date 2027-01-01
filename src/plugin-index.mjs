// 插件市场索引：一个 JSON 收录官方与社区插件。
// 每个条目可以走 npm 包（source: 'npm'），也可以直接指向 GitHub Release 上的压缩包（source: 'github'）。
import { PLUGIN_PACKAGE_PREFIX, PLUGIN_SDK_PACKAGE } from './plugin-host.mjs';

export const INDEX_SCHEMA = 1;
export const INDEX_TIERS = ['official', 'community'];
export const DEFAULT_INDEX_URLS = [
  'https://cdn.jsdelivr.net/gh/little-yuxi/xiaoyu-bot-plugin-market@main/index.json',
  'https://raw.githubusercontent.com/little-yuxi/xiaoyu-bot-plugin-market/main/index.json',
];

// 菜单随本体内置，旧图鉴包已移除，索引里即使写了也不展示。
const HIDDEN_INDEX_PACKAGES = new Set(['xiaoyu-bot-plugin-menu', 'xiaoyu-bot-plugin-gallery']);
const PACKAGE_NAME_RE = /^xiaoyu-bot-plugin-[a-z0-9][a-z0-9._-]*$/i;
const VERSION_RE = /^\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?$/;
const SHA256_RE = /^[a-f0-9]{64}$/;

function str(value) {
  return typeof value === 'string' ? value.trim() : '';
}

function httpUrl(value, { httpsOnly = false } = {}) {
  const raw = str(value);
  if (!raw) return '';
  try {
    const url = new URL(raw);
    if (httpsOnly ? url.protocol !== 'https:' : !['http:', 'https:'].includes(url.protocol)) return '';
    return url.toString();
  } catch {
    return '';
  }
}

function stringList(value, limit = 50) {
  if (!Array.isArray(value)) return [];
  return [...new Set(value.map((item) => str(item)).filter(Boolean))].slice(0, limit);
}

export function inferReleaseFormat(url, explicit) {
  const exp = str(explicit).toLowerCase();
  if (['tar.gz', 'tgz'].includes(exp)) return 'tar.gz';
  if (exp === 'zip') return 'zip';
  try {
    const pathname = new URL(str(url)).pathname.toLowerCase();
    if (pathname.endsWith('.zip')) return 'zip';
    if (pathname.endsWith('.tar.gz') || pathname.endsWith('.tgz')) return 'tar.gz';
  } catch {}
  return '';
}

export function pickIndexUrls({ env = process.env, indexUrls } = {}) {
  if (Array.isArray(indexUrls)) {
    return [...new Set(indexUrls.map((item) => str(item)).filter(Boolean))];
  }
  const custom = str(env.XIAOYU_PLUGIN_MARKET_INDEX || env.XIAOYU_BOT_PLUGIN_MARKET_INDEX);
  if (custom) return [...new Set(custom.split(',').map((item) => item.trim()).filter(Boolean))];
  return [...DEFAULT_INDEX_URLS];
}

export function normalizeIndexEntry(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const name = str(raw.name);
  if (!PACKAGE_NAME_RE.test(name) || name === PLUGIN_SDK_PACKAGE || HIDDEN_INDEX_PACKAGES.has(name)) return null;
  const source = raw.source === 'github' ? 'github' : raw.source === 'npm' ? 'npm' : 'npm';
  if (raw.source !== undefined && !['github', 'npm'].includes(raw.source)) return null;
  const entry = {
    name,
    tier: raw.tier === 'official' ? 'official' : 'community',
    source,
    id: str(raw.id),
    title: str(raw.title),
    description: str(raw.description),
    author: str(raw.author),
    license: str(raw.license),
    homepage: httpUrl(raw.homepage),
    repository: httpUrl(raw.repository),
    category: str(raw.category),
    keywords: stringList(raw.keywords),
    permissions: stringList(raw.permissions),
  };
  if (source === 'github') {
    const rel = raw.release;
    if (!rel || typeof rel !== 'object') return null;
    const version = str(rel.version).replace(/^v/i, '');
    const url = httpUrl(rel.url);
    const sha256 = str(rel.sha256).toLowerCase();
    const format = inferReleaseFormat(url, rel.format);
    if (!VERSION_RE.test(version) || !url || !SHA256_RE.test(sha256) || !format) return null;
    const size = Number(rel.size);
    const publishedAt = str(rel.publishedAt);
    entry.release = {
      version,
      url,
      sha256,
      format,
      size: Number.isFinite(size) && size > 0 ? Math.round(size) : 0,
      publishedAt: Number.isFinite(Date.parse(publishedAt)) ? publishedAt : '',
    };
  }
  return entry;
}

export function normalizeIndexDoc(doc) {
  if (!doc || typeof doc !== 'object' || !Array.isArray(doc.plugins)) {
    throw new Error('插件索引格式不正确（缺少 plugins 数组）');
  }
  const schema = doc.schema === undefined ? INDEX_SCHEMA : Number(doc.schema);
  if (schema !== INDEX_SCHEMA) throw new Error(`插件索引版本不受支持（schema=${doc.schema}）`);
  const seen = new Set();
  const plugins = [];
  for (const raw of doc.plugins) {
    const entry = normalizeIndexEntry(raw);
    if (!entry || seen.has(entry.name)) continue;
    seen.add(entry.name);
    plugins.push(entry);
  }
  return {
    schema,
    updatedAt: str(doc.updatedAt),
    plugins,
  };
}

export function indexMaps(plugins) {
  const byName = new Map();
  const byId = new Map();
  for (const entry of plugins || []) {
    if (entry?.name) byName.set(entry.name, entry);
    if (entry?.id && !byId.has(entry.id)) byId.set(entry.id, entry);
  }
  return { byName, byId };
}

export function githubReleaseMeta(entry) {
  const rel = entry.release;
  return {
    name: entry.name,
    version: rel.version,
    source: 'github',
    dist: {
      tarball: rel.url,
      sha256: rel.sha256,
      size: rel.size,
      format: rel.format,
    },
    dependencies: {},
    description: entry.description || '',
    author: entry.author || '',
    license: entry.license || '',
    homepage: entry.homepage || '',
    repository: entry.repository || '',
    registry: 'github',
    size: rel.size || 0,
    fileCount: 0,
    updatedAt: rel.publishedAt || '',
    publishedAt: rel.publishedAt || '',
  };
}
