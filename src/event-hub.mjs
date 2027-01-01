// 控制台 SSE 事件通道（/api/events）。
export class EventHub {
  constructor({ logger = console, maxClients = 64, heartbeatMs = 25000 } = {}) {
    this.logger = logger || console;
    this.maxClients = maxClients;
    this.heartbeatMs = heartbeatMs;
    this.clients = new Set();
    this.closed = false;
  }

  attach(req, res) {
    if (this.closed) throw new Error('事件通道已关闭');
    if (this.clients.size >= this.maxClients) {
      const err = new Error('事件连接过多，请稍后再试');
      err.statusCode = 503;
      throw err;
    }
    res.writeHead(200, {
      'Content-Type': 'text/event-stream; charset=utf-8',
      'Cache-Control': 'no-store, no-transform',
      Connection: 'keep-alive',
      'X-Accel-Buffering': 'no',
      'X-Content-Type-Options': 'nosniff',
    });
    res.write('retry: 3000\n\n');
    const client = { res, timer: null };
    client.timer = setInterval(() => {
      if (res.writableEnded || res.destroyed) return;
      try { res.write(': ping\n\n'); } catch {}
    }, this.heartbeatMs);
    client.timer.unref?.();
    this.clients.add(client);
    const cleanup = () => {
      if (!this.clients.delete(client)) return;
      if (client.timer) clearInterval(client.timer);
    };
    req.on('close', cleanup);
    req.on('error', cleanup);
    res.on('error', cleanup);
    return client;
  }

  send(event, data) {
    const payload = typeof data === 'string' ? data : JSON.stringify(data ?? null);
    const frame = `event: ${event}\ndata: ${payload}\n\n`;
    for (const client of [...this.clients]) {
      const { res } = client;
      if (res.writableEnded || res.destroyed) {
        if (client.timer) clearInterval(client.timer);
        this.clients.delete(client);
        continue;
      }
      try { res.write(frame); } catch {}
    }
  }

  publish(event, data) {
    this.send(event, data);
  }

  close() {
    this.closed = true;
    for (const client of [...this.clients]) {
      if (client.timer) clearInterval(client.timer);
      try { client.res.end(); } catch {}
      this.clients.delete(client);
    }
  }

  get size() {
    return this.clients.size;
  }
}

export function createEventHub(options) {
  return new EventHub(options);
}
