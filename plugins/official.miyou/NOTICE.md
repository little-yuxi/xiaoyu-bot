# 第三方声明

## 本插件代码许可

`plugins/official.miyou/` 的代码整体按 GNU Affero General Public License v3.0（AGPL-3.0-only）发布，许可全文见 `LICENSE-AGPL-3.0.txt`。

原因：`lib/miyoushe/zzz-artis.mjs`、`lib/miyoushe/zzz-profile-meta.mjs` 的绝区零评分规则派生自 [ZZZ-Plugin](https://github.com/ZZZure/ZZZ-Plugin)（AGPL-3.0，`resources/map/EquipScore.json`）。`assets/miyoushe/templates/*.html` 由本项目作者编写，可单独按 Apache-2.0 使用；第三方源码、字库保留各自许可，游戏图标、立绘、底图等素材版权归米哈游及原权利人，不随 AGPL-3.0 授权。

本插件包含米游社卡片、游戏日历、游戏图鉴与角色攻略四块功能（由原四个官方插件合并而来）。游戏日历与角色攻略的素材说明见 `assets/calendar/` 与 `assets/guide/NOTICE.md`；图鉴素材说明见 `assets/catalog/NOTICE.md`。

## 米游社卡片素材

- `assets/miyoushe/templates/`：维护者自用卡片 HTML/CSS 模板，由本项目作者编写，可单独按 Apache-2.0 使用。
- `assets/miyoushe/card-art/`：维护者提供的随机卡片底图（64 张 JPEG 与 `index.json`），仅用于卡片渲染。
- `assets/miyoushe/regions/`：地区图标 PNG（25 张），来自维护者的自用素材。
- `assets/miyoushe/gacha-icons/gs/`：原神抽卡角色/武器图标（389 条索引）。游戏图标与底图来自米哈游公开资料/维护者自用素材，版权归原权利人；仅在维护者确认的展示范围内随仓库打包，不随 Apache-2.0 代码许可授权。
- `assets/miyoushe/gs-profile/`：原神角色立绘/头像/元素图标（127 张 splash WebP、129 张 face WebP 与元素 PNG），来自维护者自用素材与米哈游官方公开资料；`lib/miyoushe/miao-gs/` 与 `lib/miyoushe/gs-artis.mjs` 基于 miao-plugin（MIT）的评分规则与数据整理，版权归原权利人，仅用于面板评分展示。
- `assets/miyoushe/hsr-profile/`：崩铁角色立绘/头像/元素图标（111 张 splash WebP、111 张 face WebP 与 7 张 element WebP），来自维护者自用素材与米哈游官方公开资料；`lib/miyoushe/miao-sr/artifact/artis-mark.mjs` 与 `lib/miyoushe/sr-artis.mjs`、`sr-profile-meta.mjs`、`sr-weapon-meta.mjs`、`sr-artifact-meta.mjs` 基于 miao-plugin（MIT）的评分规则与数据整理，版权归原权利人，仅用于面板评分展示。
- `assets/miyoushe/zzz-profile/`：绝区零元素/属性图标（10 个元素与特性图标目录、147 个属性图标），来自维护者自用素材；`lib/miyoushe/zzz-artis.mjs`、`zzz-profile-meta.mjs` 基于 ZZZ-Plugin（AGPL-3.0）的评分规则与派生数据，仅用于角色面板评分；本插件代码据此整体按 AGPL-3.0-only 发布。
- `assets/miyoushe/ZCOOLKuaiLe.ttf` 与 `OFL-ZCOOLKuaiLe.txt`：ZCOOL KuaiLe（站酷快乐体），SIL Open Font License 1.1。
- 动态卡片由内置 HTML 模板经宿主机无头 Chromium 截图为 1200px PNG；其中原有 15 类在无 Chromium 时回退内置字库绘制的纯 Node.js 文字卡，原神/崩铁/绝区零角色面板与绝区零 8 张同风格终局卡（共 11 类）目前只有 HTML 版。

## 第三方源码

本插件内置了 [unjs/uqr](https://github.com/unjs/uqr) 的源码副本（版本 0.1.3）用于离线生成二维码：

- 文件：`lib/miyoushe/uqr.mjs`
- 许可：MIT
- 许可原文：`lib/miyoushe/uqr.LICENSE`

原项目仅作为 MIT 第三方源码内置，未作为运行时 npm 依赖安装。

## 位图字库

- `assets/miyoushe/font-body.bin/json` 与 `assets/calendar/font-body.bin/json`、`font-head.bin/json` 使用 ZCOOL KuaiLe（站酷快乐体），SIL Open Font License 1.1；许可原文见 `assets/miyoushe/OFL-ZCOOLKuaiLe.txt`。
- 字库生成方式沿用 miao-plugin 字体转换工具，MIT License；许可原文见 `assets/miyoushe/LICENSE-miao-plugin.txt`。
