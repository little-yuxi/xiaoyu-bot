function parseField(field, min, max, { weekday = false } = {}) {
  const values = new Set();
  for (const part of String(field).split(',')) {
    if (!part) throw new Error(`cron 字段为空: ${field}`);
    const [rangePart, stepPart] = part.split('/');
    const step = stepPart === undefined ? 1 : Number(stepPart);
    if (!Number.isInteger(step) || step <= 0) throw new Error(`cron 步长无效: ${part}`);
    let start;
    let end;
    if (rangePart === '*') {
      start = min;
      end = max;
    } else if (rangePart.includes('-')) {
      const [a, b] = rangePart.split('-').map(Number);
      if (!Number.isInteger(a) || !Number.isInteger(b)) throw new Error(`cron 范围无效: ${part}`);
      start = a;
      end = b;
    } else {
      start = Number(rangePart);
      end = stepPart === undefined ? start : max;
    }
    if (!Number.isInteger(start) || !Number.isInteger(end) || start < min || end > max || start > end) {
      throw new Error(`cron 数值越界: ${part}`);
    }
    for (let v = start; v <= end; v += step) values.add(weekday && v === 7 ? 0 : v);
  }
  if (!values.size) throw new Error(`cron 字段没有匹配值: ${field}`);
  return values;
}

export function parseCron(expr) {
  const parts = String(expr).trim().split(/\s+/);
  if (parts.length !== 5) throw new Error('cron 必须是 5 段：分 时 日 月 周');
  const minute = parseField(parts[0], 0, 59);
  const hour = parseField(parts[1], 0, 23);
  const day = parseField(parts[2], 1, 31);
  const month = parseField(parts[3], 1, 12);
  const weekday = parseField(parts[4], 0, 7, { weekday: true });
  return {
    match(d) {
      return (
        minute.has(d.getMinutes()) &&
        hour.has(d.getHours()) &&
        day.has(d.getDate()) &&
        month.has(d.getMonth() + 1) &&
        weekday.has(d.getDay())
      );
    },
  };
}

export function nextCronTime(expr, from = new Date()) {
  const cron = parseCron(expr);
  const t = new Date(from.getTime());
  t.setSeconds(0, 0);
  t.setMinutes(t.getMinutes() + 1);
  const max = 366 * 24 * 60;
  for (let i = 0; i < max; i++) {
    if (cron.match(t)) return new Date(t);
    t.setMinutes(t.getMinutes() + 1);
  }
  throw new Error(`cron 在一年内没有触发时间: ${expr}`);
}

export class Scheduler {
  constructor({ logger = console } = {}) {
    this.logger = logger;
    this.jobs = new Map();
  }

  register({ id, pluginId, cron, intervalMs, handler, runOnStart = false }) {
    if (!id || typeof handler !== 'function') throw new Error('job 需要 id 和 handler');
    if (!cron && !intervalMs) throw new Error('job 需要 cron 或 intervalMs');
    this.unregister(id);
    const job = { id, pluginId, cron: cron || null, intervalMs: intervalMs || null, handler, timer: null, running: false };
    if (cron) parseCron(cron);
    this.jobs.set(id, job);
    const run = async () => {
      if (job.running) return;
      job.running = true;
      try {
        await handler();
      } catch (err) {
        this.logger.error(`job ${id} 执行失败:`, err?.stack || err);
      } finally {
        job.running = false;
      }
    };
    if (intervalMs) {
      job.timer = setInterval(run, Math.max(20, Number(intervalMs)));
      job.timer.unref?.();
    } else {
      const schedule = () => {
        let next;
        try {
          next = nextCronTime(job.cron);
        } catch (err) {
          this.logger.error(`job ${id} 无法计算下次时间: ${err.message}`);
          return;
        }
        job.timer = setTimeout(async () => {
          await run();
          if (this.jobs.get(id) === job) schedule();
        }, Math.max(0, next.getTime() - Date.now()));
        job.timer.unref?.();
      };
      schedule();
    }
    if (runOnStart) void run();
    return job;
  }

  unregister(id) {
    const job = this.jobs.get(id);
    if (!job) return false;
    if (job.timer) {
      if (job.intervalMs) clearInterval(job.timer);
      else clearTimeout(job.timer);
    }
    this.jobs.delete(id);
    return true;
  }

  stopPlugin(pluginId) {
    for (const [id, job] of this.jobs) if (job.pluginId === pluginId) this.unregister(id);
  }

  list() {
    return [...this.jobs.values()].map((j) => ({ id: j.id, pluginId: j.pluginId, cron: j.cron, intervalMs: j.intervalMs }));
  }

  stopAll() {
    for (const id of [...this.jobs.keys()]) this.unregister(id);
  }
}
