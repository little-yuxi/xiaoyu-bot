# 安卓控制台 App（预览）

小鱼机器人的可选安卓壳：在手机里打开同一个网页控制台，首次填写或扫码保存服务器地址，之后自动进入。**它不是机器人运行环境**，机器人本体仍运行在你的 VPS 或电脑上；App 只加载控制台。

当前预览版：`0.2.0-preview`（`versionCode 3`，包名 `com.xiaoyubot.webtoapk`，Android 8.0+ / minSdk 26，APK 约 1.5 MB）。未上架应用商店，安装时需允许未知来源。

## 发行

官方 APK 随 GitHub Release 发布，文件名固定为 **`xiaoyu-bot-console.apk`**，控制台「下载 App」按钮和 README 都指向：

<https://github.com/little-yuxi/xiaoyu-bot/releases/latest/download/xiaoyu-bot-console.apk>

发布新版本时：

1. 递增 `webapk.conf` 里的 `versionCode`（整数，必须递增）和 `versionName`。
2. 重新构建并用**同一签名密钥**签名，否则已安装的 App 无法覆盖升级。
3. 把 APK 重命名为 `xiaoyu-bot-console.apk`，上传到对应 GitHub Release。`scripts/make-release.mjs` 只生成服务器更新包 `xiaoyu-bot-<版本>.tar.gz` 与 `update.json`，APK 需另外上传。
4. 更新本文件和根目录 README、CHANGELOG 里的版本号。

签名密钥和口令由维护者保存在仓库外（`/root/.secrets/xiaoyu-android/`），不要提交到仓库。其他开发者可以用自己的密钥构建和分发，但不能用它覆盖升级官方签名的安装包。

## 文件

| 文件 | 用途 |
|---|---|
| `webapk.conf` | website-to-apk 配置：包名、版本、图标、本地引导页（`site = onboarding`）、权限、WebView 选项 |
| `onboarding/` | 随 APK 打包的本地引导页（不依赖公网）：填控制台地址、扫码填入、保存并进入、按返回键回来改地址 |
| `onboarding/vendor/html5-qrcode.min.js` | 二维码扫描库 2.3.9（Apache-2.0，许可证在同目录） |
| `icon.png` | App 图标（由控制台头像生成） |
| `hero.jpg` | 引导页侧边插画 |
| `LICENSE.website-to-apk` | 构建工具 `Jipok/website-to-apk` 的 MIT 许可证 |

## 首次启动与地址

- 引导页地址支持 `http://` / `https://`、域名、IPv4 和 `[IPv6]`；裸地址会自动补 `http://`，根路径会补 `/console/`，地址里的账号密码会被拒绝。
- `127.0.0.1` / `localhost` 对手机没有意义，但允许填写并在控制台弹窗里提示改用手机能访问的地址。
- 保存的地址只存在 App 本机（WebView `localStorage`）；不上传、不写死维护者的服务器地址。
- 地址保存后再次打开会直接进入；在控制台内按系统返回键回到引导页，修改后重新进入。
- 扫码需要相机权限：拒绝或没有相机时可以手动填写。二维码内容就是控制台地址（电脑控制台右上角「下载 App」弹窗里有当前地址二维码）。
- App 允许 HTTP 地址（用于局域网/自建服务器），但 HTTP 不加密；公网使用请在服务器前加 HTTPS 反向代理。不要用这个 App 的 WebView 打开不可信的网页后输入密码。
- 内置引导页受 `https://app.local` 加载；用户填写的控制台在同一个 WebView 中加载。若浏览器/WebView 对混合内容或证书有限制，先修好服务器 HTTPS。

## 构建

依赖 [Jipok/website-to-apk](https://github.com/Jipok/website-to-apk)（MIT）。准备 JDK 17、Android SDK（platform、build-tools）和 Gradle 缓存后：

```bash
git clone https://github.com/Jipok/website-to-apk /path/to/website-to-apk
cd /path/to/website-to-apk
# 按该项目的 README 安装 SDK 并生成签名密钥（./make.sh get_tools、./make.sh keygen）
./make.sh build /path/to/xiaoyu-bot/android/webapk.conf
# 成功后 APK 位于当前目录的 xiaoyubot.apk（即 app/build/outputs/apk/release/app-release.apk）
```

本仓库维护环境的构建说明（不要求在普通构建中重复）：

- 该环境只有 arm64 的 Android SDK 命令行工具，Gradle 默认下载的 x86_64 `aapt2` 无法执行；需在构建目录的 `gradle.properties` 加 `android.aapt2FromMavenOverride=<arm64 aapt2 路径>`，并用 arm64 的 `zipalign` 替换 build-tools 内对应文件。
- 环境里的 SDK 只有 platform 35 时，把构建工具的 `src/build.gradle` 的 `compileSdk` / `targetSdk` 从 36 改为 35；官方预览 APK 即这样构建。若使用上游默认的 SDK 36，可不改。
- 签名通过构建目录下的 `signing.properties` 读取（`storeFile`、`storePassword`、`keyAlias`、`keyPassword`），密钥口令不进入仓库。

构建前可以在本地检查配置和引导页文件是否存在：

```bash
node --test tests/app-shell.test.mjs
```

## 限制

- 这是预览壳，不包含推送通知、后台保活、自动更新 App 自身、多服务器配置或 iOS 版本；iOS 用户使用浏览器 / PWA。
- 更改 App 壳本身需要发布新的 APK；仅修改服务器上的控制台（HTML/CSS/JS）会在 App 下次打开/刷新控制台时生效。
- 尚未在 Android 真机自动测试；仓库测试只检查构建配置、静态资源、下载入口和浏览器端模拟。真机安装与异常网络提示由维护者预览时验证。
