import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { EventEmitter } from 'node:events';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { PassThrough } from 'node:stream';
import { createApp } from '../src/app.mjs';
import {
  NAPCAT_ASSET_NAME,
  NAPCAT_ASSET_SHA256,
  NAPCAT_ASSET_SIZE,
  NAPCAT_VERSION,
  createNapcatManager,
  onebot11Config,
} from '../src/napcat.mjs';

const logger = { debug() {}, info() {}, warn() {}, error() {}, child() { return this; } };

const tmpDir = () => fs.mkdtempSync(path.join(os.tmpdir(), 'yc-napcat-'));
const sha256 = (buf) => crypto.createHash('sha256').update(buf).digest('hex');

function streamOf(buf) {
  return (async function* gen() {
    const mid = Math.max(1, Math.floor(buf.length / 2));
    yield buf.subarray(0, mid);
    yield buf.subarray(mid);
  })();
}

function prepareInstalled(dataDir, { name = NAPCAT_ASSET_NAME, sha = NAPCAT_ASSET_SHA256, size = NAPCAT_ASSET_SIZE } = {}) {
  const root = path.join(dataDir, 'napcat');
  fs.mkdirSync(path.join(root, 'napcat'), { recursive: true });
  for (const rel of ['node.exe', 'index.js', 'napcat/napcat.mjs']) fs.writeFileSync(path.join(root, rel), 'x');
  fs.writeFileSync(path.join(root, '.xiaoyu-napcat.json'), JSON.stringify({ asset: name, version: NAPCAT_VERSION, sha256: sha, size }));
  return root;
}

class FakeProcess extends EventEmitter {
  constructor() {
    super();
    this.pid = 4242;
    this.stdout = new PassThrough();
    this.stderr = new PassThrough();
    this.killCalls = [];
  }

  kill(signal) {
    this.killCalls.push(signal);
    setImmediate(() => this.emit('exit', 0, null));
  }
}

test('createNapcatManager：默认配置与非 Windows 提示手动接入', async () => {
  const dataDir = tmpDir();
  const manager = createNapcatManager({
    dataDir,
    platform: 'linux',
    fetchImpl: async () => { throw new Error('不应该发请求'); },
    spawnImpl: () => { throw new Error('不应该启动进程'); },
  });
  assert.equal(manager.supported, false);
  assert.equal(manager.wsUrl, 'ws://127.0.0.1:3001');
  const st = manager.status();
  assert.equal(st.featureSupported, false);
  assert.equal(st.installed, false);
  assert.equal(st.version, NAPCAT_VERSION);
  assert.equal(st.webuiUrl, 'http://127.0.0.1:6099/webui');
  assert.equal(st.onebotConfig, 'missing');
  assert.equal(st.install.phase, 'idle');
  assert.equal(st.running, false);
  assert.throws(() => manager.startInstall(), /只支持 Windows/);
  await assert.rejects(() => manager.start(), /只支持 Windows/);
  await assert.rejects(() => manager.refreshQr(), /只支持 Windows/);
  await manager.close();

  const cfg = onebot11Config();
  const server = cfg.network.websocketServers[0];
  assert.equal(server.enable, true);
  assert.equal(server.host, '127.0.0.1');
  assert.equal(server.port, 3001);
  assert.equal(server.token, '');
  assert.equal(cfg.network.httpServers.length, 0);
});

test('NapCat 安装：下载校验、解压、写入 WebUI/OneBot 配置与安装标记', async () => {
  const dataDir = tmpDir();
  const content = Buffer.from('fake-napcat-archive-content');
  const digest = sha256(content);
  const requests = [];
  const fakeFetch = async (url, opts = {}) => {
    requests.push({ url, headers: opts.headers || {} });
    return { ok: true, status: 200, body: streamOf(content) };
  };
  const manager = createNapcatManager({
    dataDir,
    platform: 'win32',
    assetUrl: 'https://example.test/NapCat.zip',
    archiveName: 'NapCat.test.zip',
    archiveSize: content.length,
    archiveSha256: digest,
    webuiPort: 6199,
    wsPort: 3101,
    fetchImpl: fakeFetch,
    extractZip: async (zipPath, destDir) => {
      assert.equal(zipPath, path.join(dataDir, 'napcat', 'NapCat.test.zip'));
      fs.mkdirSync(path.join(destDir, 'napcat'), { recursive: true });
      for (const rel of ['node.exe', 'index.js', 'napcat/napcat.mjs']) fs.writeFileSync(path.join(destDir, rel), 'x');
    },
    spawnImpl: () => { throw new Error('不该启动'); },
  });
  assert.equal(manager.startInstall().started, true);
  await manager.waitForInstall();
  const st = manager.status();
  assert.equal(st.installed, true);
  assert.equal(st.install.error, '');
  assert.equal(st.install.download.percent, 100);
  assert.equal(st.install.download.received, content.length);
  assert.equal(st.onebotConfig, 'ready');
  assert.equal(requests.length, 1);
  assert.match(requests[0].url, /gh-proxy\.com\/https:\/\/example\.test\/NapCat\.zip$/);
  assert.equal(fs.existsSync(path.join(dataDir, 'napcat', 'NapCat.test.zip')), true);
  assert.equal(fs.existsSync(path.join(dataDir, 'napcat', 'NapCat.test.zip.part')), false);

  const webui = JSON.parse(fs.readFileSync(path.join(dataDir, 'napcat', 'napcat', 'config', 'webui.json'), 'utf8'));
  assert.equal(webui.host, '127.0.0.1');
  assert.equal(webui.port, 6199);
  assert.match(webui.token, /^[0-9a-f]{12}$/);
  assert.equal(fs.statSync(path.join(dataDir, 'napcat', 'napcat', 'config', 'webui.json')).mode & 0o777, 0o600);
  const ob = JSON.parse(fs.readFileSync(path.join(dataDir, 'napcat', 'napcat', 'config', 'onebot11.json'), 'utf8'));
  assert.equal(ob.network.websocketServers[0].enable, true);
  assert.equal(ob.network.websocketServers[0].port, 3101);
  assert.equal(manager.startInstall().started, false);
  await manager.close();
});

test('NapCat 安装失败：文件内容校验不过时留空并报错', async () => {
  const dataDir = tmpDir();
  const content = Buffer.from('tampered');
  const manager = createNapcatManager({
    dataDir,
    platform: 'win32',
    assetUrl: 'https://example.test/NapCat.zip',
    archiveName: 'NapCat.bad.zip',
    archiveSize: content.length,
    archiveSha256: '0'.repeat(64),
    fetchImpl: async () => ({ ok: true, status: 200, body: streamOf(content) }),
    extractZip: async () => {},
    spawnImpl: () => { throw new Error('不该启动'); },
  });
  manager.startInstall();
  await manager.waitForInstall();
  const st = manager.status();
  assert.equal(st.installed, false);
  assert.match(st.install.error, /sha256|校验/);
  assert.equal(fs.existsSync(path.join(dataDir, 'napcat', 'NapCat.bad.zip')), false);
  assert.equal(fs.existsSync(path.join(dataDir, 'napcat', 'NapCat.bad.zip.part')), false);
  await manager.close();
});

test('NapCat 运行：启动、状态轮询、二维码刷新、登录后自动切换与停止', async () => {
  const dataDir = tmpDir();
  prepareInstalled(dataDir);
  const spawned = [];
  const fakeProc = new FakeProcess();
  const calls = [];
  let loginCount = 0;
  let statusCount = 0;
  let infoCount = 0;

  const fakeFetch = async (url, opts = {}) => {
    const pathname = new URL(url).pathname;
    calls.push(pathname);
    let body = {};
    const token = JSON.parse(fs.readFileSync(path.join(dataDir, 'napcat', 'napcat', 'config', 'webui.json'), 'utf8')).token;
    if (pathname === '/api/auth/login') {
      loginCount += 1;
      const payload = JSON.parse(opts.body);
      assert.equal(payload.hash, sha256(Buffer.from(`${token}.napcat`)));
      assert.equal(opts.headers.Authorization, undefined);
      body = { code: 0, data: { Credential: 'cred-unit-token' } };
    } else {
      assert.equal(opts.headers.Authorization, 'Bearer cred-unit-token');
      if (pathname === '/api/QQLogin/CheckLoginStatus') {
        statusCount += 1;
        body = statusCount === 1
          ? { code: 0, data: { isLogin: false, isOffline: false, loginPhase: 'waiting_qr', qrcodeurl: 'https://txz.qq.com/p?k=first' } }
          : { code: 0, data: { isLogin: true, isOffline: false, loginPhase: 'logged_in' } };
      } else if (pathname === '/api/QQLogin/RefreshQRcode') {
        body = { code: 0, data: { qrcodeurl: 'https://txz.qq.com/p?k=refreshed' } };
      } else if (pathname === '/api/QQLogin/GetQQLoginInfo') {
        infoCount += 1;
        body = infoCount === 1
          ? { code: 0, data: {} }
          : { code: 0, data: { uin: '123456789', nick: '小鱼测试', avatarUrl: 'https://example.test/a.png', online: true } };
      } else if (pathname === '/api/QQLogin/SetQuickLoginQQ') {
        const payload = JSON.parse(opts.body);
        assert.deepEqual(payload, { uin: '123456789' });
        const webuiPath = path.join(dataDir, 'napcat', 'napcat', 'config', 'webui.json');
        const webui = JSON.parse(fs.readFileSync(webuiPath, 'utf8'));
        webui.autoLoginAccount = payload.uin;
        fs.writeFileSync(webuiPath, JSON.stringify(webui));
        body = { code: 0, data: null };
      } else {
        body = { code: 0, data: {} };
      }
    }
    return { ok: true, status: 200, text: async () => JSON.stringify(body) };
  };

  let switched = 0;
  const manager = createNapcatManager({
    dataDir,
    platform: 'win32',
    fetchImpl: fakeFetch,
    spawnImpl: (cmd, args, opts) => {
      spawned.push({ cmd, args, opts });
      return fakeProc;
    },
    onLoggedIn: async () => { switched += 1; return { ok: true }; },
    killTimeoutMs: 200,
    pollIntervalMs: 60000,
  });

  const started = await manager.start();
  assert.equal(started.running, true);
  assert.equal(started.pid, 4242);
  assert.equal(spawned.length, 1);
  assert.equal(spawned[0].cmd, path.join(dataDir, 'napcat', 'node.exe'));
  assert.deepEqual(spawned[0].args, [path.join(dataDir, 'napcat', 'index.js')]);
  assert.equal(spawned[0].opts.cwd, path.join(dataDir, 'napcat'));

  await manager.poll();
  let st = manager.status();
  assert.equal(st.login.loggedIn, false);
  assert.equal(st.login.qr, 'https://txz.qq.com/p?k=first');
  assert.equal(st.login.phase, 'waiting_qr');
  assert.equal(st.login.error, '');
  assert.equal(switched, 0);
  assert.equal(loginCount, 1);

  st = await manager.refreshQr();
  assert.equal(st.login.qr, 'https://txz.qq.com/p?k=refreshed');
  assert.equal(loginCount, 1);

  await manager.poll();
  st = manager.status();
  assert.equal(st.login.loggedIn, true);
  assert.equal(st.login.qr, '');
  // 登录成功瞬间 QQ 信息还没就绪：先拿到空 uin，不能因此放弃记录账号
  assert.equal(st.login.info.uin, '');
  assert.equal(calls.filter((p) => p === '/api/QQLogin/SetQuickLoginQQ').length, 0);
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(switched, 1);

  await manager.poll();
  st = manager.status();
  assert.deepEqual(st.login.info, { uin: '123456789', nick: '小鱼测试', avatarUrl: 'https://example.test/a.png', online: true });
  assert.equal(calls.filter((p) => p === '/api/QQLogin/SetQuickLoginQQ').length, 1);
  const webuiPath = path.join(dataDir, 'napcat', 'napcat', 'config', 'webui.json');
  assert.equal(JSON.parse(fs.readFileSync(webuiPath, 'utf8')).autoLoginAccount, '123456789');
  assert.equal(switched, 1);
  st = manager.status();
  assert.equal(st.autoSwitch.attempted, true);
  assert.equal(st.autoSwitch.ok, true);

  await manager.poll();
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(switched, 1);
  assert.equal(calls.filter((p) => p === '/api/QQLogin/SetQuickLoginQQ').length, 1);

  const stopped = await manager.stop();
  assert.equal(fakeProc.killCalls.length, 1);
  assert.equal(stopped.running, false);
  assert.equal(stopped.login.loggedIn, false);
  await manager.close();

  // 下次启动把记住的 QQ 交给 NapCat 自动快速登录
  const spawnedAgain = [];
  const manager2 = createNapcatManager({
    dataDir,
    platform: 'win32',
    fetchImpl: fakeFetch,
    spawnImpl: (cmd, args, opts) => {
      spawnedAgain.push({ cmd, args, opts });
      return new FakeProcess();
    },
  });
  await manager2.start();
  assert.equal(spawnedAgain.length, 1);
  assert.equal(spawnedAgain[0].opts.env.NAPCAT_QUICK_ACCOUNT, '123456789');
  // 用 -q 指定快速登录账号，并把 QQNT 的登录数据隔离到 data/napcat/profile
  assert.deepEqual(spawnedAgain[0].args, [path.join(dataDir, 'napcat', 'index.js'), '-q', '123456789']);
  const profileDir = path.join(dataDir, 'napcat', 'profile');
  assert.equal(spawnedAgain[0].opts.env.USERPROFILE, profileDir);
  assert.equal(spawnedAgain[0].opts.env.HOME, profileDir);
  assert.equal(spawnedAgain[0].opts.env.PUBLIC, path.join(profileDir, 'Public'));
  assert.equal(spawnedAgain[0].opts.env.APPDATA, path.join(profileDir, 'AppData', 'Roaming'));
  assert.equal(spawnedAgain[0].opts.env.LOCALAPPDATA, path.join(profileDir, 'AppData', 'Local'));
  assert.equal(spawnedAgain[0].opts.env.TEMP, path.join(profileDir, 'Temp'));
  assert.equal(spawnedAgain[0].opts.env.TMP, path.join(profileDir, 'Temp'));
  // QQ 内核数据目录走 NapCat 的专用环境变量，不依赖它是否读取 USERPROFILE/PUBLIC
  assert.equal(spawnedAgain[0].opts.env.NAPCAT_QQ_DATA_DIR, profileDir);
  assert.equal(spawnedAgain[0].opts.env.NAPCAT_WORKDIR, path.join(dataDir, 'napcat', 'napcat'));
  assert.equal(fs.existsSync(path.join(profileDir, 'Public')), true);
  assert.equal(fs.existsSync(path.join(profileDir, 'AppData', 'Roaming')), true);
  assert.equal(fs.existsSync(path.join(profileDir, 'Temp')), true);
  await manager2.close();
});

test('NapCat 自动登录账号：已有配置保留，接口失败时回退直接写 webui.json', async () => {
  const dataDir = tmpDir();
  prepareInstalled(dataDir);
  const configPath = path.join(dataDir, 'napcat', 'napcat', 'config', 'webui.json');
  fs.mkdirSync(path.dirname(configPath), { recursive: true });
  fs.writeFileSync(configPath, JSON.stringify({ host: '127.0.0.1', port: 6099, token: 'unit-webui-token', autoLoginAccount: '111111111' }));
  const spawned = [];
  const fakeProc = new FakeProcess();
  const calls = [];
  const fakeFetch = async (url, opts = {}) => {
    const pathname = new URL(url).pathname;
    calls.push(pathname);
    let body = { code: 0, data: {} };
    if (pathname === '/api/auth/login') {
      const payload = JSON.parse(opts.body);
      assert.equal(payload.hash, sha256(Buffer.from('unit-webui-token.napcat')));
      body = { code: 0, data: { Credential: 'cred-fallback-token' } };
    } else if (pathname === '/api/QQLogin/CheckLoginStatus') {
      body = { code: 0, data: { isLogin: true, isOffline: false, loginPhase: 'logged_in' } };
    } else if (pathname === '/api/QQLogin/GetQQLoginInfo') {
      body = { code: 0, data: { uin: '222222222', nick: '测试号', online: true } };
    } else if (pathname === '/api/QQLogin/SetQuickLoginQQ') {
      body = { code: -1, message: '写入失败' };
    }
    return { ok: true, status: 200, text: async () => JSON.stringify(body) };
  };
  const manager = createNapcatManager({
    dataDir,
    platform: 'win32',
    fetchImpl: fakeFetch,
    spawnImpl: (cmd, args, opts) => {
      spawned.push({ cmd, args, opts });
      return fakeProc;
    },
    pollIntervalMs: 25,
  });
  await manager.start();
  assert.equal(spawned[0].opts.env.NAPCAT_QUICK_ACCOUNT, '111111111');
  assert.deepEqual(spawned[0].args, [path.join(dataDir, 'napcat', 'index.js'), '-q', '111111111']);
  // 不调用 manager.poll()：服务端后台定时轮询自己发现登录并记录账号
  for (let i = 0; i < 80 && !calls.includes('/api/QQLogin/SetQuickLoginQQ'); i += 1) {
    await new Promise((resolve) => setTimeout(resolve, 25));
  }
  assert.equal(calls.includes('/api/QQLogin/SetQuickLoginQQ'), true);
  const saved = JSON.parse(fs.readFileSync(configPath, 'utf8'));
  assert.equal(saved.autoLoginAccount, '222222222');
  assert.equal(saved.token, 'unit-webui-token');
  assert.equal(saved.host, '127.0.0.1');
  assert.equal(fs.statSync(configPath).mode & 0o777, 0o600);
  await manager.close();
});

test('控制台 NapCat 接口：未登录 401，非 Windows 返回说明，二维码库可访问', async () => {
  const tmp = tmpDir();
  const configPath = path.join(tmp, 'config.json');
  fs.writeFileSync(configPath, JSON.stringify({ server: { host: '127.0.0.1', port: 0 }, access: { allowAll: true } }));
  const app = await createApp({ configPath, dataDir: path.join(tmp, 'data'), adminToken: 'unit-token', logger });
  const base = `http://127.0.0.1:${app.port}`;
  try {
    assert.equal((await fetch(`${base}/api/napcat/status`)).status, 401);
    const login = await fetch(`${base}/api/login`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ token: 'unit-token' }) });
    const cookie = login.headers.get('set-cookie').split(';')[0];
    const call = async (url, opts = {}) => {
      const res = await fetch(base + url, { ...opts, headers: { ...(opts.method === 'POST' ? { 'Content-Type': 'application/json' } : {}), cookie } });
      return { status: res.status, body: await res.json() };
    };
    const status = await call('/api/napcat/status');
    assert.equal(status.status, 200);
    assert.equal(status.body.ok, true);
    assert.equal(status.body.featureSupported, false);
    assert.equal(status.body.wsUrl, 'ws://127.0.0.1:3001');
    const install = await call('/api/napcat/install', { method: 'POST' });
    assert.equal(install.status, 400);
    assert.match(install.body.error, /只支持 Windows/);
    const start = await call('/api/napcat/start', { method: 'POST' });
    assert.equal(start.status, 400);
    const lib = await fetch(`${base}/console/uqr.mjs`);
    assert.match(lib.headers.get('content-type'), /javascript/);
    assert.match(await lib.text(), /renderSVG/);
  } finally {
    await app.close();
  }
});
