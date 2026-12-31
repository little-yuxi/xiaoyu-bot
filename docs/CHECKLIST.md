# 小鱼机器人 XiaoyuBot 发布与开源检查清单

> 状态：`[x]` 已完成并验证 · `[ ]` 未完成/后续迭代 · `[~]` 当前范围可不做，但正式稳定版发布前要处理
> 当前版本：0.7.0 已上线（2026-12-31 更新；2026-12-20 更名小鱼机器人 XiaoyuBot，含 PWA 与 DSH 宿主 bundle）。后续迭代继续逐项核验，不把未做的写成已完成。
> 说明：这是维护者发布前自查用的内部清单，不是使用教程；各条勾选记录停在对应发布/核查时间，最新用法请以 [README](../README.md) 和 [QUICKSTART.md](QUICKSTART.md) 为准。

## 0. 发布边界

- [x] 仓库已于 2026-12-20 公开发布：`https://github.com/little-yuxi/xiaoyu-bot`（默认分支 `main`）。
- [x] 维护者已明确授权开源；后续公开迭代走 PR，重大问题允许回滚。
- [x] 小鱼私有素材（38 张批量图、私有二创、表情库原图）未进入本仓库。
- [x] 服务器部署使用独立目录 `/opt/xiaoyu-bot-rehearsal`，不覆盖其他服务。
- [x] 已在真实服务器完成开源前演练（2026-12-20）：站点/控制台/登录/权限/mock 指令/图鉴/资源占用全部验证，记录见 `docs/REHEARSAL.md`；原微信/Redis 服务保持运行。
- [x] GitHub 仓库归属和名称：`little-yuxi/xiaoyu-bot`；[ ] 自定义主页域名与 HTTPS 待后续迭代。
- [x] 开源许可证：主仓 Apache-2.0（见 `LICENSE`、`NOTICE`）；官方插件在独立仓库（0.7.0 起为 `xiaoyu-bot-plugin-{miyou,bili-dynamic,hotnews}`），其中 `xiaoyubot.miyou` 插件代码按 AGPL-3.0-only 发布（见 `xiaoyu-bot-plugin-miyou/LICENSE-AGPL-3.0.txt`）。

## 1. 命名与边界

- [x] 项目名统一为「小鱼机器人 XiaoyuBot」（曾用名：鱼舱 YuCabin、米游鱼舱 MiyouCabin），包名/CLI `xiaoyu-bot`，仓库 `little-yuxi/xiaoyu-bot`，环境变量前缀 `XIAOYU_BOT_*`；兼容旧 `MIYOUCABIN_*`、`YUCABIN_*` 前缀。
- [x] README 开头写明定位：可自托管、插件化的 QQ 群生活助理平台。
- [x] README 说明不是什么：不是通用 LLM 聊天框架、不是 QQ 协议端、不强制 DSH/AI。
- [x] README/网站写清和云崽的差异：不兼容云崽插件，不替代云崽的成熟插件生态。
- [x] 项目自己带网页控制台，不依赖 DSH 界面或 aurabot。
- [x] 示例素材为自己绘制的 SVG；动态卡片于 2026-12-24 按维护者要求改为自用版外观，打包官方底图/图标/模板并记录来源与素材声明（见 `NOTICE` 与 `xiaoyu-bot-plugin-miyou/NOTICE.md`）；此前“不打包版权素材”的旧约定已由维护者更新。

## 2. 核心功能验收

- [x] 配置：无配置文件也能启动；`config.example.json` 可复制；默认值与文件值深度合并。
- [x] 配置：主题色、圆角、品牌名、标语、页脚、端口、监听地址、访问控制可自定义。
- [x] 配置：拒绝原型污染键（`__proto__` 等）；磁盘不写回管理员令牌。
- [x] 指令：统一前缀解析（默认 `~ / ！ !`）与子命令分发。
- [x] 指令：私聊/群聊访问控制；`allowAll`、`allowPrivate`、白名单用户/群、主人 QQ（`ownerUsers`，私聊自动放行）可配置。
- [x] 事件：插件可订阅消息事件；插件停用后不再收到。
- [x] 调度：cron 解析（数字、列表、范围、步长）和间隔任务；停用插件/移除插件会取消任务。
- [x] 存储：插件私有 JSON 存储；素材目录解析阻止路径穿越。
- [x] 渲染：卡片/图片发送接口 `ctx.sendImage`；无 AI 也能出图。
- [x] 更新：`make-release` 生成 tar/清单（含 sha256）；`update check/apply/rollback` 可校验并切换版本。
- [x] 更新：更新失败时保留旧版本；`previous` 可回滚；压缩包路径安全校验。
- [x] 一键安装与看护（2026-12-27，0.4.0）：`scripts/install-vps.sh` 支持 systemd Linux 一键安装/升级、缺少 Node.js 时自动下载 22.14、版本目录 + `current`/`previous`、旧源码目录迁移备份、控制台地址/令牌输出；`src/supervisor.mjs` 由 systemd 唯一拉起并看护子进程，健康检查失败自动回滚；`src/update-service.mjs` 支持下载进度、sha256 校验、任务互斥、更新/回滚与进度事件，控制台可一键更新。已在真实 VPS 上迁移验证。
- [x] 控制台更新接口和 UI：`GET /api/update`、`POST /api/update/apply|rollback`、`GET /api/update/events|job`；写接口要求登录会话并校验同源 Origin；非托管部署只检查版本并提示手动更新。
- [x] 控制台运行健康与日志页（2026-12-28，0.4.4）：首页显示运行时间、内存、启动时间、QQ 连接状态、今日收到消息数/失败数（跨日归零、重启清零），连接断开或重连失败时顶部红色提示条并记 error 日志；新增第 7 个「日志」页签，内存环形缓冲最近 500 条，2 秒增量拉取，可按级别筛选、暂停、刷新、清空；`GET /api/logs` 需登录并支持 `since`/`level`/`limit`。
- [x] 控制台首次设置管理员口令（2026-12-29，0.4.8）：无口令且无环境变量时，首次打开控制台由本机/局域网用户设置 8–256 位口令（两次确认），写入 `data/admin-token`（0600）并自动登录；已有口令、环境变量与 VPS 安装流程不受影响。
- [x] DSH 插件集成更新（2026-12-29，0.4.5–0.4.7）：兼容 DSH 0.4.0-rc.1；插件「设置」与 DSH 设置中提供 QQ 接入入口及 QQ 插件冲突处理；图标改为控制台同款头像，概述重写为中文。
- [x] DSH 设置页回滚与「控制台连接」入口（2026-12-29，0.4.11）：撤销 0.4.10 无法加载的设置迁移与宿主桥接，插件行恢复 `xiaoyu-bot`，包级设置通过 `plugins.bundle.config` 显示控制台连接入口，组件行保留 QQ 接入/冲突提示；修复 Windows 素材包中文文件名解压（tar `hdrcharset=UTF-8`）。
- [x] 控制台 QQ 接入自动填入 NapCat 默认地址（2026-12-30，0.4.12）：未保存过 wsUrl 时默认填入 `ws://127.0.0.1:3001`，保存过的地址优先显示，仍可手动修改；由后端同一默认值提供，手机/电脑打开控制台看到的一致。
- [x] 游戏素材包下载提速（2026-12-30，0.4.13）：下载前自动测速，支持 Range 的包按 1 MiB 分片、默认 4 路并发并断点续传，30 秒无新数据自动换源；可设 `XIAOYU_ASSETS_MIRRORS` 自定义镜像，仍校验大小与 sha256。
- [x] Windows 素材包/更新包解压改用 `modern-tar`（2026-12-30，0.4.14）：修复中文 Windows 的 bsdtar 按 GBK 转文件名时「•」等字符被当空路径跳过、`tar` 退出码 1 导致整包安装失败的问题；`extractRelease` 改异步，Linux/macOS 仍用系统 tar。
- [x] 控制台图标统一为小鱼头像（2026-12-30，0.4.15）：浏览器标签 favicon、PWA 图标（192/512）与 apple-touch-icon 换成由 `avatar.jpg` 生成的小鱼头像；图标地址加 `?v=20261230`，离线壳缓存升到 v24。
- [x] 米游社自动签到、体力溢出提醒与控制台 Cookie 管理（2026-12-30，0.4.16）：`~自动签到 开/关`、`~体力提醒 开/关` 默认关闭、只能群里开启，签到成功/失败与体力快回满时都在群里 @ 本人（不私聊、全天候、自动签到 10 分钟轮询、体力 30 分钟轮询，同日同一段体力只提醒一次）；`~签到` 与定时签到附「签到便笺」卡片，`~体力` 附「体力便笺」卡片；控制台插件页「Cookie 管理」可看绑定 QQ / 米游社账号 / 绑定天数 / 时效检测并手动删除；`npm test` 全量 238 项通过。
- [x] 控制台插件 / 素材按游戏重新分区并移除骰子（2026-12-30，0.4.17）：原神 / 崩坏：星穹铁道 / 绝区零 / 星布谷地 / 今日热搜 / 通用插件；4 个游戏素材包横排且下载按钮对齐；公共底座自动带上不单列；指令菜单插件不在列表显示；`official.dice` 与 `~dice` 移除；`npm test` 全量 237 项通过。
- [x] DSH 插件停用后子进程残留修复（2026-12-30，0.4.18）：清理从永不触发的 `ctx.on('dispose')` 改为 Cordis `ctx.effect`，停用/卸载时等待子进程退出、超时强制结束；`npm test` 全量 238 项通过。
- [x] B 站动态推送插件（2026-12-30，0.4.19）：新增 `official.bili-dynamic`（4 个官方账号动态、抽奖/中奖转发过滤、控制台 Cookie 与按游戏分组的群号设置页、单条最多 4 图/合并 1 图卡片），控制台插件页新增「B 站动态」分类；`npm test` 全量 245 项通过。
- [x] 米游小管家四合一（2026-12-31，0.4.20）：`official.calendar` / `official.catalog` / `official.guide` / `official.miyoushe` 合并为 `official.miyou`（63 个指令、Cookie 管理页、四游戏日历、图鉴、攻略），控制台只保留一个开关；旧插件配置、存储与素材目录自动迁移；素材包仍按游戏分发；`npm test` 全量 249 项通过，新增 `tests/miyou-merge.test.mjs` 4 项验证。
- [x] 官方插件拆仓与独立 npm 包（2026-12-31，0.5.0）：五个官方插件迁到 `little-yuxi/xiaoyu-bot-plugins` 一仓多包，主仓通过 npm 依赖安装（`xiaoyu-bot-plugin-*`），公共能力抽为 `xiaoyu-bot-plugin-sdk`；插件 ID 从 `official.*` 统一改为 `xiaoyubot.*`，旧配置/存储自动迁移；插件仓库测试 149 项通过，主仓测试 100 项、冒烟测试与密钥扫描通过。
- [x] 控制台插件市场（2026-12-31，0.6.0）：插件页按游戏助手 / 资讯推送 / 聊天娱乐 / 实用工具 / 其他分类；官方插件内置展示，第三方插件按 npm `xiaoyu-bot-plugin` 关键词搜索，安装先展示权限并二次确认，支持一键安装 / 更新 / 卸载 / 启停；市场插件装在 `<数据目录>/plugin-market/plugins/<包名>/`，SDK 通过数据目录软链提供；`plugin.json` 支持可选 `category`，未填自动推断；新增 `tests/plugin-market.test.mjs` 3 项，主仓 `npm test` 全量 103 项通过。
- [x] 会话持久化：控制台登录会话写入 `<数据目录>/sessions.json`（只存 sha256，0600），重启后仍登录；登出/改管理员口令即时失效。
- [x] 适配器：mock 适配器用于演练；OneBot 11 正向 WebSocket 适配器已实现。
- [x] 适配器：OneBot 非消息事件忽略，消息统一为 `{chatId,userId,nickname,text,...}`。
- [x] 真实 QQ/NapCat 环境跑通 OneBot 适配器（2026-12-27 联调通过）。
- [ ] Windows 实机验证控制台「一键接入」（真实下载 NapCat 便携包、启动、扫码登录 QQ 与自动切换）；目前仅有模拟下载/WebUI 的自动测试，未在 Windows 实机联调。
- [~] Linux x64 实机验证一键接入（Ubuntu 24.04 VPS）：真实下载/校验/便携解压 QQ 3.2.28 与 NapCat.Shell v4.18.42，自动启动 Xvfb 与便携 QQ 并产出登录二维码，停止后清理干净（2026-12-27）；未扫码登录，控制台页面一键操作本身仍靠自动/接口测试。
- [x] 多适配器：QQ 官方机器人适配器已实现（`src/adapters/official.mjs`，基于 `@tencent-connect/qqbot-nodejs`，需 npm install）并通过真实机器人私聊联调（2026-12-27）；OneBot 反向、DSH 事件适配留到后续版本；文档需保持实情，不写未实现的功能。

## 3. 插件系统与重构

- [x] 插件目录结构：`plugin.json` + `index.mjs`，声明 `id/name/version/description/permissions`。
- [x] 插件 `id`、路径安全校验；只允许加载指定目录内插件。
- [x] 插件权限声明与运行时校验：未声明权限调用即报错。
- [x] `ctx` 提供 `command/on/reply/send/sendImage/job/web.route/web.page/storage/fetch/asset` 等能力。
- [x] 插件启用/停用只改配置，重启后状态持久化；停用时释放指令、事件、任务、HTTP 路由、页面。
- [x] 游戏素材按游戏拆成 5 个素材包（`assets-2`，schema 2），默认只启用基础菜单；控制台「插件」页对应游戏分类与 `~游戏包` / `~下载` / `~卸载` 可按需下载/卸载，缺包提示、sha256 校验、装/卸自动切换游戏插件、旧素材目录兼容与按需测试均已覆盖。
- [x] 插件卸载/删除后代码移除；数据保留由用户自己决定。
- [x] 插件配置与页面：插件页自动带控制台会话与主题变量。
- [x] 官方插件全部通过插件接口实现：菜单、图鉴页面。
- [x] `scripts/create-plugin.mjs` 可生成新插件模板，模板自带可运行测试。
- [x] `docs/PLUGIN_API.md` 记录全部接口与权限名。
- [~] 插件隔离/沙箱（同进程，信任本地插件）在 `SECURITY.md` 写清楚；未宣称隔离。
- [ ] 将现网原型（aurabot `yuxi-cmd`、控制台定时脚本）迁成小鱼机器人核心/插件形态（后续迭代；首批重点是米哈游系游戏插件，文档不冒充实装完成）。

## 4. 自由度（“一切可自定义”）

- [x] 品牌：名称、英文名、标语、页脚可改。
- [x] 外观：强调色、浅色底、表面色、文字色、圆角、字体可改；控制台主题通过 CSS 变量注入。
- [x] 指令前缀可配置。
- [x] 访问控制、适配器 URL/Token、插件目录、禁用列表可配置。
- [x] 插件配置可通过控制台读取/保存（含密钥掩码/环境变量覆盖策略说明）。
- [x] QQ 接入页改为分类选择（QQ 协议 / 腾讯官方机器人 / 微信接入开发中）；官方机器人 AppID / AppSecret 可在页面填写并保存，AppSecret 存 `<数据目录>/official-credentials.json`（0600）、不写进 `config.json` 且接口不回显，页面有警戒提醒；有单元、接口与浏览器检查。
- [x] 官方机器人引导补充获取 AppID / AppSecret 的步骤与 QQ 开放平台链接（2026-12-27，0.3.14）：创建机器人、在「开发设置 / 开发管理」复制 AppID、生成 / 重置 AppSecret 并立刻保存；明确 AppSecret 通常只完整显示一次，白名单要填 32 位 openid 而不是 QQ 号 / 群号。
- [x] 网站为纯静态文件，文字/配色/截图可直接替换，不依赖构建工具。
- [x] 插件页面可自定义 HTML/CSS/JS，自动继承主题变量；每页提供一个小型无数据库存储 API。
- [x] 指令卡片背景可自定义（2026-12-27）：控制台「自定义 → 指令卡片背景」支持随机/固定、内置底图参与随机开关、删除内置背景（记录到 `<数据目录>/card-art/index.json`，可一键恢复）、上传/删除自定义背景（jpg/png/webp ≤8MB），作用于菜单/日历/热榜共享卡片，保存即生效；有 API 与单元/端到端测试。
- [~] 安卓控制台 App（预览 0.2.0-preview，2026-12-28）：控制台右上角「下载 App」弹窗与引导页（填/扫控制台地址、保存、返回修改）已完成，App 内打开时自动隐藏下载入口（普通浏览器正常显示）；APK 构建后校验签名与包内 `assets/site`，并随 Release 上传 `xiaoyu-bot-console.apk`。机器人本体仍不在手机运行；尚未在 Android 真机安装验证，真机检查由维护者预览时补充，正式版前需补做。
- [ ] 官方插件全部可无痛替换/隐藏默认页面（当前菜单/图鉴都可在控制台关闭）。
- [~] 内置指令文案、默认卡片模板可在后续版本开放成模板文件；当前以插件方式改写。

## 5. 安全与隐私

- [x] 仓库内没有真实密钥、服务器密码、GitHub Token、个人令牌。
- [x] `scripts/check-secrets.mjs` 加入 CI；扫描全部文本文件。
- [x] 控制台登录用管理员令牌；Cookie `HttpOnly`、`SameSite=Lax`；登出清 Cookie。
- [x] 登录失败返回统一的 401；设置页不回显令牌。
- [x] 文件/素材接口做路径解析与扩展名白名单；禁止 `..`、绝对路径、软链接逃逸。
- [x] 插件路由用插件命名空间；页面请求校验登录。
- [x] 配置保存不落盘管理员令牌（环境变量/示例值除外）。
- [x] 访问默认拒绝非白名单 QQ 用户/群；mock 演练入口需显式开启。
- [~] 登录暴力尝试限速/锁定（当前单机版未做，部署在公网前应加反代限速）。
- [~] 生产 HTTPS/TLS（演练站 HTTP，仅用于验收；正式部署用 HTTPS）。
- [~] 更新清单签名（当前仅 sha256 完整性；正式分发前可加 minisign/GPG 或 HTTPS 固定源）。
- [x] 发布前人工复查与密钥扫描：无密钥、无个人 QQ/UID、无服务器 IP/域名；`node scripts/check-secrets.mjs` 通过（后续提交继续在 CI 扫描）。

## 6. 测试矩阵

- [x] 单元测试：`node --test`（配置、主题、路径安全、cron、更新校验/切换/回滚、更新任务、看护进程启动/健康检查/自动回滚、OneBot 归一化）。
- [x] 集成测试：服务器登录/鉴权、插件启停、mock 指令、图鉴页面与素材路由、设置不回写令牌。
- [x] 动态卡片 HTML 截图：`tests/gacha-html.test.mjs` 在存在 Chromium 时验证三游戏总览 1200px PNG；`tests/zzz-endgame.test.mjs`、`tests/zzz-more.test.mjs` 在存在 Chromium 时验证绝区零 8 张纯 HTML 终局卡为 1200px PNG；CI 显式选择 Chromium/Chrome 并设置 `CHROME_BIN`（找不到会失败），本地无 Chromium 时这些测试跳过；原有 15 类由纯 Node.js Canvas 文字卡回退覆盖；`tests/gs-profile.test.mjs` 在存在 Chromium 时验证原神角色面板 HTML 出图（1200px），并覆盖动态角色名解析与监听；`tests/sr-profile.test.mjs` 在存在 Chromium 时验证崩铁角色面板 HTML 出图（1200px），并覆盖崩铁角色名解析、FP/DS/目标区服回退与监听；`tests/zzz-profile.test.mjs` 在存在 Chromium 时验证绝区零角色面板 HTML 出图（1200px），并覆盖绝区零角色名解析、FP/DS、指定 UID 官服查询与监听；`tests/html-shot.test.mjs` 在存在 Chromium 时验证常驻浏览器复用、内容缓存、三卡并行与崩溃自动恢复。
- [x] 冒烟测试：`node scripts/smoke-test.mjs` 覆盖 5 个官方插件清单、菜单与图库指令、1 个插件页面。
- [x] 插件模板测试：生成模板后 `node --test` 通过。
- [x] 控制台 UI：Playwright 检查登录/主体互斥、首页、插件页、设置页、390px 手机宽度无横向溢出；另验证「下载 App」弹窗桌面/手机布局、二维码、Esc/遮罩关闭与焦点、`localhost` 地址提示（本地测试脚本，不随包发布）。
- [x] 控制台 App 引导页：浏览器验证地址归一化、保存后进入、返回修改、扫码/摄像头失败兜底与手机/320px 宽度无横向溢出；APK 已检查 `assets/site`、权限与签名。
- [x] 网站 UI：桌面/手机截图与基本结构检查（详见演练记录）。
- [x] 更新演练：`make-release` 生成清单；`check/apply/rollback` 全链路本地验证。
- [x] 托管更新测试：本地模拟下载/校验/看护进程切换、通知失败回滚、健康检查失败自动回滚、更新任务互斥与 API 鉴权/Origin/进度事件、会话持久化；全量 `npm test` 201 项通过。
- [x] 密钥扫描：`node scripts/check-secrets.mjs` 通过。
- [~] 浏览器兼容：只做过 Chromium/WebView 与手机宽度；正式版补充 Firefox/Safari 说明。
- [~] 性能基线与长稳测试：正式版补 24h 长稳；当前内存上限 256MB 容器演练。

## 7. 文档与社区

- [x] `README.md`：定位、特性、快速开始、插件示例、更新、部署、安全说明、许可证。
- [x] `docs/ARCHITECTURE.md`：目录结构、请求流、权限边界。
- [x] `docs/PLUGIN_API.md`、`docs/DEPLOY.md`。
- [x] `SECURITY.md`、`CONTRIBUTING.md`、`CODE_OF_CONDUCT.md`、`NOTICE`、`LICENSE`。
- [x] `docs/REHEARSAL.md`：本次服务器演练记录（部署后更新）。
- [x] `CHANGELOG.md` 首版发布记录（0.1.0 初始开源预览版）。
- [x] 游戏插件 Issue 模板、游戏插件开发指南、贡献指南、CI 已添加；路线图见 README「当前重点：米哈游游戏插件」。
- [ ] 文档中所有链接、命令、路径在开源前重新逐条执行验证。

## 8. 首次公开发布记录（2026-12-20）

- [x] `git init` 并检查首次提交树；`.gitignore` 排除 `config.json`、`.env`、`data/`、证书、日志、私有素材。
- [x] 最终 `node --test`、`smoke-test`、`check-secrets`、控制台/网站 E2E 全部通过。
- [x] 版本号统一为 `0.1.0`（`package.json`、README、CHANGELOG）。
- [x] 生成发布包与更新清单的本地更新链路已验证（sha256/切换/回滚测试通过）；Docker Compose 部署已在真实服务器演练。
- [~] 自定义主页域名、HTTPS 证书、更新清单的正式托管地址后续迭代；仓库地址已回填 README/网站。
- [x] 确认 LICENSE/NOTICE 作者、年度和第三方 MIT/CC0 署名。
- [x] 推送 `main` 并打 `v0.1.0` tag / 发布初始 Release；发布公告写明“初始开源预览版，接口可能变化”。
- [~] 发布后持续监控 issue，及时回滚坏更新。

## 9. 演练环境清理

- [ ] 演练站后续关闭或改为仅维护者访问（管理员口令更换/私有化）。
- [ ] 清理 `/opt/xiaoyu-bot-rehearsal/deploy/.env` 中的演示令牌（或改为强随机并仅内网）。
- [x] 确认没有临时数据卷、浏览器测试脚本、截图残留或错误日志进入仓库。

## 10. 未完成风险清单（诚实记录）

- [x] 真机 QQ/OneBot 已在小鱼机器人中实测通过（2026-12-27）。
- [x] 官方 QQ 机器人适配器已通过离线单测（fake bot）与真实机器人私聊实测（2026-12-27）。
- [ ] 多群并发、大量插件、消息洪峰的限速/排队策略未做。
- [ ] 插件同进程运行，信任本地管理员安装的插件，不提供强隔离。
- [ ] 无数据库，所有数据为本地 JSON/文件；大规模部署需自行备份。
- [ ] HTTPS/域名/更新签名/登录限速等公网部署项，正式上线前补齐。
- [ ] 本地电脑一键安装包/桌面看护进程仍是后续阶段；当前 0.4.15 交付了 VPS systemd 一键安装、网页一键更新和可选的安卓控制台 App（预览，可填/扫服务器地址）。手机不是机器人运行环境，不宣称已支持 Windows 桌面服务或在手机里运行机器人；App 尚需 Android 真机验证。
