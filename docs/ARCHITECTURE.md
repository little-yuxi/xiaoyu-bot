# 小鱼机器人架构

## 目标

小鱼机器人把「QQ 机器人」拆成可以独立替换的部分，避免所有业务直接绑死某一个协议端、聊天框架或 AI 服务：

```
入口适配器（Mock / OneBot 11） ──► 事件总线 ──► 插件（命令 / 事件 / 定时任务）
                                             │
浏览器 / 控制台 HTTP ──► API + 认证 + 插件页面/路由 ──► 插件上下文 ctx
                                             │
                        存储（plugin-data / assets） · 渲染 · 定时器 · 更新器
```

## 边界

| 层 | 位置 | 职责 | 不负责 |
|---|---|---|---|
| core | `src/config.mjs`、`src/storage.mjs`、`src/scheduler.mjs`、`src/plugin-host.mjs`、`src/app.mjs` | 配置、权限、事件分发、命令路由、调度、存储、控制台 API | 某个具体 QQ 协议实现、具体业务功能 |
| adapter | `src/adapters/*` | 把协议消息转为统一的 `Message`，发送文本/图片 | 注册指令、访问业务存储 |
| plugin | `plugins/*`（本地开发）与 `package.json` 里 `xiaoyu-bot-plugin-*` 官方插件包 | 提供群功能：指令、事件监听、页面、路由、定时任务、素材 | 直接访问其他插件目录、绕过权限 |
| console | `src/web/*`、`src/app.mjs` | 控制台页面、认证、配置与插件管理 | 绕过核心 API 直接写文件 |
| update / supervisor | `src/update.mjs`、`src/update-service.mjs`、`src/supervisor.mjs` | 清单校验、sha256、原子版本切换、回滚、更新任务状态、看护进程重启与健康检查 | 替用户选择更新源、绕过进程管理器 |

## 消息模型

统一消息的最小字段：

```js
{
  platform: 'qq' | 'mock',
  kind: 'message',
  userId: 'QQ号字符串',
  groupId: '群号或 null',
  chatId: 'onebot:group:123 / onebot:private:456 / mock:...',
  messageId: '消息 ID',
  nickname: '群名片或昵称',
  role: 'owner / admin / member / 空',
  text: '文本',
  mentions: ['被 @ 的成员 id'],
  replyTo: '引用消息 ID 或 null',
  timestamp: 1798880000000,
  mentionedSelf: true | false,
  raw: {}
}
```

- Mock 适配器只在 `adapter.type === 'mock'` 且需要演练时启用，不连接真实 QQ。
- OneBot 11 适配器把 `message` 事件的 `text`/`at`/`image`/`reply` 段归一化，并以 `platform: 'qq'` 的 `chatId` 发回消息；群通知归一化为 `notice` 事件（`noticeType`、`groupId`、`userId`、`operatorId` 等），只转发白名单群。
- 访问控制优先于一切插件：主人 QQ 私聊自动放行，普通私聊按白名单与 `allowPrivate`，群消息按 `allowedGroups` / `allowAll` 放行；默认配置不会让未知群触发指令。主人指令只在主人私聊里由核心处理，不进入插件；被关闭的指令和 `permission: "owner"` 指令会在插件分发前过滤。

## 插件生命周期

1. `scan()` 读取本地 `plugins/<dir>/plugin.json` 与 `package.json` 依赖里的 `xiaoyu-bot-plugin-*/plugin.json`，检查 `apiVersion`、`id`、权限字段；
2. `loadAll()` 对未禁用插件执行 `import()` 并调用 `setup(ctx)`；
3. 指令注册时检测冲突，所有名称归一后进入 `commands` 路由；
4. `setEnabled(id, false)` 注销该插件的命令、事件、路由、页面、定时任务，但保留数据和插件代码；
5. `unload(id)` 调用插件可选 `dispose()`，清理内存与路由；
6. 卸载插件目录后，下次扫描不再加载；插件数据与素材默认不动，由用户自行决定是否清理。

## 权限模型

manifest 的 `permissions` 是白名单：

| 权限 | 能力 |
|---|---|
| `messages:read` | 监听消息/通知事件、注册命令 |
| `messages:send` | `ctx.reply()` / `ctx.sendImage()` 回复 |
| `group:manage` | `ctx.group` 撤消息、禁言解禁、踢人、查群成员、发群消息（发送还需 `messages:send`） |
| `web:page` | 注册插件页面 |
| `web:api` | 注册插件 JSON API 路由 |
| `scheduler:job` | `ctx.job()` 注册定时任务 |
| `storage:own` | 读写自己的插件配置存储 `ctx.storage` |
| `assets:read` | 使用自己的素材目录 `ctx.assetDir()` |
| `assets:write` | 向素材目录写入文件 |
| `network:http` | `ctx.fetch()` 发起网络请求 |

未声明的权限会在加载时或调用时抛错。核心不会把插件返回的图片 URL 直接交给 `<img src>`，而是转成受控的图片消息；插件路由的返回值会做 HTML/编码检查。

## 调度器

`Scheduler.register({ id, cron | intervalMs, handler, runOnStart })` 支持 5 段 cron 或毫秒间隔：

- cron 同步计算下一个触发时间，定时器 `unref()` 不阻塞进程退出；
- 同一任务上一次尚未结束时跳过本轮，避免重入；
- 回调异常只记录日志，不会杀掉进程；
- 不依赖 DSH、AI 或系统 cron；部署时由进程直接运行。

## 更新机制

1. `make-release.mjs` 打包 `dist/xiaoyu-bot-x.y.z.tar.gz` 并生成 `update.json`（版本、url、sha256、大小、频道、说明、最低版本）；
2. `update check` 读取清单，比较当前版本，必要时拒绝低于 `minVersion` 的升级；
3. `update apply` 下载到临时文件、校验 sha256、解压并核验 `package.json` 版本，再以 `current.tmp -> releases/x.y.z` 原子切换软链接；旧 `current` 变为 `previous`；
4. `update rollback` 交换 `current` 与 `previous`；
5. 直接运行（`node src/cli.mjs start`）时，更新完成后需要手动重启进程；一键安装的受管目录由 `src/supervisor.mjs` 启动当前版本。控制台发起的更新（`src/update-service.mjs`）先把任务写入 `<数据目录>/update-job.json`，再让看护进程切换并重启，使用本机 `/healthz` 确认新版本可服务；失败会自动切回上一版；
6. 清单、校验、解压、切换或健康检查失败都会保留/恢复当前可运行版本。

## 已知边界与后续重构

- OneBot 适配器支持正向 WebSocket 收发、群通知和常用群管理动作，暂不支持合并转发与加群申请审批；
- 插件权限是进程内信任模型，不是安全沙箱：第三方插件可执行任意 Node 代码，安装前应审阅代码；
- 控制台只在本地/反代后监听，生产部署必须用 HTTPS + 强口令 + 防火墙；
- 发布与迭代按 [CHECKLIST.md](CHECKLIST.md) 持续检查个人数据、许可证、CI 和外部贡献流程。
