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

test('NapCat 常驻：停止小鱼不杀进程，下次启动沿用，WebUI 链接自动带 token，手动停止才结束', async () => {
  const dataDir = tmpDir();
  prepareInstalled(dataDir);
  const fakeProc = new FakeProcess();
  let unrefCalls = 0;
  fakeProc.unref = () => { unrefCalls += 1; };
  const spawned = [];
  const manager1 = createNapcatManager({
    dataDir,
    platform: 'win32',
    fetchImpl: async () => ({ ok: true, status: 200, text: async () => JSON.stringify({ code: 0, data: {} }) }),
    spawnImpl: (cmd, args, opts) => {
      spawned.push({ cmd, args, opts });
      return fakeProc;
    },
    pollIntervalMs: 60000,
  });
  const started = await manager1.start();
  assert.equal(started.running, true);
  assert.equal(spawned.length, 1);
  // 后台常驻、独立进程组，输出写日志文件，父进程退出不会带走它
  assert.equal(spawned[0].opts.detached, true);
  assert.equal(spawned[0].opts.stdio[0], 'ignore');
  assert.equal(typeof spawned[0].opts.stdio[1], 'number');
  assert.equal(typeof spawned[0].opts.stdio[2], 'number');
  assert.equal(unrefCalls, 1);
  const pidFile = path.join(dataDir, 'napcat', 'napcat.pid');
  assert.equal(fs.readFileSync(pidFile, 'utf8'), '4242');
  const token = JSON.parse(fs.readFileSync(path.join(dataDir, 'napcat', 'napcat', 'config', 'webui.json'), 'utf8')).token;
  assert.equal(started.webuiUrl, `http://127.0.0.1:6099/webui?token=${encodeURIComponent(token)}`);

  // 停止机器人（close）不会结束 NapCat，pid 文件保留供下次探测
  await manager1.close();
  assert.equal(fakeProc.killCalls.length, 0);
  assert.equal(fs.existsSync(pidFile), true);

  // 下次启动：pid 存活 + WebUI 能登录 → 直接沿用，不再 spawn
  const kills = [];
  let alive = true;
  const adoptLogin = [];
  const manager2 = createNapcatManager({
    dataDir,
    platform: 'win32',
    fetchImpl: async (url, opts = {}) => {
      const pathname = new URL(url).pathname;
      adoptLogin.push(pathname);
      assert.equal(pathname, '/api/auth/login');
      assert.equal(JSON.parse(opts.body).hash, sha256(Buffer.from(`${token}.napcat`)));
      return { ok: true, status: 200, text: async () => JSON.stringify({ code: 0, data: { Credential: 'cred-adopt' } }) };
    },
    spawnImpl: () => { throw new Error('不应该重新启动 NapCat'); },
    pidAliveImpl: () => alive,
    killImpl: (pid, signal) => { kills.push([pid, signal]); alive = false; },
    pollIntervalMs: 60000,
  });
  const adopted = await manager2.ensureRunning();
  assert.equal(adopted.running, true);
  assert.equal(adopted.pid, 4242);
  assert.equal(adoptLogin.length, 1);
  const autoStartedSecond = await manager2.start();
  assert.equal(autoStartedSecond.running, true);
  assert.equal(adoptLogin.length, 1);
  await manager2.close();
  assert.equal(kills.length, 0);

  // 只有显式点「停止 NapCat」才结束沿用的进程
  const manager3 = createNapcatManager({
    dataDir,
    platform: 'win32',
    fetchImpl: async () => ({ ok: true, status: 200, text: async () => JSON.stringify({ code: 0, data: { Credential: 'cred-adopt' } }) }),
    spawnImpl: () => { throw new Error('不应该重新启动 NapCat'); },
    pidAliveImpl: () => alive,
    killImpl: (pid, signal) => { kills.push([pid, signal]); alive = false; },
    pollIntervalMs: 60000,
  });
  await manager3.ensureRunning();
  const stopped = await manager3.stop();
  assert.deepEqual(kills, [[4242, 'SIGTERM']]);
  assert.equal(stopped.running, false);
  assert.equal(fs.existsSync(pidFile), false);
  await manager3.close();
});

test('NapCat 随机器人启动自动拉起，关闭 app 不停止它，下次启动沿用', async () => {
  const tmp = tmpDir();
  const dataDir = path.join(tmp, 'data');
  fs.mkdirSync(dataDir, { recursive: true });
  prepareInstalled(dataDir);
  const configPath = path.join(tmp, 'config.json');
  fs.writeFileSync(configPath, JSON.stringify({ server: { host: '127.0.0.1', port: 0 }, access: { allowAll: true } }));
  const fakeProc = new FakeProcess();
  fakeProc.unref = () => {};
  const spawned = [];
  const app1 = await createApp({
    configPath,
    dataDir,
    adminToken: 'unit-token',
    logger,
    napcatOptions: {
      platform: 'win32',
      fetchImpl: async () => ({ ok: true, status: 200, text: async () => JSON.stringify({ code: 0, data: {} }) }),
      spawnImpl: (cmd, args, opts) => {
        spawned.push({ cmd, args, opts });
        return fakeProc;
      },
      pollIntervalMs: 60000,
    },
  });
  for (let i = 0; i < 100 && spawned.length === 0; i += 1) {
    await new Promise((resolve) => setTimeout(resolve, 10));
  }
  assert.equal(spawned.length, 1);
  assert.equal(app1.napcat.status().running, true);
  await app1.close();
  assert.equal(fakeProc.killCalls.length, 0);
  const pidFile = path.join(dataDir, 'napcat', 'napcat.pid');
  assert.equal(fs.existsSync(pidFile), true);

  let logins = 0;
  const app2 = await createApp({
    configPath,
    dataDir,
    adminToken: 'unit-token',
    logger,
    napcatOptions: {
      platform: 'win32',
      fetchImpl: async (url, opts = {}) => {
        const pathname = new URL(url).pathname;
        if (pathname === '/api/auth/login') {
          logins += 1;
          const token = JSON.parse(fs.readFileSync(path.join(dataDir, 'napcat', 'napcat', 'config', 'webui.json'), 'utf8')).token;
          assert.equal(JSON.parse(opts.body).hash, sha256(Buffer.from(`${token}.napcat`)));
          return { ok: true, status: 200, text: async () => JSON.stringify({ code: 0, data: { Credential: 'cred-restart' } }) };
        }
        if (pathname === '/api/QQLogin/CheckLoginStatus') {
          return { ok: true, status: 200, text: async () => JSON.stringify({ code: 0, data: { isLogin: true, isOffline: false, loginPhase: 'logged_in' } }) };
        }
        if (pathname === '/api/QQLogin/GetQQLoginInfo') {
          return { ok: true, status: 200, text: async () => JSON.stringify({ code: 0, data: { uin: '123456789', nick: '沿用测试', online: true } }) };
        }
        return { ok: true, status: 200, text: async () => JSON.stringify({ code: 0, data: null }) };
      },
      spawnImpl: () => { throw new Error('不应该重新启动 NapCat'); },
      pidAliveImpl: () => true,
      killImpl: () => { throw new Error('close 不应该杀 NapCat'); },
      pollIntervalMs: 60000,
    },
  });
  for (let i = 0; i < 100 && app2.napcat.status().pid !== 4242; i += 1) {
    await new Promise((resolve) => setTimeout(resolve, 10));
  }
  assert.equal(logins >= 1, true);
  assert.equal(app2.napcat.status().running, true);
  assert.equal(app2.napcat.status().pid, 4242);
  await app2.close();
  assert.equal(fs.existsSync(pidFile), true);
});

test('NapCat 沿用常驻进程：刚启动的 PID 会等 WebUI 就绪，陈旧 PID 不误用', async () => {
  const dataDir = tmpDir();
  prepareInstalled(dataDir);
  const configDir = path.join(dataDir, 'napcat', 'napcat', 'config');
  fs.mkdirSync(configDir, { recursive: true });
  fs.writeFileSync(path.join(configDir, 'webui.json'), JSON.stringify({ host: '127.0.0.1', port: 6099, token: 'stale-token' }));
  const pidPath = path.join(dataDir, 'napcat', 'napcat.pid');
  const webuiDown = async () => { throw new Error('connect ECONNREFUSED 127.0.0.1:6099'); };

  // 刚拉起（pid 文件是新的）但 WebUI 还没就绪：沿用等轮询，不重复启动
  fs.writeFileSync(pidPath, '5150');
  const fresh = createNapcatManager({
    dataDir,
    platform: 'win32',
    fetchImpl: webuiDown,
    spawnImpl: () => { throw new Error('不应该重新启动 NapCat'); },
    pidAliveImpl: () => true,
    pollIntervalMs: 60000,
  });
  const adopted = await fresh.start();
  assert.equal(adopted.running, true);
  assert.equal(adopted.pid, 5150);
  await fresh.close();

  // 很久以前的 pid 文件（例如重启电脑后 PID 被别的进程复用）：不沿用，重新拉起
  const old = new Date(Date.now() - 5 * 60 * 1000);
  fs.utimesSync(pidPath, old, old);
  const spawned = [];
  const restarted = createNapcatManager({
    dataDir,
    platform: 'win32',
    fetchImpl: webuiDown,
    spawnImpl: (cmd, args, opts) => {
      spawned.push({ cmd, args, opts });
      return new FakeProcess();
    },
    pidAliveImpl: () => true,
    pollIntervalMs: 60000,
  });
  const st = await restarted.start();
  assert.equal(spawned.length, 1);
  assert.equal(st.running, true);
  assert.equal(st.pid, 4242);
  assert.equal(fs.readFileSync(pidPath, 'utf8'), '4242');
  await restarted.close();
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

test('NapCat 停止：Windows 下结束整棵进程树，不只杀主进程', async () => {
  const dataDir = tmpDir();
  prepareInstalled(dataDir);
  const fakeProc = new FakeProcess();
  fakeProc.spawnfile = path.join(dataDir, 'napcat', 'node.exe');
  const killCalls = [];
  let started = 0;
  const manager = createNapcatManager({
    dataDir,
    platform: 'win32',
    fetchImpl: async (url) => {
      const pathname = new URL(url).pathname;
      let body = { code: 0, data: { Credential: 'cred-tree' } };
      if (pathname === '/api/QQLogin/CheckLoginStatus') body = { code: 0, data: { isLogin: false, loginPhase: 'waiting_qr' } };
      else if (pathname !== '/api/auth/login') body = { code: 0, data: null };
      return { ok: true, status: 200, text: async () => JSON.stringify(body) };
    },
    spawnImpl: () => { started += 1; return fakeProc; },
    killImpl: (pid, signal) => {
      killCalls.push([pid, signal]);
      setImmediate(() => fakeProc.emit('exit', 0, null));
    },
    pollIntervalMs: 60000,
    killTimeoutMs: 100,
  });
  const st = await manager.start();
  assert.equal(st.running, true);
  const stopped = await manager.stop();
  assert.equal(started, 1);
  // Windows 上传的是真实的 ChildProcess（带 spawnfile）：走 killImpl（taskkill /T）结束整棵树，而不是 proc.kill 只杀主进程
  assert.deepEqual(killCalls, [[fakeProc.pid, 'SIGTERM']]);
  assert.deepEqual(fakeProc.killCalls, []);
  assert.equal(stopped.running, false);
  await manager.close();
});
