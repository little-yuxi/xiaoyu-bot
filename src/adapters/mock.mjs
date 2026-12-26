export class MockAdapter {
  constructor({ logger = console } = {}) {
    this.logger = logger;
    this.sent = [];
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

  drain() {
    const out = [...this.sent];
    this.sent.length = 0;
    return out;
  }
}

export function createMockAdapter(options) {
  return new MockAdapter(options);
}
