import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { UpdateService } from '../src/update-service.mjs';
import { runSupervisor } from '../src/supervisor.mjs';
import { currentReleaseVersion, previousReleaseVersion, readUpdateJob, writeUpdateJob } from '../src/update.mjs';

const quietLogger = { info() {}, warn() {}, error() {}, debug() {} };

function tmpDir(prefix = 'yc-update-') {
  return fs.mkdtempSync(path.join(os.tmpdir(), prefix));
}

function writeRelease(installDir, version) {
  const dir = path.join(installDir, 'releases', version);
  fs.mkdirSync(path.join(dir, 'src'), { recursive: true });
  fs.writeFileSync(path.join(dir, 'package.json'), JSON.stringify({ name: 'xiaoyu-bot', version, type: 'module' }));
  fs.writeFileSync(path.join(dir, 'src', 'cli.mjs'), `
import fs from 'node:fs';
const pkg = JSON.parse(fs.readFileSync(new URL('../package.json', import.meta.url), 'utf8'));
process.send?.({ type: 'xiaoyu-bot:ready', pid: process.pid, version: pkg.version });
process.on('message', (message) => {
  if (message?.type === 'xiaoyu-bot:shutdown') process.exit(0);
});
const trigger = process.env.FAKE_CHILD_TRIGGER;
if (trigger) {
  let sent = false;
  setInterval(() => {
    if (sent) return;
    try {
      const [jobId, targetVersion] = fs.readFileSync(trigger, 'utf8').trim().split(/\\s+/);
      if (!jobId || !targetVersion || targetVersion === pkg.version) return;
      sent = true;
      process.send?.({ type: 'xiaoyu-bot:update-prepared', action: 'update', jobId, targetVersion });
    } catch {}
  }, 30);
}
`);
  return dir;
}

function setLink(installDir, linkName, version) {
  const link = path.join(installDir, linkName);
  fs.rmSync(link, { force: true, recursive: true });
  fs.symlinkSync(path.join('releases', version), link, 'dir');
}

function switchCurrent(installDir, version) {
  const link = path.join(installDir, 'current');
  const tmp = `${link}.tmp`;
  fs.rmSync(tmp, { force: true });
  fs.symlinkSync(path.join('releases', version), tmp, 'dir');
  fs.renameSync(tmp, link);
}

function buildReleaseArchive(version, files = {}) {
  const work = tmpDir('yc-archive-');
  const root = path.join(work, 'xiaoyu-bot');
  fs.mkdirSync(path.join(root, 'src'), { recursive: true });
  fs.writeFileSync(path.join(root, 'package.json'), JSON.stringify({ name: 'xiaoyu-bot', version }));
  for (const [name, content] of Object.entries(files)) {
    const file = path.join(root, name);
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, content);
  }
  const archive = path.join(work, `xiaoyu-bot-${version}.tar.gz`);
  execFileSync('tar', ['-czf', archive, '-C', work, 'xiaoyu-bot']);
  const sha256 = createHash('sha256').update(fs.readFileSync(archive)).digest('hex');
  return { work, archive, sha256, size: fs.statSync(archive).size };
}

function writeManifest(dir, version, archiveInfo) {
  fs.mkdirSync(dir, { recursive: true });
  const localArchive = path.join(dir, path.basename(archiveInfo.archive));
  fs.copyFileSync(archiveInfo.archive, localArchive);
  const manifestFile = path.join(dir, 'update.json');
  const manifest = {
    version,
    url: path.basename(localArchive),
    sha256: archiveInfo.sha256,
    size: archiveInfo.size,
    notes: 'test release',
  };
  fs.writeFileSync(manifestFile, JSON.stringify(manifest));
  return manifestFile;
}

async function waitFor(fn, timeoutMs = 8000) {
  const deadline = Date.now() + timeoutMs;
  for (;;) {
    const value = await fn();
    if (value) return value;
    if (Date.now() > deadline) throw new Error('等待条件超时');
    await new Promise((resolve) => setTimeout(resolve, 30));
  }
}

test('UpdateService：下载校验后切换版本，并通过看护通道完成更新；也支持回滚', async () => {
  const base = tmpDir();
  const installDir = path.join(base, 'app');
  const dataDir = path.join(base, 'data');
  const releaseDir = path.join(base, 'bundle');
  const archiveInfo = buildReleaseArchive('0.2.0', { 'marker.txt': 'v2' });
  const manifestFile = writeManifest(releaseDir, '0.2.0', archiveInfo);
  writeRelease(installDir, '0.1.0');
  fs.mkdirSync(installDir, { recursive: true });
  setLink(installDir, 'current', '0.1.0');
  fs.mkdirSync(dataDir, { recursive: true });
  const calls = [];
  const service = new UpdateService({
    dataDir,
    installDir,
    manifestUrl: manifestFile,
    currentVersion: '0.1.0',
    supervised: true,
    notify: (message) => {
      calls.push(message);
      const job = readUpdateJob(dataDir);
      writeUpdateJob(dataDir, {
        ...job,
        status: message.action === 'rollback' ? 'rolled_back' : 'success',
        message: message.action === 'rollback' ? '已回滚' : '已更新',
        percent: 100,
        finishedAt: new Date().toISOString(),
      });
    },
    logger: quietLogger,
  });
  assert.equal(service.getStatus().supervised, true);
  const started = service.startUpdate();
  assert.equal(started.status, 'queued');
  await waitFor(() => ['success', 'failed', 'rolled_back'].includes(service.getJob()?.status));
  assert.equal(service.getJob().status, 'success');
  assert.equal(calls[0].targetVersion, '0.2.0');
  assert.equal(calls[0].action, 'update');
  assert.equal(currentReleaseVersion(installDir), '0.2.0');
  assert.equal(previousReleaseVersion(installDir), '0.1.0');
  assert.equal(fs.readFileSync(path.join(installDir, 'current', 'marker.txt'), 'utf8'), 'v2');
  assert.equal(fs.existsSync(path.join(installDir, '.update-')), false);

  const rollback = service.startRollback();
  assert.equal(rollback.action, 'rollback');
  await waitFor(() => service.getJob()?.action === 'rollback' && service.getJob()?.status === 'rolled_back');
  assert.equal(calls.at(-1).action, 'rollback');
  assert.equal(currentReleaseVersion(installDir), '0.1.0');
  assert.equal(previousReleaseVersion(installDir), '0.2.0');
});

test('UpdateService：切换后无法通知看护进程时会自动切回并标记失败', async () => {
  const base = tmpDir();
  const installDir = path.join(base, 'app');
  const dataDir = path.join(base, 'data');
  const archiveInfo = buildReleaseArchive('0.2.0');
  const manifestFile = writeManifest(base, '0.2.0', archiveInfo);
  writeRelease(installDir, '0.1.0');
  setLink(installDir, 'current', '0.1.0');
  fs.mkdirSync(dataDir, { recursive: true });
  const service = new UpdateService({
    dataDir,
    installDir,
    manifestUrl: manifestFile,
    currentVersion: '0.1.0',
    supervised: true,
    notify: async () => { throw new Error('IPC 已断开'); },
    logger: quietLogger,
  });
  service.startUpdate();
  await waitFor(() => service.getJob()?.status === 'failed');
  assert.match(service.getJob().error, /无法通知看护进程/);
  assert.equal(currentReleaseVersion(installDir), '0.1.0');
});

test('UpdateService：非看护模式/无清单/重复任务拒绝启动', () => {
  const base = tmpDir();
  const installDir = path.join(base, 'app');
  fs.mkdirSync(installDir, { recursive: true });
  const idle = new UpdateService({ dataDir: base, installDir, manifestUrl: '/tmp/no-such.json', currentVersion: '1.0.0', logger: quietLogger });
  assert.throws(() => idle.startUpdate(), (err) => err.statusCode === 409 && /看护进程/.test(err.message));
  const configured = new UpdateService({ dataDir: base, installDir, manifestUrl: '/tmp/no-such.json', currentVersion: '1.0.0', supervised: true, notify: () => {}, logger: quietLogger });
  fs.writeFileSync(path.join(base, 'update-job.json'), JSON.stringify({ id: 'u-1', action: 'update', status: 'downloading' }));
  assert.throws(() => configured.startUpdate(), (err) => err.statusCode === 409 && /正在进行/.test(err.message));
  fs.rmSync(path.join(base, 'update-job.json'));
  const noManifest = new UpdateService({ dataDir: base, installDir, manifestUrl: '', currentVersion: '1.0.0', supervised: true, notify: () => {}, logger: quietLogger });
  assert.throws(() => noManifest.startUpdate(), (err) => err.statusCode === 400 && /更新清单/.test(err.message));
});

test('看护进程：收到更新通知后重启到新版本并标记任务成功', async () => {
  const base = tmpDir();
  const installDir = path.join(base, 'app');
  const dataDir = path.join(base, 'data');
  fs.mkdirSync(dataDir, { recursive: true });
  writeRelease(installDir, '1.0.0');
  fs.mkdirSync(installDir, { recursive: true });
  writeRelease(installDir, '2.0.0');
  fs.mkdirSync(path.join(installDir, 'releases'), { recursive: true });
  setLink(installDir, 'current', '1.0.0');
  setLink(installDir, 'previous', '1.0.0');
  const trigger = path.join(base, 'trigger.txt');
  const controller = new AbortController();
  const probeCalls = [];
  const run = runSupervisor({
    installDir,
    dataDir,
    configPath: path.join(base, 'config.json'),
    env: { ...process.env, FAKE_CHILD_TRIGGER: trigger },
    probe: async (_url, version) => { probeCalls.push(version); return true; },
    signal: controller.signal,
    logger: quietLogger,
    bootTimeoutMs: 2000,
    healthTimeoutMs: 2000,
    healthIntervalMs: 40,
    backoffBaseMs: 50,
    backoffMaxMs: 100,
    shutdownTimeoutMs: 1000,
    sigtermTimeoutMs: 500,
  });
  try {
    await waitFor(() => fs.existsSync(path.join(dataDir, 'supervisor.json')));
    await waitFor(() => probeCalls.includes('1.0.0'));
    fs.writeFileSync(trigger, '');
    const job = writeUpdateJob(dataDir, {
      id: 'u-supervisor', action: 'update', status: 'restarting',
      currentVersion: '1.0.0', targetVersion: '2.0.0', message: '准备重启',
    });
    setLink(installDir, 'previous', '1.0.0');
    switchCurrent(installDir, '2.0.0');
    fs.writeFileSync(trigger, `${job.id} 2.0.0\n`);
    await waitFor(() => readUpdateJob(dataDir)?.status === 'success');
    assert.equal(currentReleaseVersion(installDir), '2.0.0');
    assert.equal(probeCalls.includes('2.0.0'), true);
    assert.match(readUpdateJob(dataDir).message, /已更新到 v2\.0\.0/);
  } finally {
    controller.abort();
    await run;
  }
});

test('看护进程：新版本健康检查失败时自动回滚到上一版本', async () => {
  const base = tmpDir();
  const installDir = path.join(base, 'app');
  const dataDir = path.join(base, 'data');
  fs.mkdirSync(dataDir, { recursive: true });
  writeRelease(installDir, '1.0.0');
  writeRelease(installDir, '2.0.0');
  fs.mkdirSync(path.join(installDir, 'releases'), { recursive: true });
  setLink(installDir, 'current', '2.0.0');
  setLink(installDir, 'previous', '1.0.0');
  writeUpdateJob(dataDir, {
    id: 'u-bad', action: 'update', status: 'restarting',
    currentVersion: '1.0.0', targetVersion: '2.0.0', message: '准备重启到 2.0.0',
  });
  const controller = new AbortController();
  const probed = [];
  const run = runSupervisor({
    installDir,
    dataDir,
    configPath: path.join(base, 'config.json'),
    env: { ...process.env },
    probe: async (_url, version) => { probed.push(version); return version === '1.0.0'; },
    signal: controller.signal,
    logger: quietLogger,
    bootTimeoutMs: 2000,
    healthTimeoutMs: 300,
    healthIntervalMs: 50,
    backoffBaseMs: 50,
    backoffMaxMs: 100,
    shutdownTimeoutMs: 1000,
    sigtermTimeoutMs: 500,
  });
  try {
    await waitFor(() => readUpdateJob(dataDir)?.status === 'rolled_back', 8000);
    const job = readUpdateJob(dataDir);
    assert.equal(job.status, 'rolled_back');
    assert.equal(job.rolledBackTo, '1.0.0');
    assert.match(job.error, /健康检查未通过/);
    assert.equal(currentReleaseVersion(installDir), '1.0.0');
    await waitFor(() => probed.includes('1.0.0'));
  } finally {
    controller.abort();
    await run;
  }
});
