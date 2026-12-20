import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const PACKAGE_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DEFAULT_HOST = '127.0.0.1';
const DEFAULT_PORT = 8730;
const HEALTH_POLL_MS = 400;

function warn(message) {
  console.warn(`[miyoucabin] ${message}`);
}

function info(message) {
  console.log(`[miyoucabin] ${message}`);
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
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
  const installRoot = config.miyoucabinDir ? path.resolve(String(config.miyoucabinDir)) : PACKAGE_ROOT;
  const cliPath = path.join(installRoot, 'src', 'cli.mjs');
  const host = String(config.host || process.env.MIYOUCABIN_HOST || DEFAULT_HOST);
  const port = Number(config.port || process.env.MIYOUCABIN_PORT || DEFAULT_PORT);
  const localHost = host === '0.0.0.0' || host === '::' ? '127.0.0.1' : host;
  const baseUrl = `http://${localHost}:${port}`;
  const autoStart = config.autoStart !== false;
  const waitMs = Math.min(Math.max(Number(config.waitMs) || 20000, 1000), 120000);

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

  if (!autoStart) {
    info(`autoStart disabled; console is expected at ${baseUrl}/console/`);
    return;
  }
  if (!fs.existsSync(cliPath)) {
    warn(`MiyouCabin source was not found at ${installRoot}; set miyoucabinDir or MIYOUCABIN_DIR.`);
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
    const env = {
      ...process.env,
      MIYOUCABIN_HOST: host,
      MIYOUCABIN_PORT: String(port),
    };
    const dataDir = config.dataDir ?? process.env.MIYOUCABIN_DATA_DIR;
    if (dataDir) env.MIYOUCABIN_DATA_DIR = path.resolve(String(dataDir));
    const configPath = config.configPath ?? process.env.MIYOUCABIN_CONFIG;
    if (configPath) env.MIYOUCABIN_CONFIG = path.resolve(String(configPath));
    if (process.env.MIYOUCABIN_ADMIN_TOKEN) env.MIYOUCABIN_ADMIN_TOKEN = process.env.MIYOUCABIN_ADMIN_TOKEN;

    const launched = spawn(process.execPath, [cliPath, 'start'], {
      cwd: installRoot,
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
