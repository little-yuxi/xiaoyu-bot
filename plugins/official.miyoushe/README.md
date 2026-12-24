# official.miyoushe · 米游社

在聊天里扫码绑定米游社账号（或私聊发送完整 Cookie），并执行每日签到。当前支持：

- 原神（使用绑定时选中的角色，或列表里未指定时第一个）
- 星布谷地（优先 `prod_gf` / `prod_official` 角色）

## 指令

| 指令 | 说明 |
| --- | --- |
| `~扫码绑定` | 生成米游社登录二维码并私聊/当前会话发送；二维码页面只给本人扫。也可以把 `~扫码绑定 完整Cookie` 发在私聊里直接绑定；也可以直接私聊发完整 Cookie（要含 `stoken`）。 |
| `~解除绑定` | 删除已保存的绑定，并停止正在等待的二维码轮询。 |
| `~签到` | 每日去米游社签到原神和星布谷地；未绑定时会自动开始扫码绑定。 |

`Cookie` 原文（当消息本身像是完整 Cookie 时）会由消息监听器识别。**Group 里检测到 Cookie 会拒绝并提示撤回**，不会绑定，也不要把 Cookie 发到群里；请私聊发或只用二维码。

## 绑定与隐私

- 绑定信息保存在插件私有存储（`ctx.storage`，key `binding:<用户ID>`）：`uid`、`nickname`、`region`、最小 Cookie（`stuid/stoken/ltoken/mid`）、`deviceId`、`boundAt`。
- Cookie 不会写入日志、不会回显在回复里、不会提交到仓库；插件只在运行时用它请求米游社签到接口，并在需要时用 `stoken` 重新换取签到 Cookie。
- 二维码的 `ticket` 和 `deviceId` 只保存于本次进程内存，最长约 300 秒；轮询最多 102 次、每次间隔 3 秒。
- 二维码 PNG 只在内存中生成，经 `ctx.sendImage` 发给当前聊天；`~扫码绑定` 在群聊可用，但二维码内容只应给本人扫描。

## 配置

`plugin.json` 的 `configDefaults`（可在机器人配置的 `config.plugins.config` 里覆盖）：

| 键 | 默认 | 说明 |
| --- | --- | --- |
| `pollIntervalMs` | `3000` | 二维码轮询间隔（毫秒） |
| `pollMax` | `102` | 最大轮询次数 |
| `qrTtlMs` | `300000` | 二维码最长等待（毫秒） |
| `qrPixelSize` | `720` | 生成二维码 PNG 的边长（像素，最小 160，最大 1600） |

## 权限

`messages:read`、`messages:send`、`network:http`、`storage:own`。

## 第三方代码

内置 [unjs/uqr](https://github.com/unjs/uqr) 0.1.3 源码（MIT）用于离线二维码编码，见 `lib/uqr.mjs` 与 `lib/uqr.LICENSE`；不引入运行时 npm 依赖。二维码 PNG 的编码/绘制在本插件内实现。

## 测试

`node --test tests/miyoushe.test.mjs` 使用本地 mock，不会连接米游社或读取真实 Cookie。
