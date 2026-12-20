// 示例 AI 插件：把任意 OpenAI 兼容接口接到 ~ai。
// 不是核心依赖；没有配置 baseUrl/model 时只返回提示。

export default {
  setup(ctx) {
    ctx.command('ai', {
      description: '向已配置的 OpenAI 兼容模型提问',
      usage: '~ai 你的问题',
      handler: async (message, args) => {
        const text = String(args || '').trim();
        if (!text) return '用法：~ai 你的问题';
        const conf = ctx.config || {};
        const baseUrl = String(conf.baseUrl || '').replace(/\/+$/, '');
        const model = String(conf.model || '');
        if (!baseUrl || !model) {
          return 'AI 插件还没配置：请在 config.json 的 plugins.config["community.ai-chat"] 填 baseUrl 和 model';
        }
        const apiKey = process.env.MIYOUCABIN_AI_API_KEY || String(conf.apiKey || '');
        const headers = { 'Content-Type': 'application/json' };
        if (apiKey) headers.Authorization = `Bearer ${apiKey}`;
        let res;
        try {
          res = await ctx.fetch(`${baseUrl}/chat/completions`, {
            method: 'POST',
            headers,
            body: JSON.stringify({
              model,
              messages: [{ role: 'user', content: text }],
              max_tokens: Number(conf.maxTokens) || 512,
            }),
          });
        } catch (err) {
          return `AI 请求失败：${err.message}`;
        }
        if (!res.ok) return `AI 接口返回 HTTP ${res.status}`;
        let data;
        try {
          data = await res.json();
        } catch {
          return 'AI 接口返回的不是 JSON';
        }
        const answer = data?.choices?.[0]?.message?.content;
        return typeof answer === 'string' && answer.trim() ? answer.trim() : '（AI 没有返回文本）';
      },
    });
  },
};
