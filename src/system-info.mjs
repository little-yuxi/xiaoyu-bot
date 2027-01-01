import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

async function dirSize(dir, { limit = 200000 } = {}) {
  let files = 0;
  let bytes = 0;
  const stack = [dir];
  while (stack.length) {
    const current = stack.pop();
    let entries;
    try {
      entries = await fs.promises.readdir(current, { withFileTypes: true });
    } catch {
      continue;
    }
    for (const entry of entries) {
      if (files >= limit) return { files, bytes, truncated: true };
      const full = path.join(current, entry.name);
      if (entry.isSymbolicLink()) continue;
      if (entry.isDirectory()) {
        stack.push(full);
      } else if (entry.isFile()) {
        try {
          const stat = await fs.promises.stat(full);
          files += 1;
          bytes += stat.size;
        } catch {}
      }
    }
  }
  return { files, bytes, truncated: false };
}

export class SystemInfo {
  constructor({ version, dataDir, configPath, root, pluginsDir, marketDir, backupsDir, startedAt, extra = {} } = {}) {
    this.version = version || '0.0.0';
    this.dataDir = dataDir;
    this.configPath = configPath;
    this.root = root;
    this.pluginsDir = pluginsDir;
    this.marketDir = marketDir;
    this.backupsDir = backupsDir;
    this.startedAt = startedAt || Date.now();
    this.extra = extra;
    this.cache = new Map();
    this.cacheTtlMs = 15000;
  }

  async cachedSize(key, dir, refresh) {
    if (!dir) return { files: 0, bytes: 0, truncated: false };
    const hit = this.cache.get(key);
    if (!refresh && hit && Date.now() - hit.at < this.cacheTtlMs) return hit.value;
    const value = await dirSize(dir);
    this.cache.set(key, { at: Date.now(), value });
    return value;
  }

  async snapshot({ refresh = false } = {}) {
    const dataSize = await this.cachedSize('data', this.dataDir, refresh);
    const backupsSize = await this.cachedSize('backups', this.backupsDir, refresh);
    let disk = null;
    try {
      const stat = await fs.promises.statfs(this.dataDir);
      const bsize = Number(stat.bsize) || 0;
      const total = Number(stat.blocks) * bsize;
      const free = Number(stat.bavail ?? stat.bfree) * bsize;
      disk = { path: this.dataDir, totalBytes: total, freeBytes: free, usedBytes: Math.max(0, total - free) };
    } catch {}
    const memory = process.memoryUsage();
    const cpus = os.cpus() || [];
    return {
      ok: true,
      generatedAt: new Date().toISOString(),
      app: {
        name: 'xiaoyu-bot',
        version: this.version,
        startedAt: new Date(this.startedAt).toISOString(),
        uptimeSec: Math.round(process.uptime()),
        pid: process.pid,
        node: process.version,
        platform: process.platform,
        arch: process.arch,
        cwd: this.root,
      },
      system: {
        platform: process.platform,
        arch: process.arch,
        type: os.type(),
        release: os.release(),
        hostname: os.hostname(),
        cpuModel: cpus[0]?.model || '',
        cpuCount: cpus.length,
        loadAverage: typeof os.loadavg === 'function' ? os.loadavg() : [],
        uptimeSec: Math.round(os.uptime()),
        totalMemBytes: os.totalmem(),
        freeMemBytes: os.freemem(),
      },
      memory: {
        rssBytes: memory.rss,
        heapTotalBytes: memory.heapTotal,
        heapUsedBytes: memory.heapUsed,
        externalBytes: memory.external,
      },
      directories: {
        dataDir: this.dataDir,
        configPath: this.configPath,
        pluginsDir: this.pluginsDir,
        marketDir: this.marketDir,
        backupsDir: this.backupsDir,
        data: dataSize,
        backups: backupsSize,
      },
      disk,
      ...this.extra,
    };
  }
}

export function createSystemInfo(options) {
  return new SystemInfo(options);
}
