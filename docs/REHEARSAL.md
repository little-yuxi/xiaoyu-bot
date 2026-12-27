# 小鱼机器人 XiaoyuBot 服务器演练记录

> 日期：2026-12-20 晚（北京时间）
> 目的：开源前用真实服务器把部署、控制台、站点、插件和权限链路跑一遍。
> 说明：本文不记录真实服务器 IP、域名、管理员令牌或 `.env` 内容；它们只保存在维护者私有凭据文件中。
> 注：这是 2026-12-20 的内部演练记录，不是当前部署教程；部署步骤和后续改动请看 [QUICKSTART.md](QUICKSTART.md)、[PLATFORMS.md](PLATFORMS.md)、[DEPLOY.md](DEPLOY.md)。

## 环境

- 一台已有的 Linux VPS（独立目录 `/opt/xiaoyu-bot-rehearsal`，不覆盖原服务），使用 Docker Compose 部署。
- 演练时 VPS：内存约 1.6 GB（部署后可用约 888 MB），可用磁盘约 33 GB，Docker 29.1.3；主机没有额外安装 Node。
- VPS 上原有微信/Redis 容器保持运行，没有停掉；只新增小鱼机器人的 `xiaoyu-bot-app` 与 `xiaoyu-bot-web` 两个容器。
- 使用 mock 适配器（不连真实 QQ）；OneBot 适配器只做了离线归一化测试，真机接入在清单里仍为待办。

## 部署步骤

1. 生成本次演练用管理员令牌，保存到维护者私有凭据文件（600）。
2. 打包仓库目录，用 scp 上传到 VPS 的 `/opt/xiaoyu-bot-rehearsal` 并解压。
3. 复制 `config.example.json` 为 `config.json`，按 `deploy/.env.example` 创建 `deploy/.env`（600，含演练令牌）。
4. `cd /opt/xiaoyu-bot-rehearsal && docker compose -f deploy/docker-compose.yml up -d --build`。
5. 首次访问异常时排查权限并修复，然后重新创建容器、验证。

## 遇到的问题与修复

- **app 反复重启，报 `EACCES permission denied, open '/app/config.json'`**：`config.json` 以 600 模式挂载，容器内 `node` 用户读不到。改为 `chmod 644 config.json`，并执行 `docker compose -f deploy/docker-compose.yml up -d --force-recreate xiaoyu-bot` 后正常。
- **首页 403**：解压后的静态目录权限为 700，nginx 用户无法读取。对 `website` 等静态/挂载目录执行 `chmod -R a+rX` 后修复。
- **网站桌面/手机横向滚动**：`.hero::before` 的装饰圆超出视口（桌面 scrollWidth 1340 > 1280，手机 496 > 390）。给 `html, body` 加 `overflow-x: clip` 后，桌面 width=1280、手机 width=390。
- 控制台加载时会先请求一次未登录的 `/api/state`，浏览器控制台出现一条预期内的 401；登录后所有操作正常，无页面 JS 错误。

## 验收结果

- 通过公网地址访问：
  - `/` 200（网站首页）
  - `/console/` 200
  - `/healthz` 200
  - `/screenshots/console-home.png` 200
- 控制台与 API：
  - `POST /api/login`（正确令牌）200；错误令牌 401
  - 未登录访问 `/api/state`、`/api/plugins/official.gallery/list`、插件页 `/p/official.gallery/index` 均 401
  - 登录后 `/api/state` 200：品牌「小鱼机器人」，插件 3 个全部启用，4 条命令、1 个插件页面、0 个定时任务
  - mock 消息 `~dice 2d6` 返回 `🎲 6 + 6 = 12`
  - `/api/plugins/official.gallery/list` 返回 6 个素材文件；图鉴页标题为「素材图鉴 · 小鱼机器人」
- 浏览器 E2E（Playwright，Chromium）：
  - 网站桌面 1280：scrollWidth=1280，5 个 section，0 张坏图
  - 网站手机 390：scrollWidth=390
  - 控制台登录后 `.appView` 可见、登录界面隐藏，插件列表显示骰子/素材图鉴/指令菜单，页面列表可打开图鉴（新标签页）
  - 除一条预期 401 外无 JS/页面错误
- 资源占用：
  - `xiaoyu-bot-app` 约 14.4 MiB / 256 MiB 限额；`xiaoyu-bot-web` 约 9.2 MiB / 64 MiB 限额
  - 没有触发停掉微信/Redis 等原服务
- 浏览器截图仅保留在维护者本机临时目录，不入库。

## 停止与清理

- 停止演练：`docker compose -f deploy/docker-compose.yml down`；保留数据卷。
- 清理：删除或用强随机口令替换 `deploy/.env` 中的演练令牌，删除临时截图/测试脚本；真实 IP 与令牌不写入仓库。
- 本次演练真实地址与令牌只保存在维护者私有凭据文件中，不提交、不外发。

## 仍未验证

- ~~真实 QQ / NapCat OneBot 适配器联调~~（2026-12-27 已联调通过，见 CHECKLIST）。
- HTTPS/域名证书、公网登录限速、更新清单签名。
- 多群并发与长时间运行。
