# 接入 AI 与 DSH

小鱼机器人核心**不内置模型调用，也不依赖 DSH**。AI 是插件能力，DSH 是可选适配器/宿主；不安装它们，指令、定时任务、卡片和 OneBot 群聊照常工作。下面给出三种接入方式：AI 插件有可复制示例，方式二的 DSH 宿主 bundle 已经随仓库根包提供（见 [DSH_PLUGIN.md](DSH_PLUGIN.md)），方式三是消息桥的接法。

## 方式一：AI 作为小鱼机器人插件（推荐，已有示例）

任何 OpenAI 兼容接口（Ollama、vLLM、LM Studio、云端 API）都可以作为一个普通插件接入，核心不需要知道密钥。

示例在 [`examples/community.ai-chat`](../examples/community.ai-chat)（含 `plugin.json`、`index.mjs`）。把它复制到 `plugins/community.ai-chat/` 或作为外部插件目录挂载，然后在 `config.json` 配置：

```json
{
  "plugins": {
    "config": {
      "community.ai-chat": {
        "baseUrl": "http://127.0.0.1:11434/v1",
        "model": "qwen2.5:7b",
        "maxTokens": 512
      }
    }
  }
}
```

API Key 建议只放环境变量，不写进仓库和 `config.json`：

```bash
export XIAOYU_BOT_AI_API_KEY="你的密钥"   # PowerShell: $env:XIAOYU_BOT_AI_API_KEY = "..."
node src/cli.mjs start
```

重启小鱼机器人，在 mock 演练聊天或 QQ 里发 `~ai 今天适合吃什么`。插件声明了 `network:http`、`messages:read`、`messages:send` 权限，用 `ctx.fetch` 请求 `${baseUrl}/chat/completions`。没有配置 `baseUrl` 或模型时只返回提示，不影响其他指令。

想接更复杂的 AI 能力（工具调用、多轮会话、流式输出）也一样写在插件里：用 `ctx.command` / `ctx.on`，通过 `ctx.fetch` 调服务，用 `ctx.storage` 保存会话；不把模型 SDK 塞进核心。第三方插件与核心同进程，安装前要审阅代码。

## 方式二：把小鱼机器人做成 DSH 插件（宿主插件包）

仓库根包的 `package.json` 已经声明 `dsh.bundle`（`cordis.patch.yml` + `src/dsh-plugin.mjs`），可直接安装：

```bash
dsh plugin --profile web add github:little-yuxi/xiaoyu-bot
```

宿主插件不重写小鱼机器人：它启动 `node src/cli.mjs start` 子进程、等待 `http://127.0.0.1:8730/healthz` 就绪并提示控制台地址，卸载或停用插件时发送 `SIGTERM`。如果该地址已经有健康的小鱼机器人，不会重复启动。支持 `xiaoyuBotDir`、`host`、`port`、`dataDir`、`configPath`、`autoStart`、`waitMs`、`inheritStdio` 配置，完整说明与限制见 [DSH_PLUGIN.md](DSH_PLUGIN.md)。

- 需要 Node.js 22.14+（与小鱼机器人一致），当前 bundle 针对 DSH `^0.3.0-rc.2` 声明；
- 默认只监听 `127.0.0.1:8730`，管理员令牌仍由小鱼机器人自己的 `data/admin-token` 或 `XIAOYU_BOT_ADMIN_TOKEN` 管理，不要写进插件源文件；
- 暴露给 Agent 的工具调用（例如封装 `/healthz` 或受权业务端点）尚未实现，当前版只负责托管进程/控制台。

## 方式三：DSH 作为 AI/Agent 后端（消息桥插件）

如果希望 DSH 负责理解和回复群消息、小鱼机器人负责 QQ 收发/图鉴/日常插件：

1. 在小鱼机器人写一个消息桥插件：`ctx.on('message', ...)` 收到消息后，通过 `ctx.fetch` 调用 DSH 暴露的 HTTP/网关接口（或通过 OneBot 适配器转发）；
2. DSH 返回的文本由插件用 `ctx.reply(message, text)` 发回 QQ；
3. 用 `ctx.storage` 按群号/用户号保存 DSH 会话 id，实现独立会话；
4. 用 `ctx.config` 或环境变量配置桥地址与凭据；如果桥接服务不可用，插件只返回简短提示，其它小鱼机器人指令不受影响；
5. 注意避免消息环路：只把新的用户消息交给 DSH，不把小鱼机器人自己的回复再次转发。

DSH 的接口形态还在演进，因此桥接层单独做成插件最稳妥；不要让 OneBot、调度器或图鉴依赖 DSH。

## 不在核心里的东西

- 没有内置 API Key 管理界面和模型供应商账号体系；密钥放系统环境变量（或你信任的外部密钥服务），不要提交到 Git；
- 没有强制 AI/DSH 的定时任务：`ctx.job` 由小鱼机器人独立调度，去掉 AI/DSH 后照常运行；
- 社区 AI/DSH 插件必须声明最小权限（通常 `network:http`、`messages:read`、`messages:send`，需要保存会话再加 `storage:own`）。
