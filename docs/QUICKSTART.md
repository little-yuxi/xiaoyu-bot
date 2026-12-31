# 新手教程：从零到第一条指令

适用版本：0.5.0 已上线（2026-12-31 更新；2026-12-20 公开）。只要你会上网下载文件、复制粘贴命令，就能照着做完；不接 QQ 的模拟体验大约 5 分钟，接上真实 QQ 大约 30 分钟。各系统差异与服务器部署见 [PLATFORMS.md](PLATFORMS.md)、[DEPLOY.md](DEPLOY.md)，全部指令见 [COMMANDS.md](COMMANDS.md)。

## 开始前准备

| 需要 | 说明 |
|---|---|
| 一台电脑 | Windows 10/11、macOS 或 Linux 均可；服务器长期运行也可 |
| Node.js 22.14 或更新 | 到 <https://nodejs.org/> 下载 LTS 安装包（Windows/macOS 选官方安装包，Linux 按发行版或官方二进制）；装完在终端运行 `node --version` 确认 |
| QQ 小号（接 QQ 才需要） | 建议专门注册/使用一个小号当机器人，不要用主号；同时准备好你要放进白名单的个人 QQ 号和群号 |
| NapCat（接 QQ 才需要） | 见 <https://napneko.github.io/>；也可以用任意 OneBot 11 正向 WebSocket 实现 |
| 按需磁盘空间 | 素材包按游戏下载：公共底座约 10.8 MB，原神约 296.1 MB、崩铁约 127.1 MB、绝区零约 20 MB、星布谷地约 244.3 MB；全装约 700 MB |
| Chromium（可选） | 用来把动态卡片画成图片；Windows/macOS 会自动找已装的 Chrome/Chromium/Edge，Linux 可 `sudo apt install chromium`。没装也能用，部分卡片会变成文字；启动时会提醒安装 |

不需要数据库、Redis、AI 服务或 Docker。从源码运行时，默认 mock / OneBot 模式不需要 `npm install`；只有接入腾讯官方 QQ 机器人时才需要运行 `npm install --omit=dev --no-package-lock`；发布包和 VPS 一键安装已自带运行依赖（含官方 QQ SDK）。获取 AppID / AppSecret：用 QQ 登录 <https://q.qq.com/#/apps>，点「创建机器人」并按提示创建、按需开通私聊 / 群聊能力；再到机器人的「开发设置 / 开发管理」页复制 AppID，点生成 / 重置 AppSecret 并立刻保存（通常只完整显示一次，丢了只能重新生成）。拿到 AppID / AppSecret 后，可在控制台「QQ 接入 → 腾讯官方机器人」页面直接填写，也可用环境变量 `XIAOYU_BOT_APP_ID` / `XIAOYU_BOT_APP_SECRET` 作为初始值或回退值（页面保存的凭据优先）。

## 最快路径：VPS 一键安装

有一台带 systemd 的 Ubuntu / Debian 服务器时，用 root 执行一条命令，脚本会自动装好 Node.js、程序、systemd 看护服务并打印控制台地址和管理员令牌，可以跳过下面的手动步骤：

```bash
curl -fsSL https://raw.githubusercontent.com/little-yuxi/xiaoyu-bot/main/scripts/install-vps.sh | sudo bash
```

如果 `raw.githubusercontent.com` 打不开，可以改用镜像地址（以 `gh-proxy.com` 为例）：

```bash
curl -fsSL https://gh-proxy.com/https://raw.githubusercontent.com/little-yuxi/xiaoyu-bot/main/scripts/install-vps.sh | sudo bash
```

登录控制台后可在「设置 → 软件更新」检查更新、一键更新到最新版（失败自动回滚），不需要手动解压；安装、迁移和可选环境变量见 [DEPLOY.md](DEPLOY.md)。本地电脑（Windows / macOS / Linux）以及不想用一键脚本的服务器，继续看下面的步骤。

## 第 1 步：拿到代码

**方式 A（推荐新手）：下载发布包。** 打开 <https://github.com/little-yuxi/xiaoyu-bot/releases/latest>，下载 `xiaoyu-bot-0.5.0.tar.gz`，解压后进入解压出来的目录。发布包已自带运行依赖（含官方插件包与 QQ SDK），游戏素材在控制台按需下载即可。Windows 10/11 自带 `tar`，也可以右键用解压软件。

**方式 B：从 git 克隆源码。** 需要本机有 git；默认不下载素材，启动后在控制台「插件」页对应游戏分类按游戏下载（或主人私聊 `~下载 原神`）：

```bash
git clone https://github.com/little-yuxi/xiaoyu-bot.git
cd xiaoyu-bot
npm install
```

从源码运行时需要这一步安装官方插件包和依赖；下载发布包已自带，不用再执行。

**方式 C：Docker / Compose。** 见 [DEPLOY.md](DEPLOY.md)。

无论哪种方式，后面的命令都在**项目根目录**（能看到 `package.json` 和 `src/` 的那个目录）里执行。

## 第 2 步：先在本机跑起来（不接 QQ）

```bash
cp .env.example .env
```

Windows PowerShell 用 `Copy-Item .env.example .env`；CMD 用 `copy .env.example .env`。然后用记事本/文本编辑器打开 `.env`，把 `change-me-to-a-long-random-token` 换成你自己的一串长随机口令（不要照抄示例）：

```ini
XIAOYU_BOT_ADMIN_TOKEN=change-me-to-a-long-random-token
```

也可以直接删掉这一行：首次打开控制台时会先让你设置管理员口令（输入两遍，8～256 位），保存后写入 `data/admin-token`（权限 600）并自动登录。

启动：

```bash
node src/cli.mjs start
```

- 默认只启用基础插件 `xiaoyubot.menu`；其他插件可在控制台「插件」页手动开启。官方插件由 npm 包 `xiaoyu-bot-plugin-*` 提供（源码在 xiaoyu-bot-plugins 仓库）；游戏插件在下载对应游戏素材包后自动启用；素材下载会显示进度，公共底座和已装游戏包会跳过。下载失败不会阻止启动，可在控制台「插件」页对应游戏分类重试或主人私聊 `~下载 原神`。开发/CI 全量拉取素材请到插件仓库运行 `node scripts/fetch-assets.mjs`。
- 看到服务已启动后，打开 <http://127.0.0.1:8730/console/>。
- 登录口令：你在 `.env` 里设置的那个；如果删了那一行，第一次打开控制台时自己设置，之后用设置的口令登录。
- 默认适配器是 `mock`（模拟），不接 QQ 也能玩。在控制台首页的「演练聊天」里输入 `~help`、`~游戏包` 试一下（默认只开基础菜单，其他插件可在「插件」页开启）。想先看图片卡片效果，可以试 `~女皇攻略`、`~热搜`、`~雾切`（需要 Chromium 或 Chrome/Edge 才会出图卡，否则多为文字卡）。
- 前端/后端都没改，不需要构建。要停止程序，在运行它的终端按 `Ctrl+C`。

到这里核心已经跑通。接下来是接上真实 QQ。

## 第 3 步：装 NapCat 并登录机器人 QQ

小鱼机器人自己不实现 QQ 协议，需要 NapCat 登录一个 QQ 小号并开一个 OneBot 11 正向 WebSocket 服务。

> **Windows 与 Ubuntu/Debian Linux x64 可以一键接入**：打开控制台 →「QQ 接入」→「一键接入 QQ」，点「下载并安装 NapCat」，装好后点「启动 NapCat」，页面会出现二维码，用手机 QQ 扫码登录机器人小号。成功后控制台会自动写好本机 OneBot 11 配置并切到「接入 QQ」，不用做本步和下一步的手动操作；同时会把该 QQ 记为 NapCat 的自动登录账号，下次重启或更新后自动快速登录（失败或登录记录过期时会回退二维码）。Windows 用 XingYunStar/NapCatQQ 归档的 NapCat v4.18.42 便携包（约 118MB），解压到 `data/napcat/`；Linux x64 另下载 Linux QQ 3.2.28（`zydou/QQ-Linux`）与 NapCat.Shell v4.18.42（约 204MB），便携解压到 `data/napcat/linux/`，并需要 root 或免密 sudo 以便缺失时用 apt 安装 Xvfb 与 QQ 共享库。都不保存 QQ 密码。下面手动流程适用于其他系统、架构，或想自己管理 NapCat 的情况。

1. 按 [NapCat 文档](https://napneko.github.io/) 安装并启动 NapCat，用**机器人 QQ 小号**扫码登录。
2. 打开 NapCat 的「网络配置」，新建一个 **WebSocket 服务器**（名字可能是「WebSocket服务器 / WebSocket Server」，协议是 OneBot 11 正向 WebSocket）：
   - Host：`127.0.0.1`（NapCat 与小鱼机器人在同一台机器时；跨机器改成局域网 IP，并放行防火墙）
   - Port：`3001`（或你喜欢的其他空闲端口）
   - Token：可以留空，也可以设置一个；设置了就记下来
3. 保存并启用这个网络配置。

注意选的是 **WebSocket 服务器（正向 WS）**，不是 HTTP 服务器、反向 WS 或 WebSocket 客户端。

## 第 4 步：让小鱼机器人连上 NapCat

### 方式一：在控制台里填（推荐）

1. 保持小鱼机器人运行，打开控制台，点顶部 **「QQ 接入」**。
2. 在顶部选择卡点 **QQ 协议（OneBot 11 / NapCat）**。
3. 「NapCat WebSocket 地址」填 `ws://127.0.0.1:3001`（Host 和端口与第 3 步一致）；NapCat 里设了 Token 就填进「访问 token」，没设就留空。
4. 「允许私聊的 QQ 号」和「允许的群号」填你的号，多个用换行或逗号分隔；勾选「允许已填写 QQ 号的私聊」（群消息靠群号放行）。
5. 可以先点「测试连接」确认能握手，再点「保存并应用」。保存后会立即切换适配器并开始连接，**不需要重启**；页面会显示连接状态（`连接中 / 已连接 / 重连中`）、最近消息时间和最近错误。

> **用腾讯官方 QQ 机器人**：不需要 NapCat。先执行 `npm install --omit=dev --no-package-lock` 安装官方 SDK。获取 AppID / AppSecret：用 QQ 登录 [QQ 开放平台](https://q.qq.com/#/apps) → 创建机器人，按需开通私聊 / 群聊能力（新机器人可能要先配置沙箱 / 测试名单）→ 在机器人的「开发设置 / 开发管理」页复制 AppID，点生成 / 重置 AppSecret 并立刻保存（AppSecret 通常只完整显示一次，丢了只能重新生成）。然后在「QQ 接入」页点「腾讯官方机器人」选择卡，直接填 AppID / AppSecret 并保存（AppSecret 单独存在 `<数据目录>/official-credentials.json`，页面不回显；也可以用环境变量 `XIAOYU_BOT_APP_ID`、`XIAOYU_BOT_APP_SECRET`，页面保存的凭据优先）。官方机器人的用户 / 群标识是 32 位 openid，不是 QQ 号或群号，白名单和主人列表要填对应平台实际收到的 id；群聊默认只响应 @ 机器人，被动回复有频率限制（单聊约每 60 分钟 4 次、群聊 5 次），详见 [CONFIGURATION.md](CONFIGURATION.md)。

也可以随时在「QQ 接入」页切回 **演练模式（mock）** 并保存，旧连接会立刻断开，首页的「演练聊天」会重新出现。

### 方式二：手改 config.json

在项目根目录，把示例配置复制成 `config.json`：

```bash
cp config.example.json config.json
```

Windows PowerShell：`Copy-Item config.example.json config.json`。用文本编辑器打开 `config.json`，找到 `adapter` 和 `access` 两段，改成这样：

```json
"adapter": {
  "type": "onebot",
  "wsUrl": "ws://127.0.0.1:3001",
  "accessToken": "NapCat 里设置的 Token；没设置就留空"
},
"access": {
  "allowAll": false,
  "allowPrivate": true,
  "allowedUsers": ["你的QQ号"],
  "allowedGroups": ["你的群号"],
  "ownerUsers": ["主人的QQ号"]
}
```

只改这两段，其他字段（品牌、主题、端口、更新地址等）保留示例里的值即可。说明：

- `wsUrl` 的端口要和 NapCat 的 WebSocket 服务器一致；Token 填在 NapCat 里设置的那个，两边都要一致；没设置两边都留空。
- `allowedUsers` 是能私聊机器人的 QQ 号，`allowedGroups` 是允许机器人响应的群号；QQ 号/群号写字符串或数字都行（推荐加引号）。不填白名单又不开 `allowAll` 时，真实 QQ 发来的消息会被拒绝——这是默认的安全设置。
- `ownerUsers` 填主人自己的 QQ 号（可多个/留空）：主人私聊会自动放行，还能发 `~主人`、`~插件 列表/停用 <插件id>/启用 <插件id>`、`~指令 列表/关闭 <指令名>/开启 <指令名>`（仅主人私聊生效，修改立即写回 `config.json`）。控制台「QQ 接入」页的白名单表单也能填它。
- `adapter.accessToken` 保存在 `config.json`（控制台保存时写入，权限 0600）；控制台其他页面的保存不会覆盖已有 token。不要把带 token 的 `config.json` 提交到公开仓库。
- 环境变量 `XIAOYU_BOT_ADAPTER=mock` 会在启动时覆盖 `adapter.type`；只接一个 QQ 时不用设它，否则重启后仍会回到 mock。

手改 `config.json` 后，回到终端按 `Ctrl+C` 停掉旧进程，再重新启动：

```bash
node src/cli.mjs start
```

## 第 5 步：在 QQ 里发出第一条指令

1. 保持终端里的程序运行；终端日志应出现 `OneBot 已连接`（启动时先出现 `OneBot 连接中：ws://...`）。控制台顶部会显示 `onebot · 已连接`（断开时会变成 `重连中` 或 `未连接`），在「QQ 接入」页能看到最近错误。
2. 用白名单里的 QQ 私聊机器人，发送 `~help`；或者在白名单群（`allowedGroups`）里**直接**发送 `~help`。
3. 机器人应该回复指令菜单。注意：群消息要在最前面写 `~help`，**不要先 @ 机器人**（`@` 会变成文本开头的 `@QQ号`，指令前缀就识别不到了）。

如果没有反应，先看本文末尾「常见问题」。切到 `onebot` 后，控制台的「演练聊天」会自动隐藏（它只在 mock 模式显示）；想临时回到演练聊天，在「QQ 接入」页切回演练模式并保存即可（立即生效，不用重启）。

## 第 6 步：绑定米游社，开始用游戏功能

米游社插件的签到、名片、终局战绩、抽卡记录和角色面板，大多数需要先绑定你的米游社账号。**在私聊里**操作：

1. 私聊机器人发送 `~扫码绑定`，机器人会发来一张登录二维码；用米游社 App 扫码确认，看到「绑定成功」即可。
2. 也可以把米游社登录后的完整 Cookie（要含 `stoken`）在**私聊**里发给机器人，收到后会自动绑定。**不要把 Cookie 发到群里**，发错请立刻撤回。
3. 绑定后试试 `~签到`（每日签到原神 + 崩铁 + 星布谷地）和 `~甘雨`（原神角色面板，按你的绑定角色查询）、`~原神抽卡记录`。想查公开战绩时可以带 UID，例如 `~甘雨 197924318`、`~绝区零深渊 上期`；哪些指令支持 UID/上期，以 [COMMANDS.md](COMMANDS.md) 为准。
4. 想解除绑定，私聊发送 `~解除绑定`。

没绑定就发需要绑定的指令时，机器人通常会提示你先扫码绑定。其他人的账号不会读写你的 Cookie；绑定信息、抽卡缓存和名片数据只保存在本机 `data/plugins/` 下。

## 第 7 步：日常使用与管理

- **开关插件**：控制台「插件」页可以启用/停用内置插件；停用后它的指令、事件、页面和定时任务都会停，数据保留。
- **换口令**：控制台「自定义 → 管理员口令」可修改（8–256 位）；新口令写入 `data/admin-token`，立即生效，其他已登录会话失效。
- **改主题/品牌/指令前缀**：控制台「自定义」里改名称、颜色、圆角、页脚、前缀等；保存会写入 `config.json`。
- **切换 QQ 接入**：控制台「QQ 接入」页修改 OneBot 地址、token、白名单并保存，立即生效；Windows / Linux 一键接入的扫码在本页二维码完成，手动管理的 NapCat 小号登录在 NapCat 自己的 WebUI。
- **手机管理**：控制台是响应式网页；用 `https://` 域名或 `localhost` 打开时，可安装为 PWA（Android Chrome 添加到主屏幕、iOS Safari 分享 → 添加到主屏幕）。安卓手机也可以从控制台右上角「下载 App」安装 `xiaoyu-bot-console.apk`（预览版），首次打开填一次控制台地址或扫弹窗里的二维码，之后直接进控制台；它只是控制台外壳，机器人本体仍在服务器/电脑上运行。
- **备份**：把 `config.json` 和 `data/` 目录备份好；它们可能含 Cookie 和缓存，不要上传到公开仓库或发给别人。`.env` 里有口令，也不要分享。
- **更新**：用 VPS 一键安装并由看护进程托管时，在控制台「设置 → 软件更新」检查并一键更新，更新会自动重启，新版本起不来会自动切回上一版；源码、Docker 或手动启动等未托管部署方式按各自方式更新（`git pull` 后重启 / 更新镜像 / 重新部署），详见根目录 README 的「更新」与 [PLATFORMS.md](PLATFORMS.md)。
- **别把 8730 裸奔到公网**：默认只监听 `127.0.0.1`。要让外网或手机访问，请按 [DEPLOY.md](DEPLOY.md) 用反向代理 + HTTPS，并设置强口令与白名单。

## 常见问题

| 现象 | 处理 |
|---|---|
| `node` 不是内部或外部命令 / command not found | Node.js 没装好或没进 PATH。重新安装 Node.js 22.14+ 并**重开终端**，用 `node --version` 确认 |
| 启动报 `Unexpected token` 或 JSON 解析错误 | `config.json` 写坏了（多余逗号、引号不配对等）。看报错提示的文件行列，修正；不确定就用 `config.example.json` 重新复制再改 |
| 控制台打不开 | 确认终端里程序还在运行且没报错；确认访问的是 `127.0.0.1:8730` 且没改过 `XIAOYU_BOT_PORT`；端口被占用时换端口 |
| 重启或更新后又要扫码 | 一键接入会在扫码成功后记住该 QQ，下次启动自动快速登录（Windows 传 `-q`，Linux 用 `NAPCAT_QUICK_ACCOUNT`），并把 QQNT 登录数据隔离在 `data/napcat/profile/`（Linux 为 `data/napcat/linux/profile/`，不和系统上的桌面 QQ 共用登录库；升级到独立目录版本后需再扫一次）；先确认终端出现过「已记住登录成功的 QQ」或控制台已显示「已登录」再关闭。如果仍然弹出二维码，看控制台「QQ 接入」页的红色提示或终端 `[napcat]` 日志：可能是 QQ 本地登录记录失效、掉登录或触发了设备验证，再扫一次即可，属于 QQ 的安全机制 |
| 登录口令不对 | 口令优先级：启动参数 > `data/admin-token` 文件 > `.env` 的 `XIAOYU_BOT_ADMIN_TOKEN` > 首次打开控制台时设置（不再随机生成）。曾经启动过时以 `data/admin-token` 为准；改了 `.env` 里口令但没生效，就用 `data/admin-token` 登录，或在控制台「自定义 → 管理员口令」里改 |
| 素材下载很慢或失败 | 在控制台「插件」页对应游戏分类重试一次，或主人私聊 `~下载 原神`；可用 `XIAOYU_ASSETS_BASE_URL` 指向镜像站。开发/CI 一次性全量拉取可在插件仓库运行 `node scripts/fetch-assets.mjs`（缓存 `~/.cache/xiaoyu-bot/assets/`，可用 `XIAOYU_ASSETS_CACHE_DIR` 改位置）。下载失败不影响核心启动 |
| 接 QQ 后消息完全没回复 | 按顺序查：NapCat 已登录小号；建的是 **WebSocket 服务器**不是 HTTP/反向 WS；「QQ 接入」页的连接状态为「已连接」（不是的话看最近错误，也可点「测试连接」）；`wsUrl` 端口、`accessToken` 与 NapCat 一致；手改 `config.json` 的需重启，网页保存的立即生效；私聊人在 `allowedUsers`（或在 `ownerUsers` 当主人），群号在 `allowedGroups` |
| 回复「拒绝未授权」或没反应但日志显示拒绝 | 在「QQ 接入」页把 QQ 号填进 `allowedUsers`（主人填进 `ownerUsers`）、群号填进 `allowedGroups`，保存后立即生效；不建议开 `allowAll` |
| 群里发了指令没理，私聊却行 | 群号是否在 `allowedGroups`（注意群是看群号，不看发言人的 QQ 号）；消息开头是否带了 `@机器人`（不要带，前缀要写在最前面） |
| 卡片是纯文字 / 提示缺少 Chromium | 安装 Chromium / Chrome / Edge；Linux 如 `sudo apt install chromium`；也可用 `CHROME_BIN` 指定路径。角色面板与绝区零部分终局卡目前只有 HTML 版，必须要有 Chromium |
| 绑定米游社失败 | 二维码过期就重新 `~扫码绑定`；Cookie 方式要私聊发且包含 `stoken`；群里发 Cookie 会被拒绝并提示撤回 |
| 更新后没变化 / 一键更新不可用 | 只有经一键安装脚本安装且看护进程运行时才能一键更新（自动重启和失败回滚）；源码、Docker、手动启动部署不会自动切换，请 `git pull`/更新镜像后按你的方式重启。控制台会显示当前部署方式与可用操作 |

## 下一步可以看

- [指令手册（docs/COMMANDS.md）](COMMANDS.md)：每条指令、别名和 UID/上期参数
- [各系统使用指南（docs/PLATFORMS.md）](PLATFORMS.md)：Windows / macOS / Linux / Docker、后台运行、PWA、更新与回滚
- [配置与环境变量（docs/CONFIGURATION.md）](CONFIGURATION.md)：所有配置字段和排错
- [写一个插件（docs/PLUGIN_API.md）](PLUGIN_API.md) 与 [游戏插件开发（docs/DEVELOP_GAME_PLUGIN.md）](DEVELOP_GAME_PLUGIN.md)
- [部署指南（docs/DEPLOY.md）](DEPLOY.md)：服务器、反向代理、HTTPS
