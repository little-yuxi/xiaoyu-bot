import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

function isObject(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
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

function defaultSharedAssets() {
  if (process.env.XIAOYU_SHARED_ASSETS) return path.resolve(process.env.XIAOYU_SHARED_ASSETS);
  return path.resolve(process.cwd(), 'assets');
}

export let SHARED_ASSETS = defaultSharedAssets();
export let CARD_ART_DIR = path.join(SHARED_ASSETS, 'card-art');
export const MAX_CARD_ART_BYTES = 8 * 1024 * 1024;
export const MAX_CUSTOM_CARD_ART = 100;

const CUSTOM_DIR_NAME = 'card-art';
const CUSTOM_META_NAME = 'index.json';
const DEFAULT_PALETTE = {
  deep: '#1f437a',
  sub: '#3a619c',
  veil: '#d8e3f3',
  band: '#253f65',
};
const MIME_EXT = {
  'image/jpeg': '.jpg',
  'image/png': '.png',
  'image/webp': '.webp',
};
const EXT_MIME = {
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.png': 'image/png',
  '.webp': 'image/webp',
};

const runtime = { dataDir: '', config: null };

function cardArtError(message, statusCode = 400) {
  return Object.assign(new Error(message), { statusCode });
}

function colorOr(value, fallback) {
  return typeof value === 'string' && /^#[0-9a-fA-F]{6}$/.test(value) ? value : fallback;
}

export function configureCardArt({ dataDir, config, assetsDir } = {}) {
  if (assetsDir !== undefined) {
    SHARED_ASSETS = path.resolve(String(assetsDir));
    CARD_ART_DIR = path.join(SHARED_ASSETS, 'card-art');
  }
  if (dataDir !== undefined) runtime.dataDir = dataDir ? path.resolve(String(dataDir)) : '';
  if (config !== undefined) runtime.config = config || null;
  return runtime;
}

export function resetCardArtRuntime() {
  runtime.dataDir = '';
  runtime.config = null;
  SHARED_ASSETS = defaultSharedAssets();
  CARD_ART_DIR = path.join(SHARED_ASSETS, 'card-art');
}

function currentSettings() {
  return sanitizeCardArt(runtime.config?.cardArt);
}

function readBuiltinRaw() {
  try {
    const list = JSON.parse(fs.readFileSync(path.join(CARD_ART_DIR, 'index.json'), 'utf8'));
    if (!Array.isArray(list)) return [];
    const seen = new Set();
    const out = [];
    for (const item of list) {
      if (!item || typeof item.name !== 'string' || typeof item.file !== 'string') continue;
      const name = item.name.trim();
      const file = path.basename(item.file);
      if (!name || !file || seen.has(name)) continue;
      seen.add(name);
      out.push({ ...item, name, file });
    }
    return out;
  } catch {
    return [];
  }
}

function toBuiltinArt(raw) {
  return {
    ...raw,
    id: `builtin:${raw.name}`,
    kind: 'builtin',
    label: raw.name,
    deep: colorOr(raw.deep, DEFAULT_PALETTE.deep),
    sub: colorOr(raw.sub, DEFAULT_PALETTE.sub),
    veil: colorOr(raw.veil, DEFAULT_PALETTE.veil),
    band: colorOr(raw.band, DEFAULT_PALETTE.band),
    filePath: path.join(CARD_ART_DIR, raw.file),
    assetUrl: `/api/card-art/image/builtin/${encodeURIComponent(raw.name)}`,
  };
}

function customDir(dataDir = runtime.dataDir) {
  return dataDir ? path.join(dataDir, CUSTOM_DIR_NAME) : '';
}

function customMetaPath(dataDir = runtime.dataDir) {
  const dir = customDir(dataDir);
  return dir ? path.join(dir, CUSTOM_META_NAME) : '';
}

function cleanDeletedBuiltin(list) {
  const known = new Set(readBuiltinRaw().map((item) => item.name));
  const out = [];
  for (const raw of Array.isArray(list) ? list : []) {
    const name = String(raw ?? '').trim();
    if (known.has(name) && !out.includes(name)) out.push(name);
  }
  return out;
}

function loadCardArtMeta(dataDir = runtime.dataDir) {
  if (!dataDir) return { records: [], deletedBuiltin: [] };
  let parsed;
  try {
    parsed = JSON.parse(fs.readFileSync(customMetaPath(dataDir), 'utf8'));
  } catch {
    return { records: [], deletedBuiltin: [] };
  }
  const list = Array.isArray(parsed) ? parsed : (Array.isArray(parsed?.images) ? parsed.images : []);
  const records = list
    .filter((item) => item && /^[a-z0-9_-]+$/i.test(String(item.id || '')) &&
      typeof item.file === 'string' && path.basename(item.file) === item.file &&
      EXT_MIME[path.extname(item.file).toLowerCase()])
    .map((item) => ({
      id: String(item.id),
      name: String(item.name || '自定义背景').replace(/[\u0000-\u001f\u007f]/g, '').trim().slice(0, 40) || '自定义背景',
      file: String(item.file),
      mime: EXT_MIME[path.extname(item.file).toLowerCase()],
      bytes: Number(item.bytes) || 0,
      createdAt: typeof item.createdAt === 'string' ? item.createdAt : '',
    }));
  return { records, deletedBuiltin: cleanDeletedBuiltin(parsed?.deletedBuiltin) };
}

function writeCardArtMeta(dataDir, { records, deletedBuiltin }) {
  if (!dataDir) throw cardArtError('当前没有可用的数据目录', 500);
  const dir = customDir(dataDir);
  fs.mkdirSync(dir, { recursive: true });
  const tmp = `${customMetaPath(dataDir)}.tmp-${process.pid}-${Date.now()}`;
  const payload = { version: 2, images: records, deletedBuiltin: cleanDeletedBuiltin(deletedBuiltin) };
  fs.writeFileSync(tmp, JSON.stringify(payload, null, 2) + '\n', { mode: 0o600 });
  fs.renameSync(tmp, customMetaPath(dataDir));
}

function loadCustomRecords(dataDir = runtime.dataDir) {
  return loadCardArtMeta(dataDir).records;
}

function loadDeletedBuiltin(dataDir = runtime.dataDir) {
  return loadCardArtMeta(dataDir).deletedBuiltin;
}

function saveCustomRecords(dataDir, records) {
  writeCardArtMeta(dataDir, { records, deletedBuiltin: loadDeletedBuiltin(dataDir) });
}

function builtinArts() {
  const deleted = new Set(loadDeletedBuiltin());
  return readBuiltinRaw().filter((item) => !deleted.has(item.name)).map(toBuiltinArt);
}

function customArts(dataDir = runtime.dataDir) {
  const dir = customDir(dataDir);
  if (!dir) return [];
  return loadCustomRecords(dataDir)
    .filter((item) => fs.existsSync(path.join(dir, item.file)))
    .map((item) => ({
      ...item,
      id: `custom:${item.id}`,
      customId: item.id,
      kind: 'custom',
      label: item.name,
      deep: DEFAULT_PALETTE.deep,
      sub: DEFAULT_PALETTE.sub,
      veil: DEFAULT_PALETTE.veil,
      band: DEFAULT_PALETTE.band,
      filePath: path.join(dir, item.file),
      assetUrl: `/api/card-art/image/custom/${encodeURIComponent(item.id)}`,
    }));
}

function allArts() {
  return [...builtinArts(), ...customArts()];
}

function stripInternal(art) {
  const out = {
    id: art.id,
    kind: art.kind,
    name: art.name,
    label: art.label || art.name,
    url: art.assetUrl,
  };
  if (Number.isFinite(Number(art.aspect))) out.aspect = Number(art.aspect);
  if (art.kind === 'builtin') out.enabled = true;
  if (art.kind === 'custom') {
    out.bytes = Number(art.bytes) || 0;
    out.createdAt = art.createdAt || '';
  }
  return out;
}

export function cardArtState() {
  const settings = currentSettings();
  const builtin = builtinArts();
  const custom = customArts();
  const builtinNames = new Set(builtin.map((art) => art.name));
  const disabled = new Set(settings.disabledBuiltin.filter((name) => builtinNames.has(name)));
  const selectedId = [...builtin, ...custom].some((art) => art.id === settings.selectedId) ? settings.selectedId : '';
  const mode = settings.mode === 'fixed' && selectedId ? 'fixed' : 'random';
  return {
    mode,
    selectedId,
    disabledBuiltin: [...disabled],
    deletedBuiltin: loadDeletedBuiltin(),
    maxUploadBytes: MAX_CARD_ART_BYTES,
    maxCustomImages: MAX_CUSTOM_CARD_ART,
    builtin: builtin.map((art) => ({ ...stripInternal(art), enabled: !disabled.has(art.name) })),
    custom: custom.map(stripInternal),
  };
}

export function parseCardArtSettings(input) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) throw cardArtError('背景设置格式不对');
  const mode = input.mode;
  if (mode !== 'random' && mode !== 'fixed') throw cardArtError('背景模式只能是 random 或 fixed');
  const builtin = builtinArts();
  const knownBuiltin = new Set(builtin.map((art) => art.name));
  const allBuiltin = new Set(readBuiltinRaw().map((art) => art.name));
  const disabledBuiltin = [];
  if (input.disabledBuiltin !== undefined) {
    if (!Array.isArray(input.disabledBuiltin)) throw cardArtError('disabledBuiltin 必须是数组');
    for (const raw of input.disabledBuiltin) {
      const name = String(raw ?? '').trim();
      if (!name) continue;
      if (!allBuiltin.has(name)) throw cardArtError(`没有这张内置背景：${name.slice(0, 40)}`);
      if (!knownBuiltin.has(name)) continue;
      if (!disabledBuiltin.includes(name)) disabledBuiltin.push(name);
    }
  }
  const rawSelected = typeof input.selectedId === 'string' ? input.selectedId.trim() : '';
  let selectedId = '';
  if (rawSelected) {
    const hit = allArts().find((art) => art.id === rawSelected);
    if (!hit) throw cardArtError('选中的背景不存在');
    if (mode === 'fixed' && hit.kind === 'builtin' && disabledBuiltin.includes(hit.name)) {
      throw cardArtError('这张内置背景已被停用，不能设为固定；请先启用它或换一张');
    }
    selectedId = hit.id;
  }
  if (mode === 'fixed' && !selectedId) throw cardArtError('固定背景前要先选一张图');
  return { mode, selectedId, disabledBuiltin };
}

export function loadArtIndex() {
  return builtinArts().map(stripInternal);
}

export function assetUri(name) {
  return pathToFileURL(path.join(SHARED_ASSETS, name)).href;
}

export function pickArt(name) {
  const builtin = builtinArts();
  const custom = customArts();
  const all = [...builtin, ...custom];
  const find = (query) => {
    const q = String(query || '').trim();
    if (!q) return null;
    return all.find((art) => art.id === q || art.name === q) || null;
  };
  const explicit = typeof name === 'string' ? find(name) : null;
  if (explicit) return explicit;
  const settings = currentSettings();
  const disabled = new Set(settings.disabledBuiltin);
  const pool = [
    ...builtin.filter((art) => !disabled.has(art.name)),
    ...custom,
  ];
  if (settings.mode === 'fixed' && settings.selectedId) {
    const hit = pool.find((art) => art.id === settings.selectedId);
    if (hit) return hit;
  }
  const envWanted = String(process.env.XIAOYU_CARD_ART || '').trim();
  if (envWanted) {
    const hit = find(envWanted);
    if (hit && !(hit.kind === 'builtin' && disabled.has(hit.name))) return hit;
  }
  if (!pool.length) return null;
  return pool[Math.floor(Math.random() * pool.length)];
}

function resolveArtForCss(art) {
  if (!art) return null;
  if (typeof art === 'string') return pickArt(art);
  if (art.filePath) return art;
  if (art.id) return allArts().find((item) => item.id === art.id) || null;
  if (art.name) return allArts().find((item) => item.name === art.name) || null;
  return null;
}

export function artCss(art) {
  const chosen = resolveArtForCss(art);
  if (!chosen || !chosen.filePath) return '';
  const image = pathToFileURL(chosen.filePath).href;
  const deep = colorOr(chosen.deep, DEFAULT_PALETTE.deep);
  const veil = colorOr(chosen.veil, DEFAULT_PALETTE.veil);
  const band = colorOr(chosen.band, DEFAULT_PALETTE.band);
  return `<style>
.frame{background-image:url("${image}")!important;background-size:cover!important;background-position:center 30%!important;background-repeat:no-repeat!important}
.frame::before{content:"";position:absolute;inset:0;border-radius:inherit;pointer-events:none;z-index:1;background:linear-gradient(180deg,${veil}c2 0%,${veil}96 42%,${veil}5c 66%,${band}e6 100%)!important}
h1,.ttl{color:${deep}!important;-webkit-text-stroke-color:${deep}!important}
.sub,.quote{color:${deep}!important;-webkit-text-stroke-color:${deep}!important}
.desc,.meta,.small{color:#4d6d9c!important}
.card,.item,.msg,.tips,.checkbar{background-color:rgba(255,255,255,.20)!important}
.tip{background-color:rgba(255,255,255,.20)!important}
</style>`;
}

function sniffImage(buf) {
  if (buf.length >= 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) {
    return { mime: 'image/jpeg', ext: '.jpg' };
  }
  if (buf.length >= 8 && buf.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) {
    return { mime: 'image/png', ext: '.png' };
  }
  if (buf.length >= 12 && buf.subarray(0, 4).toString('ascii') === 'RIFF' && buf.subarray(8, 12).toString('ascii') === 'WEBP') {
    return { mime: 'image/webp', ext: '.webp' };
  }
  return null;
}

function cleanDisplayName(name) {
  const base = String(name ?? '').split(/[\\/]/).pop() || '';
  const stripped = base
    .replace(/\.(jpe?g|png|webp)$/i, '')
    .replace(/[\u0000-\u001f\u007f]/g, '')
    .trim()
    .slice(0, 40);
  return stripped || '自定义背景';
}

export function saveCustomCardArt({ name, dataUrl } = {}) {
  const dataDir = runtime.dataDir;
  if (!dataDir) throw cardArtError('当前没有可用的数据目录', 500);
  const url = String(dataUrl || '').trim();
  const match = /^data:(image\/(?:jpeg|jpg|png|webp));base64,([\s\S]+)$/i.exec(url);
  if (!match) throw cardArtError('只支持 jpg / png / webp 图片');
  const declared = match[1].toLowerCase();
  const detectedDeclared = declared === 'image/jpg' ? 'image/jpeg' : declared;
  let bytes;
  try {
    bytes = Buffer.from(match[2].replace(/\s+/g, ''), 'base64');
  } catch {
    throw cardArtError('图片数据不是有效的 base64');
  }
  if (!bytes.length) throw cardArtError('图片内容为空');
  if (bytes.length > MAX_CARD_ART_BYTES) {
    throw cardArtError(`图片太大了，最大 ${MAX_CARD_ART_BYTES / 1024 / 1024} MB`, 413);
  }
  const sniffed = sniffImage(bytes);
  if (!sniffed) throw cardArtError('文件不是有效的 jpg / png / webp 图片');
  if (detectedDeclared !== sniffed.mime) throw cardArtError('图片声明的格式和文件内容不一致');
  const records = loadCustomRecords(dataDir);
  if (records.length >= MAX_CUSTOM_CARD_ART) {
    throw cardArtError(`自定义背景最多保存 ${MAX_CUSTOM_CARD_ART} 张，先删掉一些旧图吧`);
  }
  let id;
  do {
    id = `c_${crypto.randomBytes(6).toString('hex')}`;
  } while (records.some((item) => item.id === id));
  const file = `${id}${sniffed.ext}`;
  const dir = customDir(dataDir);
  fs.mkdirSync(dir, { recursive: true });
  const filePath = path.join(dir, file);
  fs.writeFileSync(filePath, bytes, { mode: 0o600 });
  const record = {
    id,
    name: cleanDisplayName(name),
    file,
    bytes: bytes.length,
    createdAt: new Date().toISOString(),
  };
  try {
    saveCustomRecords(dataDir, [...records, record]);
  } catch (err) {
    try { fs.unlinkSync(filePath); } catch {}
    throw err;
  }
  return {
    id: `custom:${id}`,
    name: record.name,
    bytes: record.bytes,
    url: `/api/card-art/image/custom/${encodeURIComponent(id)}`,
  };
}

export function removeCustomCardArt(rawId) {
  const dataDir = runtime.dataDir;
  const id = String(rawId ?? '').trim().replace(/^custom:/, '');
  if (!/^[a-z0-9_-]+$/i.test(id)) throw cardArtError('背景 id 不对');
  const records = loadCustomRecords(dataDir);
  const hit = records.find((item) => item.id === id);
  if (!hit) throw cardArtError('这个背景不存在', 404);
  try {
    fs.unlinkSync(path.join(customDir(dataDir), hit.file));
  } catch {}
  saveCustomRecords(dataDir, records.filter((item) => item.id !== id));
  return { id: `custom:${id}`, name: hit.name };
}

function findBuiltinRaw(rawId) {
  const raw = String(rawId ?? '').trim();
  const name = raw.startsWith('builtin:') ? raw.slice('builtin:'.length) : raw;
  return readBuiltinRaw().find((item) => item.name === name) || null;
}

export function removeBuiltinCardArt(rawId) {
  const dataDir = runtime.dataDir;
  if (!dataDir) throw cardArtError('当前没有可用的数据目录', 500);
  const hit = findBuiltinRaw(rawId);
  if (!hit) throw cardArtError('这个背景不存在', 404);
  const deleted = loadDeletedBuiltin(dataDir);
  if (deleted.includes(hit.name)) throw cardArtError('这个背景已经删除了', 404);
  writeCardArtMeta(dataDir, {
    records: loadCustomRecords(dataDir),
    deletedBuiltin: [...deleted, hit.name],
  });
  return { id: `builtin:${hit.name}`, name: hit.name, kind: 'builtin' };
}

export function restoreBuiltinCardArt(rawId) {
  const dataDir = runtime.dataDir;
  if (!dataDir) throw cardArtError('当前没有可用的数据目录', 500);
  const deleted = loadDeletedBuiltin(dataDir);
  const raw = rawId === undefined || rawId === null ? '' : String(rawId).trim();
  let restored;
  if (raw) {
    const hit = findBuiltinRaw(raw);
    if (!hit) throw cardArtError('这个内置背景不存在', 404);
    if (!deleted.includes(hit.name)) throw cardArtError('这张内置背景没有被删除', 404);
    restored = [hit.name];
  } else {
    restored = [...deleted];
  }
  if (!restored.length) return [];
  writeCardArtMeta(dataDir, {
    records: loadCustomRecords(dataDir),
    deletedBuiltin: deleted.filter((name) => !restored.includes(name)),
  });
  return restored;
}

export function getCardArtFile(kind, key) {
  const target = String(key || '');
  if (kind === 'builtin') {
    const hit = builtinArts().find((art) => art.name === target);
    if (!hit) return null;
    return {
      filePath: hit.filePath,
      mime: EXT_MIME[path.extname(hit.filePath).toLowerCase()] || 'image/jpeg',
    };
  }
  if (kind === 'custom') {
    const hit = loadCustomRecords(runtime.dataDir).find((item) => item.id === target);
    if (!hit) return null;
    const filePath = path.join(customDir(runtime.dataDir), hit.file);
    if (!fs.existsSync(filePath)) return null;
    return {
      filePath,
      mime: EXT_MIME[path.extname(filePath).toLowerCase()] || 'application/octet-stream',
    };
  }
  return null;
}
