const LEVELS = { debug: 10, info: 20, warn: 30, error: 40 };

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
