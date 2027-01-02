export class MockAdapter {
  constructor({ logger = console } = {}) {
    this.logger = logger;
    this.sent = [];
    this.actions = [];
  }

  async start() {
    this.logger.info?.('Mock 适配器已启动（不会连接真实 QQ）');
  }

  async stop() {}

  status() {
    return {
      state: 'mock',
      connectedAt: null,
      lastConnectAt: null,
      lastDisconnectAt: null,
      lastMessageAt: null,
      lastError: '',
      reconnectAttempts: 0,
    };
  }

  targetOf(message) {
    return {
      platform: message?.platform || 'mock',
      groupId: message?.groupId ?? null,
      userId: message?.userId ?? null,
    };
  }

  async sendMessage(message, text) {
    this.sent.push({ type: 'text', target: this.targetOf(message), text: String(text), at: Date.now() });
    return { ok: true };
  }

  async sendImage(message, image) {
    this.sent.push({
      type: 'image',
      target: this.targetOf(message),
      filename: image?.filename || 'image',
      bytes: image?.buffer?.length || 0,
      contentType: image?.contentType || 'application/octet-stream',
      at: Date.now(),
    });
    return { ok: true };
  }

  async sendGroupMessage(groupId, text, { mentionUserId } = {}) {
    this.sent.push({
      type: 'text',
      target: { platform: 'mock', groupId: String(groupId), userId: mentionUserId ? String(mentionUserId) : null },
      text: String(text ?? ''),
      mentionUserId: mentionUserId ? String(mentionUserId) : null,
      at: Date.now(),
    });
    return { ok: true };
  }

  async deleteMessage(groupId, messageId) {
    this.actions.push({ action: 'deleteMessage', groupId: String(groupId), messageId: String(messageId), at: Date.now() });
    return { ok: true };
  }

  async banGroupMember(groupId, userId, durationSeconds) {
    this.actions.push({ action: 'banGroupMember', groupId: String(groupId), userId: String(userId), durationSeconds: Number(durationSeconds), at: Date.now() });
    return { ok: true };
  }

  async kickGroupMember(groupId, userId, options = {}) {
    this.actions.push({ action: 'kickGroupMember', groupId: String(groupId), userId: String(userId), rejectAddRequest: Boolean(options?.rejectAddRequest), at: Date.now() });
    return { ok: true };
  }

  async getGroupMemberInfo(groupId, userId, { noCache = false } = {}) {
    return {
      groupId: String(groupId),
      userId: String(userId),
      nickname: '',
      card: '',
      role: 'member',
    };
  }

  drain() {
    const out = [...this.sent];
    this.sent.length = 0;
    return out;
  }

  drainActions() {
    const out = [...this.actions];
    this.actions.length = 0;
    return out;
  }
}

export function createMockAdapter(options) {
  return new MockAdapter(options);
}
