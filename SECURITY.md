# 安全策略

## 报告漏洞

请不要在公开 issue 中贴出管理员口令、cookie、QQ 登录凭据、私人截图或个人数据。请通过 GitHub Security Advisory（仓库公开后）或维护者提供的私密渠道报告，并附带最小复现步骤。

## 安全基线

- 管理员口令只来自 `YUCABIN_ADMIN_TOKEN` 或 `data/admin-token`（0600），不写入 `config.json`；首次生成随机 32 字节口令；
- 控制台/API 所有写操作和读取状态都需要有效会话 Cookie；登录失败做常量时间比较；
- QQ 访问控制默认拒绝未授权群/用户；真实 OneBot 适配器默认关闭 `allowAll`；
- 所有写入路径经 `resolveWithin` 边界检查，插件 ID/上传文件名过滤路径分隔符和 `..`；图片上传限制大小和类型；只允许上传图片文件；
- 更新只接受 sha256 匹配的清单包，临时文件权限 0600，拒绝版本不匹配的包；
- 主题颜色只接受 `#rrggbb`，字体字符串过滤 `;{}<>`；前端输出统一 HTML 转义；
- 仓库内不保存 `config.json`、`.env`、`data/`、cookie、个人凭据；`scripts/check-secrets.mjs` 做基础密钥扫描；
- 第三方插件是进程内 trusted code，不是安全沙箱；安装前请审阅源码，权限只在核心 API 层做检查。

## 不在范围内

- 你自己的 NapCat/OneBot 实现本身的漏洞；
- 你明确设置 `allowAll` 后暴露到公网的授权风险；
- 原版 QQ、米哈游等第三方服务或其素材的版权/使用条款。
