# 配置与环境变量

小鱼机器人运行时是纯 Node.js（ESM），**没有数据库、没有构建步骤**。从源码运行时，默认 mock / OneBot 模式不需要 npm 运行时依赖；使用官方机器人适配器时需 `npm install --omit=dev --no-package-lock` 安装 `@tencent-connect/qqbot-nodejs`（已列为 optionalDependencies）；发布包和 VPS 一键安装已自带运行依赖。所有配置来自 JSON 文件和环境变量。

> 0.3.0 更名为小鱼机器人后环境变量使用 `XIAOYU_BOT_*` 前缀。已有部署继续兼容旧 `MIYOUCABIN_*` 与更早的 `YUCABIN_*` 变量（`CONFIG` / `DATA_DIR` / `DATA` / `HOST` / `PORT` / `ADMIN_TOKEN` / `UPDATE_URL` / `ADAPTER` / `INSTALL_DIR`）；三者同时存在时 `XIAOYU_BOT_*` 优先。建议升级时把 `.env` 或 compose 文件里的旧前缀改成新前缀。

## 1. 配置加载顺序

优先级从低到高：

1. 代码内置默认值（`src/config.mjs` 的 `DEFAULTS`）
2. JSON 配置文件：默认是项目根目录 `config.json`，可用 `XIAOYU_BOT_CONFIG` 指向其他路径；仓库自带模板 `config.example.json`，需要改配置时先复制成 `config.json`，文件不存在就用默认值
3. 环境变量：`XIAOYU_BOT_HOST`、`XIAOYU_BOT_PORT`、`XIAOYU_BOT_ADMIN_TOKEN`、`XIAOYU_BOT_UPDATE_URL`、`XIAOYU_BOT_ADAPTER`
4. 项目根目录 `.env`：由 `node src/cli.mjs ...`（含 `npm start`）启动时自动读入；**系统环境里已有的同名变量优先**，不会被 `.env` 覆盖

`config.example.json` 是完整示例。JSON 解析失败时启动会直接报错并指出文件路径，不要带着坏配置反复重启。

### 控制台保存行为

- 控制台「自定义」保存品牌、主题、指令前缀等，插件开关保存 `plugins.disabled`；写回的是 `XIAOYU_BOT_CONFIG` 指向的文件（默认 `config.json`）。
- `server.adminToken` **不会**写回配置 JSON；生效口令按「启动参数（测试）> 数据目录 `admin-token` > `XIAOYU_BOT_ADMIN_TOKEN`（兼容旧 `YUCABIN_ADMIN_TOKEN`）> 配置文件」确定；以上都没有时不会自动生成随机口令，第一次打开控制台会要求设置管理员口令（8–256 位）。控制台「自定义 → 管理员口令」可修改口令，写入 `<数据目录>/admin-token`（0600）并立即生效，其他登录会话失效；想改回由环境变量接管，删除该文件后重启。
- 控制台「QQ 接入」页会更新 `adapter.type` / `adapter.wsUrl` / `adapter.accessToken` 与 `access` 白名单并写回 `config.json`（文件权限 0600），切换立即生效；token 留空表示保持已有值，要清空需勾选「清除已保存的访问 token」。其他页面的保存会保留磁盘上已有的 token，不会覆盖或清空它；不要把真实 token 提交到公开仓库。
- 保存会把当前生效配置（管理员令牌除外）写回文件；建议长期不变的放 `config.json`，机器相关差异放 `.env` / 系统环境变量。

## 2. 环境变量

| 变量 | 适用 | 默认/说明 |
|---|---|---|
| `XIAOYU_BOT_HOST` | 主进程（`start`/`dev`） | 未设置（默认读配置里的 `server.host`，首次为 `127.0.0.1`）；设成 `0.0.0.0` 对外提供服务，设置后控制台里的「开启手机访问」开关会被锁定为不可切换 |
| `XIAOYU_BOT_PORT` | 主进程 | `8730`；`0` 表示随机空闲端口（测试用） |
| `XIAOYU_BOT_ADMIN_TOKEN` | 主进程 | 初始控制台口令；仅当数据目录没有 `admin-token` 文件时生效。控制台改口令会写 `admin-token`（0600），此后文件优先；两者都没有时，第一次打开控制台会要求设置口令，不再自动生成随机口令 |
| `XIAOYU_BOT_HOME` | 一键安装、看护进程（`cli supervise`）、`cli update` | 受管安装目录（VPS 安装脚本设为 `/opt/xiaoyu-bot`）；`supervise` 从 `<home>/.env` 读取环境变量，默认 `<home>/config.json` 与 `<home>/data`，并把 `XIAOYU_BOT_HOME`/`XIAOYU_BOT_CONFIG`/`XIAOYU_BOT_DATA_DIR` 传给子进程。未设置时受管命令默认 `~/.xiaoyu-bot/app` |
| `XIAOYU_BOT_CONFIG` | 主进程、CLI | 基础配置文件路径；未设置时，受管布局默认 `<安装目录>/config.json`，直接运行默认 `<项目根>/config.json`，DSH 插件模式默认 `<数据目录>/config.json` |
| `XIAOYU_BOT_DATA_DIR` | 主进程 | 数据目录；未设置时，受管布局默认 `<安装目录>/data`，直接运行默认 `<项目根>/data`，DSH 插件模式默认 `$DSH_HOME/plugin-data/xiaoyu-bot`；包含 `admin-token`、`sessions.json`、`plugins/`、`assets/`、`plugin-market/`、`card-art/`、`game-assets/`、`logs/`、`asset-packs.json`、`update-job.json` 等 |
| `XIAOYU_BOT_DATA` | 主进程 | 上一行数据目录的旧别名；两者都设置时 `XIAOYU_BOT_DATA_DIR` 优先 |
| `XIAOYU_BOT_ADAPTER` | 主进程 | 覆盖 `adapter.type`：`mock`、`onebot` 或 `official` |
| `XIAOYU_PLUGIN_REGISTRY`（兼容 `XIAOYU_BOT_PLUGIN_REGISTRY`） | 主进程插件市场 | 优先使用的第三方插件 npm 源（单个 URL）；默认先查 `registry.npmjs.org`，失败或没有结果时回退 `registry.npmmirror.com` |
| `XIAOYU_PLUGIN_MARKET_INDEX`（兼容 `XIAOYU_BOT_PLUGIN_MARKET_INDEX`） | 主进程插件市场 | 覆盖插件市场索引地址，多个用英文逗号分隔（按顺序尝试，取第一个成功的）；不设置时读索引仓库 `little-yuxi/xiaoyu-bot-plugin-market` 的 jsDelivr / raw GitHub `index.json`，全部失败后仅展示 npm 搜索结果 |
| `XIAOYU_ASSETS_BASE_URL` | 主进程素材下载 | 素材包下载基址（自建镜像/内网分发，优先级最高）；省略时按 `scripts/assets-meta.json` 的 repo/tag 从多个镜像与 GitHub Release 下载 |
| `XIAOYU_ASSETS_MIRRORS` | 主进程素材下载 | 自定义镜像列表（空白或逗号分隔）：`{url}` 替换为原始 GitHub 地址、`{file}` 替换为文件名；以 `http(s)://` 开头的项会把原始地址接在后面；默认候选源为 `gh-proxy.com`、`ghproxy.net` 与直连 |
| `XIAOYU_ASSETS_MIRROR` | 主进程素材下载 | 设为 `off` 只用 GitHub 直连（默认 `on`：下载前测速选源，支持 Range 的包分片并发、断点续传、30 秒无新数据换源） |
| `XIAOYU_ASSETS_CACHE_DIR` | 米游小管家仓库的 `scripts/fetch-assets.mjs` | 可选全量下载脚本的缓存目录，默认 `~/.cache/xiaoyu-bot/assets` |
| `XIAOYU_CARD_ART` | 主进程 | 旧版兼容：未在控制台固定背景时按名称指定的内置卡片背景（如 `20261219-maid-gaming`）；控制台设置优先，未设时随机 |
| `XIAOYU_BOT_APP_ID` | 主进程 | 官方机器人 AppID（仅 `official` 使用；可被控制台页面保存的凭据覆盖） |
| `XIAOYU_BOT_APP_SECRET` | 主进程 | 官方机器人 AppSecret（仅 `official` 使用；可被控制台页面保存的凭据覆盖，均不会写进 config.json） |
| `XIAOYU_BOT_UPDATE_URL` | 主进程 | 覆盖 `update.manifestUrl`；控制台检查更新、托管模式下的一键更新，以及 `cli update` 命令都使用它 |
| `XIAOYU_BOT_INSTALL_DIR` | `cli update`、`cli supervise`（兼容） | 受管安装目录的旧名称；`XIAOYU_BOT_HOME` 未设置时兜底，默认 `~/.xiaoyu-bot/app`；`update` 命令也可传 `--dir` |
| `XIAOYU_BOT_MANIFEST_URL`、`XIAOYU_BOT_GITHUB_MIRROR`、`XIAOYU_BOT_NODE_VERSION`、`XIAOYU_BOT_NO_SERVICE` | `scripts/install-vps.sh` | 仅一键安装脚本使用：指定清单/下载镜像/Node.js 版本，或设为 `XIAOYU_BOT_NO_SERVICE=1` 时只安装文件不注册 systemd；详见 [DEPLOY.md](DEPLOY.md) |
| `XIAOYU_BOT_PUBLIC_PORT` | Docker Compose 示例 | 宿主机公开端口，默认 `80`（在 `deploy/.env` 或当前环境设置） |
| `XIAOYU_BOT_RELEASE_BASE_URL` | `scripts/make-release.mjs` | 发布包下载基址；也可传 `--base-url` |

`.env` 只使用简单的 `KEY=VALUE` 一行一项；`#` 开头为注释。不要把 `.env` 提交到 Git。

不同系统的写法：

```bash
# Linux / macOS / WSL / Git Bash
cp .env.example .env
export XIAOYU_BOT_PORT=8730
XIAOYU_BOT_ADMIN_TOKEN="change-me-random-long-token" node src/cli.mjs start
```

```powershell
# Windows PowerShell
Copy-Item .env.example .env
$env:XIAOYU_BOT_PORT = "8730"
$env:XIAOYU_BOT_ADMIN_TOKEN = "change-me-random-long-token"
node src\cli.mjs start
```

```bat
REM Windows CMD
copy .env.example .env
set XIAOYU_BOT_PORT=8730
set XIAOYU_BOT_ADMIN_TOKEN=change-me-random-long-token
node src\cli.mjs start
```

## 3. config.json 字段

| 字段 | 默认 | 说明 |
|---|---|---|
| `brand.name` / `englishName` / `tagline` / `footer` | 小鱼机器人 / XiaoyuBot / … | 品牌文本；控制台可改，会做长度裁剪 |
| `theme.accent` / `accentSoft` / `background` / `surface` / `text` / `muted` | 蓝色主题 | 十六进制颜色；非 `#rrggbb` 会被忽略并回退默认 |
| `theme.radius` | `16` | 卡片圆角像素，限制 8–32 |
| `theme.font` | 系统字体栈 | CSS 字体字符串，会过滤 `;{}<>` |
| `cardArt.mode` | `random` | 指令卡片背景：`random` 每次随机；`fixed` 固定使用 `cardArt.selectedId` |
| `cardArt.selectedId` | 空 | 固定背景 id：内置 `builtin:<name>`，自定义 `custom:<id>`；内置需未被停用或删除 |
| `cardArt.disabledBuiltin` | `[]` | 不参与随机的内置背景名称列表（每项最多 160 字符） |
| `server.host` / `server.port` | `127.0.0.1` / `8730` | 可由 `XIAOYU_BOT_HOST`/`XIAOYU_BOT_PORT` 覆盖；控制台「下载 App」弹窗的「开启手机访问」重启时仍生效；未设置环境变量和启动参数时可直接在弹窗里开关，所以一般用那个开关或 `GET/POST /api/console/access` 就行 |
| `server.adminToken` | 空 | 不推荐写进文件；用 `XIAOYU_BOT_ADMIN_TOKEN` 或 `data/admin-token` |
| `adapter.type` | `mock` | `mock` 用于演练；`onebot` 连接 OneBot 11 正向 WebSocket；`official` 接入腾讯 QQ 官方机器人（需先 npm install）；可在控制台「QQ 接入」页在线切换并立即生效 |
| `adapter.wsUrl` | 空 | `onebot` 时必填，如 `ws://127.0.0.1:3001` |
| `adapter.accessToken` | 空 | OneBot 的 access token；「QQ 接入」页可写/清除，其他页面保存保留磁盘已有值 |
| `adapter.appId` | 空 | 官方机器人 AppID；优先使用控制台页面保存的凭据，其次 `XIAOYU_BOT_APP_ID` 环境变量 / 本字段 |
| `adapter.appSecret` | 空 | 官方机器人 AppSecret；不会写入 `config.json`；优先读取 `<数据目录>/official-credentials.json`（页面保存），其次 `XIAOYU_BOT_APP_SECRET` 环境变量 |
| `adapter.markdownSupport` | `false` | 官方机器人是否发送 Markdown 消息（群聊/单聊需平台支持） |
| `access.allowAll` | `false` | 放开所有真实消息，仅测试/私用环境使用 |
| `access.allowPrivate` | `true` | 白名单用户私聊是否可用 |
| `access.allowedUsers` | `[]` | 允许私聊的用户 id：QQ 协议填 QQ 号，官方机器人填 32 位 openid |
| `access.allowedGroups` | `[]` | 允许响应的群 id：QQ 协议填群号，官方机器人填 32 位群 openid |
| `access.ownerUsers` | `[]` | 主人 id：QQ 协议填 QQ 号，官方机器人填 openid；主人私聊自动放行，并可使用 `~主人` / `~插件` / `~指令` 等主人指令 |
| `command.prefixes` | `["~","/","！","!"]` | 指令前缀，最多 3 字符，可在控制台改 |
| `command.disabled` | `[]` | 被主人关闭的指令名（小写）；不响应也不出现在公开菜单里，可用 `~指令 开启` 恢复 |
| `plugins.dir` | `plugins` | 插件目录，相对项目根或绝对路径 |
| `plugins.disabled` | 除 `xiaoyubot.menu` 外的官方插件 | 被停用的插件 id；默认只启用基础菜单，控制台「插件」页开关会写入这里；0.7.0 起官方插件从插件市场安装，装 / 卸游戏素材包不再自动切换 `xiaoyubot.miyou` 的启用状态 |
| `plugins.config` | `{}` | 按插件 id（或 `插件id.键`）保存的插件配置，插件用 `ctx.config` 读取 |
| `features.mockChat` | `true` | 仅 `mock` 适配器有用；控制台“演练聊天”依赖它（切到 `onebot` 后演练聊天会隐藏） |
| `update.manifestUrl` | `https://github.com/little-yuxi/xiaoyu-bot/releases/latest/download/update.json` | 更新清单 URL，默认指向最新 GitHub Release；可由 `XIAOYU_BOT_UPDATE_URL` 覆盖，也可留空关闭检查。控制台「软件更新」读取它检查版本；只有由看护进程托管（一键安装）时才能从页面一键更新/回滚，其他部署方式只显示检查结果并提示手动更新方式 |
| `update.channel` | `stable` | 清单声明的更新频道（展示/策略用） |

访问控制示例：

```json
{
  "adapter": { "type": "onebot", "wsUrl": "ws://127.0.0.1:3001", "accessToken": "" },
  "access": {
    "allowAll": false,
    "allowPrivate": true,
    "allowedUsers": ["你的QQ号"],
    "allowedGroups": ["你的群号"],
    "ownerUsers": ["主人的QQ号"]
  }
}
```

`mock` 消息始终允许便于本地演练；`onebot` / `official` 等真实平台默认拒绝未授权用户/群，必须显式配置白名单或 `allowAll`。`ownerUsers` 里的主人私聊自动放行（不受 `allowPrivate` 限制，也不必再写进 `allowedUsers`），群聊仍按 `allowedGroups` 判断；主人指令只在主人私聊里生效。官方机器人的 openid 为 32 位十六进制（大小写不敏感，保存为大写）；QQ 号与 openid 不能混用，白名单里要填对应平台实际收到的 id。`command.disabled` 一般不用手改，由主人私聊 `~指令 关闭 <指令名>` 自动写入；保留的主人指令本身不能被关闭。

### 如何获取官方机器人 AppID / AppSecret

1. 打开 QQ 开放平台 <https://q.qq.com/#/apps>，用 QQ 登录后点「创建机器人」，按页面提示创建；需要的话在平台里开通私聊 / 群聊能力（新机器人可能要先配置沙箱 / 测试名单）。
2. 进入这个机器人的「开发设置 / 开发管理」页，复制 AppID；点生成 / 重置 AppSecret 后立刻保存。AppSecret 通常只完整显示一次，丢了只能重新生成，不要截图或发给别人。
3. 在控制台「QQ 接入 → 腾讯官方机器人」填 AppID / AppSecret 并保存，也可以设置 `XIAOYU_BOT_APP_ID` / `XIAOYU_BOT_APP_SECRET` 环境变量作为初始值或回退（页面保存的凭据优先）。
4. 官方机器人的用户 / 群标识是 32 位 openid，不是 QQ 号或群号；白名单和主人列表要填对应平台实际收到的 id。

## 4. 数据目录

默认 `<项目根>/data`，或 `XIAOYU_BOT_DATA_DIR` 指定位置：

| 路径 | 内容 |
|---|---|
| `admin-token` | 管理员口令（0600）；可由控制台修改，存在时优先于环境变量 |
| `sessions.json` | 控制台登录会话（只保存会话 id 的 sha256，0600）；重启后保留登录，登出或改口令会让对应会话立即失效；删除文件会让所有会话失效 |
| `official-credentials.json` | 控制台「QQ 接入」页保存的官方机器人 AppID / AppSecret（0600）；优先于环境变量，接口和配置不回显 AppSecret |
| `plugins/<plugin-id>.json` | 插件的 `ctx.storage` 数据文件（旧版 `official.*` 文件会在首次读取时迁移到 `xiaoyubot.*`，旧文件改名 `.legacy` 保留） |
| `assets/<plugin-id>/` | 插件素材目录（`ctx.assetDir()`）；官方插件素材包解压到 `game-assets/<插件id>/`（资产分区仍用 `official.catalog/guide/miyoushe` 等旧键）；开发时素材位于米游小管家仓库 `assets/{miyoushe,calendar,catalog,guide}/`，旧版 `plugins/official.*/assets/` 仍兼容识别为已装底座 |
| `plugin-market/` | 插件市场安装的第三方插件（`plugins/<包名>/`）、`tmp/` 临时目录与 `node_modules/xiaoyu-bot-plugin-sdk` 软链；内置插件与本地 `plugins/` 插件不在此目录 |
| `card-art/` | 指令卡片自定义背景图片与 `index.json`（控制台「自定义 → 指令卡片背景」上传/删除；`deletedBuiltin` 记录已删除的内置背景，可在控制台恢复） |
| `game-assets/<plugin-id>/` | 按游戏下载的素材包解压目录（`common` 底座 + 各游戏包） |
| `asset-packs.json` | 素材包安装记录（哪些包已安装、安装时间） |
| `logs/YYYY-MM-DD.jsonl` | 按天保存的运行日志（JSONL，每行含 `time` / `level` / `source` / `sourceName` / `message`）；只保留最近 7 天，消息摘要最多 80 字，不记录口令、Cookie、token |
| `update-job.json` | 最近一次更新/回滚任务的状态、进度与结果（由看护进程和更新服务读写，用于进度恢复和防止重复触发） |
| `supervisor.json` | 看护进程最近记录的状态、当前版本与重启信息（受管模式使用） |

控制台登录会话持久化在 `sessions.json`，文件里只有哈希，不保存明文会话 id；重启服务后仍保持登录。移机/备份时连同 `config.json`、`.env` 和整个数据目录一起备份，但不要把备份上传到公开仓库。

### 游戏素材包

本体只内置并默认启用 `xiaoyubot.menu`；素材包分为公共底座 `common` 与 `gs`（原神）、`sr`（崩铁）、`zzz`（绝区零）、`xbgd`（星布谷地）。0.7.1 起 4 个游戏素材的入口收进「米游小管家」插件的设置页「游戏开关」标签（控制台插件卡片「设置」，或 `/p/xiaoyubot.miyou/settings`）：4 个游戏独立开关默认全部关闭，打开开关时弹窗确认并下载对应素材，下载完成自动开启；关闭开关只停用功能、不删除已下载素材；老用户已装素材包的游戏升级后自动开启。也可以用主人私聊 `~下载 原神` / `~卸载 原神`，`~游戏包` 查看清单。每个包下载后会校验大小与 sha256 再解压到 `<数据目录>/game-assets/`，安装记录写入 `<数据目录>/asset-packs.json`；尚无游戏包时会给出下载指引，米游小管家仓库的 `assets/{miyoushe,calendar,catalog,guide}/` 或旧版 `plugins/official.*/assets/` 存在时自动当底座已装。

## 5. 常见配置问题

- **改了端口访问不了**：确认 `XIAOYU_BOT_PORT` 没被占用，防火墙/安全组放行，反向代理指到同一端口。
- **管理员口令忘了**：查看 `<数据目录>/admin-token`；若文件不存在则看 `XIAOYU_BOT_ADMIN_TOKEN`，都没有时第一次打开控制台会要求重新设置口令（不再自动生成）。改完口令后旧环境变量不再生效，需删除 `admin-token` 才会重新采用环境变量。
- **控制台设置重启后丢失**：确认 `XIAOYU_BOT_CONFIG` 指向的路径可写；Docker 用命名卷 `/data`（见 [DEPLOY.md](DEPLOY.md)）。
- **保存「QQ 接入」后连不上**：看页面的最近错误和「测试连接」结果；OneBot 地址必须以 `ws://` 或 `wss://` 开头，端口与 token 要和 NapCat 的正向 WebSocket 服务器一致；官方机器人要确认已执行 `npm install`、已在控制台填写 AppID / AppSecret（或设置了 `XIAOYU_BOT_APP_ID` / `XIAOYU_BOT_APP_SECRET`）、机器人已被添加到对应 QQ 并启用相应事件权限；页面保存后立即生效，无需重启。要临时回演练模式，点「使用演练模式」后再保存即可。
- **Docker 里改了配置没生效**：检查 `deploy/.env` 是否随 compose 传入（`--env-file`），以及命名卷中的 `/data/config.json`。
- **Windows 路径**：JSON 里用 `C:/xiaoyu-bot/config.json` 或 `C:\\xiaoyu-bot\\config.json`；环境变量用 PowerShell 引号包裹。
