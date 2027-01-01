import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const PACKAGE_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DEFAULT_HOST = '127.0.0.1';
const DEFAULT_PORT = 8730;
const HEALTH_POLL_MS = 400;
const DSH_DATA_SUBDIR = path.join('plugin-data', 'xiaoyu-bot');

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

export function resolveConfiguredHost(config = {}, env = process.env) {
  const value = firstValue(config.host, env.XIAOYU_BOT_HOST, env.MIYOUCABIN_HOST, env.YUCABIN_HOST);
  return value ? String(value).trim() : '';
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
  const configuredHost = resolveConfiguredHost(config, process.env);
  const host = configuredHost || DEFAULT_HOST;
  const port = Number(config.port || process.env.XIAOYU_BOT_PORT || process.env.MIYOUCABIN_PORT || DEFAULT_PORT);
  const localHost = !configuredHost || host === '0.0.0.0' || host === '::' ? '127.0.0.1' : host;
  const baseUrl = `http://${localHost}:${port}`;
  const autoStart = config.autoStart !== false;
  const waitMs = Math.min(Math.max(Number(config.waitMs) || 20000, 1000), 120000);

  let stopped = false;
  let child = null;
  let exitHook = null;

  const cleanup = async () => {
    stopped = true;
    if (exitHook) {
      process.off('exit', exitHook);
      exitHook = null;
    }
    const current = child;
    child = null;
    if (!current || current.exitCode !== null || current.signalCode !== null) return;
    await new Promise((resolve) => {
      let settled = false;
      let force;
      let giveUp;
      const finish = () => {
        if (settled) return;
        settled = true;
        clearTimeout(force);
        clearTimeout(giveUp);
        resolve();
      };
      current.once('exit', finish);
      try {
        current.kill('SIGTERM');
      } catch {}
      force = setTimeout(() => {
        try {
          if (current.exitCode === null && current.signalCode === null) current.kill('SIGKILL');
        } catch {}
      }, 3000);
      giveUp = setTimeout(finish, 6000);
      force.unref?.();
      giveUp.unref?.();
    });
  };

  // DSH 当前的 Cordis 没有 dispose 事件；清理必须登记为 effect 才会在插件停用时执行。
  if (typeof ctx.effect === 'function') {
    ctx.effect(() => cleanup, 'xiaoyu-bot process');
  } else {
    ctx.on('dispose', cleanup);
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
    const runtime = resolveRuntimePaths({ config, env: process.env, installRoot });
    const migrated = await migrateLegacyRuntimeFiles({
      installRoot,
      dataDir: runtime.dataDir,
      configPath: runtime.configPath,
      migrateData: !runtime.explicitDataDir,
      migrateConfig: !runtime.explicitConfigPath,
    });
    if (stopped) return;
    if (migrated.migratedData || migrated.migratedConfig) {
      info(`migrated legacy runtime files to ${runtime.dataDir}`);
    }
    fs.mkdirSync(runtime.dataDir, { recursive: true });
    const cwd = resolveChildCwd({ installRoot, dataDir: runtime.dataDir, dshHome: runtime.dshHome });
    fs.mkdirSync(cwd, { recursive: true });
    const env = {
      ...process.env,
      XIAOYU_BOT_PORT: String(port),
      XIAOYU_BOT_DATA_DIR: runtime.dataDir,
      XIAOYU_BOT_CONFIG: runtime.configPath,
    };
    // 未显式配置监听地址时不写 XIAOYU_BOT_HOST，让 config.json 的 server.host 说了算，
    // 这样控制台里的「开启手机访问」开关才能在重启后继续生效。
    if (configuredHost) env.XIAOYU_BOT_HOST = configuredHost;
    else {
      delete env.XIAOYU_BOT_HOST;
      delete env.MIYOUCABIN_HOST;
      delete env.YUCABIN_HOST;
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
