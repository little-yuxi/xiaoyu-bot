import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import {
  apply,
  isXiaoyuBotCommandLine,
  migrateLegacyRuntimeFiles,
  probeRunningBot,
  readPackageVersion,
  resolveChildCwd,
  resolveRuntimePaths,
} from '../src/dsh-plugin.mjs';

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

function pickFreePort() {
  return new Promise((resolve, reject) => {
    const probe = net.createServer();
    probe.once('error', reject);
    probe.listen(0, '127.0.0.1', () => {
      const { port } = probe.address();
      probe.close((error) => (error ? reject(error) : resolve(port)));
    });
  });
}

async function waitFor(check, timeoutMs, message) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    if (await check()) return;
    await new Promise((resolve) => setTimeout(resolve, 200));
  }
  throw new Error(message);
}

function fakeContext() {
  const disposers = [];
  return {
    effect(execute) {
      const disposer = execute();
      if (typeof disposer === 'function') disposers.push(disposer);
      return disposer;
    },
    async dispose() {
      for (const disposer of disposers.splice(0).reverse()) {
        await disposer();
      }
    },
  };
}

test('DSH plugin applies autoStart=false without starting a child process', () => {
  const ctx = fakeContext();
  assert.doesNotThrow(() => apply(ctx, { autoStart: false, port: 1 }));
  assert.equal(typeof ctx.dispose, 'function');
  ctx.dispose();
});

test('DSH plugin refuses an invalid port without throwing', () => {
  const ctx = fakeContext();
  assert.doesNotThrow(() => apply(ctx, { port: 0 }));
  ctx.dispose();
});

test('DSH plugin defaults data and config outside the package', () => {
  const dshHome = path.join(os.tmpdir(), 'xiaoyu-bot-dsh-home-example');
  const installRoot = path.join(os.tmpdir(), 'xiaoyu-bot-install-root-example');
  const runtime = resolveRuntimePaths({ env: { DSH_HOME: dshHome }, installRoot });
  assert.equal(runtime.dataDir, path.join(dshHome, 'plugin-data', 'xiaoyu-bot'));
  assert.equal(runtime.configPath, path.join(runtime.dataDir, 'config.json'));
  assert.equal(runtime.explicitDataDir, false);
  assert.equal(runtime.explicitConfigPath, false);
});

test('DSH plugin keeps explicit config and environment paths', () => {
  const dshHome = path.join(os.tmpdir(), 'xiaoyu-bot-dsh-home-precedence');
  const configData = path.join(os.tmpdir(), 'xiaoyu-bot-config-data');
  const configPath = path.join(os.tmpdir(), 'xiaoyu-bot-config-file.json');
  const runtime = resolveRuntimePaths({
    config: { dataDir: configData, configPath },
    env: {
      DSH_HOME: dshHome,
      XIAOYU_BOT_DATA_DIR: path.join(os.tmpdir(), 'xiaoyu-bot-env-data'),
      XIAOYU_BOT_CONFIG: path.join(os.tmpdir(), 'xiaoyu-bot-env-config.json'),
    },
    installRoot: path.join(os.tmpdir(), 'xiaoyu-bot-install-root-example'),
  });
  assert.equal(runtime.dataDir, configData);
  assert.equal(runtime.configPath, configPath);
  assert.equal(runtime.explicitDataDir, true);
  assert.equal(runtime.explicitConfigPath, true);
});

test('DSH plugin starts the child outside the package directory', () => {
  const installRoot = path.join(os.tmpdir(), 'xiaoyu-bot-install-root');
  const dshHome = path.join(os.tmpdir(), 'xiaoyu-bot-dsh-home');
  const packagedData = path.join(installRoot, 'data');
  assert.equal(
    resolveChildCwd({ installRoot, dataDir: path.join(dshHome, 'plugin-data', 'xiaoyu-bot'), dshHome }),
    path.join(dshHome, 'plugin-data', 'xiaoyu-bot'),
  );
  assert.equal(resolveChildCwd({ installRoot, dataDir: packagedData, dshHome }), dshHome);
  const fallbackHome = path.join(os.tmpdir(), 'xiaoyu-bot-user-home');
  assert.equal(
    resolveChildCwd({ installRoot, dataDir: packagedData, dshHome: path.join(installRoot, 'home'), home: fallbackHome }),
    fallbackHome,
  );
});

test('DSH plugin migrates legacy data and config out of the package', async () => {
  const installRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'xiaoyu-bot-legacy-'));
  const dshHome = fs.mkdtempSync(path.join(os.tmpdir(), 'xiaoyu-bot-dsh-'));
  try {
    fs.mkdirSync(path.join(installRoot, 'data', 'plugins'), { recursive: true });
    fs.writeFileSync(path.join(installRoot, 'data', 'admin-token'), 'legacy-token');
    fs.writeFileSync(path.join(installRoot, 'data', 'plugins', 'p.json'), '{"ok":true}');
    fs.writeFileSync(path.join(installRoot, 'config.json'), '{"old":true}');
    const runtime = resolveRuntimePaths({ env: { DSH_HOME: dshHome }, installRoot });
    const result = await migrateLegacyRuntimeFiles({
      installRoot,
      dataDir: runtime.dataDir,
      configPath: runtime.configPath,
    });
    assert.equal(result.migratedData, true);
    assert.equal(result.migratedConfig, true);
    assert.equal(fs.readFileSync(path.join(runtime.dataDir, 'admin-token'), 'utf8'), 'legacy-token');
    assert.equal(fs.readFileSync(path.join(runtime.dataDir, 'plugins', 'p.json'), 'utf8'), '{"ok":true}');
    assert.equal(fs.readFileSync(runtime.configPath, 'utf8'), '{"old":true}');
  } finally {
    fs.rmSync(installRoot, { recursive: true, force: true });
    fs.rmSync(dshHome, { recursive: true, force: true });
  }
});

test('DSH plugin migration keeps files that already exist in the new data directory', async () => {
  const installRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'xiaoyu-bot-legacy-merge-'));
  const dshHome = fs.mkdtempSync(path.join(os.tmpdir(), 'xiaoyu-bot-dsh-merge-'));
  try {
    const runtime = resolveRuntimePaths({ env: { DSH_HOME: dshHome }, installRoot });
    fs.mkdirSync(runtime.dataDir, { recursive: true });
    fs.writeFileSync(path.join(runtime.dataDir, 'admin-token'), 'new-token');
    fs.writeFileSync(runtime.configPath, '{"new":true}');
    fs.mkdirSync(path.join(installRoot, 'data'), { recursive: true });
    fs.writeFileSync(path.join(installRoot, 'data', 'admin-token'), 'old-token');
    fs.writeFileSync(path.join(installRoot, 'data', 'extra.txt'), 'extra');
    fs.writeFileSync(path.join(installRoot, 'config.json'), '{"old":true}');
    const result = await migrateLegacyRuntimeFiles({
      installRoot,
      dataDir: runtime.dataDir,
      configPath: runtime.configPath,
    });
    assert.equal(result.migratedData, true);
    assert.equal(result.migratedConfig, false);
    assert.equal(fs.readFileSync(path.join(runtime.dataDir, 'admin-token'), 'utf8'), 'new-token');
    assert.equal(fs.readFileSync(path.join(runtime.dataDir, 'extra.txt'), 'utf8'), 'extra');
    assert.equal(fs.readFileSync(runtime.configPath, 'utf8'), '{"new":true}');
  } finally {
    fs.rmSync(installRoot, { recursive: true, force: true });
    fs.rmSync(dshHome, { recursive: true, force: true });
  }
});

test('DSH plugin uses XIAOYU_BOT_DIR to locate src/cli.mjs', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'xiaoyu-bot-dir-env-'));
  const saved = {
    XIAOYU_BOT_DIR: process.env.XIAOYU_BOT_DIR,
    MIYOUCABIN_DIR: process.env.MIYOUCABIN_DIR,
    YUCABIN_DIR: process.env.YUCABIN_DIR,
  };
  const warnings = [];
  const originalWarn = console.warn;
  process.env.XIAOYU_BOT_DIR = dir;
  delete process.env.MIYOUCABIN_DIR;
  delete process.env.YUCABIN_DIR;
  console.warn = (message) => warnings.push(String(message));
  try {
    const ctx = fakeContext();
    apply(ctx, {});
    assert.ok(
      warnings.some((line) => line.includes('source was not found') && line.includes(dir)),
      `expected a missing-source warning for ${dir}, got: ${warnings.join(' | ')}`,
    );
    ctx.dispose();
  } finally {
    console.warn = originalWarn;
    for (const [key, value] of Object.entries(saved)) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('DSH plugin prefers xiaoyuBotDir over XIAOYU_BOT_DIR', () => {
  const envDir = fs.mkdtempSync(path.join(os.tmpdir(), 'xiaoyu-bot-dir-env-'));
  const configDir = fs.mkdtempSync(path.join(os.tmpdir(), 'xiaoyu-bot-dir-config-'));
  const saved = process.env.XIAOYU_BOT_DIR;
  const warnings = [];
  const originalWarn = console.warn;
  process.env.XIAOYU_BOT_DIR = envDir;
  console.warn = (message) => warnings.push(String(message));
  try {
    const ctx = fakeContext();
    apply(ctx, { xiaoyuBotDir: configDir });
    assert.ok(
      warnings.some((line) => line.includes('source was not found') && line.includes(configDir)),
      `expected a missing-source warning for ${configDir}, got: ${warnings.join(' | ')}`,
    );
    assert.ok(!warnings.some((line) => line.includes(envDir)), 'environment directory should not win over xiaoyuBotDir');
    ctx.dispose();
  } finally {
    console.warn = originalWarn;
    if (saved === undefined) delete process.env.XIAOYU_BOT_DIR;
    else process.env.XIAOYU_BOT_DIR = saved;
    fs.rmSync(envDir, { recursive: true, force: true });
    fs.rmSync(configDir, { recursive: true, force: true });
  }
});

test('DSH plugin starts XiaoyuBot and stops it again on dispose', { timeout: 30000 }, async () => {
  const port = await new Promise((resolve, reject) => {
    const probe = net.createServer();
    probe.once('error', reject);
    probe.listen(0, '127.0.0.1', () => {
      const { port: picked } = probe.address();
      probe.close((error) => (error ? reject(error) : resolve(picked)));
    });
  });
  const tempData = fs.mkdtempSync(path.join(os.tmpdir(), 'xiaoyu-bot-plugin-data-'));
  const ctx = fakeContext();
  apply(ctx, { port, waitMs: 15000, dataDir: tempData, configPath: path.join(tempData, 'config.json') });
  try {
    let healthy = false;
    const deadline = Date.now() + 15000;
    while (Date.now() < deadline) {
      try {
        const response = await fetch(`http://127.0.0.1:${port}/healthz`);
        if (response.ok) {
          healthy = true;
          break;
        }
      } catch {}
      await new Promise((resolve) => setTimeout(resolve, 250));
    }
    assert.equal(healthy, true, 'XiaoyuBot should answer /healthz');
    assert.ok(fs.existsSync(tempData), 'explicit data directory should exist');
    await ctx.dispose();
    await new Promise((resolve) => setTimeout(resolve, 300));

    let stopped = false;
    try {
      const response = await fetch(`http://127.0.0.1:${port}/healthz`, { signal: AbortSignal.timeout(500) });
      stopped = !response.ok;
    } catch {
      stopped = true;
    }
    assert.equal(stopped, true, 'XiaoyuBot should stop after plugin dispose');
  } finally {
    ctx.dispose();
    fs.rmSync(tempData, { recursive: true, force: true });
  }
});

test('probeRunningBot tells XiaoyuBot, foreign services and absent ports apart', async () => {
  const bot = http.createServer((request, response) => {
    if (request.url === '/healthz') {
      response.writeHead(200, { 'content-type': 'application/json' });
      response.end(JSON.stringify({ ok: true, name: 'xiaoyu-bot', version: '1.2.3' }));
      return;
    }
    response.writeHead(404);
    response.end();
  });
  await new Promise((resolve) => bot.listen(0, '127.0.0.1', resolve));
  const botPort = bot.address().port;
  const foreign = http.createServer((request, response) => {
    response.writeHead(200, { 'content-type': 'application/json' });
    response.end(JSON.stringify({ ok: true, service: 'other' }));
  });
  await new Promise((resolve) => foreign.listen(0, '127.0.0.1', resolve));
  const foreignPort = foreign.address().port;
  try {
    assert.deepEqual(await probeRunningBot(`http://127.0.0.1:${botPort}`), {
      state: 'xiaoyu-bot',
      status: 200,
      version: '1.2.3',
    });
    assert.deepEqual(await probeRunningBot(`http://127.0.0.1:${foreignPort}`), {
      state: 'foreign',
      status: 200,
      version: '',
    });
    assert.equal((await probeRunningBot(`http://127.0.0.1:${await pickFreePort()}`)).state, 'absent');
  } finally {
    await new Promise((resolve) => bot.close(resolve));
    await new Promise((resolve) => foreign.close(resolve));
  }
});

test('isXiaoyuBotCommandLine only accepts XiaoyuBot start processes', () => {
  assert.equal(
    isXiaoyuBotCommandLine('"C:\\Program Files\\nodejs\\node.exe" "C:\\Users\\a\\.dsh\\profiles\\desktop\\node_modules\\xiaoyu-bot\\src\\cli.mjs" start'),
    true,
  );
  assert.equal(isXiaoyuBotCommandLine('/usr/bin/node /home/a/xiaoyu-bot/src/cli.mjs start'), true);
  assert.equal(isXiaoyuBotCommandLine('/usr/bin/node /home/a/other/src/cli.mjs start'), false);
  assert.equal(isXiaoyuBotCommandLine('/usr/bin/node /home/a/xiaoyu-bot/src/cli.mjs version'), false);
});

test('DSH plugin replaces a running XiaoyuBot with a different version', { timeout: 45000 }, async () => {
  const port = await pickFreePort();
  const tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'xiaoyu-bot-stale-'));
  const fakeCli = path.join(tempRoot, 'xiaoyu-bot', 'src', 'cli.mjs');
  fs.mkdirSync(path.dirname(fakeCli), { recursive: true });
  fs.writeFileSync(
    fakeCli,
    `import http from 'node:http';
const port = Number(process.env.XIAOYU_BOT_PORT);
http.createServer((request, response) => {
  if (request.url === '/healthz') {
    response.writeHead(200, { 'content-type': 'application/json' });
    response.end(JSON.stringify({ ok: true, name: 'xiaoyu-bot', version: '0.0.0-old' }));
    return;
  }
  response.writeHead(404);
  response.end();
}).listen(port, '127.0.0.1');
`,
  );
  const tempData = path.join(tempRoot, 'data');
  const ctx = fakeContext();
  let oldChild;
  let oldExit;
  try {
    oldChild = spawn(process.execPath, [fakeCli, 'start'], {
      env: { ...process.env, XIAOYU_BOT_PORT: String(port) },
      stdio: 'ignore',
    });
    oldExit = new Promise((resolve) => oldChild.once('exit', resolve));
    await waitFor(async () => {
      try {
        const response = await fetch(`http://127.0.0.1:${port}/healthz`);
        return response.ok;
      } catch {
        return false;
      }
    }, 10000, 'fake old XiaoyuBot did not start');

    apply(ctx, { port, waitMs: 20000, dataDir: tempData, configPath: path.join(tempData, 'config.json') });
    const installedVersion = readPackageVersion(REPO_ROOT);
    await waitFor(async () => {
      const running = await probeRunningBot(`http://127.0.0.1:${port}`);
      return running.state === 'xiaoyu-bot' && running.version === installedVersion;
    }, 20000, `new XiaoyuBot did not start with version ${installedVersion}`);
    await Promise.race([
      oldExit,
      new Promise((_, reject) => setTimeout(() => reject(new Error('old XiaoyuBot process did not exit')), 3000)),
    ]);
    assert.notEqual(oldChild.exitCode ?? oldChild.signalCode, undefined);
  } finally {
    try {
      oldChild?.kill('SIGKILL');
    } catch {}
    await ctx.dispose();
    fs.rmSync(tempRoot, { recursive: true, force: true });
  }
});

test('XiaoyuBot child stops when its DSH IPC channel closes', { timeout: 30000 }, async () => {
  const port = await pickFreePort();
  const tempData = fs.mkdtempSync(path.join(os.tmpdir(), 'xiaoyu-bot-ipc-'));
  const child = spawn(process.execPath, [path.join(REPO_ROOT, 'src', 'cli.mjs'), 'start'], {
    env: {
      ...process.env,
      XIAOYU_BOT_PORT: String(port),
      XIAOYU_BOT_DATA_DIR: tempData,
      XIAOYU_BOT_CONFIG: path.join(tempData, 'config.json'),
    },
    stdio: ['ignore', 'ignore', 'ignore', 'ipc'],
  });
  try {
    const installedVersion = readPackageVersion(REPO_ROOT);
    await waitFor(async () => {
      const running = await probeRunningBot(`http://127.0.0.1:${port}`);
      return running.state === 'xiaoyu-bot' && running.version === installedVersion;
    }, 15000, 'XiaoyuBot child did not start');
    const exitPromise = new Promise((resolve) => child.once('exit', resolve));
    child.disconnect();
    await Promise.race([
      exitPromise,
      new Promise((_, reject) => setTimeout(() => reject(new Error('XiaoyuBot did not exit after IPC disconnect')), 8000)),
    ]);
    const after = await probeRunningBot(`http://127.0.0.1:${port}`);
    assert.equal(after.state, 'absent');
  } finally {
    if (child.exitCode === null && child.signalCode === null) child.kill('SIGKILL');
    fs.rmSync(tempData, { recursive: true, force: true });
  }
});
