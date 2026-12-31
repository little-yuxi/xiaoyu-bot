# 写一个游戏插件：从零到能响应指令

> 面向想给小鱼机器人加“其他游戏”或米哈游系游戏功能的开发者。
> 不需要修改核心，不需要接 DSH，也不需要 AI；会 JavaScript + 了解一个公开 HTTP 接口就够了。
> 完整 `ctx` 能力表见 [PLUGIN_API.md](PLUGIN_API.md)。

## 1. 生成插件目录

```bash
node scripts/create-plugin.mjs plugins/yourgame.wiki --id community.yourgame --name "YourGame 查询"
cd plugins/yourgame.wiki
node --test test/plugin.test.mjs
```

插件只需要两个文件：

- `plugin.json`：声明 id、名称、版本、入口和最小权限；
- `index.mjs`：导出 `setup(ctx)`。

## 2. 最小 manifest

```json
{
  "apiVersion": "1",
  "id": "community.yourgame",
  "name": "YourGame 查询",
  "version": "0.1.0",
  "description": "查询 YourGame 的公开公告（示例）",
  "author": "你的名字",
  "license": "MIT",
  "entry": "./index.mjs",
  "permissions": ["messages:read", "messages:send", "network:http", "storage:own"]
}
```

只申请会用到的权限；未声明的权限一调用就会报错。

## 3. 注册指令

在私聊或群里发送 `~yg event`：

```js
export default {
  setup(ctx) {
    ctx.command('yg', {
      description: '查询 YourGame 最近活动',
      usage: '~yg event',
      handler: async (message, args) => {
        const topic = String(args || '').trim();
        if (!topic) {
          await ctx.reply(message, '用法：~yg event');
          return;
        }
        const cached = await ctx.storage.get('last');
        // 示例：先用缓存，或按需要调用公开接口
        await ctx.reply(message, cached ? `上次缓存：${cached}` : `收到查询：${topic}（还没接数据源）`);
      },
    });
  },
};
```

## 4. 接入真实数据

- 用 `await ctx.fetch('https://example.com/api')` 拉公开数据（需要 `network:http`），加超时、错误提示和基本缓存；
- 用 `ctx.storage.get/set` 缓存最近结果/游戏 UID 绑定（`storage:own`）；同一键可能被并发请求同时改写时，用 `ctx.storage.update(key, (old) => next, fallback)` 让读改写在锁内同步完成，避免后写覆盖先写；
- 用 `ctx.job('daily', { cron: '0 8 * * *', handler: async () => { ... } })` 注册每日签到/推送任务（`scheduler:job`），它不依赖 AI 或 DSH；
- 要出图：`await ctx.sendImage(message, { filename: 'card.png', data: pngBuffer })`（`messages:send`）；模板和字体资源请使用有合法许可的素材；
- 要加本地页面：`ctx.web.page({ slug: 'index', title: '查询页', nav: 'main', html: '<!doctype html>...' })`（`messages:read` + `web:page`，路由/登录由核心处理）。

## 5. 必须遵守的红线

- **不提交任何 cookie、Token、QQ 号/UID、私人截图**；绑定信息只保存在插件自己的 `ctx.storage`，不要在日志里打印；
- **不打包没有授权的游戏立绘、截图或二创素材**，需要时引用官方公开接口或让用户自己上传；
- 游戏插件只使用公开/自有的接口，不绕过登录、风控或权限；
- 插件页面需注意 HTML 转义，插件路由路径参数由核心校验，但仍需检查输入；
- 不修改核心文件来“迁就”自己的插件；需要新 API 时先开 Issue 讨论。

## 6. 提 PR

1. 运行插件自身测试，再运行 `node --test`、`node scripts/smoke-test.mjs`、`node scripts/check-secrets.mjs`；
2. PR 说明写清：支持哪个游戏、数据源、需要哪些权限、哪些没做；
3. 对于官方米哈游系插件（原神 / 崩坏：星穹铁道 / 绝区零 / 后续米游），请先在 Issue 认领，避免和其他人重复；
4. 其他游戏的插件欢迎作为社区插件提交，也可以先开 [游戏插件请求](https://github.com/little-yuxi/xiaoyu-bot/issues/new?template=game-plugin-request.yml) 只提需求/认领，不强制先写代码。

> 小鱼机器人不直接运行云崽插件；但你可以把感兴趣的云崽插件思路/数据逻辑重写成符合上面 `ctx` 契约的小鱼机器人插件。
