# 更新日志

本项目遵循 [Semantic Versioning](https://semver.org/lang/zh-CN/)。

## 0.10.3（2027-01-03）

### 修复

- DSH 插件更新或重启后，不再复用旧版本的小鱼机器人：启动时校验 `/healthz` 的身份与版本，版本不一致会先结束属于小鱼机器人的旧进程再启动当前版本；端口上是其他服务时只告警，不抢占。
- DSH 退出、插件重载或插件宿主崩溃时，子进程通过 IPC 断开感知并主动退出；停止流程带超时与强制结束兜底，不在后台留下孤儿进程。

### 验证

- 主仓 `npm test` 136 项（129 通过、6 跳过；已有的素材测速用例并发时偶发失败，单独和串行复跑均通过）；`npm run check:secrets` 通过（139 个文件）。
- DSH 插件生命周期测试 14 项全部通过，覆盖 `/healthz` 身份与版本识别、旧版本进程替换、非小鱼服务不误伤、IPC 断开后子进程退出与停止超时兜底。

## 0.10.2（2027-01-02）

### 新增

- 插件 SDK 新增 `xiaoyu-bot-plugin-sdk/menu-card`：与内置 `~help` 同一套小鱼菜单卡片模板，支持标题、副标题、正文分区、2 列指令卡片、提示与备注；用公共卡片底图和 `html-shot` 截图，插件可直接用 `renderMenuCard` 返回图片对象。
- 群管小助手、来点二次元和 AI 聊天插件的帮助指令改用统一菜单卡片：`~群管`、`~来帮助` / `~来 帮助`、`~ai` / `~ai 帮助`。插件动态加载 SDK，旧版本主程序、没有 Chromium 或截图失败时自动回退原来的文字帮助。

### 验证

- 主仓 `npm test` 132 项（126 通过、6 跳过）；`npm run check:secrets` 通过（139 个文件）。
- SDK 测试 8 项（3 通过、5 个需要 Playwright 的截图用例跳过）；三个插件的测试分别 27、33、33 项全部通过。
- 真实 `createApp` 集成：三个插件从临时市场目录加载，通过 `~群管`、`~来 帮助`、`~ai 帮助` 分别发出 `groupadmin-help.png`、`pixiv-help.png`、`ai-help.png` 菜单卡片；三个插件在无 SDK 时的单元测试走文字回退路径通过。

## 0.10.1（2027-01-02）

### 新增

- OneBot 适配器开始接收群通知（进群、退群、群管理员变动、群禁言、撤回等 `notice`），并补全消息的 `role`（群身份）、`mentions`（@ 的成员）、`replyTo`（引用消息 ID）与 `timestamp`（毫秒时间）字段。
- OneBot 适配器新增群消息发送（可 @ 成员）、撤回消息、禁言 / 解禁、踢人（可选拒绝再申请）和查询群成员信息动作；不支持的适配器调用时明确报错。
- 插件 API 新增 `ctx.group`（`send` / `deleteMessage` / `ban` / `unban` / `kick` / `memberInfo`）与 `group:manage` 权限，只对白名单群生效，操作成功或失败都会写插件日志；mock 适配器同步支持，方便测试。
- 控制台插件权限标签补上 `group:manage`。

### 验证

- 主仓 `npm test` 130 项（124 通过、6 跳过；跳过项是需要额外依赖或环境的既有用例）；`npm run check:secrets` 通过。
- 与群管小助手插件 0.1.0 本地联动通过：插件加载、设置保存（HTTP）、入群欢迎与验证答题、管理员 `~警告`、违禁词撤回、刷屏撤回与禁言、设置页 HTML 均可工作。

## 0.10.0（2027-01-01）

### 新增

- 日志按来源分四类并用小卡片同款开源 **fanfan-icons**（MIT，Copyright 2026 唐幡）图标展示：小鱼、NapCat、插件、消息；控制台新增来源筛选，可与级别筛选组合，支持暂停、刷新和清屏。
- 消息日志会记录私聊 / 群号、QQ 号和文本摘要（最多 80 字）；命中的指令会记录命中本体或插件、回复成功 / 失败、回复条数和耗时，不记录口令、Cookie、token。
- 日志按天写入 `<数据目录>/logs/YYYY-MM-DD.jsonl`，只保留最近 7 天；启动时读回最近 500 条，重启后仍能查看近期日志。
- `GET /api/logs` 新增 `source` 参数（`bot` / `napcat` / `plugin` / `message`），条目增加 `source` 与 `sourceName`，响应增加 `retentionDays`。
- 「日志」页改为浅色可爱风卡片布局，新增来源徽章、级别图标和空状态提示；`/console/icons/fanfan/` 提供图标资源及许可声明。

### 验证

- 主仓 `npm test` 148 项通过（新增 `tests/console-logs.test.mjs` 4 项：来源归类与筛选、日志文件按天写入与 7 天清理、消息 / 指令 / 插件成功失败日志落盘与重启读回、图标与控制台资源访问）；`check:secrets` 通过。
- 无头浏览器实测 1340px 与 390px 宽度：全部 / 消息 / 插件 / 小鱼来源筛选条数与接口一致；桌面截图 `/tmp/console-logs-light.png`，手机截图 `/tmp/console-logs-mobile.png`。

## 0.9.1（2027-01-01）

### 新增

- 「下载 App」弹窗加入「开启手机访问」开关：默认只在本机监听；打开后把控制台实时切到 `0.0.0.0`（端口不变，电脑上仍用 `127.0.0.1` 打开），并按服务器网卡的局域网 IPv4 生成二维码，同一 Wi-Fi 下的手机扫码或手填即可访问。切换失败会自动改回原监听地址并保存回原配置；通过 `XIAOYU_BOT_HOST` 或启动参数固定地址时，开关会被锁定并提示原因。
- 弹窗新增「公网 / 反向代理地址」输入框：在外面访问时填入公网、反向代理或隧道地址，就按这个地址出二维码（只保存在当前浏览器的 `localStorage`，清空后回到自动地址）。
- 新接口 `GET/POST /api/console/access`（返回当前监听地址、是否可切换、局域网地址；`POST { enabled }` 实时切换并返回 `targetHost` / `rebinding`），`GET /api/meta` 增加 `capabilities.consoleAccess` 与 `endpoints.consoleAccess`。

### 修复

- DSH 插件在未显式配置 `host` 时不再强行把 `XIAOYU_BOT_HOST=127.0.0.1` 传给子进程，让配置文件里的 `server.host` 说了算，控制台里的「开启手机访问」重启后仍然生效；显式配置插件 `host` 或环境变量时仍以它们为准。

### 验证

- 主仓 `npm test` 144 项通过（新增 `tests/console-access.test.mjs` 3 项：实时切换与保留端口、环境变量锁定、DSH 插件 host 透传）；`check:secrets` 通过。

## 0.9.0（2027-01-01）

### 新增

- 插件市场索引：控制台插件页现在同时读取 [插件市场索引仓库](https://github.com/little-yuxi/xiaoyu-bot-plugin-market)（jsDelivr / raw GitHub 双地址，可用 `XIAOYU_PLUGIN_MARKET_INDEX` 覆盖）并搜索 npm。卡片标注「官方」或「来自社区」，可按来源筛选；索引读不到时自动回退 npm 关键词搜索，不影响原有安装流程。
- 索引同时支持 GitHub Release 直装：`source: "github"` 的条目提供压缩包（zip / tar.gz）直链与 `sha256`，控制台下载后校验并解压安装 / 更新；解压限制 5000 个文件、80 MB，拒绝路径穿越、符号链接与特殊文件。
- 控制台市场卡片展示索引来源徽章与 GitHub Release 标记；安装确认弹窗显示来源（GitHub Release / npm）与等级。`GET /api/meta` 增加 `marketIndex` / `marketTiers` / `marketGithub` 能力标记。

### 验证

- 主仓 `npm test` 118 项通过（新增插件市场索引测试 1 项：双来源合并、官方 / 社区标签、GitHub Release 安装与更新）；`check:secrets` 通过。

### 升级

- 直接更新本体到 0.9.0 即可，插件无需改动。想收录自己的插件见 README「写一个插件」与 `docs/PLUGIN_API.md`。

## 0.8.0（2027-01-01）

### 新增（为控制台前端独立拆分准备的接口，详见 `docs/CONSOLE_API.md`）

- `GET /api/meta`：控制台 API 版本与能力清单（`capabilities` / `endpoints`），前端用能力检测代替版本判断。
- `GET /api/events`：SSE 事件流，推送 `task`（任务进度）、`log`、`job`（定时任务状态）与 `ready` 事件，带心跳和重连提示。
- 统一后台任务中心：`GET /api/tasks`、`GET /api/tasks/:id`；插件安装 / 更新 / 卸载支持 `async: true` 走后台队列并上报进度（同步调用保持兼容）。
- 插件市场元数据新增 `downloads`、`downloadsWeekly`、`publishedAt`、`updatedAt`、`size`、`fileCount`。
- 插件配置通用读写：`GET/POST /api/plugins/:id/config`，按 `plugin.json` 的 `configDefaults` 校验键与类型，保存后默认重载插件；改回默认值的键自动从配置中移除。
- 定时任务：`GET /api/jobs`（下次运行时间、上次结果、触发方式、次数）、`POST /api/jobs/:id/trigger` 手动触发；另修复远离当前时间的 cron 任务因 `setTimeout` 溢出而反复空跑的问题。
- 系统信息：`GET /api/system`（版本、运行时长、内存、目录体积、磁盘、插件 / 指令 / 任务 / 连接计数，目录体积缓存 15 秒）。
- 备份与恢复：`GET /api/backups`、`POST /api/backups/create`（可选跳过游戏素材包）、`GET /api/backups/download`、`POST /api/backups/restore`（恢复已有备份或流式上传备份，看护模式下自动重启，DSH 模式需手动重载插件）。

### 文档

- 新增 [控制台 API](docs/CONSOLE_API.md) 文档，列出全部 `/api/*` 接口、SSE 事件与前端拆分注意事项。

### 验证

- 主仓 `npm test` 117 项通过（新增 `tests/api-0.8.test.mjs` 4 项与插件市场元数据断言）；`check:secrets` 通过。

## 0.7.3（2027-01-01）

### 变更

- 控制台去掉单独的「应用页」标签页：插件卡片上直接显示「设置」（在启用开关之后、卸载之前），点进去就是该插件的设置页；卡片上只保留一个「源码仓库」链接，其余入口都收进设置页。
- 插件卡片统一为三列等宽、同排卡片等高（按钮贴底），不再按分类分两列留白；插件市场说明同步更新。
- 配合插件更新：米游小管家 0.5.2、B 站动态 0.3.0、今日热搜 0.3.0（各插件把原有多个页面合并为一个「设置」页：米游小管家 = 游戏开关 + Cookie 管理；热搜新增定时推送时间、推送群和 B 站 / 知乎平台开关；B 站动态支持账号单独开关与手动添加 / 删除）。

### 验证

- 三仓 `npm test` 通过；主仓 `check:secrets` 通过。

### 升级

- 更新本体到 0.7.3，再在插件市场把三个官方插件更新到上述版本即可。

## 0.7.2（2027-01-01）

### 移除

- 彻底移除「素材图鉴」：米游小管家 0.5.1 不再包含 `~gallery` 指令（别名 `~素材`、`~图鉴`、`~随机素材`）和 `/p/xiaoyubot.miyou/gallery` 页面，`assets/gallery/` 里的 6 张自绘 SVG 一并删除（纯色抽象图，非游戏素材）。
- 主仓同步清理：内置指令菜单不再有图鉴分组，控制台快捷指令去掉 `~gallery`，示例配置去掉 `xiaoyubot.gallery`，README、指令文档、插件 API 文档、NOTICE 与官网介绍都删掉了素材图鉴。
- `xiaoyubot.gallery` 这个旧插件 ID 仍保留在配置迁移映射与旧存储路径里，兼容老版本 `official.gallery` 数据；不迁移也不删除任何用户文件。

### 验证

- 米游小管家 `npm test` 131 项通过。
- 主仓 `npm test` 与 `check:secrets` 通过。

### 升级

- 已装 0.5.0 米游小管家的用户从插件市场更新到 0.5.1 即可；本体需同步更新到 0.7.2（旧图鉴页与 `~gallery` 才能从菜单里消失）。

## 0.7.1（2027-01-01）

### 变更

- 游戏素材包入口从控制台插件市场移进「米游小管家」插件：插件市场不再展示 4 个游戏素材包与公共底座卡片（`/api/asset-packs` 接口保留给插件与命令使用）。
- 米游小管家 0.5.0 按 4 个游戏提供独立开关（默认全部关闭）：打开开关时弹窗确认并下载对应素材，下载完成自动开启；关闭开关只停用功能、不删素材；老用户已装素材包的游戏升级后自动开启。相关指令、消息监听与自动签到/体力提醒按各游戏开关门控（`~签到`/`~体力`/`~日历` 等聚合指令只处理已开启的游戏）。
- 插件执行缺素材（ENOENT）时的提示改为指向米游小管家「游戏开关」页。

### 验证

- 米游小管家 `npm test` 全量 132 项通过（含新增 `test/games.test.mjs` 3 项：默认关闭与提示、开启下载/下载完成自动开启/关闭留素材/已装直接开、老用户迁移只做一次）。
- 主仓 `npm test` 与 `check:secrets` 通过。

## 0.7.0（2026-12-31）

### 变更

- 本体只内置指令菜单 `xiaoyubot.menu`（`builtin/plugins/menu/`），插件市场不再显示 / 安装 `xiaoyubot.menu`；其余官方插件全部从插件市场按需安装 / 更新。
- 官方插件拆成三个独立仓库：`xiaoyu-bot-plugin-miyou`（米游小管家，0.4.0，含原素材图鉴 `~gallery` 与控制台图鉴页，AGPL-3.0-only）、`xiaoyu-bot-plugin-bili-dynamic`（B 站动态，0.2.0）、`xiaoyu-bot-plugin-hotnews`（今日热搜，0.2.0）；原一仓多包 `xiaoyu-bot-plugins` 仓库停止维护。
- 插件 SDK `xiaoyu-bot-plugin-sdk` 源码随本体放在 `sdk/`，仍独立发布 npm（0.1.1，Apache-2.0），各插件只声明对该 SDK 的依赖。
- 老用户升级自动迁移：0.6.0 中随本体安装的官方插件（米游小管家 / B 站动态 / 今日热搜）自动从 npm 装进插件市场目录，保留原有的启用 / 停用状态；指令菜单改为内置，素材图鉴并入米游小管家；迁移失败下次启动重试，成功后写 `plugins.marketMigrated`。
- 公共底座（`common` 素材包，约 10.8 MB）首次启动自动下载并挂载素材根；4 个游戏素材包仍按需下载，不再自动安装 / 启用米游小管家。
- 插件市场卡片新增「源码仓库」链接；`package.json` 的 `repository` 或 npm 元数据里的仓库地址会自动规范化后展示；`xiaoyu-bot-plugin-miyou` 可正常从市场安装，`xiaoyu-bot-plugin-menu` 保留但不再可安装。
- 新增少量测试：老用户插件自动迁移、素材图鉴并入米游小管家、独立插件仓库测试；`scripts/pack-assets.mjs` 素材源默认改为同级 `../xiaoyu-bot-plugin-miyou/assets`。

## 0.6.0（2026-12-31）

### 新增

- 控制台插件市场：插件页按「游戏助手 / 资讯推送 / 聊天娱乐 / 实用工具 / 其他」分类展示官方内置与第三方插件。第三方插件从 npm 搜索（`package.json` 的 `keywords` 需含 `xiaoyu-bot-plugin`），点「安装」会先展示简介、作者、许可证、主页与权限清单并二次确认，确认后自动下载、校验并启用；支持一键更新、卸载、启停，全程不用自己跑 npm 命令。
- 市场插件装在 `<数据目录>/plugin-market/plugins/<包名>/`，SDK 通过 `<数据目录>/plugin-market/node_modules/xiaoyu-bot-plugin-sdk` 软链提供；校验 tarball integrity（sha512 / sha1）与体积上限（tarball 30MB、解压 80MB、5000 文件），拒绝携带额外 npm 依赖或与已装插件冲突的包；只能更新 / 卸载市场安装的插件，内置与本地 `plugins/` 插件不在此列。
- 插件清单新增可选 `category` 字段（游戏助手 / 资讯推送 / 聊天娱乐 / 实用工具 / 其他），不填时按 ID、关键词、名称和描述推断；插件宿主支持扫描数据目录里的市场插件，并在 `/api/plugins` 与 `/api/market` 中返回来源（builtin / local / market）与分类。
- 控制台插件页改为「游戏素材包 + 插件市场」布局：分类筛选 chips、每类卡片数量、内置 / 市场 / 本地 / 未安装标签、更新角标、权限 chip、安装确认弹窗；5 秒刷新状态时同步市场条目的启用状态。
- npm 搜索默认先 `registry.npmjs.org`、失败或无结果再回退 `registry.npmmirror.com`，可设 `XIAOYU_PLUGIN_REGISTRY`（兼容 `XIAOYU_BOT_PLUGIN_REGISTRY`）指定优先源；搜索结果缓存 5 分钟。

### 验证

- 新增 `tests/plugin-market.test.mjs` 3 项：版本比较 / 分类推断、假 npm 源下的完整流程（安装 → `~markethello` → 上游发版 → 更新 → 停用 → 卸载 → 市场重新可见）、异常路径（额外依赖拒绝、内置 ID 冲突、非法包名、内置不可卸载 / 更新）；主仓 `npm test` 全量 103 项全部通过，`check:secrets` 通过。
- Playwright 截图验证控制台插件页：分类 chips、官方内置卡片、第三方插件（安装 / 更新 / 卸载）与权限确认弹窗正常展示与操作。

## 0.5.0（2026-12-31）

### 变更

- 官方插件拆分为独立仓库 `little-yuxi/xiaoyu-bot-plugins`（一仓多包）：五个官方插件发布为 `xiaoyu-bot-plugin-menu`、`-gallery`、`-hotnews`、`-bili-dynamic`、`-miyou`，公共卡片素材、无头截图、素材根与存储工具抽为 `xiaoyu-bot-plugin-sdk`；主仓在 `package.json` 中声明这些 npm 依赖，插件宿主会同时发现本地 `plugins/` 与依赖里的官方插件包。
- 插件 ID 从 `official.*` 统一改为 `xiaoyubot.*`：旧配置（禁用列表、`plugins.config`）和旧存储文件（`data/plugins/official.*.json`）在首次读取时自动迁移，旧文件改名为 `.legacy` 保留；素材包与游戏素材目录的资产分区名保持 `official.*` 不变，旧版 `plugins/official.*/assets/` 仍可识别为已装底座。
- 主仓移除 `plugins/` 源码目录与素材构建脚本（迁至插件仓）；`assets/` 公共卡片素材随主仓保留。主仓 `license` 字段改为 `Apache-2.0`，`xiaoyubot.miyou` 的 AGPL-3.0-only 许可留在插件仓库。
- 游戏素材包、控制台「B 站动态 / 米游小管家」分组与插件页、指令菜单等行为保持不变，默认仍只启用 `xiaoyubot.menu`。

### 验证

- 插件仓库 `npm test` 149 项通过；主仓 `npm test` 100 项通过，`node scripts/smoke-test.mjs` 与 `secret scan` 通过。
- 主仓用 npm 安装官方插件包后启动验证：控制台显示 5 个官方插件（1 个默认启用），`xiaoyubot.miyou` 的 Cookie 管理页与接口、日历/图鉴等 63 个指令正常加载。

## 0.4.20（2026-12-31）

### 变更

- 四个官方插件 `official.calendar`（游戏日历）、`official.catalog`（游戏图鉴）、`official.guide`（角色攻略）、`official.miyoushe`（米游社）合并为 `official.miyou`「米游小管家」：63 个指令、Cookie 管理页、四游戏日历、图鉴与攻略卡都在这一个插件里，旧指令与别名保持不变。
- 控制台「通用插件」分组改显示「米游小管家」一个开关；下载/卸载游戏素材包时改为自动启停 `official.miyou`，不再分别切换四个插件。
- 旧配置自动迁移：文件中旧四个插件 id 的启用状态会合并成 `official.miyou` 一个开关（任一启用即启用），`plugins.config.official.miyoushe` 迁移为 `plugins.config.official.miyou`；首次读取时旧的 `data/plugins/official.miyoushe.json` 会复制为 `official.miyou.json`，原文件保留为 `.legacy`。
- 游戏素材包文件组织不变（仍由 GitHub Release `assets-2` 按游戏提供）；开发目录改为 `plugins/official.miyou/assets/{miyoushe,calendar,catalog,guide}/`，旧版 `plugins/official.*/assets/` 仍可识别为已装底座。
- `official.miyou` 代码继续整体按 AGPL-3.0-only 发布（原因沿用：绝区零评分数据派生自 ZZZ-Plugin），素材与第三方声明并入 `plugins/official.miyou/NOTICE.md`。

### 验证

- 新增 `tests/miyou-merge.test.mjs`（4 项：合并清单 63 个指令去重 / 旧配置迁移 / 旧存储迁移 / 带旧配置启动后插件页与指令可用）；`npm test` 全量 249 项测试通过。

## 0.4.19（2026-12-30）

### 新增

- 新官方插件 `official.bili-dynamic`（B 站动态推送）：每 60 秒检查原神、崩坏：星穹铁道、绝区零、星布谷地四个官方 B 站账号；自动过滤互动抽奖、中奖转发/开奖等动态；控制台独立设置页可填写并测试 B 站 Cookie、按游戏分别启用并配置 QQ 群号，支持立即检查并推送；推送「动态速报」HTML 卡片并附直达链接，单条动态最多 4 张配图（2×2 排列，长图裁切并标「长图」，超出显示 +N），合并卡片每条 1 张 92px 缩略图；首次启用只建立基线不补发旧动态。插件默认关闭，需在控制台「B 站动态」分类开启。
- 控制台插件页新增「B 站动态」分类。

### 验证

- 新增 `tests/bili-dynamic.test.mjs` 7 项测试，`npm test` 全量 245 项测试通过，并用真实 B 站接口检查了动态解析与卡片渲染。

## 0.4.18（2026-12-30）

### 修复

- DSH 里停用小鱼机器人插件后，后台进程不再残留：插件原来用 `ctx.on('dispose', cleanup)` 收尾，但当前 DSH 使用的 Cordis 4.2.1 没有 `dispose` 事件，子进程从未被回收，停用插件后仍能继续响应 QQ 指令。清理改为登记 Cordis effect（`ctx.effect`），插件停用/卸载时等待子进程退出、超时强制结束；启动过程中被卸载也会中止，不再继续拉起。

### 验证

- `tests/dsh-plugin.test.mjs` 改为按当前 Cordis effect 生命周期模拟插件卸载，并验证停用后子进程确实停止；`npm test` 全量 238 项测试通过。

## 0.4.17（2026-12-30）

### 变更

- 控制台「插件」页按游戏分区：原神 / 崩坏：星穹铁道 / 绝区零 / 星布谷地 / 今日热搜 / 通用插件；4 个游戏素材包横排一行、下载按钮底部对齐；公共底座不再单独列出，随游戏包自动安装。
- 指令菜单插件不在控制台插件列表显示；跨游戏插件（游戏日历、游戏图鉴、角色攻略、米游社）统一放进「通用插件」区。
- 指令菜单卡：星布谷地分类改为 4 个一排。
- 移除官方骰子插件 `official.dice` 与 `~dice` 指令（默认配置、菜单、文档同步清理）。

### 验证

- `npm test` 全量 237 项测试通过。

## 0.4.16（2026-12-30）

### 新增

- 米游社自动签到：`~自动签到 开/关`（默认关闭，需要在群里开启）。每天自动用绑定账号给原神、星布谷地、崩铁签到，无论成功还是失败都在开启的群里 @ 本人，并附一张「签到便笺」小鱼卡片。
- 米游社体力提醒：`~体力提醒 开/关`（默认关闭，需要在群里开启）。后台定时查原神 / 崩铁 / 绝区零体力，剩余约半小时回满时在群里 @ 本人；全天候提醒，不设免打扰，同一段体力只提醒一次。新增 `~体力` 可随时查三游戏体力与回满时间（「体力便笺」卡片）。
- 控制台「Cookie 管理」页（插件 → 应用页）：列出所有绑定人的 QQ 昵称、QQ 号、米游社昵称、UID 与绑定天数，显示 Cookie 上次检测结果（正常 / 登录态过期 / 失败原因），支持一键检测与手动删除；开启自动签到 / 体力提醒的会标出提醒所在群。
- 米游社插件声明 `scheduler:job`、`web:page` 权限；`~help` 菜单卡片与文字菜单同步自动签到、体力提醒、体力。

### 验证

- 新增 `tests/note.test.mjs`：体力字段解析、DS 请求头、崩铁/绝区零角色缓存、登录失效映射、开关命令与权限（默认关闭、只能群里开）、签到/体力定时任务群内 @ 与去重、Cookie 管理 API；`npm test` 全量 238 项测试通过。

## 0.4.15（2026-12-30）

### 改进

- 控制台图标统一为小鱼头像：浏览器标签 favicon、PWA 图标（192/512）与 apple-touch-icon 由蓝底白鱼换成与页面一致的小鱼头像（由 `src/web/icons/avatar.jpg` 生成圆角图标）；图标地址加 `?v=20261230` 版本号，离线壳缓存升到 v24，更新后浏览器不会继续显示旧图标。

### 验证

- 全量 229 项测试通过。

## 0.4.14（2026-12-30）

### 修复

- 修复 Windows 自带 bsdtar 解压素材包时文件名中的「•」（U+2022）等 GBK 无法表示的字符被当成空路径跳过、`tar` 退出码 1 导致整包安装失败的问题：Windows 上的素材包与更新包解压改用随包携带的 `modern-tar`（纯 JS、零依赖、MIT），文件名按 UTF-8 落盘；Linux/macOS 继续使用系统 tar。
- `extractRelease` 改为异步，更新服务与 `update apply` 命令已同步 await。

### 验证

- `tests/tar-args.test.mjs` 新增「•」文件名解压测试；`npm test` 全量 229 项通过。

## 0.4.13（2026-12-30）

### 改进

- 游戏素材包下载提速：下载前自动测速并优先使用最快的可用源；支持 HTTP Range 的安装包按 1 MiB 分片、默认 4 路并发，断线后从已下载分片续传；连续 30 秒无新数据自动换源（`gh-proxy.com` → `ghproxy.net` → GitHub 直连）。
- 新增 `XIAOYU_ASSETS_MIRRORS` 自定义镜像列表（空格/逗号分隔，支持 `{url}`、`{file}` 占位）；`XIAOYU_ASSETS_BASE_URL` 与 `XIAOYU_ASSETS_MIRROR=off` 保持原有语义。
- 下载仍校验大小与 sha256；失败保留分片供续传；素材包内容与安装位置不变。

### 验证

- 新增 `tests/asset-download.test.mjs`（分片计划、多源测速、分片失败换源续传、源列表配置）；`npm test` 全量 228 项通过。

## 0.4.12（2026-12-30）

### 改进

- 控制台「QQ 接入」的 NapCat WebSocket 地址输入框：没有保存过地址时自动填入 `ws://127.0.0.1:3001`（后端本机 NapCat 的默认地址），保存过的地址优先显示，仍可手动修改；手机或电脑打开同一个控制台都会得到同一个默认值，与打开控制台的设备无关。

### 验证

- `tests/app-shell.test.mjs` 增加默认地址自动填入断言；全量 225 项测试通过。

## 0.4.11（2026-12-29）

### 修复

- 回滚 0.4.10 中没能在 DSH 0.4 生效的「把控制台设置搬进 DSH 设置页」改动；DSH 插件行的模块名恢复为 `xiaoyu-bot`，客户端模块重新加载。
- 在 DSH 插件页/设置里的包级「设置」新增「控制台连接」卡片（`plugins.bundle.config`），提供「打开控制台设置」「打开控制台首页」「QQ 接入」三个入口；外观、指令卡片背景、管理员口令、QQ 接入仍在控制台里修改。组件行的「小鱼机器人」设置保留 QQ 接入与 QQ 插件冲突提示。
- 修复 Windows 自带 bsdtar 解压素材包时对中文文件名报 `Invalid empty pathname` 的问题：Windows 下解压统一加 `--options hdrcharset=UTF-8`，并同步到更新包解压与开发素材脚本。

### 验证

- 新增 `tests/tar-args.test.mjs`；客户端注册测试更新为同时校验 `settings.section` 与 `plugins.bundle.config`；`npm test` 全量 224 项通过。

## 0.4.10（2026-12-29，已回滚）

- 这个版本把控制台设置（外观、卡片背景、管理员口令、QQ 接入）迁移进 DSH 插件设置页，但客户端模块未能加载，设置页空白；已在 0.4.11 回滚，请直接使用 0.4.11。

## 0.4.9（2026-12-29）

### 修复

- DSH 插件的子进程不再以插件包目录作为工作目录，而是使用数据目录；修复了 Windows 上更新插件时旧进程占用包目录导致的 `ERR_PNPM_EPERM`，后续更新也不再被运行中的子进程卡住。
- DSH 插件默认把数据目录放在 `$DSH_HOME/plugin-data/xiaoyu-bot`（默认 `DSH_HOME` 为 `~/.dsh`），默认配置为其中的 `config.json`，不再存放在插件包内。如果包内还留有旧版 `data/` 或 `config.json`，首次启动会自动迁移，并且不覆盖新位置已有的文件；显式配置的 `dataDir` / `configPath` 与环境变量仍然优先。

### 文档

- 更新 DSH 插件、README 与配置文档中的数据目录、配置路径说明，并提示从 0.4.8 及更早版本第一次升级时先在插件页停用小鱼机器人（或完全退出 DSH）。

### 验证

- `tests/dsh-plugin.test.mjs` 新增 5 项：外部默认数据路径、显式配置优先、子进程工作目录避开包目录、旧数据和配置迁移、迁移不覆盖已有文件。`npm test` 全量 223 项通过。

## 0.4.8（2026-12-29）

### 控制台

- 首次打开不再自动生成随机管理员口令：没有 `data/admin-token`、没有 `XIAOYU_BOT_ADMIN_TOKEN`、也没有启动参数口令时，控制台显示「设置管理员口令」页面，输入两遍（8–256 位），保存到 `data/admin-token`（0600）并自动登录。
- 首次设置只允许本机或局域网请求，拒绝代理转发和跨站请求；环境变量、已有口令与 VPS 安装流程的优先级保持不变。
- 控制台登录页新增确认口令输入与首次设置提示；静态资源版本更新为 `20261229setup`，Service Worker 缓存升到 v22。

### 文档

- 更新 README、QUICKSTART、CONFIGURATION、SECURITY、DSH_PLUGIN、CLI 与 DSH 设置页中的初始口令说明。

### 验证

- 新增 `tests/setup.test.mjs`：首次设置、重启保留、代理/跨源限制、环境变量不触发设置、前端结构断言。`npm test` 全量 218 项通过。

## 0.4.7（2026-12-29）

### 修复

- DSH 插件图标在部分 0.4.0 环境仍显示旧图标：在 `package.json` 顶层声明 `icon: icon.jpg` 并导出 `./package.json`，让 DSH 优先按声明的图标文件读取；`./icon` 与 `icon.svg` 同步换成控制台同款头像。
- 新增 256px 的 `icon.jpg`（约 30KB，低于 DSH 图标 256KiB 上限），与控制台登录页使用同一张头像。

### 验证

- 更新 `tests/dsh-client.test.mjs` 的图标与包导出断言；`npm test` 214 项通过。

## 0.4.6（2026-12-28）

### DSH 插件

- DSH 插件页「设置」和 DSH「设置 → 小鱼机器人」新增「QQ 接入」设置页：一键打开控制台 QQ 接入页（控制台支持 `#qq` 直达）；自动检查 DSH 里其他已启用的 QQ 相关插件，发现冲突时提供三种分工——让小鱼接管（确认后停用旧插件）、给小鱼另一个 QQ 号、共用现有 NapCat / OneBot。不会自动停用其他插件。
- DSH 插件图标换成与控制台一致的头像（`src/web/icons/avatar.jpg`）；`docs/DSH_PLUGIN.md` 重写为中文，并更新安装方式、QQ 接入和冲突处理说明。
- 新增 DSH 网页端 client 模块（`client.js`），只注入 `slots`、`remote`，同时兼容 DSH 0.3.0-rc.2 与 0.4.0-rc.1。
- 控制台静态资源版本更新为 `20261228dshui`，Service Worker 缓存升到 v21。

### 验证

- 新增 `tests/dsh-client.test.mjs` 5 项：设置页注册、QQ 插件冲突识别、包导出与图标、中文概述、控制台 hash 直达；全量 `npm test` 214 项通过。

## 0.4.5（2026-12-28）

- 兼容 DSH 0.4.0-rc.1：`engines.dsh` 放宽为 `^0.3.0-rc.2 || ^0.4.0-rc.1`，重新发布 npm 包。

## 0.4.4（2026-12-28）

### 控制台

- 新增第 7 个页签「日志」：后台在内存里保留最近 500 条运行日志（级别、时间、内容），每 2 秒按序号增量拉取；可按级别筛选（全部 / info 及以上 / warn 及以上 / error 及以上），支持暂停、刷新与清空。`GET /api/logs` 需要控制台登录，支持 `since`、`level`、`limit` 参数。
- 首页新增「运行健康」卡片：运行时间、内存（RSS）、启动时间、QQ 连接状态、今日收到消息数、今日失败数。消息计数跨日自动归零、重启清零；未授权消息单独记为「已拒绝」，不算失败。
- QQ 连接断开或重连失败时，首页顶部显示红色提示条并可跳到「QQ 接入」；OneBot 断开时记录断开原因，相关断线日志从 warn 提升为 error，方便在日志页快速筛查。
- 控制台静态资源版本更新为 `20261228logs`，PWA 缓存递增到 v20。

### 验证

- 新增 `tests/console-health.test.mjs` 6 项：日志环形缓冲与级别/增量查询、子记录器前缀透传、`/api/logs` 鉴权与筛选、消息计数、未授权拒绝计数、前端契约；全量 `npm test` 209 项通过。
- 无头浏览器检查首页运行健康、日志页筛选/暂停/清空、连接异常红条与 error 日志；VPS 看护模式一键更新到 0.4.4，健康检查通过。

## 0.4.3（2026-12-28）

### 安卓控制台 App

- 已安装的安卓控制台 App 在 WebView 中打开控制台时，自动隐藏右上角「下载 App」按钮；普通浏览器仍照常显示下载入口。检测 App 注入的 `WebToApk` 桥接对象，只需要更新服务端，不需要重新安装 APK。
- 控制台静态资源版本更新为 `20261228inapp`，PWA 缓存递增到 v19。

### 验证

- `tests/app-shell.test.mjs` 增加 `WebToApk` 检测与隐藏样式断言；全量 `npm test` 203 项通过，密钥扫描通过。

## 0.4.2（2026-12-28）

### 安卓控制台 App（预览）

- 新增安卓控制台 App `0.2.0-preview`（`versionCode 3`，包名 `com.xiaoyubot.webtoapk`，Android 8.0+，源码/构建配置在 `android/`，基于 MIT 的 `Jipok/website-to-apk`）。随包本地引导页支持填写或扫码保存自己的控制台地址，之后自动进入；在控制台内按返回键回到连接页可修改地址。
- 控制台右上角新增「下载 App」入口与响应式弹窗：APK 下载按钮（固定读取最新 GitHub Release 的 `xiaoyu-bot-console.apk`）、当前控制台地址二维码、版本/安装说明；对 `localhost` / `127.0.0.1` 不生成二维码并提示改用手机能访问的地址。弹窗支持 Esc、点遮罩关闭、焦点限制与关闭后焦点归还。
- 静态资源版本与 PWA 缓存递增（控制台资源 `20261227app`、Service Worker v18）。
- 引导页扫码使用随页面打包的 `html5-qrcode` 2.3.9（Apache-2.0，许可证随包）；App 只是 WebView 控制台外壳，机器人本体仍运行在用户自己的服务器/电脑上。
- 发布流程补充：GitHub Release 一并上传签名 APK；不改变服务端协议与 `update.json` 格式。iOS 仍使用 HTTPS 下的 PWA。

### 验证

- `tests/app-shell.test.mjs` 新增 App 配置、资产、下载入口与弹窗的回归检查；全量 `npm test` 203 项通过，密钥扫描通过。
- 引导页和下载弹窗已用浏览器脚本验证桌面/手机布局、扫码、保存/返回流程与本地地址提示；APK 已做签名与结构检查，尚未在 Android 真机安装（预览阶段由维护者实测）。

## 0.4.1（2026-12-27）

### 修复

- 修复重复执行 VPS 一键安装/升级时 `previous` 软链接指向错误相对路径、导致手工回滚或控制台回滚读不到上一版本的问题；现在正确指向 `releases/<上一版本>`。
- 文档与官网版本号同步到 0.4.1。

## 0.4.0（2026-12-27）

### 一键安装与看护进程

- 新增 `scripts/install-vps.sh`：在带 systemd 的 Linux VPS（Ubuntu/Debian 等）上用一条命令安装或升级。脚本读取最新 `update.json`，必要时自动下载 Node.js 22.14，安装目录默认为 `/opt/xiaoyu-bot`：`releases/<版本>` 独立版本目录 + `current`/`previous` 软链接，`data/`、`config.json`、`.env` 与版本分离；注册 `xiaoyu-bot` systemd 服务并等待 `/healthz` 就绪，最后打印控制台地址和管理员令牌。旧 git 源码安装会自动停止旧服务，把旧文件备份为 `legacy-backup-<时间>`，保留 `data/`、`config.json`、`.env`。支持 `XIAOYU_BOT_HOME`、`XIAOYU_BOT_PORT`、`XIAOYU_BOT_MANIFEST_URL`、`XIAOYU_BOT_GITHUB_MIRROR`、`XIAOYU_BOT_NODE_VERSION`、`XIAOYU_BOT_NO_SERVICE` 等变量；缺少 Node.js 时从 nodejs.org（失败回退 npmmirror）下载官方包并校验 SHA-256。
- 新增 `src/supervisor.mjs`（`node src/cli.mjs supervise`）：systemd 只拉起一个看护进程，由它启动当前版本、在重启/更新时切换版本、执行本机 `/healthz` 健康检查并在新版本启动失败或健康检查不通过时自动切回上一版本；连续崩溃有退避，记录状态到 `<数据目录>/supervisor.json`。`npm start`、直接 `node src/cli.mjs start` 仍按原来的单进程方式运行。
- 新增 `src/update-service.mjs` 与控制台「软件更新」页：托管模式下可以检查更新、一键更新和回滚。任务先写 `<数据目录>/update-job.json` 再通知看护进程；下载时显示进度，校验 sha256，解压并原子切换；看护进程重启到新版本，健康检查通过则标记完成，失败自动回滚。支持经 SSE 推送进度、单任务互斥、过期任务检测和服务重启后的状态恢复；非托管/无看护模式下仍只提供版本检查。
- 控制台更新接口：`GET /api/update`（检查）、`POST /api/update/apply`、`POST /api/update/rollback`、`GET /api/update/events`（SSE 进度），以及 `GET /api/update/job`。写操作要求登录会话，并校验同源 `Origin`；更新任务进行中会拒绝重复触发。`src/update.mjs` 增加更新任务读写、过期检测与跨重启恢复，并保留原 `check/apply/rollback` 命令行兼容。

### 会话与安全

- 控制台会话持久化到 `<数据目录>/sessions.json`（只存会话 id 的 sha256，0600）；服务重启后无需重新登录。登出或修改管理员口令仍会立即使对应会话失效。
- 控制台与 `/api/*` 仍要求登录会话；更新写接口增加 Origin 校验（无 Origin 的非浏览器请求按测试/CLI 放行），下载源仍受 `update.manifestUrl` 配置约束，包内容需 sha256 校验。

### 构建与文档

- `scripts/make-release.mjs` 生成的更新包现在自带运行依赖（含官方 QQ SDK），同时排除按需下载的游戏素材目录；更新包体积从数百 MB 降到约 16 MB，VPS 安装后无需再运行 `npm install`。
- 新增 VPS 一键安装、看护进程、控制台一键更新、手动 CLI 更新和旧源码迁移文档；README、`docs/QUICKSTART.md`、`docs/CONFIGURATION.md`、`docs/DEPLOY.md`、`docs/PLATFORMS.md`、`docs/CHECKLIST.md`、`SECURITY.md` 与官网同步到 `0.4.0`。静态资源版本与 PWA 缓存版本更新到 v17。

### 测试

- 新增 `tests/update-supervisor.test.mjs`（更新任务下载/校验/切换/回滚、通知看护进程、看护进程健康检查与失败自动回滚等）；`tests/app.test.mjs` 增加会话持久化、更新接口鉴权/Origin/进度事件/重复任务与换管理员口令失效测试；全量 `npm test` 201 项通过，密钥扫描 338 个文件通过。

## 0.3.14（2026-12-27）

### 界面与文档

- 控制台「QQ 接入 → 腾讯官方机器人」引导补充 AppID / AppSecret 获取步骤：用 QQ 登录 QQ 开放平台并创建机器人，在「开发设置 / 开发管理」页复制 AppID、生成 / 重置 AppSecret 并立即保存；附开放平台链接、AppSecret 仅完整显示一次的提醒，并明确官方机器人白名单填 32 位 openid，不能填 QQ 号或群号。
- 同步更新 README、`docs/QUICKSTART.md`、`docs/CONFIGURATION.md`、`docs/PLATFORMS.md`、`docs/CHECKLIST.md` 与官网版本号，补齐官方机器人凭据获取步骤和白名单 id 说明。
- 更新静态资源版本与 PWA 缓存版本（v16）。

### 测试

- `tests/app.test.mjs` 增加官方引导步骤、QQ 开放平台链接、AppSecret 提醒、openid 说明和旧文案移除断言；全量 `npm test` 193 项通过。

## 0.3.13（2026-12-27）

### 功能

- 控制台「QQ 接入」页改为分类选择卡片：**QQ 协议**、**腾讯官方机器人**、**微信接入（开发中）**；选好方式后再显示对应表单与引导，演练模式入口保留在卡片下方。
- 腾讯官方机器人支持在控制台直接填写 AppID / AppSecret 并保存、热切换；AppSecret 单独保存在 `<数据目录>/official-credentials.json`（0600），不写进 `config.json`，页面和接口不回显；留空沿用已保存凭据，更换 AppID 时必须重填；页面保存的凭据优先于环境变量，环境变量可作初始值或回退。官方表单顶部增加警戒提醒，微信接入仅标记「开发中」。
- 更新静态资源版本与 PWA 缓存版本（v15）。

### 文档与测试

- `tests/official-adapter.test.mjs`、`tests/app.test.mjs` 新增凭据单文件存储、接口不回显、更换 AppID 校验、启动时页面凭据优先、HTML 分类与警戒提醒断言；全量 `npm test` 193 项通过。
- 版本号升至 `0.3.13`，同步更新 README、`docs/CONFIGURATION.md`、`docs/QUICKSTART.md`、`docs/PLATFORMS.md`、`docs/CHECKLIST.md` 与官网文案。

## 0.3.12（2026-12-27）

### 界面

- 控制台首页欢迎卡片插画改为比心图（`src/web/hero-bg.jpg`，取自内置指令卡片背景 `20261220-hoodie-peace-sign`）：宽屏时插画居于右侧并保留完整比心手势与人物面部，窄屏时排到文字下方；配合遮罩与页面底色柔和过渡。
- 更新静态资源版本号与 PWA 缓存版本（v14），确保刷新后立即拿到新插画和样式。

### 文档与测试

- 版本号升至 `0.3.12`，CHANGELOG、README、`docs/QUICKSTART.md`、`docs/CHECKLIST.md` 与官网文案同步。

## 0.3.11（2026-12-27）

### 界面

- 控制台首页欢迎卡片换用鲸鱼女仆插画背景（`src/web/hero-bg.jpg`，取自官网视觉）：宽屏时文字在左、插画在右并柔和过渡，窄屏改为上下布局；移除原来的内置鲸鱼 SVG。新增 `/console/hero-bg.jpg` 静态路由，并把图片加入 PWA 离线缓存（缓存版本升到 v13）。

### 文档与测试

- `tests/app.test.mjs` 增加首页背景图片路由断言；版本号升至 `0.3.11`，README、`docs/QUICKSTART.md`、`docs/CHECKLIST.md` 与官网文案同步。

## 0.3.10（2026-12-27）

### 功能

- 控制台「自定义 → 指令卡片背景」现在支持删除内置背景：每张内置卡片也带「删」按钮，删除后不再出现在背景列表、随机池、固定背景选项和图片接口（返回 404）；删除当前选中的背景会自动清空选择并把固定模式切回随机，同时从停用列表移除；删除记录写入 `<数据目录>/card-art/index.json` 的 `deletedBuiltin`（索引升为版本 2，兼容旧版仅有 `images` 的文件），和自定义背景上传/删除互不覆盖。新增「恢复已删除内置」按钮可一次找回所有已删除的内置背景；对应新增 `removeBuiltinCardArt()` / `restoreBuiltinCardArt()` 与 `POST /api/card-art/restore` 接口，`/api/card-art/remove` 同时支持内置和自定义背景。

### 文档与测试

- `tests/card-art.test.mjs` 新增内置删除、持久化、与自定义背景共存、恢复/单张恢复、API 端到端断言；全量 `npm test` 190 项通过，密钥扫描 334 个文件通过。
- 版本号升至 `0.3.10`；README、`docs/QUICKSTART.md`、`docs/CONFIGURATION.md`、`docs/CHECKLIST.md` 与官网文案同步补充内置背景删除/恢复说明与 0.3.10 版本号。

## 0.3.9（2026-12-27）

### 功能

- 指令卡片背景可自定义：控制台「自定义 → 指令卡片背景」支持随机/固定背景、启停 64 张内置底图（`assets/card-art/`）、上传与删除自定义背景（`jpg`/`png`/`webp`，单张 ≤8MB，最多 100 张），保存后立即对指令菜单、活动日历与今日热榜生效；自定义图存 `<数据目录>/card-art/`。新增 `src/card-art.mjs` 与 `/api/card-art` 系列接口（设置保存、上传、删除、图片读取），菜单/日历/热榜的 `card-assets.mjs` 统一复用它的 `pickArt()` / `artCss()`；固定背景兼容旧 `XIAOYU_CARD_ART` 环境变量。
- 示例插件 `official.gallery`（素材图鉴）新增 manifest `hidden: true`：不出现在控制台「插件」列表与「应用页」列表，指令、代码与页面路由保留；默认仍为关闭，不受影响。插件清单 API、`listPlugins()`/`listPages()` 与页面计数同步返回 hidden 标记。

### 文档与测试

- 版本号升至 `0.3.9`；README、`docs/QUICKSTART.md`、`docs/CONFIGURATION.md`、`docs/CHECKLIST.md` 与官网文案同步补充卡片背景说明与 0.3.9 版本号。
- 新增 `tests/card-art.test.mjs`（内置索引/设置校验、固定与停用/随机池、自定义上传与删除、控制台 API 端到端）及页面隐藏断言；全量 `npm test` 189 项通过，密钥扫描 334 个文件通过。

## 0.3.8（2026-12-27）

### 状态

- `0.3.8` 已上线：核心、插件、控制台与真实 QQ 链路（OneBot / 官方机器人）均已通过测试（全量 185 项测试通过，密钥扫描 332 个文件通过）；README、官网与检查清单已同步为 0.3.8 已上线。

### 功能

- 版本号升至 `0.3.8`。默认只启用基础菜单 `official.menu`（新增 `~游戏包` / `~下载` / `~卸载` 与管理指引），其他插件默认关闭；游戏素材按游戏拆成 5 个素材包（公共底座约 10.8 MB + 原神约 296.1 MB / 崩铁约 127.1 MB / 绝区零约 20.0 MB / 星布谷地约 244.3 MB），不再在启动时自动下载整包：控制台「插件 → 游戏素材包」可按需安装/卸载并显示进度，装任一游戏包自动带上公共底座并只启用它实际有素材的功能插件（图鉴 / 攻略 / 米游社 / 日历：绝区零不启用图鉴、星布谷地不启用攻略），卸掉最后一个游戏包自动停用这些插件；缺包时指令会提示下载，主人私聊 `~下载 <游戏>` 可直接触发。素材存 `<数据目录>/game-assets/`，安装记录在 `<数据目录>/asset-packs.json`，旧的 `plugins/official.*/assets/` 仍被识别为已装底座；支持 `XIAOYU_ASSETS_BASE_URL` / `XIAOYU_ASSETS_MIRROR` / `XIAOYU_ASSETS_CACHE_DIR`；`scripts/assets-meta.json` 改为 schema 2（Release `assets-2`），新增 `tests/asset-packs.test.mjs` 与菜单/默认插件测试，`scripts/fetch-assets.mjs` 降级为开发/CI 可选全量拉取；`cli.mjs`、`dsh-plugin.mjs`、Dockerfile 不再自动拉素材；CI 缓存改到 `~/.cache/xiaoyu-bot/assets` 并继续显式运行 `fetch-assets.mjs`；`scripts/pack-assets.mjs --publish` 发布 5 个素材包。
- 控制台顶栏与管理员口令登录页头像换成新的小鱼头像（`console/icons/avatar.jpg`，使用 1080px 原图生成 512px 版本，离线壳缓存升到 v8 并给头像 URL 加版本号避免旧缓存）；QQ 接入页说明随运行模式切换：官方机器人模式隐藏 NapCat 一键接入、OneBot 地址/token 与「测试连接」，显示官方机器人接入指引；演练模式隐藏 NapCat 卡片并提供首次接入引导；OneBot 模式保留原一键接入与三步说明。白名单标签同步提示支持 QQ 号与 32 位 openid，补充控制台头像路由与页面结构断言。
- 控制台一键接入 QQ 支持 **Linux x64（Ubuntu/Debian）**，并保留 Windows 原流程：控制台按小鱼机器人所在宿主系统自动识别（不是按浏览器系统）；Linux 会下载 Linux QQ 3.2.28 便携版（`zydou/QQ-Linux` 的 deb，约 170MB）与 NapCat.Shell v4.18.42（约 34MB），均校验 sha256 后便携解压到 `data/napcat/linux/`（`dpkg-deb -x`，不污染系统 QQ 目录），并自动生成 QQ 的 `loadNapCat.js` 与 `package.json` 启动入口。启动前检查 `Xvfb` 与 QQ 所需共享库，缺失时使用 `apt-get` 安装（需 root 或免密 sudo，失败给出可复制命令）；启动时自动拉起 `Xvfb` 虚拟显示（`--ozone-platform=headless`），停止/退出时一并清理。Linux 登录数据在 `data/napcat/linux/profile/`，快速登录使用 `NAPCAT_QUICK_ACCOUNT` 环境变量；Windows 仍用 `data/napcat/` 与 `-q` 参数，原有安装、启动、扫码、自动切换与快速登录逻辑不变。控制台标题/描述/按钮/进度按宿主系统切换，非 Windows/Linux x64 显示当前平台说明；新增 4 项 Linux 安装、启动、停止与 Xvfb 失败测试（全量 181 项）。
- 适配器新增**腾讯 QQ 官方机器人**支持（`adapter.type: "official"`，依赖可选包 `@tencent-connect/qqbot-nodejs`，需 `npm install --omit=dev --no-package-lock`，不安装不影响 mock/OneBot）。支持单聊 C2C 与群聊 @ 消息，凭据通过 `XIAOYU_BOT_APP_ID` / `XIAOYU_BOT_APP_SECRET` 提供且不写入 `config.json`；可配置 `markdownSupport`，收到消息默认只记 debug 摘要（不落消息正文）；控制台新增「官方机器人」模式，不参与 NapCat 自动切换。白名单 `ownerUsers` / `allowedUsers` / `allowedGroups` 除 QQ 号外也接受 32 位十六进制 openid（规范化大写）；新增 `tests/official-adapter.test.mjs` 与 openid 回归测试，配置、控制台、部署示例与文档同步更新。
- 新增「主人 QQ」权限体系：`access.ownerUsers` 可配置主人 QQ（控制台「QQ 接入」页填写），主人私聊自动放行并可使用主人私聊指令 `~主人`、`~插件 列表/停用/启用`、`~指令 列表/关闭/开启`，修改立即生效并写回 `config.json`（主人指令不可关闭、群聊不触发）；插件指令支持 `permission: "owner"` 与 `ctx.isOwner(message)`，被关闭或受权限限制的指令不再响应、也不出现在公开菜单。补充 2 项主人权限测试（全量 170 项）。
- 控制台「一键接入 QQ」（仅 Windows）：在「QQ 接入」页下载并校验 NapCat v4.18.42 便携包（XingYunStar/NapCatQQ 归档，约 118MB，优先 gh-proxy 镜像）、解压到数据目录、启动进程，在页面内用随仓库自带的 uqr 渲染登录二维码；自动写好启用本机 `127.0.0.1:3001` 的 OneBot 11 配置，扫码登录后自动切换到「接入 QQ」并保存配置，不保存 QQ 密码；支持查看安装/下载进度、进程状态、登录信息与停止/刷新二维码。补充 5 项（模拟下载校验、配置生成、WebUI 登录与自动切换等）测试（全量 168 项）。
- 控制台新增「QQ 接入」页：在线填写 OneBot 11 / NapCat 正向 WebSocket 地址与 token、私聊/群白名单，可在 `mock` 与 `onebot` 间立即切换（不用重启），显示连接状态、最近消息和最近错误，并提供「测试连接」与地址脱敏；保存会写入 `config.json`（token 0600，可显式清除），其他页面保存仍保留已有 token。补充 4 项适配器测试与 2 项控制台/路由测试（全量 163 项）。

### 修复

- 部署时缺少 Chromium 的提醒更明确：四个 HTML 卡片截图的 `lib/html-shot.mjs` 在找不到浏览器时，错误信息会直接提示部署者安装 Chromium/Chrome（Linux 可装系统 `chromium`，或 `npx playwright install chromium`，也可设置 `CHROME_BIN`）；CLI 启动时若未检测到 Chromium 也会在终端提醒安装，做完重启即可恢复图片卡片，缺失时仍回退文字卡。README、`docs/QUICKSTART.md` 与 `tests/html-shot.test.mjs` 同步补充。
- Windows 一键 QQ 接入改为独立 QQNT 登录数据：启动 NapCat 时用 `NAPCAT_QQ_DATA_DIR` 把 QQ 内核数据目录指到 `data/napcat/profile/`（同时固定 `NAPCAT_WORKDIR` 保持 NapCat 自己的配置位置；并把 `USERPROFILE`/`HOME`/`PUBLIC`/`APPDATA`/`LOCALAPPDATA`/`TEMP`/`TMP` 也指向该目录做兜底），登录库不再与电脑上同时运行/登录过的桌面 QQ 共用；启动时用 `-q <QQ号>` 指定快速登录账号，使重启或更新后免扫码（升级到这版因登录数据目录切换，需要再扫一次码）。
- 修复 Windows 一键 QQ 接入扫码登录后仍可能没记住 QQ、重启又要扫码：改为服务端定时轮询 NapCat 登录状态（关闭或切走控制台页面也会继续检测），扫码成功后登录信息未就绪时会自动重试获取 QQ 号，写入失败也会重试；NapCat 的登录、快速登录提示和失败原因会显示在终端和控制台错误栏。
- Windows 一键 QQ 接入：扫码登录成功后把 QQ 写入 NapCat 的 `autoLoginAccount`（优先调用 `SetQuickLoginQQ`，失败时回退直接更新 `webui.json`），启动时带快速登录账号，重启或更新后不必默认重新扫码；快速登录失败或登录记录失效时仍回退二维码。补充 1 项回归测试（全量 171 项）。
- `official.miyoushe` 与自用版绝区零角色面板补齐特性 `7 = 锋御`（挽昼），以及属性 `流明`（300，粉色 Lumiflux 图标）和副属性 `燎源`（201 副属性 5，火图标）映射；补充 1 项回归测试（全量 155 项）。
- DSH 宿主插件实际读取 `XIAOYU_BOT_DIR`（并兼容旧 `MIYOUCABIN_DIR` / `YUCABIN_DIR`）指定源码目录，报错提示不再落空；补充 2 项回退/优先级测试（全量 157 项）。

## 0.3.7（2026-12-26）

### 功能

- `official.miyoushe` 新增崩铁每日签到：`~签到` 现在一次签到原神、星布谷地与崩铁（单边失败不影响其他游戏），输出昵称与今日奖励；崩铁 DS 使用固定盐。补充 8 项 mock 测试（全量 154 项）。

### 修复

- 构建脚本去掉维护者本机 `/root/workspace` 绝对路径，改为仓库根相对路径或命令行参数；测试 `findChrome()` 不再只认 arm64 Chromium，支持环境变量与跨平台候选路径。
- 修复畸形 URL 百分比编码导致 500 的问题；`config.example.json` 默认 `server.host` 改为 `127.0.0.1`；启动提示按实际 HOST/DATA_DIR 拼装；合并更新模块重复分支。
- 文档：README 功能表与插件列表同步（8 个官方插件），补 `ctx.job` 的 5 段 cron 与时区/AND 语义说明，修正「角色图鉴」措辞和测试数量，官网 FAQ 同步说明。

## 0.3.6（2026-12-25）

### 性能

- 四个内置插件的 HTML 卡片截图模块改为**常驻复用同一个无头 Chromium**（通过 `--remote-debugging-pipe` 直连，空闲 120 秒自动关闭），不再每张卡片都重新启动浏览器；浏览器崩溃、断连或渲染失败时会回收残留进程、清掉临时文件并在下次调用时自动重启，当前卡片重试一次，仍失败才走原有文字卡回退。四个插件自带的 `lib/html-shot.mjs` 在同一进程里共享同一个浏览器实例与缓存。
- 新增并发闸门（默认最多 3 张同时渲染）、按 HTML 内容哈希的内存 LRU 结果缓存（默认 24 条 / 64 MB），并缩短页面就绪轮询、用字体/图片就绪 + 短等待替代固定 150ms 延迟、精简启动参数、启用 `optimizeForSpeed`；`~热搜` 的 B站/知乎两张卡改为并行渲染。可用 `XIAOYU_SHOT_MAX_CONCURRENCY`、`XIAOYU_SHOT_IDLE_MS`、`XIAOYU_HTML_CACHE_MAX_ENTRIES`、`XIAOYU_HTML_CACHE_MAX_MB` 调整。
- 新增 `tests/html-shot.test.mjs`：覆盖相同内容命中缓存、不同内容复用同一浏览器、三张卡并行出图、浏览器崩溃后自动恢复；全量测试 146 项。README、`docs/PLATFORMS.md`、网站与检查清单同步说明；版本号更新为 `0.3.6`。

## 0.3.5（2026-12-25）

### 修复

- 原神幽境危战：本期已经开始但还没有挑战记录时，不再误报「本期…还没开启哦～」，改为提示「这一期还没有幽境危战记录，等挑战之后再来看看吧～」；只有当前时间早于 `start_date_time` 时才显示未开启和开始时间。仓库 `buildSagaView`（按 `generatedAt` 判断）与自用 `scripts/xiaoyu-endgame.py` 同步修正，并补充已开启/未开启回归测试。
- 版本号更新为 `0.3.5`。

## 0.3.4（2026-12-25）

### 并发与存储

- 新增 `ctx.storage.update(key, updater, fallback)`：插件私有存储在锁内完成同步读改写并原子落盘，避免并发请求互相覆盖；不引入 Redis/数据库，也不增加全局指令队列，响应速度不变。
- `official.miyoushe` 的原神/崩铁/绝区零抽卡缓存改用原子 `update` 合并，解除绑定清理缓存改为循环内同步删除，修复并发查询时缓存后写覆盖先写的问题；补充并发计数、回退值、删除键与拒绝异步 `updater` 的测试。
- 文档与官网同步说明原子存储用法；版本号更新为 `0.3.4`。

## 0.3.3（2026-12-25）

### 浏览器自动识别

- 四个内置 HTML 卡片插件的 `findChrome()` 现在会在 Windows 自动查找已安装的 Chrome、Chromium 与 Edge（常见 `Program Files` / `LocalAppData` 路径），在 macOS 自动查找 `/Applications` 与 `~/Applications` 下的 Chrome、Chromium 与 Edge；仍优先使用 `CHROME_BIN`，Linux 行为保持不变。README 与 `docs/PLATFORMS.md` 补充了各系统说明。
- 修正 `docs/CHECKLIST.md` 中「无 Chromium / CI 自动跳过」的旧描述，改为与当前 CI 显式选择 Chromium 的行为一致。

## 0.3.2（2026-12-25）

### 发布与更新

- 版本号更新为 `0.3.2`；默认 `update.manifestUrl` 指向 `https://github.com/little-yuxi/xiaoyu-bot/releases/latest/download/update.json`，控制台「检查更新」无需手动配置即可使用；CI 显式选择 Chromium 并设置 `CHROME_BIN`，避免 HTML 截图测试静默跳过；素材大小统一写明下载约 698 MB、解压约 714 MB。

### 许可证

- `official.miyoushe` 插件代码单独标注为 AGPL-3.0-only（因其绝区零评分规则派生自 ZZZ-Plugin）：新增 `plugins/official.miyoushe/LICENSE-AGPL-3.0.txt`，`plugin.json`、插件 README/NOTICE、顶层 `package.json`（`Apache-2.0 AND AGPL-3.0-only`）、README/NOTICE、`CONTRIBUTING.md`、`docs/DSH_PLUGIN.md`、官网与检查清单同步说明；仓库其余代码仍为 Apache-2.0。

### 仓库整理（2026-12-25）

- 统一版本标识为 `0.3.1`（README、官网、检查清单）；`package.json` 的 `homepage` 改为 GitHub 仓库地址；移除 `plugins/official.miyoushe/NOTICE.md` 和 `lib/zzz-profile-meta.mjs` 中的本机路径；修复 `docs/DEVELOP_GAME_PLUGIN.md` 的 Issue 链接。
- `official.guide` 的 293 张 1360px 攻略卡由 PNG 转为 WebP（质量 90，约 688 MB → 93 MB），同步 `index.mjs`、`manifest.json`、插件说明与测试；`plugins/official.guide/assets` 由 690 MB 降到 94 MB。
- 官方素材拆出 git 仓库：三大素材目录（约 714 MB）改为从 GitHub Release `assets-1` 的单个素材包下载；新增 `scripts/fetch-assets.mjs`（`node src/cli.mjs start`、DSH 首次启动、Docker 构建自动拉取并校验，失败不阻止核心启动）与 `scripts/pack-assets.mjs`（维护者打包、发布、更新 `scripts/assets-meta.json`）；`make-release` 缺素材时拒绝打包；重写 git 历史移除旧的大素材对象，CI 与 Docker 构建先拉素材再跑测试。
- README「截图」区改为维护者自用的「小鱼驾驶舱」截图（首页、定时任务、插件管理、手机端首页；首页的私人状态与运行记录已打码），并注明驾驶舱是维护者扩展面板、仓库自带控制台仍是 `/console/`；指令截图保持不变。
- README 与官网导航/页脚增加更新日志入口，指向 `CHANGELOG.md`。

### 新增

- **旧插件卡片按自用版样式迁移（2026-12-25）**：`official.calendar`、`official.hotnews`、`official.menu` 改为内置自用版 HTML/CSS 模板 + 无头 Chromium 2x 截图：日历支持原神/崩铁/绝区零/星布谷地，并为原神补上「深渊挑战」重点块（深境螺旋、幻想真境剧诗、幽境危战）；热榜按 B站/知乎自用版样式出 1200px PNG；`~help` 指令菜单按当前启用插件动态生成（不含仅主人指令），输出 1520px 宽菜单卡。新增仓库根 `assets/` 存放共享卡面、字体与表情素材；三者保留纯 Node.js 文字卡回退，`XIAOYU_DISABLE_HTML_CARD=1` 或找不到 Chromium 时生效。新增 `tests/menu.test.mjs`，补充日历/热榜 HTML 截图测试；更新 README、`NOTICE` 与插件说明。
- **崩铁角色面板同步 4.8 新角色**：补齐艾莲、耀嘉音的面板元数据、立绘/头像与别名；因与绝区零同名，裸名仍走绝区零，崩铁版使用 `~崩铁艾莲` / `~崩铁耀嘉音`（`星铁` 前缀亦可），本地自用与仓库同步。
- **米游社插件新增动态绝区零角色面板（最后一轮）**：消息以 `~`/`～`/`/` 加绝区零角色名（含 `艾莲`、`雅` 等别名）触发，可带 8-12 位 UID，如 `~艾莲`、`~艾莲12527269`；只用自己的绑定，不借用他人 Cookie，未绑定自动扫码。先换票再取设备指纹，`avatar/basic` 找角色、`avatar/info` 取详情；DS 使用自用同款 6 位随机数与 `aliyungf_tc` FP Cookie；未绑定、UID 格式、人机验证、登录失效、没有绝区零角色、目标未公开、详情失败、设备校验与网络异常独立提示。卡片采用自用 HTML 模板与无头 Chromium 2x 截图生成 1200px PNG，展示立绘、属性、武器与技能、6 件驱动盘词条/评分/套装效果和评分权重；新增 `assets/zzz-profile/`（10 个元素/特性图标目录与 147 个属性图标）与 `lib/zzz-artis.mjs`、`lib/zzz-profile-meta.mjs`（基于 ZZZ-Plugin AGPL-3.0 评分规则的自有派生数据），当前只有 HTML 版、缺 Chromium 提示安装后重试；`tests/zzz-profile.test.mjs` 4 项，全量测试 133 项；更新插件描述、README、插件 README、NOTICE、官网与发布检查清单。
- **米游社插件新增动态崩铁角色面板**：消息以 `~`/`～`/`/` 加崩铁角色名（含 `流萤`、`昔涟` 等别名）触发，可带 8-12 位 UID，如 `~流萤`、`~昔涟153151177`；只用自己的绑定，不借用他人 Cookie，未绑定自动扫码。先换票再取设备指纹，`avatar/info` 取详情；DS 使用自用同款 6 位随机数，FP 的 `aliyungf_tc` 带入后续请求；未绑定、UID 格式、人机验证、登录失效、无角色、目标未公开、设备校验与网络异常独立提示。指定 UID 时按 `prod_gf_cn`、`prod_qd_cn` 尝试公开角色面板；未指定时用绑定角色（优先选中，否则按等级/星级选择）。卡片采用自用 HTML 模板与无头 Chromium 2x 截图生成 1200px PNG，展示立绘/头像/元素、行迹与星魂、面板属性、光锥与叠影被动、6 件遗器词条/评分/套装效果和喵喵评分权重；新增 `assets/hsr-profile/`（109 张立绘、109 张头像、7 张元素图标）与 `lib/miao-sr/`、`lib/sr-artis.mjs`、`lib/sr-profile-meta.mjs`、`lib/sr-weapon-meta.mjs`、`lib/sr-artifact-meta.mjs` 喵喵评分规则派生数据，当前只有 HTML 版、缺 Chromium 提示安装后重试；`tests/sr-profile.test.mjs` 4 项，更新插件描述、README、插件 README、官网与全量测试（129 项）。
- **米游社插件新增动态原神角色面板**：消息以 `~`/`～`/`/` 加原神角色名（含 `椰羊`、`雷神` 等别名）触发，可带 8-12 位 UID，如 `~甘雨`、`~甘雨197924318`；只用自己的绑定，不借用他人 Cookie，未绑定自动扫码。先换票再取设备指纹，`character/list` 找角色、`character/detail` 取详情；DS 使用自用同款 6 位随机数，FP 的 `aliyungf_tc` 带入后续请求；未绑定、UID 格式、人机验证、登录失效、无角色、未公开、详情失败、设备校验和网络异常独立提示。卡片采用自用 HTML 模板与无头 Chromium 2x 截图生成 1200px PNG，展示立绘/头像/元素、天赋与命座、面板属性、武器与被动、圣遗物主副属性/评分/套装效果和喵喵评分权重；新增 `assets/gs-profile/` 角色立绘/头像/元素素材与 `assets/miao-gs/`、`assets/gs-artis/` 喵喵评分规则，当前只有 HTML 版、缺 Chromium 提示安装后重试；`tests/gs-profile.test.mjs` 4 项，更新插件描述、README、插件 README、官网与全量测试（125 项）。
- **米游社插件新增绝区零临界推演/启幕编演/枯萎苗圃/迷失之地/迷宫诡域战绩**：`official.miyoushe` 新增 `~绝区零临界推演 [上期] [UID]`（`绝区零临界`、`临界推演`、`临界`、`推演` 为别名）、`~绝区零启幕编演 [上期] [UID]`（`绝区零启幕`、`启幕编演`、`启幕`、`编演` 为别名）、`~绝区零枯萎苗圃 [UID]`（`绝区零枯萎`、`枯萎苗圃`、`枯萎`、`苗圃` 为别名）、`~绝区零迷失之地 [UID]`（`绝区零迷失`、`迷失之地`、`迷失` 为别名）与 `~绝区零迷宫诡域 [UID]`（`绝区零迷宫`、`迷宫诡域`、`迷宫` 为别名）；只用自己的绑定，前两项默认本期、可带上期/历史，后三项常驻，带 8-12 位 UID 按 `prod_gf_cn` 查公开战绩且不调用角色列表、不借用他人 Cookie。分别请求 `void_front_battle_period_detail` / `_v2`、`abyss_abstract` + `abyss_detail?type=3`、`abysss2_abstract`、`zenkov_abstract_info` + `zenkov_detail`，按自用版 HTML 模板和官方素材经无头 Chromium 截成 1200px PNG：临界推演展示评分/排名/结局/首领与阶段战绩，启幕编演展示赛季/挑战记录/队伍/羁绊，枯萎苗圃展示执照/机略/收集/最高伤害，迷失之地展示执照/委托/收集/矩阵行动/特遣调查/特殊任务，迷宫诡域展示赛季总览/地图/珍品图鉴/探索记录；五张卡目前只有 HTML 版，缺 Chromium 时提示安装后重试；未绑定、UID/期数格式错误、人机验证、登录失效、无角色、未公开、网络与接口异常均有独立提示。配套 `tests/zzz-more.test.mjs` 4 项，更新命令表、插件文档、README、官网与全量测试（121 项）。

- **米游社插件新增绝区零危局强袭战/拟境湮灭战/拟真鏖战试炼战绩**：`official.miyoushe` 新增 `~绝区零危局 [上期] [UID]`（`绝区零强袭`、`绝区零强袭战`、`绝区零危局强袭战`、`危局`、`危局强袭战`、`强袭` 为别名）、`~绝区零拟境 [上期] [UID]`（`绝区零湮灭`、`绝区零拟境湮灭战`、`拟境`、`拟境湮灭战`、`湮灭` 为别名）与 `~绝区零爬塔 [UID]`（`绝区零鏖战`、`绝区零拟真鏖战试炼`、`拟真鏖战试炼`、`爬塔`、`鏖战` 为别名）；只用自己的绑定，默认本期，危局/拟境可带上期/历史，爬塔常驻；可带 8-12 位 UID 按 `prod_gf_cn` 查公开战绩，指定 UID 不调用角色列表、不借用其他用户 Cookie。换票获取设备指纹后请求 `hadal_mem_detail_v2` / `holo_boss_detail` / `climbing_tower_detail`，分别展示危局评分/总星数/排名/首领星级/增益/用时/极限模式、拟境已挑战首领/总星数/最佳排名/无伤/用时/队伍、爬塔 S1-S4 赛季层数/积分/MVP/排名/展示代理人；采用自用版 HTML 模板与内置底图/官方图标经无头 Chromium 截图生成 1200px PNG（需 Chromium，不提供纯 Node 回退）；未绑定、期数/UID 格式错误、人机验证、登录态过期、无角色/无返回、未公开、网络与接口异常都有独立提示。配套 `tests/zzz-endgame.test.mjs` 5 项，更新命令表、插件文档、README、官网与全量测试（117 项）。
- **动态卡片按自用版外观返工（2026-12-24）**：`official.miyoushe` 的 4 张名片（原神旅人/崩铁开拓者/绝区零绳匠/星布谷地种星人）、8 类终局战绩（原神深境螺旋/幻想真境剧诗/幽境危战、崩铁混沌回忆/虚构叙事/末日幻影/异相仲裁、绝区零式舆防卫战）与 3 类抽卡记录（原神/崩铁/绝区零）改为内置自用版 HTML/CSS 模板 + 无头 Chromium 2x 截图生成 1200px PNG；随机底图、地区图标、原神抽卡角色/武器图标、ZCOOL KuaiLe 字体与模板随插件打包，无 Chromium/截图失败/`XIAOYU_DISABLE_HTML_CARD=1` 时自动回退原纯 Node.js Canvas 文字卡；补充 `tests/gacha-html.test.mjs`（有 Chromium 时验证三游戏总览，CI 无 Chromium 跳过），更新 README、插件 README、NOTICE 与检查清单（全量测试 112 项）。
- **米游社插件新增绝区零式舆防卫战战绩**：`official.miyoushe` 新增 `~绝区零深渊 [上期] [UID]`（`~绝区零式舆`、`~绝区零式舆防卫战`、`~式舆`、`~式舆防卫战`、`~绝区零防卫战`、`~防卫战`、`~绝深渊` 为别名）；只用自己的绑定，默认本期，可带上期/历史与 8-12 位 UID 按 `prod_gf_cn` 查公开战绩，指定 UID 不调用角色列表、不借用其他用户 Cookie。换票并获取设备指纹后请求 `hadal_info_v2` 接口，展示评级/总分/排名/是否通关第五防线，以及第五防线各间与第四至第一防线的房间、阵容、增益和用时；纯 Node.js 绘制 1200px PNG 文字卡片（不打包游戏图标、不落盘战绩数据）；未绑定、期数/UID 格式错误、人机验证、登录失效、无角色、未公开、旧版数据、网络与接口异常都有独立提示。配套 `tests/zzz-abyss.test.mjs` 6 项，更新命令表、插件文档与全量测试（111 项）。
- **米游社插件新增崩铁混沌回忆/虚构叙事/末日幻影/异相仲裁战绩**：`official.miyoushe` 新增 `~崩铁混沌 [上期] [UID]`（`~混沌` 等别名）、`~崩铁虚构`（`~虚构` 等）、`~崩铁末日`（`~末日` 等）、`~崩铁异相`（`~异相`、`~仲裁` 等）；默认查绑定角色本期，支持上期/历史与 9 位 UID 查公开战绩，指定 UID 按 `prod_gf_cn`、`prod_qd_cn` 尝试且不调用角色列表；仅使用本人绑定。换票后获取设备指纹并请求 `challenge`、`challenge_story`、`challenge_boss`、`challenge_peak` 接口，展示总轮次/最高层/难度/得分/祝福/阵容与空状态；纯 Node.js 绘制 1200px PNG 文字卡片（不打包游戏图标、不借用其他用户 Cookie、不落盘战绩数据）；未绑定、期数/UID 错误、人机验证、登录失效、账号异常、未公开、网络与接口异常都有独立提示；配套 `tests/hsr-endgame.test.mjs` 6 项，更新命令表、插件文档与全量测试（105 项）。
- **米游社插件新增原神幻想真境剧诗与幽境危战战绩**：`official.miyoushe` 新增 `~原神剧诗 [上期]`（`~剧诗 [上期]` 为别名）与 `~原神幽境 [上期]`（`~幽境 [上期]` 为别名）；默认查本期，也支持上期。换票后获取设备指纹并请求 `role_combat` / `hard_challenge` 接口，展示剧诗的星章、最佳幕数、圣牌、幻剧之花、总耗时与声援/助演次数、每幕祝福/敌人/收获/试用助演记录，以及幽境的单人/组队难度与用时、强敌用时和最强一击/最高总伤害及最佳角色、队伍；纯 Node.js 绘制 1200px PNG 文字卡片（无游戏图标、不借用其他用户 Cookie、不落盘战绩数据）；未绑定、期数错误、人机验证、登录失效、账号异常、未公开、未开启、网络与接口异常都有独立提示；复用同一米游社绑定；配套 `tests/gs-endgame.test.mjs` 6 项，更新命令表、插件文档与全量测试（99 项）。
- **米游社插件新增原神深渊战绩**：`official.miyoushe` 新增 `~原神深渊 [上期]`（`~深渊` 为别名），查询本期或上期深境螺旋；只用本人绑定的米游社 Cookie 换票并请求设备指纹与深渊战绩接口，展示渊星、最深抵达、战斗次数、获胜次数与胜率、最强一击/最多击破/承受伤害/元素战技/元素爆发/出战最多六项排名，以及第12层每间上下半的队伍与星级；纯 Node.js 绘制 1200px PNG 文字卡片（角色名由公开 ID 映射，不打包游戏图标、不借用其他用户 Cookie、不落盘战绩数据）；未绑定、期数不对、人机验证、登录失效、账号异常、未公开、网络与接口异常都有独立提示；复用 `official.miyoushe` 绑定；配套 `tests/gs-abyss.test.mjs` 5 项，更新命令表、插件文档与全量测试（93 项）。
- **米游社插件新增绝区零绳匠名片**：`official.miyoushe` 新增 `~绳匠 [UID]`（`~绳匠名片`、`~绳匠卡片`、`~绳匠资料`、`~绳匠面板` 为别名，也识别 `~绳匠名片12345678` 粘连写法）；默认查绑定角色，带 8-12 位 UID 按 `prod_gf_cn` 查公开战绩；调用米游社设备指纹与绝区零战绩接口，展示绳匠等级、活跃天数、代理人/邦布/成就、式舆防卫战、危局强袭战、临界推演、启幕编演、拟真鏖战试炼、枯萎苗圃、展示代理人与地区收集；纯 Node.js 绘制 1200px PNG 文字卡片，不打包游戏图标、不借用其他用户 Cookie、不落盘名片数据；未公开、未绑定、UID 格式错误、人机验证、登录失效与网络错误均有提示；复用同一米游社绑定；配套 `tests/zzz-namecard.test.mjs` 5 项，更新命令表、插件文档与全量测试（88 项）。
- **米游社插件新增崩铁开拓者名片**：`official.miyoushe` 新增 `~崩铁名片 [UID]`、`~星铁名片 [UID]`（`~崩铁卡片`、`~星铁卡片` 为别名，也识别 `~崩铁名片123456789`、`~星铁名片123456789` 粘连写法）；默认查绑定角色，带 9 位 UID 按 `prod_gf_cn`、`prod_qd_cn` 顺序查公开战绩；调用米游社设备指纹与崩铁战绩接口，展示开拓等级、活跃天数、成就、角色与战利品、混沌回忆/虚构叙事/末日幻影/异相仲裁和展示角色；纯 Node.js 绘制 1200px PNG 文字卡片，不打包游戏图标、不借用其他用户 Cookie、不落盘名片数据；未公开、未绑定、UID 格式错误、人机验证、登录失效与网络错误均有提示；复用同一米游社绑定；配套 `tests/hsr-namecard.test.mjs` 5 项，更新命令表、插件文档与全量测试（83 项）。
- **米游社插件新增星布谷地种星人名片**：`official.miyoushe` 新增 `~杏鲍菇名片 [UID]`、`~星布谷地名片 [UID]`（`~杏鲍菇卡片`、`~星布谷地卡片` 为别名，也识别 `~杏鲍菇名片123456789`、`~星布谷地名片123456789` 粘连写法）；默认查绑定角色，带 9 位 UID 会按 `prod_gf_cn`、`prod_qd_cn` 尝试公开名片；经 `stoken` 换票后查询星布谷地 `hyg/index`、角色基础信息、友邻与万象收藏，并用记录卡片补全星系、房屋评分等信息；纯 Node.js 绘制 1200px PNG 文字卡片（种星人总览、档案、友邻、万象收藏进度，不打包游戏图标、不借用其他用户 Cookie、不落盘名片数据）；未公开、未绑定、UID 格式错误与网络错误均有提示；复用同一米游社绑定；配套 `tests/hyg-namecard.test.mjs` 5 项，更新命令表与全量测试（78 项）。

- **米游社插件新增原神旅人名片**：`official.miyoushe` 新增 `~原神名片 [UID]`、`~原神 [UID]`（`~原神卡片` 为别名，也识别 `~原神123456789` 粘连写法）；默认查绑定角色，带 9 位 UID 可按绑定区服、天空岛、世界树顺序尝试公开战绩；调用米游社设备指纹与原神战绩总览接口（固定 DS/请求头），展示冒险等阶、活跃天数、成就、角色与宝箱、深境螺旋/幻想真境剧诗/幽境危战、世界探索和展示角色；纯 Node.js 绘制 1200px PNG 文字卡片，不打包游戏图标、不借用其他用户 Cookie、不落盘名片数据；未公开、登录失效、人机验证与网络错误均有提示；字库补入 Droid Sans Fallback 的缺失 CJK 回退字形，避免动态角色名/地名变问号；复用同一米游社绑定；配套 `tests/namecard.test.mjs` 4 项，更新命令表与全量测试（73 项）。

- **米游社插件新增绝区零抽卡记录**：`official.miyoushe` 新增 `~绝区零抽卡记录`，支持独家/音擎/邦布/常驻/独家重映/音擎回响六频段总览或指定频段；经 `stoken` 换票并找到绝区零角色后以 `nap_cn` 换取抽卡 `authkey`，分页拉取记录并统计总抽数、S 数、S 出率、平均每 S、当前垫抽与每个 S 的抽数间隔，用纯 Node.js 绘制 1200px PNG（文字/色块，不打包图标）；复用米游社绑定，缓存同样在 `ctx.storage` 的 `gacha:v1:<用户ID>:<uid>:<gid>` 按记录 id 合并，解除/重新绑定时清理；配套 `tests/gacha-zzz.test.mjs` 7 项，更新 `tests/miyoushe.test.mjs`、`tests/gacha.test.mjs`、`tests/gacha-sr.test.mjs`、`tests/app.test.mjs` 命令表/计数与全量测试（69 项）。
- **米游社插件新增崩铁抽卡记录**：`official.miyoushe` 新增 `~崩铁抽卡记录` 与 `~星铁抽卡记录`，支持角色/光锥/常驻/新手/联动六池总览或指定池；经 `stoken` 换票并完成崩铁徽章登录后分页拉取五星出金和当前垫抽，统计总抽数、五星数、每金与不歪/歪、UP 光锥，并用纯 Node.js 绘制 1200px PNG（文字/色块，不打包图标）；复用米游社绑定，缓存同样在 `ctx.storage` 的 `gacha:v1:<用户ID>:<uid>:<gid>` 按记录 id 合并，解除/重新绑定时清理；配套 `tests/gacha-sr.test.mjs` 7 项，更新 `tests/miyoushe.test.mjs`、`tests/gacha.test.mjs` 命令表与全量测试（62 项）。
- **米游社插件新增原神抽卡记录 `official.miyoushe`**：新增 `~原神抽卡记录 [角色/武器/常驻/新手/集录]`，一次查询五池总览或指定池详情；卡片由插件内纯 Node.js 绘制为 1200px PNG（文字/色块布局，不打包游戏图标、不回显 Cookie），展示总抽数、五星数、平均每金、小保底不歪率、出金历史、每 UP 角色花费折算原石与最近 40 条记录；复用已有米游社绑定，未绑定自动发起扫码；抽卡数据按 `gacha:v1:<用户ID>:<uid>:<gid>` 缓存在插件私有存储并按记录 id 合并，解除绑定或重新绑定时清理该用户缓存；配套 `tests/gacha.test.mjs` 8 项、`tests/miyoushe.test.mjs` 更新命令列表。
- **米游社绑定与签到插件 `official.miyoushe`**：新增 `~扫码绑定`、`~签到`、`~解除绑定`；支持二维码登录（纯 Node.js + 内置 MIT uqr 生成 PNG，二维码不落盘）和私聊发送完整 Cookie 两种绑定方式，群里出现 Cookie 会拒绝并提示撤回；绑定信息只写入 `ctx.storage`（`binding:<QQ>`），签到同时查询原神与星布谷地角色并返回各自结果；`~签到` 未绑定时自动发起二维码流程；配套 `tests/miyoushe.test.mjs` 覆盖扫码轮询、群聊隐私、Cookie 监听、签到双游戏和解除绑定。
- **官方热榜插件 `official.hotnews`**：新增 `~热搜` 指令，一次发送两张卡片：B站综合热门（`popular` 失败自动回退 `ranking/v2`）与知乎实时热榜（各前 10 条）；插件内用纯 Node.js 绘制 1200px PNG（位图字库，零运行时依赖），接口临时失败仍输出带错误提示的卡片；配套 `tests/hotnews.test.mjs` 覆盖指令出图、B站回退和计数格式化。
- **官方游戏图鉴插件 `official.catalog`**：内置 260 张原神武器、65 张原神圣遗物套装、1014 张原神料理、172 张崩铁光锥、64 张崩铁遗器图鉴（宽 1080px WebP 预渲染成品，共 1575 张；料理含 303 种普通 × 美味/普通/奇怪 + 105 张特色）；支持 `~雾切`、`~绝缘`、`~仙跳墙`、`~蒙德往事`、`~星海巡航`、`~过客`、`~星神陨落` 等名称/外号/简称直出，及 `~武器/原神武器`、`~圣遗物/原神圣遗物`、`~料理/原神料理`、`~光锥/崩铁光锥`、`~遗器/崩铁遗器` 等显式写法；自用直出顺序为 原神圣遗物 → 原神武器 → 料理 → 崩铁光锥 → 崩铁遗器，跨游戏同名简称按此前缀取原神侧，显式 `~遗器` 仍查崩铁；重名按类别列候选；角色别称（原神 猎人/嘟嘟可/少女/长夜，崩铁 点赞/鼹鼠党/塔利亚/零号/救世主）不做直出；料理特色卡不加品质前缀。
- **图鉴怪物图鉴**：`official.catalog` 补入 576 张原神怪物（按名称去重，同名异种魔兽合并）与 295 张崩铁怪物，共 871 张宽 1080px WebP 预渲染成品（图鉴总数 2446 张）；支持 `~若陀龙王`、`~火深渊法师`、`~银鬃近卫`、`~可可利亚` 直出及 `~怪物`/`~原神怪物`/`~崩铁怪物`/`~星铁怪物` 等显式写法；直出顺序更新为 原神圣遗物 → 原神武器 → 料理 → 原神怪物 → 崩铁光锥 → 崩铁遗器 → 崩铁怪物，黄金蟹同名先走料理；角色别称/角色名（柴犬、史瓦罗、布洛妮娅、杰帕德、流浪者、银枝）不做直出，显式命令仍可查；单字怪物名（狐、鸦）不直出。
- **星布谷地六类图鉴**：`official.catalog` 补入 265 张植物、269 张生物、160 张菜肴、1051 张家具、744 张服饰与 11 张友邻图鉴（共 2500 张宽 1080px WebP 预渲染成品，图鉴总数 4946 张）；支持 `~植物 胡萝卜`、`~生物 机械虾`、`~菜肴 时蔬烧烤派对`（`~食物` 同义）、`~家具 …`、`~服饰 …`、`~友邻 云果`，`~星布谷地植物`/`~星谷植物`/`~植物图鉴` 等前缀与后缀写法，以及 `~星布谷地 云果`（别名 `~星谷 云果`）按名称自动匹配六类、`~星布谷地 植物 胡萝卜` 指定类别；索引里的无效条目「一叶竹溪」（道具非服饰）及 51 个手持物/特饮/烟花等非服饰条目、服饰缺少页面的 14 个旧名、友邻「友邻预设」，以及 5 个菜肴、12 个生物、17 个家具的失效旧名均不生成卡片。
- **游戏日历兼容自用写法**：`official.calendar` 新增 `~原神日历`、`~崩铁日历`、`~星铁日历`、`~绝区零日历`、`~星布谷地日历`，与 `~日历 原神` 等旧写法等价；帮助菜单按组展示。
- **官方角色攻略插件 `official.guide`**：指令改为 `~女皇攻略`、`~原神女皇攻略`、`~崩铁流萤攻略`、`~绝区零艾莲攻略`（旧的 `~攻略 女皇` 等形式仍兼容），支持重名角色按游戏区分、前缀统称列出多个形态；内置 293 张预渲染攻略卡成品（原神 133 / 崩铁 96 / 绝区零 64，1360px PNG，约 690 MB，与自用版一致），运行时直接发送图片，不依赖截图服务。
- 攻略卡角色素材来自米哈游公开资料，底图来自小鱼素材库，仅用于非商业展示，素材授权说明见 `plugins/official.guide/assets/NOTICE.md`。

## 0.3.1（2026-12-22）

### 新增

- **官方游戏日历插件 `official.calendar`**：指令 `~日历 原神`、`~日历 崩铁`、`~日历 绝区零`、`~日历 星布谷地`，生成活动/卡池/深渊日历卡片；数据来自米游社官方公告与排期，卡片由插件内纯 Node.js 渲染为 PNG（不依赖外部截图服务），支持短缓存和失败回退。
- 插件自带 ZCOOL KuaiLe（SIL OFL 1.1）位图字库与数据层，零 npm 运行时依赖；字库生成脚本为 `scripts/build-calendar-fonts.py`。

## 0.3.0（2026-12-20）

### 项目更名为小鱼机器人 XiaoyuBot

- 项目正式更名为**小鱼机器人 XiaoyuBot**：仓库 `little-yuxi/xiaoyu-bot`，包/CLI `xiaoyu-bot`，环境变量前缀 `XIAOYU_BOT_*`；README、官网、示例、DSH 宿主 bundle 与插件市场条目同步更新。
- 继续兼容上一版 `MIYOUCABIN_*` 和最早已有部署的 `YUCABIN_*` 环境变量；三者同时存在时 `XIAOYU_BOT_*` 优先。
- DSH 宿主插件改用 `xiaoyuBotDir` 配置项，同时兼容旧 `miyoucabinDir`；插件 id/名称更新为 `xiaoyu-bot`。
- 本版仍沿用旧图标，新图标待主人从备选方案中选定后替换。

## 0.2.0（2026-12-20）

> 0.1.x 旧条目中的「鱼舱 / YuCabin」与旧仓库链接为历史记录，对应行为以当时版本为准。

### 更名与定位

- 项目由「鱼舱 YuCabin」更名为**米游鱼舱 MiyouCabin**，突出米游游戏插件优先的定位；GitHub 仓库改为 `little-yuxi/miyoucabin`，包/CLI 改为 `miyoucabin`，环境变量前缀改为 `MIYOUCABIN_*`（继续兼容旧的 `YUCABIN_*` 环境变量，方便已有部署平滑升级）。
- 更新 README、项目官网、示例插件说明与 DSH 插件展示信息，明确官方重点是米哈游系游戏插件，其他游戏由社区按插件接口开发或提 Issue。
- README 增加「为什么是米游鱼舱」优势说明与「现在就能用的功能」清单，明确 0.2.0 已验证能力与迁移中路线；官网修正功能文案，不再把迁移中的米游插件/素材上传写成已完成。

## 0.1.1（2026-12-20）

### 新增与改进

- **DSH 宿主 bundle**：根 `package.json` 声明 `dsh.bundle` 和 `engines.dsh`，附 `cordis.patch.yml`、`src/dsh-plugin.mjs`、`locale`、`icon.svg`、`docs/DSH_PLUGIN.md`；`dsh plugin add github:little-yuxi/yucabin` 可启动/停止鱼舱子进程（健康检查、防重复启动、`autoStart` 等配置），并导出图标与中英文展示信息。
- **网页控制台可安装为 PWA**：新增 `manifest.webmanifest`、Service Worker、192/512/apple-touch 图标，注册 `/console/manifest.webmanifest`、`/console/sw.js`、`/console/icons/*`；在 HTTPS 或 localhost 下浏览器可安装到桌面，页面顶部也会出现「安装到桌面」按钮。
- 控制台改为更可爱的海洋/鲸鱼主题：圆角贴纸卡片、粉蓝马卡龙色、气泡与星星装饰、圆滚滚鲸鱼插画、移动端适配；截图同步更新。
- 控制台「自定义」新增「管理员口令」：输入当前口令和新口令即可修改（8–256 位），写入数据目录 `admin-token` 并立即生效，其他登录会话失效；数据目录口令文件优先于 `YUCABIN_ADMIN_TOKEN` 初始口令。
- 修正控制台入门步骤中的建插件命令为 `node scripts/create-plugin.mjs`。
- 新增 [docs/INTEGRATIONS.md](docs/INTEGRATIONS.md)：AI 作为插件、鱼舱作为 DSH 插件、DSH 作为 AI/Agent 后端的接入方案；附带 [examples/community.ai-chat](examples/community.ai-chat) OpenAI 兼容接口示例插件，并在插件 API 文档补充 `ctx.config`。
- README 增加 4 张控制台截图；官网展示区增加自定义/口令截图、PWA 说明、仓库二维码与 FAQ。

### 修复与文档补充（2026-12-20 配置/环境审计）

- `YUCABIN_DATA_DIR` 现在真正生效，并优先于兼容别名 `YUCABIN_DATA`；修复 Docker/自定义数据目录被忽略的问题。
- CLI 启动时自动读取项目根目录 `.env`（已存在的系统环境变量优先）。
- 控制台保存设置时保留磁盘上已有的 `adapter.accessToken`，同时仍不回写管理员令牌。
- Docker 示例把配置、令牌、插件存储和素材都放进命名卷 `/data`（`YUCABIN_CONFIG=/data/config.json`、`YUCABIN_DATA_DIR=/data`），避免只读配置导致控制台保存失败和重创建容器丢数据；补充预置配置与挂载自定义插件说明。
- `npm run dev` 去掉 Unix 专用环境变量前缀，Windows 可直接运行。
- 修正文档中数据路径（插件存储为 `data/plugins/<id>.json`，会话只在内存）、补充 [配置与环境变量](docs/CONFIGURATION.md)、[各系统使用指南](docs/PLATFORMS.md)（Windows / macOS / Linux / WSL / Docker），并在 NOTICE 写明参考项目与致谢。
- 密钥扫描器兼容带引号的占位值示例。

### 已知边界

- 目前为预览版：真实 QQ/OneBot 联调、HTTPS/域名、登录限速、更新签名和长稳测试尚未完成，见 `docs/CHECKLIST.md`。
- 插件运行在主机同进程中，不提供强隔离；只安装信任的插件。
- 仓库地址为 `https://github.com/little-yuxi/yucabin`；自定义主页域名和 HTTPS 待后续迭代。PWA 安装需要 HTTPS 或 localhost。

## 0.1.0 初始开源预览版（2026-12-20）

### 新增

- 可配置核心：品牌、主题、指令前缀、访问控制、适配器、插件目录；配置 JSON 深度合并，拒绝原型污染键，磁盘不落管理员令牌。
- 事件总线与指令路由：默认 `~ / ！ !` 前缀，私聊/群聊访问控制，子命令与参数解析。
- 插件系统：`plugin.json` 清单、权限声明与运行时校验、`ctx` 能力接口、插件启用/停用、模板生成器和模板测试。
- 定时调度：数字/范围/步长 cron 与间隔任务；插件停用或卸载会取消其任务。
- 存储与素材：插件私有 JSON 存储、素材目录路径安全校验、图鉴插件示例页面。
- 卡片出图：插件可通过 `ctx.sendImage` 发送图片，不依赖 AI。
- 更新机制：`make-release` 生成发布包和 sha256 清单；`update check/apply/rollback` 支持原子切换与失败回滚。
- 适配器：mock 适配器（演练）和 OneBot 11 正向 WebSocket 适配器（离线归一化测试）。
- 控制台：网页登录、状态总览、插件启停、插件页面、主题与品牌自定义、更新检查。
- 官方网站：纯静态单页，内置产品特性、插件示例、截图、快速开始与 FAQ。
- 部署：`Dockerfile`、`deploy/docker-compose.yml`、`deploy/nginx.conf`、`.env.example` 与 GitHub Actions CI。
- 文档：README、架构、插件 API、游戏插件开发指南、部署、安全、贡献指南、行为准则、发布检查清单和服务器演练记录。
- 开源：仓库公开为 `little-yuxi/yucabin`，Apache-2.0；当前官方插件路线重点为米哈游系游戏，其他游戏欢迎社区按插件 API 开发或提 Issue。
