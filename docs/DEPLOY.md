# 部署指南

## VPS 一键安装（systemd，推荐）

Ubuntu / Debian 等带 systemd 的 Linux 服务器用 root 执行：

```bash
curl -fsSL https://raw.githubusercontent.com/little-yuxi/xiaoyu-bot/main/scripts/install-vps.sh | sudo bash
```

如果 `raw.githubusercontent.com` 打不开，可以改用镜像地址（以 `gh-proxy.com` 为例）：

```bash
curl -fsSL https://gh-proxy.com/https://raw.githubusercontent.com/little-yuxi/xiaoyu-bot/main/scripts/install-vps.sh | sudo bash
```

脚本流程：读取最新 GitHub Release 的 `update.json` → 校验版本与下载地址 → 需要时自动下载并校验 Node.js 22.14（nodejs.org，失败回退 npmmirror）→ 下载并校验发布包（GitHub 下载失败会回退 `gh-proxy.com` 镜像）→ 解压到 `/opt/xiaoyu-bot/releases/<版本>`，切换 `current` 软链接 → 生成 `.env`（随机管理员令牌、端口 8730）→ 注册并启动 `xiaoyu-bot` systemd 服务 → 等待 `/healthz` 就绪 → 尝试用 ufw / firewalld 放行端口并打印控制台地址、安全组提醒和令牌。

```text
/opt/xiaoyu-bot/
├── current -> releases/0.4.10    当前版本
├── previous -> releases/0.3.x    上一版本（更新成功后自动保留）
├── releases/<版本>/              每次更新独立目录，更新包自带运行依赖
├── runtime/node/                 没有可用 Node.js 22.14+ 时自动装到这里
├── data/                         数据目录（素材、插件存储、会话、日志、令牌等）
├── config.json                   配置
└── .env                          环境变量（含管理员令牌，0600）
```

`data/`、`config.json`、`.env` 不在版本目录里，升级和回滚都不会动它们；会话保存在 `data/sessions.json`，重启后无需重新登录。服务由 `src/supervisor.mjs`（看护进程）托管：systemd 只拉一个进程，它负责启动当前版本、接收网页更新任务、重启与健康检查、失败自动回滚。机器人在更新时会有一次短暂重启，QQ 需要重连（NapCat 会自动快速登录；官方机器人会重新建连）。

如果 `/opt/xiaoyu-bot` 里是旧版 git 源码部署，脚本会自动停止旧服务，把旧文件移动到 `legacy-backup-<时间>`，只保留 `data/`、`config.json`、`.env`，再写入新布局；原 `systemd` 的 drop-in 配置（例如 `/etc/systemd/system/xiaoyu-bot.service.d/official.conf`）会继续生效。生产迁移前仍建议先备份。

可选环境变量：

| 变量 | 说明 |
|---|---|
| `XIAOYU_BOT_HOME` | 安装目录，默认 `/opt/xiaoyu-bot` |
| `XIAOYU_BOT_PORT` / `XIAOYU_BOT_HOST` | 首次生成的 `.env` 中的监听端口/地址，默认 `8730` / `0.0.0.0`（已有 `.env` 不会被覆盖） |
| `XIAOYU_BOT_ADMIN_TOKEN` | 首次生成 `.env` 时使用的管理员令牌（省略则随机生成） |
| `XIAOYU_BOT_MANIFEST_URL` | 更新清单地址，可指向自建镜像或本地 `update.json` 做离线安装 |
| `XIAOYU_BOT_GITHUB_MIRROR` | GitHub 下载镜像前缀，默认 `https://gh-proxy.com`；设为 `off` 关闭回退 |
| `XIAOYU_BOT_NODE_VERSION` | 自动下载 Node.js 的版本，默认 `22.14.0` |
| `XIAOYU_BOT_NO_SERVICE=1` | 只解压和生成布局，不注册 systemd（测试/容器环境） |

控制台默认监听 HTTP。公网使用请配置域名和 HTTPS（例如 Nginx 反代，或 Cloudflare Tunnel 等），并只在安全组放行实际需要的端口；管理员令牌等同于控制台权限，不要发到公开场合。

## 本地运行

```bash
cp .env.example .env
# 修改 XIAOYU_BOT_ADMIN_TOKEN 为随机长串
node src/cli.mjs start
```

默认只启用基础菜单，不会自动下载素材；启动后在控制台「插件 → 游戏素材包」按游戏下载（公共底座约 10.8 MB + 原神约 296.1 MB / 崩铁约 127.1 MB / 绝区零约 20 MB / 星布谷地约 244.3 MB），或主人私聊 `~下载 原神`。

Windows PowerShell 用 `Copy-Item .env.example .env`；`.env` 会被 CLI 自动读取。打开 `http://127.0.0.1:8730/console/`。系统差异（Windows / macOS / Linux / WSL / Docker）见 [PLATFORMS.md](PLATFORMS.md)，全部配置项见 [CONFIGURATION.md](CONFIGURATION.md)。

## Docker Compose

```bash
cd deploy
cp .env.example .env   # 修改 XIAOYU_BOT_ADMIN_TOKEN（Windows 用 Copy-Item）
docker compose --env-file .env -f docker-compose.yml up -d --build
docker compose --env-file .env -f docker-compose.yml ps
```

从源码构建时 Dockerfile 会执行 `npm install --omit=dev --no-package-lock` 安装官方机器人 SDK（可选依赖），但不再自动下载素材；素材包按游戏下载后会持久化在命名卷的 `/data/game-assets/`，安装记录在 `/data/asset-packs.json`。

用官方 QQ 机器人时，可在启动后到控制台「QQ 接入 → 腾讯官方机器人」页面直接填 AppID / AppSecret（AppSecret 存在命名卷的 `/data/official-credentials.json`，权限 0600）；也可以继续在 `deploy/.env` 设置 `XIAOYU_BOT_APP_ID` / `XIAOYU_BOT_APP_SECRET`，并在 `deploy/docker-compose.yml` 的 environment 中透传它们作为初始值或回退值（页面保存优先）。密钥不要写进 `config.json` 或提交到仓库。

默认结构：`xiaoyu-bot` 容器（内部 8730）+ `nginx` 容器（80 端口，反向代理 `/console/`、`/api/`、`/p/`，静态网站由 nginx 托管）。**配置、管理员口令、插件存储和按需素材包都持久化在命名卷 `xiaoyu-bot-data` 的 `/data` 里**（`XIAOYU_BOT_CONFIG=/data/config.json`、`XIAOYU_BOT_DATA_DIR=/data`）；控制台修改的配置重启容器后保留。管理员口令先用 `deploy/.env` 的 `XIAOYU_BOT_ADMIN_TOKEN` 作为初始值（不要写进仓库）；启动后可在控制台「自定义 → 管理员口令」修改，修改会写入卷里的 `/data/admin-token` 并优先于 `deploy/.env`；要重置回环境变量口令可删除该文件后重启容器。

如果要预置一份自定义配置，可以在停止应用后把配置放进卷：

```bash
docker compose --env-file deploy/.env -f deploy/docker-compose.yml cp config.json xiaoyu-bot:/data/config.json
docker compose --env-file deploy/.env -f deploy/docker-compose.yml restart xiaoyu-bot
```

（上面命令在仓库根目录执行；也可以进入 `deploy/` 后省略 `--env-file` 路径前缀。）注意不要把 `adapter.accessToken`、`XIAOYU_BOT_ADMIN_TOKEN` 或管理员令牌提交到仓库。

想加自己的插件，可以在 compose 里给 `xiaoyu-bot` 服务额外挂载一个插件子目录，例如：

```yaml
    volumes:
      - xiaoyu-bot-data:/data
      - ../my-plugin:/app/plugins/local.my-plugin:ro
```

挂载后重启容器；插件会出现在控制台「插件」列表里，可随时关闭或启用。

如果目标机器内存紧张，本应用自身很轻：Node 进程通常占用几十 MB；nginx 也很小。**不需要数据库和 AI 服务**。部署前可先 `docker compose down` 停掉暂时不需要的其他容器（例如占用较大的桌面/浏览器容器），但不要删除其数据卷。

## Nginx 反代

```nginx
server {
  listen 80;
  server_name _;
  root /opt/xiaoyu-bot/current/website;  # 项目网站静态目录（源码布局为 ./website）
  index index.html;
  location /console/ { try_files $uri /console/index.html; proxy_pass http://127.0.0.1:8730; }
  location /api/ { proxy_pass http://127.0.0.1:8730; }
  location /p/ { proxy_pass http://127.0.0.1:8730; }
}
```

生产环境请加 HTTPS（TLS 终止在 nginx），并在防火墙中只开放 80/443，不要把 8730 暴露到公网。控制台使用 HttpOnly SameSite=Lax 会话 Cookie。

## 备份

本地运行至少备份：`config.json`（或 `XIAOYU_BOT_CONFIG` 指向的文件）、`.env`、`data/`、自定义 `plugins/`。Docker 运行备份命名卷 `xiaoyu-bot-data`（里面含 `/data/config.json`、`/data/admin-token`、`/data/plugins/`、`/data/assets/`）：

```bash
docker run --rm -v deploy_xiaoyu-bot-data:/data -v "$PWD":/backup alpine \
  tar -czf /backup/xiaoyu-bot-backup-$(date +%F).tgz -C /data .
```

不要提交 `.env` 或任何令牌。建议每日定时备份。

## 更新

### 控制台一键更新（托管安装）

通过一键安装脚本安装、并且看护进程正常运行时，控制台「设置 → 软件更新」页会显示「看护进程托管中」：

1. 点「检查更新」，页面读取 `update.json` 并显示最新版本；支持手动触发检查。
2. 点「一键更新」，更新任务会交给看护进程：下载（显示进度）→ 校验 sha256 → 解压到 `releases/<新版本>` → 停止旧进程并切换到新版本 → 启动并请求本机 `/healthz` 做健康检查。
3. 成功则提示完成并保留上一版；新版本启动失败或健康检查不通过会自动切回上一版，页面显示回滚结果。也可以点「回滚到 vX」手动切回上一版。
4. 更新不会改动 `data/`、`config.json`、`.env`；会话保留，机器人会短暂重启并重连 QQ/NapCat。任务进行中不能重复触发。

一键更新依赖看护进程，因此直接 `node src/cli.mjs start`、未托管、Docker 或平台容器里不会出现一键更新按钮（页面会说明原因并只保留检查功能）。这些部署方式请按各自方式更新：Docker 重新构建/拉取镜像，PaaS 重新部署，源码 `git pull` 后重启；旧源码安装可以直接重新运行一键安装脚本迁移到托管布局。

更新清单默认地址为 `https://github.com/little-yuxi/xiaoyu-bot/releases/latest/download/update.json`，可在控制台配置或 `XIAOYU_BOT_UPDATE_URL` 覆盖。发布包由 `scripts/make-release.mjs` 生成，自带运行依赖（`node_modules`，含官方 QQ SDK），不包含按需下载的游戏素材；发布时把 `xiaoyu-bot-<版本>.tar.gz` 和 `update.json` 同时上传到对应 GitHub Release。

### 命令行更新（手动安装/排错）

```bash
node scripts/make-release.mjs --out dist --base-url https://example.com/xiaoyu-bot/releases
node src/cli.mjs update check --manifest dist/update.json
node src/cli.mjs update apply --manifest dist/update.json --dir ~/.xiaoyu-bot/app
node src/cli.mjs update rollback --dir ~/.xiaoyu-bot/app
```

`update apply/rollback` 默认安装目录是 `~/.xiaoyu-bot/app`，可用 `--dir` 或 `XIAOYU_BOT_INSTALL_DIR` 改；这条命令只做文件下载、校验与切换，不会自动重启进程。一键安装的目录是 `/opt/xiaoyu-bot`，请优先使用控制台的「软件更新」页；手动执行后需重启 `xiaoyu-bot` 服务生效。Windows 的更新解包依赖系统自带的 `tar.exe`（Windows 10 1803+）；没有 `tar` 的系统请手动解压或使用 WSL/Docker。
