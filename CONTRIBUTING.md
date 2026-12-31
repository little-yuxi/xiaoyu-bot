# 参与贡献

欢迎提交 issue、文档改进和插件！公开仓库前请先阅读本文件。

## 开发环境

- Node.js 22.14+（推荐 24）；不需要额外 npm 依赖；
- 克隆源码后先运行 `npm install`（只需 `modern-tar` 与可选 QQ SDK）；需要跑官方插件测试时，到对应独立插件仓库（如 [xiaoyu-bot-plugin-miyou](https://github.com/little-yuxi/xiaoyu-bot-plugin-miyou)）运行 `npm run fetch-assets` 一次性下载测试素材（约 700 MB；正常启动不会自动调用，运行期在控制台「插件」页对应游戏分类按游戏下载）；
- 运行 `node --test`、`node scripts/smoke-test.mjs`、`node scripts/check-secrets.mjs`；
- 提交前确认 `data/`、`config.json`、`.env`、个人截图和 QQ 凭据**不在改动里**。

## 分支与提交

- 小改动直接开分支，不要在主分支堆无关改动；
- 提交信息用简短祈使句，写清动机和影响范围；涉及 DCO 的仓库使用 `git commit -s`；
- 不要提交自动生成的截图、个人数据或硬编码密钥；
- 新功能先写测试或至少写可复现步骤；破坏性改动先开 issue 讨论。

## 插件贡献

1. 用 `node scripts/create-plugin.mjs ../my-plugin --id your.plugin` 生成模板；
2. 只申请真正需要的权限；
3. 不复制受版权保护的图片、字体、角色立绘；素材写明许可证和来源；
4. 更新 `plugin.json` 的版本号和说明；
5. 提交前运行插件自身测试和小鱼机器人主测试。

## 文档

文档使用中文为主；命令和配置必须以真实运行结果为准，不能凭源码猜测。涉及界面配置/权限/安全变化时同步更新 `docs/` 和 `README.md`。

## 许可证

本仓库贡献的代码默认按 Apache License 2.0 提交；官方插件在各自独立仓库（米游小管家 `xiaoyu-bot-plugin-miyou`、B 站动态 `xiaoyu-bot-plugin-bili-dynamic`、今日热搜 `xiaoyu-bot-plugin-hotnews`），其中 `xiaoyu-bot-plugin-miyou`（`xiaoyubot.miyou`）按 AGPL-3.0-only 发布，向该插件提交代码即按 AGPL-3.0-only 提交。请确认你有权贡献所提交的内容。
