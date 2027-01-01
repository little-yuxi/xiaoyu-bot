import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const read = (relative) => fs.readFileSync(new URL(`../${relative}`, import.meta.url), 'utf8');

test('安卓控制台 App 的引导页和构建配置一致', () => {
  const config = read('android/webapk.conf');
  assert.match(config, /^id = xiaoyubot$/m);
  assert.match(config, /^name = 小鱼机器人$/m);
  assert.match(config, /^versionCode = 3$/m);
  assert.match(config, /^versionName = 0\.2\.0-preview$/m);
  assert.match(config, /^site = onboarding$/m);
  assert.match(config, /^cameraEnabled = true$/m);
  assert.match(config, /^openExternalLinksInBrowser = false$/m);
  assert.match(config, /^mainURL = https:\/\/app\.local\/$/m);
  assert.doesNotMatch(config, /47\.108\.51\.246|192\.168\.|127\.0\.0\.1/);

  const html = read('android/onboarding/index.html');
  assert.match(html, /id="serverUrl"/);
  assert.match(html, /id="scanBtn"/);
  assert.match(html, /扫码填入/);
  assert.match(html, /html5-qrcode\.min\.js/);
  assert.match(html, /App 0\.2\.0-preview/);

  const script = read('android/onboarding/app.js');
  assert.match(script, /function normalizeServerUrl/);
  assert.match(script, /localStorage/);
  assert.match(script, /Html5Qrcode/);
  assert.match(script, /pageshow/);

  const vendor = read('android/onboarding/vendor/html5-qrcode.min.js');
  assert.ok(vendor.length > 300000);
  assert.match(read('android/onboarding/vendor/html5-qrcode.LICENSE'), /Apache License/);
  assert.match(read('android/LICENSE.website-to-apk'), /MIT License/);
  const icon = fs.readFileSync(new URL('../android/icon.png', import.meta.url));
  assert.deepEqual([...icon.subarray(0, 8)], [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
});

test('控制台包含下载 App 入口、弹窗与当前 APK 资产地址', () => {
  const html = read('src/web/console.html');
  assert.match(html, /id="downloadAppBtn"/);
  assert.match(html, /id="appDownloadModal"/);
  assert.match(html, /id="appDownloadLink"/);
  assert.match(html, /id="appDownloadQr"/);
  assert.match(html, /id="appDownloadClose"/);
  assert.match(html, /id="appAccessToggle"/);
  assert.match(html, /id="appExternalUrl"/);
  assert.match(html, /id="appExternalQrBtn"/);
  assert.match(html, /role="dialog"/);
  assert.match(html, /aria-modal="true"/);
  assert.match(html, /当前安装包版本/);
  assert.match(html, /releases\/latest/);
  assert.match(html, /console\.js\?v=20270101mobile/);

  const script = read('src/web/console.js');
  assert.match(script, /releases\/latest\/download\/xiaoyu-bot-console\.apk/);
  assert.match(script, /function openAppDownload/);
  assert.match(script, /function closeAppDownload/);
  assert.match(script, /function handleAppDownloadKeydown/);
  assert.match(script, /function isLocalConsoleUrl/);
  assert.match(script, /renderSVG\(target\.url/);
  assert.match(script, /event\.key === 'Escape'/);
  assert.match(script, /window\.WebToApk/);
  assert.match(script, /classList\.add\('in-console-app'\)/);

  const css = read('src/web/console.css');
  assert.match(css, /\.app-download-backdrop/);
  assert.match(css, /\.app-download-dialog/);
  assert.match(css, /\.top-actions \.download-app/);
  assert.match(css, /html\.in-console-app #downloadAppBtn/);
  assert.match(css, /\.app-download-qr-box\.is-unavailable/);
});

test('控制台 QQ 接入未保存地址时自动填入本机 NapCat 默认地址', () => {
  const script = read('src/web/console.js');
  assert.ok(script.includes("const DEFAULT_ONEBOT_WS_URL = 'ws://127.0.0.1:3001';"));
  assert.ok(script.includes('f.wsUrl.value = state.adapter?.wsUrl || DEFAULT_ONEBOT_WS_URL;'));
});
