import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL, fileURLToPath } from 'node:url';
import { resolveWithin } from './storage.mjs';

const API_VERSIONS = new Set(['1']);
const VALID_METHODS = new Set(['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'HEAD']);

function normalizeManifest(raw, dir) {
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
    author: typeof raw.author === 'string' ? raw.author : '',
    license: typeof raw.license === 'string' ? raw.license : '',
    homepage: typeof raw.homepage === 'string' ? raw.homepage : '',
    entry: raw.entry.trim(),
    permissions: Array.isArray(raw.permissions) ? [...new Set(raw.permissions.map(String))] : [],
    configDefaults: raw.configDefaults && typeof raw.configDefaults === 'object' ? raw.configDefaults : {},
    contributes: raw.contributes && typeof raw.contributes === 'object' ? raw.contributes : {},
  };
}

export class PluginHost {
  constructor({ root, pluginsDir, config, storage, scheduler, adapter, logger, version }) {
    this.root = root;
    this.pluginsDir = path.resolve(root, pluginsDir);
    this.config = config;
    this.storage = storage;
    this.scheduler = scheduler;
    this.adapter = adapter;
    this.logger = logger;
    this.version = version;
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
    if (!fs.existsSync(this.pluginsDir)) return [];
    for (const entry of fs.readdirSync(this.pluginsDir, { withFileTypes: true })) {
      if (!entry.isDirectory() || entry.name.startsWith('.')) continue;
      const dir = path.join(this.pluginsDir, entry.name);
      const file = path.join(dir, 'plugin.json');
      if (!fs.existsSync(file)) continue;
      try {
        const manifest = normalizeManifest(JSON.parse(fs.readFileSync(file, 'utf8')), dir);
        if (this.manifests.has(manifest.id)) throw new Error(`插件 id 重复: ${manifest.id}`);
        this.manifests.set(manifest.id, { manifest, dir });
        if (!this.states.has(manifest.id)) {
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

  isAllowedByConfig(id) {
    return !this.config.plugins.disabled.includes(id);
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
      async fetch(url, init = {}) {
        ensure('network:http');
        const signal = init.signal || AbortSignal.timeout(15000);
        return fetch(url, { ...init, signal });
      },
      listCommands: () => this.listCommands(),
      listPlugins: () => this.listPlugins().filter((p) => p.enabled),
      manifest: JSON.parse(JSON.stringify(manifest)),
    };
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
    const cmd = this.commands.get(name);
    if (!cmd) return { ok: true, handled: false };
    const helpers = {
      reply: (out) => this.adapter.sendMessage(message, String(out)),
      sendImage: (image) => this.adapter.sendImage ? this.adapter.sendImage(message, image) : this.adapter.sendMessage(message, `[图片：${image?.filename || 'image'}]`),
      listCommands: () => this.listCommands(),
      listPlugins: () => this.listPlugins().filter((p) => p.enabled),
    };
    try {
      const result = await cmd.handler(message, args, helpers);
      if (typeof result === 'string' && result.trim()) await helpers.reply(result);
      else if (result && typeof result === 'object') {
        if (typeof result.text === 'string' && result.text.trim()) await helpers.reply(result.text);
        if (result.image) await helpers.sendImage(result.image);
      }
      return { ok: true, handled: true, command: cmd.name, pluginId: cmd.pluginId };
    } catch (err) {
      this.logger.error(`插件 ${cmd.pluginId} 的指令 ${cmd.name} 执行失败:`, err.stack || err);
      return { ok: false, handled: true, command: cmd.name, pluginId: cmd.pluginId, error: err.message };
    }
  }

  listCommands() {
    return [...this.commands.values()]
      .filter((cmd) => !cmd.aliasOf)
      .map(({ handler, ...rest }) => ({ ...rest }));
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
        author: manifest.author,
        license: manifest.license,
        homepage: manifest.homepage,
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
