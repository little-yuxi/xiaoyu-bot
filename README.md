# 小鱼机器人 XiaoyuBot

一个可自托管的 QQ 群插件机器人本体：自带网页控制台、插件市场、指令菜单、调度与素材管理。原神、崩坏：星穹铁道、绝区零的签到、角色面板、终局战绩、抽卡记录、角色攻略与图鉴、活动日历、今日热榜、B 站官方动态推送，都以插件形式上架插件市场，按需安装。

**第一次用？直接看 [新手教程（docs/QUICKSTART.md）](docs/QUICKSTART.md)**，从安装 Node.js 到群里发出第一条 `~help` 一步一步来。全部指令与别名见 [指令手册（docs/COMMANDS.md）](docs/COMMANDS.md)，各系统差异见 [各系统使用指南（docs/PLATFORMS.md）](docs/PLATFORMS.md)。

- 仓库：<https://github.com/little-yuxi/xiaoyu-bot>
- 官方插件仓库：
  - 米游小管家 <https://github.com/little-yuxi/xiaoyu-bot-plugin-miyou>
  - B 站动态 <https://github.com/little-yuxi/xiaoyu-bot-plugin-bili-dynamic>
  - 今日热搜 <https://github.com/little-yuxi/xiaoyu-bot-plugin-hotnews>
  - 来点二次元 <https://github.com/little-yuxi/xiaoyu-bot-plugin-pixiv>
  - 群管小助手 <https://github.com/little-yuxi/xiaoyu-bot-plugin-groupadmin>
  - AI 聊天 <https://github.com/little-yuxi/xiaoyu-bot-plugin-ai>
  - 插件市场索引 <https://github.com/little-yuxi/xiaoyu-bot-plugin-market>
  - 插件 SDK 在本仓库 `sdk/`，独立发 npm 包 `xiaoyu-bot-plugin-sdk`
- 更新日志：[CHANGELOG.md](CHANGELOG.md)
- 状态：**0.10.3 已上线**（2027-01-03 更新）。本体只内置指令菜单，官方插件全部从插件市场安装 / 更新；SDK 源码随本体、独立发布 npm；旧用户首次启动会自动把已装官方插件迁移到插件市场并保留启用状态。
- 交流群：**小鱼机器人**（QQ 群 1056137119）
- 安卓控制台 App（预览 0.2.0-preview）：[下载 APK](https://github.com/little-yuxi/xiaoyu-bot/releases/latest/download/xiaoyu-bot-console.apk)
- 更名记录：**鱼舱 YuCabin** → **米游鱼舱 MiyouCabin** → **小鱼机器人 XiaoyuBot**（2026-12-20 定名）；仓库、包名与环境变量前缀同步更新，旧环境变量前缀继续兼容。

<img src="website/qr-github.svg" width="120" height="120" alt="扫码打开小鱼机器人 GitHub 仓库">

## 它是什么，不是什么

- **是**：可自托管的插件化 QQ 群助理底座，自带控制台、调度、素材、发图和插件扩展接口。
- **不是**：QQ 协议端本身，接 QQ 通常需要 [NapCat](https://napneko.github.io/)（或任意 OneBot 11 正向 WebSocket 实现）来登录 QQ；也可以直接接入腾讯 QQ 官方机器人（AppID/AppSecret，不需要 NapCat，需另装官方 SDK）。不强制使用 AI 或 DSH。
- 非官方项目，与腾讯/QQ、米哈游及云崽等项目没有隶属或背书关系。

## 现在能做什么（0.7.0 已可用）

| 能力 | 当前仓库可直接用 / 已验证 |
|---|---|
| 游戏插件 | 从插件市场安装「米游小管家」后：原神 / 崩坏：星穹铁道 / 绝区零的每日签到、旅行者与绳匠名片、深渊与各终局战绩、角色面板、抽卡记录；角色攻略卡；游戏图鉴；四游戏活动日历 |
| 基础插件（内置） | 仅指令菜单：`~help`、`~status`、`~游戏包` |
| 动态推送 | 从插件市场安装「B 站动态」后：原神 / 崩坏：星穹铁道 / 绝区零 / 星布谷地 B 站官方动态卡片，自动过滤抽奖与中奖转发；点插件卡片上的「设置」配置 Cookie、监控账号与推送群 |
| 群聊管理 | 从插件市场安装「群管小助手」后：按群开启刷屏检测、入群验证（答题）、入群欢迎、违禁词与警告记录；群主 / 管理员 / 主人可手动禁言、解禁、踢人、撤回消息、警告；点插件卡片上的「设置」按群配置、看警告与最近操作 |
| AI 聊天 | 从插件市场安装「AI 聊天」后：在控制台填 AI 服务网址、密钥和模型；QQ 里用 `~ai 问题` 提问、`~ai 重置` 清空记忆、`~ai 帮助` 看用法；可选 @ 机器人回复与私聊直聊；最近几轮记忆、冷却和长度限制；点插件卡片上的「设置」配置并测试连接 |
| 网页控制台 | 登录、状态总览、QQ 接入（顶部先选 QQ 协议 / 腾讯官方机器人 / 微信接入（开发中）；OneBot 地址/token/白名单/主人 QQ、测试连接、Windows / Linux x64 一键下载/启动 NapCat、扫码登录后自动切换并记住账号自动快速登录；官方机器人 AppID/AppSecret 可直接在页面填写，页面附获取步骤指引）、插件市场（读取官方索引并搜索 npm，标出「官方 / 来自社区」，每张卡片有「设置」进入插件设置页）、品牌/主题自定义、管理员口令、软件更新（托管模式下检查更新、一键更新、进度与失败自动回滚）、演练聊天（mock）、运行健康（运行时间/内存/QQ 连接状态/今日消息与失败统计）与日志页（浅色卡片风，最近 500 条实时刷新，可按小鱼 / NapCat / 插件 / 消息来源和级别筛选，按天落盘保留 7 天）、「下载 App」弹窗里的开启手机访问（一键切到局域网可访问并生成二维码；外网可填公网/反向代理地址出码）、PWA 安装 |
| 安卓控制台 App | 预览版 0.2.0-preview 控制台外壳，APK 随 Release 发布：首次启动在本地引导页填或扫控制台地址，保存到本机后直达；控制台右上角「下载 App」弹窗提供 APK 下载与本控制台地址二维码；**不是机器人运行环境**，机器人仍跑在你的 VPS / 电脑上 |
| 插件内核 | `plugin.json` 权限声明与校验，事件 / 指令 / 页面 / Web 路由 / 资源、`ctx.storage`（原子更新）、`ctx.config`，脚手架、模板测试，启停与卸载；插件可通过 SDK 的公共菜单卡片模板做统一小鱼帮助卡（缺 Chromium 或旧版本时回退文字）；插件市场读取官方索引（GitHub Release / npm）并搜索 npm 社区插件，按分类展示并标注「官方」或「来自社区」，一键安装 / 启用 / 更新 / 卸载并在安装前展示权限确认；卡片上只留「源码仓库」链接，其余入口都收进卡片的「设置」页 |
| 调度 | cron 与间隔任务，插件停用后自动取消 |
| 适配器 | mock 适配器；OneBot 11 正向 WebSocket 适配器（已通过测试与真实 QQ 小号、小群联调）；腾讯 QQ 官方机器人适配器（`@tencent-connect/qqbot-nodejs`，需 `npm install`，支持私聊/群聊与 openid 白名单，真实私聊联调已通过） |
| 更新与部署 | Linux VPS 一键安装脚本、systemd 看护进程、控制台一键更新（下载校验、切换、重启、失败自动回滚）；sha256 更新清单、原子切换、保留上一版本；Docker/Compose、nginx 示例、GitHub Actions |
| 可选扩展 | DSH 宿主 bundle（非必需） |

**如实说明**：`xiaoyubot.miyou` 的动态卡片已改为内置 HTML/CSS 模板 + 无头 Chromium 截图；缺少 Chromium 时，部分卡片会回退为纯文字卡，角色面板与绝区零部分终局卡只有 HTML 版（详见下文「HTML 卡片与 Chromium」）。现有功能均已通过测试；后续新增玩法会持续更新。

## 内置与官方插件

本体只内置 `xiaoyubot.menu`（`~help` / `~status` / `~游戏包`），首次启动默认启用。其他功能全部是插件：在控制台「插件」页的插件市场按分类安装 / 更新 / 卸载（npm 包名 `xiaoyu-bot-plugin-*`，`package.json` 的 `keywords` 需包含 `xiaoyu-bot-plugin`），安装前会展示权限、作者与仓库地址并二次确认，不需要自己跑 npm 命令；也可以把自己写的插件放进 `plugins/` 目录。插件市场同时读取 [索引仓库](https://github.com/little-yuxi/xiaoyu-bot-plugin-market)（官方与社区插件列表，标注「官方」/「来自社区」，GitHub Release 直装或转 npm 元数据），索引不可用时自动回退为 npm 关键词搜索。官方插件各有独立仓库：米游小管家 [xiaoyu-bot-plugin-miyou](https://github.com/little-yuxi/xiaoyu-bot-plugin-miyou)（AGPL-3.0-only）、B 站动态 [xiaoyu-bot-plugin-bili-dynamic](https://github.com/little-yuxi/xiaoyu-bot-plugin-bili-dynamic)、今日热搜 [xiaoyu-bot-plugin-hotnews](https://github.com/little-yuxi/xiaoyu-bot-plugin-hotnews)、来点二次元 [xiaoyu-bot-plugin-pixiv](https://github.com/little-yuxi/xiaoyu-bot-plugin-pixiv)、群管小助手 [xiaoyu-bot-plugin-groupadmin](https://github.com/little-yuxi/xiaoyu-bot-plugin-groupadmin)、AI 聊天 [xiaoyu-bot-plugin-ai](https://github.com/little-yuxi/xiaoyu-bot-plugin-ai)，公共卡片素材的 SDK 随本体在 `sdk/`、独立发 npm 包。

游戏素材仍按游戏拆成 5 个包（公共底座 + 原神 / 崩铁 / 绝区零 / 星布谷地）：公共底座首次启动自动下载；游戏包在控制台点「米游小管家」卡片上的「设置」→「游戏开关」按游戏开启并下载（4 个游戏独立开关，默认全部关闭），或主人私聊 `~下载 原神`。0.7.0 起游戏素材包不会自动安装米游小管家，需先在插件市场装好该插件。

| 插件 | 指令示例 | 说明 |
|---|---|---|
| `xiaoyubot.menu` | `~help`、`~status`、`~游戏包` | **随本体内置**：菜单（按当前启用的插件动态生成）、运行状态、游戏素材包清单与下载指引 |
| `xiaoyubot.miyou` | `~扫码绑定`、`~签到`、`~日历 原神`、`~雾切`、`~女皇攻略` | 米游小管家（插件市场安装）：米游社签到与体力、名片、终局战绩、抽卡记录、角色面板；四游戏日历；角色攻略（293 张预渲染 WebP，约 93 MB）；图鉴（4946 张预渲染图） |
| `xiaoyubot.hotnews` | `~热搜` | B站综合热门与知乎实时热榜卡片（插件市场安装）；卡片「设置」里可设定时推送时间、QQ 群和 B 站 / 知乎平台开关 |
| `xiaoyubot.bili-dynamic` | 插件卡片「设置」→「B 站动态推送设置」 | 每 60 秒检查已开启的 B 站监控账号动态（预置原神 / 崩铁 / 绝区零 / 星布谷地四个官方号，可开关、添加或删除），自动过滤抽奖与中奖转发，推送到配置的 QQ 群；卡片带配图（单条最多 4 张，合并卡片每条 1 张缩略图），首次启用只建立基线不补发旧动态（插件市场安装） |
| `xiaoyubot.groupadmin` | `~群管`、`~禁言`、`~解禁`、`~踢`、`~撤回`、`~警告`、`~警告记录`、`~清除警告` | 群管小助手（插件市场安装）：按群开启刷屏检测、入群答题验证、入群欢迎、违禁词与警告记录；自动功能默认关闭；卡片「设置」按群配置并查看警告与最近操作 |
| `xiaoyubot.ai` | `~ai 你的问题`、`~ai 重置`、`~ai 帮助` | AI 聊天（插件市场安装）：接入兼容 OpenAI 接口的 AI 服务，控制台填写网址、密钥和模型；可选 @ 回复与私聊直聊；最近几轮记忆；密钥只在本机保存并掩码展示 |

米游小管家的常用入口（先在插件市场安装；只列代表，完整用法与别名看 [docs/COMMANDS.md](docs/COMMANDS.md)）：

- 绑定与签到：`~扫码绑定`、`~解除绑定`、`~签到`（原神 + 崩铁 + 星布谷地）、`~自动签到 开/关`、`~体力提醒 开/关`、`~体力`；绑定与 Cookie 时效可在控制台点米游小管家卡片上的「设置」，进「Cookie 管理」查看和删除
- 名片：`~原神名片` / `~原神`、`~崩铁名片` / `~星铁名片`、`~绳匠` / `~绳匠名片`、`~杏鲍菇名片` / `~星布谷地名片`
- 终局战绩：`~原神深渊`、`~原神剧诗`、`~原神幽境`；`~崩铁混沌`、`~崩铁虚构`、`~崩铁末日`、`~崩铁异相`；`~绝区零深渊`、`~绝区零危局`、`~绝区零拟境`、`~绝区零爬塔`、`~绝区零临界推演`、`~绝区零启幕编演`、`~绝区零枯萎苗圃`、`~绝区零迷失之地`、`~绝区零迷宫诡域`
- 抽卡记录：`~原神抽卡记录`、`~崩铁抽卡记录` / `~星铁抽卡记录`、`~绝区零抽卡记录`
- 角色面板：`~甘雨`、`~甘雨 197924318`、`~流萤`、`~艾莲`（按角色名动态触发；大部分支持用自己的绑定或带 UID 查公开战绩，具体见指令手册）

默认指令前缀是 `~`、`/`、`！`、`!`，可在控制台「自定义」里修改。插件可在控制台「插件」页关闭或卸载；关闭后它的指令、事件、页面与定时任务全部停用，数据保留。

主人私聊还可用一组核心管理指令：`~主人` 看用法、`~插件 列表/停用 <插件id>/启用 <插件id>` 开关插件、`~指令 列表/关闭 <指令名>/开启 <指令名>` 开关指令（修改立即生效并写回 `config.json`）；用法见 [docs/COMMANDS.md](docs/COMMANDS.md)。

## 快速开始

需要 **Node.js 22.14+**。从源码直接运行时先在项目目录运行 `npm install`（安装 `modern-tar` 与 `optionalDependencies` 里的 QQ 官方机器人 SDK）；下载发布包或使用 VPS 一键安装时已自带运行依赖，无需再装。

```bash
cp .env.example .env
# 建议把 XIAOYU_BOT_ADMIN_TOKEN 改成随机长串
node src/cli.mjs start
```

Windows PowerShell 把第一行换成 `Copy-Item .env.example .env`，其余相同。首次启动只加载内置指令菜单，并自动下载公共底座素材（约 10.8 MB）；官方插件不会预装，需要时在控制台「插件」页 / 插件市场安装（米游小管家、B 站动态、今日热搜）。游戏素材包不会自动下载，需要时在控制台点「米游小管家」卡片的「设置」→「游戏开关」按游戏打开开关并下载（原神约 296.1 MB、崩铁约 127.1 MB、绝区零约 20.0 MB、星布谷地约 244.3 MB），或主人私聊发 `~下载 原神`。

启动后打开 <http://127.0.0.1:8730/console/>。如果既没有设置 `XIAOYU_BOT_ADMIN_TOKEN`，数据目录里也没有 `admin-token`，第一次打开控制台时会先让你设置管理员口令（输入两遍，8～256 位），保存后自动登录；**不要把口令发给别人**。不接 QQ 也能先在控制台首页的「演练聊天」里输入 `~help` 或 `~游戏包` 体验（默认只开基础菜单，其他插件可在「插件」页启用），适配器默认是 `mock`；要接 QQ 就打开控制台「QQ 接入」页填写 NapCat 的 WebSocket 地址和白名单。

素材包按需下载：公共底座默认装好，游戏素材不会在启动时自动下载；旧版已装的全量素材会被识别。0.7.1 起游戏素材的开关与下载入口收进米游小管家的设置页「游戏开关」标签（点插件卡片的「设置」进入），升级时已下载素材的游戏自动开启对应开关，本体不再自动安装该插件。

完整的新手流程（控制台登录 → 接 QQ → 白名单 → 米游社绑定）见 **[docs/QUICKSTART.md](docs/QUICKSTART.md)**。Windows 电脑和 Ubuntu/Debian Linux x64 主机可以在控制台「QQ 接入」页直接点「一键接入 QQ」下载并启动 NapCat（按机器人所在系统自动选择物料），扫码登录后自动接上，并记住该 QQ 让下次启动自动快速登录。也可以在 DeepSeek Harness（DSH）里托管（npm 包名 `xiaoyu-bot`）：

```bash
dsh plugin --profile web add xiaoyu-bot
```

安装后 DSH 会启动小鱼机器人并把控制台留在 <http://127.0.0.1:8730/console/>；在配置里把 `autoStart` 设为 `false` 可只保留插件行不启动进程，完整字段见 [docs/DSH_PLUGIN.md](docs/DSH_PLUGIN.md)。DSH 插件的数据和配置默认放在 `$DSH_HOME/plugin-data/xiaoyu-bot`（不在插件包内），子进程也不会占着插件包目录，后续更新不会再因此卡住。DSH 更新插件后如果发现旧版本的小鱼进程还在运行，会自动替换成当前版本；DSH 退出或插件重载时子进程也会跟着退出。没有显式配置插件 `host` 或设置 `XIAOYU_BOT_HOST` 时，插件不会覆盖控制台里的监听地址，所以「下载 App」弹窗里开启的「手机访问」重启后仍然生效。DSH 插件页（以及「设置 → 小鱼机器人」）的包级「设置」显示「控制台连接」，可一键打开控制台设置（外观、指令卡片背景、管理员口令）；组件行「小鱼机器人」的设置里还有「QQ 接入」页，可打开控制台 QQ 接入，并自动检查 DSH 里其他已启用的 QQ 插件，提示怎么避免抢同一个 QQ 号。DSH 插件只负责托管进程，不内置 QQ 协议；接入 QQ 仍需 NapCat 或腾讯官方机器人，具体见设置页/控制台的「QQ 接入」；npm 装不上时仍可用 `dsh plugin --profile web add github:little-yuxi/xiaoyu-bot`。

### VPS / Linux 服务器一键安装（systemd）

有 systemd 的 Linux VPS（Ubuntu/Debian 等）可以用 root 一键安装或升级，不用先装 Node.js：

```bash
curl -fsSL https://raw.githubusercontent.com/little-yuxi/xiaoyu-bot/main/scripts/install-vps.sh | sudo bash
```

如果 `raw.githubusercontent.com` 打不开，可以改用镜像地址（以 `gh-proxy.com` 为例）：

```bash
curl -fsSL https://gh-proxy.com/https://raw.githubusercontent.com/little-yuxi/xiaoyu-bot/main/scripts/install-vps.sh | sudo bash
```

脚本会读取最新正式版更新清单，必要时自动下载 Node.js 22.14，把程序装到 `/opt/xiaoyu-bot` 的版本目录 `releases/<版本>` 并注册 `xiaoyu-bot` systemd 服务，最后打印控制台地址和管理员令牌。登录控制台后，在「设置 → 软件更新」可以检查更新、一键更新到最新版；看护进程负责重启和失败自动回滚，不需要再手动解压或输入命令。旧的源码安装目录会被自动备份为 `legacy-backup-*`，`data/`、`config.json`、`.env` 保持不动。安装目录、端口、更新清单或镜像可通过 `XIAOYU_BOT_HOME`、`XIAOYU_BOT_PORT`、`XIAOYU_BOT_MANIFEST_URL`、`XIAOYU_BOT_GITHUB_MIRROR` 调整；详细说明见 [docs/DEPLOY.md](docs/DEPLOY.md)。

## 安卓控制台 App（预览）

不想每次开浏览器，可以安装 **小鱼机器人控制台 App**（Android 8.0+，当前 `0.2.0-preview`）。它只是控制台外壳，机器人本体仍要运行在你自己的 VPS 或电脑上，App 不会在手机里后台运行机器人。

- 下载：[最新 Release 的 `xiaoyu-bot-console.apk`](https://github.com/little-yuxi/xiaoyu-bot/releases/latest/download/xiaoyu-bot-console.apk)；全部版本在 [Releases](https://github.com/little-yuxi/xiaoyu-bot/releases)。
- 已装好的 App 内打开控制台时，「下载 App」按钮会自动隐藏；普通浏览器里照常显示。检测在服务端页面完成，不需要重装 App。
- 首次打开是随包的本地连接页：填你的控制台地址（例如 `http://服务器IP:8730/console/`），或扫电脑控制台右上角「下载 App」弹窗里的二维码自动填入。
- 保存后再次打开会直接进入上次的控制台；在控制台里按返回键会回到连接页，改完地址再进。地址只保存在这台手机上。
- 手机必须能访问到控制台：VPS / 外网用公网地址（建议加 HTTPS 反向代理），同一 Wi-Fi 可用局域网 IP（不要填 `127.0.0.1`）。电脑端默认只监听本机，打开「下载 App」弹窗里的「开启手机访问」开关后，会切到 `0.0.0.0` 并直接给出局域网地址的二维码；在外面访问时，在弹窗里填公网 / 反向代理 / 隧道地址即可按该地址出码（地址只保存在当前浏览器）。纯 HTTP 传输不加密，只建议在可信局域网临时使用。
- 未上架应用商店，首次安装需在系统提示时允许「未知来源」；后续更新下载新 APK 覆盖安装，必须保持同一签名。iOS 没有 APK，请直接用浏览器打开控制台，HTTPS 下可以安装为 PWA。
- 源码/构建：`android/`（本地引导页 `android/onboarding/` + `android/webapk.conf`，基于 [Jipok/website-to-apk](https://github.com/Jipok/website-to-apk)，MIT）；构建与发布说明见 [android/README.md](android/README.md)。

## 接入 QQ

小鱼机器人不实现 QQ 协议，需要一个小号 QQ + 一个 OneBot 11 协议端（如 [NapCat](https://github.com/NapNeko/NapCatQQ)）。OneBot 11 是协议标准、本身不会登录 QQ，得有 NapCat、LuckyLillia 这类协议端把 QQ 消息转出来，小鱼机器人作为 OneBot 11 客户端连它。

**Windows / Linux x64（推荐一键接入）**：启动后打开控制台 →「QQ 接入」→ 顶部「一键接入 QQ」（按钮和说明会按小鱼机器人所在系统自动切换）：

1. 点「下载并安装 NapCat」：Windows 下载 NapCat v4.18.42 便携包（约 118MB，来自 XingYunStar/NapCatQQ 归档，镜像优先、校验 sha256）并解压到数据目录的 `napcat/`；Ubuntu/Debian Linux x64 下载 Linux QQ 3.2.28 便携版与 NapCat.Shell v4.18.42（约 204MB，来自 zydou/QQ-Linux 与 XingYunStar/NapCatQQ 归档，均校验 sha256）并解压到 `data/napcat/linux/`，同时检查运行依赖（缺 Xvfb/QQ 共享库时会尝试用 `apt-get` 安装，需要 root 或免密 sudo）。两者都会写好启用本机 `127.0.0.1:3001` 的 OneBot 11 WebSocket 配置；
2. 点「启动 NapCat」，页面会出现登录二维码；用手机 QQ 扫这个码登录**机器人 QQ 小号**（登录与验证码只在 NapCat 完成，控制台不保存 QQ 密码）。登录成功后会把该 QQ 记到本机 NapCat 配置里，之后重启或更新会优先自动快速登录（Windows 传 `-q`，Linux 通过 `NAPCAT_QUICK_ACCOUNT`）；登录数据单独放在 `data/napcat/profile/`（Linux 为 `data/napcat/linux/profile/`），不和电脑上的桌面 QQ 共用（升级到带独立登录目录的版本后第一次仍需先扫一次码；登录记录失效或触发设备验证时也会回退二维码，失败原因会显示在控制台和终端）；
3. 登录成功后控制台会自动切到使用该 OneBot 连接的 QQ 协议适配器，不用手改 `config.json`。

**其他系统或想自己管理 NapCat**：

1. 按 NapCat 文档安装并登录机器人 QQ；
2. 在 NapCat「网络配置」里添加 **WebSocket 服务器**（OneBot 11 正向 WebSocket），通常监听 `127.0.0.1:3001`；如设置 token 请记下；
3. 打开控制台「QQ 接入」页，在顶部选择卡点「QQ 协议」（OneBot 11 / NapCat），填 WebSocket 地址（如 `ws://127.0.0.1:3001`）、token（NapCat 没设就留空）和允许私聊的 QQ 号 / 群号 / 主人 QQ 号，先点「测试连接」再「保存并应用」；也可以在项目目录把 `config.example.json` 复制为 `config.json` 手改 `adapter` 与 `access`；
4. 保存后立即切换适配器并开始连接，页面会显示连接状态（顶栏也会变成 `onebot · 已连接/重连中/未连接`），不需要重启；用白名单里的 QQ 私聊机器人，或在群里直接发 `~help` 测试（群消息开头不要带 `@`，指令前缀必须位于最前面）。

**用腾讯官方 QQ 机器人（不需要 NapCat）**：从源码直接运行时，先在项目目录运行 `npm install --omit=dev --no-package-lock` 安装官方 SDK；发布包和 VPS 一键安装已自带 SDK。获取 AppID / AppSecret：用 QQ 登录 [QQ 开放平台](https://q.qq.com/#/apps) → 点「创建机器人」按提示创建，按需在平台里开通私聊 / 群聊能力（新机器人可能要先配置沙箱 / 测试名单）→ 进入机器人的「开发设置 / 开发管理」页复制 AppID，点生成 / 重置 AppSecret 并立刻保存（AppSecret 通常只完整显示一次，丢了只能重新生成；不要截图或发给别人）。然后在控制台「QQ 接入」页点「腾讯官方机器人」选择卡，直接填 AppID 和 AppSecret 并「保存并应用」：AppID 写入配置，AppSecret 单独保存在 `<数据目录>/official-credentials.json`（0600），不写进 `config.json`，页面和接口都不会回显；AppSecret 留空会沿用已保存凭据，更换 AppID 时必须重新填写。也可以改用环境变量 `XIAOYU_BOT_APP_ID` / `XIAOYU_BOT_APP_SECRET` 作为初始值或回退值，页面保存的凭据优先。私聊 / 群白名单要填对应平台的 id：QQ 协议填 QQ 号 / 群号，官方机器人填 32 位十六进制 openid（不能填 QQ 号或群号）。页面上有警戒提醒，别把 AppSecret 截图发给别人或提交到仓库。注意官方机器人群里默认只响应 @ 机器人，全量群消息需在 QQ 开放平台开启相应权限；被动回复有频率限制（单聊约每 60 分钟 4 次、群聊 5 次/60 分钟，群主/管理员更高）。

`access` 默认最安全：未配置白名单时只有 mock 演练可用；真实 QQ 适配器启动后会拒绝未授权用户和群，除非显式 `allowAll` 或填白名单。`QQ 接入`页把 `adapter.accessToken` 与白名单保存在 `config.json`（文件权限 0600），可勾选清除已保存的 token；其他页面的保存不会覆盖已有 token。不要把带 token 的 `config.json` 提交到公开仓库。完整 JSON 示例和排错见 [docs/QUICKSTART.md](docs/QUICKSTART.md) 与 [docs/PLATFORMS.md](docs/PLATFORMS.md)。

**主人 QQ 与权限**：在「QQ 接入」页或 `config.json` 的 `access.ownerUsers` 里填上主人 QQ 号（官方机器人填 openid）后，主人的私聊会自动放行（不用占 `allowedUsers` 名额，也不受 `allowPrivate` 限制），可以在私聊里使用上面提到的 `~主人` / `~插件` / `~指令` 主人指令；群聊里不触发主人指令。插件指令可声明 `permission: "owner"`，这类指令只有主人能触发；被关闭的指令不再响应，也不会出现在公开菜单里。演练聊天（mock）默认视为主人。

## HTML 卡片与 Chromium

`xiaoyubot.miyou` 的 26 类动态卡片（4 张名片、16 类终局战绩、3 类抽卡总览/单池、3 类角色面板）与四游戏日历、`xiaoyubot.hotnews` 热榜、`xiaoyubot.bili-dynamic` 的动态速报、`xiaoyubot.menu` 菜单卡，以及用 `xiaoyu-bot-plugin-sdk/menu-card` 渲染的插件帮助卡，使用内置 HTML/CSS 模板 + 无头 Chromium 截图（含底图、角色/卡面图与 ZCOOL 字体）。

- Windows 与 macOS 会自动识别已安装的 Chrome、Chromium 或 Edge（Edge 需 Chromium 内核）；Linux 需安装 `chromium` 或 `google-chrome`，也可用 `CHROME_BIN` 指定路径。
- 部署时没装 Chromium：启动时终端会提醒安装；受影响指令的回复和日志也会带上安装提示（Linux 可装系统 `chromium`、运行 `npx playwright install chromium`，或设置 `CHROME_BIN`），装好后重启即可。
- 缺少 Chromium、截图失败或 `XIAOYU_DISABLE_HTML_CARD=1` 时：日历、热榜回退纯 Node.js 文字卡，菜单回退文字菜单，插件帮助卡（`~群管`、`~来帮助`、`~ai 帮助`）回退文字用法；`xiaoyubot.miyou` 的 15 类（4 张名片、原神深渊/剧诗/幽境、崩铁四终局、绝区零式舆防卫战、3 类抽卡记录）回退文字卡。原神/崩铁/绝区零角色面板与绝区零危局/拟境/爬塔/临界推演/启幕编演/枯萎苗圃/迷失之地/迷宫诡域共 11 类目前只有 HTML 版，缺 Chromium 时会提示安装后重试。
- 截图共用常驻 Chromium（空闲 120 秒自动关闭，崩溃自动重启），支持多卡并行与内存 LRU 缓存；并发、空闲与缓存可用 `XIAOYU_SHOT_MAX_CONCURRENCY`、`XIAOYU_SHOT_IDLE_MS`、`XIAOYU_HTML_CACHE_MAX_ENTRIES`、`XIAOYU_HTML_CACHE_MAX_MB` 调整（见 [docs/CONFIGURATION.md](docs/CONFIGURATION.md)）。

素材来源与授权见 [NOTICE](NOTICE) 与各插件的 `NOTICE.md`。

## 截图

<details>
<summary>展开查看控制台与指令截图（来自维护者自用的「小鱼驾驶舱」，不在本仓库内）</summary>

以下截图来自小鱼自己正在使用的小鱼驾驶舱（维护者自用的管理面板，不包含在本仓库里；本仓库自带控制台可在启动后打开 `/console/` 体验）：

| 驾驶舱首页 | 定时任务 |
|---|---|
| ![驾驶舱首页](website/screenshots/cockpit-home.png) | ![定时任务](website/screenshots/cockpit-tasks.png) |

| 插件管理 | 手机端自适应 |
|---|---|
| ![插件管理](website/screenshots/cockpit-plugins.png) | ![手机端驾驶舱](website/screenshots/cockpit-mobile.png) |

指令截图来自维护者正在用的机器人（QQ 号、UID 和昵称已打码）：

| 指令菜单（节选） | 原神抽卡记录 |
|---|---|
| ![指令菜单（节选）](website/screenshots/command-menu.webp) | ![原神抽卡记录](website/screenshots/command-genshin-gacha.webp) |

| 崩铁抽卡记录 | 绝区零角色面板 |
|---|---|
| ![崩铁抽卡记录](website/screenshots/command-hsr-gacha.webp) | ![绝区零角色面板](website/screenshots/command-zzz-panel.webp) |

</details>

## 写一个插件

```bash
node scripts/create-plugin.mjs ../my-plugin --id local.echo --name "示例回显"
cd ../my-plugin && node --test test/plugin.test.mjs
```

把插件目录放进 `plugins/`，在控制台「插件」页启用即可。最小插件是一个 `index.mjs` 加一个 `plugin.json`，示例和完整 API 见 [docs/PLUGIN_API.md](docs/PLUGIN_API.md)；做新的游戏插件直接看 [docs/DEVELOP_GAME_PLUGIN.md](docs/DEVELOP_GAME_PLUGIN.md)。其他游戏（明日方舟、蔚蓝档案、碧蓝航线、鸣潮等）不要求官方开发，欢迎按插件 API 自己写，或开 Issue 提需求与数据源。

想让别人也能在控制台插件市场里搜到：给插件补一个 `package.json`（`name` 以 `xiaoyu-bot-plugin-` 开头，`keywords` 包含 `xiaoyu-bot-plugin`，`dependencies` 只依赖 `xiaoyu-bot-plugin-sdk`，`files` 只带运行所需文件），`npm publish --access public` 后即可在「插件」页的「其他」或对应分类里安装；`plugin.json` 可写可选的 `category` 指定分类。也可以把 GitHub Release 压缩包（zip / tar.gz）登记到 [索引仓库](https://github.com/little-yuxi/xiaoyu-bot-plugin-market) 的 `community.json`（由官方索引收录展示，标注「来自社区」）。详见 [docs/PLUGIN_API.md](docs/PLUGIN_API.md) 的「发布到插件市场」一节。

官方插件已拆分为独立仓库并发布 npm 包：`xiaoyu-bot-plugin-miyou`（米游小管家，AGPL-3.0-only）、`xiaoyu-bot-plugin-bili-dynamic`（B 站动态）、`xiaoyu-bot-plugin-hotnews`（今日热搜）、`xiaoyu-bot-plugin-pixiv`（来点二次元）、`xiaoyu-bot-plugin-groupadmin`（群管小助手）、`xiaoyu-bot-plugin-ai`（AI 聊天）。公共卡片素材与无头截图等工具抽成 `xiaoyu-bot-plugin-sdk`，源码在本仓库 `sdk/`、独立发版；旧版 0.6.0 里一仓多包的 `xiaoyu-bot-plugins` 仓库已停止维护。本体不再依赖官方插件，首次启动 0.7.0 时会自动把 0.6.0 已装的官方插件迁移到插件市场目录并保留原来的启用 / 停用状态（指令菜单改为内置）；插件数据仍在 `data/plugins/`，ID 沿用 `xiaoyubot.*`。

插件原则：不想要的插件可以在控制台关闭，指令、事件、页面、定时任务全部停用，数据保留；卸载目录即移除代码，但不会自动删数据；插件只能使用 manifest 声明的权限；命令、页面、素材和存储都带插件命名空间。

## 数据与配置

| 路径 | 内容 |
|---|---|
| `config.json`（或 `XIAOYU_BOT_CONFIG`） | 基础配置；控制台「自定义」与插件开关会保存到这里（不写管理员令牌；保留磁盘上已有的 `adapter.accessToken`）；「QQ 接入」页会更新 `adapter` 与 `access`（含 token，0600） |
| `data/admin-token`（位于 `XIAOYU_BOT_DATA_DIR`） | 管理员口令（0600）；可由控制台修改，存在时优先于 `XIAOYU_BOT_ADMIN_TOKEN`；两者都没有时，第一次打开控制台会要求设置口令 |
| `data/napcat/`（一键接入时） | Windows 一键接入下载的 NapCat 便携版；`data/napcat/linux/` 为 Linux x64 的便携 QQ + NapCat。配置：`webui.json`（仅 127.0.0.1:6099，0600）、`onebot11.json`（启用本机 127.0.0.1:3001 的 OneBot 11 WS 服务器）、`profile/`（QQNT 独立的登录数据目录，不和桌面 QQ 共用登录库） |
| `data/plugins/<plugin>.json` | 插件存储（`ctx.storage`，每个插件一个 JSON 文件） |
| `data/assets/<plugin>/` | 插件素材（`ctx.assetDir()`） |
| `data/plugin-market/` | 插件市场安装的官方和第三方插件（`plugins/<包名>/`）、`tmp/` 临时目录与 `node_modules/xiaoyu-bot-plugin-sdk` 软链；更新 / 卸载只动这里，内置和本地 `plugins/` 插件不受影响 |
| `data/card-art/` | 指令卡片自定义背景图片与索引（含自定义图片和已删除内置背景记录；控制台「自定义 → 指令卡片背景」上传/删除；随数据目录一起备份） |
| `data/sessions.json` | 控制台登录会话（只保存会话 id 的 sha256，0600），重启后会话保留；登出会让对应会话立即失效 |
| `/opt/xiaoyu-bot/{releases,current,previous}` | 一键安装的版本目录与软链接（`current` 为当前版，`previous` 为上一版；`data/`、`config.json`、`.env` 与版本目录分离，更新时保留） |

常用环境变量：`XIAOYU_BOT_HOST`（设了就固定监听地址，控制台里的「开启手机访问」开关会变成不可切换）、`XIAOYU_BOT_PORT`、`XIAOYU_BOT_ADMIN_TOKEN`、`XIAOYU_BOT_HOME`、`XIAOYU_BOT_CONFIG`、`XIAOYU_BOT_DATA_DIR`（旧 `XIAOYU_BOT_DATA` 仍兼容）、`XIAOYU_BOT_ADAPTER`、`XIAOYU_BOT_UPDATE_URL`、`XIAOYU_BOT_INSTALL_DIR`、`XIAOYU_PLUGIN_REGISTRY`（插件市场优先使用的 npm 源，请求失败或没有结果时回退 `registry.npmjs.org` / `registry.npmmirror.com`）、`XIAOYU_PLUGIN_MARKET_INDEX`（覆盖插件市场索引地址，多个用英文逗号分隔；不设时读索引仓库的 jsDelivr / raw GitHub 地址，都失败就退回 npm 关键词搜索）。完整默认值、配置字段与跨系统写法见 [docs/CONFIGURATION.md](docs/CONFIGURATION.md)。

## 主题和自定义

控制台「自定义」可改名称、英文名、标语、页脚、强调色、背景、卡片色、文字色、圆角、指令前缀和页脚。颜色值做 `#rrggbb` 白名单校验，字体字符串禁止 `;{}<>` 注入；主题通过 CSS 变量应用，控制台和插件页面共享。下方「指令卡片背景」可为指令菜单、活动日历与今日热榜的共享卡片选随机/固定背景，启用或停用内置底图（内置 64 张），内置与自定义背景都可以删除（内置删除后可用「恢复已删除内置」找回，删除记录与自定义图片保存在 `<数据目录>/card-art/`），并上传自定义背景（`jpg`/`png`/`webp`，单张 ≤8MB，保存后立即生效）。

## 更新

推荐用 **VPS 一键安装脚本 + 控制台「软件更新」页**：一键安装后由看护进程托管，控制台可以检查更新、点一次按钮完成下载、校验、切换、重启和健康检查；新版本启动失败会自动切回上一版，也可以手动回滚。更新只替换程序，`data/`、`config.json`、`.env` 和素材不受影响。更新期间机器人会短暂离线重启（QQ 重连），如果不是可重启的托管安装（直接 `node src/cli.mjs start`、Docker、PaaS 等），页面只提供版本检查并显示对应提示，不会强行自动更新；Docker 用户请更新镜像，源码用户 `git pull` 后重启。

命令行仍然保留，可用于脚本或排查：

```bash
node src/cli.mjs update check
node src/cli.mjs update apply --dir ~/.xiaoyu-bot/app
node src/cli.mjs update rollback --dir ~/.xiaoyu-bot/app
```

默认更新清单地址是 `https://github.com/little-yuxi/xiaoyu-bot/releases/latest/download/update.json`，可在 `config.json` 的 `update.manifestUrl` 或 `XIAOYU_BOT_UPDATE_URL` 覆盖。更新包会校验 sha256、解压校验 `package.json` 版本、原子切换并保留上一版可回滚；更新包已内置运行依赖（含可选 QQ 官方 SDK），不含按需下载的游戏素材。维护者打包发布使用 `scripts/make-release.mjs`，需要把生成的 `xiaoyu-bot-<版本>.tar.gz` 和 `update.json` 一起上传到对应 GitHub Release；安卓 App 有变化时，把 `android/` 构建出的 `xiaoyu-bot-console.apk` 一起上传到对应 Release（控制台下载按钮固定读取最新 Release 的这个文件名）。旧源码目录可以重新运行一键安装脚本迁移：自动停服务、备份旧文件到 `legacy-backup-*`，保留 `data/`、`config.json`、`.env`。

## 游戏素材包（按游戏按需下载）

游戏素材不再随启动自动下载整包，改为按游戏拆成 5 个素材包，登记在 `scripts/assets-meta.json`（schema 2），文件发布在 GitHub Release `assets-2`：

| 素材包 | 约大小 | 内容（解压后位于 `<数据目录>/game-assets/`） |
|---|---|---|
| 公共底座 `common` | 10.8 MB | 米游社共享素材（卡片底图、字体、地区图、模板、许可文件）、攻略清单 `manifest.json`、图鉴/攻略 `NOTICE.md` |
| 原神 `gs` | 296.1 MB | 图鉴 4 类 + 攻略卡 + 米游社原神立绘/抽卡图标 |
| 崩坏：星穹铁道 `sr` | 127.1 MB | 图鉴 3 类 + 攻略卡 + 米游社立绘 |
| 绝区零 `zzz` | 20.0 MB | 攻略卡 + 米游社立绘 |
| 星布谷地 `xbgd` | 244.3 MB | 图鉴 6 类 |

- 控制台「插件」页对应游戏分类可查看安装状态、下载进度，按游戏安装或卸载；主人在私聊里可发 `~下载 原神` 触发下载（也认 `崩铁` / `绝区零` / `星布谷地` / `gs` / `sr` / `zzz` / `xbgd`），`~卸载 原神` 卸载，`~游戏包` 查看清单和安装状态。
- 装任一游戏包会自动带上公共底座（队列里先下公共底座）；装好游戏包后自动启用它实际有素材的功能插件（原神/崩铁四种都启用；绝区零不启用图鉴，星布谷地不启用攻略；米游社与日历四个游戏都有），卸掉最后一个游戏包会自动关掉四个游戏插件，公共底座先卸载会被拒绝并提示先卸游戏包。
- 下载前会测速选源：候选源包括 `gh-proxy.com`、`ghproxy.net` 镜像和 GitHub 直连，自动优先用最快的可用源；可设 `XIAOYU_ASSETS_MIRRORS` 提供自己的镜像列表，也可设 `XIAOYU_ASSETS_BASE_URL` 指到自己的镜像站，`XIAOYU_ASSETS_MIRROR=off` 只用直连。支持 HTTP Range 的安装包会按 1 MiB 分片、默认 4 路并发，断线后从已下载的分片续传；连续 30 秒没有新数据会自动换源。文件仍会校验大小与 sha256，校验通过后解压到 `<数据目录>/game-assets/<插件 id>/`，安装记录写入 `<数据目录>/asset-packs.json`。
- 旧版 `plugins/official.*/assets/` 里的整包素材仍会被当作「已装公共底座」识别，无需重下；新装的游戏素材放在数据目录，不再写进插件源码目录。
- 没开对应游戏开关（或没装素材包）时，相关指令会回复提示（去控制台点米游小管家卡片「设置」→「游戏开关」打开并下载，或主人私聊 `~下载 <游戏>`），不会直接报错。
- 维护者更新素材：`node scripts/pack-assets.mjs --publish`（需 `GITHUB_TOKEN`）默认从同级的 `../xiaoyu-bot-plugin-miyou` 读取素材，重新打包 5 个素材包、上传 GitHub Release `assets-2` 并更新 `scripts/assets-meta.json`；米游小管家仓库保留 `scripts/fetch-assets.mjs` 拉取开发素材到 `assets/{miyoushe,calendar,catalog,guide}`，正常启动不会自动调用，也不会后台预下载。

## 目录结构

```
src/           核心：配置、日志、调度、存储、插件宿主、HTTP/控制台、更新器、看护进程、适配器
android/       可选安卓控制台 App 的构建配置、图标与本地引导页（引导页扫码使用 html5-qrcode）
src/asset-packs.mjs 按游戏素材包管理：元数据、下载校验、解压、按需安装/卸载与素材根映射
src/plugin-market.mjs 插件市场：npm 搜索、下载校验、两段确认安装、更新、卸载
src/napcat.mjs 控制台 Windows / Linux x64 一键接入：按宿主系统下载/校验/解压/启动 NapCat（Linux 另带便携 QQ 与 Xvfb），登录后自动写 OneBot 11 配置
src/web/       无构建步骤的控制台页面（含 uqr 二维码渲染库）
builtin/plugins/ 随本体内置的插件（目前只有指令菜单）
sdk/           插件 SDK 源码（独立 npm 包 xiaoyu-bot-plugin-sdk）
plugins/       本地自写插件目录（可选，默认空；官方插件从插件市场安装）
assets/        公共卡片素材（字体、随机底图、热榜背景；插件通过 SDK 读取）
tests/         Node 内置测试
examples/      可复制示例（community.ai-chat 等）
scripts/       冒烟测试、插件脚手架、发布打包、素材、密钥扫描
docs/          新手指南、指令手册、架构、插件 API、部署与发布记录
website/       项目静态网站（可独立部署）
deploy/        Docker Compose / Nginx 示例
```

## 文档

- [新手教程：从零到第一条指令](docs/QUICKSTART.md)
- [指令手册（含别名）](docs/COMMANDS.md)
- [各系统使用指南](docs/PLATFORMS.md)
- [配置与环境变量](docs/CONFIGURATION.md)
- [部署指南](docs/DEPLOY.md)
- [架构说明](docs/ARCHITECTURE.md)
- [插件 API](docs/PLUGIN_API.md)
- [控制台 API（前端拆分接口约定）](docs/CONSOLE_API.md)
- [游戏插件开发指南](docs/DEVELOP_GAME_PLUGIN.md)
- [接入 AI 与 DSH](docs/INTEGRATIONS.md)
- [安卓控制台 App 构建说明](android/README.md)
- [发布与开源检查清单](docs/CHECKLIST.md)（维护者内部清单）
- [服务器演练记录](docs/REHEARSAL.md)（2026-12-20 历史记录）
- [安全策略](SECURITY.md) · [参与贡献](CONTRIBUTING.md) · [行为准则](CODE_OF_CONDUCT.md) · [第三方声明](NOTICE)

## 声明与许可

本项目与米哈游及其旗下游戏官方没有任何关联，也不是腾讯 QQ 官方产品；仅用于学习、娱乐和自托管，不提供任何收费服务。游戏图片、角色、名称等素材版权归原权利人所有，素材来源与授权见 [NOTICE](NOTICE) 及各插件的 `NOTICE.md`；若有内容侵犯权益，请联系删除整改。

本仓库代码以 [Apache License 2.0](LICENSE) 发布（`sdk/` 同为 Apache-2.0）。官方插件在各自独立仓库：米游小管家 `xiaoyu-bot-plugin-miyou` 因绝区零评分规则派生自 ZZZ-Plugin，按 AGPL-3.0-only 发布（见其仓库的 LICENSE-AGPL-3.0.txt）；`xiaoyu-bot-plugin-bili-dynamic` 与 `xiaoyu-bot-plugin-hotnews` 为 Apache-2.0。参考项目与感谢名单见 [NOTICE](NOTICE)。请不要把自己的 QQ 登录凭据、Cookie、私人截图提交到仓库。
