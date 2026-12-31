# 各系统使用指南

第一次部署、或者只想先跑起来看看效果，可以跟着 [QUICKSTART.md](QUICKSTART.md) 从零走一遍；这里按操作系统列出差异和常见问题。

小鱼机器人是一个无构建的 Node.js (ESM) 程序，Windows / macOS / Linux 都可以直接运行；默认 mock / OneBot 模式无 npm 运行时依赖，官方机器人适配器需安装 `@tencent-connect/qqbot-nodejs`。Docker 方式见 [DEPLOY.md](DEPLOY.md)。所有配置键和环境变量见 [CONFIGURATION.md](CONFIGURATION.md)。

## 通用前提

1. 安装 **Node.js 22.14 或更新版本**（<https://nodejs.org/>，Windows/macOS 用官方安装包，Linux 用发行版或 Node 官方二进制）。
2. 默认不需要 `npm install`；只有使用官方机器人适配器时运行 `npm install --omit=dev --no-package-lock`。不需要数据库、Redis、AI 服务或 DSH；`npm start` 只是 `node src/cli.mjs start` 的别名。
3. 默认监听 `127.0.0.1:8730`，控制台地址 `http://127.0.0.1:8730/console/`。
4. 需要真实 QQ 时，Windows 与 Ubuntu/Debian Linux x64 可在控制台「QQ 接入」页一键下载并启动 NapCat（按宿主系统自动选择物料），其他系统或架构另装 NapCat 或任意 **OneBot 11 正向 WebSocket** 实现（见 [接入 QQ](#接入-qq)）；也可以用腾讯官方 QQ 机器人（AppID/AppSecret，不需要 NapCat）；没有 QQ 也能用 mock 适配器演练指令。
5. 从 git 源码运行时默认不下载素材：启动后在控制台「插件」页对应游戏分类按游戏下载（公共底座约 10.8 MB + 原神约 296.1 MB / 崩铁约 127.1 MB / 绝区零约 20 MB / 星布谷地约 244.3 MB），或主人私聊 `~下载 原神`；`node scripts/fetch-assets.mjs` 仅用于开发/CI 一次性全量拉取到旧素材目录。
6. 动态卡片用无头 Chromium 截图：Windows/macOS 会自动识别已安装的 Chrome、Chromium 或 Edge（Edge 需 Chromium 内核）；Linux 需安装 `chromium` 或 `google-chrome`（如 `sudo apt install chromium`），也可用 `CHROME_BIN` 指定浏览器路径。缺少浏览器时日历/热榜/指令菜单回退文字卡，米游社部分卡片会提示安装。截图进程会常驻复用（空闲 120 秒自动关闭、崩溃自动重启）、多卡并行并带内存 LRU 缓存，可用 `XIAOYU_SHOT_MAX_CONCURRENCY`、`XIAOYU_SHOT_IDLE_MS`、`XIAOYU_HTML_CACHE_MAX_ENTRIES`、`XIAOYU_HTML_CACHE_MAX_MB` 调整。

```bash
node --version     # 需要 v22.14+；Windows PowerShell 同样
node scripts/fetch-assets.mjs  # 可选：开发/CI 一次性下载全部素材到 plugins/official.miyou/assets 下；正常启动不会自动调用
node --test        # 可选：运行内置测试
```

## Linux

```bash
cd /opt/xiaoyu-bot                 # 或任意目录
cp .env.example .env
# 编辑 .env：至少改 XIAOYU_BOT_ADMIN_TOKEN；需要局域网访问再改 XIAOYU_BOT_HOST=0.0.0.0
node src/cli.mjs start
```

- 后台运行可用 `nohup node src/cli.mjs start > xiaoyu-bot.log 2>&1 &`，更推荐用 systemd 管理（设置 `WorkingDirectory` 与 `EnvironmentFile=/opt/xiaoyu-bot/.env`）。
- 只在本机反代时保留 `XIAOYU_BOT_HOST=127.0.0.1`；直接对公网提供服务时用 nginx/Caddy 终止 HTTPS，不要把 8730 无保护暴露。
- 防火墙用 `ufw`/`firewalld`/安全组放行实际需要的端口。
- 更新器 `make-release`/`update apply` 依赖系统 `tar`（Linux 都有）。

## macOS

```bash
cd ~/xiaoyu-bot
cp .env.example .env
# 编辑 .env
node src/cli.mjs start
```

- 可执行 `brew install node@22` 后按 Homebrew 提示把 `node` 加入 PATH。
- 80/443 端口在 macOS 需要管理员或使用 nginx/Caddy；本地演练继续用 8730 即可。
- 双击或用 launchd 后台运行时，建议把 `WorkingDirectory` 设为仓库目录；`.env` 的查找位置是项目根目录，不是当前 shell 目录。

## Windows

推荐使用 **Windows 原生 Node 22 LTS** 或 **WSL2**。

### PowerShell（原生）

```powershell
cd C:\xiaoyu-bot
Copy-Item .env.example .env
notepad .env
node src\cli.mjs start
```

临时设置环境变量（不改 `.env`）：

```powershell
$env:XIAOYU_BOT_PORT = "8730"
$env:XIAOYU_BOT_HOST = "127.0.0.1"
$env:XIAOYU_BOT_ADMIN_TOKEN = "change-me-random-long-token"
node src\cli.mjs start
```

### CMD

```bat
cd C:\xiaoyu-bot
copy .env.example .env
node src\cli.mjs start
```

Windows 注意：

- `.env` 在项目根目录自动读取；系统 PowerShell/CMD 环境变量优先于 `.env`。
- `package.json` 的 `npm start`、`npm run dev` 已改成跨平台写法，不需要 `XIAOYU_BOT_DEV=1` 这种 Unix 前缀。
- 写入 JSON 的路径请用正斜杠（`C:/xiaoyu-bot/config.json`）或双反斜杠。
- [更新指南](DEPLOY.md)里的 `update apply` 使用 `tar.exe` 解包，需要 Windows 10 1803+ 自带版本；没有 `tar` 时请手动解压或使用 WSL/Docker。
- 插件的 `ctx.assetDir()`、`.env`、日志写权限取决于运行用户，别把项目放在需要管理员权限的目录（如 `C:\Program Files`）下运行。

### WSL2

```bash
cd /mnt/c/path/to/xiaoyu-bot     # 慢；建议把仓库放在 WSL 自己的 ext4 盘 ~/xiaoyu-bot
cp .env.example .env
node src/cli.mjs start
```

从 Windows 浏览器打开 `http://localhost:8730/console/`；IP/端口与 Linux 相同。WSL2 中同样需要 Node 22.14+。

## Docker

完整步骤、预置配置、自定义插件挂载和备份见 [DEPLOY.md](DEPLOY.md)。Docker 的一个理解要点：

- 从源码构建时 Dockerfile 不再自动下载素材（只安装官方机器人 SDK 可选依赖）；启动后在控制台「插件」页对应游戏分类按需下载，素材会存进命名的 `/data/game-assets/` 卷；
- 配置、`admin-token`、插件存储、素材都在命名卷的 `/data` 里；升级镜像不会丢。
- 控制台保存的配置写的是卷里的 `/data/config.json`，不是仓库里的 `config.json`。
- Windows 上用 Docker Desktop，命令可在 PowerShell 里执行。

## 网页控制台、PWA 与安卓控制台 App

小鱼机器人的管理界面内置在服务里；手机端可以用浏览器（PWA），也可以安装可选的安卓控制台 App：

- 启动后打开 `http://127.0.0.1:8730/console/`（`XIAOYU_BOT_HOST` / `XIAOYU_BOT_PORT` 可改）；手机、平板、电脑都能用浏览器访问，页面自适应。
- 要让同一局域网或公网的其他设备访问，把 `XIAOYU_BOT_HOST` 设为 `0.0.0.0`（或反向代理只转给本机），并配置防火墙/端口。**公网暴露前务必**设置强管理员口令，建议在前面加 HTTPS 反向代理（nginx / Caddy）。
- 支持 PWA：通过 **HTTPS** 或本机 `localhost` 访问时，Chrome/Edge 可点地址栏或控制台顶部「安装到桌面」，Android Chrome 可以「添加到主屏幕」，iOS Safari 用「分享 → 添加到主屏幕」。安装后以独立窗口运行；iOS 推荐这种方式。
- 纯 HTTP 的局域网地址仍可在浏览器里正常用；但浏览器只对 HTTPS/localhost 开放 Service Worker 和正式 PWA 安装，此时可以改配 HTTPS，或直接用浏览器访问。
- **安卓控制台 App（预览，`0.2.0-preview`）**：[下载 APK](https://github.com/little-yuxi/xiaoyu-bot/releases/latest/download/xiaoyu-bot-console.apk)，Android 8.0+。首次启动是随包本地引导页：填或扫你的控制台地址（支持 http/https 与局域网 IP），之后自动进入上次的控制台，在控制台内按返回键回连接页改地址；地址只保存在本机。它只是 WebView 控制台外壳，机器人本体仍要运行在你的 VPS/电脑上，手机必须能访问该服务（公网地址或同一局域网 IP，不能填 `127.0.0.1`）；公网建议 HTTPS，纯 HTTP 有被窃听风险。未上架应用商店，安装时需允许未知来源，升级需保持同一签名。源码、构建与签名说明见 [android/README.md](../android/README.md)。
- 控制台文件在 `src/web/`（`console.html`、`console.css`、`console.js`、`uqr.mjs`、`manifest.webmanifest`、`sw.js`、`icons/`），对应的 `/console/manifest.webmanifest`、`/console/sw.js`、`/console/uqr.mjs`、`/console/icons/<icon>.png` 路由会随服务一起启动；图标由项目自有的 `icon.svg` 生成。

## 接入 QQ

### Windows / Linux x64 一键接入

小鱼机器人在 Windows 或 Ubuntu/Debian Linux x64 上运行时，控制台「QQ 接入」页顶部会按宿主系统自动显示「一键接入 QQ（Windows）」或「一键接入 QQ（Linux）」：

1. 点「下载并安装 NapCat」：Windows 下载 NapCat v4.18.42 便携包（约 118MB，XingYunStar/NapCatQQ 归档，优先走 `gh-proxy.com` 镜像并校验 sha256），解压到数据目录 `data/napcat/`；Linux x64 另外下载 Linux QQ 3.2.28 便携版（`zydou/QQ-Linux`）与 NapCat.Shell v4.18.42（约 204MB 合计，校验 sha256），`dpkg-deb -x` 解压到 `data/napcat/linux/`，并写入 QQ 的 `loadNapCat.js` / `package.json` 启动入口。两者都会写入 `webui.json`（只监听 `127.0.0.1:6099`）和启用本机 `127.0.0.1:3001` WebSocket 服务器的 `onebot11.json`；
2. 点「启动 NapCat」，用手机 QQ 扫页面上的二维码登录机器人 QQ 小号（二维码由控制台在本地渲染，登录与验证码都在 NapCat 中完成，控制台不保存 QQ 密码）；登录成功后会把该 QQ 记到 NapCat 的 `webui.json`（`autoLoginAccount`），下次启动自动快速登录（Windows 传 `-q`，Linux 设 `NAPCAT_QUICK_ACCOUNT`）。NapCat 的 QQNT 登录数据隔离在 `data/napcat/profile/`（Linux 为 `data/napcat/linux/profile/`，通过 NapCat 的 `NAPCAT_QQ_DATA_DIR` 指向该目录并固定 `NAPCAT_WORKDIR`；Windows 另把 `USERPROFILE`/`HOME`/`PUBLIC`/`APPDATA`/`LOCALAPPDATA`/`TEMP`/`TMP` 也指向该目录兜底），不和系统上的桌面 QQ 共用登录库（升级后第一次需再扫一次码）；失败或登录记录失效时仍回退二维码；
3. 登录成功后控制台会自动把适配器切到「接入 QQ」，不需要手改配置或重启；页面也会显示昵称/QQ 号、PID 和自动切换结果。

Linux x64 注意：需要 Ubuntu/Debian 系系统（使用 `dpkg-deb`、`apt-get`），且以 root 运行或拥有免密 sudo；启动/安装前会检查 `Xvfb` 与 QQ 所需的 `libgtk-3-0`、`libnss3`、`libgbm1`、`libasound2`/`libasound2t64` 等共享库，缺失时自动用 `apt-get` 安装（安装失败会在控制台和终端给出手动命令；也可先自行安装后重试）。启动时控制台自动拉起并管理一个 `Xvfb` 虚拟显示器（`--ozone-platform=headless`），停止或退出时一并关闭。Linux ARM64 等架构不支持一键接入，请按下面的手动方式安装。

需要退出时点「停止 NapCat」。一键接入支持 Windows 与 Linux x64（Ubuntu/Debian）；其他系统、架构或想用自己安装的协议端时，按下面的手动方式接上任意 OneBot 11 正向 WebSocket 实现（NapCat、LuckyLillia 等都可以）。

### 手动接入（所有系统）

1. 安装 [NapCat](https://github.com/NapNeko/NapCatQQ) 或任意 OneBot 11 正向 WebSocket 实现并登录机器人 QQ；
2. 在 NapCat「网络配置」里添加 **WebSocket 服务器**（正向 WS），记下地址（常见是 `ws://127.0.0.1:3001`）和 access token（没设就留空）；
3. 打开控制台顶部 **「QQ 接入」**，在顶部选择卡点 **QQ 协议（OneBot 11 / NapCat）**，填入 WebSocket 地址、访问 token、允许私聊的 QQ 号、允许的群号和主人 QQ 号，可先点「测试连接」再点「保存并应用」；
4. 保存后立即切换适配器并开始连接，**不需要重启**；页面显示连接状态与最近错误，顶栏变为 `onebot · 已连接` 后，私聊机器人或直接在群里发 `~help`（群消息开头不用 @）；
   - **腾讯官方机器人**：先 `npm install --omit=dev --no-package-lock`。获取 AppID / AppSecret：用 QQ 登录 <https://q.qq.com/#/apps> 创建机器人，按需开通私聊 / 群聊能力；在机器人的「开发设置 / 开发管理」页复制 AppID，点生成 / 重置 AppSecret 并立刻保存（AppSecret 通常只完整显示一次，丢了只能重新生成）。然后在控制台点「腾讯官方机器人」选择卡，直接填 AppID / AppSecret 并保存（也可用 `XIAOYU_BOT_APP_ID` / `XIAOYU_BOT_APP_SECRET` 环境变量作初始值或回退，页面保存的凭据优先）；官方机器人的用户 / 群标识是 32 位 openid，不是 QQ 号或群号，白名单与主人列表要填对应平台实际收到的 id；群聊默认只响应 @，全量群消息需平台开启权限；被动回复有频率限制（单聊约每 60 分钟 4 次、群聊 5 次/60 分钟）。
5. 要手改或用于自动化部署时，也可以把 `config.example.json` 复制为 `config.json`（Windows 用 `Copy-Item config.example.json config.json` / `copy config.example.json config.json`），填入下面两段（其余保持默认即可），改完重启：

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

   - `adapter.type` 改成 `onebot`，`wsUrl`、`accessToken` 与 NapCat 那页保持一致；
   - `allowedUsers` 填允许私聊的人 QQ 号，`allowedGroups` 填允许使用的群号，`ownerUsers` 填主人 QQ 号（主人私聊自动放行，可用 `~主人` / `~插件` / `~指令` 主人指令）；`allowPrivate` 为 `false` 时会拒绝普通私聊（主人除外）；不想配白名单才用 `allowAll: true`（等于对所有人开放，不建议）。
   - 控制台「QQ 接入」页保存时会把 `adapter.accessToken` 写进 `config.json`（0600）；其他页面保存不会覆盖已有 token。不要把带 token 的配置提交到公开仓库。

没有真实 QQ 时，用默认 `mock` 适配器，在控制台首页「演练聊天」里输入 `~游戏包` 或 `~help` 验证页面和指令；接入 QQ 后想临时回到演练模式，在「QQ 接入」页切回「演练模式（mock）」并保存即可。

## 更新

- **VPS 一键安装（systemd，推荐）**：用 `curl -fsSL https://raw.githubusercontent.com/little-yuxi/xiaoyu-bot/main/scripts/install-vps.sh | sudo bash` 安装。程序进入 `/opt/xiaoyu-bot/releases/<版本>`，`data/`、`config.json`、`.env` 独立于版本目录；systemd 拉起看护进程。控制台「设置 → 软件更新」可以检查更新，并点「一键更新」自动完成下载、校验、切换、重启和健康检查；新版本起不来会自动切回上一版，也可以手动回滚。安装、迁移旧源码目录和可选环境变量见 [DEPLOY.md](DEPLOY.md)。
- **源码运行**：`git pull` 后按原来的方式重启进程。控制台「软件更新」页只会检查新版本，不提供一键更新按钮。
- **Docker / Compose**：拉取或构建新镜像后重启容器；容器内页面同样只检查版本，不会自我替换镜像。注意保留数据卷。
- **手动命令行**：非托管安装可以用 `node src/cli.mjs update check/apply/rollback --dir <安装目录>` 验证或切换 `~/.xiaoyu-bot/app`；切换后需要自行重启进程。更新包和更新清单在 GitHub Release 中同时提供。

## 常见问题

- **端口被占用**：改 `XIAOYU_BOT_PORT` 或停掉占用进程。
- **配置写坏启动失败**：看首行报错的文件和行列，修正 JSON；备份 `config.json` 后再改。
- **网页打不开**：确认 `XIAOYU_BOT_HOST`（本机 `127.0.0.1`，跨机器访问 `0.0.0.0`）、端口和防火墙。
- **QQ 接入保存后一直重连**：看「QQ 接入」页的最近错误，或先用「测试连接」；确认地址以 `ws://` 或 `wss://` 开头、端口和 token 与 NapCat 的正向 WebSocket 服务器一致。改完在网页保存即可立即生效，不需要重启。
- **测试失败提示找不到 `tar`**：Windows 更新/打包功能需要 `tar.exe`；Linux/macOS 自带。
