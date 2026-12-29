import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const PACKAGE_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DEFAULT_HOST = '127.0.0.1';
const DEFAULT_PORT = 8730;
const HEALTH_POLL_MS = 400;
const DSH_DATA_SUBDIR = path.join('plugin-data', 'xiaoyu-bot');
const HOST_TOKEN_FILE = 'host-token';
export const HOST_RPC_CHANNEL = '/xiaoyu-bot';
const HOST_TOKEN_HEADER = 'x-xiaoyu-host-token';

function warn(message) {
  console.warn(`[xiaoyu-bot] ${message}`);
}

function info(message) {
  console.log(`[xiaoyu-bot] ${message}`);
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function firstValue(...values) {
  return values.find((value) => value !== undefined && value !== null && String(value).trim() !== '');
}

export function isInsideDirectory(parent, child) {
  const relative = path.relative(path.resolve(parent), path.resolve(child));
  return relative === '' || (relative !== '..' && !relative.startsWith(`..${path.sep}`) && !path.isAbsolute(relative));
}

export function resolveRuntimePaths({ config = {}, env = process.env, installRoot = PACKAGE_ROOT } = {}) {
  const explicitDataDir = firstValue(
    config.dataDir,
    env.XIAOYU_BOT_DATA_DIR,
    env.XIAOYU_BOT_DATA,
    env.MIYOUCABIN_DATA_DIR,
    env.MIYOUCABIN_DATA,
    env.YUCABIN_DATA_DIR,
    env.YUCABIN_DATA,
  );
  const explicitConfigPath = firstValue(
    config.configPath,
    env.XIAOYU_BOT_CONFIG,
    env.MIYOUCABIN_CONFIG,
    env.YUCABIN_CONFIG,
  );
  const dshHome = path.resolve(firstValue(env.DSH_HOME) || path.join(os.homedir(), '.dsh'));
  const dataDir = explicitDataDir ? path.resolve(String(explicitDataDir)) : path.join(dshHome, DSH_DATA_SUBDIR);
  const configPath = explicitConfigPath ? path.resolve(String(explicitConfigPath)) : path.join(dataDir, 'config.json');
  return {
    dshHome,
    dataDir,
    configPath,
    legacyDataDir: path.join(installRoot, 'data'),
    legacyConfigPath: path.join(installRoot, 'config.json'),
    explicitDataDir: Boolean(explicitDataDir),
    explicitConfigPath: Boolean(explicitConfigPath),
  };
}

export function resolveChildCwd({ installRoot = PACKAGE_ROOT, dataDir, dshHome, home = os.homedir() } = {}) {
  for (const candidate of [dataDir, dshHome, home, os.tmpdir()]) {
    if (candidate && !isInsideDirectory(installRoot, candidate)) return path.resolve(candidate);
  }
  return path.resolve(os.tmpdir());
}

export async function migrateLegacyRuntimeFiles({
  installRoot = PACKAGE_ROOT,
  dataDir,
  configPath,
  migrateData = true,
  migrateConfig = true,
} = {}) {
  const legacyDataDir = path.join(installRoot, 'data');
  const legacyConfigPath = path.join(installRoot, 'config.json');
  const result = { migratedData: false, migratedConfig: false };

  if (migrateData && dataDir && path.resolve(legacyDataDir) !== path.resolve(dataDir) && fs.existsSync(legacyDataDir)) {
    try {
      fs.mkdirSync(path.dirname(dataDir), { recursive: true });
      if (!fs.existsSync(dataDir)) {
        try {
          fs.renameSync(legacyDataDir, dataDir);
        } catch {
          await fs.promises.cp(legacyDataDir, dataDir, { recursive: true, force: false, errorOnExist: false });
        }
      } else {
        await fs.promises.cp(legacyDataDir, dataDir, { recursive: true, force: false, errorOnExist: false });
      }
      result.migratedData = true;
    } catch (error) {
      warn(`failed to migrate legacy data to ${dataDir}: ${error.message}`);
    }
  }

  if (
    migrateConfig
    && configPath
    && path.resolve(legacyConfigPath) !== path.resolve(configPath)
    && fs.existsSync(legacyConfigPath)
    && !fs.existsSync(configPath)
  ) {
    try {
      fs.mkdirSync(path.dirname(configPath), { recursive: true });
      fs.copyFileSync(legacyConfigPath, configPath);
      result.migratedConfig = true;
    } catch (error) {
      warn(`failed to migrate legacy config to ${configPath}: ${error.message}`);
    }
  }

  return result;
}

async function isHealthy(baseUrl) {
  try {
    const response = await fetch(`${baseUrl}/healthz`, { signal: AbortSignal.timeout(800) });
    return response.ok;
  } catch {
    return false;
  }
}

export function ensureHostToken(dataDir) {
  fs.mkdirSync(dataDir, { recursive: true });
  const tokenPath = path.join(dataDir, HOST_TOKEN_FILE);
  try {
    const existing = fs.readFileSync(tokenPath, 'utf8').trim();
    if (existing.length >= 32) {
      try { fs.chmodSync(tokenPath, 0o600); } catch {}
      return existing;
    }
  } catch {}
  const token = crypto.randomBytes(32).toString('hex');
  const tempPath = `${tokenPath}.tmp-${process.pid}`;
  fs.writeFileSync(tempPath, `${token}\n`, { mode: 0o600 });
  fs.renameSync(tempPath, tokenPath);
  try { fs.chmodSync(tokenPath, 0o600); } catch {}
  return token;
}

function hostBridgeRequest(endpoint, payload) {
  const body = payload && typeof payload === 'object' ? payload : {};
  switch (endpoint) {
    case 'state':
      return { method: 'GET', path: '/api/host/state' };
    case 'saveSettings':
      return { method: 'POST', path: '/api/host/settings', body };
    case 'setAdminToken':
      return { method: 'POST', path: '/api/host/admin-token', body };
    case 'cardArtConfig':
      return { method: 'POST', path: '/api/host/card-art/config', body };
    case 'cardArtUpload':
      return { method: 'POST', path: '/api/host/card-art/upload', body };
    case 'cardArtRemove':
      return { method: 'POST', path: '/api/host/card-art/remove', body };
    case 'cardArtRestore':
      return { method: 'POST', path: '/api/host/card-art/restore', body };
    case 'cardArtImage': {
      const id = typeof body.id === 'string' ? body.id : '';
      return { method: 'GET', path: `/api/host/card-art/image?id=${encodeURIComponent(id)}` };
    }
    default:
      return null;
  }
}

export function createHostRpcHandler({ baseUrl, getToken, fetchImpl = globalThis.fetch }) {
  const root = String(baseUrl).replace(/\/+$/, '');
  return async function handleHostRpc(endpoint, payload, signal) {
    try {
      const token = await getToken();
      if (!token) {
        return { ok: false, error: { code: 'XIAOYU_HOST_TOKEN_MISSING', message: '宿主桥接凭据还没准备好' } };
      }
      const request = hostBridgeRequest(endpoint, payload);
      if (!request) {
        return { ok: false, error: { code: 'XIAOYU_RPC_UNKNOWN', message: `未知的小鱼机器人接口：${String(endpoint)}` } };
      }
      const headers = { [HOST_TOKEN_HEADER]: token };
      const init = { method: request.method, headers, signal };
      if (request.body !== undefined) {
        headers['content-type'] = 'application/json';
        init.body = JSON.stringify(request.body);
      }
      const response = await fetchImpl(`${root}${request.path}`, init);
      let data = null;
      try { data = await response.json(); } catch {}
      if (!response.ok) {
        return {
          ok: false,
          error: {
            code: `XIAOYU_HTTP_${response.status}`,
            message: (data && data.error) || `小鱼机器人返回 ${response.status}`,
          },
        };
      }
      if (!data || data.ok === false) {
        return {
          ok: false,
          error: { code: 'XIAOYU_API_ERROR', message: (data && data.error) || '小鱼机器人返回了失败结果' },
        };
      }
      return { ok: true, value: data };
    } catch (error) {
      return {
        ok: false,
        error: {
          code: error && error.name === 'AbortError' ? 'XIAOYU_ABORTED' : 'XIAOYU_BRIDGE_FAILED',
          message: (error && error.message) || String(error),
        },
      };
    }
  };
}

export const inject = [];

export function apply(ctx, config = {}) {
  const configuredDir = [
    config.xiaoyuBotDir,
    config.miyoucabinDir,
    process.env.XIAOYU_BOT_DIR,
    process.env.MIYOUCABIN_DIR,
    process.env.YUCABIN_DIR,
  ].find((value) => value);
  const installRoot = configuredDir ? path.resolve(String(configuredDir)) : PACKAGE_ROOT;
  const cliPath = path.join(installRoot, 'src', 'cli.mjs');
  const host = String(config.host || process.env.XIAOYU_BOT_HOST || process.env.MIYOUCABIN_HOST || DEFAULT_HOST);
  const port = Number(config.port || process.env.XIAOYU_BOT_PORT || process.env.MIYOUCABIN_PORT || DEFAULT_PORT);
  const localHost = host === '0.0.0.0' || host === '::' ? '127.0.0.1' : host;
  const baseUrl = `http://${localHost}:${port}`;
  const autoStart = config.autoStart !== false;
  const waitMs = Math.min(Math.max(Number(config.waitMs) || 20000, 1000), 120000);
  const runtime = resolveRuntimePaths({ config, env: process.env, installRoot });
  let hostToken = '';
  const getHostToken = () => {
    if (!hostToken) hostToken = ensureHostToken(runtime.dataDir);
    return hostToken;
  };

  let stopped = false;
  let child = null;
  let exitHook = null;

  const cleanup = () => {
    stopped = true;
    if (exitHook) {
      process.off('exit', exitHook);
      exitHook = null;
    }
    const current = child;
    child = null;
    if (!current || current.exitCode !== null) return;
    try {
      current.kill('SIGTERM');
    } catch {}
    const force = setTimeout(() => {
      try {
        if (current.exitCode === null) current.kill('SIGKILL');
      } catch {}
    }, 3000);
    force.unref?.();
  };

  ctx.on('dispose', cleanup);

  try {
    if (typeof ctx.inject === 'function') {
      ctx.inject(['connection'], (connectionCtx) => {
        const connection = connectionCtx && connectionCtx.connection;
        const rpc = connection && connection.rpc;
        if (!rpc || typeof rpc.handle !== 'function') {
          warn('connection.rpc.handle is unavailable; DSH settings bridge disabled.');
          return;
        }
        const handler = createHostRpcHandler({ baseUrl, getToken: getHostToken });
        const register = () => rpc.handle(HOST_RPC_CHANNEL, handler, { authority: 'loopback' });
        if (typeof connectionCtx.effect === 'function') {
          connectionCtx.effect(register);
        } else {
          register();
        }
      });
    }
  } catch (error) {
    warn(`failed to register DSH RPC bridge: ${error.message}`);
  }

  if (!autoStart) {
    info(`autoStart disabled; console is expected at ${baseUrl}/console/`);
    return;
  }
  if (!fs.existsSync(cliPath)) {
    warn(`XiaoyuBot source was not found at ${installRoot}; set xiaoyuBotDir or XIAOYU_BOT_DIR.`);
    return;
  }
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    warn(`invalid port: ${port}`);
    return;
  }

  exitHook = cleanup;
  process.on('exit', exitHook);

  (async () => {
    if (await isHealthy(baseUrl)) {
      info(`already running at ${baseUrl}/console/`);
      return;
    }
    if (stopped) return;
    const migrated = await migrateLegacyRuntimeFiles({
      installRoot,
      dataDir: runtime.dataDir,
      configPath: runtime.configPath,
      migrateData: !runtime.explicitDataDir,
      migrateConfig: !runtime.explicitConfigPath,
    });
    if (migrated.migratedData || migrated.migratedConfig) {
      info(`migrated legacy runtime files to ${runtime.dataDir}`);
    }
    fs.mkdirSync(runtime.dataDir, { recursive: true });
    const cwd = resolveChildCwd({ installRoot, dataDir: runtime.dataDir, dshHome: runtime.dshHome });
    fs.mkdirSync(cwd, { recursive: true });
    const env = {
      ...process.env,
      XIAOYU_BOT_HOST: host,
      XIAOYU_BOT_PORT: String(port),
      XIAOYU_BOT_DATA_DIR: runtime.dataDir,
      XIAOYU_BOT_CONFIG: runtime.configPath,
    };
    try {
      env.XIAOYU_BOT_HOST_TOKEN = getHostToken();
    } catch (error) {
      warn(`failed to prepare host bridge token: ${error.message}`);
    }
    const adminToken = process.env.XIAOYU_BOT_ADMIN_TOKEN || process.env.MIYOUCABIN_ADMIN_TOKEN;
    if (adminToken) env.XIAOYU_BOT_ADMIN_TOKEN = adminToken;

    const launched = spawn(process.execPath, [cliPath, 'start'], {
      cwd,
      env,
      stdio: config.inheritStdio === true ? 'inherit' : ['ignore', 'ignore', 'inherit'],
    });
    child = launched;
    launched.once('error', (error) => {
      if (!stopped) warn(`failed to start: ${error.message}`);
    });
    launched.once('exit', (code) => {
      if (child === launched) child = null;
      if (!stopped && code !== 0) warn(`process exited before it became ready (code ${code}).`);
    });

    const deadline = Date.now() + waitMs;
    while (!stopped && Date.now() < deadline) {
      if (await isHealthy(baseUrl)) {
        if (!stopped) info(`ready at ${baseUrl}/console/`);
        return;
      }
      if (child !== launched) return;
      await sleep(HEALTH_POLL_MS);
    }
    if (!stopped) {
      warn(`did not become healthy within ${waitMs}ms; check whether port ${port} is already in use.`);
    }
  })().catch((error) => {
    if (!stopped) warn(`startup failed: ${error.message}`);
  });
}
