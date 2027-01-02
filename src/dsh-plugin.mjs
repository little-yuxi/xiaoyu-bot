import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFile, spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';

const PACKAGE_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DEFAULT_HOST = '127.0.0.1';
const DEFAULT_PORT = 8730;
const HEALTH_POLL_MS = 400;
const PROBE_TIMEOUT_MS = 800;
const DSH_DATA_SUBDIR = path.join('plugin-data', 'xiaoyu-bot');
const execFileAsync = promisify(execFile);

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

export function readPackageVersion(installRoot = PACKAGE_ROOT) {
  try {
    return String(JSON.parse(fs.readFileSync(path.join(installRoot, 'package.json'), 'utf8')).version || '').trim();
  } catch {
    return '';
  }
}

export function isXiaoyuBotCommandLine(commandLine) {
  const line = String(commandLine || '').replace(/\\/g, '/').toLowerCase();
  const looksLikeEntry = line.includes('cli.mjs') && /(^|[\s"'])start([\s"']|$)/.test(line);
  const looksLikePackage = line.includes('xiaoyu-bot') || line.includes('miyoucabin');
  return looksLikeEntry && looksLikePackage;
}

export async function probeRunningBot(baseUrl, { timeoutMs = PROBE_TIMEOUT_MS, fetchImpl = fetch } = {}) {
  try {
    const response = await fetchImpl(`${baseUrl}/healthz`, { signal: AbortSignal.timeout(timeoutMs) });
    let payload = null;
    try {
      payload = await response.json();
    } catch {}
    if (response.ok && payload && payload.name === 'xiaoyu-bot') {
      return {
        state: 'xiaoyu-bot',
        status: response.status,
        version: typeof payload.version === 'string' ? payload.version.trim() : '',
      };
    }
    return { state: 'foreign', status: response.status, version: '' };
  } catch {
    return { state: 'absent', status: 0, version: '' };
  }
}

function findWindowsListener(port) {
  const script = [
    `$c = Get-NetTCPConnection -State Listen -LocalPort ${Number(port)} -ErrorAction SilentlyContinue | Select-Object -First 1`,
    'if ($null -eq $c) { return }',
    '$p = Get-CimInstance Win32_Process -Filter "ProcessId=$($c.OwningProcess)" -ErrorAction SilentlyContinue',
    'if ($p) { @{ pid = [int]$p.ProcessId; commandLine = [string]$p.CommandLine } | ConvertTo-Json -Compress }',
  ].join('; ');
  return execFileAsync('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', script], {
    timeout: 8000,
    windowsHide: true,
    maxBuffer: 1024 * 1024,
  }).then(({ stdout }) => {
    const text = String(stdout || '').replace(/^\uFEFF/, '').trim();
    if (!text) return null;
    const parsed = JSON.parse(text);
    const pid = Number(parsed.pid);
    return Number.isInteger(pid) && pid > 0
      ? { pid, commandLine: String(parsed.commandLine || '') }
      : null;
  }).catch(() => null);
}

function findLinuxListener(port) {
  const portHex = Number(port).toString(16).toUpperCase().padStart(4, '0');
  const inodes = new Set();
  for (const file of ['/proc/net/tcp', '/proc/net/tcp6']) {
    let content;
    try {
      content = fs.readFileSync(file, 'utf8');
    } catch {
      continue;
    }
    for (const line of content.split('\n').slice(1)) {
      const fields = line.trim().split(/\s+/);
      if (fields.length < 10) continue;
      if (fields[3] !== '0A') continue;
      const localPort = fields[1].split(':')[1];
      if (localPort && localPort.toUpperCase() === portHex) inodes.add(fields[9]);
    }
  }
  if (inodes.size === 0) return null;
  let pids;
  try {
    pids = fs.readdirSync('/proc').filter((entry) => /^\d+$/.test(entry));
  } catch {
    return null;
  }
  for (const pidText of pids) {
    let fds;
    try {
      fds = fs.readdirSync(`/proc/${pidText}/fd`);
    } catch {
      continue;
    }
    for (const fd of fds) {
      try {
        const target = fs.readlinkSync(`/proc/${pidText}/fd/${fd}`);
        const match = /^socket:\[(\d+)\]$/.exec(target);
        if (!match || !inodes.has(match[1])) continue;
        const commandLine = fs.readFileSync(`/proc/${pidText}/cmdline`, 'utf8').replace(/\0/g, ' ').trim();
        return { pid: Number(pidText), commandLine };
      } catch {}
    }
  }
  return null;
}

async function findLsofListener(port) {
  try {
    const { stdout } = await execFileAsync('lsof', ['-nP', `-iTCP:${port}`, '-sTCP:LISTEN', '-t'], { timeout: 5000 });
    const pid = Number(String(stdout || '').trim().split(/\s+/)[0]);
    if (!Number.isInteger(pid) || pid <= 0) return null;
    const ps = await execFileAsync('ps', ['-p', String(pid), '-o', 'command='], { timeout: 5000 }).catch(() => ({ stdout: '' }));
    return { pid, commandLine: String(ps.stdout || '').trim() };
  } catch {
    return null;
  }
}

export async function findListenerProcess(port) {
  if (process.platform === 'win32') return findWindowsListener(port);
  if (process.platform === 'linux') return findLinuxListener(port);
  return findLsofListener(port);
}

export async function stopStaleInstance({
  port,
  baseUrl,
  timeoutMs = 5000,
  findListener = findListenerProcess,
  probe = probeRunningBot,
  kill = (pid, signal) => process.kill(pid, signal),
} = {}) {
  const listener = await findListener(port);
  if (!listener) {
    warn(`port ${port} is occupied, but the listening process could not be identified; leaving it alone.`);
    return false;
  }
  if (!isXiaoyuBotCommandLine(listener.commandLine)) {
    warn(`port ${port} is occupied by another process (PID ${listener.pid}); leaving it alone.`);
    return false;
  }
  info(`stopping old XiaoyuBot process (PID ${listener.pid})`);
  try {
    kill(listener.pid, 'SIGTERM');
  } catch (error) {
    if (error && error.code !== 'ESRCH') {
      warn(`failed to stop old XiaoyuBot process (PID ${listener.pid}): ${error.message}`);
      return false;
    }
  }
  const waitGone = async (ms) => {
    const deadline = Date.now() + ms;
    while (Date.now() < deadline) {
      const running = await probe(baseUrl);
      if (running.state === 'absent') return true;
      await sleep(200);
    }
    return false;
  };
  if (await waitGone(timeoutMs)) return true;
  try {
    kill(listener.pid, 'SIGKILL');
  } catch {}
  if (await waitGone(2000)) return true;
  warn(`old XiaoyuBot process (PID ${listener.pid}) did not stop in time.`);
  return false;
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
      let kill;
      let giveUp;
      const finish = () => {
        if (settled) return;
        settled = true;
        clearTimeout(force);
        clearTimeout(kill);
        clearTimeout(giveUp);
        resolve();
      };
      current.once('exit', finish);
      if (current.connected) {
        try {
          current.send({ type: 'xiaoyu-bot:shutdown' });
        } catch {}
      }
      force = setTimeout(() => {
        try {
          if (current.exitCode === null && current.signalCode === null) current.kill('SIGTERM');
        } catch {}
      }, 1500);
      kill = setTimeout(() => {
        try {
          if (current.exitCode === null && current.signalCode === null) current.kill('SIGKILL');
        } catch {}
      }, 4000);
      giveUp = setTimeout(finish, 6000);
      force.unref?.();
      kill.unref?.();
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
    const running = await probeRunningBot(baseUrl);
    if (running.state === 'foreign') {
      warn(`port ${port} is already in use by another service at ${baseUrl}; not starting XiaoyuBot.`);
      return;
    }
    if (running.state === 'xiaoyu-bot') {
      const installedVersion = readPackageVersion(installRoot);
      const runningVersion = running.version || 'unknown';
      if (!installedVersion || runningVersion === installedVersion) {
        info(`already running at ${baseUrl}/console/ (v${runningVersion})`);
        return;
      }
      warn(`found XiaoyuBot v${runningVersion} at ${baseUrl}, installed v${installedVersion}; restarting it`);
      if (!(await stopStaleInstance({ port, baseUrl })) || stopped) return;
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

    const launchStdio = config.inheritStdio === true
      ? ['inherit', 'inherit', 'inherit', 'ipc']
      : ['ignore', 'ignore', 'inherit', 'ipc'];
    const launched = spawn(process.execPath, [cliPath, 'start'], {
      cwd,
      env,
      stdio: launchStdio,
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
      if ((await probeRunningBot(baseUrl)).state === 'xiaoyu-bot') {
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
