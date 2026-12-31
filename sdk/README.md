# xiaoyu-bot-plugin-sdk

小鱼机器人官方插件共用的轻量 SDK，提供：

- `card-art`：共享卡片素材（`assets/card-art`、字体、表情）与 `artCss` / `pickArt` / `assetUri` 等工具
- `asset-roots`：运行期素材根目录映射（按需素材包装好后把素材根指向数据目录）
- `html-shot`：无头 Chromium 截图（卡片渲染）
- `storage`：`resolveWithin`、`safeId` 等存储工具

插件通过 `xiaoyu-bot-plugin-sdk/card-art` 这类子路径导入。
卡片素材目录默认取 `process.cwd()/assets`，也可以用环境变量 `XIAOYU_SHARED_ASSETS` 指定；宿主会在启动时用 `configureCardArt({ assetsDir })` 注入真实路径。

许可证：Apache-2.0。
