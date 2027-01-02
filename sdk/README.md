# xiaoyu-bot-plugin-sdk

小鱼机器人官方插件共用的轻量 SDK，提供：

- `card-art`：共享卡片素材（`assets/card-art`、字体、表情）与 `artCss` / `pickArt` / `assetUri` 等工具
- `asset-roots`：运行期素材根目录映射（按需素材包装好后把素材根指向数据目录）
- `html-shot`：无头 Chromium 截图（卡片渲染）
- `menu-card`：插件指令帮助统一用的小鱼菜单卡（`renderMenuCard`，返回可直接交给 `ctx.sendImage` 或指令返回值的图片对象）
- `storage`：`resolveWithin`、`safeId` 等存储工具

插件通过 `xiaoyu-bot-plugin-sdk/card-art` 这类子路径导入。
卡片素材目录默认取 `process.cwd()/assets`，也可以用环境变量 `XIAOYU_SHARED_ASSETS` 指定；宿主会在启动时用 `configureCardArt({ assetsDir })` 注入真实路径。

## 菜单卡片

```js
let image = null;
try {
  const { renderMenuCard } = await import('xiaoyu-bot-plugin-sdk/menu-card');
  image = await renderMenuCard({
    title: '示例插件',
    subtitle: '一句话说明',
    sections: [
      {
        title: '常用指令',
        items: [
          { cmd: '~示例 参数', desc: '做一件事' },
          { cmd: '~示例 帮助', desc: '看看这张卡' },
        ],
      },
    ],
    hints: ['提示可以放这里'],
    filename: 'example-help.png',
  });
} catch {
  // 没有 Chromium / 图片生成失败时回退到文字
}
```

`renderMenuCard` 返回 `{ filename, buffer, contentType }`；指令处理器可以返回 `{ image }`，或调用 `ctx.sendImage(message, image)`。同样要先检查图片，失败就发文字版帮助。

许可证：Apache-2.0。
