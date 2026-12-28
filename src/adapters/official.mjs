const READY_TIMEOUT_MS = 8000;

function isoTime(ms) {
  return ms ? new Date(ms).toISOString() : null;
}

function errorText(err) {
  if (!err) return '';
  if (typeof err === 'string') return err;
  return err.message || err.error?.message || err.code || String(err);
}

export function normalizeOfficialMessage(inbound) {
  if (!inbound || typeof inbound !== 'object') return null;
  if (inbound.kind !== 'c2c' && inbound.kind !== 'group') return null;
  const author = inbound.author || {};
  const userId = String(author.id || inbound.senderId || '').trim();
  if (!userId) return null;
  const groupId = inbound.kind === 'group' ? String(inbound.groupOpenid || '').trim() : null;
  if (inbound.kind === 'group' && !groupId) return null;
  return {
    platform: 'qq',
    kind: 'message',
    userId,
    groupId,
    messageId: inbound.messageId !== undefined ? String(inbound.messageId) : undefined,
    nickname: author.name || inbound.senderName || '',
    text: String(inbound.content ?? ''),
    raw: inbound,
  };
}

function replyTargetOf(message) {
  const fromRaw = message?.raw?.replyTarget;
  if (fromRaw && (fromRaw.scope === 'c2c' || fromRaw.scope === 'group') && fromRaw.targetId) {
    const target = { scope: fromRaw.scope, targetId: String(fromRaw.targetId) };
    if (fromRaw.msgId) target.msgId = String(fromRaw.msgId);
    if (fromRaw.eventId) target.eventId = String(fromRaw.eventId);
    return target;
  }
  const msgId = message?.messageId ? String(message.messageId) : undefined;
  if (message?.groupId) {
    return { scope: 'group', targetId: String(message.groupId), ...(msgId ? { msgId } : {}) };
  }
  if (message?.userId) {
    return { scope: 'c2c', targetId: String(message.userId), ...(msgId ? { msgId } : {}) };
  }
  throw new Error('消息缺少发送目标');
}

async function loadQQBotCtor() {
  try {
    const mod = await import('@tencent-connect/qqbot-nodejs');
    if (typeof mod.QQBot !== 'function') throw new Error('SDK 未导出 QQBot');
    return mod.QQBot;
  } catch (err) {
    if (err?.code === 'ERR_MODULE_NOT_FOUND' || err?.code === 'MODULE_NOT_FOUND') {
      throw new Error('缺少 @tencent-connect/qqbot-nodejs，请先在项目目录运行 npm install');
    }
    throw err;
  }
}

export class OfficialAdapter {
  constructor({
    appId,
    appSecret,
    markdownSupport = false,
    logger = console,
    onMessage = () => {},
    botFactory,
  } = {}) {
    this.appId = String(appId || '').trim();
    this.appSecret = String(appSecret || '').trim();
    this.markdownSupport = Boolean(markdownSupport);
    this.logger = logger;
    this.onMessage = onMessage;
    this.botFactory = botFactory || null;
    this.bot = null;
    this.stopped = true;
    this.runPromise = null;
    this.startupResolve = null;
    this.state = 'idle';
    this.connectedAt = null;
    this.lastConnectAt = null;
    this.lastDisconnectAt = null;
    this.lastMessageAt = null;
    this.lastError = '';
    this.reconnectAttempts = 0;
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

  assertConfigured() {
    if (!this.appId) {
      throw new Error('adapter.type=official 时必须设置 adapter.appId（或环境变量 XIAOYU_BOT_APP_ID）');
    }
    if (!this.appSecret) {
      throw new Error('adapter.type=official 时必须设置 adapter.appSecret（或环境变量 XIAOYU_BOT_APP_SECRET）');
    }
  }

  async createBot() {
    const QQBot = await loadQQBotCtor();
    return new QQBot({
      appId: this.appId,
      appSecret: this.appSecret,
      markdownSupport: this.markdownSupport,
      logger: this.logger,
    });
  }

  resolveStartup(payload) {
    const fn = this.startupResolve;
    if (!fn) return;
    this.startupResolve = null;
    fn(payload);
  }

  markConnected() {
    const now = Date.now();
    this.state = 'connected';
    this.connectedAt = now;
    this.lastConnectAt = now;
    this.lastError = '';
    this.reconnectAttempts = 0;
    this.resolveStartup({ ok: true });
  }

  bindBot(bot) {
    bot.on('ready', () => {
      if (this.stopped || this.bot !== bot) return;
      this.markConnected();
      this.logger.info?.('官方机器人已连接');
    });
    bot.on('resumed', () => {
      if (this.stopped || this.bot !== bot) return;
      this.markConnected();
      this.logger.info?.('官方机器人连接已恢复');
    });
    bot.on('connection', (state) => {
      if (this.stopped || this.bot !== bot) return;
      if (state === 'connected') {
        this.markConnected();
      } else if (state === 'connecting') {
        this.state = this.connectedAt ? 'reconnecting' : 'connecting';
      } else if (state === 'resuming') {
        this.state = 'reconnecting';
      } else if (state === 'disconnected') {
        this.state = 'disconnected';
      } else if (state === 'idle') {
        this.state = 'stopped';
      }
    });
    bot.on('disconnected', (event) => {
      if (this.stopped || this.bot !== bot) return;
      this.lastDisconnectAt = Date.now();
      const detail = event?.message || event?.reason || event?.code || '';
      this.lastError = detail ? `连接已断开：${detail}` : '连接已断开';
      this.logger.error?.('官方机器人连接断开:', detail || '未知原因');
    });
    bot.on('error', (err) => {
      if (this.stopped || this.bot !== bot) return;
      this.lastError = `官方机器人错误：${errorText(err)}`;
      this.logger.error?.('官方机器人错误:', errorText(err));
    });
    bot.on('message', async (_ctx, msg) => {
      if (this.stopped || this.bot !== bot) return;
      this.lastMessageAt = Date.now();
      const message = normalizeOfficialMessage(msg);
      if (!message) return;
      this.logger.debug?.(`官方机器人入站消息：user=${message.userId} group=${message.groupId || '-'}`);
      try {
        await this.onMessage(message);
      } catch (err) {
        this.logger.error?.('官方机器人消息处理失败:', err?.stack || errorText(err));
      }
    });
  }

  async start() {
    this.assertConfigured();
    if (!this.stopped) return;
    this.stopped = false;
    this.state = 'connecting';
    this.lastError = '';
    this.reconnectAttempts = 0;

    let bot;
    try {
      bot = this.botFactory
        ? await this.botFactory({
          appId: this.appId,
          appSecret: this.appSecret,
          markdownSupport: this.markdownSupport,
          logger: this.logger,
        })
        : await this.createBot();
    } catch (err) {
      this.state = 'disconnected';
      this.lastError = `加载官方机器人 SDK 失败：${errorText(err)}`;
      throw new Error(this.lastError);
    }
    if (!bot || typeof bot.on !== 'function' || typeof bot.start !== 'function' || typeof bot.stop !== 'function') {
      this.state = 'disconnected';
      this.lastError = '官方机器人客户端无效';
      throw new Error(this.lastError);
    }
    this.bot = bot;
    this.bindBot(bot);

    const startup = new Promise((resolve) => {
      this.startupResolve = resolve;
    });
    const run = Promise.resolve().then(() => bot.start());
    this.runPromise = run.then(
      () => {
        if (this.bot !== bot) return;
        if (!this.stopped) {
          this.state = 'disconnected';
          this.lastError = this.lastError || '官方机器人连接已结束';
        }
        this.resolveStartup({
          ok: false,
          error: new Error(this.lastError || '官方机器人启动后连接结束'),
        });
      },
      (err) => {
        if (this.bot === bot) {
          this.state = 'disconnected';
          this.lastError = `官方机器人运行失败：${errorText(err)}`;
          this.logger.error?.('官方机器人运行失败:', errorText(err));
        }
        this.resolveStartup({
          ok: false,
          error: new Error(this.lastError || '官方机器人启动失败'),
        });
      },
    );

    const timer = setTimeout(() => {
      this.resolveStartup({ ok: false, timeout: true });
    }, READY_TIMEOUT_MS);
    timer.unref?.();
    const outcome = await startup;
    clearTimeout(timer);
    this.startupResolve = null;
    if (outcome.timeout) {
      this.logger.warn?.(`官方机器人 ${Math.round(READY_TIMEOUT_MS / 1000)} 秒内尚未就绪，继续等待连接`);
      return;
    }
    if (outcome.ok) return;
    this.stopped = true;
    try {
      bot.stop();
    } catch {}
    this.bot = null;
    throw outcome.error;
  }

  requireBot() {
    if (!this.bot) throw new Error('官方机器人适配器尚未启动');
    return this.bot;
  }

  async sendMessage(message, text) {
    const bot = this.requireBot();
    return bot.sendText(replyTargetOf(message), String(text));
  }

  async sendImage(message, image) {
    const bot = this.requireBot();
    let source;
    if (image?.buffer) source = { buffer: image.buffer };
    else if (image?.url) source = { url: String(image.url) };
    else throw new Error('官方机器人适配器发送图片需要 buffer 或 url');
    return bot.sendImage(replyTargetOf(message), source);
  }

  async stop() {
    this.stopped = true;
    this.state = 'stopped';
    this.resolveStartup({ ok: true, stopped: true });
    const bot = this.bot;
    this.bot = null;
    try {
      bot?.stop();
    } catch (err) {
      this.logger.debug?.('停止官方机器人失败:', errorText(err));
    }
    const run = this.runPromise;
    this.runPromise = null;
    if (run) {
      await Promise.race([
        run.catch(() => {}),
        new Promise((resolve) => {
          const timer = setTimeout(resolve, 1000);
          timer.unref?.();
        }),
      ]);
    }
  }
}

export function createOfficialAdapter(options) {
  return new OfficialAdapter(options);
}
