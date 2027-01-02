import { createMockAdapter } from './mock.mjs';
import { createOfficialAdapter } from './official.mjs';
import { createOneBotAdapter } from './onebot.mjs';

export function createAdapter(config, { logger, onMessage, onEvent = () => {} }) {
  if (config.type === 'onebot') {
    if (!config.wsUrl) throw new Error('adapter.type=onebot 时必须设置 adapter.wsUrl');
    return createOneBotAdapter({
      wsUrl: config.wsUrl,
      accessToken: config.accessToken || '',
      logger,
      onMessage,
      onEvent,
    });
  }
  if (config.type === 'mock') return createMockAdapter({ logger });
  if (config.type === 'official') {
    if (!String(config.appId || '').trim()) {
      throw new Error('adapter.type=official 时必须设置 adapter.appId（或环境变量 XIAOYU_BOT_APP_ID）');
    }
    if (!String(config.appSecret || '').trim()) {
      throw new Error('adapter.type=official 时必须设置 adapter.appSecret（或环境变量 XIAOYU_BOT_APP_SECRET）');
    }
    return createOfficialAdapter({
      appId: config.appId,
      appSecret: config.appSecret,
      markdownSupport: config.markdownSupport === true,
      logger,
      onMessage,
    });
  }
  throw new Error(`未知适配器类型: ${config.type}`);
}
