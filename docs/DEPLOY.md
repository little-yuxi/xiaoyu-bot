# 部署指南

## 本地运行

```bash
cp .env.example .env
# 修改 YUCABIN_ADMIN_TOKEN 为随机长串
node src/cli.mjs start
```

打开 `http://127.0.0.1:8730/console/`。

## Docker Compose

```bash
docker compose -f deploy/docker-compose.yml up -d --build
docker compose -f deploy/docker-compose.yml ps
```

默认结构：`yucabin` 容器（内部 8730）+ `nginx` 容器（80 端口，反向代理 `/console/`、`/api/`、`/p/`，静态网站和 `/console/` 由 nginx 托管）。持久化挂载 `config.json`、`data/`、`plugins/`。管理员口令通过 `YUCABIN_ADMIN_TOKEN` 环境变量设置。

如果目标机器内存紧张，本应用自身很轻：Node 进程通常占用几十 MB；nginx 也很小。**不需要数据库和 AI 服务**。部署前可先 `docker compose down` 停掉暂时不需要的其他容器（例如占用较大的桌面/浏览器容器），但不要删除其数据卷。

## Nginx 反代

```nginx
server {
  listen 80;
  server_name _;
  root /opt/yucabin/website;      # 项目网站静态目录
  index index.html;
  location /console/ { try_files $uri /console/index.html; proxy_pass http://127.0.0.1:8730; }
  location /api/ { proxy_pass http://127.0.0.1:8730; }
  location /p/ { proxy_pass http://127.0.0.1:8730; }
}
```

生产环境请加 HTTPS（TLS 终止在 nginx），并在防火墙中只开放 80/443，不要把 8730 暴露到公网。控制台使用 HttpOnly SameSite=Lax 会话 Cookie。

## 备份

至少备份：`config.json`、`data/`、`plugins/`、`deploy/` 与实际使用的环境变量（不要提交密钥）。建议每日 `tar --exclude=node_modules -czf yucabin-backup-$(date +%F).tgz config.json data plugins`。

## 更新

```bash
node scripts/make-release.mjs --out dist --base-url https://example.com/yucabin/releases
node src/cli.mjs update check --manifest dist/update.json
node src/cli.mjs update apply --manifest dist/update.json --dir /opt/yucabin/app
node src/cli.mjs update rollback --dir /opt/yucabin/app
```

更新完成后重启容器/进程。容器部署可把 `/opt/yucabin/app` 挂载到 `current` 软链接所在目录。
