# 第三方声明

本插件不包含游戏图片或游戏素材；抽卡记录卡片使用位图字库与文字/色块绘制。

本插件内置了 [unjs/uqr](https://github.com/unjs/uqr) 的源码副本（版本 0.1.3）用于离线生成二维码：

- 文件：`lib/uqr.mjs`
- 许可：MIT
- 许可原文：`lib/uqr.LICENSE`

原项目仅作为 MIT 第三方源码内置，未作为运行时 npm 依赖安装。

位图字库：

- `assets/font-body.bin/json` 使用 ZCOOL KuaiLe（站酷快乐体），SIL Open Font License 1.1；许可原文见 `assets/OFL-ZCOOLKuaiLe.txt`。
- 字库生成方式沿用 miao-plugin 字体转换工具，MIT License；许可原文见 `assets/LICENSE-miao-plugin.txt`。
