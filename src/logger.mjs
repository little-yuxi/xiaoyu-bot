import util from 'node:util';

const LEVELS = { debug: 10, info: 20, warn: 30, error: 40 };
const LEVEL_NAMES = Object.keys(LEVELS);
const SOURCES = new Set(['bot', 'napcat', 'plugin', 'message']);

function normalizeSource(source) {
  const value = String(source || '').trim().toLowerCase();
  return SOURCES.has(value) ? value : 'bot';
}

function sourceFromPrefix(prefix) {
  const raw = String(prefix || '');
  if (!raw) return { source: 'bot', sourceName: '' };
  const [head, ...rest] = raw.split(':');
  if (head === 'napcat') return { source: 'napcat', sourceName: '' };
  if (head === 'message') return { source: 'message', sourceName: '' };
  if (head === 'plugin') return { source: 'plugin', sourceName: rest[0] || '' };
  return { source: 'bot', sourceName: '' };
}

export function createLogger({ level = process.env.LOG_LEVEL || 'info', prefix = '', sink = console } = {}) {
  const threshold = LEVELS[level] ?? LEVELS.info;
  const write = (name, args) => {
    if ((LEVELS[name] ?? 20) < threshold) return;
    const line = new Date().toISOString();
    const tag = prefix ? `[${prefix}]` : '';
    sink[name](`${line} ${name.toUpperCase()} ${tag}`, ...args);
  };
  return {
    debug: (...args) => write('debug', args),
    info: (...args) => write('info', args),
    warn: (...args) => write('warn', args),
    error: (...args) => write('error', args),
    child: (childPrefix) => createLogger({ level, prefix: prefix ? `${prefix}:${childPrefix}` : childPrefix, sink }),
  };
}

export function createLogBuffer({ capacity = 500 } = {}) {
  const limit = Math.max(1, Math.floor(Number(capacity) || 500));
  const entries = [];
  const listeners = new Set();
  let seq = 0;
  return {
    push(level, message, time = Date.now(), meta = {}) {
      seq += 1;
      const entry = {
        seq,
        time: new Date(time).toISOString(),
        level: LEVELS[level] ? level : 'info',
        message: String(message ?? ''),
        source: normalizeSource(meta?.source),
        sourceName: typeof meta?.sourceName === 'string' ? meta.sourceName : '',
      };
      entries.push(entry);
      while (entries.length > limit) entries.shift();
      for (const listener of [...listeners]) {
        try { listener(entry); } catch {}
      }
      return seq;
    },
    restore(items = []) {
      const list = Array.isArray(items) ? items : [];
      let restored = 0;
      for (const item of list) {
        if (!item || typeof item !== 'object') continue;
        const parsed = Date.parse(item.time);
        entries.push({
          seq: ++seq,
          time: new Date(Number.isFinite(parsed) ? parsed : Date.now()).toISOString(),
          level: LEVELS[item.level] ? item.level : 'info',
          message: String(item.message ?? '').slice(0, 4096),
          source: normalizeSource(item.source),
          sourceName: typeof item.sourceName === 'string' ? item.sourceName : '',
        });
        restored += 1;
      }
      while (entries.length > limit) entries.shift();
      return restored;
    },
    list({ since = 0, level = '', source = '', limit: max = 200 } = {}) {
      const after = Number.isFinite(Number(since)) ? Number(since) : 0;
      const min = LEVELS[String(level || '').toLowerCase()] ?? 0;
      const requestedSource = String(source || '').trim().toLowerCase();
      const wantedSource = SOURCES.has(requestedSource) ? requestedSource : '';
      const take = Math.min(Math.max(1, Math.floor(Number(max) || 200)), limit);
      const matched = entries.filter((entry) => entry.seq > after
        && (LEVELS[entry.level] ?? 20) >= min
        && (!wantedSource || entry.source === wantedSource));
      return {
        entries: matched.slice(-take),
        lastSeq: seq,
        total: entries.length,
        capacity: limit,
      };
    },
    get lastSeq() {
      return seq;
    },
    get total() {
      return entries.length;
    },
    subscribe(listener) {
      if (typeof listener !== 'function') return () => {};
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
  };
}

export function attachLogBuffer(logger, buffer) {
  if (!logger || !buffer) return logger;
  const record = (level, prefix, args) => {
    let message;
    try {
      message = util.format(...args);
    } catch {
      message = args.map((arg) => (typeof arg === 'string' ? arg : util.inspect(arg))).join(' ');
    }
    if (prefix) message = `[${prefix}] ${message}`;
    if (message.length > 4096) message = `${message.slice(0, 4096)}…`;
    const { source, sourceName } = sourceFromPrefix(prefix);
    buffer.push(level, message, Date.now(), { source, sourceName });
  };
  const wrap = (target, prefix = '') => {
    const wrapped = {};
    for (const level of LEVEL_NAMES) {
      wrapped[level] = (...args) => {
        record(level, prefix, args);
        try {
          target?.[level]?.(...args);
        } catch {}
      };
    }
    wrapped.child = (childPrefix) => {
      const nextPrefix = prefix ? `${prefix}:${childPrefix}` : childPrefix;
      const child = typeof target?.child === 'function' ? target.child(childPrefix) : target;
      return wrap(child, nextPrefix);
    };
    return wrapped;
  };
  return wrap(logger, '');
}
