# 小鱼机器人的 DSH 插件

小鱼机器人（XiaoyuBot）本身是可独立运行的 QQ 群插件平台。安装这个包后，它同时作为 DeepSeek Harness（DSH）的宿主插件运行：DSH 启动时拉起小鱼机器人进程并等待 `/healthz` 就绪，停用或卸载插件时停止该进程。

当前支持的 DSH 版本：`^0.3.0-rc.2 || ^0.4.0-rc.1`。

## 安装

在 DSH 的插件页选择「添加插件 → 安装第三方插件」，填入包名：

```text
xiaoyu-bot
```

也可以在命令行里安装：

```sh
dsh plugin --profile web add xiaoyu-bot
```

如果 npm 暂时装不上，原有的 GitHub 地址仍可使用：

```sh
dsh plugin --profile web add github:little-yuxi/xiaoyu-bot
```

安装后有两个入口：

- **DSH「设置 → 小鱼机器人」**，以及插件页里小鱼机器人的「设置」页：外观、指令卡片背景、管理员口令、QQ 接入四个设置页；
- 小鱼机器人自己的网页控制台：`http://127.0.0.1:8730/console/`。没有设置 `XIAOYU_BOT_ADMIN_TOKEN` 时，第一次打开控制台会先要求设置管理员口令（保存在数据目录的 `admin-token`）。

插件默认把数据目录放在 DSH 数据目录下：`$DSH_HOME/plugin-data/xiaoyu-bot`（`DSH_HOME` 默认是 `~/.dsh`），配置文件是其中的 `config.json`。也可以用插件配置或环境变量 `XIAOYU_BOT_DATA_DIR`、`XIAOYU_BOT_CONFIG` 指定其他位置。从旧版升级时，如果包目录里还留着旧的 `data/` 或 `config.json`，首次启动会把它们迁移到新位置，不会覆盖新位置已有文件。

## 怎么接 QQ

DSH 插件只负责托管小鱼进程，不内置 QQ 协议。小鱼必须接入 QQ 才能接收消息。

1. 打开 DSH「设置 → 小鱼机器人」，点「打开控制台 · QQ 接入」，会直接跳到控制台的 QQ 接入页（`http://127.0.0.1:8730/console/#qq`）。
2. 在控制台按页面提示选一种接入方式：
   - **NapCat 一键接入**（Windows、Ubuntu / Debian Linux x64）：页面会下载并启动 NapCat，显示二维码，用机器人 QQ 小号扫码登录；
   - **手动填 OneBot**：已有 NapCat 或其他 OneBot 11 正向 WebSocket 实现时，填写 WebSocket 地址和白名单；
   - **腾讯官方机器人**：填写 AppID 和 AppSecret，不需要 NapCat。

如果 DSH 里还装了其他 QQ 相关插件，设置页会自动检查并提示冲突，给出三种分工：

- **让小鱼接管这个 QQ**：确认后由设置页停用旧插件，再用同一个 QQ 号登录小鱼；
- **给小鱼另一个 QQ 号**：旧插件不动；
- **共用现有 NapCat / OneBot**：旧插件继续运行，小鱼连接同一个 OneBot WebSocket（前提是旧插件已经开了这个连接）。

同一个 QQ 号不要同时被两套机器人连接，否则可能出现一条消息回复两次，或者互相顶号。设置页只会提示，不会自动停用其他插件；点确认后才会停用。

## 控制台设置

DSH「设置 → 小鱼机器人」和插件页「设置」里的四个页签：

- **外观**：品牌名称、英文名、标语、页脚、主色、背景色、卡片底色、文字颜色、圆角、指令前缀；
- **指令卡片背景**：随机/固定背景、停用内置背景、上传与删除自定义背景（单张 8MB，上限 100 张）、恢复内置背景；
- **管理员口令**：设置或修改控制台管理员口令，写入数据目录的 `admin-token`（0600）；修改后原有控制台会话失效；
- **QQ 接入**：打开控制台 QQ 接入页，并检查其他 QQ 插件冲突。

这些设置由宿主插件通过本地 `/xiaoyu-bot` RPC 通道调用小鱼进程的 `/api/host/*` 接口完成。host token 随机生成并只保存在数据目录的 `host-token`（0600），不经过公网，也不需要先打开控制台或保持登录。首次安装可直接在「管理员口令」页设置口令。设置页与网页控制台读写同一份配置，任一边修改后另一边刷新即可看到。

## 配置

插件行配置支持以下字段：

| 字段 | 默认值 | 说明 |
|---|---|---|
| `xiaoyuBotDir` | `XIAOYU_BOT_DIR` 或本包目录 | 包含 `src/cli.mjs` 的小鱼机器人目录；旧键 `miyoucabinDir` 和旧环境变量 `MIYOUCABIN_DIR`、`YUCABIN_DIR` 仍然兼容 |
| `host` | `XIAOYU_BOT_HOST` 或 `127.0.0.1` | 小鱼机器人 HTTP 服务监听地址 |
| `port` | `XIAOYU_BOT_PORT` 或 `8730` | 控制台和接口端口 |
| `dataDir` | `XIAOYU_BOT_DATA_DIR` 或 `$DSH_HOME/plugin-data/xiaoyu-bot` | 数据目录；默认放在插件包外面，更新插件时不会被占用或覆盖 |
| `configPath` | `XIAOYU_BOT_CONFIG` 或 `<dataDir>/config.json` | 配置文件路径 |
| `autoStart` | `true` | 设为 `false` 时只保留插件、不自动启动子进程 |
| `inheritStdio` | `false` | 是否把小鱼子进程的输出转发到 DSH 进程 |
| `waitMs` | `20000` | 等待 `/healthz` 就绪的毫秒数（限制在 1000 到 120000 之间） |

密钥（例如 `XIAOYU_BOT_ADMIN_TOKEN`）应通过环境变量提供，不要写进仓库或共享配置文件。

## 说明与限制

- 如果在配置的地址和端口上已经有健康的小鱼机器人，插件不会重复启动第二个。
- 子进程的工作目录固定在数据目录（不在插件包内），所以 Windows 上更新插件时不会因为进程占着包目录而卡住。0.4.8 及更早版本仍会占着包目录；从旧版第一次升级到 0.4.9 时，请先在 DSH 插件页停用小鱼机器人（或完全退出 DSH）再更新。
- 插件只管理本机进程。使用远端小鱼机器人时，请单独运行那台服务并在浏览器里访问它的控制台；本插件不代理远端流量。
- 端口被占用时会给出警告，但不会阻止 DSH 加载。
- 如果改过控制台的 `host` 或 `port`，设置页默认的 `http://127.0.0.1:8730/console/#qq` 按钮不会自动跟着变，请直接访问实际地址。
- 设置页的本地桥接依赖 DSH 的 `connection.rpc`。如果插件无法注册通道或子进程未就绪，设置页会显示错误；网页控制台仍可正常使用。
- 小鱼机器人本体使用 Apache-2.0 许可，`official.miyoushe` 插件使用 AGPL-3.0-only 许可。安装插件会在你的机器上以你的权限运行小鱼机器人的源码。
