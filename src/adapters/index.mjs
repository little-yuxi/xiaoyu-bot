import { createMockAdapter } from './mock.mjs';
import { createOneBotAdapter } from './onebot.mjs';

export function createAdapter(config, { logger, onMessage }) {
  if (config.type === 'onebot') {
    if (!config.wsUrl) throw new Error('adapter.type=onebot 时必须设置 adapter.wsUrl');
    return createOneBotAdapter({
      wsUrl: config.wsUrl,
      accessToken: config.accessToken || '',
      logger,
      onMessage,
    });
  }
  if (config.type === 'mock') return createMockAdapter({ logger });
  throw new Error(`未知适配器类型: ${config.type}`);
}
