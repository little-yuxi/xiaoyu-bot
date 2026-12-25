# 小鱼机器人 XiaoyuBot

一个使用 OneBot 11 协议、基于 Node.js 的米游游戏 QQ 群娱乐机器人，支持签到、抽卡记录、角色面板、攻略卡、热榜和图鉴查询等 20 余种功能，还带菜单、骰子和随机图库，可以大大丰富你的 QQ 体验或群活跃度，欸嘿。

推荐使用 [NapCat](https://napneko.github.io/) 作为 QQ 前端（任意 OneBot 11 正向 WebSocket 实现均可）；只需 Node.js 22.14+，不需要安装 npm 依赖，也不需要数据库，Windows、macOS、Linux 都能直接运行。安装与配置只需要少量命令行操作，跟着教程，计算机小白也能在半小时内完成配置，进行愉快的玩耍。自带网页控制台，手机也能管理；AI 和 DSH 都是可选项，不装也能完整使用内置功能。

> 状态：**0.3.6 开源预览版**（2026-12-20 公开）。核心与插件契约会继续演进，接口可能调整；欢迎在 Issue 里一起把它磨稳。
> 更名记录：**鱼舱 YuCabin** → **米游鱼舱 MiyouCabin** → **小鱼机器人 XiaoyuBot**（2026-12-20 定名）；仓库、包名与环境变量前缀同步更新，旧环境变量前缀继续兼容。

仓库：<https://github.com/little-yuxi/xiaoyu-bot>

更新日志：<https://github.com/little-yuxi/xiaoyu-bot/blob/main/CHANGELOG.md>

<img src="website/qr-github.svg" width="120" height="120" alt="扫码打开小鱼机器人 GitHub 仓库">

## 声明

本项目与米哈游及其旗下游戏官方没有任何关联，也不是腾讯 QQ 官方产品；仅用于学习、娱乐和自托管，不提供任何收费服务。游戏图片、角色、名称等素材版权归原权利人所有，素材来源与授权见 [NOTICE](NOTICE) 及各插件的 `NOTICE.md`；若有内容侵犯权益，请联系删除整改。

## 截图

以下截图来自小鱼自己正在使用的「小鱼驾驶舱」（维护者自用的管理面板，不包含在本仓库里；本仓库自带控制台可在启动后打开 `/console/` 体验）：

| 驾驶舱首页 | 定时任务 |
|---|---|
| ![驾驶舱首页](website/screenshots/cockpit-home.png) | ![定时任务](website/screenshots/cockpit-tasks.png) |

| 插件管理 | 手机端自适应 |
|---|---|
| ![插件管理](website/screenshots/cockpit-plugins.png) | ![手机端驾驶舱](website/screenshots/cockpit-mobile.png) |

### 指令截图

以下截图来自小鱼自己正在用的机器人（QQ 号、UID 和昵称已打码）：

| 指令菜单（节选） | 原神抽卡记录 |
|---|---|
| ![指令菜单（节选）](website/screenshots/command-menu.webp) | ![原神抽卡记录](website/screenshots/command-genshin-gacha.webp) |

| 崩铁抽卡记录 | 绝区零角色面板 |
|---|---|
| ![崩铁抽卡记录](website/screenshots/command-hsr-gacha.webp) | ![绝区零角色面板](website/screenshots/command-zzz-panel.webp) |

控制台可在本地 `node src/cli.mjs start` 后通过 `/console/` 直接体验；`~菜单` 卡片会按当前启用的插件动态生成。

## 为什么是小鱼机器人：米游优先、插件驱动、轻、可控

- **轻装上阵**：Node.js 22.14+ 一个命令就能启动；**0 个运行时 npm 依赖、无数据库、无前端构建**，不装 Docker 也能跑。
- **自带网页管理**：`/console/` 一个页面搞定登录、状态总览、插件开关、插件页、品牌/主题自定义、管理员口令、更新检查和 mock 演练；手机自适应，支持安装为 **PWA**。
- **真·插件化**：菜单、骰子、素材图鉴都是插件，官方功能也不例外；每个插件用 `plugin.json` 声明权限与贡献点，支持禁用/卸载/替换，配套脚手架、权限校验、测试模板和开发文档。
- **自己的调度器**：cron 与间隔任务由核心调度，插件停用/卸载自动取消；**不依赖 AI 或 DSH**。
- **数据与品牌自己掌握**：本地 JSON 与素材目录、OneBot 11/NapCat 接 QQ，可选 AI/DSH；代码以 Apache-2.0 为主（`official.miyoushe` 插件为 AGPL-3.0），配置/口令/插件数据不进仓库。
- **更新有后路**：发布清单 sha256 校验、临时目录校验后原子切换、保留 `previous`，一行命令回滚。

## 现在就能用的功能（0.3.6，不画饼）

| 能力 | 当前仓库可直接用/已验证 |
|---|---|
| 群指令（米游插件迁入后为主） | 当前：`~help`、`~status`、`~dice 2d6`、`~gallery`（随机素材、示例图鉴页）、`~日历 原神`、`~女皇攻略`、`~星海巡航`、`~若陀龙王`、`~热搜`；官方米游插件已迁入并可运行（详见「内置插件」） |
| 网页控制台 | 登录、状态总览、插件启停、插件页面、主题/品牌自定义、管理员口令修改、更新检查、mock 聊天、PWA 安装/离线壳 |
| 插件内核 | `plugin.json` 权限声明与校验、事件/指令/页面/Web 路由/资源、`ctx.storage`（含并发安全的原子 `update`）、`ctx.config`、脚手架、模板测试、启停与卸载 |
| 调度 | cron（数字/范围/步长）与间隔任务，插件停用自动取消 |
| 适配器 | mock 适配器；OneBot 11 正向 WebSocket 适配器（离线归一化测试已通过；真实 QQ 全链路联调仍待完成） |
| 素材/卡片 | 官方图鉴示例含 6 张自绘 SVG 与随机抽图；插件可用 `ctx.sendImage` 发图；官方插件的 HTML 卡片自带模板与无头 Chromium 截图逻辑，并保留文字卡回退 |
| 更新/部署 | sha256 更新清单、原子切换、回滚；Docker/Compose、nginx 示例、Windows/macOS/Linux/WSL 文档、GitHub Actions |
| AI/DSH（可选） | OpenAI 兼容 AI 插件示例；DSH 宿主 bundle 启动/停止小鱼机器人；DSH 消息桥方案文档 |

**能做成什么**：把上面这些底座接上插件，就能做群聊小工具、签到/提醒、定时推送、数据查询、图文卡片、本地素材图鉴和群内小游戏；官方正在把自用的米哈游系游戏插件迁入这套接口，其他游戏/玩法欢迎社区来写。

## 当前重点：米哈游游戏插件

小鱼机器人先服务米哈游旗下游戏的 QQ 群日常，官方路线聚焦 **原神 / 崩坏：星穹铁道 / 绝区零**（以及后续米游）。规划与陆续迁入的官方插件能力：

- 每日签到、米游社动态/公告推送、版本与活动提醒（`official.miyoushe` 已提供扫码绑定、原神/崩铁/星布谷地每日签到 `~签到`、原神旅人名片 `~原神名片` / `~原神`、原神深渊战绩 `~原神深渊` / `~深渊`、原神幻想真境剧诗战绩 `~原神剧诗` / `~剧诗`、原神幽境危战战绩 `~原神幽境` / `~幽境`、崩铁混沌回忆/虚构叙事/末日幻影/异相仲裁战绩 `~崩铁混沌` / `~崩铁虚构` / `~崩铁末日` / `~崩铁异相`、崩铁开拓者名片 `~崩铁名片` / `~星铁名片`、绝区零式舆防卫战战绩 `~绝区零深渊` / `~绝区零式舆`、绝区零危局强袭战/拟境湮灭战/拟真鏖战试炼战绩 `~绝区零危局` / `~绝区零拟境` / `~绝区零爬塔`、绝区零绳匠名片 `~绳匠`、星布谷地种星人名片 `~杏鲍菇名片` / `~星布谷地名片`、原神抽卡记录 `~原神抽卡记录`、崩铁抽卡记录 `~崩铁抽卡记录` / `~星铁抽卡记录` 与绝区零抽卡记录 `~绝区零抽卡记录` 及动态原神/崩铁/绝区零角色面板 `~角色名 [UID]`）；
- 今日热榜（`~热搜`，B站综合热门 + 知乎实时热榜）；
- 抽卡记录（`official.miyoushe` 已提供 `~原神抽卡记录`、`~崩铁抽卡记录` / `~星铁抽卡记录` 与 `~绝区零抽卡记录` 的总览/单池与缓存合并）、原神旅人名片、原神深渊战绩、原神幻想真境剧诗与幽境危战战绩、崩铁混沌回忆/虚构叙事/末日幻影/异相仲裁战绩、崩铁开拓者名片、绝区零式舆防卫战战绩、绝区零危局强袭战/拟境湮灭战/拟真鏖战试炼战绩、绝区零绳匠名片、星布谷地种星人名片与原神/崩铁/绝区零角色面板；
- 角色、武器/光锥、圣遗物/遗器、怪物、深渊/幽境/剧诗、料理等图鉴与查询（`official.catalog` 已提供原神武器、圣遗物、料理、怪物，崩铁光锥、遗器、怪物与星布谷地六类图鉴）；
- 角色面板、名片、抽卡/深渊/料理卡片与个人素材图鉴。

**如实说明**：当前仓库里已经可运行的是核心、控制台、调度、更新和 8 个官方插件（`official.menu` / `official.dice` / `official.gallery` / `official.calendar` / `official.guide` / `official.catalog` / `official.hotnews` / `official.miyoushe`）。`official.calendar` 是第一个迁入的米游游戏插件，支持原神、崩坏：星穹铁道、绝区零、星布谷地四个游戏的活动日历；`official.guide` 提供原神、崩坏：星穹铁道、绝区零的角色攻略卡；`official.catalog` 已提供原神武器、圣遗物、料理、怪物，崩铁光锥、遗器、怪物与星布谷地六类图鉴卡；`official.hotnews` 提供 B站与知乎热榜卡片（`~热搜`）；`official.miyoushe` 提供米游社账号扫码绑定、每日签到、原神旅人名片、原神深渊战绩、原神幻想真境剧诗战绩、原神幽境危战战绩、崩铁混沌回忆/虚构叙事/末日幻影/异相仲裁战绩、崩铁开拓者名片、绝区零式舆防卫战战绩、绝区零危局强袭战/拟境湮灭战/拟真鏖战试炼战绩、绝区零临界推演/启幕编演/枯萎苗圃/迷失之地/迷宫诡域战绩、绝区零绳匠名片、星布谷地种星人名片、原神/崩铁/绝区零角色面板（按角色名动态触发，如 `~甘雨`、`~甘雨197924318`、`~流萤`、`~艾莲`；崩铁艾莲/耀嘉音与绝区零重名，可用 `~崩铁艾莲` / `~崩铁耀嘉音`，只用自己的绑定）与原神/崩铁/绝区零抽卡记录（`~扫码绑定`、`~签到`、`~解除绑定`、`~原神名片`、`~原神`、`~原神深渊`、`~原神剧诗`、`~原神幽境`、`~崩铁混沌`、`~崩铁虚构`、`~崩铁末日`、`~崩铁异相`、`~崩铁名片`、`~星铁名片`、`~绳匠`、`~杏鲍菇名片`、`~星布谷地名片`、`~原神抽卡记录`、`~崩铁抽卡记录` / `~星铁抽卡记录`、`~绝区零抽卡记录`、`~绝区零深渊`、`~绝区零危局`、`~绝区零拟境`、`~绝区零爬塔`、`~绝区零临界推演`、`~绝区零启幕编演`、`~绝区零枯萎苗圃`、`~绝区零迷失之地`、`~绝区零迷宫诡域`、`~角色名 [UID]`；签到覆盖原神、崩铁与星布谷地），绑定 Cookie、抽卡缓存与名片数据只保存在插件私有存储；更多米哈游游戏插件还在从作者自用实现逐步整理、补测试并迁入这套插件接口，欢迎在 Issue 里认领或提建议。不会把“还在迁移”写成“已经可用”。

**动态卡片外观与运行条件（2026-12-24 返工，2026-12-25 补齐旧插件）**：`official.miyoushe` 的 26 类动态卡片（4 张名片、16 类终局战绩、3 类抽卡记录与 3 类动态角色面板（原神/崩铁/绝区零）），以及 `official.calendar` 的四游戏活动日历（原神含深境螺旋/幻想真境剧诗/幽境危战三个深渊重点块）、`official.hotnews` 的 B站/知乎热榜和 `official.menu` 的 `~help` 指令菜单卡片，已按维护者自用版样式，改为内置 HTML/CSS 模板 + 无头 Chromium 截图（含底图、角色/卡面图与 ZCOOL 字体；指令菜单按当前启用插件动态生成，群友都能用）。Windows 与 macOS 会自动识别已安装的 Chrome、Chromium 或 Edge（Edge 需 Chromium 内核），也可设置 `CHROME_BIN`；Linux 需安装 `chromium` / `google-chrome`（如 `sudo apt install chromium`），或设置 `CHROME_BIN`。找不到 Chromium、截图失败或 `XIAOYU_DISABLE_HTML_CARD=1` 时，`official.calendar` 与 `official.hotnews` 自动回退内置纯 Node.js 文字卡，`official.menu` 回退文字菜单，`official.miyoushe` 原有 15 类（4 张名片、原神深渊/剧诗/幽境、崩铁四终局、绝区零式舆防卫战、3 类抽卡记录）回退纯 Node.js 文字卡；米游社的原神/崩铁/绝区零角色面板与绝区零危局/拟境/爬塔/临界推演/启幕编演/枯萎苗圃/迷失之地/迷宫诡域共 11 类目前只有 HTML 版，缺 Chromium 时会提示安装后重试。截图共用一份常驻 Chromium（空闲 120 秒自动关闭，崩溃/断连自动重启并重试一次），支持多张卡片并行出图、相同 HTML 命中内存 LRU 缓存，并减少轮询与固定等待；`~热搜` 的 B站/知乎两张卡并行渲染。并发上限与缓存大小可用 `XIAOYU_SHOT_MAX_CONCURRENCY`（默认 3）、`XIAOYU_SHOT_IDLE_MS`（默认 120000）、`XIAOYU_HTML_CACHE_MAX_ENTRIES`（默认 24）、`XIAOYU_HTML_CACHE_MAX_MB`（默认 64）调整。素材来源与授权见 `NOTICE` 与各插件 `NOTICE.md`。

**其他游戏（明日方舟、蔚蓝档案、碧蓝航线、鸣潮等）不要求官方开发**：欢迎任何人按插件 API 自行实现游戏插件，或开 Issue 提需求、贴数据和接口资料；也可以先不写代码，只把需求/公开数据源整理成 Issue。插件无需接入 AI 或 DSH，核心只认插件契约。最小示例见 [docs/DEVELOP_GAME_PLUGIN.md](docs/DEVELOP_GAME_PLUGIN.md)。

## 它是什么 / 不是什么

- **是**：可自托管的插件化群助理底座、可自定义网页控制台、插件/调度/素材/发图扩展接口。
- **不是**：通用 LLM 聊天框架、QQ 协议端本身（依赖 OneBot 11 / NapCat）、不强制 DSH、不强制 AI。
- **网页管理**：内建 `/console/` 控制台（纯 HTML/CSS/JS，无前端构建），可安装为 PWA；不需要另发 Android App 才能管理或使用。
- 非官方项目，与腾讯/QQ、米哈游及云崽等项目无隶属或背书关系。

## 快速开始

需要 **Node.js 22.14+**，不需要安装任何 npm 依赖（运行时 0 第三方依赖）。

```bash
cp .env.example .env
# 建议把 XIAOYU_BOT_ADMIN_TOKEN 改成随机长串
node src/cli.mjs start
```

从 git 仓库克隆源码时，首次 `start` 若缺少官方素材会自动下载并解压（约 698 MB，只需联网一次；已有则跳过；也可提前运行 `node scripts/fetch-assets.mjs`）。素材解压到 `plugins/official.*/assets/`，不会提交进 git。使用带素材的发布安装包时素材已内置；通过 DSH 从 GitHub 安装或 Docker 构建时同样自动下载。

Windows PowerShell 把第一行换成 `Copy-Item .env.example .env`，其余相同。`.env` 会在启动时自动读取（已存在的系统环境变量优先）。打开 <http://127.0.0.1:8730/console/>。没设置 `XIAOYU_BOT_ADMIN_TOKEN` 时，首次启动会在数据目录的 `admin-token` 生成口令（默认 `data/admin-token`，权限 600），用 `cat data/admin-token`（Windows 用 `type data\admin-token`）查看，**不要把口令发给别人**。Windows / macOS / Linux / Docker 的具体步骤与差异见 [docs/PLATFORMS.md](docs/PLATFORMS.md)。

登录后可在「自定义 → 管理员口令」修改口令（8–256 位）：新口令写入数据目录 `admin-token` 并立即生效，其他登录会话会失效。口令优先级：启动参数（测试用）> `admin-token` 文件 > `XIAOYU_BOT_ADMIN_TOKEN` 初始值 > 配置/自动生成；环境变量适合做第一次启动的初始口令，控制台修改后以文件为准。

控制台是纯网页，但支持 **PWA 安装**：在 `https://` 域名或本机 `localhost` 打开后，Chrome / Edge 地址栏或页面顶部「安装到桌面」可把它安装成独立窗口 App；Android Chrome 也可以「添加到主屏幕」，iOS Safari 用「分享 → 添加到主屏幕」。无需分发 APK，也不依赖旧的安卓壳。通过纯 HTTP 局域网地址访问时网页功能照常，浏览器可能不提供正式安装/离线能力，详见 [docs/PLATFORMS.md](docs/PLATFORMS.md#网页控制台与安装为-apppwa)。

运行测试与自检：

```bash
node scripts/fetch-assets.mjs  # 首次运行测试前先拉官方素材包（已安装会跳过）
node --test                    # 单元/集成测试
node scripts/smoke-test.mjs    # 端到端冒烟
node scripts/check-secrets.mjs # 密钥/令牌扫描
```

也可以直接在 DeepSeek Harness 里托管小鱼机器人：

```bash
dsh plugin --profile web add github:little-yuxi/xiaoyu-bot
```

安装后 DSH 会启动小鱼机器人并把控制台留在 <http://127.0.0.1:8730/console/>；在配置里把 `autoStart` 设为 `false` 可只保留插件行不启动进程，完整字段见 [docs/DSH_PLUGIN.md](docs/DSH_PLUGIN.md)。不装 DSH 时上面的独立运行方式完全不变。

> DSH 插件只负责托管小鱼机器人进程，不内置 QQ 协议；接入 QQ 仍需[安装 NapCat（或任意 OneBot 11 正向 WebSocket 实现）并按「接入 QQ」一节配置](#接入-qq)。

## 内置插件

| 插件 | 指令 | 说明 |
|---|---|---|
| `official.menu` | `~help`、`~status` | 指令菜单卡片（按当前启用插件动态生成，自用版样式 + Chromium 截图，失败回退文字菜单）、运行状态 |
| `official.dice` | `~dice 2d6` | 掷骰子（NdM） |
| `official.gallery` | `~gallery` | 从素材库随机抽图，并在控制台提供本地图鉴页 |
| `official.calendar` | `~日历 原神`、`~原神日历`（崩铁/星铁、绝区零、星布谷地同理） | 游戏活动、卡池与深渊日历卡片（自用版 HTML 模板 + Chromium 截图，原神含深境螺旋/幻想真境剧诗/幽境危战三个深渊重点块；失败回退纯 Node.js 文字卡） |
| `official.guide` | `~女皇攻略`、`~原神女皇攻略`、`~崩铁流萤攻略`、`~绝区零艾莲攻略` | 原神、崩坏：星穹铁道、绝区零角色攻略卡（293 张预渲染 1360px WebP 成品，约 93 MB，与自用版一致） |
| `official.catalog` | `~雾切`、`~绝缘`、`~仙跳墙`、`~若陀龙王`、`~星海巡航`、`~过客`、`~银鬃近卫`、`~植物 胡萝卜`、`~星布谷地 云果`、`~武器 雾切`、`~圣遗物 绝缘`、`~料理 仙跳墙`、`~怪物 若陀龙王`、`~光锥 星海巡航`、`~遗器 过客`、`~崩铁怪物 银鬃近卫` | 原神武器/圣遗物/料理/怪物、崩铁光锥/遗器/怪物与星布谷地六类图鉴卡（260 + 65 + 1014 + 576 + 172 + 64 + 295 + 265 + 269 + 160 + 1051 + 744 + 11 = 4946 张预渲染 WebP 成品，支持名称/外号直出与显式写法） |
| `official.hotnews` | `~热搜` | B站综合热门与知乎实时热榜卡片（各前 10 条，自用版 HTML 模板 + Chromium 截图，失败回退纯 Node.js 文字卡；接口失败出提示卡） |
| `official.miyoushe` | `~扫码绑定`、`~签到`、`~解除绑定`、`~原神名片`、`~原神`、`~原神深渊`、`~原神剧诗`、`~原神幽境`、`~崩铁混沌`、`~崩铁虚构`、`~崩铁末日`、`~崩铁异相`、`~崩铁名片`、`~星铁名片`、`~绳匠`、`~杏鲍菇名片`、`~星布谷地名片`、`~原神抽卡记录`、`~崩铁抽卡记录`、`~星铁抽卡记录`、`~绝区零抽卡记录`、`~绝区零深渊`、`~绝区零危局`、`~绝区零拟境`、`~绝区零爬塔`、`~绝区零临界推演`、`~绝区零启幕编演`、`~绝区零枯萎苗圃`、`~绝区零迷失之地`、`~绝区零迷宫诡域`、`~角色名 [UID]` | 米游社账号绑定、每日签到（原神 + 崩铁 + 星布谷地）、原神旅人名片（冒险等阶/活跃天数/成就/角色与宝箱、深境螺旋/剧诗/幽境危战、世界探索与展示角色，默认查绑定角色也可带 9 位 UID 查公开战绩；自用 HTML 模板 + Chromium 截图卡（含官方头像/图标/底图，缺 Chromium 自动回退纯 Node 文字卡））、原神深渊战绩（`~原神深渊 [上期]`，`~深渊` 同义；深境螺旋渊星/最深抵达/战斗与获胜次数/胜率、六项战斗排名和第12层每间上下半阵容；自用 HTML 模板 + Chromium 截图卡（含官方头像/图标/底图，缺 Chromium 自动回退纯 Node 文字卡））、原神幻想真境剧诗战绩（`~原神剧诗 [上期]`，`~剧诗` 同义；星章、最佳幕数、圣牌、幻剧之花、总耗时与每幕祝福/敌人/收获/试用助演；自用 HTML 模板 + Chromium 截图卡（含官方头像/图标/底图，缺 Chromium 自动回退纯 Node 文字卡））、原神幽境危战战绩（`~原神幽境 [上期]`，`~幽境` 同义；单人/组队难度与用时、强敌用时和最强一击/最高总伤害及最佳角色、队伍；自用 HTML 模板 + Chromium 截图卡（含官方头像/图标/底图，缺 Chromium 自动回退纯 Node 文字卡））、崩铁混沌回忆/虚构叙事/末日幻影/异相仲裁战绩（`~崩铁混沌 [上期] [UID]` / `~混沌`、`~崩铁虚构` / `~虚构`、`~崩铁末日` / `~末日`、`~崩铁异相` / `~异相`，只用自己的绑定，默认本期也可带上期和 9 位 UID 按公开区服查询；展示总轮次/最高层/难度/得分/祝福/阵容与空状态，自用 HTML 模板 + Chromium 截图卡（含官方头像/图标/底图，缺 Chromium 自动回退纯 Node 文字卡））、崩铁开拓者名片（开拓等级/活跃天数/成就/角色与战利品、混沌回忆/虚构叙事/末日幻影/异相仲裁、展示角色，`~星铁名片` 同义，可带 9 位 UID 查公开战绩；自用 HTML 模板 + Chromium 截图卡（含官方头像/图标/底图，缺 Chromium 自动回退纯 Node 文字卡））、绝区零式舆防卫战战绩（`~绝区零深渊 [上期] [UID]`，`~式舆` 等同义；只用自己的绑定，默认本期或上期/历史，带 8-12 位 UID 按 `prod_gf_cn` 查公开战绩；展示评级/总分/排名与第五至第一防线各间/各队阵容、增益和用时；自用 HTML 模板 + Chromium 截图卡（含官方头像/图标/底图，缺 Chromium 自动回退纯 Node 文字卡））、绝区零危局强袭战/拟境湮灭战/拟真鏖战试炼战绩（`~绝区零危局 [上期] [UID]` / `~绝区零拟境 [上期] [UID]` / `~绝区零爬塔 [UID]`；默认本期，危局/拟境可带上期或历史，爬塔常驻；只用自己的绑定，带 8-12 位 UID 按 `prod_gf_cn` 查公开战绩；展示总览、首领星级/得分/增益/用时、极限模式、赛季积分/MVP/排名与展示代理人；自用 HTML 模板 + Chromium 截图卡，需安装 Chromium）、绝区零绳匠名片（绳匠等级/活跃天数/代理人/邦布/成就、式舆防卫战/危局强袭战/临界推演/启幕编演/拟真鏖战试炼/枯萎苗圃、展示代理人与地区收集，`~绳匠名片` 等为别名，可带 8-12 位 UID 查公开战绩；自用 HTML 模板 + Chromium 截图卡（含官方头像/图标/底图，缺 Chromium 自动回退纯 Node 文字卡））、绝区零临界推演/启幕编演战绩（`~绝区零临界推演 [上期] [UID]` / `~绝区零启幕编演 [上期] [UID]`，只用自己的绑定，默认本期，`上期`/`历史` 查上期；展示评分/排名/结局/首领与阶段战绩、启幕赛季/挑战记录/队伍与羁绊，带 8-12 位 UID 按 `prod_gf_cn` 查公开战绩；自用 HTML 模板 + Chromium 截图卡，需安装 Chromium）、绝区零枯萎苗圃/迷失之地/迷宫诡域战绩（`~绝区零枯萎苗圃 [UID]` / `~绝区零迷失之地 [UID]` / `~绝区零迷宫诡域 [UID]`，常驻玩法；展示执照等级/机略/收集/最高伤害，迷失的矩阵行动/特遣调查/特殊任务，以及迷宫赛季总览/地图撤离率/珍品图鉴/探索记录，带 8-12 位 UID 按 `prod_gf_cn` 查公开战绩；自用 HTML 模板 + Chromium 截图卡，需安装 Chromium）、星布谷地种星人名片（星系/入住天数/露卡树/友邻/万象收藏进度/档案，可带 9 位 UID 查公开名片；`~杏鲍菇卡片`、`~星布谷地卡片` 同义）、原神抽卡记录（总览或角色/武器/常驻/新手/集录单池）、崩铁抽卡记录（总览或角色/光锥/常驻/新手/联动池，`~星铁抽卡记录` 同义）与绝区零抽卡记录（总览或独家/音擎/邦布/常驻/重映/回响单频段；自用 HTML 模板 + Chromium 截图的抽卡卡（含官方底图/图标，缺 Chromium 回退纯 Node 文字卡），绑定与缓存只存插件私有存储） |

默认前缀是 `~`、`/`、`！`、`!`，可在控制台「自定义」里改。

## 写一个插件

```bash
node scripts/create-plugin.mjs ../my-plugin --id local.echo --name "示例回显"
cd ../my-plugin && node --test test/plugin.test.mjs
```

把插件目录放进 `plugins/`，在控制台「插件」里启用。最小插件长这样：

```js
// plugins/local.echo/index.mjs
export default {
  setup(ctx) {
    ctx.command('echo', {
      description: '复读一次',
      handler: async (message, args) => {
        await ctx.reply(message, String(args || '').trim() || '空的');
      },
    });
  },
};
```

```json
{
  "apiVersion": "1.0",
  "id": "local.echo",
  "name": "示例回显",
  "version": "0.1.0",
  "main": "index.mjs",
  "permissions": ["messages:read", "messages:send"]
}
```

完整权限、事件、页面、定时任务、素材和存储 API 见 [docs/PLUGIN_API.md](docs/PLUGIN_API.md)。

想做一个新的游戏插件？直接看 **[docs/DEVELOP_GAME_PLUGIN.md](docs/DEVELOP_GAME_PLUGIN.md)**：从零到能响应 `~yg event` 只要一个 `plugin.json` 和一个 `index.mjs`，不用接 AI，也不用改核心。其他游戏的插件请求/认领也可用仓库的 Issue 模板。

插件原则：

- 不想要的插件可以在「插件」页关闭：它的指令、事件、页面、定时任务全部停用，数据保留；
- 卸载目录即移除代码；卸载不会自动删数据；
- 插件只能使用 manifest 声明的权限，资源 URL、插件路由和富文本输出由核心重新检查；
- 命令、页面、素材和存储都带插件命名空间，避免互相污染。

## 接入 QQ

小鱼机器人不实现 QQ 协议，需要一个 QQ 账号（建议使用小号）和 **NapCat**（或任意 OneBot 11 正向 WebSocket 实现）：

1. 按 [NapCat 文档](https://github.com/NapNeko/NapCatQQ) 安装并登录机器人 QQ；
2. 在 NapCat 的「网络配置」中添加一个 **WebSocket 服务器**（OneBot 11 正向 WebSocket）：Host `127.0.0.1`、Port `3001`（端口可自定）；如果设置了 token，记住它；
3. 在项目目录编辑 `config.json`（没有就从 `config.example.json` 复制）：

```json
{
  "adapter": { "type": "onebot", "wsUrl": "ws://127.0.0.1:3001", "accessToken": "" },
  "access": {
    "allowAll": false,
    "allowPrivate": true,
    "allowedUsers": ["你的QQ号"],
    "allowedGroups": ["你的群号"]
  }
}
```

`access` 默认也是最安全的：未配置白名单时只有 mock 演练可用；真实 QQ 适配器启动后会拒绝未授权用户和群，除非显式设置 `allowAll` 或填白名单。`accessToken` 只从配置/环境读取，`saveConfig` 不会把它写回磁盘。

4. 启动（独立运行或 DSH 插件模式均可），在控制台查看连接状态；用白名单里的 QQ 私聊机器人或群里 @ 它，发送 `~help` 测试。如果连不上，先确认 NapCat 的 WebSocket 服务地址、端口和 token 与 `config.json` 一致。

## 数据与配置

| 路径 | 内容 |
|---|---|
| `config.json`（或 `XIAOYU_BOT_CONFIG`） | 基础配置；控制台「自定义」/插件开关会保存到这里（不写管理员令牌；保留磁盘上已有 `adapter.accessToken`） |
| `data/admin-token`（位于 `XIAOYU_BOT_DATA_DIR`） | 管理员口令（0600）；可由控制台修改，存在时优先于 `XIAOYU_BOT_ADMIN_TOKEN` |
| `data/plugins/<plugin>.json` | 插件存储（`ctx.storage`，每个插件一个 JSON 文件） |
| `data/assets/<plugin>/` | 插件素材（`ctx.assetDir()`） |
| 内存中的会话表 | 控制台会话只在内存，不写入磁盘（重启后需重新登录） |
| `~/.xiaoyu-bot/app/{releases,current,previous}`（可用 `XIAOYU_BOT_INSTALL_DIR`/`--dir` 改） | 更新器原子切换的发布版本目录和软链接 |

环境变量：`XIAOYU_BOT_HOST`、`XIAOYU_BOT_PORT`、`XIAOYU_BOT_ADMIN_TOKEN`、`XIAOYU_BOT_CONFIG`、`XIAOYU_BOT_DATA_DIR`（旧的 `XIAOYU_BOT_DATA` 仍兼容，优先级更低）、`XIAOYU_BOT_UPDATE_URL`、`XIAOYU_BOT_ADAPTER`、`XIAOYU_BOT_INSTALL_DIR`。完整默认值、配置字段与跨系统写法见 **[docs/CONFIGURATION.md](docs/CONFIGURATION.md)**。

## 主题和自定义

控制台「自定义」可改名称、英文名、标语、页脚、强调色、背景、卡片色、文字色、圆角、指令前缀和页脚。所有颜色值都做 `#rrggbb` 白名单校验；字体字符串禁止 `;{}<>` 注入。主题通过 CSS 变量应用，控制台和插件页面共享这些变量。

## 更新

```bash
node scripts/make-release.mjs --out dist --notes "本次更新说明"
node src/cli.mjs update check --manifest dist/update.json
node src/cli.mjs update apply --manifest dist/update.json --dir /opt/xiaoyu-bot/app
node src/cli.mjs update rollback --dir /opt/xiaoyu-bot/app
```

默认更新清单地址是 `https://github.com/little-yuxi/xiaoyu-bot/releases/latest/download/update.json`，指向最新 Release 的 `update.json`，可在 `config.json` 的 `update.manifestUrl` 或 `XIAOYU_BOT_UPDATE_URL` 覆盖；控制台「检查更新」开箱可用。更新清单包含版本、下载地址、sha256、最低版本、说明和频道。下载后会校验 sha256，解压校验 `package.json` 版本，原子切换 `current` 软链接并保留 `previous` 以便回滚。**更新不会自动重启进程**，切换后重启服务生效。从 git 源码部署的用户也可以直接 `git pull` 后重启。

## 官方素材包

`official.catalog`、`official.guide`、`official.miyoushe` 三个插件的预渲染素材（下载约 698 MB，解压约 714 MB）不进 git 历史，统一放在 GitHub Release `assets-1` 的单个素材包 `xiaoyu-bot-assets-20261225.tar.gz` 里：

- 源码使用者运行 `node src/cli.mjs start` 时，检测到素材缺失或 `scripts/assets-meta.json` 更新会自动下载；也可以手动运行 `node scripts/fetch-assets.mjs`，脚本会校验 sha256 后解压到 `plugins/official.*/assets/`；本地已是最新时自动跳过，下载过的包会缓存到 `~/.cache/xiaoyu-bot/assets/`（可用 `XIAOYU_ASSETS_CACHE_DIR` 改位置）。下载失败不会阻止核心启动，会给出重试提示。
- 维护者更新素材后运行 `node scripts/pack-assets.mjs --publish`（需要环境变量 `GITHUB_TOKEN`）：重新打包并上传到 Release、更新 `scripts/assets-meta.json`。素材包文件名不要复用，旧的素材包也请保留，方便旧提交继续下载。
- `scripts/make-release.mjs` 仍会把工作区里的素材一起打进发布安装包，所以带素材的安装包不受影响。

## 目录结构

```
src/           核心：配置、日志、调度、存储、插件宿主、HTTP/控制台、更新器、适配器
src/web/       无构建步骤的控制台页面
plugins/       官方插件（menu/dice/gallery/calendar/guide/catalog/hotnews/miyoushe）
tests/         Node 内置测试
examples/      可复制示例（community.ai-chat 等）
scripts/       冒烟测试、插件脚手架、发布打包、密钥扫描
docs/          架构、插件 API、部署、发布清单与演练记录
website/       项目静态网站（可独立部署）
deploy/        Docker Compose / Nginx 示例
```

## 文档

- [架构说明](docs/ARCHITECTURE.md)
- [插件 API](docs/PLUGIN_API.md)
- [游戏插件开发指南](docs/DEVELOP_GAME_PLUGIN.md)
- [部署指南](docs/DEPLOY.md)
- [配置与环境变量](docs/CONFIGURATION.md)
- [各系统使用指南](docs/PLATFORMS.md)
- [接入 AI 与 DSH](docs/INTEGRATIONS.md)
- [发布与开源检查清单](docs/CHECKLIST.md)
- [服务器演练记录](docs/REHEARSAL.md)
- [安全策略](SECURITY.md) · [参与贡献](CONTRIBUTING.md) · [行为准则](CODE_OF_CONDUCT.md) · [第三方声明](NOTICE)

## 许可证

[Apache License 2.0](LICENSE)。`plugins/official.miyoushe/` 插件的代码因其绝区零评分规则派生自 ZZZ-Plugin，单独按 [AGPL-3.0-only](plugins/official.miyoushe/LICENSE-AGPL-3.0.txt) 发布；仓库其余代码仍为 Apache-2.0，`package.json` 的 `license` 写作 `Apache-2.0 AND AGPL-3.0-only`。官方示例图标和素材已明确许可；不要把你自己的 QQ 登录凭据、cookie、私人截图提交到仓库。第三方素材与许可清单见 [NOTICE](NOTICE) 和该插件的 [NOTICE.md](plugins/official.miyoushe/NOTICE.md)。参考项目与感谢名单见 [NOTICE](NOTICE)。
