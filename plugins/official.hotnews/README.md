# official.hotnews · 今日热榜

`~热搜` 一次发送两张卡片：B 站综合热门与知乎实时热榜（各取前 10 条）。

## 数据源

- B 站：优先 `api.bilibili.com/x/web-interface/popular`，失败回退 `ranking/v2`
- 知乎：`api.zhihu.com/topstory/hot-lists/total`
- 均为免登录公开接口；卡片在插件内用纯 Node.js 绘制为 1200px PNG，不依赖浏览器/Python。
- 接口临时失败仍会出错误提示卡，不会卡住另一张。

## 权限

`messages:read`、`messages:send`、`network:http`、`assets:read`。

## 字体

`assets/font-head.*`、`assets/font-body.*` 沿用 `official.calendar` 的位图字库（ZCOOL KuaiLe，SIL OFL 1.1；miao-plugin 字体转换，MIT），许可原文：
`assets/OFL-ZCOOLKuaiLe.txt`、`assets/LICENSE-miao-plugin.txt`。
