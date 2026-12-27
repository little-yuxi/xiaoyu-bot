# XiaoyuBot as a DSH plugin

This package is also a DeepSeek Harness bundle. Installing it adds a host plugin
that starts a local XiaoyuBot process, waits until `/healthz` answers, and stops the
process when the plugin is unloaded.

## Use

```sh
dsh plugin --profile web add github:little-yuxi/xiaoyu-bot
```

从 GitHub 仓库安装时，默认只启用基础菜单，不会自动下载素材；游戏素材按游戏拆成 5 个包，在控制台「插件 → 游戏素材包」按需下载（或主人私聊 `~下载 原神`）。如果需要开发/CI 一次性全量拉取，可在 XiaoyuBot 目录运行 `node scripts/fetch-assets.mjs`。

Then open the XiaoyuBot console at `http://127.0.0.1:8730/console/`. The first
administrator token is stored in `data/admin-token` under the XiaoyuBot directory
unless `XIAOYU_BOT_ADMIN_TOKEN` is set.

## QQ protocol prerequisite

The DSH plugin only hosts the XiaoyuBot process. It does not implement the QQ
protocol itself. To connect to QQ, install [NapCat](https://github.com/NapNeko/NapCatQQ)
(or any other OneBot 11 forward WebSocket implementation), log in with the bot QQ
account, enable a WebSocket server (for example `ws://127.0.0.1:3001`), and set
`adapter.wsUrl` plus the required allowlist in `config.json`. See the “接入 QQ”
section in the repository README for the step-by-step walkthrough.

If another XiaoyuBot process is already healthy on the configured address and port,
the plugin does not start a second one. In both cases the plugin does not touch
the console's data files directly.

## Configuration

The plugin accepts these fields in its DSH plugin row configuration:

| Field | Default | Meaning |
|---|---|---|
| `xiaoyuBotDir` | `XIAOYU_BOT_DIR` or this package directory | Directory containing `src/cli.mjs`；旧键 `miyoucabinDir` 与旧环境变量 `MIYOUCABIN_DIR` / `YUCABIN_DIR` 仍兼容 |
| `host` | `XIAOYU_BOT_HOST` or `127.0.0.1` | Address the XiaoyuBot HTTP server listens on |
| `port` | `XIAOYU_BOT_PORT` or `8730` | Console/API port |
| `dataDir` | `XIAOYU_BOT_DATA_DIR` or `data/` | XiaoyuBot data directory |
| `configPath` | `XIAOYU_BOT_CONFIG` or `config.json` | XiaoyuBot configuration file |
| `autoStart` | `true` | Set to `false` to disable automatic process start |
| `inheritStdio` | `false` | Pipe the child's stdout/stderr into the DSH process |
| `waitMs` | `20000` | How long to wait for `/healthz` |

Secrets such as `XIAOYU_BOT_ADMIN_TOKEN` should be supplied through the environment,
not committed to a repository or pasted into a shared config file.

## Limitations

- The plugin manages one local process. If you use a remote XiaoyuBot server, run
  that server separately and point your browser at it; this plugin does not proxy
  remote traffic.
- Port conflicts are reported as a warning and do not prevent DSH from loading.
- XiaoyuBot itself is licensed under Apache-2.0, with the official.miyoushe plugin under AGPL-3.0-only. Installing this plugin runs
  XiaoyuBot's source on your machine with your permissions.
