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
  constructor({ logger = console, onChange = null } = {}) {
    this.logger = logger;
    this.jobs = new Map();
    this.onChange = typeof onChange === 'function' ? onChange : null;
  }

  _emit(type, job) {
    if (!this.onChange) return;
    try {
      this.onChange({ type, job: this.describe(job) });
    } catch {}
  }

  describe(job) {
    return {
      id: job.id,
      pluginId: job.pluginId || null,
      cron: job.cron,
      intervalMs: job.intervalMs,
      running: Boolean(job.running),
      lastRunAt: job.lastRunAt ? new Date(job.lastRunAt).toISOString() : null,
      lastFinishedAt: job.lastFinishedAt ? new Date(job.lastFinishedAt).toISOString() : null,
      lastDurationMs: job.lastDurationMs,
      lastError: job.lastError || '',
      lastTrigger: job.lastTrigger || null,
      nextRunAt: job.nextRunAt ? new Date(job.nextRunAt).toISOString() : null,
      runCount: job.runCount || 0,
    };
  }

  async _execute(job, trigger = 'schedule') {
    if (job.running) return { ran: false, reason: 'running' };
    const started = Date.now();
    job.running = true;
    job.lastTrigger = trigger;
    job.lastRunAt = started;
    job.lastError = '';
    this._emit('start', job);
    let error = null;
    try {
      await job.handler();
    } catch (err) {
      error = err;
      job.lastError = String(err?.message || err).slice(0, 1000);
      this.logger.error(`job ${job.id} 执行失败:`, err?.stack || err);
    } finally {
      const finished = Date.now();
      job.running = false;
      job.lastFinishedAt = finished;
      job.lastDurationMs = finished - started;
      job.runCount = (job.runCount || 0) + 1;
      if (job.intervalMs) job.nextRunAt = Date.now() + Math.max(20, Number(job.intervalMs));
      this._emit('finish', job);
    }
    return error ? { ran: true, ok: false, error: job.lastError } : { ran: true, ok: true };
  }

  register({ id, pluginId, cron, intervalMs, handler, runOnStart = false }) {
    if (!id || typeof handler !== 'function') throw new Error('job 需要 id 和 handler');
    if (!cron && !intervalMs) throw new Error('job 需要 cron 或 intervalMs');
    this.unregister(id);
    const job = {
      id,
      pluginId: pluginId || null,
      cron: cron || null,
      intervalMs: intervalMs || null,
      handler,
      timer: null,
      running: false,
      lastRunAt: null,
      lastFinishedAt: null,
      lastDurationMs: null,
      lastError: '',
      lastTrigger: null,
      nextRunAt: null,
      runCount: 0,
    };
    if (cron) parseCron(cron);
    this.jobs.set(id, job);
    const run = () => this._execute(job, 'schedule');
    if (intervalMs) {
      job.timer = setInterval(run, Math.max(20, Number(intervalMs)));
      job.timer.unref?.();
      job.nextRunAt = Date.now() + Math.max(20, Number(intervalMs));
    } else {
      const schedule = () => {
        let next;
        try {
          next = nextCronTime(job.cron);
        } catch (err) {
          this.logger.error(`job ${id} 无法计算下次时间: ${err.message}`);
          return;
        }
        job.nextRunAt = next.getTime();
        const delay = Math.max(0, next.getTime() - Date.now());
        // Node 的 setTimeout 超过 2^31-1 毫秒（约 24.8 天）会溢出成 1ms，
        // 导致远离当前时间的 cron 任务疯狂空转；分段等待到目标时间。
        const MAX_TIMEOUT = 2147483647;
        const wait = Math.min(delay, MAX_TIMEOUT);
        job.timer = setTimeout(async () => {
          if (this.jobs.get(id) !== job) return;
          if (delay > MAX_TIMEOUT) {
            schedule();
            return;
          }
          await run();
          if (this.jobs.get(id) === job) schedule();
        }, wait);
        job.timer.unref?.();
      };
      schedule();
    }
    this._emit('register', job);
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
    this._emit('unregister', job);
    return true;
  }

  stopPlugin(pluginId) {
    for (const [id, job] of this.jobs) if (job.pluginId === pluginId) this.unregister(id);
  }

  list() {
    return [...this.jobs.values()].map((j) => this.describe(j));
  }

  get(id) {
    const job = this.jobs.get(String(id || ''));
    return job ? this.describe(job) : null;
  }

  trigger(id) {
    const job = this.jobs.get(String(id || ''));
    if (!job) throw Object.assign(new Error(`任务不存在：${id}`), { statusCode: 404 });
    if (job.running) throw Object.assign(new Error('任务正在执行中'), { statusCode: 409 });
    const running = this._execute(job, 'manual');
    return { job: this.describe(job), completed: running };
  }

  stopAll() {
    for (const id of [...this.jobs.keys()]) this.unregister(id);
  }
}
