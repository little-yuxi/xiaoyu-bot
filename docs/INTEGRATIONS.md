# 接入 AI 与 DSH

鱼舱核心**不内置模型调用，也不依赖 DSH**。AI 是插件能力，DSH 是可选适配器/宿主；不安装它们，指令、定时任务、卡片和 OneBot 群聊照常工作。下面给出三种接入方式：已经有可复制的 AI 插件示例；DSH 相关部分是目前推荐的集成方案（成品 DSH 插件包尚未随 0.1.0 发布，欢迎按方案提交社区插件）。

## 方式一：AI 作为鱼舱插件（推荐，已有示例）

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
export YUCABIN_AI_API_KEY="你的密钥"   # PowerShell: $env:YUCABIN_AI_API_KEY = "..."
node src/cli.mjs start
```

重启鱼舱，在 mock 演练聊天或 QQ 里发 `~ai 今天适合吃什么`。插件声明了 `network:http`、`messages:read`、`messages:send` 权限，用 `ctx.fetch` 请求 `${baseUrl}/chat/completions`。没有配置 `baseUrl` 或模型时只返回提示，不影响其他指令。

想接更复杂的 AI 能力（工具调用、多轮会话、流式输出）也一样写在插件里：用 `ctx.command` / `ctx.on`，通过 `ctx.fetch` 调服务，用 `ctx.storage` 保存会话；不把模型 SDK 塞进核心。第三方插件与核心同进程，安装前要审阅代码。

## 方式二：把鱼舱做成 DSH 插件（宿主插件包）

DSH 插件（Cordis 包）可以把鱼舱作为一个工具/服务托管，同时保留鱼舱自己的 QQ 入口与控制台。最直接的做法是**不要在 DSH 里重写鱼舱**，而是由 DSH 插件管理一个子进程或导入 `createApp`：

```js
// 示意：DSH 侧插件入口，具体包结构按当前 DSH 插件规范调整。
import { spawn } from 'node:child_process';

export function apply(ctx) {
  const child = spawn(process.execPath, ['src/cli.mjs', 'start'], {
    cwd: process.env.YUCABIN_DIR || '/opt/yucabin',
    env: {
      ...process.env,
      YUCABIN_HOST: '127.0.0.1',
      YUCABIN_PORT: process.env.YUCABIN_PORT || '8730',
      // 令牌从 DSH 配置/环境变量注入，不要写在插件源码和日志里
    },
    stdio: 'ignore',
  });
  ctx.on('dispose', () => child.kill('SIGTERM'));
  // 可再注册工具调用 http://127.0.0.1:8730/healthz 或经权限保护的业务端点
}
```

要点：

- 鱼舱需要 Node.js 22.14+，DSH 插件只负责启动/停止它并暴露自己的工具；
- 建议限制为 `127.0.0.1`，通过环境变量注入随机 `YUCABIN_ADMIN_TOKEN` / `YUCABIN_DATA_DIR`；
- 用 `/healthz` 探测就绪，退出时向子进程发送 `SIGTERM`；
- 这层桥接应单独作为社区插件发布，不把 DSH 依赖加进鱼舱核心；
- 现有 0.1.0 仓库没有绑定死的 DSH 插件包，以上是接入契约与示意代码，采用前请按你安装的 DSH 版本核对插件 API。

## 方式三：DSH 作为 AI/Agent 后端（消息桥插件）

如果希望 DSH 负责理解和回复群消息、鱼舱负责 QQ 收发/图鉴/日常插件：

1. 在鱼舱写一个消息桥插件：`ctx.on('message', ...)` 收到消息后，通过 `ctx.fetch` 调用 DSH 暴露的 HTTP/网关接口（或通过 OneBot 适配器转发）；
2. DSH 返回的文本由插件用 `ctx.reply(message, text)` 发回 QQ；
3. 用 `ctx.storage` 按群号/用户号保存 DSH 会话 id，实现独立会话；
4. 用 `ctx.config` 或环境变量配置桥地址与凭据；如果桥接服务不可用，插件只返回简短提示，其它鱼舱指令不受影响；
5. 注意避免消息环路：只把新的用户消息交给 DSH，不把鱼舱自己的回复再次转发。

DSH 的接口形态还在演进，因此桥接层单独做成插件最稳妥；不要让 OneBot、调度器或图鉴依赖 DSH。

## 不在核心里的东西

- 没有内置 API Key 管理界面和模型供应商账号体系；密钥放系统环境变量（或你信任的外部密钥服务），不要提交到 Git；
- 没有强制 AI/DSH 的定时任务：`ctx.job` 由鱼舱独立调度，去掉 AI/DSH 后照常运行；
- 社区 AI/DSH 插件必须声明最小权限（通常 `network:http`、`messages:read`、`messages:send`，需要保存会话再加 `storage:own`）。
