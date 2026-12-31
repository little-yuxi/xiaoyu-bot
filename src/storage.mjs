import fs from 'node:fs';
import path from 'node:path';

export function safeId(id) {
  return String(id).replace(/[^a-zA-Z0-9._-]+/g, '_').replace(/^\.+/, '_') || 'plugin';
}

export function resolveWithin(base, name) {
  const resolved = path.resolve(base, String(name));
  const b = path.resolve(base);
  if (resolved !== b && !resolved.startsWith(b + path.sep)) throw new Error('路径越界');
  return resolved;
}

export function writeJsonAtomic(file, value) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const tmp = `${file}.tmp-${process.pid}-${Date.now()}`;
  fs.writeFileSync(tmp, JSON.stringify(value, null, 2) + '\n', { mode: 0o600 });
  fs.renameSync(tmp, file);
  fs.chmodSync(file, 0o600);
}

export function readJsonFile(file, fallback) {
  if (!fs.existsSync(file)) return fallback;
  return JSON.parse(fs.readFileSync(file, 'utf8'));
}

// 0.4.x 的旧插件存储文件 → 0.5.0 的 xiaoyubot.* 插件 ID。
// 0.4.20 四合一后米游小管家的数据在 official.miyou.json（0.4.19 及更早是 official.miyoushe.json）。
const LEGACY_PLUGIN_FILES = {
  'xiaoyubot.menu': ['official.menu.json'],
  'xiaoyubot.gallery': ['official.gallery.json'],
  'xiaoyubot.hotnews': ['official.hotnews.json'],
  'xiaoyubot.bili-dynamic': ['official.bili-dynamic.json'],
  'xiaoyubot.miyou': ['official.miyou.json', 'official.miyoushe.json'],
};

export class Storage {
  constructor(dataDir) {
    this.dataDir = path.resolve(dataDir);
    fs.mkdirSync(this.dataDir, { recursive: true });
  }

  pluginFile(id) {
    const dir = path.join(this.dataDir, 'plugins');
    fs.mkdirSync(dir, { recursive: true });
    const target = path.join(dir, `${safeId(id)}.json`);
    for (const name of LEGACY_PLUGIN_FILES[id] || []) {
      const legacy = path.join(dir, name);
      if (!fs.existsSync(target) && fs.existsSync(legacy)) {
        try {
          fs.copyFileSync(legacy, target);
          fs.chmodSync(target, 0o600);
          fs.renameSync(legacy, `${legacy}.legacy`);
        } catch {}
        break;
      }
    }
    return target;
  }

  pluginStore(id) {
    const file = this.pluginFile(id);
    const load = () => readJsonFile(file, {});
    const save = (data) => writeJsonAtomic(file, data);
    return {
      get: (key, fallback) => {
        const data = load();
        return Object.prototype.hasOwnProperty.call(data, key) ? data[key] : fallback;
      },
      set: (key, value) => {
        const data = load();
        data[String(key)] = value;
        save(data);
        return value;
      },
      update: (key, updater, fallback) => {
        if (typeof updater !== 'function') throw new TypeError('storage.update 需要更新函数');
        const data = load();
        const k = String(key);
        const has = Object.prototype.hasOwnProperty.call(data, k);
        const current = has ? data[k] : fallback;
        const next = updater(current);
        if (next && typeof next.then === 'function') {
          throw new TypeError('storage.update 的更新函数必须是同步的，不要在里面 await');
        }
        if (next === undefined) {
          if (has) {
            delete data[k];
            save(data);
          }
          return undefined;
        }
        data[k] = next;
        save(data);
        return next;
      },
      delete: (key) => {
        const data = load();
        const had = Object.prototype.hasOwnProperty.call(data, key);
        delete data[String(key)];
        save(data);
        return had;
      },
      keys: () => Object.keys(load()),
      all: () => load(),
      clear: () => save({}),
    };
  }

  assetDir(pluginId, sub = '') {
    const base = path.join(this.dataDir, 'assets', safeId(pluginId));
    fs.mkdirSync(base, { recursive: true });
    const dir = sub ? resolveWithin(base, sub) : base;
    fs.mkdirSync(dir, { recursive: true });
    return dir;
  }
}
