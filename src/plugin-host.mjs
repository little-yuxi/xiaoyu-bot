import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL, fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
import { normalizeAccessId } from './config.mjs';
import { resolveWithin } from './storage.mjs';

const API_VERSIONS = new Set(['1']);
const VALID_METHODS = new Set(['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'HEAD']);
const RESERVED_COMMANDS = new Set(['主人', '插件', '指令']);
export const PLUGIN_PACKAGE_PREFIX = 'xiaoyu-bot-plugin-';
export const PLUGIN_SDK_PACKAGE = 'xiaoyu-bot-plugin-sdk';

export function normalizeManifest(raw, dir) {
  if (!raw || typeof raw !== 'object') throw new Error('plugin.json 必须是对象');
  for (const key of ['id', 'name', 'version', 'entry']) {
    if (typeof raw[key] !== 'string' || !raw[key].trim()) throw new Error(`plugin.json 缺字段 ${key}`);
  }
  if (!/^[a-z0-9][a-z0-9._-]*$/i.test(raw.id)) throw new Error(`插件 id 不合法: ${raw.id}`);
  if (!String(raw.apiVersion || '1').split('.')[0].match(/^1$/)) throw new Error(`不支持的 apiVersion: ${raw.apiVersion}`);
  return {
    id: raw.id.trim(),
    name: raw.name.trim(),
    version: raw.version.trim(),
    apiVersion: String(raw.apiVersion || '1'),
    description: typeof raw.description === 'string' ? raw.description : '',
    hidden: raw.hidden === true,
    author: typeof raw.author === 'string' ? raw.author : '',
    license: typeof raw.license === 'string' ? raw.license : '',
    homepage: typeof raw.homepage === 'string' ? raw.homepage : '',
    category: typeof raw.category === 'string' ? raw.category.trim() : '',
    entry: raw.entry.trim(),
    permissions: Array.isArray(raw.permissions) ? [...new Set(raw.permissions.map(String))] : [],
    configDefaults: raw.configDefaults && typeof raw.configDefaults === 'object' ? raw.configDefaults : {},
    contributes: raw.contributes && typeof raw.contributes === 'object' ? raw.contributes : {},
  };
}

// 列出所有插件目录：本地 plugins 目录里的开发插件 + package.json 依赖里安装的官方插件包 + 控制台插件市场安装的插件。
export function discoverPluginDirs({ root, pluginsDir, marketPluginsDir, builtinPluginsDir }) {
  const dirs = [];
  const seen = new Set();
  const add = (dir) => {
    try {
      const real = fs.realpathSync(dir);
      if (seen.has(real)) return;
      seen.add(real);
      dirs.push(dir);
    } catch {}
  };
  const localDir = path.resolve(root, pluginsDir || 'plugins');
  if (fs.existsSync(localDir)) {
    for (const entry of fs.readdirSync(localDir, { withFileTypes: true })) {
      if (!entry.isDirectory() || entry.name.startsWith('.')) continue;
      const dir = path.join(localDir, entry.name);
      if (fs.existsSync(path.join(dir, 'plugin.json'))) add(dir);
    }
  }
  try {
    const pkgPath = path.join(root, 'package.json');
    const pkg = JSON.parse(fs.readFileSync(pkgPath, 'utf8'));
    const names = new Set([
      ...Object.keys(pkg.dependencies || {}),
      ...Object.keys(pkg.optionalDependencies || {}),
    ]);
    const req = createRequire(pkgPath);
    for (const name of names) {
      if (!name.startsWith(PLUGIN_PACKAGE_PREFIX) || name === PLUGIN_SDK_PACKAGE) continue;
      try {
        const manifest = req.resolve(`${name}/plugin.json`);
        add(path.dirname(manifest));
      } catch {}
    }
  } catch {}
  // 随本体一起发布的官方内置插件（例如指令菜单）。
  const builtinDir = path.resolve(root, builtinPluginsDir || path.join('builtin', 'plugins'));
  if (fs.existsSync(builtinDir)) {
    for (const entry of fs.readdirSync(builtinDir, { withFileTypes: true })) {
      if (!entry.isDirectory() || entry.name.startsWith('.')) continue;
      const dir = path.join(builtinDir, entry.name);
      if (fs.existsSync(path.join(dir, 'plugin.json'))) add(dir);
    }
  }
  // 控制台插件市场安装的第三方插件（数据目录下 plugin-market/plugins）。
  if (marketPluginsDir) {
    const marketDir = path.resolve(marketPluginsDir);
    if (fs.existsSync(marketDir)) {
      for (const entry of fs.readdirSync(marketDir, { withFileTypes: true })) {
        if (!entry.isDirectory() || entry.name.startsWith('.')) continue;
        const dir = path.join(marketDir, entry.name);
        if (fs.existsSync(path.join(dir, 'plugin.json'))) add(dir);
      }
    }
  }
  return dirs;
}

export class PluginHost {
  constructor({ root, pluginsDir, marketDir, builtinPluginsDir, config, storage, scheduler, adapter, logger, version, onConfigChange, assetPacks }) {
    this.root = root;
    this.pluginsDir = path.resolve(root, pluginsDir);
    this.marketDir = marketDir ? path.resolve(marketDir) : '';
    this.builtinPluginsDir = path.resolve(root, builtinPluginsDir || path.join('builtin', 'plugins'));
    this.config = config;
    this.storage = storage;
    this.scheduler = scheduler;
    this.adapter = adapter;
    this.logger = logger;
    this.version = version;
    this.onConfigChange = typeof onConfigChange === 'function' ? onConfigChange : null;
    this.assetPacks = assetPacks || null;
    this.manifests = new Map();
    this.states = new Map();
    this.commands = new Map();
    this.listeners = new Map();
    this.routes = [];
    this.pages = new Map();
    this.loadSeq = 0;
  }

  scan() {
    this.manifests.clear();
    const marketPluginsDir = this.marketDir ? path.join(this.marketDir, 'plugins') : '';
    for (const dir of discoverPluginDirs({ root: this.root, pluginsDir: this.pluginsDir, marketPluginsDir, builtinPluginsDir: this.builtinPluginsDir })) {
      const file = path.join(dir, 'plugin.json');
      if (!fs.existsSync(file)) continue;
      try {
        const manifest = normalizeManifest(JSON.parse(fs.readFileSync(file, 'utf8')), dir);
        if (this.manifests.has(manifest.id)) throw new Error(`插件 id 重复: ${manifest.id}`);
        this.manifests.set(manifest.id, { manifest, dir });
        const existing = this.states.get(manifest.id);
        if (existing) {
          existing.manifest = manifest;
          existing.dir = dir;
        } else {
          this.states.set(manifest.id, {
            manifest,
            dir,
            enabled: false,
            loaded: false,
            error: null,
            plugin: null,
            ctx: null,
          });
        }
      } catch (err) {
        this.logger.error(`加载插件清单失败 (${file}):`, err.message);
      }
    }
    return [...this.manifests.values()].map((x) => x.manifest);
  }

  pluginSource(dir) {
    const inside = (base) => {
      if (!base) return false;
      const rel = path.relative(base, dir);
      return Boolean(rel) && !rel.startsWith('..') && !path.isAbsolute(rel);
    };
    if (this.marketDir && inside(path.join(this.marketDir, 'plugins'))) return 'market';
    if (inside(this.pluginsDir)) return 'local';
    return 'builtin';
  }

  isAllowedByConfig(id) {
    return !this.config.plugins.disabled.includes(id);
  }

  isOwner(message) {
    if (message?.platform === 'mock') return true;
    const userId = String(message?.userId ?? '').trim();
    if (!userId) return false;
    return (this.config.access?.ownerUsers || []).map(normalizeAccessId).includes(normalizeAccessId(userId));
  }

  isGroupAllowed(groupId) {
    const access = this.config.access || {};
    if (access.allowAll) return true;
    if (this.config.adapter?.type === 'mock') return true;
    const id = String(groupId ?? '').trim();
    if (!id) return false;
    return (access.allowedGroups || []).map(normalizeAccessId).includes(normalizeAccessId(id));
  }

  isCommandDisabled(name) {
    const disabled = this.config.command?.disabled;
    return Array.isArray(disabled) && disabled.includes(String(name || '').toLowerCase());
  }

  persistConfig() {
    if (this.onConfigChange) this.onConfigChange();
  }

  setCommandDisabled(name, disabled) {
    const key = String(name || '').toLowerCase();
    const before = Array.isArray(this.config.command.disabled) ? [...this.config.command.disabled] : [];
    this.config.command.disabled = disabled
      ? [...new Set([...before, key])]
      : before.filter((n) => n !== key);
    try {
      this.persistConfig();
    } catch (err) {
      this.config.command.disabled = before;
      throw err;
    }
    return this.config.command.disabled;
  }

  cleanup(id) {
    for (const [name, cmd] of this.commands) if (cmd.pluginId === id) this.commands.delete(name);
    for (const [event, arr] of this.listeners) {
      const next = arr.filter((item) => item.pluginId !== id);
      if (next.length) this.listeners.set(event, next);
      else this.listeners.delete(event);
    }
    this.routes = this.routes.filter((r) => r.pluginId !== id);
    for (const [key, page] of this.pages) if (page.pluginId === id) this.pages.delete(key);
    this.scheduler.stopPlugin(id);
  }

  async loadAll() {
    this.scan();
    // 默认停用名单里只保留当前实际安装的插件，避免自定义插件目录/精简部署时
    // 把不存在的插件 id 写进配置与「插件 列表」。
    this.config.plugins.disabled = [...new Set(this.config.plugins.disabled || [])]
      .filter((id) => this.manifests.has(id));
    for (const { manifest, dir } of this.manifests.values()) {
      const state = this.states.get(manifest.id);
      if (!this.isAllowedByConfig(manifest.id)) {
        state.enabled = false;
        continue;
      }
      try {
        await this.loadPlugin(manifest, dir);
      } catch (err) {
        this.logger.error(`插件 ${manifest.id} 加载失败:`, err.message);
      }
    }
  }

  async loadPlugin(manifest, dir) {
    const entryPath = resolveWithin(dir, manifest.entry);
    if (!fs.existsSync(entryPath)) throw new Error(`插件入口不存在: ${entryPath}`);
    const state = this.states.get(manifest.id) || {
      manifest,
      dir,
      enabled: false,
      loaded: false,
      error: null,
      plugin: null,
      ctx: null,
    };
    state.manifest = manifest;
    state.dir = dir;
    try {
      const mod = await import(`${pathToFileURL(entryPath).href}?v=${Date.now()}-${++this.loadSeq}`);
      const plugin = mod.default;
      if (!plugin || typeof plugin.setup !== 'function') throw new Error('插件必须 export default { setup(ctx) {} }');
      const ctx = this.createContext(manifest, dir);
      state.plugin = plugin;
      state.ctx = ctx;
      state.loaded = true;
      state.enabled = true;
      state.error = null;
      this.states.set(manifest.id, state);
      await plugin.setup(ctx);
      this.logger.info(`已启用插件 ${manifest.id}@${manifest.version}`);
    } catch (err) {
      this.cleanup(manifest.id);
      state.plugin = null;
      state.ctx = null;
      state.loaded = false;
      state.enabled = false;
      state.error = err.message;
      this.states.set(manifest.id, state);
      throw err;
    }
  }

  async unloadPlugin(id) {
    const state = this.states.get(id);
    if (!state) return;
    try {
      if (state.plugin && typeof state.plugin.dispose === 'function') await state.plugin.dispose(state.ctx);
    } catch (err) {
      this.logger.warn(`插件 ${id} dispose 出错:`, err.message);
    }
    this.cleanup(id);
    state.plugin = null;
    state.ctx = null;
    state.loaded = false;
    state.enabled = false;
  }

  // 卸载插件市场安装的插件后，把 manifest/state 从宿主里移除（磁盘目录由市场模块处理）。
  async forgetPlugin(id) {
    await this.unloadPlugin(id);
    this.manifests.delete(id);
    this.states.delete(id);
  }

  getPluginConfig(id) {
    const info = this.manifests.get(id);
    if (!info) throw Object.assign(new Error(`插件不存在: ${id}`), { statusCode: 404 });
    const defaults = info.manifest.configDefaults || {};
    const saved = this.config.plugins.config?.[id] || {};
    return { ...JSON.parse(JSON.stringify(defaults)), ...JSON.parse(JSON.stringify(saved)) };
  }

  setPluginConfig(id, patch) {
    const info = this.manifests.get(id);
    if (!info) throw Object.assign(new Error(`插件不存在: ${id}`), { statusCode: 404 });
    if (!patch || typeof patch !== 'object' || Array.isArray(patch)) {
      throw Object.assign(new Error('配置必须是 JSON 对象'), { statusCode: 400 });
    }
    const defaults = info.manifest.configDefaults || {};
    const allowed = new Set(Object.keys(defaults));
    const current = this.config.plugins.config?.[id] || {};
    const stored = { ...(current && typeof current === 'object' && !Array.isArray(current) ? current : {}) };
    for (const [key, value] of Object.entries(patch)) {
      if (!allowed.has(key)) {
        throw Object.assign(new Error(`插件 ${id} 没有声明配置项「${key}」`), { statusCode: 400 });
      }
      const expected = defaults[key];
      const actualType = Array.isArray(value) ? 'array' : (value === null ? 'null' : typeof value);
      const expectedType = Array.isArray(expected) ? 'array' : (expected === null ? 'null' : typeof expected);
      if (actualType !== expectedType) {
        throw Object.assign(new Error(`配置项「${key}」类型不对（需要 ${expectedType}，收到 ${actualType}）`), { statusCode: 400 });
      }
      if (expectedType === 'number' && !Number.isFinite(value)) {
        throw Object.assign(new Error(`配置项「${key}」需要有限数字`), { statusCode: 400 });
      }
      if (JSON.stringify(value) === JSON.stringify(expected)) delete stored[key];
      else stored[key] = value;
    }
    const before = this.config.plugins.config;
    const next = { ...(before && typeof before === 'object' && !Array.isArray(before) ? before : {}) };
    if (Object.keys(stored).length) next[id] = stored;
    else delete next[id];
    this.config.plugins.config = next;
    try {
      this.persistConfig();
    } catch (err) {
      this.config.plugins.config = before;
      throw err;
    }
    return this.getPluginConfig(id);
  }

  async setEnabled(id, enabled) {
    const info = this.manifests.get(id);
    if (!info) throw new Error(`插件不存在: ${id}`);
    const state = this.states.get(id);
    const disabled = new Set(this.config.plugins.disabled);
    if (enabled) {
      disabled.delete(id);
      this.config.plugins.disabled = [...disabled];
      if (!state.loaded) await this.loadPlugin(info.manifest, info.dir);
    } else {
      disabled.add(id);
      this.config.plugins.disabled = [...disabled];
      await this.unloadPlugin(id);
      state.error = null;
    }
    return this.listPlugins().find((p) => p.id === id);
  }

  async reloadPlugins(ids = []) {
    for (const id of ids) {
      const info = this.manifests.get(id);
      const state = this.states.get(id);
      if (!info || !state) continue;
      if (state.loaded || state.plugin || state.ctx) await this.unloadPlugin(id);
      if (!this.isAllowedByConfig(id)) {
        state.error = null;
        state.enabled = false;
        continue;
      }
      try {
        await this.loadPlugin(info.manifest, info.dir);
      } catch (err) {
        this.logger.error(`插件 ${id} 重载失败:`, err.message);
      }
    }
  }

  createContext(manifest, dir) {
    const host = this;
    const id = manifest.id;
    const state = this.states.get(id);
    const log = typeof this.logger.child === 'function' ? this.logger.child(`plugin:${id}`) : this.logger;
    const ensure = (permission) => {
      if (!manifest.permissions.includes(permission)) {
        throw new Error(`插件 ${id} 未声明权限: ${permission}`);
      }
    };
    const pluginConfig = () => ({
      ...JSON.parse(JSON.stringify(manifest.configDefaults || {})),
      ...JSON.parse(JSON.stringify(this.config.plugins.config?.[id] || {})),
    });
    const storage = {
      get: (key, fallback) => {
        ensure('storage:own');
        return this.storage.pluginStore(id).get(key, fallback);
      },
      set: (key, value) => {
        ensure('storage:own');
        return this.storage.pluginStore(id).set(key, value);
      },
      update: (key, updater, fallback) => {
        ensure('storage:own');
        return this.storage.pluginStore(id).update(key, updater, fallback);
      },
      delete: (key) => {
        ensure('storage:own');
        return this.storage.pluginStore(id).delete(key);
      },
      keys: () => {
        ensure('storage:own');
        return this.storage.pluginStore(id).keys();
      },
      all: () => {
        ensure('storage:own');
        return this.storage.pluginStore(id).all();
      },
    };
    const web = {
      route: (method, pattern, handler) => {
        ensure('web:page');
        const m = String(method || 'GET').toUpperCase();
        if (!VALID_METHODS.has(m)) throw new Error(`不支持的 HTTP 方法: ${method}`);
        if (typeof handler !== 'function') throw new Error('route handler 必须是函数');
        const p = String(pattern || '');
        if (!p.startsWith('/')) throw new Error('route 路径必须以 / 开头');
        const keys = [];
        const source = p.split('/').map((seg) => {
          if (seg.startsWith(':')) {
            keys.push(seg.slice(1));
            return '([^/]+)';
          }
          return seg.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
        }).join('/');
        const route = { pluginId: id, method: m, regex: new RegExp(`^${source}$`), keys, handler, pattern: p };
        host.routes.push(route);
        return () => {
          host.routes = host.routes.filter((r) => r !== route);
        };
      },
      page: ({ slug, title, nav = 'more', html }) => {
        ensure('web:page');
        if (!/^[a-z0-9][a-z0-9_-]*$/i.test(String(slug || ''))) throw new Error('page slug 不合法');
        if (!['main', 'more', 'hidden'].includes(nav)) throw new Error('page nav 必须是 main/more/hidden');
        if (typeof html !== 'string') throw new Error('page html 必须是字符串');
        const key = `${id}/${slug}`;
        host.pages.set(key, { pluginId: id, slug, title: String(title || slug), nav, html });
        return () => host.pages.delete(key);
      },
    };
    const ctx = {
      pluginId: id,
      apiVersion: manifest.apiVersion,
      version: manifest.version,
      logger: log,
      command(name, definition = {}) {
        ensure('messages:read');
        ensure('messages:send');
        const def = typeof definition === 'function' ? { handler: definition } : definition || {};
        if (typeof def.handler !== 'function') throw new Error('command 需要 handler 函数');
        const commandName = String(name || '').trim().toLowerCase();
        if (!commandName || /\s/.test(commandName)) throw new Error(`指令名不合法: ${name}`);
        const aliases = (Array.isArray(def.aliases) ? def.aliases : []).map((a) => String(a).trim().toLowerCase()).filter(Boolean);
        const names = [...new Set([commandName, ...aliases])];
        for (const n of names) {
          if (RESERVED_COMMANDS.has(n)) throw new Error(`指令名 "${n}" 是系统保留的主人指令，不能注册`);
          if (host.commands.has(n)) throw new Error(`指令冲突: ${n} 已被 ${host.commands.get(n).pluginId} 注册`);
        }
        const entry = {
          name: commandName,
          aliases,
          description: def.description || '',
          usage: def.usage || '',
          permission: def.permission || null,
          pluginId: id,
          pluginName: manifest.name,
          handler: def.handler,
        };
        for (const n of names) host.commands.set(n, n === commandName ? entry : { ...entry, aliasOf: commandName });
      },
      on(event, handler) {
        if (String(event).startsWith('message') || String(event).startsWith('notice')) ensure('messages:read');
        if (typeof handler !== 'function') throw new Error('on() 需要 handler 函数');
        const list = host.listeners.get(event) || [];
        list.push({ pluginId: id, handler });
        host.listeners.set(event, list);
        return () => {
          const cur = host.listeners.get(event) || [];
          host.listeners.set(event, cur.filter((x) => x.handler !== handler));
        };
      },
      reply(message, text) {
        ensure('messages:send');
        return host.adapter.sendMessage(message, String(text));
      },
      async sendImage(message, image) {
        ensure('messages:send');
        if (typeof host.adapter.sendImage === 'function') return host.adapter.sendImage(message, image);
        return host.adapter.sendMessage(message, `[图片：${image?.filename || 'image'}]`);
      },
      job(name, options = {}) {
        ensure('scheduler:job');
        const jobName = String(name || '').trim();
        if (!jobName) throw new Error('job 需要名称');
        const jobId = `${id}:${jobName}`;
        host.scheduler.register({ ...options, id: jobId, pluginId: id });
        return jobId;
      },
      storage,
      web,
      get config() {
        return pluginConfig();
      },
      get dataDir() {
        ensure('storage:own');
        return host.storage.dataDir;
      },
      assetDir(sub = '') {
        ensure('assets:read');
        return host.storage.assetDir(id, sub);
      },
      assetPacks: {
        status: () => {
          ensure('assets:read');
          if (!host.assetPacks) throw new Error('当前版本不支持按需素材包');
          return host.assetPacks.status();
        },
        list: () => {
          ensure('assets:read');
          if (!host.assetPacks) return [];
          return host.assetPacks.status().packs;
        },
        install: (packId) => {
          ensure('assets:read');
          if (!host.assetPacks) throw new Error('当前版本不支持按需素材包');
          return host.assetPacks.startInstall(packId);
        },
        remove: async (packId) => {
          ensure('assets:read');
          if (!host.assetPacks) throw new Error('当前版本不支持按需素材包');
          return host.assetPacks.remove(packId);
        },
      },
      async fetch(url, init = {}) {
        ensure('network:http');
        const signal = init.signal || AbortSignal.timeout(15000);
        return fetch(url, { ...init, signal });
      },
      group: {
        send: async (groupId, text, { mentionUserId } = {}) => {
          ensure('messages:send');
          if (!host.isGroupAllowed(groupId)) throw new Error(`群 ${groupId || '(空)'} 不在允许的群列表里`);
          if (typeof host.adapter?.sendGroupMessage === 'function') {
            return host.adapter.sendGroupMessage(groupId, text, { mentionUserId });
          }
          return host.adapter.sendMessage({ platform: 'qq', groupId: String(groupId) }, String(text));
        },
        deleteMessage: (groupId, messageId) => callGroup('deleteMessage', '撤回消息', groupId, [groupId, messageId]),
        ban: (groupId, userId, durationSeconds) => callGroup('banGroupMember', '禁言', groupId, [groupId, userId, durationSeconds]),
        unban: (groupId, userId) => callGroup('banGroupMember', '解除禁言', groupId, [groupId, userId, 0]),
        kick: (groupId, userId, options = {}) => callGroup('kickGroupMember', '踢出成员', groupId, [groupId, userId, options]),
        memberInfo: (groupId, userId, options = {}) => callGroup('getGroupMemberInfo', '查询群成员', groupId, [groupId, userId, options], { quiet: true }),
      },
      listCommands: () => this.listCommands(),
      listPlugins: () => this.listPlugins().filter((p) => p.enabled),
      isOwner: (message) => this.isOwner(message),
      manifest: JSON.parse(JSON.stringify(manifest)),
    };
    async function callGroup(method, label, groupId, args, { quiet = false } = {}) {
      ensure('group:manage');
      if (!host.isGroupAllowed(groupId)) {
        throw new Error(`群 ${groupId || '(空)'} 不在允许的群列表里`);
      }
      const fn = host.adapter?.[method];
      if (typeof fn !== 'function') throw new Error(`当前适配器不支持群管操作（${label}）`);
      try {
        const result = await fn.apply(host.adapter, args);
        const write = quiet ? (log.debug || log.info) : log.info;
        if (typeof write === 'function') write.call(log, `群管操作成功：${label}（群 ${groupId}）`);
        return result;
      } catch (err) {
        const message = err?.message || String(err);
        if (typeof log.warn === 'function') log.warn(`群管操作失败：${label}（群 ${groupId}）${message}`);
        throw new Error(`${label}失败：${message}`);
      }
    }
    state.ctx = ctx;
    return ctx;
  }

  async emit(event, payload) {
    const list = [...(this.listeners.get(event) || [])];
    for (const item of list) {
      try {
        await item.handler(payload);
      } catch (err) {
        this.logger.error(`插件 ${item.pluginId} 的事件 ${event} 处理失败:`, err.stack || err);
      }
    }
  }

  async dispatchIncoming(message) {
    await this.emit('message', message);
    await this.emit(message?.groupId ? 'message.group' : 'message.private', message);
    const text = String(message?.text || '').trim();
    if (!text) return { ok: true, handled: false };
    const prefixes = [...this.config.command.prefixes].sort((a, b) => b.length - a.length);
    const prefix = prefixes.find((p) => text.startsWith(p));
    if (!prefix) return { ok: true, handled: false };
    const body = text.slice(prefix.length).trim();
    const match = body.match(/^(\S+)(?:\s+([\s\S]*))?$/);
    if (!match) return { ok: true, handled: false };
    const name = match[1].toLowerCase();
    const args = (match[2] || '').trim();
    if (RESERVED_COMMANDS.has(name)) {
      if (message.groupId || !this.isOwner(message)) {
        this.logger.debug?.(`忽略主人指令 ${name}（非主人或非私聊）`);
        return { ok: true, handled: false };
      }
      const startedAt = Date.now();
      try {
        const output = await this.runOwnerCommand(name, args, message);
        let replied = 0;
        if (output) {
          await this.adapter.sendMessage(message, output);
          replied = 1;
        }
        this.logger.info(`指令 ${prefix}${name} 命中本体 · ${replied ? '回复成功' : '处理成功（无回复）'} · 耗时 ${Date.now() - startedAt}ms`);
        return { ok: true, handled: true, command: name, pluginId: 'core' };
      } catch (err) {
        this.logger.error(`指令 ${prefix}${name} 命中本体 · 回复失败 · 耗时 ${Date.now() - startedAt}ms · ${err.message}`);
        this.logger.error(`主人指令 ${name} 执行失败:`, err.stack || err);
        return { ok: false, handled: true, command: name, pluginId: 'core', error: err.message };
      }
    }
    const cmd = this.commands.get(name);
    if (!cmd) return { ok: true, handled: false };
    if (this.isCommandDisabled(cmd.name)) {
      this.logger.debug?.(`指令 ${cmd.name} 已被主人关闭，忽略`);
      return { ok: true, handled: false, disabled: true };
    }
    const fromOwner = this.isOwner(message);
    if (cmd.permission && !fromOwner) {
      this.logger.debug?.(`指令 ${cmd.name} 需要主人权限，忽略该消息`);
      return { ok: true, handled: false, denied: true };
    }
    let replyCount = 0;
    const pluginLog = typeof this.logger.child === 'function' ? this.logger.child(`plugin:${cmd.pluginId}`) : this.logger;
    const helpers = {
      reply: (out) => {
        replyCount += 1;
        return this.adapter.sendMessage(message, String(out));
      },
      sendImage: (image) => {
        replyCount += 1;
        return this.adapter.sendImage ? this.adapter.sendImage(message, image) : this.adapter.sendMessage(message, `[图片：${image?.filename || 'image'}]`);
      },
      listCommands: () => this.listCommands(),
      listPlugins: () => this.listPlugins().filter((p) => p.enabled),
      isOwner: fromOwner,
    };
    const startedAt = Date.now();
    try {
      const result = await cmd.handler(message, args, helpers);
      if (typeof result === 'string' && result.trim()) await helpers.reply(result);
      else if (result && typeof result === 'object') {
        if (typeof result.text === 'string' && result.text.trim()) await helpers.reply(result.text);
        if (result.image) await helpers.sendImage(result.image);
      }
      pluginLog.info(`指令 ${prefix}${name} 命中插件 ${cmd.pluginId} · ${replyCount ? `回复成功（${replyCount} 条）` : '处理成功（无回复）'} · 耗时 ${Date.now() - startedAt}ms`);
      return { ok: true, handled: true, command: cmd.name, pluginId: cmd.pluginId };
    } catch (err) {
      pluginLog.error(`指令 ${prefix}${name} 命中插件 ${cmd.pluginId} · 回复失败 · 耗时 ${Date.now() - startedAt}ms · ${err.message}`);
      this.logger.error(`插件 ${cmd.pluginId} 的指令 ${cmd.name} 执行失败:`, err.stack || err);
      if (err?.code === 'ENOENT' && this.assetPacks) {
        try {
          await this.adapter.sendMessage(message, '这个游戏的素材包好像还没装好～去控制台「插件」页，点米游小管家卡片上的「设置」，在「游戏开关」里打开并下载素材吧。');
        } catch {
          // 提示发送失败时仍然返回原始错误，方便日志排查
        }
        return { ok: false, handled: true, command: cmd.name, pluginId: cmd.pluginId, error: err.message, missingAssets: true };
      }
      return { ok: false, handled: true, command: cmd.name, pluginId: cmd.pluginId, error: err.message };
    }
  }

  async dispatchEvent(event) {
    if (!event || typeof event !== 'object') return { ok: true, handled: false };
    const eventName = event.kind === 'notice' ? 'notice' : 'event';
    await this.emit(eventName, event);
    return { ok: true, handled: true };
  }

  listCommands() {
    return [...this.commands.values()]
      .filter((cmd) => !cmd.aliasOf)
      .map(({ handler, ...rest }) => ({ ...rest, disabled: this.isCommandDisabled(rest.name) }));
  }

  async runOwnerCommand(name, args) {
    if (name === '主人') return this.ownerHelpText();
    if (name === '插件') return this.handleOwnerPluginCommand(args);
    if (name === '指令') return this.handleOwnerCommandSwitch(args);
    return '';
  }

  ownerHelpText() {
    const owners = (this.config.access?.ownerUsers || []).map(String);
    return [
      '🐟 主人指令（仅主人私聊可用）',
      '',
      '· ~主人 — 看这条用法',
      '· ~插件 列表 / 停用 <插件id> / 启用 <插件id>',
      '· ~指令 列表 / 关闭 <指令名> / 开启 <指令名>',
      '',
      `当前主人（QQ / openid）：${owners.length ? owners.join('、') : '未设置（去控制台「QQ 接入 → 连接与白名单」里填主人 QQ 号或 openid）'}`,
      '提示：演练聊天（mock）默认视为主人；主人指令本身不会被关闭，修改立即生效并写回 config.json。',
    ].join('\n');
  }

  async handleOwnerPluginCommand(args) {
    const parts = String(args || '').split(/\s+/).filter(Boolean);
    const action = (parts.shift() || '列表').toLowerCase();
    if (['列表', 'list', 'ls'].includes(action)) {
      const plugins = this.listPlugins();
      const enabled = plugins.filter((p) => p.enabled).length;
      const lines = [`🐟 插件列表（${plugins.length} 个，已启用 ${enabled} 个）`];
      for (const p of plugins) {
        const state = p.enabled ? '✅ 启用' : (p.error ? '⚠️ 出错' : '⛔ 停用');
        lines.push(`· ${state} ${p.id}（${p.name}${p.version ? ` v${p.version}` : ''}）`);
      }
      lines.push('', '用法：~插件 停用 <插件id> / ~插件 启用 <插件id>');
      return lines.join('\n');
    }
    const enable = ['启用', '开启', 'enable', 'on'].includes(action);
    const disable = ['停用', '关闭', 'disable', 'off'].includes(action);
    if (!enable && !disable) return '用法：~插件 列表 / ~插件 停用 <插件id> / ~插件 启用 <插件id>';
    const target = parts.join(' ').trim();
    if (!target) return `要给哪个插件${enable ? '启用' : '停用'}呀？发 ~插件 列表 看插件 id～`;
    const plugins = this.listPlugins();
    const lowered = target.toLowerCase();
    const match = plugins.find((p) => p.id.toLowerCase() === lowered) || plugins.find((p) => p.name === target);
    if (!match) return `没找到插件「${target}」，发 ~插件 列表 看插件 id～`;
    if (match.enabled === enable) return `插件 ${match.id} 已经${enable ? '启用' : '停用'}了。`;
    const wasEnabled = match.enabled;
    const beforeDisabled = [...(this.config.plugins.disabled || [])];
    try {
      await this.setEnabled(match.id, enable);
      this.persistConfig();
    } catch (err) {
      this.config.plugins.disabled = beforeDisabled;
      try { await this.setEnabled(match.id, wasEnabled); } catch {}
      this.logger.error(`主人指令切换插件 ${match.id} 失败:`, err.stack || err);
      return `❌ 插件 ${match.id} ${enable ? '启用' : '停用'}失败：${err.message}`;
    }
    return `${enable ? '✅ 已启用' : '⛔ 已停用'}插件 ${match.id}（${match.name}），已写回 config.json。`;
  }

  async handleOwnerCommandSwitch(args) {
    const parts = String(args || '').split(/\s+/).filter(Boolean);
    const action = (parts.shift() || '列表').toLowerCase();
    if (['列表', 'list', 'ls'].includes(action)) {
      const commands = this.listCommands();
      const disabled = commands.filter((c) => c.disabled).map((c) => c.name);
      const lines = [`🐟 指令开关（共 ${commands.length} 个，已关闭 ${disabled.length} 个）`];
      lines.push(disabled.length ? `已关闭：${disabled.join('、')}` : '当前没有关闭的指令。');
      lines.push(`全部指令：${commands.map((c) => c.name).join('、') || '无'}`);
      lines.push('', '用法：~指令 关闭 <指令名> / ~指令 开启 <指令名>（别名也能认）');
      lines.push('主人指令（主人 / 插件 / 指令）不会被关闭。');
      return lines.join('\n');
    }
    const close = ['关闭', 'disable', 'off'].includes(action);
    const open = ['开启', '打开', 'enable', 'on'].includes(action);
    if (!close && !open) return '用法：~指令 列表 / ~指令 关闭 <指令名> / ~指令 开启 <指令名>';
    const target = parts.join(' ').trim().toLowerCase();
    if (!target) return `要给哪条指令${close ? '关闭' : '开启'}呀？发 ~指令 列表 看指令名～`;
    if (RESERVED_COMMANDS.has(target)) return '主人指令（主人 / 插件 / 指令）不能被关闭哦。';
    const cmd = this.commands.get(target);
    if (!cmd) return `没找到指令「${target}」呀，发 ~指令 列表 看有哪些～`;
    const currently = this.isCommandDisabled(cmd.name);
    if (currently === close) return `指令「${cmd.name}」已经${close ? '关闭' : '开启'}了。`;
    try {
      this.setCommandDisabled(cmd.name, close);
    } catch (err) {
      this.logger.error(`主人指令切换指令 ${cmd.name} 失败:`, err.stack || err);
      return `❌ 指令「${cmd.name}」${close ? '关闭' : '开启'}失败：${err.message}`;
    }
    return `${close ? '⛔ 已关闭' : '✅ 已开启'}指令「${cmd.name}」，已写回 config.json。`;
  }

  listPlugins() {
    return [...this.manifests.values()].map(({ manifest }) => {
      const state = this.states.get(manifest.id);
      return {
        id: manifest.id,
        name: manifest.name,
        version: manifest.version,
        apiVersion: manifest.apiVersion,
        description: manifest.description,
        hidden: manifest.hidden === true,
        author: manifest.author,
        license: manifest.license,
        homepage: manifest.homepage,
        category: manifest.category || '',
        source: this.pluginSource(
          this.manifests.get(manifest.id)?.dir || this.states.get(manifest.id)?.dir || '',
        ),
        permissions: manifest.permissions,
        configDefaults: manifest.configDefaults,
        pages: [...this.pages.values()].filter((p) => p.pluginId === manifest.id).map(({ slug, title, nav }) => ({ slug, title, nav })),
        enabled: Boolean(state?.enabled),
        loaded: Boolean(state?.loaded),
        error: state?.error || null,
      };
    });
  }

  listPages() {
    return [...this.pages.values()].map((page) => ({
      pluginId: page.pluginId,
      slug: page.slug,
      title: page.title,
      nav: page.nav,
      hidden: this.manifests.get(page.pluginId)?.manifest?.hidden === true,
      url: `/p/${encodeURIComponent(page.pluginId)}/${encodeURIComponent(page.slug)}`,
    }));
  }

  getPage(pluginId, slug) {
    return this.pages.get(`${pluginId}/${slug}`) || null;
  }

  matchRoute(pluginId, method, subpath) {
    const m = String(method || 'GET').toUpperCase();
    for (const route of this.routes) {
      if (route.pluginId !== pluginId || route.method !== m) continue;
      const match = route.regex.exec(subpath);
      if (!match) continue;
      const params = {};
      route.keys.forEach((k, i) => {
        try {
          params[k] = decodeURIComponent(match[i + 1]);
        } catch {
          params[k] = match[i + 1];
        }
      });
      return { route, params };
    }
    return null;
  }

  async shutdown() {
    for (const id of [...this.states.keys()]) await this.unloadPlugin(id);
  }
}
