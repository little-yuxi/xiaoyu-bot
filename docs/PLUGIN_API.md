# 小鱼机器人插件 API

## 官方插件与 SDK

从 0.7.0 起，本体只内置指令菜单 `xiaoyubot.menu`（源码在 `builtin/plugins/menu/`）。官方其他插件各自独立仓库并通过插件市场安装（npm 包名 `xiaoyu-bot-plugin-*`）：`xiaoyu-bot-plugin-miyou`（米游小管家）、`xiaoyu-bot-plugin-bili-dynamic`（B 站动态）、`xiaoyu-bot-plugin-hotnews`（今日热搜）、`xiaoyu-bot-plugin-pixiv`（来点二次元）、`xiaoyu-bot-plugin-groupadmin`（群管小助手）、`xiaoyu-bot-plugin-ai`（AI 聊天）。主仓的 `package.json` 不再依赖它们，插件宿主会自动发现三类插件：`builtin/plugins/` 内置、`plugins/` 本地、以及 `<数据目录>/plugin-market/plugins/` 市场安装的插件（也可用 `XIAOYU_PLUGIN_REGISTRY` 配置市场源，用 `XIAOYU_PLUGIN_MARKET_INDEX` 覆盖市场索引地址）。自己写的插件可放进 `plugins/` 目录（本地开发）、发布成带 `xiaoyu-bot-plugin` 关键词的 npm 包，或把 Release 压缩包登记到 [插件市场索引仓库](https://github.com/little-yuxi/xiaoyu-bot-plugin-market)，出现在控制台「插件」页的插件市场里。

公共能力抽在 `xiaoyu-bot-plugin-sdk`（npm 包，源码在本仓库 `sdk/`，独立发版）里：

- `xiaoyu-bot-plugin-sdk/card-art`：公共卡片素材（`SHARED_ASSETS`、`pickArt`、`artCss` 等）与自定义背景；
- `xiaoyu-bot-plugin-sdk/html-shot`：无头 Chromium 截图；
- `xiaoyu-bot-plugin-sdk/menu-card`：统一的小鱼菜单卡模板（`renderMenuCard` 返回图片对象，可直接发给用户或作为指令返回值）；用动态 `import('xiaoyu-bot-plugin-sdk/menu-card')` 并在导入或截图失败时回退文字帮助，可兼容未自带 SDK 的旧版本主程序；
- `xiaoyu-bot-plugin-sdk/asset-roots`：按游戏素材包的素材根映射（`pluginAssetRoot`）；
- `xiaoyu-bot-plugin-sdk/storage`：插件存储用到的路径与 JSON 原子读写工具。

旧版 `official.*` 的插件 ID、配置、存储会在升级到 0.5.0 后自动迁移为 `xiaoyubot.*`，素材包与游戏素材目录仍按旧资产分区名（`official.miyou`/`official.catalog` 等）读取。

## 目录与 manifest

```
plugins/
  local.echo/
    plugin.json
    index.mjs        # manifest.entry 指定入口
    assets/          # 可选，随插件分发的素材（建议小、且许可证清晰）
    public/          # 可选，随插件页面使用的静态文件
```

`plugin.json` 最小字段：

```json
{
  "apiVersion": "1",
  "id": "local.echo",
  "name": "示例回显",
  "version": "0.1.0",
  "description": "复读指令",
  "author": "你的名字",
  "license": "MIT",
  "entry": "./index.mjs",
  "permissions": ["messages:read", "messages:send"]
}
```

- `id` 使用小写字母/数字/点/下划线/连字符，不能包含路径分隔符；建议 `组织.插件`；
- `apiVersion` 目前为 `1` 或 `1.0`；
- `hidden: true` 可让插件及其页面不出现在控制台的插件/页面列表里；插件代码、指令与页面路由仍保留，适合示例或内部插件；
- 权限只能从 [ARCHITECTURE.md](ARCHITECTURE.md) 的列表中选；未声明的权限调用时抛错；
- 插件目录和资源路径由核心做 `resolveWithin` 边界检查，拒绝 `..` 和绝对路径越界。

## setup(ctx)

```js
export default {
  setup(ctx) {
    ctx.command('echo', {
      description: '复读',
      usage: '~echo 内容',
      handler: async (message, args, fullText) => {
        await ctx.reply(message, String(args || '').trim() || '空的');
      },
    });
  },
  dispose() {}, // 可选：插件被卸载/关闭时清理
};
```

`ctx` 的能力：

| API | 权限 | 说明 |
|---|---|---|
| `ctx.command(name, { description, usage, aliases, permission, handler })` | `messages:read` + `messages:send` | 注册指令；别名不得与已有指令冲突，保留名 `主人` / `插件` / `指令` 不可注册；`permission: "owner"` 表示仅主人可触发 |
| `ctx.isOwner(message)` | — | 判断消息发送者是否是主人（`access.ownerUsers`；mock 演练里恒为 `true`） |
| `ctx.on(event, handler)` | 读消息/通知需要 `messages:read` | 事件：`message`、`message.group`、`message.private`、`notice`、`message.sent` |
| `ctx.reply(message, text)` | `messages:send` | 回到原会话 |
| `ctx.sendImage(message, { filename, data })` | `messages:send` | 发送图片（核心会校验文件名与数据） |
| `ctx.group` | `group:manage`（`send` 另需 `messages:send`） | 群管理：`send(groupId, text, { mentionUserId })` 发群消息，`deleteMessage(groupId, messageId)` 撤回，`ban(groupId, userId, seconds)` / `unban(groupId, userId)` 禁言解禁，`kick(groupId, userId, { rejectAddRequest })` 踢人，`memberInfo(groupId, userId)` 查成员身份与昵称；只对白名单群生效，操作写日志；适配器不支持时抛错 |
| `ctx.job(name, { cron | intervalMs, handler, runOnStart })` | `scheduler:job` | 注册独立定时任务，不依赖 AI/DSH |
| `ctx.config` | — | 只读插件配置：`manifest.configDefaults` 与 `config.plugins.config[插件id]` 的合并对象；控制台可通过 `GET/POST /api/plugins/:id/config` 读写，见 [CONSOLE_API.md](CONSOLE_API.md) |
| `ctx.storage` | `storage:own` | 插件私有键值存储：`get/set/update/delete/keys/all/clear`，自动限命名空间；`update(key, fn, fallback)` 在存储锁内同步读改写，`fn` 不要写成 async |
| `ctx.dataDir` | `storage:own` | 插件私有数据目录 |
| `ctx.assetDir(sub)` | `assets:read` | 插件私有素材目录（可带子目录） |
| `ctx.assetPacks` | `assets:read` | 按需游戏素材包：`status()` 返回已安装包与下载进度（`installed` / `packs` / `operation` / `lastError`），`list()` 返回素材包清单，`install(packId)` 开始下载，`remove(packId)` 卸载；`packId` 为 `common` / `gs` / `sr` / `zzz` / `xbgd`，大型素材包依赖 `common` |
| `ctx.web.route(method, path, handler)` | `web:page` | 注册 `/api/plugins/<id>/<path>` JSON 路由 |
| `ctx.web.page({ slug, title, nav, html })` | `web:page` | 注册 `/p/<id>/<slug>` 页面 |
| `ctx.fetch(url, init)` | `network:http` | 带 15 秒超时与权限检查的 fetch |
| `ctx.manifest` / `ctx.version` / `ctx.pluginId` / `ctx.logger` | — | 只读元数据与日志 |

群管理动作需要 OneBot 实现（NapCat 等）把机器人设为群主或管理员；`ctx.group` 只对 `access.allowedGroups` 里的群（或 `allowAll`、mock 演练）生效。`send` 返回的是发送结果；其余动作在 OneBot 调用失败时会抛错，插件应捕获并向群里说明失败原因。

### 主人权限

- 在 `config.json` 的 `access.ownerUsers` 填主人 QQ 号（控制台「QQ 接入 → 连接与白名单」也能改）；主人的私聊会自动放行。
- 指令定义里的 `permission` 目前支持 `"owner"`：普通用户发这条指令会被静默忽略，只有主人能触发（`ctx.isOwner(message)` 返回 `true`）。核心的主管理指令关键词 `主人` / `插件` / `指令` 是保留名，插件注册同名指令会失败。
- 列表中指令带 `disabled` 字段（来自 `config.command.disabled`）；被关闭的指令不会被分发，核心不会出现在回调里。若插件要自己判断权限，可在 handler 里调用 `ctx.isOwner(message)`。

### 定时任务（`ctx.job`）

`cron` 只有 5 段：`分 时 日 月 周`，按运行进程的本地时区计算（当前部署环境为 `Asia/Shanghai`）。「日」和「星期」同时给出时按 **AND** 判定，两个字段都匹配才会触发（标准 cron 在这两个字段都受限时是 OR）；例如 `0 8 1 * 1` 只在「每月 1 号且是周一」的 8:00 触发。

约定：

- 插件只依赖 `ctx`，不要直接读取核心内部文件或其他插件目录；
- 同一键需要并发的读改写（计数、缓存合并等）时用 `ctx.storage.update(key, (old) => next, fallback)`，不要自己 `get` 后再 `set`；
- 命令名称不区分大小写，首尾空白会被清理；
- `ctx.web.route` 的 `:name` 参数会作为字符串传给 handler，URL 解码后也会做边界检查；
- 插件页获得与核心控制台相同的主题 CSS 变量，可直接使用；
- 页面里的链接、标题和文本字段都由核心做 HTML 转义后再输出。

## 事件

```js
ctx.on('message', async (message) => {
  if (String(message.text).includes('早上好')) {
    await ctx.reply(message, '早上好呀～');
  }
});
```

`message` 字段见 [ARCHITECTURE.md](ARCHITECTURE.md#消息模型)：群消息带 `role`（`owner` / `admin` / `member`）、`mentions`（被 @ 的成员 id 数组）、`replyTo`（引用消息 ID）和 `timestamp`（毫秒时间）。

`notice` 事件（需 `messages:read`）：

```js
{
  platform: 'qq', kind: 'notice',
  noticeType: 'group_increase', // 退群 group_decrease、管理变动 group_admin、禁言 group_ban、撤回 group_recall 等
  subType: 'approve',
  groupId: '群号', userId: '成员 QQ', operatorId: '操作者 QQ',
  messageId: '可选', duration: null, time: 1798880000000, raw: {}
}
```

群通知只转发白名单群的；监听 `notice` 不会自动回复，需自行判断。

## 示例：自定义页面

一个最小可用的页面与接口组合：

```js
ctx.web.route('GET', '/list', async () => ({ ok: true, items: [] }));
ctx.web.page({
  slug: 'index',
  title: '我的页面',
  nav: 'main',
  html: `<!doctype html>...`,
});
```

核心会在 `/api/plugins/<pluginId>/<route>` 和 `/p/<pluginId>/<slug>` 提供入口，并要求登录会话。未登录返回 401。

## 发布到插件市场

不想让用户手动拷 `plugins/` 目录时，可以把插件按 npm 包发布，控制台插件市场会搜索并一键安装：

1. 在插件目录补一个 `package.json`：

```json
{
  "name": "xiaoyu-bot-plugin-weather",
  "version": "0.1.0",
  "type": "module",
  "exports": { ".": "./index.mjs", "./plugin.json": "./plugin.json" },
  "files": ["index.mjs", "plugin.json", "lib", "assets", "README.md"],
  "keywords": ["xiaoyu-bot", "xiaoyu-bot-plugin", "plugin", "weather"],
  "dependencies": { "xiaoyu-bot-plugin-sdk": "^0.1.0" }
}
```

2. `name` 必须以 `xiaoyu-bot-plugin-` 开头且与已安装插件不冲突；`version` 与 `plugin.json` 保持一致；`keywords` 必须包含 `xiaoyu-bot-plugin`（市场按这个关键词搜索）；`dependencies` 只依赖 `xiaoyu-bot-plugin-sdk`（市场暂不自动安装其他依赖，带额外依赖的包会被拒绝）；`files` 只带运行所需文件（入口、`plugin.json`、`lib/`、`assets/` 与 README）。
3. 插件入口、`plugin.json` 的 `id` 与 `version` 要和包信息一致；`plugin.json` 可加可选字段 `category`，取值为 `游戏助手` / `资讯推送` / `聊天娱乐` / `实用工具` / `其他`；不写时市场按 ID、关键词、名称与描述推断。`package.json` 写 `repository`（或从 npm 元数据读取）会在市场卡片上显示「源码仓库」链接；`xiaoyubot.menu` 为内置保留 id，不能通过市场安装。
4. `npm publish --access public` 发布。用户打开控制台「插件」页即可在对应分类看到并安装；安装前会展示作者、许可证、主页与权限清单并二次确认。
5. 安装后的插件位于 `<数据目录>/plugin-market/plugins/<包名>/`，SDK 通过 `<数据目录>/plugin-market/node_modules/xiaoyu-bot-plugin-sdk` 软链解析。市场只能更新 / 卸载从这里安装的插件；内置插件和 `plugins/` 本地插件不参与市场更新。
6. 也可以不发布 npm，直接把打包好的插件（zip 或 tar.gz，顶层含 `package.json` 和 `plugin.json`）上传到 GitHub Release，再到 [插件市场索引仓库](https://github.com/little-yuxi/xiaoyu-bot-plugin-market) 的 `community.json` 提交 PR 登记包名、下载直链、`sha256`、版本与分类。索引收录的 GitHub 条目由市场直接下载校验安装，卡片标「来自社区」；官方插件在 `official.json` 里标「官方」，不代表经过人工审核。安装包要求与 npm 相同（`package.json` 名称以 `xiaoyu-bot-plugin-` 开头、`keywords` 含 `xiaoyu-bot-plugin`、依赖只允许 `xiaoyu-bot-plugin-sdk`、入口文件存在），压缩包内文件和大小有上限（5000 个文件 / 解压 80 MB）。更多说明见索引仓库的 README；控制台索引相关字段见 [CONSOLE_API.md](CONSOLE_API.md)。

## 测试清单

1. manifest 的权限最小化；
2. 用 `node scripts/create-plugin.mjs ../my-plugin` 生成模板并运行 `node --test test/plugin.test.mjs`；各官方插件都在自己的仓库里用 `npm test` 运行；
3. 补一个禁用/启用测试，确认停用后命令不再响应；
4. 涉及文件读写的路径都通过 `ctx.storage` / `ctx.assetDir()`，不要硬编码 `/root` 等个人路径。

AI 接入示例：`examples/community.ai-chat` 用 `ctx.config` 读取 `baseUrl` / `model`，通过 `ctx.fetch` 请求任何 OpenAI 兼容接口；密钥只放环境变量。更多说明见 [INTEGRATIONS.md](INTEGRATIONS.md)。
