// 小鱼机器人 · NapCat 一键接入（按宿主系统自动选择 Windows / Linux x64 物料）
// 复用 NapCatQQ 归档分支 XingYunStar/NapCatQQ 的 release 产物：
//   Windows：NapCat.Shell.Windows.Node.zip（v4.18.42，无需另装 QQ）
//   Linux x64：NapCat.Shell.zip + Linux QQ deb（Ubuntu/Debian，便携解压）
// 许可证与来源见 NOTICE；本文件只做下载校验、解压、配置、进程管理与 WebUI 登录桥接。

import crypto from 'node:crypto';
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import { spawn as spawnProcess, spawnSync } from 'node:child_process';

export const NAPCAT_VERSION = 'v4.18.42';
export const NAPCAT_ASSET_NAME = 'NapCat.Shell.Windows.Node.zip';
export const NAPCAT_ASSET_SIZE = 124162399;
export const NAPCAT_ASSET_SHA256 = '77397ac38d66f46383e48f08f35d5f9d37ec575c22069f62d6c600e73b4521ed';
export const NAPCAT_ASSET_URL = `https://github.com/XingYunStar/NapCatQQ/releases/download/${NAPCAT_VERSION}/${NAPCAT_ASSET_NAME}`;
export const NAPCAT_MIRROR_PREFIX = 'https://gh-proxy.com/';
export const NAPCAT_SOURCE_REPO = 'XingYunStar/NapCatQQ';

export const NAPCAT_WS_HOST = '127.0.0.1';
export const NAPCAT_WS_PORT = 3001;
export const NAPCAT_WS_URL = `ws://${NAPCAT_WS_HOST}:${NAPCAT_WS_PORT}`;
export const NAPCAT_WEBUI_PORT = 6099;
export const NAPCAT_WEBUI_URL = `http://127.0.0.1:${NAPCAT_WEBUI_PORT}/webui`;
export const NAPCAT_REQUIRED_FILES = ['node.exe', 'index.js', 'napcat/napcat.mjs'];

export const NAPCAT_LINUX_ARCHIVE_NAME = 'NapCat.Shell.zip';
export const NAPCAT_LINUX_ARCHIVE_SIZE = 35967555;
export const NAPCAT_LINUX_ARCHIVE_SHA256 = '02e5ff0f79916c1e04c81c1b4590056406fb4293f1f1300c955e71fd08b2829d';
export const NAPCAT_LINUX_ARCHIVE_URL = `https://github.com/${NAPCAT_SOURCE_REPO}/releases/download/${NAPCAT_VERSION}/${NAPCAT_LINUX_ARCHIVE_NAME}`;
export const QQ_LINUX_ARCHIVE_NAME = 'QQ-3.2.28-260429-amd64.deb';
export const QQ_LINUX_ARCHIVE_SIZE = 177934060;
export const QQ_LINUX_ARCHIVE_SHA256 = '68e79d74acdc0c5a70efa8ea1d8b6410b51a21906843774d382f32e0e3a1f0d7';
export const QQ_LINUX_ARCHIVE_URL = 'https://github.com/zydou/QQ-Linux/releases/download/3.2.28-260429/QQ-3.2.28-260429-amd64.deb';
export const NAPCAT_LINUX_REQUIRED_FILES = [
  'napcat/napcat.mjs',
  'napcat/package.json',
  'qqroot/opt/QQ/qq',
  'qqroot/opt/QQ/resources/app/loadNapCat.js',
];
const LINUX_APT_PACKAGES = [
  'xvfb', 'libgtk-3-0', 'libnotify4', 'libnss3', 'libxss1', 'libxtst6',
  'xdg-utils', 'libatspi2.0-0', 'libuuid1', 'libsecret-1-0', 'libgbm1',
];
const LINUX_APT_HINT = `sudo apt-get update && sudo apt-get install -y ${LINUX_APT_PACKAGES.join(' ')}`;

const NOOP_LOG = { debug() {}, info() {}, warn() {}, error() {} };

function httpError(statusCode, message) {
  return Object.assign(new Error(message), { statusCode });
}

function readJsonFile(file) {
  try {
    return JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch {
    return null;
  }
}

function writeJsonFile(file, value, mode = 0o600) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, JSON.stringify(value, null, 2) + '\n', { mode });
  try { fs.chmodSync(file, mode); } catch {}
}

async function safeUnlink(file) {
  try { await fsp.unlink(file); } catch (err) {
    if (err?.code !== 'ENOENT') throw err;
  }
}

function sha256File(file) {
  return new Promise((resolve, reject) => {
    const hash = crypto.createHash('sha256');
    const stream = fs.createReadStream(file);
    stream.on('data', (chunk) => hash.update(chunk));
    stream.on('error', reject);
    stream.on('end', () => resolve(hash.digest('hex')));
  });
}

async function verifyFile(file, expected) {
  try {
    return (await sha256File(file)) === String(expected || '').toLowerCase();
  } catch {
    return false;
  }
}

function cleanText(value, max = 300) {
  return String(value ?? '').replace(/[\u0000-\u0008\u000b-\u001f\u007f]/g, '').trim().slice(0, max);
}

function normalizeQr(value) {
  if (typeof value !== 'string') return '';
  const s = value.trim();
  if (!s || s.length > 2048) return '';
  return s;
}

export function onebot11Config({ host = NAPCAT_WS_HOST, port = NAPCAT_WS_PORT } = {}) {
  return {
    network: {
      httpServers: [],
      httpSseServers: [],
      httpClients: [],
      websocketServers: [
        {
          name: 'xiaoyu-bot',
          enable: true,
          host,
          port,
          messagePostFormat: 'array',
          reportSelfMessage: false,
          token: '',
          enableForcePushEvent: true,
          debug: false,
          heartInterval: 30000,
        },
      ],
      websocketClients: [],
      plugins: [],
    },
    musicSignUrl: '',
    enableLocalFile2Url: false,
    parseMultMsg: false,
    imageDownloadProxy: '',
    timeout: {
      baseTimeout: 10000,
      uploadSpeedKBps: 256,
      downloadSpeedKBps: 256,
      maxTimeout: 1800000,
    },
  };
}

function mapWebuiNetworkError(err, aborted) {
  if (aborted || err?.name === 'AbortError' || err?.code === 'ABORT_ERR') {
    return new Error('连接 NapCat WebUI 超时');
  }
  const code = err?.cause?.code || err?.code || '';
  if (code === 'ECONNREFUSED') return new Error('NapCat WebUI 还没启动好');
  if (code === 'ECONNRESET') return new Error('NapCat WebUI 连接被断开');
  if (code === 'ETIMEDOUT' || code === 'UND_ERR_CONNECT_TIMEOUT') return new Error('连接 NapCat WebUI 超时');
  return new Error(`连接 NapCat WebUI 失败${code ? `（${code}）` : ''}`);
}

// 默认解压：7-Zip → Windows tar → PowerShell Expand-Archive 依次兜底
async function runExtractCommand(exe, args, { timeoutMs = 10 * 60 * 1000, action = '解压' } = {}) {
  return new Promise((resolve, reject) => {
    let proc;
    try {
      proc = spawnProcess(exe, args, { windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] });
    } catch (err) {
      reject(err);
      return;
    }
    let output = '';
    const timer = setTimeout(() => {
      try { proc.kill(); } catch {}
    }, timeoutMs);
    timer.unref?.();
    proc.stdout?.on('data', (chunk) => { output = (output + String(chunk)).slice(-4000); });
    proc.stderr?.on('data', (chunk) => { output = (output + String(chunk)).slice(-4000); });
    proc.once('error', (err) => {
      clearTimeout(timer);
      reject(err);
    });
    proc.once('close', (code) => {
      clearTimeout(timer);
      if (code === 0) resolve(output);
      else reject(new Error(`${path.basename(exe)} ${action}失败（退出码 ${code}）${output.trim() ? `：${output.trim().slice(-300)}` : ''}`));
    });
  });
}

function defaultExtractZip(zipPath, destDir, { platform = process.platform, logger = NOOP_LOG } = {}) {
  if (platform !== 'win32') throw new Error('自动解压 NapCat 便携包只支持 Windows');
  return (async () => {
    fs.mkdirSync(destDir, { recursive: true });
    const sevenZipCandidates = [
      process.env.ProgramFiles && path.join(process.env.ProgramFiles, '7-Zip', '7z.exe'),
      process.env['ProgramFiles(x86)'] && path.join(process.env['ProgramFiles(x86)'], '7-Zip', '7z.exe'),
      'C:\\Program Files\\7-Zip\\7z.exe',
      'C:\\Program Files (x86)\\7-Zip\\7z.exe',
    ].filter(Boolean);
    for (const exe of sevenZipCandidates) {
      if (fs.existsSync(exe)) {
        logger.info?.('使用 7-Zip 解压 NapCat 便携包');
        await runExtractCommand(exe, ['x', '-y', `-o${destDir}`, zipPath]);
        return;
      }
    }
    const tarExe = path.join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'tar.exe');
    if (fs.existsSync(tarExe)) {
      logger.info?.('使用系统 tar 解压 NapCat 便携包');
      await runExtractCommand(tarExe, ['-xf', zipPath, '-C', destDir]);
      return;
    }
    const psQuote = (value) => String(value).replace(/'/g, "''");
    const script = `$ErrorActionPreference='Stop'; Expand-Archive -LiteralPath '${psQuote(zipPath)}' -DestinationPath '${psQuote(destDir)}' -Force`;
    logger.info?.('使用 PowerShell Expand-Archive 解压 NapCat 便携包');
    await runExtractCommand('powershell.exe', ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-Command', script]);
  })();
}

function findPathExecutable(name) {
  const dirs = String(process.env.PATH || '').split(path.delimiter).filter(Boolean);
  for (const dir of dirs) {
    const file = path.join(dir, name);
    try {
      fs.accessSync(file, fs.constants.X_OK);
      if (fs.statSync(file).isFile()) return file;
    } catch {}
  }
  return '';
}

async function defaultExtractLinuxDeb(debPath, destDir) {
  fs.mkdirSync(destDir, { recursive: true });
  try {
    await runExtractCommand('dpkg-deb', ['-x', debPath, destDir]);
  } catch (err) {
    if (err?.code === 'ENOENT') {
      throw new Error('Linux 一键接入需要 dpkg-deb（仅支持 Ubuntu/Debian）；请安装 dpkg 后重试');
    }
    throw err;
  }
}

async function defaultExtractLinuxZip(zipPath, destDir) {
  fs.mkdirSync(destDir, { recursive: true });
  const candidates = [
    ['unzip', ['-oq', zipPath, '-d', destDir]],
    ['python3', ['-m', 'zipfile', '-e', zipPath, destDir]],
    ['bsdtar', ['-xf', zipPath, '-C', destDir]],
  ];
  let lastError = null;
  for (const [exe, args] of candidates) {
    try {
      await runExtractCommand(exe, args);
      return;
    } catch (err) {
      lastError = err;
      if (err?.code !== 'ENOENT') throw err;
    }
  }
  throw new Error(`解压 NapCat Linux 包需要 unzip 或 python3，请先安装（${LINUX_APT_HINT}）：${lastError?.message || ''}`);
}

function linuxRuntimeMissing(qqBinary) {
  const missing = [];
  if (!findPathExecutable('Xvfb')) missing.push('Xvfb');
  if (qqBinary && fs.existsSync(qqBinary)) {
    let text = '';
    try {
      const res = spawnSync('ldd', [qqBinary], { encoding: 'utf8' });
      text = `${res.stdout || ''}\n${res.stderr || ''}`;
    } catch {}
    for (const line of text.split(/\r?\n/)) {
      const m = line.match(/^\s*(\S+)\s+=>\s+not found/);
      if (m) missing.push(m[1]);
    }
  }
  return [...new Set(missing)];
}

async function defaultEnsureLinuxSystemDeps({ qqBinary, logger = NOOP_LOG } = {}) {
  const missing = linuxRuntimeMissing(qqBinary);
  if (!missing.length) return;
  if (!findPathExecutable('apt-get')) {
    throw new Error(`Linux 一键接入需要 apt-get（Ubuntu/Debian）安装运行依赖（缺少：${missing.join('、')}）。请手动安装 Xvfb 与 QQ 所需共享库后重试`);
  }
  let prefix = null;
  const isRoot = typeof process.getuid !== 'function' || process.getuid() === 0;
  if (!isRoot) {
    try {
      await runExtractCommand('sudo', ['-n', 'true'], { action: '执行' });
      prefix = ['sudo', '-n'];
    } catch {
      throw new Error(`Linux 一键接入缺少运行依赖（${missing.join('、')}），需要 root 或免密 sudo 才能自动安装。请用 root 运行小鱼机器人，或先手动执行：${LINUX_APT_HINT}`);
    }
  }
  const run = (exe, args) => prefix
    ? runExtractCommand(prefix[0], [...prefix.slice(1), exe, ...args], { action: '执行' })
    : runExtractCommand(exe, args, { action: '执行' });
  logger.info?.(`缺少 Linux 运行依赖（${missing.join('、')}），正在用 apt 安装：${LINUX_APT_PACKAGES.join(' ')}`);
  try {
    await run('apt-get', ['update', '-qq']);
    const extra = [];
    for (const pkg of ['libasound2t64', 'libasound2']) {
      try {
        await run('apt-cache', ['show', pkg]);
        extra.push(pkg);
        break;
      } catch {}
    }
    await run('apt-get', ['install', '-y', '--no-install-recommends', ...LINUX_APT_PACKAGES, ...extra]);
  } catch (err) {
    throw new Error(`Linux 运行依赖安装失败：${cleanText(err?.message || err, 300)}。请手动执行：${LINUX_APT_HINT}`);
  }
  const still = linuxRuntimeMissing(qqBinary);
  if (still.length) {
    throw new Error(`Linux 运行依赖安装后仍缺少：${still.join('、')}。请手动检查后重试：${LINUX_APT_HINT}`);
  }
}

async function terminateProcess(proc, timeoutMs = 3000) {
  if (!proc) return;
  if (proc.exitCode != null || proc.signalCode != null) return;
  await new Promise((resolve) => {
    let done = false;
    const finish = () => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      resolve();
    };
    const timer = setTimeout(() => {
      try { proc.kill?.('SIGKILL'); } catch {}
      finish();
    }, timeoutMs);
    timer.unref?.();
    proc.once?.('exit', finish);
    proc.once?.('close', finish);
    proc.once?.('error', finish);
    try { proc.kill?.('SIGTERM'); } catch { finish(); }
  });
}

async function defaultStartXvfb({ spawnImpl, displayNumber, timeoutMs = 10000, logger = NOOP_LOG } = {}) {
  const xvfbPath = findPathExecutable('Xvfb');
  if (!xvfbPath) {
    throw new Error(`缺少 Xvfb（Linux 无显示器运行 QQ 需要）。请安装后重试：${LINUX_APT_HINT}`);
  }
  const displayTaken = (number) => fs.existsSync(`/tmp/.X11-unix/X${number}`) || fs.existsSync(`/tmp/.X${number}-lock`);
  const candidates = Number.isInteger(displayNumber)
    ? [displayNumber]
    : Array.from({ length: 31 }, (_, i) => 99 + i).filter((n) => !displayTaken(n));
  if (!candidates.length) throw new Error('找不到空闲的 Xvfb 显示器编号（99–129 均被占用）');
  const startOne = async (number) => {
    const display = `:${number}`;
    const socket = `/tmp/.X11-unix/X${number}`;
    let proc;
    try {
      proc = spawnImpl(xvfbPath, [display, '-screen', '0', '1280x800x24', '-nolisten', 'tcp'], {
        stdio: ['ignore', 'ignore', 'pipe'],
        env: process.env,
      });
    } catch (err) {
      throw new Error(`启动 Xvfb 失败：${cleanText(err?.message || err, 200)}`);
    }
    let early = null;
    let stderr = '';
    proc.stderr?.on?.('data', (chunk) => { stderr = (stderr + String(chunk)).slice(-500); });
    proc.once?.('error', (err) => { early = early || err; });
    proc.once?.('exit', (code, signal) => { early = early || new Error(`退出码 ${code ?? signal ?? '未知'}`); });
    const deadline = Date.now() + timeoutMs;
    let ready = false;
    while (Date.now() < deadline) {
      if (early) break;
      if (fs.existsSync(socket)) { ready = true; break; }
      await new Promise((resolve) => setTimeout(resolve, 100));
    }
    if (!ready) {
      await terminateProcess(proc, 1000);
      const detail = early?.message || (stderr ? cleanText(stderr, 200) : '');
      throw new Error(`Xvfb 启动失败（显示 ${display}）${detail ? `：${detail}` : '，启动超时'}`);
    }
    logger.info?.(`Xvfb 已启动（显示 ${display}）`);
    return { display, stop: () => terminateProcess(proc) };
  };
  let lastError = null;
  for (const number of candidates) {
    try {
      return await startOne(number);
    } catch (err) {
      lastError = err;
      if (candidates.length > 1) logger.debug?.(`Xvfb 显示 :${number} 启动失败，尝试下一个：${err?.message || err}`);
    }
  }
  throw lastError || new Error('Xvfb 启动失败');
}

export function createNapcatManager(options = {}) {
  const {
    dataDir,
    logger = NOOP_LOG,
    platform = process.platform,
    arch = process.arch,
    fetchImpl = globalThis.fetch,
    spawnImpl = spawnProcess,
    extractZip,
    extractDeb,
    ensureSystemDeps,
    startXvfb,
    xvfbDisplay,
    xvfbTimeoutMs = 10000,
    now = Date.now,
    onLoggedIn = null,
    assetUrl = NAPCAT_ASSET_URL,
    downloadUrls,
    mirrorPrefix = NAPCAT_MIRROR_PREFIX,
    archiveName = NAPCAT_ASSET_NAME,
    archiveSize = NAPCAT_ASSET_SIZE,
    archiveSha256 = NAPCAT_ASSET_SHA256,
    linuxQqUrl = QQ_LINUX_ARCHIVE_URL,
    linuxQqName = QQ_LINUX_ARCHIVE_NAME,
    linuxQqSize = QQ_LINUX_ARCHIVE_SIZE,
    linuxQqSha256 = QQ_LINUX_ARCHIVE_SHA256,
    linuxNapcatUrl = NAPCAT_LINUX_ARCHIVE_URL,
    linuxNapcatName = NAPCAT_LINUX_ARCHIVE_NAME,
    linuxNapcatSize = NAPCAT_LINUX_ARCHIVE_SIZE,
    linuxNapcatSha256 = NAPCAT_LINUX_ARCHIVE_SHA256,
    webuiPort = NAPCAT_WEBUI_PORT,
    wsHost = NAPCAT_WS_HOST,
    wsPort = NAPCAT_WS_PORT,
    downloadIdleTimeoutMs = 60000,
    webuiTimeoutMs = 2000,
    killTimeoutMs = 3000,
    qrFetchMinIntervalMs = 2500,
    pollIntervalMs = 1500,
  } = options;
  if (!dataDir) throw new Error('createNapcatManager 需要 dataDir');
  if (typeof fetchImpl !== 'function') throw new Error('createNapcatManager 需要 fetch');
  if (typeof spawnImpl !== 'function') throw new Error('createNapcatManager 需要 spawn');

  const log = logger || NOOP_LOG;
  const isLinux = platform === 'linux' && arch === 'x64';
  const supported = platform === 'win32' || isLinux;
  const unsupportedMessage = platform === 'linux'
    ? `一键接入目前支持 Windows 与 Linux x64（Ubuntu/Debian）；当前系统为 Linux ${arch || '未知'}，请按 docs/PLATFORMS.md 手动接入 QQ`
    : `一键接入目前支持 Windows 与 Linux x64（Ubuntu/Debian）；当前系统（${platform}/${arch || '未知'}）请按 docs/PLATFORMS.md 手动接入 QQ`;
  const rootDir = path.resolve(String(dataDir), 'napcat');
  const baseDir = isLinux ? path.join(rootDir, 'linux') : rootDir;
  const napcatDir = path.join(baseDir, 'napcat');
  const configDir = path.join(napcatDir, 'config');
  const profileDir = path.join(baseDir, 'profile');
  const markerPath = path.join(baseDir, '.xiaoyu-napcat.json');
  const qqRootDir = path.join(baseDir, 'qqroot');
  const qqBinaryPath = path.join(qqRootDir, 'opt', 'QQ', 'qq');
  const qqAppDir = path.join(qqRootDir, 'opt', 'QQ', 'resources', 'app');
  const qqLoadPath = path.join(qqAppDir, 'loadNapCat.js');
  const napcatMjsPath = path.join(napcatDir, 'napcat.mjs');
  const webuiPath = path.join(configDir, 'webui.json');
  const onebotPath = path.join(configDir, 'onebot11.json');
  const wsUrl = `ws://${wsHost}:${wsPort}`;
  const expectedSha = String(archiveSha256 || '').toLowerCase();
  const winArtifact = {
    key: 'napcat',
    label: 'NapCat',
    name: archiveName,
    size: Number(archiveSize),
    sha256: expectedSha,
    archivePath: path.join(rootDir, archiveName),
    partPath: path.join(rootDir, `${archiveName}.part`),
    urls: Array.isArray(downloadUrls) && downloadUrls.length
      ? downloadUrls.slice()
      : [`${mirrorPrefix}${assetUrl}`, assetUrl],
  };
  const linuxArtifacts = isLinux
    ? [
      {
        key: 'qq',
        label: 'Linux QQ',
        name: linuxQqName,
        size: Number(linuxQqSize),
        sha256: String(linuxQqSha256 || '').toLowerCase(),
        archivePath: path.join(baseDir, linuxQqName),
        partPath: path.join(baseDir, `${linuxQqName}.part`),
        urls: [`${mirrorPrefix}${linuxQqUrl}`, linuxQqUrl],
      },
      {
        key: 'napcat',
        label: 'NapCat',
        name: linuxNapcatName,
        size: Number(linuxNapcatSize),
        sha256: String(linuxNapcatSha256 || '').toLowerCase(),
        archivePath: path.join(baseDir, linuxNapcatName),
        partPath: path.join(baseDir, `${linuxNapcatName}.part`),
        urls: [`${mirrorPrefix}${linuxNapcatUrl}`, linuxNapcatUrl],
      },
    ]
    : [];
  const artifacts = isLinux ? linuxArtifacts : [winArtifact];
  const requiredFiles = isLinux ? NAPCAT_LINUX_REQUIRED_FILES : NAPCAT_REQUIRED_FILES;
  const fullDownloadTotal = isLinux
    ? linuxArtifacts.reduce((sum, item) => sum + item.size, 0)
    : winArtifact.size;
  const doExtractZip = typeof extractZip === 'function'
    ? extractZip
    : (zipPath, destDir) => (isLinux
      ? defaultExtractLinuxZip(zipPath, destDir)
      : defaultExtractZip(zipPath, destDir, { platform, logger: log }));
  const doExtractDeb = typeof extractDeb === 'function' ? extractDeb : defaultExtractLinuxDeb;
  const doEnsureSystemDeps = typeof ensureSystemDeps === 'function' ? ensureSystemDeps : defaultEnsureLinuxSystemDeps;
  const doStartXvfb = typeof startXvfb === 'function'
    ? startXvfb
    : () => defaultStartXvfb({ spawnImpl, displayNumber: xvfbDisplay, timeoutMs: xvfbTimeoutMs, logger: log });

  let closed = false;
  let installing = null;
  let installPhase = 'idle';
  let installError = '';
  let downloadAbort = null;
  let download = freshDownload();
  let child = null;
  let xvfbHandle = null;
  let xvfbStopping = null;
  let stoppingPromise = null;
  let processState = freshProcessState();
  let webuiCredential = null;
  let credentialToken = '';
  let credentialAt = 0;
  let pollingPromise = null;
  let pollTimer = null;
  let lastQrFetchAt = 0;
  let lastLoggedIn = false;
  let recordedQuickUin = '';
  let autoSwitchInFlight = null;

  function freshDownload() {
    return {
      active: false,
      key: '',
      label: '',
      received: 0,
      total: fullDownloadTotal,
      percent: 0,
      resumedFrom: 0,
      attempt: 0,
      error: '',
      updatedAt: null,
    };
  }

  function freshProcessState() {
    return { running: false, pid: null, startedAt: null, exitCode: null, exitedAt: null, error: '' };
  }

  function freshLoginState(phase = '') {
    return {
      loggedIn: false,
      isOffline: false,
      phase,
      qr: '',
      qrUpdatedAt: null,
      error: '',
      napcatError: '',
      checkedAt: null,
      loggedInAt: null,
      info: null,
    };
  }

  let loginState = freshLoginState();
  let autoSwitch = { attempted: false, ok: null, message: '', at: null };

  function resetLoginState(phase = '') {
    lastLoggedIn = false;
    recordedQuickUin = '';
    lastQrFetchAt = 0;
    loginState = freshLoginState(phase);
    autoSwitch = { attempted: false, ok: null, message: '', at: null };
    webuiCredential = null;
    credentialToken = '';
    credentialAt = 0;
  }

  function isInstalled() {
    const marker = readJsonFile(markerPath);
    if (!marker || typeof marker !== 'object') return false;
    if (isLinux) {
      if (marker.platform !== 'linux' || String(marker.arch || '') !== 'x64') return false;
      if (String(marker.version || '') !== NAPCAT_VERSION) return false;
      const assets = Array.isArray(marker.assets) ? marker.assets : null;
      if (!assets || assets.length !== linuxArtifacts.length) return false;
      for (const artifact of linuxArtifacts) {
        const saved = assets.find((item) => item && item.key === artifact.key);
        if (!saved) return false;
        if (String(saved.sha256 || '').toLowerCase() !== artifact.sha256) return false;
        if (Number(saved.size) !== Number(artifact.size)) return false;
      }
      return requiredFiles.every((rel) => fs.existsSync(path.join(baseDir, rel)));
    }
    if (String(marker.sha256 || '').toLowerCase() !== expectedSha) return false;
    if (Number(marker.size) !== Number(archiveSize)) return false;
    return requiredFiles.every((rel) => fs.existsSync(path.join(rootDir, rel)));
  }

  function inspectOnebotConfig() {
    let names = [];
    try {
      names = fs.readdirSync(configDir).filter((name) => /^onebot11(?:_\d+)?\.json$/.test(name));
    } catch {
      return 'missing';
    }
    if (!names.length) return 'missing';
    let ready = false;
    for (const name of names) {
      const cfg = readJsonFile(path.join(configDir, name));
      const servers = cfg?.network?.websocketServers;
      if (!Array.isArray(servers)) continue;
      for (const server of servers) {
        if (!server?.enable) continue;
        const host = String(server.host || '');
        const hostOk = ['127.0.0.1', 'localhost', '::1', '[::1]', '0.0.0.0', '::'].includes(host);
        if (hostOk && Number(server.port) === Number(wsPort)) ready = true;
      }
    }
    return ready ? 'ready' : 'other';
  }

  function ensureConfigFiles() {
    fs.mkdirSync(configDir, { recursive: true });
    const existing = readJsonFile(webuiPath);
    const webui = existing && typeof existing === 'object' && !Array.isArray(existing) ? { ...existing } : {};
    let changed = !fs.existsSync(webuiPath);
    if (webui.host !== '127.0.0.1') { webui.host = '127.0.0.1'; changed = true; }
    if (Number(webui.port) !== Number(webuiPort)) { webui.port = Number(webuiPort); changed = true; }
    if (typeof webui.token !== 'string' || webui.token.trim().length < 8) {
      webui.token = crypto.randomBytes(6).toString('hex');
      changed = true;
    }
    if (changed) writeJsonFile(webuiPath, webui, 0o600);
    if (!fs.existsSync(onebotPath)) {
      writeJsonFile(onebotPath, onebot11Config({ host: wsHost, port: wsPort }), 0o600);
    }
  }

  function normalizeQuickAccount(value) {
    const account = String(value ?? '').trim();
    return /^\d{5,15}$/.test(account) ? account : '';
  }

  // QQNT 在 Windows 默认走注册表/全机共享的 Tencent Files，会和电脑上同时开着的
  // 桌面 QQ 共用登录库与设备信息，导致登录态互相覆盖、重启后无法快速登录。
  // 用 NapCat 的 NAPCAT_QQ_DATA_DIR 直接把 QQ 内核的数据目录指到私有 profile；
  // 同时固定 NAPCAT_WORKDIR，保证 NapCat 自己的 config/logs/cache 位置不变。
  // USERPROFILE/PUBLIC 等也一并指向 profile，作为兜底隔离。
  function prepareProfileEnv() {
    const publicDir = path.join(profileDir, 'Public');
    const roamingDir = path.join(profileDir, 'AppData', 'Roaming');
    const localDir = path.join(profileDir, 'AppData', 'Local');
    const tempDir = path.join(profileDir, 'Temp');
    for (const dir of [publicDir, roamingDir, localDir, tempDir]) {
      fs.mkdirSync(dir, { recursive: true });
    }
    return {
      USERPROFILE: profileDir,
      HOME: profileDir,
      PUBLIC: publicDir,
      APPDATA: roamingDir,
      LOCALAPPDATA: localDir,
      TEMP: tempDir,
      TMP: tempDir,
      NAPCAT_QQ_DATA_DIR: profileDir,
      NAPCAT_WORKDIR: napcatDir,
    };
  }

  // 扫码登录成功后记住该 QQ，下次启动交给 NapCat 自动快速登录；
  // 快速登录失败、登录记录过期或触发设备验证时，NapCat 仍会回落到二维码。
  async function rememberQuickAccount(uin) {
    const account = normalizeQuickAccount(uin);
    if (!account) return false;
    try {
      await webuiCall('/QQLogin/SetQuickLoginQQ', { uin: account });
      if (normalizeQuickAccount(readWebuiConfig()?.autoLoginAccount) === account) {
        log.info?.('已记住登录成功的 QQ，下次启动会尝试自动快速登录');
        return true;
      }
    } catch (err) {
      log.warn?.('NapCat 快速登录账号写入失败，改为直接更新 webui.json:', err?.message || err);
    }
    try {
      const existing = readWebuiConfig();
      const webui = existing && typeof existing === 'object' && !Array.isArray(existing) ? { ...existing } : {};
      webui.autoLoginAccount = account;
      writeJsonFile(webuiPath, webui, 0o600);
      log.info?.('已记住登录成功的 QQ，下次启动会尝试自动快速登录');
      return true;
    } catch (err) {
      log.warn?.('自动登录 QQ 保存失败:', err?.message || err);
      return false;
    }
  }

  function readWebuiConfig() {
    const cfg = readJsonFile(webuiPath);
    if (!cfg || typeof cfg !== 'object') return null;
    return cfg;
  }

  function webuiBase(cfg) {
    let host = String(cfg?.host || '127.0.0.1');
    if (host === '::' || host === '0.0.0.0') host = '127.0.0.1';
    if (host.includes(':') && !host.startsWith('[')) host = `[${host}]`;
    const port = Number(cfg?.port) || webuiPort;
    return `http://${host}:${port}`;
  }

  async function webuiPost(cfg, pathname, payload, credentialValue) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), webuiTimeoutMs);
    timer.unref?.();
    let res;
    try {
      // NapCat 4.x 的 WebUI 接口都挂在 /api 前缀下（页面本身在 /webui）
      res = await fetchImpl(`${webuiBase(cfg)}/api${pathname}`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(credentialValue ? { Authorization: `Bearer ${credentialValue}` } : {}),
        },
        body: JSON.stringify(payload ?? {}),
        signal: controller.signal,
      });
    } catch (err) {
      throw mapWebuiNetworkError(err, controller.signal.aborted);
    } finally {
      clearTimeout(timer);
    }
    let text = '';
    try {
      text = await res.text();
    } catch (err) {
      throw mapWebuiNetworkError(err, controller.signal.aborted);
    }
    let body = null;
    try { body = text ? JSON.parse(text) : null; } catch {}
    if (!body || typeof body !== 'object') {
      if (!res.ok) throw new Error(`NapCat WebUI 返回 HTTP ${res.status}`);
      throw new Error('NapCat WebUI 返回了无法识别的数据');
    }
    return body;
  }

  async function webuiLogin(cfg) {
    const token = String(cfg?.token || '');
    if (token.length < 8) throw new Error('NapCat 的 webui.json 里没有可用的访问令牌');
    const hash = crypto.createHash('sha256').update(`${token}.napcat`).digest('hex');
    const body = await webuiPost(cfg, '/auth/login', { hash }, null);
    if (body.code !== 0) {
      const message = cleanText(body.message, 200);
      if (/2fa|totp/i.test(message)) {
        throw new Error('NapCat WebUI 开启了二次验证（2FA），一键接入暂不支持，请先关闭 enable2FA');
      }
      throw new Error(`NapCat WebUI 登录失败：${message || '未知错误'}`);
    }
    const credentialValue = body.data?.Credential;
    if (typeof credentialValue !== 'string' || !credentialValue) {
      if (body.data?.require2FA) throw new Error('NapCat WebUI 开启了二次验证（2FA），一键接入暂不支持，请先关闭 enable2FA');
      throw new Error('NapCat WebUI 登录没有返回凭据');
    }
    webuiCredential = credentialValue;
    credentialToken = token;
    credentialAt = now();
  }

  async function webuiCall(pathname, payload = {}) {
    const cfg = readWebuiConfig();
    if (!cfg) throw new Error('还没找到 NapCat 的 webui.json，请先启动 NapCat');
    if (!webuiCredential || credentialToken !== String(cfg.token || '') || now() - credentialAt > 50 * 60 * 1000) {
      await webuiLogin(cfg);
    }
    let body = await webuiPost(cfg, pathname, payload, webuiCredential);
    if (body.code !== 0) {
      const message = String(body.message || '');
      if (/unauthor|invalid|expired|token|credential/i.test(message) && !/qrcode/i.test(message)) {
        webuiCredential = null;
        credentialToken = '';
        await webuiLogin(cfg);
        body = await webuiPost(cfg, pathname, payload, webuiCredential);
      }
    }
    if (body.code !== 0) {
      throw new Error(cleanText(body.message || 'NapCat WebUI 返回错误', 300));
    }
    return body.data;
  }

  function mapDownloadError(err, timedOut) {
    if (timedOut) return new Error(`下载超时（${Math.round(downloadIdleTimeoutMs / 1000)} 秒没有收到新数据）`);
    if (closed) return new Error('下载已取消');
    if (err?.name === 'AbortError') return new Error('下载已取消');
    const code = err?.cause?.code || err?.code || '';
    return new Error(`下载网络错误${code ? `（${code}）` : ''}：${cleanText(err?.message || '连接中断', 200)}`);
  }

  async function downloadAttempt(url, attemptNo, target) {
    let st = null;
    try { st = await fsp.stat(target.partPath); } catch {}
    let offset = 0;
    if (st && st.isFile()) {
      if (st.size === target.size) {
        download = { ...download, key: target.key, label: target.label, active: false, received: target.size, total: target.size, percent: 100, resumedFrom: target.size, attempt: attemptNo, error: '', updatedAt: now() };
        return;
      }
      if (st.size > target.size) await safeUnlink(target.partPath);
      else if (st.size > 0) offset = st.size;
    }
    download = {
      ...download,
      key: target.key,
      label: target.label,
      active: true,
      received: offset,
      total: target.size,
      percent: Math.min(100, Math.floor((offset * 100) / target.size)),
      resumedFrom: offset,
      attempt: attemptNo,
      error: '',
      updatedAt: now(),
    };
    const controller = new AbortController();
    downloadAbort = controller;
    let idleTimer = null;
    let timedOut = false;
    const arm = () => {
      if (idleTimer) clearTimeout(idleTimer);
      idleTimer = setTimeout(() => { timedOut = true; controller.abort(); }, downloadIdleTimeoutMs);
      idleTimer.unref?.();
    };
    arm();
    let fh = null;
    try {
      const headers = { 'User-Agent': 'xiaoyu-bot' };
      if (offset > 0) headers.Range = `bytes=${offset}-`;
      let res;
      try {
        res = await fetchImpl(url, { headers, redirect: 'follow', signal: controller.signal });
      } catch (err) {
        throw mapDownloadError(err, timedOut);
      }
      if (res.status === 416) {
        try { await res.body?.cancel?.(); } catch {}
        throw new Error('HTTP 416（续传位置无效）');
      }
      if (!res.ok) {
        try { await res.body?.cancel?.(); } catch {}
        throw new Error(`HTTP ${res.status}`);
      }
      const append = offset > 0 && res.status === 206;
      let received = append ? offset : 0;
      if (offset > 0 && res.status !== 206) {
        offset = 0;
        received = 0;
      }
      download.resumedFrom = offset;
      download.received = received;
      download.percent = Math.min(100, Math.floor((received * 100) / target.size));
      if (!res.body) throw new Error(`${target.label} 下载响应没有内容`);
      fh = await fsp.open(target.partPath, append ? 'a' : 'w');
      for await (const chunk of res.body) {
        arm();
        const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
        if (!buf.length) continue;
        received += buf.length;
        if (received > target.size) throw new Error('下载内容比预期大');
        await fh.write(buf);
        download.received = received;
        download.percent = Math.min(100, Math.floor((received * 100) / target.size));
        download.updatedAt = now();
      }
      if (received !== target.size) throw new Error(`下载没有完成（${received} / ${target.size} 字节）`);
    } catch (err) {
      if (err instanceof Error && (err.name === 'AbortError' || controller.signal.aborted)) {
        throw mapDownloadError(err, timedOut);
      }
      if (!(err instanceof Error)) throw new Error(String(err));
      throw err;
    } finally {
      if (idleTimer) clearTimeout(idleTimer);
      if (fh) { try { await fh.close(); } catch {} }
      if (downloadAbort === controller) downloadAbort = null;
      download.active = false;
      download.updatedAt = now();
    }
  }

  async function downloadArchive(target) {
    await fsp.mkdir(path.dirname(target.archivePath), { recursive: true });
    if (fs.existsSync(target.archivePath)) {
      let st = null;
      try { st = await fsp.stat(target.archivePath); } catch {}
      if (st && st.isFile() && st.size === target.size && await verifyFile(target.archivePath, target.sha256)) {
        download = { ...freshDownload(), key: target.key, label: target.label, received: target.size, total: target.size, percent: 100, updatedAt: now() };
        return;
      }
      await safeUnlink(target.archivePath);
    }
    let lastError = null;
    for (let i = 0; i < target.urls.length; i += 1) {
      if (closed) throw new Error('下载已取消');
      try {
        await downloadAttempt(target.urls[i], i + 1, target);
        let st = null;
        try { st = await fsp.stat(target.partPath); } catch {}
        if (!st || st.size !== target.size) throw new Error('下载文件大小不正确');
        const actual = await sha256File(target.partPath);
        if (actual !== target.sha256) {
          await safeUnlink(target.partPath);
          throw new Error('sha256 校验失败，已删除损坏的下载文件');
        }
        await fsp.rename(target.partPath, target.archivePath);
        download = { ...download, key: target.key, label: target.label, active: false, received: target.size, total: target.size, percent: 100, error: '', updatedAt: now() };
        return;
      } catch (err) {
        lastError = err;
        download = { ...download, active: false, error: cleanText(err?.message || err, 300), updatedAt: now() };
        log.warn?.(`${target.label} 下载（${i + 1}/${target.urls.length}）失败：${err?.message || err}`);
      }
    }
    throw new Error(`${target.label} 下载失败：${cleanText(lastError?.message || '未知错误', 300)}`);
  }

  function writeLinuxLaunchFiles() {
    fs.mkdirSync(qqAppDir, { recursive: true });
    const packagePath = path.join(qqAppDir, 'package.json');
    const pkg = readJsonFile(packagePath);
    if (!pkg || typeof pkg !== 'object') throw new Error('Linux QQ 解压后缺少 resources/app/package.json');
    pkg.main = './loadNapCat.js';
    writeJsonFile(packagePath, pkg, 0o644);
    const script = [
      '// 由小鱼机器人生成：使用便携目录里的 NapCat 启动 Linux QQ',
      "const path = require('node:path');",
      "const { pathToFileURL } = require('node:url');",
      `import(pathToFileURL(${JSON.stringify(napcatMjsPath)}).href);`,
      '',
    ].join('\n');
    fs.writeFileSync(qqLoadPath, script, { mode: 0o644 });
  }

  async function runInstall() {
    try {
      if (isLinux) {
        for (const artifact of linuxArtifacts) {
          await downloadArchive(artifact);
          if (closed) throw new Error('安装已取消');
          download = { ...download, active: false, updatedAt: now() };
          installPhase = 'extracting';
          log.info?.(`${artifact.label} 下载完成，正在解压…`);
          await fsp.mkdir(baseDir, { recursive: true });
          if (artifact.key === 'qq') await doExtractDeb(artifact.archivePath, qqRootDir);
          else await doExtractZip(artifact.archivePath, napcatDir);
        }
        installPhase = 'configuring';
        log.info?.('正在写入 Linux QQ + NapCat 启动配置…');
        writeLinuxLaunchFiles();
        const missing = requiredFiles.filter((rel) => !fs.existsSync(path.join(baseDir, rel)));
        if (missing.length) throw new Error(`解压后缺少文件：${missing.join('、')}`);
        ensureConfigFiles();
        installPhase = 'preparing';
        log.info?.('正在检查 Linux 运行依赖（Xvfb 与 QQ 所需共享库）…');
        await doEnsureSystemDeps({ qqBinary: qqBinaryPath, logger: log, rootDir: baseDir });
        writeJsonFile(markerPath, {
          platform: 'linux',
          arch: 'x64',
          version: NAPCAT_VERSION,
          assets: linuxArtifacts.map((artifact) => ({
            key: artifact.key,
            name: artifact.name,
            size: artifact.size,
            sha256: artifact.sha256,
          })),
          installedAt: new Date(now()).toISOString(),
        });
        installError = '';
        log.info?.(`Linux QQ 与 NapCat 已安装：${baseDir}`);
      } else {
        await downloadArchive(winArtifact);
        if (closed) throw new Error('安装已取消');
        installPhase = 'extracting';
        download = { ...download, active: false, updatedAt: now() };
        log.info?.('NapCat 便携包下载完成，正在解压…');
        await fsp.mkdir(rootDir, { recursive: true });
        await doExtractZip(winArtifact.archivePath, rootDir);
        const missing = requiredFiles.filter((rel) => !fs.existsSync(path.join(rootDir, rel)));
        if (missing.length) throw new Error(`解压后缺少文件：${missing.join('、')}`);
        ensureConfigFiles();
        writeJsonFile(markerPath, {
          asset: archiveName,
          version: NAPCAT_VERSION,
          sha256: expectedSha,
          size: archiveSize,
          installedAt: new Date(now()).toISOString(),
        });
        installError = '';
        log.info?.(`NapCat 便携包已安装：${rootDir}`);
      }
    } catch (err) {
      installError = cleanText(err?.message || err, 500);
      log.error?.('NapCat 安装失败:', installError);
    } finally {
      installPhase = 'idle';
      download = { ...download, active: false, updatedAt: now() };
    }
  }

  function startInstall() {
    if (closed) throw httpError(503, '服务正在关闭');
    if (!supported) throw httpError(400, unsupportedMessage);
    if (isInstalled()) return { started: false, ...status() };
    if (installing) throw httpError(409, 'NapCat 正在下载或安装，请稍等片刻');
    installError = '';
    installPhase = 'downloading';
    download = freshDownload();
    if (isLinux) log.info?.(`开始下载 Linux QQ 与 NapCat（约 ${Math.round(fullDownloadTotal / 1024 / 1024)}MB）…`);
    else log.info?.('开始下载 NapCat 便携包（约 118MB）…');
    const task = runInstall();
    installing = task;
    task.then(() => { if (installing === task) installing = null; });
    return { started: true, ...status() };
  }

  async function waitForInstall() {
    if (installing) await installing;
  }

  function scheduleAutoSwitch() {
    if (typeof onLoggedIn !== 'function' || autoSwitchInFlight) return;
    autoSwitch = { attempted: true, ok: null, message: 'QQ 登录成功，正在切换到本机 WebSocket…', at: now() };
    autoSwitchInFlight = (async () => {
      try {
        const result = await onLoggedIn();
        if (result && result.ok === false) {
          autoSwitch = { attempted: true, ok: false, message: cleanText(result.error || '自动切换适配器失败', 300), at: now() };
          log.warn?.('NapCat 登录后自动切换适配器失败:', autoSwitch.message);
        } else {
          autoSwitch = { attempted: true, ok: true, message: '已自动切换到本机 OneBot WebSocket', at: now() };
          log.info?.('NapCat 登录后已自动切换适配器到本机 OneBot WebSocket');
        }
      } catch (err) {
        autoSwitch = { attempted: true, ok: false, message: cleanText(`自动切换失败：${err?.message || err}`, 300), at: now() };
        log.warn?.('NapCat 登录后自动切换适配器失败:', err?.message || err);
      } finally {
        autoSwitchInFlight = null;
      }
    })();
  }

  async function pollOnce() {
    if (!supported || !isInstalled() || !processState.running) return;
    const at = now();
    let data;
    try {
      data = await webuiCall('/QQLogin/CheckLoginStatus', {});
    } catch (err) {
      loginState.checkedAt = at;
      loginState.error = cleanText(err?.message || err, 300);
      return;
    }
    loginState.checkedAt = at;
    loginState.error = '';
    const isLogin = data?.isLogin === true;
    const offline = data?.isOffline === true;
    loginState.isOffline = offline;
    loginState.phase = cleanText(data?.loginPhase, 48);
    const nextNapcatError = cleanText(data?.loginError, 300);
    if (nextNapcatError && nextNapcatError !== loginState.napcatError) {
      log.warn?.(`NapCat 登录提示：${nextNapcatError}`);
    }
    loginState.napcatError = nextNapcatError;
    if (isLogin) {
      loginState.loggedIn = true;
      loginState.qr = '';
      loginState.qrUpdatedAt = null;
      // 扫码成功和 OneBot 初始化之间有一个很短的窗口：CheckLoginStatus 已返回 isLogin，
      // 但 GetQQLoginInfo 还是空的。没拿到 uin 时下一轮继续取，避免永远记不住账号。
      if (!loginState.info || !normalizeQuickAccount(loginState.info.uin)) {
        try {
          const info = await webuiCall('/QQLogin/GetQQLoginInfo', {});
          loginState.info = {
            uin: cleanText(info?.uin, 32),
            nick: cleanText(info?.nick || info?.nickname, 64),
            avatarUrl: typeof info?.avatarUrl === 'string' && /^https?:\/\//i.test(info.avatarUrl) ? info.avatarUrl.slice(0, 512) : '',
            online: info?.online === true,
          };
        } catch {}
      }
      const quickUin = normalizeQuickAccount(loginState.info?.uin);
      if (quickUin && recordedQuickUin !== quickUin) {
        recordedQuickUin = quickUin;
        const saved = await rememberQuickAccount(quickUin);
        if (!saved) recordedQuickUin = '';
      }
      if (!lastLoggedIn) {
        lastLoggedIn = true;
        loginState.loggedInAt = now();
        scheduleAutoSwitch();
      }
      return;
    }
    lastLoggedIn = false;
    loginState.loggedIn = false;
    loginState.loggedInAt = null;
    loginState.info = null;
    if (offline) {
      loginState.qr = '';
      loginState.qrUpdatedAt = null;
      return;
    }
    let qr = normalizeQr(data?.qrcodeurl);
    if (!qr && now() - lastQrFetchAt >= qrFetchMinIntervalMs) {
      lastQrFetchAt = now();
      try {
        const q = await webuiCall('/QQLogin/GetQQLoginQrcode', {});
        qr = normalizeQr(q?.qrcode);
      } catch (err) {
        const msg = cleanText(err?.message || err, 300);
        if (!/QRCode Get Error|QQ Is Logined|Not Login/i.test(msg)) loginState.error = msg;
      }
    }
    if (qr) {
      if (qr !== loginState.qr) {
        loginState.qr = qr;
        loginState.qrUpdatedAt = now();
      }
    }
  }

  async function poll() {
    if (pollingPromise) return pollingPromise;
    pollingPromise = pollOnce().catch((err) => {
      log.debug?.('NapCat 状态刷新失败:', err?.message || err);
    }).finally(() => { pollingPromise = null; });
    return pollingPromise;
  }

  // 扫描二维码后关掉控制台页面/切换标签时，前端不再来查询状态；
  // 服务端自己定时轮询，保证扫码成功一定会被看到并记住 QQ 号。
  function startPolling() {
    if (pollTimer || closed) return;
    pollTimer = setInterval(() => {
      if (closed || !processState.running) return;
      poll().catch(() => {});
    }, pollIntervalMs);
    pollTimer.unref?.();
  }

  function stopPolling() {
    if (pollTimer) {
      clearInterval(pollTimer);
      pollTimer = null;
    }
  }

  async function stopXvfb() {
    const handle = xvfbHandle;
    xvfbHandle = null;
    if (!handle) {
      if (xvfbStopping) await xvfbStopping;
      return;
    }
    xvfbStopping = (async () => {
      try {
        await handle.stop?.();
      } catch (err) {
        log.warn?.('停止 Xvfb 失败:', err?.message || err);
      }
    })().finally(() => { xvfbStopping = null; });
    await xvfbStopping;
  }

  async function start() {
    if (closed) throw httpError(503, '服务正在关闭');
    if (!supported) throw httpError(400, unsupportedMessage);
    if (!isInstalled()) throw httpError(400, 'NapCat 还没安装，请先点「一键安装」');
    if (stoppingPromise) await stoppingPromise;
    if (processState.running && child) return status();
    ensureConfigFiles();
    resetLoginState('starting');
    processState = freshProcessState();
    loginState.phase = 'starting';
    const savedQuickAccount = normalizeQuickAccount(
      String(process.env.NAPCAT_QUICK_ACCOUNT || '').trim() || readWebuiConfig()?.autoLoginAccount,
    );
    if (savedQuickAccount) log.info?.('检测到已记住的 QQ，启动后尝试自动快速登录');
    const nodePath = path.join(rootDir, 'node.exe');
    const indexPath = path.join(rootDir, 'index.js');
    const profileEnv = prepareProfileEnv();
    log.info?.(`QQ 登录数据目录：${profileDir}`);
    let proc;
    if (isLinux) {
      log.info?.('正在启动 Xvfb 虚拟显示器（Linux QQ 需要）…');
      try {
        xvfbHandle = await doStartXvfb();
        if (!xvfbHandle?.display) throw new Error('Xvfb 没有返回可用的显示号');
      } catch (err) {
        processState.error = cleanText(err?.message || err, 300);
        throw httpError(500, `启动 Xvfb 失败：${processState.error}`);
      }
      const args = [
        '--no-sandbox',
        '--ozone-platform=headless',
        `--user-data-dir=${profileDir}`,
        '--disable-dev-shm-usage',
        '--in-process-gpu',
      ];
      try {
        proc = spawnImpl(qqBinaryPath, args, {
          cwd: napcatDir,
          env: {
            ...process.env,
            ...profileEnv,
            DISPLAY: xvfbHandle.display,
            NAPCAT_FORCE_NODE_PROCESS: '1',
            ...(savedQuickAccount && !process.env.NAPCAT_QUICK_ACCOUNT ? { NAPCAT_QUICK_ACCOUNT: savedQuickAccount } : {}),
          },
          stdio: ['ignore', 'pipe', 'pipe'],
        });
      } catch (err) {
        await stopXvfb();
        processState.error = cleanText(err?.message || err, 300);
        throw httpError(500, `启动 NapCat 失败：${processState.error}`);
      }
    } else {
      const args = savedQuickAccount ? [indexPath, '-q', savedQuickAccount] : [indexPath];
      try {
        proc = spawnImpl(nodePath, args, {
          cwd: rootDir,
          env: {
            ...process.env,
            ...profileEnv,
            ...(savedQuickAccount && !process.env.NAPCAT_QUICK_ACCOUNT ? { NAPCAT_QUICK_ACCOUNT: savedQuickAccount } : {}),
          },
          stdio: ['ignore', 'pipe', 'pipe'],
          windowsHide: true,
        });
      } catch (err) {
        processState.error = cleanText(err?.message || err, 300);
        throw httpError(500, `启动 NapCat 失败：${processState.error}`);
      }
    }
    child = proc;
    processState = { running: true, pid: proc.pid ?? null, startedAt: now(), exitCode: null, exitedAt: null, error: '' };
    attachProcess(proc);
    startPolling();
    log.info?.(`NapCat 已启动（PID ${processState.pid ?? '未知'}），等待 WebUI 就绪…`);
    return status();
  }

  function attachProcess(proc) {
    let finalized = false;
    const finish = (code, signal, error) => {
      if (finalized) return;
      finalized = true;
      stopPolling();
      if (child === proc) child = null;
      if (xvfbHandle) void stopXvfb();
      processState.running = false;
      processState.exitCode = typeof code === 'number' ? code : null;
      processState.exitedAt = now();
      if (error) processState.error = cleanText(error?.message || error, 300);
      resetLoginState('exited');
      const detail = error
        ? `启动失败：${processState.error}`
        : `退出码 ${code ?? signal ?? '未知'}`;
      log.info?.(`NapCat 进程已退出（${detail}）`);
    };
    proc.once('error', (err) => finish(null, null, err));
    proc.once('exit', (code, signal) => finish(code, signal, null));
    const onLine = (line) => {
      const text = String(line).replace(/\x1b\[[0-9;]*m/g, '').trim();
      if (!text) return;
      // NapCat 自己的日志平时只放 debug；登录/快速登录这几类关键提示直接显示在终端，
      // 方便看不出二维码、快速登录失败时定位原因（二维码图案行很长，不会被匹配）。
      if (text.length <= 320 && /自动快速登录|快速登录|登录失败|登录异常|登录提示|登录服务|二维码|已登录|已退出|WebUI is disabled|WebUi|Login Error/i.test(text)) {
        log.info?.(`[napcat] ${text}`);
      } else {
        log.debug?.(`[napcat] ${text.slice(0, 300)}`);
      }
    };
    for (const stream of [proc.stdout, proc.stderr]) {
      if (!stream || typeof stream.on !== 'function') continue;
      let pending = '';
      stream.on('data', (chunk) => {
        pending += String(chunk);
        let idx;
        while ((idx = pending.indexOf('\n')) >= 0) {
          onLine(pending.slice(0, idx));
          pending = pending.slice(idx + 1);
        }
        if (pending.length > 4000) {
          onLine(pending);
          pending = '';
        }
      });
    }
  }

  async function stop() {
    stopPolling();
    if (stoppingPromise) return stoppingPromise;
    const proc = child;
    if (!proc) {
      if (processState.running) processState.running = false;
      await stopXvfb();
      return status();
    }
    stoppingPromise = (async () => {
      await new Promise((resolve) => {
        let done = false;
        const finish = () => {
          if (done) return;
          done = true;
          clearTimeout(timer);
          resolve();
        };
        const timer = setTimeout(() => {
          try { proc.kill?.('SIGKILL'); } catch {}
          finish();
        }, killTimeoutMs);
        timer.unref?.();
        proc.once?.('exit', finish);
        proc.once?.('close', finish);
        proc.once?.('error', finish);
        try { proc.kill?.(); } catch { finish(); }
      });
      if (child === proc) child = null;
      if (processState.running) {
        processState.running = false;
        processState.exitedAt = now();
      }
      await stopXvfb();
      resetLoginState('stopped');
    })().finally(() => { stoppingPromise = null; });
    await stoppingPromise;
    return status();
  }

  async function refreshQr() {
    if (!supported) throw httpError(400, unsupportedMessage);
    if (!isInstalled()) throw httpError(400, 'NapCat 还没安装，请先点「一键安装」');
    if (!processState.running) throw httpError(400, 'NapCat 还没启动');
    try {
      const data = await webuiCall('/QQLogin/RefreshQRcode', {});
      if (data?.restarting) {
        loginState.qr = '';
        loginState.qrUpdatedAt = null;
        return status();
      }
      const qr = normalizeQr(data?.qrcodeurl);
      if (qr) {
        loginState.qr = qr;
        loginState.qrUpdatedAt = now();
        loginState.error = '';
      }
      return status();
    } catch (err) {
      const message = cleanText(err?.message || err, 300);
      if (/QQ Is Logined/i.test(message)) throw httpError(409, 'QQ 已经登录了，不需要刷新二维码');
      throw httpError(502, `刷新二维码失败：${message}`);
    }
  }

  async function close() {
    closed = true;
    stopPolling();
    try { downloadAbort?.abort(); } catch {}
    try { await stop(); } catch {}
  }

  function status() {
    return {
      featureSupported: supported,
      platform,
      arch,
      version: NAPCAT_VERSION,
      installed: isInstalled(),
      install: {
        phase: installPhase,
        error: installError,
        download: {
          active: Boolean(download.active),
          key: download.key || '',
          label: download.label || '',
          received: download.received,
          total: download.total || fullDownloadTotal,
          percent: download.percent,
          resumedFrom: download.resumedFrom,
          attempt: download.attempt,
          error: download.error,
          updatedAt: download.updatedAt,
        },
      },
      running: Boolean(processState.running),
      pid: processState.pid,
      startedAt: processState.startedAt,
      exitCode: processState.exitCode,
      exitedAt: processState.exitedAt,
      processError: processState.error,
      webuiUrl: `http://127.0.0.1:${Number(webuiPort)}/webui`,
      wsUrl,
      onebotConfig: inspectOnebotConfig(),
      login: {
        loggedIn: Boolean(loginState.loggedIn),
        isOffline: Boolean(loginState.isOffline),
        phase: loginState.phase,
        qr: loginState.qr,
        qrUpdatedAt: loginState.qrUpdatedAt,
        error: loginState.error,
        napcatError: loginState.napcatError,
        checkedAt: loginState.checkedAt,
        loggedInAt: loginState.loggedInAt,
        info: loginState.info ? { ...loginState.info } : null,
      },
      autoSwitch: { ...autoSwitch },
    };
  }

  return {
    supported,
    wsUrl,
    startInstall,
    waitForInstall,
    start,
    stop,
    poll,
    refreshQr,
    close,
    status,
    isInstalled,
  };
}
