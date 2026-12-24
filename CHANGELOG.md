# 更新日志

本项目遵循 [Semantic Versioning](https://semver.org/lang/zh-CN/)。

## 未发布

### 新增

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
