import fs from 'node:fs';
import path from 'node:path';

export const LOG_RETENTION_DAYS = 7;
const DAY_FILE_RE = /^(\d{4})-(\d{2})-(\d{2})\.jsonl$/;
const LEVEL_NAMES = new Set(['debug', 'info', 'warn', 'error']);
const SOURCE_NAMES = new Set(['bot', 'napcat', 'plugin', 'message']);

export function logDayKey(time = Date.now()) {
  const date = new Date(time);
  const pad = (n) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

function dayStart(dayKey) {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(dayKey || ''));
  if (!match) return NaN;
  return new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3])).getTime();
}

function normalizeEntry(entry) {
  const time = Date.parse(entry?.time);
  return {
    time: new Date(Number.isFinite(time) ? time : Date.now()).toISOString(),
    level: LEVEL_NAMES.has(entry?.level) ? entry.level : 'info',
    source: SOURCE_NAMES.has(entry?.source) ? entry.source : 'bot',
    sourceName: typeof entry?.sourceName === 'string' ? entry.sourceName : '',
    message: String(entry?.message ?? '').slice(0, 4096),
  };
}

// 按天把日志追加到 data/logs/YYYY-MM-DD.jsonl，只保留最近 retentionDays 天。
export function createLogFileWriter({ dir, retentionDays = LOG_RETENTION_DAYS, onError = null } = {}) {
  const root = dir ? path.resolve(dir) : '';
  const keepDays = Math.max(1, Math.floor(Number(retentionDays) || LOG_RETENTION_DAYS));
  let lastPruneDay = '';
  let failedDay = '';
  let warned = false;

  function prune(currentDay = logDayKey()) {
    if (!root) return [];
    const removed = [];
    try {
      fs.mkdirSync(root, { recursive: true });
      const cutoff = dayStart(currentDay);
      if (!Number.isFinite(cutoff)) return removed;
      const cutoffDate = new Date(cutoff);
      cutoffDate.setDate(cutoffDate.getDate() - (keepDays - 1));
      const cutoffTime = cutoffDate.getTime();
      for (const name of fs.readdirSync(root)) {
        const match = DAY_FILE_RE.exec(name);
        if (!match) continue;
        const fileDay = new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3])).getTime();
        if (fileDay >= cutoffTime) continue;
        try {
          fs.unlinkSync(path.join(root, name));
          removed.push(name);
        } catch {}
      }
    } catch {}
    lastPruneDay = currentDay;
    return removed;
  }

  function write(entry) {
    if (!root) return false;
    const normalized = normalizeEntry(entry);
    const day = logDayKey(normalized.time);
    if (failedDay === day) return false;
    try {
      fs.mkdirSync(root, { recursive: true });
      fs.appendFileSync(path.join(root, `${day}.jsonl`), `${JSON.stringify(normalized)}\n`, 'utf8');
      if (day !== lastPruneDay) prune(day);
      return true;
    } catch (err) {
      failedDay = day;
      if (!warned) {
        warned = true;
        try { onError?.(err); } catch {}
      }
      return false;
    }
  }

  function readRecent({ limit = 500, days = keepDays } = {}) {
    if (!root) return [];
    const max = Math.max(1, Math.floor(Number(limit) || 500));
    const keepFiles = Math.max(1, Math.floor(Number(days) || keepDays));
    let names;
    try {
      names = fs.readdirSync(root).filter((name) => DAY_FILE_RE.test(name)).sort();
    } catch {
      return [];
    }
    const out = [];
    for (const name of names.slice(-keepFiles)) {
      let text;
      try {
        text = fs.readFileSync(path.join(root, name), 'utf8');
      } catch {
        continue;
      }
      for (const line of text.split('\n')) {
        if (!line.trim()) continue;
        try {
          const item = JSON.parse(line);
          if (typeof item?.message !== 'string') continue;
          out.push({
            time: item.time,
            level: item.level,
            source: item.source,
            sourceName: item.sourceName,
            message: item.message,
          });
        } catch {}
      }
    }
    return out.slice(-max);
  }

  prune(logDayKey());
  return { write, prune, readRecent, dir: root, retentionDays: keepDays };
}
