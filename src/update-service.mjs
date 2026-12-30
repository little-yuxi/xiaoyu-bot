import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import {
  checkForUpdate,
  compareVersions,
  downloadUpdate,
  extractRelease,
  isActiveUpdateJob,
  loadManifest,
  previousReleaseVersion,
  readReleaseVersion,
  readUpdateJob,
  rollbackUpdate,
  writeUpdateJob,
} from './update.mjs';

function httpError(message, statusCode = 400) {
  return Object.assign(new Error(message), { statusCode });
}

export class UpdateService {
  constructor({ dataDir, installDir, manifestUrl, currentVersion, supervised = false, notify = null, logger = console }) {
    this.dataDir = dataDir;
    this.installDir = installDir || '';
    this.manifestUrl = manifestUrl || '';
    this.currentVersion = currentVersion;
    this.notify = typeof notify === 'function' ? notify : null;
    this.supervised = Boolean(supervised && this.notify && this.installDir);
    this.log = logger;
  }

  getJob() {
    return readUpdateJob(this.dataDir);
  }

  getStatus() {
    const job = this.getJob();
    return {
      currentVersion: this.currentVersion,
      previousVersion: this.installDir ? (previousReleaseVersion(this.installDir) || '') : '',
      supervised: this.supervised,
      managed: Boolean(this.installDir),
      active: isActiveUpdateJob(job),
      job,
    };
  }

  assertCanStart() {
    if (!this.supervised) {
      throw httpError('当前不是由看护进程托管的安装方式，网页一键更新不可用；请用命令行更新并重启，或先用一键安装/系统服务方式部署。', 409);
    }
    if (!this.manifestUrl) throw httpError('还没有配置更新清单地址', 400);
    if (isActiveUpdateJob(this.getJob())) throw httpError('已有更新任务正在进行，请稍候', 409);
  }

  startUpdate() {
    this.assertCanStart();
    const job = this._newJob('update', '');
    setImmediate(() => { this._runUpdate(job); });
    return job;
  }

  startRollback() {
    this.assertCanStart();
    const previousVersion = this.installDir ? previousReleaseVersion(this.installDir) : '';
    if (!previousVersion) throw httpError('没有可回滚的上一版本', 400);
    const job = this._newJob('rollback', previousVersion);
    setImmediate(() => { this._runRollback(job); });
    return job;
  }

  _newJob(action, targetVersion) {
    const job = writeUpdateJob(this.dataDir, {
      id: `${action === 'rollback' ? 'r' : 'u'}-${Date.now().toString(36)}-${crypto.randomBytes(4).toString('hex')}`,
      action,
      status: 'queued',
      currentVersion: this.currentVersion,
      targetVersion,
      percent: 0,
      message: action === 'rollback' ? '准备回滚…' : '准备检查更新…',
      error: '',
    });
    this.log?.info?.(`更新任务已创建：${job.id} (${action})`);
    return job;
  }

  _pather(job) {
    let state = job;
    const patch = (fields) => {
      state = writeUpdateJob(this.dataDir, { ...state, ...fields, id: state.id, action: state.action });
      return state;
    };
    return { patch, get state() { return state; } };
  }

  async _notifySupervisor(message) {
    if (!this.notify) throw new Error('没有可用的看护进程通道');
    await this.notify(message);
  }

  async _runUpdate(initialJob) {
    const track = this._pather(initialJob);
    const { patch } = track;
    let workDir = '';
    let switched = false;
    try {
      patch({ status: 'checking', percent: 4, message: '检查更新清单…' });
      const manifest = await loadManifest(this.manifestUrl);
      if (compareVersions(manifest.version, this.currentVersion) <= 0) {
        throw new Error(`已经是最新版本 v${this.currentVersion}`);
      }
      patch({
        status: 'checking',
        targetVersion: manifest.version,
        percent: 6,
        message: `发现 v${manifest.version}，准备下载…`,
      });
      this._checkDiskSpace(manifest);
      workDir = fs.mkdtempSync(path.join(this.installDir, '.update-'));
      const archive = path.join(workDir, `xiaoyu-bot-${manifest.version}.tar.gz`);
      let lastReportAt = 0;
      patch({ status: 'downloading', percent: 8, message: `正在下载 v${manifest.version}…` });
      await downloadUpdate({
        manifestUrl: this.manifestUrl,
        manifest,
        destFile: archive,
        onProgress: ({ percent }) => {
          const now = Date.now();
          if (percent < 100 && now - lastReportAt < 500) return;
          lastReportAt = now;
          const shown = Math.max(0, Math.min(100, Math.round(percent || 0)));
          try {
            patch({
              status: 'downloading',
              percent: 8 + Math.round(shown * 0.42),
              message: `正在下载 v${manifest.version}（${shown}%）…`,
            });
          } catch {}
        },
      });
      patch({ status: 'verifying', percent: 55, message: '校验更新包…' });
      patch({ status: 'extracting', percent: 62, message: `解压并切换到 v${manifest.version}…` });
      await extractRelease({ archivePath: archive, manifest, installDir: this.installDir });
      switched = true;
      patch({
        status: 'restarting',
        targetVersion: manifest.version,
        percent: 76,
        message: `已准备好 v${manifest.version}，正在通知看护进程重启…`,
      });
      try {
        await this._notifySupervisor({
          type: 'xiaoyu-bot:update-prepared',
          action: 'update',
          jobId: track.state.id,
          targetVersion: manifest.version,
        });
      } catch (err) {
        try { rollbackUpdate(this.installDir); } catch {}
        throw new Error(`无法通知看护进程重启：${err.message}`);
      }
    } catch (err) {
      const message = String(err?.message || err).slice(0, 1000);
      this.log?.error?.(`更新失败：${message}`);
      try {
        patch({
          status: 'failed',
          error: message,
          message: `更新失败：${message}`,
          finishedAt: new Date().toISOString(),
          ...(switched ? {} : {}),
        });
      } catch (writeErr) {
        this.log?.error?.(`记录更新失败状态出错：${writeErr.message}`);
      }
    } finally {
      if (workDir) {
        try { fs.rmSync(workDir, { recursive: true, force: true }); } catch {}
      }
    }
  }

  async _runRollback(initialJob) {
    const track = this._pather(initialJob);
    const { patch } = track;
    try {
      patch({ status: 'preparing', percent: 20, message: `准备回滚到 v${initialJob.targetVersion}…` });
      const result = rollbackUpdate(this.installDir);
      const targetVersion = readReleaseVersion(result.current) || initialJob.targetVersion;
      patch({
        status: 'restarting',
        targetVersion,
        percent: 76,
        message: `已切换到 v${targetVersion}，正在通知看护进程重启…`,
      });
      try {
        await this._notifySupervisor({
          type: 'xiaoyu-bot:update-prepared',
          action: 'rollback',
          jobId: track.state.id,
          targetVersion,
        });
      } catch (err) {
        try { rollbackUpdate(this.installDir); } catch {}
        throw new Error(`无法通知看护进程重启，已切回原版本：${err.message}`);
      }
    } catch (err) {
      const message = String(err?.message || err).slice(0, 1000);
      this.log?.error?.(`回滚启动失败：${message}`);
      try {
        patch({
          status: 'failed',
          error: message,
          message: `回滚失败：${message}`,
          finishedAt: new Date().toISOString(),
        });
      } catch (writeErr) {
        this.log?.error?.(`记录回滚失败状态出错：${writeErr.message}`);
      }
    }
  }

  _checkDiskSpace(manifest) {
    if (!manifest.size) return;
    try {
      const stat = fs.statfsSync(this.installDir);
      const available = Number(stat.bavail) * Number(stat.bsize);
      const needed = Number(manifest.size) * 3 + 32 * 1024 * 1024;
      if (Number.isFinite(available) && available < needed) {
        throw new Error(`磁盘剩余空间不足（需要约 ${(needed / 1048576).toFixed(0)} MB，可用 ${(available / 1048576).toFixed(0)} MB）`);
      }
    } catch (err) {
      if (/磁盘剩余空间不足/.test(err.message)) throw err;
      // 某些文件系统不支持 statfs；不要因此阻止更新。
    }
  }
}

export { checkForUpdate };
