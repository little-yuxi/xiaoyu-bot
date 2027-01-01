import util from 'node:util';

const LEVELS = { debug: 10, info: 20, warn: 30, error: 40 };
const LEVEL_NAMES = Object.keys(LEVELS);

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
    push(level, message, time = Date.now()) {
      seq += 1;
      const entry = {
        seq,
        time: new Date(time).toISOString(),
        level: LEVELS[level] ? level : 'info',
        message: String(message ?? ''),
      };
      entries.push(entry);
      while (entries.length > limit) entries.shift();
      for (const listener of [...listeners]) {
        try { listener(entry); } catch {}
      }
      return seq;
    },
    list({ since = 0, level = '', limit: max = 200 } = {}) {
      const after = Number.isFinite(Number(since)) ? Number(since) : 0;
      const min = LEVELS[String(level || '').toLowerCase()] ?? 0;
      const take = Math.min(Math.max(1, Math.floor(Number(max) || 200)), limit);
      const matched = entries.filter((entry) => entry.seq > after && (LEVELS[entry.level] ?? 20) >= min);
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
    buffer.push(level, message);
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
