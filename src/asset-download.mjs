import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { createReadStream, createWriteStream } from 'node:fs';
import { once } from 'node:events';

const USER_AGENT = 'xiaoyu-bot-asset-packs';
const RANGE_RE = /^bytes\s+(\d+)-(\d+)\/(\d+|\*)$/i;
const PROBE_SAMPLE_BYTES = 128 * 1024;

export const DEFAULT_ASSET_CONCURRENCY = 4;
export const DEFAULT_ASSET_IDLE_TIMEOUT_MS = 30 * 1000;
export const DEFAULT_ASSET_PROBE_TIMEOUT_MS = 4000;
export const DEFAULT_ASSET_TOTAL_TIMEOUT_MS = 45 * 60 * 1000;
export const DEFAULT_ASSET_TARGET_CHUNKS = 16;
export const MIN_CHUNKED_BYTES = 1024 * 1024;

export class RangeUnsupportedError extends Error {
  constructor(message = '下载源不支持 Range 分片') {
    super(message);
    this.name = 'RangeUnsupportedError';
    this.code = 'RANGE_UNSUPPORTED';
  }
}

function errorMessage(err) {
  if (err && typeof err === 'object' && 'message' in err) return String(err.message);
  return String(err);
}

function abortMessage(controller, idleTimeoutMs) {
  if (!controller.signal.aborted) return '';
  const reason = controller.signal.reason;
  const text = reason instanceof Error ? reason.message : String(reason || '');
  if (text === 'TOTAL_TIMEOUT') return '下载超时';
  if (text === 'IDLE_TIMEOUT') return `下载卡住 ${Math.round(idleTimeoutMs / 1000)} 秒没有收到新数据`;
  if (text === 'SIBLING_FAILED') return '同一分片的其它下载连接失败';
  return '下载已中止';
}

function createIdleAbort(idleTimeoutMs) {
  const controller = new AbortController();
  let timer = null;
  const reset = () => {
    if (timer) clearTimeout(timer);
    timer = setTimeout(() => controller.abort(new Error('IDLE_TIMEOUT')), Math.max(1, idleTimeoutMs));
  };
  reset();
  return {
    controller,
    reset,
    close() {
      if (timer) clearTimeout(timer);
      timer = null;
    },
  };
}

export function planAssetChunks(size, targetChunks = DEFAULT_ASSET_TARGET_CHUNKS) {
  const total = Number(size);
  if (!Number.isFinite(total) || total <= 0) return { chunkSize: 0, chunks: [] };
  const target = Math.max(1, Number(targetChunks) || DEFAULT_ASSET_TARGET_CHUNKS);
  const count = Math.max(1, Math.min(target, Math.ceil(total / (1024 * 1024))));
  const chunkSize = Math.ceil(total / count);
  const chunks = [];
  for (let start = 0; start < total; start += chunkSize) {
    chunks.push({
      index: chunks.length,
      start,
      end: Math.min(total, start + chunkSize) - 1,
      length: Math.min(chunkSize, total - start),
    });
  }
  return { chunkSize, chunks };
}

async function probeSource(url, { size, timeoutMs, fetchImpl, sampleBytes }) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(new Error('PROBE_TIMEOUT')), Math.max(1, timeoutMs));
  const started = Date.now();
  let bytes = 0;
  try {
    const wanted = Math.max(1, Math.min(sampleBytes, size || sampleBytes));
    const res = await fetchImpl(url, {
      headers: { 'user-agent': USER_AGENT, range: `bytes=0-${wanted - 1}` },
      signal: controller.signal,
    });
    if (!res.ok) throw new Error(`HTTP ${res.status} ${res.statusText || ''}`.trim());
    const match = res.status === 206 ? RANGE_RE.exec(res.headers.get('content-range') || '') : null;
    const supportsRange = res.status === 206;
    if (supportsRange && (!match || Number(match[1]) !== 0)) throw new Error('分片响应范围不符');
    const total = match && match[3] !== '*' ? Number(match[3]) : (Number(res.headers.get('content-length')) || 0);
    if (supportsRange && size && total && total !== size) throw new Error('文件大小与索引不一致');
    if (!res.body) throw new Error('响应中没有正文');
    for await (const chunk of res.body) {
      bytes += chunk.length;
      if (bytes >= wanted) break;
    }
    if (!bytes) throw new Error('没有收到数据');
    return {
      url,
      ok: true,
      supportsRange,
      speed: bytes / Math.max(1, Date.now() - started),
      total,
    };
  } catch (err) {
    return { url, ok: false, supportsRange: false, speed: 0, error: errorMessage(err) };
  } finally {
    clearTimeout(timer);
    controller.abort(new Error('PROBE_DONE'));
  }
}

export async function rankAssetSources(urls, {
  size = 0,
  fetchImpl = fetch,
  timeoutMs = DEFAULT_ASSET_PROBE_TIMEOUT_MS,
  sampleBytes = PROBE_SAMPLE_BYTES,
} = {}) {
  const list = [...new Set((Array.isArray(urls) ? urls : []).map((url) => String(url || '').trim()).filter(Boolean))];
  const probes = await Promise.all(list.map((url) => probeSource(url, {
    size,
    timeoutMs,
    fetchImpl,
    sampleBytes,
  })));
  const bySpeed = (a, b) => b.speed - a.speed;
  const ok = probes.filter((item) => item.ok);
  return [
    ...ok.filter((item) => item.supportsRange).sort(bySpeed),
    ...ok.filter((item) => !item.supportsRange).sort(bySpeed),
    ...probes.filter((item) => !item.ok),
  ];
}

function prepareParts(partsDir, size, sha256, chunkSize) {
  const metaFile = path.join(partsDir, 'meta.json');
  try {
    const old = JSON.parse(fs.readFileSync(metaFile, 'utf8'));
    if (old && old.size === size && old.sha256 === sha256 && old.chunkSize === chunkSize) return;
  } catch {}
  fs.rmSync(partsDir, { recursive: true, force: true });
  fs.mkdirSync(partsDir, { recursive: true });
  fs.writeFileSync(metaFile, JSON.stringify({ size, sha256, chunkSize }));
}

async function downloadChunkSet({
  url,
  chunks,
  files,
  size,
  idleTimeoutMs,
  concurrency,
  deadline,
  fetchImpl,
  onProgress,
} = {}) {
  let failure = null;
  let next = 0;
  let received = 0;
  for (let i = 0; i < chunks.length; i++) {
    try {
      const st = fs.statSync(files[i]);
      if (st.size > chunks[i].length) {
        fs.rmSync(files[i], { force: true });
      } else {
        received += st.size;
      }
    } catch {}
  }
  onProgress?.(received, size);
  const active = new Set();

  const worker = async () => {
    while (!failure) {
      const index = next++;
      if (index >= chunks.length) return;
      const chunk = chunks[index];
      const file = files[index];
      let existing = 0;
      try {
        existing = fs.statSync(file).size;
      } catch {}
      if (existing > chunk.length) {
        fs.rmSync(file, { force: true });
        existing = 0;
      }
      if (existing === chunk.length) continue;

      const idle = createIdleAbort(idleTimeoutMs);
      active.add(idle.controller);
      const deadlineTimer = setTimeout(
        () => idle.controller.abort(new Error('TOTAL_TIMEOUT')),
        Math.max(1, deadline - Date.now()),
      );
      let out = null;
      try {
        const res = await fetchImpl(url, {
          headers: {
            'user-agent': USER_AGENT,
            range: `bytes=${chunk.start + existing}-${chunk.end}`,
          },
          signal: idle.controller.signal,
        });
        if (res.status === 200) throw new RangeUnsupportedError();
        if (res.status !== 206 || !res.body) {
          throw new Error(`HTTP ${res.status} ${res.statusText || ''}`.trim());
        }
        const match = RANGE_RE.exec(res.headers.get('content-range') || '');
        if (!match || Number(match[1]) !== chunk.start + existing) throw new Error('分片响应范围不符');
        if (match[3] !== '*' && size && Number(match[3]) !== size) throw new Error('分片响应大小不符');
        idle.reset();
        out = createWriteStream(file, { flags: existing ? 'a' : 'w' });
        out.on('error', () => {});
        for await (const data of res.body) {
          idle.reset();
          const buffer = Buffer.from(data);
          received += buffer.length;
          onProgress?.(received, size);
          if (!out.write(buffer)) await once(out, 'drain');
        }
        await new Promise((resolve, reject) => out.end((err) => (err ? reject(err) : resolve())));
        const actualSize = fs.statSync(file).size;
        if (actualSize !== chunk.length) {
          throw new Error(`分片长度不符（期望 ${chunk.length} 字节，实际 ${actualSize} 字节）`);
        }
        out = null;
      } catch (err) {
        if (out) {
          if (!out.destroyed) out.destroy();
          if (!out.closed) await new Promise((resolve) => out.once('close', resolve));
        }
        if (!failure) {
          failure = idle.controller.signal.aborted
            ? new Error(abortMessage(idle.controller, idleTimeoutMs))
            : err;
        }
        for (const controller of active) {
          if (!controller.signal.aborted) controller.abort(new Error('SIBLING_FAILED'));
        }
      } finally {
        clearTimeout(deadlineTimer);
        idle.close();
        active.delete(idle.controller);
      }
    }
  };

  const workers = Math.max(1, Math.min(Number(concurrency) || DEFAULT_ASSET_CONCURRENCY, chunks.length));
  await Promise.all(Array.from({ length: workers }, () => worker()));
  if (failure) throw failure;
}

async function assembleChunks({ chunks, files, dest, size, sha256 }) {
  const tmp = `${dest}.part`;
  const hash = crypto.createHash('sha256');
  let total = 0;
  const out = createWriteStream(tmp);
  out.on('error', () => {});
  try {
    for (let i = 0; i < chunks.length; i++) {
      const st = fs.statSync(files[i]);
      if (st.size !== chunks[i].length) throw new Error(`分片长度不符（第 ${i + 1} 片）`);
      for await (const data of createReadStream(files[i])) {
        hash.update(data);
        total += data.length;
        if (!out.write(data)) await once(out, 'drain');
      }
    }
    await new Promise((resolve, reject) => out.end((err) => (err ? reject(err) : resolve())));
  } catch (err) {
    if (!out.destroyed) out.destroy();
    if (!out.closed) await new Promise((resolve) => out.once('close', resolve));
    fs.rmSync(tmp, { force: true });
    throw err;
  }
  if (size && total !== size) {
    fs.rmSync(tmp, { force: true });
    const err = new Error(`大小不符（期望 ${size} 字节，实际 ${total} 字节）`);
    err.code = 'SIZE_MISMATCH';
    throw err;
  }
  const actual = hash.digest('hex');
  if (sha256 && actual !== sha256) {
    fs.rmSync(tmp, { force: true });
    const err = new Error(`sha256 校验失败（期望 ${sha256.slice(0, 12)}…，实际 ${actual.slice(0, 12)}…）`);
    err.code = 'CHECKSUM';
    throw err;
  }
  fs.rmSync(dest, { force: true });
  fs.renameSync(tmp, dest);
}

async function downloadSingle({
  url,
  dest,
  size,
  sha256,
  idleTimeoutMs,
  deadline,
  fetchImpl,
  onProgress,
}) {
  const tmp = `${dest}.part`;
  const idle = createIdleAbort(idleTimeoutMs);
  const deadlineTimer = setTimeout(
    () => idle.controller.abort(new Error('TOTAL_TIMEOUT')),
    Math.max(1, deadline - Date.now()),
  );
  let out = null;
  let received = 0;
  const hash = crypto.createHash('sha256');
  try {
    const res = await fetchImpl(url, {
      headers: { 'user-agent': USER_AGENT },
      signal: idle.controller.signal,
    });
    if (!res.ok || !res.body) throw new Error(`HTTP ${res.status} ${res.statusText || ''}`.trim());
    idle.reset();
    out = createWriteStream(tmp);
    out.on('error', () => {});
    for await (const data of res.body) {
      idle.reset();
      const buffer = Buffer.from(data);
      received += buffer.length;
      hash.update(buffer);
      onProgress?.(received, size || 0);
      if (!out.write(buffer)) await once(out, 'drain');
    }
    await new Promise((resolve, reject) => out.end((err) => (err ? reject(err) : resolve())));
    out = null;
    if (size && received !== size) {
      const err = new Error(`大小不符（期望 ${size} 字节，实际 ${received} 字节）`);
      err.code = 'SIZE_MISMATCH';
      throw err;
    }
    const actual = hash.digest('hex');
    if (sha256 && actual !== sha256) {
      const err = new Error(`sha256 校验失败（期望 ${sha256.slice(0, 12)}…，实际 ${actual.slice(0, 12)}…）`);
      err.code = 'CHECKSUM';
      throw err;
    }
    fs.rmSync(dest, { force: true });
    fs.renameSync(tmp, dest);
  } catch (err) {
    if (out) {
      if (!out.destroyed) out.destroy();
      if (!out.closed) await new Promise((resolve) => out.once('close', resolve));
    }
    fs.rmSync(tmp, { force: true });
    if (!err.code && idle.controller.signal.aborted) {
      throw new Error(abortMessage(idle.controller, idleTimeoutMs));
    }
    throw err;
  } finally {
    clearTimeout(deadlineTimer);
    idle.close();
  }
}

export async function downloadAssetPack({
  urls,
  dest,
  size = 0,
  sha256 = '',
  fetchImpl = fetch,
  logger,
  onProgress,
  idleTimeoutMs = DEFAULT_ASSET_IDLE_TIMEOUT_MS,
  concurrency = DEFAULT_ASSET_CONCURRENCY,
  probeTimeoutMs = DEFAULT_ASSET_PROBE_TIMEOUT_MS,
  totalTimeoutMs = DEFAULT_ASSET_TOTAL_TIMEOUT_MS,
  probeBytes = PROBE_SAMPLE_BYTES,
  targetChunks = DEFAULT_ASSET_TARGET_CHUNKS,
  minChunkedBytes = MIN_CHUNKED_BYTES,
} = {}) {
  const list = [...new Set((Array.isArray(urls) ? urls : []).map((url) => String(url || '').trim()).filter(Boolean))];
  if (!list.length) throw new Error('没有可用的素材包下载地址');
  if (!dest) throw new Error('缺少素材包缓存路径');
  const total = Number(size) || 0;
  const digest = String(sha256 || '').toLowerCase();
  const deadline = Date.now() + Math.max(1000, Number(totalTimeoutMs) || DEFAULT_ASSET_TOTAL_TIMEOUT_MS);
  fs.rmSync(`${dest}.part`, { force: true });

  const ranked = await rankAssetSources(list, {
    size: total,
    fetchImpl,
    timeoutMs: probeTimeoutMs,
    sampleBytes: probeBytes,
  });
  logger?.info?.(`素材包下载测速：${ranked.map((source) => {
    if (!source.ok) return `${source.url} 失败`;
    return `${source.url} ${source.supportsRange ? '分片' : '整文件'} ${Math.round(source.speed / 1024)}KB/s`;
  }).join(' > ')}`);

  let lastError = null;
  if (total >= minChunkedBytes) {
    const plan = planAssetChunks(total, targetChunks);
    const partsDir = `${dest}.parts`;
    const files = plan.chunks.map((_, index) => path.join(partsDir, `${index}.part`));
    const ranged = ranked.filter((source) => source.ok && source.supportsRange);
    if (ranged.length) {
      prepareParts(partsDir, total, digest, plan.chunkSize);
      for (const source of ranged) {
        if (Date.now() > deadline) {
          lastError = lastError || new Error('下载超时');
          break;
        }
        try {
          await downloadChunkSet({
            url: source.url,
            chunks: plan.chunks,
            files,
            size: total,
            idleTimeoutMs,
            concurrency,
            deadline,
            fetchImpl,
            onProgress,
          });
          await assembleChunks({ chunks: plan.chunks, files, dest, size: total, sha256: digest });
          fs.rmSync(partsDir, { recursive: true, force: true });
          onProgress?.(total, total);
          return { url: source.url, method: 'range' };
        } catch (err) {
          lastError = err;
          logger?.warn?.(`素材包分片下载失败（${source.url}）：${errorMessage(err)}`);
          if (err.code === 'CHECKSUM' || err.code === 'SIZE_MISMATCH') {
            fs.rmSync(partsDir, { recursive: true, force: true });
          }
        }
      }
      fs.rmSync(partsDir, { recursive: true, force: true });
    }
  }

  for (const source of ranked) {
    if (Date.now() > deadline) {
      lastError = lastError || new Error('下载超时');
      break;
    }
    try {
      await downloadSingle({
        url: source.url,
        dest,
        size: total,
        sha256: digest,
        idleTimeoutMs,
        deadline,
        fetchImpl,
        onProgress,
      });
      return { url: source.url, method: 'stream' };
    } catch (err) {
      lastError = err;
      logger?.warn?.(`素材包下载失败（${source.url}）：${errorMessage(err)}`);
    }
  }
  throw new Error(`下载失败：${errorMessage(lastError || new Error('所有下载源均不可用'))}`);
}
