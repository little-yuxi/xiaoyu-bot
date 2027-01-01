import crypto from 'node:crypto';

function clone(value) {
  if (value === undefined) return undefined;
  try {
    return JSON.parse(JSON.stringify(value));
  } catch {
    return String(value);
  }
}

function iso(ms) {
  return ms ? new Date(ms).toISOString() : null;
}

export class TaskCenter {
  constructor({ logger = console, maxTasks = 100, onChange = null } = {}) {
    this.logger = logger || console;
    this.maxTasks = Math.max(10, Math.floor(Number(maxTasks) || 100));
    this.onChange = typeof onChange === 'function' ? onChange : null;
    this.tasks = new Map();
    this.queues = new Map();
  }

  _emit(task) {
    if (!this.onChange) return;
    try {
      this.onChange(this.snapshot(task));
    } catch {}
  }

  snapshot(task) {
    return {
      id: task.id,
      type: task.type,
      title: task.title,
      queue: task.queue,
      status: task.status,
      percent: task.percent,
      message: task.message,
      createdAt: task.createdAt,
      startedAt: task.startedAt,
      finishedAt: task.finishedAt,
      durationMs: task.durationMs,
      error: task.error,
      result: clone(task.result),
    };
  }

  create({ type = 'task', title = '', queue = 'default', run }) {
    if (typeof run !== 'function') throw new Error('任务需要 run 函数');
    const now = Date.now();
    const task = {
      id: `t-${now.toString(36)}-${crypto.randomBytes(3).toString('hex')}`,
      type: String(type),
      title: String(title || type),
      queue: String(queue || 'default'),
      status: 'queued',
      percent: 0,
      message: '等待执行…',
      createdAt: iso(now),
      startedAt: null,
      finishedAt: null,
      durationMs: null,
      error: null,
      result: null,
      run,
      _progressAt: -1,
    };
    this.tasks.set(task.id, task);
    const list = this.queues.get(task.queue) || [];
    list.push(task);
    this.queues.set(task.queue, list);
    this._emit(task);
    setImmediate(() => this._drain(task.queue));
    return this.snapshot(task);
  }

  _progress(task, percent, message) {
    let next = Number(percent);
    if (!Number.isFinite(next)) next = task.percent;
    next = Math.max(0, Math.min(100, Math.round(next)));
    const msg = message === undefined ? task.message : String(message);
    if (next === task._progressAt && msg === task.message) return;
    task._progressAt = next;
    task.percent = next;
    task.message = msg;
    this._emit(task);
  }

  async _drain(queue) {
    const list = this.queues.get(queue);
    if (!list || !list.length) {
      this.queues.delete(queue);
      return;
    }
    const task = list.shift();
    if (this.tasks.get(task.id) !== task) {
      setImmediate(() => this._drain(queue));
      return;
    }
    const started = Date.now();
    task.status = 'running';
    task.startedAt = iso(started);
    task.percent = 1;
    task.message = '开始执行…';
    this._emit(task);
    const progress = (percent, message) => this._progress(task, percent, message);
    try {
      const result = await task.run({ progress, task: this.snapshot(task) });
      task.result = result === undefined ? null : clone(result);
      task.status = 'done';
      task.percent = 100;
      task.message = '完成';
      task.error = null;
    } catch (err) {
      task.status = 'error';
      task.error = String(err?.message || err);
      task.message = `失败：${task.error}`;
      this.logger?.error?.(`任务 ${task.id}（${task.title}）失败:`, err?.stack || err);
    } finally {
      const finished = Date.now();
      task.finishedAt = iso(finished);
      task.durationMs = finished - started;
      task._progressAt = task.percent;
      this._emit(task);
      this._prune();
      setImmediate(() => this._drain(queue));
    }
  }

  _prune() {
    if (this.tasks.size <= this.maxTasks) return;
    for (const [id, task] of this.tasks) {
      if (this.tasks.size <= this.maxTasks) break;
      if (task.status === 'queued' || task.status === 'running') continue;
      this.tasks.delete(id);
    }
  }

  get(id) {
    const task = this.tasks.get(id);
    return task ? this.snapshot(task) : null;
  }

  list({ limit = 50 } = {}) {
    const take = Math.max(1, Math.min(200, Math.floor(Number(limit) || 50)));
    const all = [...this.tasks.values()].reverse().map((task) => this.snapshot(task));
    return { tasks: all.slice(0, take), total: all.length };
  }
}

export function createTaskCenter(options) {
  return new TaskCenter(options);
}
