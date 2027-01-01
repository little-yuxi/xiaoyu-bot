import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {
  isActiveUpdateJob,
  previousReleaseVersion,
  readReleaseVersion,
  readUpdateJob,
  rollbackUpdate,
  symlinkTarget,
  writeUpdateJob,
} from './update.mjs';

const MANAGED_SERVICE_NAME = 'xiaoyu-bot';

export function defaultManagedHome(env = process.env) {
  return env.XIAOYU_BOT_HOME || path.join(os.homedir(), '.xiaoyu-bot', 'app');
}

function wait(ms, signal) {
  return new Promise((resolve) => {
    if (signal?.aborted) return resolve();
    let timer;
    const done = () => {
      clearTimeout(timer);
      signal?.removeEventListener('abort', done);
      resolve();
    };
    timer = setTimeout(done, ms);
    signal?.addEventListener('abort', done, { once: true });
  });
}

function raceTimeout(promise, ms) {
  let timer;
  return Promise.race([
    promise,
    new Promise((resolve) => {
      timer = setTimeout(() => resolve({ type: 'timeout' }), ms);
    }),
  ]).finally(() => clearTimeout(timer));
}

async function exitWithin(exitPromise, ms) {
  return raceTimeout(exitPromise.then(() => ({ type: 'exited' })), ms);
}

function resolveHealthUrl({ healthUrl, configPath, env }) {
  if (healthUrl) return healthUrl;
  let config = {};
  try {
    config = JSON.parse(fs.readFileSync(configPath, 'utf8'));
  } catch {}
  const host = env.XIAOYU_BOT_HOST || config?.server?.host || '127.0.0.1';
  const port = Number(env.XIAOYU_BOT_PORT || config?.server?.port || 8730);
  const probeHost = !host || host === '0.0.0.0' || host === '::' ? '127.0.0.1' : host;
  const formattedHost = probeHost.includes(':') && !probeHost.startsWith('[') ? `[${probeHost}]` : probeHost;
  return `http://${formattedHost}:${port}/healthz`;
}

async function defaultProbe(url, expectedVersion) {
  const res = await fetch(url, { signal: AbortSignal.timeout(1500) });
  if (!res.ok) return false;
  const body = await res.json().catch(() => null);
  return Boolean(body && body.ok === true && body.name === 'xiaoyu-bot' && body.version === expectedVersion);
}

async function stopChild(child, exitPromise, timeouts, log) {
  if (!child || child.exitCode !== null || child.signalCode !== null) return;
  if (child.connected) {
    try {
      child.send({ type: 'xiaoyu-bot:shutdown', reason: 'supervisor-restart' });
    } catch {}
  }
  if ((await exitWithin(exitPromise, timeouts.shutdownMs)).type === 'exited') return;
  log.warn?.('看护进程：子进程未在时限内退出，发送 SIGTERM');
  try { child.kill('SIGTERM'); } catch {}
  if ((await exitWithin(exitPromise, timeouts.sigtermMs)).type === 'exited') return;
  log.warn?.('看护进程：子进程仍未退出，发送 SIGKILL');
  try { child.kill('SIGKILL'); } catch {}
  await exitWithin(exitPromise, 2000);
}

function jobFailureReason(boot, healthFailed) {
  if (healthFailed) return `健康检查未通过（${healthFailed}）`;
  if (boot.type === 'timeout') return '等待启动就绪超时';
  const info = boot.info || {};
  return `子进程提前退出${info.code !== undefined ? `（code=${info.code}）` : ''}${info.signal ? `（signal=${info.signal}）` : ''}`;
}

export async function runSupervisor(options = {}) {
  const env = options.env || process.env;
  const installDir = path.resolve(options.installDir || defaultManagedHome(env));
  const configPath = options.configPath || env.XIAOYU_BOT_CONFIG || path.join(installDir, 'config.json');
  const dataDir = options.dataDir || env.XIAOYU_BOT_DATA_DIR || path.join(installDir, 'data');
  const log = options.logger || console;
  const timeouts = {
    shutdownMs: options.shutdownTimeoutMs ?? 10000,
    sigtermMs: options.sigtermTimeoutMs ?? 5000,
  };
  const bootTimeoutMs = options.bootTimeoutMs ?? 30000;
  const healthTimeoutMs = options.healthTimeoutMs ?? 30000;
  const healthIntervalMs = options.healthIntervalMs ?? 1000;
  const backoffBaseMs = options.backoffBaseMs ?? 1000;
  const backoffMaxMs = options.backoffMaxMs ?? 10000;
  const probe = options.probe || defaultProbe;
  const healthUrl = resolveHealthUrl({ healthUrl: options.healthUrl, configPath, env });
  const internalAbort = new AbortController();
  let stopping = false;
  let activeChild = null;
  let activeExit = null;
  let failures = 0;
  let currentVersion = '';
  const startedAt = new Date().toISOString();

  fs.mkdirSync(dataDir, { recursive: true });
  const stateFile = path.join(dataDir, 'supervisor.json');
  const writeState = (state = 'running') => {
    try {
      const record = {
        pid: process.pid,
        state,
        currentVersion: currentVersion || currentReleaseVersionSafe(installDir),
        previousVersion: previousReleaseVersion(installDir) || '',
        startedAt,
        updatedAt: new Date().toISOString(),
      };
      const tmp = `${stateFile}.tmp-${process.pid}`;
      fs.writeFileSync(tmp, JSON.stringify(record, null, 2) + '\n', { mode: 0o600 });
      fs.renameSync(tmp, stateFile);
    } catch (err) {
      log.warn?.(`看护进程：写状态文件失败：${err.message}`);
    }
  };

  const stopActiveChild = () => {
    if (activeChild && activeExit) void stopChild(activeChild, activeExit, timeouts, log);
  };
  const onStopSignal = (signalName) => {
    if (stopping) return;
    stopping = true;
    log.info?.(`看护进程：收到 ${signalName}，正在停止…`);
    internalAbort.abort();
    stopActiveChild();
  };
  const onSigterm = () => onStopSignal('SIGTERM');
  const onSigint = () => onStopSignal('SIGINT');
  process.once('SIGTERM', onSigterm);
  process.once('SIGINT', onSigint);
  const externalSignal = options.signal;
  const onExternalAbort = () => onStopSignal('ABORT');
  if (externalSignal) {
    if (externalSignal.aborted) {
      stopping = true;
      internalAbort.abort();
    } else {
      externalSignal.addEventListener('abort', onExternalAbort, { once: true });
    }
  }

  try {
    writeState();
    while (!stopping) {
      const currentLink = path.join(installDir, 'current');
      const target = symlinkTarget(currentLink);
      if (!target) {
        throw new Error(`找不到当前版本：${currentLink} 不是有效软链接，请先完成一键安装或迁移`);
      }
      const releaseDir = path.resolve(installDir, target);
      const version = readReleaseVersion(releaseDir);
      const entry = path.join(releaseDir, 'src', 'cli.mjs');
      if (!version) throw new Error(`当前版本缺少有效 package.json：${releaseDir}`);
      if (!fs.existsSync(entry)) throw new Error(`当前版本缺少启动入口：${entry}`);
      currentVersion = version;
      const bootDesc = `v${version}`;

      log.info?.(`看护进程：启动 ${bootDesc}（${process.execPath} ${entry} start）`);
      const child = spawn(process.execPath, [entry, 'start'], {
        cwd: releaseDir,
        env: {
          ...env,
          XIAOYU_BOT_HOME: installDir,
          XIAOYU_BOT_SUPERVISED: '1',
          XIAOYU_BOT_CONFIG: configPath,
          XIAOYU_BOT_DATA_DIR: dataDir,
        },
        stdio: ['ignore', 'inherit', 'inherit', 'ipc'],
        windowsHide: true,
      });
      activeChild = child;
      let exitInfo = null;
      let exited = false;
      let resolveExit;
      const exitPromise = new Promise((resolve) => { resolveExit = resolve; });
      activeExit = exitPromise;
      const finishExit = (info) => {
        if (exited) return;
        exited = true;
        exitInfo = info;
        resolveExit(info);
      };
      child.once('exit', (code, signal) => finishExit({ code, signal }));
      child.once('error', (err) => {
        log.error?.(`看护进程：子进程错误：${err.message}`);
        finishExit({ code: null, signal: 'spawn-error', error: err.message });
      });
      let resolveReady;
      let resolvePending;
      let pendingAccepted = false;
      const readyPromise = new Promise((resolve) => { resolveReady = resolve; });
      const pendingPromise = new Promise((resolve) => { resolvePending = resolve; });
      child.on('message', (message) => {
        if (!message || typeof message !== 'object') return;
        if (message.type === 'xiaoyu-bot:ready') {
          resolveReady(message);
          return;
        }
        if (message.type === 'xiaoyu-bot:restart-request') {
          if (pendingAccepted) return;
          const job = readUpdateJob(dataDir);
          if (job && isActiveUpdateJob(job)) {
            log.warn?.('看护进程：有更新任务进行中，忽略普通重启请求');
            return;
          }
          pendingAccepted = true;
          try {
            child.send({ type: 'xiaoyu-bot:restart-ack', ok: true, requestId: message.requestId });
          } catch {}
          log.info?.(`看护进程：收到重启请求（${message.action || 'restart'}），准备重启…`);
          resolvePending(message);
          return;
        }
        if (message.type !== 'xiaoyu-bot:update-prepared' || pendingAccepted) return;
        const targetVersion = typeof message.targetVersion === 'string' ? message.targetVersion : '';
        const actual = currentReleaseVersionSafe(installDir);
        if (!targetVersion || actual !== targetVersion) {
          const error = `重启目标版本不一致（看护进程看到 v${actual || '?'}，收到 v${targetVersion || '?'}）`;
          log.error?.(`看护进程：${error}`);
          try { child.send({ type: 'xiaoyu-bot:update-ack', ok: false, error }); } catch {}
          const job = readUpdateJob(dataDir);
          if (job && job.id === message.jobId && job.status === 'restarting') {
            try {
              writeUpdateJob(dataDir, {
                ...job,
                status: 'failed',
                error,
                message: `更新失败：${error}`,
                finishedAt: new Date().toISOString(),
              });
            } catch {}
          }
          return;
        }
        pendingAccepted = true;
        try { child.send({ type: 'xiaoyu-bot:update-ack', ok: true, jobId: message.jobId }); } catch {}
        resolvePending(message);
      });

      const boot = await raceTimeout(Promise.race([
        readyPromise.then((message) => ({ type: 'ready', message })),
        exitPromise.then((info) => ({ type: 'exit', info })),
      ]), bootTimeoutMs);

      if (stopping) {
        await stopChild(child, exitPromise, timeouts, log);
        break;
      }

      if (boot.type !== 'ready') {
        if (boot.type === 'timeout') await stopChild(child, exitPromise, timeouts, log);
        activeChild = null;
        activeExit = null;
        const reason = jobFailureReason(boot, '');
        log.error?.(`看护进程：启动 ${bootDesc} 失败：${reason}`);
        const handled = handleRestartFailure({ reason, dataDir, installDir, log });
        failures = failures + 1;
        if (!handled) await wait(Math.min(backoffMaxMs, backoffBaseMs * (2 ** Math.min(failures - 1, 5))), internalAbort.signal);
        continue;
      }

      const readyMessage = boot.message || {};
      log.info?.(`看护进程：${bootDesc} 已就绪（pid=${readyMessage.pid ?? '?'}），检查健康状态…`);
      let healthFailed = '';
      let healthy = false;
      const healthDeadline = Date.now() + healthTimeoutMs;
      while (!stopping && Date.now() < healthDeadline) {
        if (exitInfo) { healthFailed = '健康检查期间子进程退出'; break; }
        try {
          if (await probe(healthUrl, version)) { healthy = true; break; }
        } catch {}
        await wait(healthIntervalMs, internalAbort.signal);
      }
      if (!stopping && !healthy && !healthFailed) healthFailed = `超过 ${Math.round(healthTimeoutMs / 1000)} 秒未通过`;

      if (stopping) {
        await stopChild(child, exitPromise, timeouts, log);
        break;
      }

      if (!healthy) {
        await stopChild(child, exitPromise, timeouts, log);
        activeChild = null;
        activeExit = null;
        log.error?.(`看护进程：${bootDesc} 启动检查失败：${healthFailed}`);
        const handled = handleRestartFailure({
          reason: jobFailureReason({ type: 'timeout' }, healthFailed),
          dataDir,
          installDir,
          log,
        });
        failures = failures + 1;
        if (!handled) await wait(Math.min(backoffMaxMs, backoffBaseMs * (2 ** Math.min(failures - 1, 5))), internalAbort.signal);
        continue;
      }

      markRestartSuccess({ dataDir, installDir, version, log });
      failures = 0;
      currentVersion = version;
      writeState();
      log.info?.(`看护进程：${bootDesc} 运行正常`);

      const running = await Promise.race([
        pendingPromise.then((message) => ({ type: 'restart', message })),
        exitPromise.then((info) => ({ type: 'exit', info })),
      ]);
      if (stopping) {
        await stopChild(child, exitPromise, timeouts, log);
        break;
      }
      if (running.type === 'restart') {
        log.info?.(`看护进程：收到重启请求（${running.message.action || 'update'} → v${running.message.targetVersion}），正在优雅停止旧进程…`);
        await stopChild(child, exitPromise, timeouts, log);
        activeChild = null;
        activeExit = null;
        continue;
      }
      activeChild = null;
      activeExit = null;
      log.warn?.(`看护进程：${bootDesc} 意外退出（code=${running.info?.code ?? '?'}，signal=${running.info?.signal ?? '-'}）`);
      failures = failures + 1;
      await wait(Math.min(backoffMaxMs, backoffBaseMs * (2 ** Math.min(failures - 1, 5))), internalAbort.signal);
    }
  } finally {
    process.removeListener('SIGTERM', onSigterm);
    process.removeListener('SIGINT', onSigint);
    externalSignal?.removeEventListener('abort', onExternalAbort);
    stopActiveChild();
    if (activeExit) await exitWithin(activeExit, timeouts.sigtermMs);
    writeState('stopped');
  }
}

function currentReleaseVersionSafe(installDir) {
  const target = symlinkTarget(path.join(installDir, 'current'));
  if (!target) return '';
  return readReleaseVersion(path.resolve(installDir, target));
}

function markRestartSuccess({ dataDir, installDir, version, log }) {
  const job = readUpdateJob(dataDir);
  if (!isActiveUpdateJob(job) || job.status !== 'restarting') return;
  try {
    if (job.action === 'rollback') {
      writeUpdateJob(dataDir, {
        ...job,
        status: 'rolled_back',
        rolledBackTo: version,
        message: `已回滚到 v${version}`,
        error: '',
        percent: 100,
        finishedAt: new Date().toISOString(),
      });
      log.info?.(`看护进程：回滚任务 ${job.id} 已恢复为 v${version}`);
    } else {
      writeUpdateJob(dataDir, {
        ...job,
        status: 'success',
        targetVersion: version,
        message: `已更新到 v${version}`,
        error: '',
        percent: 100,
        finishedAt: new Date().toISOString(),
      });
      log.info?.(`看护进程：更新任务 ${job.id} 已成功切换到 v${version}`);
    }
  } catch (err) {
    log.error?.(`看护进程：记录更新任务状态失败：${err.message}`);
  }
}

function handleRestartFailure({ reason, dataDir, installDir, log }) {
  const job = readUpdateJob(dataDir);
  if (!isActiveUpdateJob(job) || job.status !== 'restarting') return false;
  const now = new Date().toISOString();
  if (job.action === 'rollback') {
    let swapped = false;
    try {
      rollbackUpdate(installDir);
      swapped = true;
    } catch (err) {
      log.error?.(`看护进程：回滚失败后切回原版本失败：${err.message}`);
    }
    try {
      writeUpdateJob(dataDir, {
        ...job,
        status: 'failed',
        error: `回滚后启动失败：${reason}`,
        message: `回滚后启动失败，${swapped ? '已切回原版本' : '原版本未能自动切回'}：${reason}`,
        finishedAt: now,
      });
    } catch (err) {
      log.error?.(`看护进程：记录回滚失败状态出错：${err.message}`);
    }
    return swapped;
  }
  let rolledBackTo = previousReleaseVersion(installDir) || '';
  let swapError = '';
  try {
    rollbackUpdate(installDir);
    rolledBackTo = currentReleaseVersionSafe(installDir) || rolledBackTo;
  } catch (err) {
    swapError = `；自动回滚失败：${err.message}`;
    log.error?.(`看护进程：自动回滚失败：${err.message}`);
  }
  try {
    writeUpdateJob(dataDir, {
      ...job,
      status: 'rolled_back',
      rolledBackTo,
      error: `新版本启动失败：${reason}`,
      message: swappedMessage(rolledBackTo, swapError),
      percent: 100,
      finishedAt: now,
    });
  } catch (err) {
    log.error?.(`看护进程：记录自动回滚状态出错：${err.message}`);
  }
  return !swapError;
}

function swappedMessage(rolledBackTo, swapError) {
  if (swapError) return `新版本启动失败，自动回滚未能完成${swapError}`;
  return rolledBackTo ? `新版本启动失败，已自动回滚到 v${rolledBackTo}` : '新版本启动失败，已自动回滚';
}

if (process.argv[1] && import.meta.url === new URL(`file://${path.resolve(process.argv[1])}`).href) {
  runSupervisor().catch((err) => {
    console.error(`看护进程启动失败：${err.message}`);
    process.exitCode = 1;
  });
}
