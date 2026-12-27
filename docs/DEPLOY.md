# 部署指南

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
  root /opt/xiaoyu-bot/website;      # 项目网站静态目录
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

```bash
node scripts/make-release.mjs --out dist --base-url https://example.com/xiaoyu-bot/releases
node src/cli.mjs update check --manifest dist/update.json
node src/cli.mjs update apply --manifest dist/update.json --dir /opt/xiaoyu-bot/app
node src/cli.mjs update rollback --dir /opt/xiaoyu-bot/app
```

`update apply/rollback` 默认安装目录是 `~/.xiaoyu-bot/app`，可用 `--dir` 或 `XIAOYU_BOT_INSTALL_DIR` 改。更新完成后重启进程/容器生效。Windows 的更新解包依赖系统自带的 `tar.exe`（Windows 10 1803+）；没有 `tar` 的系统请手动解压或使用 WSL/Docker。
