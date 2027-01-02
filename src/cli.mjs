#!/usr/bin/env node
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { PROJECT_ROOT, defaultConfigPath, loadConfig, saveConfig } from './config.mjs';
import { createApp } from './app.mjs';
import { checkForUpdate, loadManifest, downloadUpdate, extractRelease, rollbackUpdate } from './update.mjs';
import { runSupervisor } from './supervisor.mjs';
import { discoverPluginDirs } from './plugin-host.mjs';

function parseArgs(argv) {
  const positional = [];
  const flags = {};
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a.startsWith('--')) {
      const key = a.slice(2);
      const next = argv[i + 1];
      if (next !== undefined && !next.startsWith('--')) {
        flags[key] = next;
        i++;
      } else {
        flags[key] = true;
      }
    } else {
      positional.push(a);
    }
  }
  return { positional, flags };
}

function pkgVersion(root = PROJECT_ROOT) {
  return JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8')).version;
}

function loadProjectEnv() {
  const home = process.env.XIAOYU_BOT_HOME;
  const envFile = home ? path.join(path.resolve(home), '.env') : path.join(PROJECT_ROOT, '.env');
  if (!fs.existsSync(envFile)) return;
  try {
    process.loadEnvFile(envFile);
  } catch (err) {
    throw new Error(`读取 ${envFile} 失败：${err.message}`);
  }
}

function managedHome(flags = {}) {
  return path.resolve(
    flags.home
    || flags.dir
    || process.env.XIAOYU_BOT_HOME
    || process.env.XIAOYU_BOT_INSTALL_DIR
    || process.env.MIYOUCABIN_INSTALL_DIR
    || process.env.YUCABIN_INSTALL_DIR
    || path.join(os.homedir(), '.xiaoyu-bot', 'app')
  );
}

async function warnIfChromiumMissing() {
  try {
    const { findChrome, CHROMIUM_MISSING_HINT } = await import('../sdk/html-shot.mjs');
    const bin = findChrome();
    if (fs.existsSync(bin)) return;
    console.warn(`\n未检测到 Chromium：指令菜单、日历、热榜和角色面板的图片卡片需要 Chromium 才能生成。${CHROMIUM_MISSING_HINT}\n`);
  } catch {}
}

function readManifests(root, config) {
  const out = [];
  const dir = path.resolve(root, config.plugins.dir || 'plugins');
  const dataDir = process.env.XIAOYU_BOT_DATA_DIR || process.env.XIAOYU_BOT_DATA || process.env.MIYOUCABIN_DATA_DIR || process.env.MIYOUCABIN_DATA || process.env.YUCABIN_DATA_DIR || process.env.YUCABIN_DATA || path.join(root, 'data');
  const marketPluginsDir = path.join(path.resolve(dataDir), 'plugin-market', 'plugins');
  const builtinPluginsDir = path.join(root, 'builtin', 'plugins');
  for (const pluginDir of discoverPluginDirs({ root, pluginsDir: dir, marketPluginsDir, builtinPluginsDir })) {
    try {
      out.push(JSON.parse(fs.readFileSync(path.join(pluginDir, 'plugin.json'), 'utf8')));
    } catch {}
  }
  return out;
}

async function cmdPlugin(action, args) {
  const configPath = defaultConfigPath();
  const config = loadConfig({ configPath });
  const manifests = readManifests(PROJECT_ROOT, config);
  if (action === 'list' || !action) {
    for (const m of manifests) {
      const enabled = !config.plugins.disabled.includes(m.id);
      console.log(`${enabled ? '●' : '○'} ${m.id}@${m.version}\t${m.name}\t${m.description || ''}`);
    }
    return;
  }
  const id = args[0];
  if (!id) throw new Error('用法：xiaoyu-bot plugin enable|disable <id>');
  if (!manifests.some((m) => m.id === id)) throw new Error(`插件不存在: ${id}`);
  const disabled = new Set(config.plugins.disabled);
  if (action === 'enable' || action === 'on') disabled.delete(id);
  else if (action === 'disable' || action === 'off') disabled.add(id);
  else throw new Error(`未知操作: ${action}`);
  config.plugins.disabled = [...disabled];
  saveConfig(configPath, config);
  console.log(`已${action === 'enable' || action === 'on' ? '启用' : '禁用'} ${id}（重启后生效）`);
}

async function cmdUpdate(action, flags) {
  const configPath = defaultConfigPath();
  const config = loadConfig({ configPath });
  const manifestUrl = flags.manifest || config.update.manifestUrl;
  if (action === 'check' || !action) {
    console.log(JSON.stringify(await checkForUpdate({ currentVersion: pkgVersion(), manifestUrl }), null, 2));
    return;
  }
  if (!manifestUrl) throw new Error('未配置 update.manifestUrl，或用 --manifest 指定');
  if (action === 'apply') {
    const manifest = await loadManifest(manifestUrl);
    const installDir = managedHome(flags);
    fs.mkdirSync(installDir, { recursive: true });
    const work = fs.mkdtempSync(path.join(os.tmpdir(), 'xiaoyu-bot-update-'));
    const archive = path.join(work, `xiaoyu-bot-${manifest.version}.tar.gz`);
    try {
      await downloadUpdate({ manifestUrl, manifest, destFile: archive });
      const result = await extractRelease({ archivePath: archive, manifest, installDir });
      console.log(JSON.stringify({ ok: true, ...result, installDir, note: '请重启小鱼机器人进程以使用新版本；失败可用 update rollback 回滚' }, null, 2));
    } finally {
      fs.rmSync(work, { recursive: true, force: true });
    }
    return;
  }
  if (action === 'rollback') {
    const installDir = managedHome(flags);
    console.log(JSON.stringify({ ok: true, ...rollbackUpdate(installDir), note: '已切回上一版本，请重启进程' }, null, 2));
    return;
  }
  throw new Error(`未知 update 操作: ${action}`);
}

async function cmdSupervise(flags) {
  const installDir = managedHome(flags);
  const envFile = path.join(installDir, '.env');
  if (fs.existsSync(envFile)) {
    try {
      process.loadEnvFile(envFile);
    } catch (err) {
      throw new Error(`读取 ${envFile} 失败：${err.message}`);
    }
  }
  await runSupervisor({
    installDir,
    configPath: flags.config || process.env.XIAOYU_BOT_CONFIG || path.join(installDir, 'config.json'),
    dataDir: flags['data-dir'] || process.env.XIAOYU_BOT_DATA_DIR || path.join(installDir, 'data'),
  });
}

async function main() {
  loadProjectEnv();
  const { positional, flags } = parseArgs(process.argv.slice(2));
  const [cmd = 'start', sub, ...rest] = positional;
  if (cmd === 'version' || cmd === '--version' || cmd === '-v') {
    console.log(pkgVersion());
    return;
  }
  if (cmd === 'help' || cmd === '--help' || cmd === '-h') {
    console.log(`小鱼机器人 XiaoyuBot ${pkgVersion()}

用法：
  xiaoyu-bot start                       启动控制台与适配器
  xiaoyu-bot dev                         本地开发（mock 适配器）
  xiaoyu-bot plugin list                 列出插件
  xiaoyu-bot plugin enable|disable <id>  启用/禁用插件
  xiaoyu-bot update check [--manifest URL]
  xiaoyu-bot update apply [--manifest URL] [--dir 安装目录]
  xiaoyu-bot update rollback [--dir 安装目录]
  xiaoyu-bot supervise                   看护进程（一键安装/系统服务使用）
  xiaoyu-bot version`);
    return;
  }
  if (cmd === 'plugin') return cmdPlugin(sub, rest);
  if (cmd === 'update') return cmdUpdate(sub, flags);
  if (cmd === 'supervise') return cmdSupervise(flags);
  if (cmd === 'start' || cmd === 'dev') {
    if (cmd === 'dev') process.env.XIAOYU_BOT_DEV = '1';
    await warnIfChromiumMissing();
    const app = await createApp();
    const host = app.config.server.host || '127.0.0.1';
    console.log(`\n请在浏览器打开 http://${host}:${app.port}/console/`);
    console.log('第一次打开控制台时会要求设置管理员口令（保存在 data/admin-token）；也可以通过 XIAOYU_BOT_ADMIN_TOKEN 设置初始口令。\n');
    let stopping = false;
    const stop = async () => {
      if (stopping) return;
      stopping = true;
      try {
        await app.close();
      } finally {
        process.exit(0);
      }
    };
    process.on('message', (message) => {
      if (message && message.type === 'xiaoyu-bot:shutdown') void stop();
    });
    // DSH 插件关闭或崩溃时 IPC 通道会断开；子进程借此主动退出，避免留下孤儿进程。
    process.on('disconnect', () => {
      void stop();
    });
    process.on('SIGINT', stop);
    process.on('SIGTERM', stop);
    if (typeof process.send === 'function') {
      try {
        process.send({ type: 'xiaoyu-bot:ready', version: pkgVersion(), pid: process.pid });
      } catch {}
    }
    return;
  }
  throw new Error(`未知命令: ${cmd}`);
}

main().catch((err) => {
  console.error('运行失败：', err.message);
  process.exitCode = 1;
});
