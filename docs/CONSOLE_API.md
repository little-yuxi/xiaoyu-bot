# 控制台 API（0.8.0 起；0.9.0 增补插件市场索引）

控制台前端以后会拆成独立仓库。为了避免前端升级拖着本体一起发，所有「前端会依赖的」能力都收拢到这一层 JSON / SSE 接口里；`docs/CONSOLE_API.md` 就是前端与本体之间的稳定契约。

## 兼容约定

- 路径都在 `/api/...` 下，除 `POST /api/login`、`POST /api/setup` 和 `GET /healthz` 外，都需要管理员会话 Cookie。
- 所有响应是 JSON（SSE 与备份下载除外）；失败统一返回 `{ "ok": false, "error": "说明" }`，并使用对应的 HTTP 状态码（400 参数错误 / 401 未登录 / 403 来源不合法 / 404 不存在 / 409 状态冲突 / 413 体积超限 / 502 上游失败）。
- 0.8.0 只**新增**接口和字段，不删除、不改名旧接口；旧控制台的调用方式继续有效。
- 前端启动时先请求 `GET /api/meta`，用 `capabilities` 判断当前本体支持哪些能力；不要靠版本号字符串比较。
- 会改状态的请求建议带 `Origin`（同源）头；`POST /api/jobs/:id/trigger`、`POST /api/plugins/:id/config`、`POST /api/backups/*` 会校验同源。

## 登录与会话

`POST /api/login`，请求体 `{ "token": "管理员口令" }`，成功返回 `Set-Cookie`；后续请求带该 Cookie。

## 元信息

### `GET /api/meta`

```json
{
  "ok": true,
  "name": "xiaoyu-bot",
  "version": "0.9.1",
  "consoleApi": 1,
  "capabilities": {
    "sseEvents": true,
    "tasks": true,
    "marketAsync": true,
    "marketProgress": true,
    "marketMetadata": true,
    "marketIndex": true,
    "marketTiers": true,
    "marketGithub": true,
    "pluginConfig": true,
    "jobsList": true,
    "jobsTrigger": true,
    "systemInfo": true,
    "backupRestore": true,
    "backupDownload": true,
    "supervisorRestart": true,
    "consoleAccess": true
  },
  "endpoints": {
    "events": "/api/events",
    "tasks": "/api/tasks",
    "market": "/api/market",
    "jobs": "/api/jobs",
    "system": "/api/system",
    "backups": "/api/backups",
    "consoleAccess": "/api/console/access"
  }
}
```

`consoleApi` 是控制台 API 的大版本号（目前只有 `1`）；`supervisorRestart` 表示恢复备份后能否自动通知看护进程重启（在 DSH 托管或直接运行 `node` 时为 `false`，此时需要手动重启）。

## 控制台监听与手机访问

### `GET /api/console/access`

返回当前实际监听的地址与局域网地址，供「下载 App」弹窗里的手机访问开关和二维码使用。

```json
{
  "ok": true,
  "host": "127.0.0.1",
  "port": 8730,
  "mobileAccess": false,
  "canToggle": true,
  "lockedBy": null,
  "lanUrls": ["http://192.168.1.128:8730/console/"],
  "interfaces": [{ "name": "以太网", "address": "192.168.1.128", "url": "http://192.168.1.128:8730/console/" }]
}
```

- `mobileAccess`：监听地址不是本机回环（`localhost` / `127.*` / `::1`）时为 `true`。
- `host`：当前实际绑定的地址（重绑定过程中新监听尚未建立时，返回配置里的目标地址，但这时请求本身连不上）。
- `canToggle` / `lockedBy`：如果用启动参数 `host` 或环境变量 `XIAOYU_BOT_HOST`（以及旧名）固定了监听地址，`canToggle` 为 `false`，`lockedBy` 为 `"option"` 或 `"env"`。
- `lanUrls`：服务器网卡上的非内部 IPv4 地址，按 `192.168.*`、`10.*`、`172.16-31.*` 排序；没有可用网卡时为空数组。

### `POST /api/console/access`

请求体 `{ "enabled": true | false }`。`true` 把监听地址改成 `0.0.0.0`（同一 Wi-Fi 下的手机可访问），`false` 改回 `127.0.0.1`。

```json
{ "ok": true, "host": "127.0.0.1", "port": 8730, "mobileAccess": false, "canToggle": true, "lockedBy": null, "lanUrls": ["http://192.168.1.128:8730/console/"], "interfaces": [], "previousHost": "127.0.0.1", "targetHost": "0.0.0.0", "rebinding": true }
```

- 响应里的 `host` / `mobileAccess` 仍是旧监听的状态，`targetHost` 是要切过去的地址。返回后服务器会在约 30ms 后关闭旧监听并绑定新地址；切换期间连接可能中断，客户端应轮询 `GET /api/console/access` 直到 `host` 变成 `targetHost`。端口保持不变，本机用 `127.0.0.1` 仍然能访问。
- 新地址保存到配置文件的 `server.host`；绑定失败会自动改回原 `server.host` 并恢复原监听，日志会记录错误。
- 错误：`400`（`enabled` 不是布尔值）、`403`（跨站请求，`Origin` 与当前 Host 不一致）、`409`（监听地址被启动参数或环境变量固定）、`500`（保存配置失败）。
- DSH 插件托管时，未显式配置 `host` 就不再强制传入 `XIAOYU_BOT_HOST`，所以这里的开关在重启后仍然有效；显式配置了插件 `host` 或环境变量时仍然以它们为准。

手机在外网访问时，把公网地址 / 反向代理 / 隧道地址填进弹窗的「公网 / 反向代理地址」输入框即可用该地址出二维码；该地址只保存在浏览器本地（`localStorage`），不会上传到服务器。

## 日志（0.10.0+）

### `GET /api/logs?since=0&level=debug&source=all&limit=200`

返回最近 500 条内存日志（启动时从 `<数据目录>/logs/` 读回最近 500 条），2 秒轮询增量拉取；同时每次记录都按天追加到本地日志文件，只保留最近 7 天。

```json
{
  "ok": true,
  "entries": [
    { "seq": 12, "time": "2027-01-01T10:00:00.000Z", "level": "info", "source": "message", "sourceName": "", "message": "[message] 私聊 · QQ 1001：~指令" }
  ],
  "lastSeq": 12,
  "total": 12,
  "capacity": 500,
  "retentionDays": 7
}
```

- `source`：`bot`（小鱼本体）、`napcat`（NapCat 输出，来自 `[napcat]` 前缀）、`plugin`（插件，来自 `[plugin:<id>]` 前缀，`sourceName` 为插件 id）、`message`（消息与指令摘要，来自 `[message]` 前缀）。不传或传未知值等于不筛选。
- `level`：`debug` / `info` / `warn` / `error`，返回该级别及以上；传未知值等于不筛选。
- 消息摘要只记录私聊 / 群号和 QQ 号、文本前 80 字；指令摘要记录命中本体或插件、回复成功 / 失败、回复条数与耗时。密码、验证码、Cookie、token 不应写入日志。
- 日志文件位于 `<数据目录>/logs/YYYY-MM-DD.jsonl`，每行一个 JSON 对象；重启后按天读取最近 500 条恢复展示。`POST /api/backups/create` 备份数据目录时会包含 `logs/`。

## 状态与系统信息

### `GET /api/state`

原有控制台首页状态接口保持不变：包含 `version`、`brand`、`auth`、`theme`、`command`、`features`、`update`、`access`、`adapter`、`connection`、`health`、`stats`、`plugins`、`commands`、`pages`、`assetPacks`、`cardArt` 等。

### `GET /api/system?refresh=1`

系统运行信息，供「系统状态」类界面使用。首次统计目录体积可能较慢，之后缓存 15 秒；只有 `refresh=1` 才强制重算。

```json
{
  "ok": true,
  "generatedAt": "2027-01-01T02:00:00.000Z",
  "app": { "name": "xiaoyu-bot", "version": "0.8.0", "startedAt": "…", "uptimeSec": 120, "pid": 1234, "node": "v22.14.0", "platform": "linux", "arch": "x64", "cwd": "/opt/xiaoyu-bot" },
  "system": { "platform": "linux", "arch": "x64", "type": "Linux", "release": "…", "hostname": "…", "cpuModel": "…", "cpuCount": 4, "loadAverage": [0.1, 0.2, 0.3], "uptimeSec": 3600, "totalMemBytes": 0, "freeMemBytes": 0 },
  "memory": { "rssBytes": 0, "heapTotalBytes": 0, "heapUsedBytes": 0, "externalBytes": 0 },
  "directories": {
    "dataDir": "/…/data",
    "configPath": "/…/config.json",
    "pluginsDir": "/…/plugins",
    "marketDir": "/…/plugin-market",
    "backupsDir": "/…/backups",
    "data": { "files": 0, "bytes": 0, "truncated": false },
    "backups": { "files": 0, "bytes": 0, "truncated": false }
  },
  "disk": { "path": "/…", "totalBytes": 0, "freeBytes": 0, "usedBytes": 0 },
  "plugins": { "total": 4, "enabled": 4 },
  "commands": 70,
  "jobs": 5,
  "tasks": 0,
  "events": 1,
  "update": { "…": "同 /api/update" }
}
```

`directories` 里有服务器路径和主机名，属于管理员可见信息，不要公开到公网页面。

## 后台任务与进度

耗时操作统一走任务队列，避免 HTTP 请求卡住或重复点击造成并发覆盖。

### `GET /api/tasks?limit=50`

```json
{ "ok": true, "tasks": [ { "id": "t-…", "type": "market-install", "title": "安装插件 xiaoyu-bot-plugin-demo", "queue": "maintenance", "status": "running", "percent": 40, "message": "下载插件包…", "createdAt": "…", "startedAt": "…", "finishedAt": null, "durationMs": null, "error": null, "result": null } ], "total": 1 }
```

- `status`：`queued` → `running` → `done` 或 `error`。
- 队列 `maintenance` 串行执行：备份、恢复、插件安装 / 更新 / 卸载不会互相踩数据。
- 任务完成后 `result` 保留结果（例如备份文件名、卸载掉的插件 id）。

### `GET /api/tasks/:id`

返回 `{ "ok": true, "task": { … } }`；不存在返回 404。

### 自动转后台的市场接口

`POST /api/market/install`、`/api/market/update`、`/api/market/uninstall` 在请求体加 `"async": true` 时，直接返回：

```json
{ "ok": true, "task": { "id": "t-…", "type": "market-update", "status": "queued", … } }
```

HTTP 状态码为 `202`。不加 `async` 时保持 0.7.3 的同步行为和返回格式；安装仍是两段式（第一次返回 `needsConfirm` 与 `plan`，确认时传 `confirm: true`）。

## 插件市场元数据

`GET /api/market?refresh=1` 返回 `{ ok, categories, plugins, registry, registryError, refreshAt, indexError, indexUpdatedAt, indexSource }`。每个插件新增以下可选字段（服务不可用时可能是 `0` 或空字符串）：

| 字段 | 说明 |
| --- | --- |
| `downloads` | 最近 30 天下载量（来自 npm 搜索接口） |
| `downloadsWeekly` | 最近 7 天下载量 |
| `publishedAt` | 最新版本发布时间（ISO 字符串） |
| `updatedAt` | 包最近修改时间（ISO 字符串） |
| `size` | 解包后体积（字节，来自 npm 元数据 `dist.unpackedSize`） |
| `fileCount` | 文件数量（来自 npm 元数据 `dist.fileCount`） |
| `tier` | `official`（官方索引）或 `community`（社区索引 / npm 关键词搜索）；界面显示「官方」/「来自社区」 |
| `marketSource` | `npm` 或 `github`（GitHub Release 直装） |

已安装插件的 `version` 与 `latestVersion` 对比可判断是否有更新（`updateAvailable`）。

### 插件市场索引（0.9.0+）

市场会同时读取插件索引与 npm 搜索：

- 索引默认地址是索引仓库 `little-yuxi/xiaoyu-bot-plugin-market` 的 jsDelivr 与 raw GitHub `index.json`，可用 `XIAOYU_PLUGIN_MARKET_INDEX`（或 `XIAOYU_BOT_PLUGIN_MARKET_INDEX`）覆盖，多个用英文逗号分隔；第一个成功的地址生效。`indexSource` 为实际使用的地址，`indexUpdatedAt` 为索引里的更新时间；全部失败时 `indexError` 给出原因，市场仍会展示 npm 搜索结果。
- 索引条目 `source: "npm"` 会与 npm 搜索结果按包名合并去重（索引里的 `tier`、`category` 等展示字段优先）；`source: "github"` 的条目带 `release`（`version` / `url` / `sha256` / `format` 为 `zip` 或 `tar.gz` / 可选 `size`、`publishedAt`），安装 / 更新时直接下载 Release 压缩包并校验 `sha256`。
- `POST /api/market/install` 第一段返回的 `plan` 以及安装 / 更新后的 `plugin` 会带 `source`（`npm` / `github`）、`tier`、`marketSource` 字段；`POST /api/market/update` 对 GitHub 条目同样可用。
- 除上述接口行为外，索引仅影响 `GET /api/market` 的列表字段，不影响安装接口的请求格式与两段确认流程。

## 插件配置（configDefaults）

插件在 `plugin.json` 的 `configDefaults` 里声明可配置项后，控制台可以读写它们，而不用把配置塞进本体 `config.json` 手动改。

### `GET /api/plugins/:id/config`

```json
{ "ok": true, "id": "custom.demo", "config": { "welcome": "你好", "count": 3 }, "defaults": { "welcome": "hello", "count": 3 } }
```

`config` 是「默认值 + 已保存值」合并后的生效配置。插件不存在返回 404。

### `POST /api/plugins/:id/config`

请求体：`{ "config": { "welcome": "你好" }, "reload": true }`（只提交想改的键即可，`reload` 默认 `true`）。

- 只能设置 `configDefaults` 声明过的键；未知键返回 400。
- 值类型必须和默认值一致（数组 / 对象 / 字符串 / 布尔 / 有限数字）；`null` 仅在默认值为 `null` 时允许。
- 改回默认值的键会从 `config.json` 中清掉，保持配置文件干净。
- 写入失败会回滚内存配置。
- 保存后默认重载启用中的插件，返回 `{ "ok": true, "id": "…", "config": { … }, "reloaded": true }`；传 `"reload": false` 可只保存不重载。

## 定时任务

### `GET /api/jobs`

```json
{ "ok": true, "jobs": [ { "id": "xiaoyubot.hotnews:daily-push", "pluginId": "xiaoyubot.hotnews", "cron": "0 9 * * *", "intervalMs": null, "running": false, "lastRunAt": "2027-01-01T01:00:00.000Z", "lastFinishedAt": "…", "lastDurationMs": 320, "lastError": "", "lastTrigger": "schedule", "nextRunAt": "2027-01-02T01:00:00.000Z", "runCount": 5 } ] }
```

`lastTrigger` 为 `schedule`（定时触发）或 `manual`（手动触发）；`nextRunAt` 在定时任务下一次执行前更新。

### `POST /api/jobs/:id/trigger`

立即执行一次某个定时任务（例如「现在推送一次热搜」）。成功返回 `202` 和 `{ "ok": true, "job": { … } }`；任务不存在返回 404，正在执行返回 409，需要同源。

## 备份与恢复

备份是一个 `tar.gz`，包含：

- 数据目录（`admin-token`、登录会话 `sessions.json`、`plugins/`、`assets/`、`card-art/`、`asset-packs.json`、插件市场已装插件等）；
- 若配置不在数据目录内，则额外附带一份顶层 `config.json`；
- 不包含 `backups/` 自身、`plugin-market/node_modules/` 与 `plugin-market/tmp/`（可重建的依赖缓存 / 临时目录）；
- 默认包含 `game-assets/`（游戏素材包，可能有几个 GB）；传 `includeGameAssets: false` 可跳过，备份会小很多。

> 备份里有登录会话、管理员口令文件和配置，任何拿到备份文件的人都能接管实例。备份接口只在管理员会话下可用；不要把备份下载链接或文件发给别人。

### `GET /api/backups`

```json
{ "ok": true, "backups": [ { "name": "xiaoyu-bot-backup-20270101T020000Z-ab12.tar.gz", "size": 123456, "mtime": "2027-01-01T02:00:00.000Z" } ], "limits": { "maxUploadBytes": 2147483648 }, "autoRestart": false }
```

按修改时间倒序；只列出符合 `*.tar.gz` 文件名的文件。

### `POST /api/backups/create`

请求体可选：`{ "includeGameAssets": true }`。返回 `202` 和 `{ "ok": true, "task": { … } }`；任务结果是 `{ name, size, createdAt, includes, stats, manifest }`。更新任务进行中返回 409。

### `GET /api/backups/download?name=<文件名>`

以 `application/gzip` 附件下载备份；文件名不合法或不存在时返回 JSON 错误（400 / 404）。

### `POST /api/backups/restore`

两种用法：

1. 恢复已有备份：`Content-Type: application/json`，请求体 `{ "name": "xiaoyu-bot-backup-….tar.gz" }`；
2. 上传并恢复：把 `.tar.gz` 原始字节约 2GB 以内直接作为请求体（流式写入磁盘，不占内存）。

返回 `202` 和 `{ "ok": true, "task": { … } }`。恢复会校验备份格式、大小与文件数量上限，先在临时目录解压检查，再替换数据目录；失败会回滚旧数据。恢复结果里的 `restart` 形如：

```json
{ "required": true, "requested": true, "hint": "已通知看护进程重启，稍候会自动恢复服务。" }
```

恢复完成后：

- 看护模式（`xiaoyu-bot supervise`）下会自动通知看护进程重启；
- DSH 插件模式或直接运行时 `requested` 为 `false`，需要手动重启（DSH 插件页里关闭再打开插件即可）；
- 上传的临时备份恢复后会被删除；通过 `/api/backups/create` 创建的备份仍留在 `backups/`。

## SSE 实时事件

### `GET /api/events`

`text/event-stream`，登录后可用。连接建立后收到：

```
event: ready
data: {"ok":true,"version":"0.8.0","time":"2027-01-01T02:00:00.000Z"}
```

之后推送：

| 事件 | 数据 |
| --- | --- |
| `task` | 任务快照（与 `/api/tasks/:id` 的 `task` 相同），任务进度变化时触发 |
| `log` | 一条日志（结构同 `/api/logs` 的条目） |
| `job` | `{ "type": "register" \| "unregister" \| "start" \| "finish", "job": { … } }` |

每 25 秒发送 `: ping` 心跳；客户端断开后服务端会自动清理。最多同时 64 个连接，超出返回 503。

## 其它既有接口（0.7.3 起，保持不变）

为了前端拆分时对照，下面列出当前 JSON 接口清单；字段详情以 0.7.3 控制台代码为准：

- 登录 / 设置：`POST /api/setup`、`POST /api/login`、`POST /api/logout`、`GET /api/state`、`POST /api/settings`、`POST /api/admin-token`
- 日志与模拟：`GET /api/logs`（0.10.0 起支持 `source`，条目含 `source` / `sourceName`，并落盘 7 天）、`POST /api/dev/mock-message`
- 插件：`GET /api/plugins`、`POST /api/plugins/:id/toggle`、`GET/POST /api/plugins/:id/config`、`GET /api/pages`
- 插件页面：`GET /p/:pluginId/:slug`（HTML，插件自己提供）
- 插件自定义接口：`/api/plugins/:pluginId/*`（由插件路由处理，权限与格式见 `docs/PLUGIN_API.md`）
- 市场：`GET /api/market`、`POST /api/market/install`、`POST /api/market/update`、`POST /api/market/uninstall`
- 卡片背景：`GET /api/card-art`、`POST /api/card-art/config`、`POST /api/card-art/upload`、`POST /api/card-art/remove`、`POST /api/card-art/restore`、`GET /api/card-art/image/:id`
- 素材包：`GET /api/asset-packs`、`POST /api/asset-packs/:id/install`、`POST /api/asset-packs/:id/remove`
- QQ 接入：`POST /api/adapter/test`、`POST /api/adapter/config`、`GET /api/napcat/status`、`POST /api/napcat/install`、`POST /api/napcat/start`、`POST /api/napcat/stop`、`POST /api/napcat/refresh-qr`
- 更新：`GET /api/update`、`GET /api/update/job`、`POST /api/update/apply`、`POST /api/update/rollback`
- 0.8.0 新增：`GET /api/meta`、`GET /api/events`、`GET /api/system`、`GET /api/tasks`、`GET /api/tasks/:id`、`GET /api/jobs`、`POST /api/jobs/:id/trigger`、`GET /api/backups`、`POST /api/backups/create`、`GET /api/backups/download`、`POST /api/backups/restore`
- 0.9.1 新增：`GET/POST /api/console/access`（控制台手机访问开关与局域网地址）

## 前端拆分时的注意点

- 不要再从 `console.html` 里抓 DOM 或依赖具体 CSS class；只依赖 `/api/*`、`/p/:plugin/:slug` 和 `/api/plugins/:id/*`。
- 控制台壳（登录、导航、主题、页面容器）可以独立发布；插件设置页目前仍由插件通过 `ctx.web.page` 提供 HTML，要彻底独立需要再定页面承载方式（本轮未动）。
- 恢复备份 / 更新本体后的重启能力取决于宿主：看护模式能自动重启，DSH 模式和直接 `node` 模式需要宿主或用户手动重启。
