function parseMessage(data) {
  if (typeof data === 'string') return { text: data, mentions: [], replyTo: null };
  if (!Array.isArray(data)) return { text: '', mentions: [], replyTo: null };
  const text = [];
  const mentions = [];
  let replyTo = null;
  for (const seg of data) {
    if (seg?.type === 'text') text.push(seg.data?.text || '');
    else if (seg?.type === 'at') {
      const qq = String(seg.data?.qq ?? '');
      text.push(`@${qq}`);
      if (qq) mentions.push(qq);
    } else if (seg?.type === 'image') text.push('[图片]');
    else if (seg?.type === 'reply' && seg.data?.id !== undefined) replyTo = String(seg.data.id);
  }
  return { text: text.join(''), mentions, replyTo };
}

function isoTime(ms) {
  return ms ? new Date(ms).toISOString() : null;
}

function eventErrorText(event) {
  if (!event) return '';
  if (typeof event === 'string') return event;
  return event.error?.message || event.message || event.error?.code || '';
}

export function maskWsUrl(raw) {
  const value = String(raw || '');
  try {
    const u = new URL(value);
    if (u.username || u.password) {
      u.username = u.username ? '***' : '';
      u.password = '';
    }
    for (const key of ['access_token', 'token']) {
      if (u.searchParams.has(key)) u.searchParams.set(key, '***');
    }
    return u.toString();
  } catch {
    return value.replace(/([?&](?:access_token|token)=)[^&]*/g, '$1***');
  }
}

export function normalizeOneBotMessage(d) {
  if (!d || d.post_type !== 'message') return null;
  const parsed = parseMessage(d.message);
  return {
    platform: 'qq',
    kind: 'message',
    userId: String(d.user_id ?? ''),
    groupId: d.message_type === 'group' ? String(d.group_id ?? '') : null,
    messageId: d.message_id !== undefined ? String(d.message_id) : undefined,
    nickname: d.sender?.card || d.sender?.nickname || '',
    role: typeof d.sender?.role === 'string' ? d.sender.role : '',
    text: parsed.text,
    mentions: parsed.mentions,
    replyTo: parsed.replyTo,
    timestamp: Number.isFinite(Number(d.time)) && Number(d.time) > 0 ? Number(d.time) * 1000 : Date.now(),
    raw: d,
  };
}

export function normalizeOneBotNotice(d) {
  if (!d || d.post_type !== 'notice') return null;
  return {
    platform: 'qq',
    kind: 'notice',
    noticeType: String(d.notice_type || ''),
    subType: String(d.sub_type || ''),
    groupId: d.group_id !== undefined ? String(d.group_id) : null,
    userId: d.user_id !== undefined ? String(d.user_id) : null,
    operatorId: d.operator_id !== undefined ? String(d.operator_id) : null,
    messageId: d.message_id !== undefined ? String(d.message_id) : undefined,
    duration: Number.isFinite(Number(d.duration)) ? Number(d.duration) : null,
    time: Number.isFinite(Number(d.time)) && Number(d.time) > 0 ? Number(d.time) * 1000 : Date.now(),
    raw: d,
  };
}

export class OneBotAdapter {
  constructor({ wsUrl, accessToken = '', logger = console, onMessage = () => {}, onEvent = () => {} } = {}) {
    this.baseWsUrl = wsUrl;
    this.accessToken = accessToken;
    this.logger = logger;
    this.onMessage = onMessage;
    this.onEvent = onEvent;
    this.ws = null;
    this.stopped = false;
    this.seq = 0;
    this.pending = new Map();
    this.reconnectTimer = null;
    this.state = 'idle';
    this.connectedAt = null;
    this.lastConnectAt = null;
    this.lastDisconnectAt = null;
    this.lastMessageAt = null;
    this.lastError = '';
    this.reconnectAttempts = 0;
  }

  url() {
    const u = new URL(this.baseWsUrl);
    if (this.accessToken) u.searchParams.set('access_token', this.accessToken);
    return u.toString();
  }

  status() {
    return {
      state: this.state,
      connectedAt: isoTime(this.connectedAt),
      lastConnectAt: isoTime(this.lastConnectAt),
      lastDisconnectAt: isoTime(this.lastDisconnectAt),
      lastMessageAt: isoTime(this.lastMessageAt),
      lastError: this.lastError,
      reconnectAttempts: this.reconnectAttempts,
    };
  }

  async start() {
    this.stopped = false;
    this.reconnectAttempts = 0;
    this.state = 'connecting';
    this.connect();
  }

  connect() {
    if (this.stopped) return;
    this.state = 'connecting';
    this.logger.info?.(`OneBot 连接中：${maskWsUrl(this.baseWsUrl)}`);
    let ws;
    try {
      ws = new WebSocket(this.url());
    } catch (err) {
      this.state = 'reconnecting';
      this.lastError = `创建连接失败：${err.message}`;
      this.logger.error?.('OneBot WebSocket 创建失败:', err.message);
      this.scheduleReconnect();
      return;
    }
    this.ws = ws;
    ws.addEventListener('open', () => {
      if (this.ws !== ws) return;
      this.state = 'connected';
      this.connectedAt = Date.now();
      this.lastConnectAt = this.connectedAt;
      this.reconnectAttempts = 0;
      this.lastError = '';
      this.logger.info?.('OneBot 已连接');
    });
    ws.addEventListener('message', (event) => {
      if (this.ws !== ws) return;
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
      if (data?.post_type === 'message') {
        this.lastMessageAt = Date.now();
        try {
          this.onMessage(normalizeOneBotMessage(data));
        } catch (err) {
          this.logger.error?.('OneBot 消息处理失败:', err.stack || err);
        }
      } else if (data?.post_type === 'notice') {
        try {
          const notice = normalizeOneBotNotice(data);
          if (notice) this.onEvent(notice);
        } catch (err) {
          this.logger.error?.('OneBot 通知处理失败:', err.stack || err);
        }
      }
    });
    ws.addEventListener('close', (event) => {
      if (this.ws !== ws) return;
      this.ws = null;
      for (const p of this.pending.values()) {
        clearTimeout(p.timer);
        p.reject(new Error('OneBot 连接已断开'));
      }
      this.pending.clear();
      if (this.stopped) {
        this.state = 'stopped';
        return;
      }
      this.state = 'reconnecting';
      this.lastDisconnectAt = Date.now();
      if (!this.lastError) {
        const code = event?.code ?? '?';
        this.lastError = `连接已断开（code ${code}${event?.reason ? `，${event.reason}` : ''}）`;
      }
      this.logger.error?.(`OneBot 连接已断开：${this.lastError}`);
      this.scheduleReconnect();
    });
    ws.addEventListener('error', (event) => {
      if (this.ws !== ws) return;
      const detail = eventErrorText(event) || '无法连接（检查地址、端口或 token）';
      this.lastError = `连接错误：${detail}`;
      this.logger.error?.('OneBot 连接错误:', detail);
    });
  }

  scheduleReconnect() {
    if (this.stopped || this.reconnectTimer) return;
    this.state = 'reconnecting';
    this.reconnectAttempts += 1;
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

  async sendGroupMessage(groupId, text, { mentionUserId } = {}) {
    const segments = [];
    if (mentionUserId) segments.push({ type: 'at', data: { qq: String(mentionUserId) } });
    segments.push({ type: 'text', data: { text: String(text ?? '') } });
    return this.callAction('send_group_msg', { group_id: Number(groupId), message: segments });
  }

  async deleteMessage(groupId, messageId) {
    return this.callAction('delete_msg', { message_id: Number(messageId) });
  }

  async banGroupMember(groupId, userId, durationSeconds) {
    return this.callAction('set_group_ban', {
      group_id: Number(groupId),
      user_id: Number(userId),
      duration: Number(durationSeconds),
    });
  }

  async kickGroupMember(groupId, userId, { rejectAddRequest = false } = {}) {
    return this.callAction('set_group_kick', {
      group_id: Number(groupId),
      user_id: Number(userId),
      reject_add_request: Boolean(rejectAddRequest),
    });
  }

  async getGroupMemberInfo(groupId, userId, { noCache = false } = {}) {
    const data = await this.callAction('get_group_member_info', {
      group_id: Number(groupId),
      user_id: Number(userId),
      no_cache: Boolean(noCache),
    });
    return {
      groupId: String(groupId),
      userId: String(data?.user_id ?? userId),
      nickname: String(data?.nickname || ''),
      card: String(data?.card || ''),
      role: String(data?.role || 'member'),
    };
  }

  async stop() {
    this.stopped = true;
    this.state = 'stopped';
    if (this.reconnectTimer) clearTimeout(this.reconnectTimer);
    this.reconnectTimer = null;
    for (const p of this.pending.values()) {
      clearTimeout(p.timer);
      p.reject(new Error('OneBot 适配器已停止'));
    }
    this.pending.clear();
    const ws = this.ws;
    this.ws = null;
    try {
      ws?.close();
    } catch {}
  }
}

export function createOneBotAdapter(options) {
  return new OneBotAdapter(options);
}

export function probeOneBot({ wsUrl, accessToken = '', timeoutMs = 5000 } = {}) {
  return new Promise((resolve) => {
    const startedAt = Date.now();
    let target;
    try {
      target = new URL(String(wsUrl || ''));
    } catch {
      resolve({ ok: false, error: 'WebSocket 地址格式不对', latencyMs: 0 });
      return;
    }
    if (target.protocol !== 'ws:' && target.protocol !== 'wss:') {
      resolve({ ok: false, error: 'WebSocket 地址必须以 ws:// 或 wss:// 开头', latencyMs: 0 });
      return;
    }
    if (accessToken) target.searchParams.set('access_token', accessToken);
    const displayUrl = maskWsUrl(target.toString());
    let ws = null;
    let settled = false;
    const finish = (result) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      try { ws?.close(); } catch {}
      resolve({ ...result, url: displayUrl, latencyMs: Date.now() - startedAt });
    };
    const timer = setTimeout(() => {
      finish({ ok: false, error: `连接超时（${Math.round(timeoutMs / 1000)} 秒）` });
    }, timeoutMs);
    timer.unref?.();
    try {
      ws = new WebSocket(target.toString());
    } catch (err) {
      finish({ ok: false, error: `无法创建连接：${err?.message || err}` });
      return;
    }
    ws.addEventListener('open', () => finish({ ok: true }));
    ws.addEventListener('error', (event) => {
      const detail = eventErrorText(event);
      finish({ ok: false, error: detail || 'WebSocket 连接失败（地址不可达，或 token 被拒绝）' });
    });
    ws.addEventListener('close', (event) => {
      if (settled) return;
      finish({ ok: false, error: `连接被关闭（code ${event?.code ?? '?'}${event?.reason ? `，${event.reason}` : ''}）` });
    });
  });
}
