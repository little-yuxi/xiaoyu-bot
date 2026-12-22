function textOf(data) {
  if (typeof data === 'string') return data;
  if (!Array.isArray(data)) return '';
  return data.map((seg) => {
    if (seg?.type === 'text') return seg.data?.text || '';
    if (seg?.type === 'at') return `@${seg.data?.qq || ''}`;
    if (seg?.type === 'image') return '[图片]';
    return '';
  }).join('');
}

export function normalizeOneBotMessage(d) {
  if (!d || d.post_type !== 'message') return null;
  return {
    platform: 'qq',
    kind: 'message',
    userId: String(d.user_id ?? ''),
    groupId: d.message_type === 'group' ? String(d.group_id ?? '') : null,
    messageId: d.message_id !== undefined ? String(d.message_id) : undefined,
    nickname: d.sender?.card || d.sender?.nickname || '',
    text: textOf(d.message),
    raw: d,
  };
}

export class OneBotAdapter {
  constructor({ wsUrl, accessToken = '', logger = console, onMessage = () => {} } = {}) {
    this.baseWsUrl = wsUrl;
    this.accessToken = accessToken;
    this.logger = logger;
    this.onMessage = onMessage;
    this.ws = null;
    this.stopped = false;
    this.seq = 0;
    this.pending = new Map();
    this.reconnectTimer = null;
  }

  url() {
    const u = new URL(this.baseWsUrl);
    if (this.accessToken) u.searchParams.set('access_token', this.accessToken);
    return u.toString();
  }

  async start() {
    this.stopped = false;
    this.connect();
  }

  connect() {
    if (this.stopped) return;
    this.logger.info?.(`OneBot 连接中：${this.baseWsUrl}`);
    try {
      this.ws = new WebSocket(this.url());
    } catch (err) {
      this.logger.error?.('OneBot WebSocket 创建失败:', err.message);
      this.scheduleReconnect();
      return;
    }
    this.ws.addEventListener('open', () => this.logger.info?.('OneBot 已连接'));
    this.ws.addEventListener('message', (event) => {
      let data;
      try {
        data = JSON.parse(typeof event.data === 'string' ? event.data : Buffer.from(event.data).toString('utf8'));
      } catch {
        return;
      }
      if (data.echo && this.pending.has(String(data.echo))) {
        const p = this.pending.get(String(data.echo));
        this.pending.delete(String(data.echo));
        clearTimeout(p.timer);
        if (data.status === 'failed') p.reject(new Error(data.message || data.wording || 'OneBot 调用失败'));
        else p.resolve(data.data);
        return;
      }
      if (data.post_type === 'message') {
        try {
          this.onMessage(normalizeOneBotMessage(data));
        } catch (err) {
          this.logger.error?.('OneBot 消息处理失败:', err.stack || err);
        }
      }
    });
    this.ws.addEventListener('close', () => {
      for (const p of this.pending.values()) {
        clearTimeout(p.timer);
        p.reject(new Error('OneBot 连接已断开'));
      }
      this.pending.clear();
      if (!this.stopped) this.scheduleReconnect();
    });
    this.ws.addEventListener('error', () => {});
  }

  scheduleReconnect() {
    if (this.stopped || this.reconnectTimer) return;
    this.reconnectTimer = setTimeout(() => {
      this.reconnectTimer = null;
      this.connect();
    }, 3000);
    this.reconnectTimer.unref?.();
  }

  callAction(action, params) {
    if (!this.ws || this.ws.readyState !== 1) return Promise.reject(new Error('OneBot 尚未连接'));
    const echo = `yc-${Date.now()}-${++this.seq}`;
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        this.pending.delete(echo);
        reject(new Error(`OneBot 调用超时: ${action}`));
      }, 15000);
      timer.unref?.();
      this.pending.set(echo, { resolve, reject, timer });
      this.ws.send(JSON.stringify({ action, params, echo }));
    });
  }

  async sendMessage(message, text) {
    if (message?.groupId) {
      return this.callAction('send_group_msg', { group_id: Number(message.groupId), message: String(text) });
    }
    if (!message?.userId) throw new Error('消息缺少发送目标');
    return this.callAction('send_private_msg', { user_id: Number(message.userId), message: String(text) });
  }

  async sendImage(message, image) {
    if (!image?.buffer) throw new Error('OneBot 适配器发送图片需要 buffer');
    const seg = [{ type: 'image', data: { file: `base64://${image.buffer.toString('base64')}` } }];
    if (message?.groupId) {
      return this.callAction('send_group_msg', { group_id: Number(message.groupId), message: seg });
    }
    if (!message?.userId) throw new Error('消息缺少发送目标');
    return this.callAction('send_private_msg', { user_id: Number(message.userId), message: seg });
  }

  async stop() {
    this.stopped = true;
    if (this.reconnectTimer) clearTimeout(this.reconnectTimer);
    this.reconnectTimer = null;
    try {
      this.ws?.close();
    } catch {}
    this.ws = null;
  }
}

export function createOneBotAdapter(options) {
  return new OneBotAdapter(options);
}
