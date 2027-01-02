import { renderSVG } from './uqr.mjs';

const $ = (sel, root = document) => root.querySelector(sel);
const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];

const html = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const APP_DOWNLOAD_VERSION = '0.2.0-preview';
const APP_DOWNLOAD_URL = 'https://github.com/little-yuxi/xiaoyu-bot/releases/latest/download/xiaoyu-bot-console.apk';
const APP_RELEASES_URL = 'https://github.com/little-yuxi/xiaoyu-bot/releases/latest';
const EXTERNAL_CONSOLE_URL_KEY = 'xiaoyu-console-external-url';
const LOGIN_FINEPRINT = '首次打开会先设置管理员口令；也可以用环境变量 XIAOYU_BOT_ADMIN_TOKEN 作为初始口令。';
const SETUP_FINEPRINT = '首次使用：输入两次管理员口令，至少 8 位；保存后自动进入控制台。口令只保存在本机 data/admin-token（0600）。';
const SETUP_BLOCKED_FINEPRINT = '还没有管理员口令。首次设置只允许在本机或局域网打开控制台时进行；也可以先设置环境变量 XIAOYU_BOT_ADMIN_TOKEN 再重启。';
const DEFAULT_ONEBOT_WS_URL = 'ws://127.0.0.1:3001';
// The Android console shell exposes WebToApk inside its WebView. The download
// button is pointless there, while it must stay visible in regular browsers.
const isConsoleApp = typeof window.WebToApk !== 'undefined';
if (isConsoleApp) document.documentElement.classList.add('in-console-app');

const TAB_NAMES = ['home', 'qq', 'plugins', 'settings', 'update', 'logs'];
function tabFromHash() {
  const hash = String(window.location.hash || '').replace(/^#/, '').toLowerCase();
  return TAB_NAMES.includes(hash) ? hash : '';
}

let state = null;
let activeTab = tabFromHash() || 'home';
let toastTimer = null;
let installPrompt = null;
let appDownloadOpener = null;
let napcat = null;
let napcatQrShown = '';
let napcatRefreshing = false;
let napcatBusy = false;
let cardArtDraft = null;
let cardArtUploading = false;
let qqPick = 'mock';
let setupMode = false;
let consoleAccess = null;
let consoleAccessError = '';
let consoleAccessBusy = false;
const UPDATE_ACTIVE_STATUSES = new Set([
  'queued', 'checking', 'downloading', 'verifying', 'extracting', 'preparing', 'restarting', 'healthcheck',
]);
let updateChecked = null;
let logEntries = [];
let logSince = 0;
let logLevel = 'debug';
let logSource = 'all';
let logPaused = false;
let logLoading = false;
let logLoaded = false;
const LOG_SOURCE_META = {
  bot: { label: '小鱼', icon: '/console/icons/fanfan/cat-robot.svg' },
  napcat: { label: 'NapCat', icon: '/console/icons/fanfan/cat-bell.svg' },
  plugin: { label: '插件', icon: '/console/icons/fanfan/cat-puzzle.svg' },
  message: { label: '消息', icon: '/console/icons/fanfan/cat-chat.svg' },
};
const LOG_LEVEL_META = {
  debug: { label: '调试', icon: '/console/icons/fanfan/cat-notebook.svg' },
  info: { label: '信息', icon: '/console/icons/fanfan/cat-face.svg' },
  warn: { label: '注意', icon: '/console/icons/fanfan/warning.svg' },
  error: { label: '出错', icon: '/console/icons/fanfan/error.svg' },
};
let updateNotice = null;
let updatePollTimer = null;
let updatePollFails = 0;
let updateReloadTimer = null;
let updateChecking = false;
let updateStarting = false;
const DEFAULT_THEME = {
  accent: '#5b9bff', accentSoft: '#eaf4ff', background: '#f3f9ff', surface: '#ffffff',
  text: '#1f2e52', muted: '#7383a6', radius: 24, font: 'system-ui, -apple-system, "PingFang SC", "Noto Sans SC", sans-serif',
};

if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('/console/sw.js').catch(() => {});
  });
}

window.addEventListener('beforeinstallprompt', (event) => {
  event.preventDefault();
  installPrompt = event;
  const button = $('#installBtn');
  if (button) button.hidden = false;
});

window.addEventListener('appinstalled', () => {
  installPrompt = null;
  const button = $('#installBtn');
  if (button) button.hidden = true;
});

function toast(text) {
  const el = $('#toast');
  el.textContent = text;
  el.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove('show'), 2800);
}

async function api(path, opts = {}) {
  const init = { credentials: 'same-origin', ...opts, headers: { ...(opts.body ? { 'Content-Type': 'application/json' } : {}), ...(opts.headers || {}) } };
  const res = await fetch(path, init);
  let data = null;
  try { data = await res.json(); } catch {}
  if (res.status === 401) {
    if (data?.setupRequired) showSetup(data.setupAllowed === true);
    else showLogin();
    const err = new Error(data?.error || '请先登录');
    err.setupRequired = data?.setupRequired === true;
    throw err;
  }
  if (!res.ok || data?.ok === false) throw new Error(data?.error || `请求失败 HTTP ${res.status}`);
  return data;
}

function appDownloadConsoleUrl() {
  try {
    const url = new URL('./', window.location.href);
    url.search = '';
    url.hash = '';
    return url.href;
  } catch {
    return '';
  }
}

function isLocalConsoleUrl(url) {
  try {
    const host = new URL(url).hostname.replace(/^\[|\]$/g, '').toLowerCase();
    return host === 'localhost' || host.endsWith('.localhost') || host === '::1' || host === '0.0.0.0' || host.startsWith('127.');
  } catch {
    return false;
  }
}

function normalizeConsoleUrl(value) {
  const text = String(value ?? '').trim();
  if (!text) return { url: '', error: '' };
  let url;
  try {
    url = new URL(text);
  } catch {
    return { url: '', error: '地址格式不对，示例：https://console.example.com/console/' };
  }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') {
    return { url: '', error: '地址需要以 http:// 或 https:// 开头' };
  }
  if (!url.hostname) return { url: '', error: '地址缺少主机名' };
  return { url: url.href, error: '' };
}

function storedExternalConsoleUrl() {
  try {
    return localStorage.getItem(EXTERNAL_CONSOLE_URL_KEY) || '';
  } catch {
    return '';
  }
}

function resolveQrTarget() {
  const input = $('#appExternalUrl');
  const raw = input ? String(input.value || '').trim() : storedExternalConsoleUrl();
  if (raw) {
    const parsed = normalizeConsoleUrl(raw);
    if (parsed.error) return { url: '', error: parsed.error };
    if (parsed.url) return { url: parsed.url, source: 'external' };
  }
  const current = appDownloadConsoleUrl();
  if (current && !isLocalConsoleUrl(current)) return { url: current, source: 'current' };
  if (consoleAccess?.mobileAccess) {
    const lan = (consoleAccess.lanUrls || [])[0];
    if (lan) return { url: lan, source: 'lan' };
    return { url: '', error: 'lan-missing' };
  }
  if (!current) return { url: '', error: 'no-url' };
  return { url: '', error: 'local' };
}

function renderConsoleAccess() {
  const toggle = $('#appAccessToggle');
  const hint = $('#appAccessHint');
  const lanBox = $('#appAccessLan');
  if (!toggle || !hint || !lanBox) return;
  const known = Boolean(consoleAccess);
  toggle.checked = Boolean(consoleAccess?.mobileAccess);
  toggle.disabled = consoleAccessBusy || !known || consoleAccess?.canToggle === false;
  if (consoleAccessBusy) {
    hint.textContent = '正在切换监听地址…';
  } else if (!known) {
    hint.textContent = consoleAccessError ? `读取手机访问状态失败：${consoleAccessError}` : '正在读取手机访问状态…';
  } else if (consoleAccess.canToggle === false) {
    hint.textContent = '监听地址由启动环境变量（XIAOYU_BOT_HOST）或启动参数固定，控制台里不能切换。';
  } else if (consoleAccess.mobileAccess) {
    hint.textContent = '已开启：同一 Wi-Fi 下的手机可以扫码或填下面的局域网地址访问。';
  } else {
    hint.textContent = '默认关闭：只有这台电脑能打开控制台。开启后，同一 Wi-Fi 下的手机也能访问。';
  }

  const urls = consoleAccess?.mobileAccess ? (consoleAccess.lanUrls || []) : [];
  if (urls.length) {
    lanBox.hidden = false;
    lanBox.replaceChildren();
    const label = document.createElement('span');
    label.className = 'muted';
    label.textContent = '局域网地址：';
    lanBox.appendChild(label);
    for (const url of urls) {
      const code = document.createElement('code');
      code.textContent = url;
      lanBox.appendChild(code);
    }
  } else if (consoleAccess?.mobileAccess) {
    lanBox.hidden = false;
    lanBox.textContent = '没有找到局域网 IPv4 地址（电脑可能没连网络）。';
  } else {
    lanBox.hidden = true;
    lanBox.replaceChildren();
  }
}

function renderAppDownload() {
  const modal = $('#appDownloadModal');
  if (!modal) return;
  const link = $('#appDownloadLink');
  if (link) link.href = APP_DOWNLOAD_URL;
  const releases = $('#appReleaseLink');
  if (releases) releases.href = APP_RELEASES_URL;
  const version = $('#appDownloadVersion');
  if (version) version.textContent = APP_DOWNLOAD_VERSION;

  renderConsoleAccess();
  const qrBox = $('#appDownloadQr');
  const note = $('#appDownloadQrNote');
  if (!qrBox || !note) return;
  const target = resolveQrTarget();
  if (!target.url) {
    qrBox.classList.add('is-unavailable');
    qrBox.replaceChildren();
    if (target.error === 'local') {
      qrBox.textContent = '本机地址手机扫了连不上';
      note.textContent = '打开上面的「开启手机访问」后可用局域网地址扫码；在外面请填公网或反向代理地址。';
    } else if (target.error === 'lan-missing') {
      qrBox.textContent = '没有可用的局域网地址';
      note.textContent = '电脑需要连上网络或 Wi-Fi，才能生成局域网二维码。';
    } else if (target.error === 'no-url') {
      qrBox.textContent = '无法生成二维码';
      note.textContent = '请直接在 App 里填写控制台地址。';
    } else {
      qrBox.textContent = '地址格式不对';
      note.textContent = target.error || '请检查公网 / 反向代理地址';
    }
    return;
  }
  try {
    qrBox.classList.remove('is-unavailable');
    qrBox.innerHTML = renderSVG(target.url, { pixelSize: 5, whiteColor: '#ffffff', blackColor: '#1b2b52', border: 2 });
    note.textContent = target.source === 'lan' ? `${target.url}（同一个 Wi-Fi）` : target.url;
  } catch {
    qrBox.classList.add('is-unavailable');
    qrBox.replaceChildren();
    qrBox.textContent = '二维码生成失败';
    note.textContent = target.url;
  }
}

async function refreshConsoleAccess() {
  try {
    consoleAccess = await api('/api/console/access');
    consoleAccessError = '';
  } catch (err) {
    consoleAccessError = err.message;
  }
  return consoleAccess;
}

function applyExternalQr() {
  const input = $('#appExternalUrl');
  if (!input) return;
  const parsed = normalizeConsoleUrl(input.value);
  if (parsed.error) {
    renderAppDownload();
    toast(parsed.error);
    return;
  }
  try {
    if (parsed.url) localStorage.setItem(EXTERNAL_CONSOLE_URL_KEY, parsed.url);
    else localStorage.removeItem(EXTERNAL_CONSOLE_URL_KEY);
  } catch {}
  if (parsed.url) input.value = parsed.url;
  renderAppDownload();
  toast(parsed.url ? '二维码已换成这个地址' : '已改回自动地址');
}

async function setConsoleAccess(enabled) {
  if (consoleAccessBusy) return;
  const current = appDownloadConsoleUrl();
  if (!enabled && current && !isLocalConsoleUrl(current)) {
    if (!window.confirm('关闭手机访问后，当前局域网地址会断开，只能在电脑上用 127.0.0.1 打开控制台。确定关闭吗？')) {
      renderAppDownload();
      return;
    }
  }
  consoleAccessBusy = true;
  renderAppDownload();
  try {
    await api('/api/console/access', { method: 'POST', body: JSON.stringify({ enabled }) });
    let settled = false;
    for (let i = 0; i < 20; i += 1) {
      await new Promise((resolve) => setTimeout(resolve, i < 3 ? 150 : 300));
      try {
        const access = await api('/api/console/access');
        consoleAccess = access;
        consoleAccessError = '';
        if (Boolean(access.mobileAccess) === enabled) {
          settled = true;
          break;
        }
      } catch {
        // 切换监听地址的一瞬间连接会断一下，继续等重新监听。
      }
    }
    if (!settled) throw new Error('监听地址切换没有生效，请刷新页面后再看');
    toast(enabled ? '已开启手机访问' : '已关闭手机访问');
  } catch (err) {
    toast(`切换失败：${err.message}`);
    try {
      consoleAccess = await api('/api/console/access');
      consoleAccessError = '';
    } catch {}
  } finally {
    consoleAccessBusy = false;
    renderAppDownload();
  }
}

function appDownloadFocusable(modal) {
  return $$('a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled])', modal)
    .filter((el) => !el.hidden && el.getClientRects().length > 0);
}

function openAppDownload() {
  const modal = $('#appDownloadModal');
  if (!modal) return;
  const external = $('#appExternalUrl');
  if (external && !external.value) external.value = storedExternalConsoleUrl();
  appDownloadOpener = document.activeElement instanceof HTMLElement ? document.activeElement : null;
  renderAppDownload();
  modal.hidden = false;
  document.body.classList.add('modal-open');
  const close = $('#appDownloadClose');
  if (close) close.focus();
  refreshConsoleAccess().then(() => {
    if (!modal.hidden) renderAppDownload();
  });
}

function closeAppDownload({ restoreFocus = true } = {}) {
  const modal = $('#appDownloadModal');
  if (!modal) return;
  const wasOpen = !modal.hidden;
  modal.hidden = true;
  document.body.classList.remove('modal-open');
  if (wasOpen && restoreFocus && appDownloadOpener && typeof appDownloadOpener.focus === 'function') {
    appDownloadOpener.focus();
  }
  if (restoreFocus || wasOpen) appDownloadOpener = null;
}

function handleAppDownloadKeydown(event) {
  const modal = $('#appDownloadModal');
  if (!modal || modal.hidden) return;
  if (event.key === 'Escape') {
    event.preventDefault();
    closeAppDownload();
    return;
  }
  if (event.key !== 'Tab') return;
  const items = appDownloadFocusable(modal);
  if (!items.length) return;
  const first = items[0];
  const last = items[items.length - 1];
  const active = document.activeElement;
  if (event.shiftKey && (active === first || !modal.contains(active))) {
    event.preventDefault();
    last.focus();
  } else if (!event.shiftKey && (active === last || !modal.contains(active))) {
    event.preventDefault();
    first.focus();
  }
}

function applyTheme(theme = {}) {
  const t = { ...DEFAULT_THEME, ...theme };
  const root = document.documentElement.style;
  root.setProperty('--yc-accent', t.accent);
  root.setProperty('--yc-accent-soft', t.accentSoft);
  root.setProperty('--yc-bg', t.background);
  root.setProperty('--yc-surface', t.surface);
  root.setProperty('--yc-text', t.text);
  root.setProperty('--yc-muted', t.muted);
  root.setProperty('--yc-radius', `${Number(t.radius) || 16}px`);
  root.setProperty('--yc-font', t.font || DEFAULT_THEME.font);
}

function showLogin() {
  closeAppDownload({ restoreFocus: false });
  closeMarketModal(false);
  setupMode = false;
  state = null;
  market = null;
  marketLoaded = false;
  marketLoading = false;
  marketError = '';
  marketCategory = MARKET_CATEGORY_ALL;
  napcat = null;
  napcatQrShown = '';
  cardArtDraft = null;
  updateChecked = null;
  updateNotice = null;
  updateChecking = false;
  updateStarting = false;
  stopUpdatePolling();
  if (updateReloadTimer) {
    clearTimeout(updateReloadTimer);
    updateReloadTimer = null;
  }
  const tokenInput = $('#tokenInput');
  tokenInput.disabled = false;
  tokenInput.placeholder = '输入管理员口令';
  tokenInput.autocomplete = 'current-password';
  const confirmInput = $('#tokenConfirmInput');
  confirmInput.hidden = true;
  confirmInput.disabled = true;
  confirmInput.value = '';
  const submit = $('#loginSubmitBtn');
  submit.disabled = false;
  submit.textContent = '进入控制台';
  $('#loginFineprint').textContent = LOGIN_FINEPRINT;
  $('#appView').hidden = true;
  $('#loginView').hidden = false;
  tokenInput.focus();
}

function showSetup(allowed = true) {
  showLogin();
  setupMode = true;
  const tokenInput = $('#tokenInput');
  const confirmInput = $('#tokenConfirmInput');
  tokenInput.value = '';
  tokenInput.disabled = !allowed;
  tokenInput.placeholder = allowed ? '设置管理员口令（8～256 位）' : '首次设置仅限本机或局域网';
  tokenInput.autocomplete = 'new-password';
  confirmInput.hidden = !allowed;
  confirmInput.disabled = !allowed;
  confirmInput.value = '';
  const submit = $('#loginSubmitBtn');
  submit.disabled = !allowed;
  submit.textContent = allowed ? '保存口令并进入' : '首次设置需本机或局域网';
  $('#loginFineprint').textContent = allowed ? SETUP_FINEPRINT : SETUP_BLOCKED_FINEPRINT;
  if (allowed) tokenInput.focus();
}

function showApp() {
  $('#loginView').hidden = true;
  $('#appView').hidden = false;
  renderChrome();
  renderAll();
  switchTab(activeTab);
  refreshNapcat();
}

function renderChrome() {
  if (!state) return;
  const b = state.brand;
  $('#loginBrand').textContent = b.name;
  $('#loginTagline').textContent = b.tagline;
  $('#brandName').textContent = b.name;
  $('#brandSub').textContent = b.englishName || 'XiaoyuBot';
  $('#heroTitle').textContent = b.name;
  $('#heroTagline').textContent = b.tagline;
  $('#footer').textContent = b.footer || '';
  $('#versionPill').textContent = `v${state.version}`;
  $('#adapterPill').textContent = adapterLabel();
  document.title = `${b.name} ${b.englishName || ''} · 控制台`;
}

function adapterLabel() {
  const type = state.adapter?.type || 'mock';
  if (type === 'mock') return 'mock · 演练';
  const name = type === 'official' ? 'official' : 'onebot';
  const cs = state.connection?.state;
  const suffix = cs === 'connected' ? '已连接'
    : cs === 'connecting' ? '连接中'
      : cs === 'reconnecting' ? '重连中'
        : cs === 'stopped' ? '已停止'
          : cs === 'disconnected' ? '已断开' : '未连接';
  return `${name} · ${suffix}`;
}

function renderStats() {
  const s = state.stats;
  const cards = [
    [s.pluginsEnabled + '/' + s.pluginsTotal, '已启用插件'],
    [s.commands, '可用指令'],
    [s.pages, '插件设置页'],
    [s.jobs, '定时任务'],
  ];
  $('#statCards').innerHTML = cards.map(([num, label]) => `<div class="stat"><div class="num">${html(num)}</div><div class="label">${html(label)}</div></div>`).join('');
}

const MARKET_CATEGORY_FALLBACK = ['游戏助手', '资讯推送', '聊天娱乐', '实用工具', '其他'];
const MARKET_CATEGORY_ALL = '全部';
const SOURCE_LABELS = { builtin: '官方内置', market: '市场安装', local: '本地插件', available: '可安装' };
const TIER_LABELS = { official: '官方', community: '来自社区' };
const MARKET_TIER_ALL = '全部';
const PERMISSION_LABELS = {
  'messages:read': '读取消息',
  'messages:send': '发送消息',
  'group:manage': '管理群成员/消息',
  'network:http': '访问网络',
  'storage:own': '读写自身数据',
  'scheduler:job': '定时任务',
  'web:page': '控制台页面/接口',
  'assets:read': '读取素材',
};
let market = null;
let marketLoading = false;
let marketLoaded = false;
let marketError = '';
let marketCategory = MARKET_CATEGORY_ALL;
let marketTier = MARKET_TIER_ALL;
let marketModalResolve = null;

function permissionChip(name) {
  return `<span class="perm" title="${html(name)}">${html(PERMISSION_LABELS[name] || name)}</span>`;
}

function renderMarketCard(p) {
  const perms = (p.permissions || []).map(permissionChip).join('');
  const repo = /^https?:\/\//i.test(p.repository || '') ? `<a href="${html(p.repository)}" target="_blank" rel="noopener noreferrer">源码仓库 ↗</a>` : '';
  const settingsPage = (p.pages || []).find((pg) => pg.slug === 'settings') || (p.pages || [])[0];
  const settings = p.installed && settingsPage
    ? `<a class="ghost market-action" href="${html(settingsPage.url || `/p/${encodeURIComponent(p.id)}/${encodeURIComponent(settingsPage.slug)}`)}" target="_blank" rel="noopener">设置</a>`
    : '';
  const source = p.source || 'available';
  let badge;
  if (p.source === 'builtin' || p.source === 'local') {
    badge = `<span class="source-badge ${html(source)}">${html(SOURCE_LABELS[source] || source)}</span>`;
  } else if (p.tier === 'official' || p.tier === 'community') {
    badge = `<span class="source-badge ${p.tier}" title="${p.source === 'market' ? '已安装' : '可安装'}">${html(TIER_LABELS[p.tier])}</span>`;
  } else {
    badge = `<span class="source-badge ${html(source)}">${html(SOURCE_LABELS[source] || source)}</span>`;
  }
  const hostBadge = p.marketSource === 'github' ? '<span class="tag">GitHub Release</span>' : '';
  const updateBadge = p.updateAvailable ? ` <span class="tag">可更新 v${html(p.latestVersion)}</span>` : '';
  const versionText = p.version ? ` · v${html(p.version)}` : '';
  const idLine = p.id
    ? `${html(p.id)}${versionText}${p.author ? ` · ${html(p.author)}` : ''}`
    : `${html(p.packageName || p.name)}${versionText}${p.author ? ` · ${html(p.author)}` : ''}`;
  let actions = '';
  if (p.installed) {
    const toggle = `<label class="switch"><input type="checkbox" data-plugin-toggle="${html(p.id)}" ${p.enabled ? 'checked' : ''}><span class="track"></span>${p.enabled ? '已启用' : '已停用'}</label>`;
    const update = p.canUpdate && p.updateAvailable
      ? `<button type="button" class="primary market-action" data-market-update="${html(p.id)}">更新到 v${html(p.latestVersion)}</button>`
      : '';
    const uninstall = p.canUninstall
      ? `<button type="button" class="ghost market-action" data-market-uninstall="${html(p.id)}">卸载</button>`
      : '';
    actions = toggle + update + settings + uninstall;
  } else {
    actions = `<button type="button" class="primary market-action" data-market-install="${html(p.packageName || p.name)}">安装</button>`;
  }
  return `<article class="plugin-card">
    <div class="plugin-top">
      <div><div class="plugin-title">${html(p.name)}</div><div class="plugin-id">${idLine}</div></div>
      <div class="market-badges">${badge}${hostBadge}${updateBadge}</div>
    </div>
    <p class="plugin-desc">${html(p.description || '暂无描述')}</p>
    <div class="plugin-meta">${perms}${p.error ? `<span class="perm" style="color:#c23">加载错误：${html(p.error)}</span>` : ''}</div>
    <div class="plugin-actions">
      <div class="market-actions">${actions}</div>
      <div class="page-links">${repo}</div>
    </div>
  </article>`;
}

function renderMarketContent() {
  const box = $('#pluginGroups');
  const chips = $('#marketChips');
  const summary = $('#marketSummary');
  const notice = $('#marketNotice');
  if (!box) return;
  const categories = market?.categories?.length ? market.categories : MARKET_CATEGORY_FALLBACK;
  const plugins = (market?.plugins || []).filter((p) => !p.hidden && p.id !== 'xiaoyubot.menu');
  const countByCat = {};
  for (const p of plugins) {
    const cat = p.category || '其他';
    countByCat[cat] = (countByCat[cat] || 0) + 1;
  }
  if (chips) {
    chips.innerHTML = [MARKET_CATEGORY_ALL, ...categories].map((cat) => {
      const count = cat === MARKET_CATEGORY_ALL ? plugins.length : (countByCat[cat] || 0);
      return `<button type="button" class="market-chip${marketCategory === cat ? ' active' : ''}" data-market-cat="${html(cat)}" role="tab" aria-selected="${marketCategory === cat}">${html(cat)}<span class="count">${count}</span></button>`;
    }).join('');
  }
  const tierChips = $('#marketTierChips');
  if (tierChips) {
    const tierOf = (p) => (p.tier === 'official' || p.tier === 'community' ? p.tier : '');
    const counts = { official: 0, community: 0 };
    for (const p of plugins) {
      const tier = tierOf(p);
      if (tier) counts[tier] += 1;
    }
    const tiers = [MARKET_TIER_ALL, 'official', 'community'];
    tierChips.innerHTML = tiers.map((tier) => {
      const label = tier === MARKET_TIER_ALL ? '全部来源' : TIER_LABELS[tier];
      const count = tier === MARKET_TIER_ALL ? counts.official + counts.community : counts[tier];
      return `<button type="button" class="market-chip${marketTier === tier ? ' active' : ''}" data-market-tier="${tier}" role="tab" aria-selected="${marketTier === tier}">${html(label)}<span class="count">${count}</span></button>`;
    }).join('');
  }
  if (summary) {
    if (!market) {
      summary.textContent = '';
    } else {
      const official = plugins.filter((p) => p.tier === 'official').length;
      const community = plugins.filter((p) => p.tier === 'community').length;
      summary.textContent = `共 ${plugins.length} 个插件 · 官方 ${official} · 来自社区 ${community}`;
      if (market.indexSource) summary.title = `索引：${market.indexSource}`;
    }
  }
  if (notice) {
    const parts = [];
    if (marketLoading) parts.push('正在加载插件索引与 npm 搜索…');
    if (marketError) parts.push(`市场加载失败：${marketError}（可以点「刷新市场」重试）`);
    else {
      if (market?.indexError) parts.push(`官方/社区索引加载失败（${market.indexError}），已回退到 npm 搜索`);
      if (market?.registryError) parts.push(`npm 自动搜索不完整：${market.registryError}`);
    }
    notice.textContent = parts.join(' · ');
  }
  if (!market || !marketLoaded) {
    box.innerHTML = marketLoading
      ? '<div class="empty">正在加载插件索引与 npm 搜索…</div>'
      : '<div class="empty">插件市场还没加载，点「刷新市场」试试。</div>';
    return;
  }
  const filtered = plugins.filter((p) => {
    if (marketCategory !== MARKET_CATEGORY_ALL && (p.category || '其他') !== marketCategory) return false;
    if (marketTier === MARKET_TIER_ALL) return true;
    const tier = p.tier === 'official' || p.tier === 'community' ? p.tier : '';
    return tier === marketTier;
  });
  if (!filtered.length) {
    const label = marketTier === MARKET_TIER_ALL ? `「${html(marketCategory)}」分类` : `「${html(marketTier === 'official' ? '官方' : '来自社区')}」`;
    box.innerHTML = `<div class="empty market-empty">${label}下暂时没有插件。</div>`;
    return;
  }
  const items = filtered.slice().sort((a, b) => Number(Boolean(b.installed)) - Number(Boolean(a.installed)));
  box.innerHTML = `<div class="plugin-grid">${items.map(renderMarketCard).join('')}</div>`;
}

async function loadMarket(force = false) {
  if (marketLoading) return;
  marketLoading = true;
  marketError = '';
  renderMarketContent();
  try {
    market = await api(force ? '/api/market?refresh=1' : '/api/market');
    marketLoaded = true;
    const cats = [MARKET_CATEGORY_ALL, ...(market.categories || MARKET_CATEGORY_FALLBACK)];
    if (!cats.includes(marketCategory)) marketCategory = MARKET_CATEGORY_ALL;
    const tiers = [MARKET_TIER_ALL, 'official', 'community'];
    if (!tiers.includes(marketTier)) marketTier = MARKET_TIER_ALL;
  } catch (err) {
    marketError = err.message;
  } finally {
    marketLoading = false;
    if (state) renderPlugins();
  }
}

async function reloadAfterMarketChange() {
  try {
    state = await api('/api/state');
  } catch {}
  try {
    const keep = marketCategory;
    market = await api('/api/market');
    marketLoaded = true;
    marketError = '';
    const cats = [MARKET_CATEGORY_ALL, ...(market.categories || MARKET_CATEGORY_FALLBACK)];
    marketCategory = cats.includes(keep) ? keep : MARKET_CATEGORY_ALL;
    const tiers = [MARKET_TIER_ALL, 'official', 'community'];
    if (!tiers.includes(marketTier)) marketTier = MARKET_TIER_ALL;
  } catch (err) {
    marketError = err.message;
  }
  if (state) renderAll();
}

function renderPlugins() {
  const box = $('#pluginGroups');
  if (!box || !state) return;
  renderMarketContent();
  if (activeTab === 'plugins' && !marketLoaded && !marketLoading && !marketError) loadMarket();
}

function renderMarketModalPlan(plan) {
  const perms = (plan.permissions || []).map(permissionChip).join('') || '<span class="muted">未声明权限（只能做基础响应）</span>';
  const from = plan.source === 'github' ? 'GitHub Release' : 'npm';
  const tier = TIER_LABELS[plan.tier] || '';
  return `<div class="market-modal-meta">
      <span class="source-badge available">${html(plan.category || '其他')}</span>
      ${tier ? `<span class="source-badge ${plan.tier}">${html(tier)}</span>` : ''}
      <span class="perm">${html(plan.name)}@${html(plan.version)}</span>
    </div>
    <p>${html(plan.description || '作者没写描述')}</p>
    <p class="muted">插件 ID：${html(plan.id)}${plan.author ? ` · 作者：${html(plan.author)}` : ''}${plan.license ? ` · 许可证：${html(plan.license)}` : ''}</p>
    <h4>需要的权限</h4>
    <div class="plugin-meta">${perms}</div>
    <h4>安装方式</h4>
    <p class="muted">控制台会从 ${from} 下载并校验插件包，放到本机数据目录的插件市场文件夹，安装后自动启用。更新和卸载也在这里点按钮完成，不用自己跑 npm。</p>
    <p class="market-warn">⚠️ 第三方插件是作者写的代码，会在你的机器人里运行。请只安装你信任作者和来源的插件。</p>`;
}

function openMarketModal({ title, body, confirmText = '确定', danger = false }) {
  return new Promise((resolve) => {
    const modal = $('#marketModal');
    if (!modal) {
      resolve(window.confirm(`${title}\n${String(body).replace(/<[^>]+>/g, ' ')}`));
      return;
    }
    if (marketModalResolve) {
      const old = marketModalResolve;
      marketModalResolve = null;
      old(false);
    }
    marketModalResolve = resolve;
    $('#marketModalTitle').textContent = title;
    $('#marketModalBody').innerHTML = body;
    const confirm = $('#marketModalConfirm');
    confirm.textContent = confirmText;
    confirm.classList.toggle('danger', danger);
    modal.hidden = false;
    document.body.classList.add('modal-open');
    confirm.focus();
  });
}

function closeMarketModal(ok) {
  const modal = $('#marketModal');
  if (!modal || modal.hidden) return;
  modal.hidden = true;
  document.body.classList.remove('modal-open');
  const resolve = marketModalResolve;
  marketModalResolve = null;
  if (resolve) resolve(Boolean(ok));
}

function renderSettings() {
  if (!state) return;
  const f = $('#settingsForm');
  const t = state.theme;
  f.brandName.value = state.brand.name || '';
  f.brandEnglish.value = state.brand.englishName || '';
  f.tagline.value = state.brand.tagline || '';
  f.footer.value = state.brand.footer || '';
  f.accent.value = t.accent;
  f.background.value = t.background;
  f.surface.value = t.surface;
  f.text.value = t.text;
  f.radius.value = t.radius;
  $('#radiusLabel').textContent = `${t.radius}px`;
  f.prefixes.value = (state.command.prefixes || []).join(', ');
  const source = state.auth?.tokenSource || 'config';
  const hints = {
    env: '当前口令来自环境变量 XIAOYU_BOT_ADMIN_TOKEN；在这里修改后会写入 data/admin-token，并在之后优先于环境变量。',
    file: '口令保存在数据目录的 admin-token（0600）；修改后立即生效，其他登录会话会失效。',
    generated: '当前口令由旧版本自动生成；可以在这里改成自己的口令，写入数据目录的 admin-token。',
    setup: '还没有设置管理员口令；首次打开控制台时设置，设置后保存在数据目录的 admin-token（0600）。',
    explicit: '当前口令由启动参数指定；在这里修改后会写入数据目录的 admin-token。',
    config: '当前口令来自配置文件；建议在这里改成自己的口令，写入数据目录的 admin-token。',
  };
  $('#tokenHint').textContent = hints[source] || hints.config;
}

function updateStatusLabel(status) {
  const labels = {
    queued: '排队中',
    checking: '检查更新',
    downloading: '下载安装包',
    verifying: '校验安装包',
    extracting: '解压新版本',
    preparing: '准备切换',
    restarting: '切换并重启',
    healthcheck: '等待新版本就绪',
    success: '更新完成',
    rolled_back: '已回滚',
    failed: '更新失败',
  };
  return labels[status] || status || '';
}

function setUpdateNotice(text, tone = 'muted') {
  updateNotice = text ? { text, tone } : null;
  const el = $('#updateResult');
  if (!el) return;
  el.textContent = updateNotice ? updateNotice.text : '';
  el.className = updateNotice ? updateNotice.tone : 'muted';
}

function stopUpdatePolling() {
  if (updatePollTimer) {
    clearInterval(updatePollTimer);
    updatePollTimer = null;
  }
  updatePollFails = 0;
}

function ensureUpdatePolling() {
  if (updatePollTimer) return;
  updatePollFails = 0;
  updatePollTimer = setInterval(pollUpdateJob, 1000);
}

async function pollUpdateJob() {
  const wasActive = Boolean(state?.update?.active || UPDATE_ACTIVE_STATUSES.has(state?.update?.job?.status));
  try {
    const data = await api('/api/update/job');
    if (!state) return;
    updatePollFails = 0;
    state.update = { ...(state.update || {}), ...data };
    if (data.currentVersion) state.version = data.currentVersion;
    renderChrome();
    const job = data.job;
    const active = Boolean(data.active || UPDATE_ACTIVE_STATUSES.has(job?.status));
    if (!active) {
      stopUpdatePolling();
      if (wasActive) {
        if (job?.status === 'success' || job?.status === 'rolled_back') {
          toast(job.status === 'success' ? '更新完成，正在刷新页面…' : '已回滚到上一版本，正在刷新页面…');
          if (!updateReloadTimer) updateReloadTimer = setTimeout(() => location.reload(), 1800);
        } else if (job?.status === 'failed') {
          toast(`更新失败：${job.error || '看下方任务信息'}`);
        }
      }
    }
    renderUpdate();
  } catch (err) {
    if (!state) return;
    updatePollFails += 1;
    if (updatePollFails >= 45) {
      stopUpdatePolling();
      setUpdateNotice('等待新版本服务响应超时，请稍后刷新页面或查看服务日志。', 'text-bad');
      renderUpdate();
    }
  }
}

async function refreshUpdatePanel() {
  try {
    const data = await api('/api/update/job');
    if (!state) return;
    state.update = { ...(state.update || {}), ...data };
    if (data.currentVersion) state.version = data.currentVersion;
    renderChrome();
    renderUpdate();
  } catch {}
}

function renderUpdate() {
  const u = state.update || {};
  const job = u.job || null;
  const active = Boolean(u.active || UPDATE_ACTIVE_STATUSES.has(job?.status));
  $('#updateCurrent').textContent = `当前版本 v${state.version}`;
  $('#updateManifest').textContent = u.manifestUrl ? `更新清单：${u.manifestUrl}` : '未配置更新清单（config.update.manifestUrl 或 XIAOYU_BOT_UPDATE_URL）';
  $('#updateModeHint').textContent = u.supervised
    ? '看护进程托管中：可一键更新；新版本启动失败会自动回滚到上一版本。'
    : u.managed
      ? '当前在托管目录里直接运行、没有看护进程：只能检查更新，请用命令行更新并重启。'
      : '当前直接由 Node 运行：只支持检查更新；自动更新需使用一键安装或看护进程模式。';
  const progressWrap = $('#updateProgressWrap');
  if (active && job) {
    progressWrap.hidden = false;
    const pct = Math.max(0, Math.min(100, Number(job.percent) || 0));
    $('#updateProgressLabel').textContent = job.message || `${updateStatusLabel(job.status)}…`;
    $('#updateProgressPercent').textContent = `${pct}%`;
    $('#updateProgressBar').style.width = `${pct}%`;
    $('#updateJobMessage').textContent = '';
    $('#updateJobMessage').className = 'muted';
  } else {
    progressWrap.hidden = true;
    if (job?.status && !UPDATE_ACTIVE_STATUSES.has(job.status)) {
      $('#updateJobMessage').textContent = job.message || `最近一次任务：${updateStatusLabel(job.status)}`;
      $('#updateJobMessage').className = job.status === 'success'
        ? 'text-good'
        : job.status === 'rolled_back' ? 'text-warn' : 'text-bad';
    } else {
      $('#updateJobMessage').textContent = '';
      $('#updateJobMessage').className = 'muted';
    }
  }
  setUpdateNotice(updateNotice?.text, updateNotice?.tone);
  const busy = active || updateStarting || updateChecking;
  $('#checkUpdateBtn').disabled = busy;
  $('#applyUpdateBtn').hidden = !(u.supervised && !busy && updateChecked?.available);
  $('#applyUpdateBtn').disabled = busy;
  if (updateChecked?.latestVersion) $('#applyUpdateBtn').textContent = `一键更新到 v${updateChecked.latestVersion}`;
  $('#rollbackUpdateBtn').hidden = !(u.supervised && !busy && u.previousVersion);
  $('#rollbackUpdateBtn').disabled = busy;
  if (u.previousVersion) $('#rollbackUpdateBtn').textContent = `回滚到 v${u.previousVersion}`;
  if (active) ensureUpdatePolling();
}

function fmtTime(iso) {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  const pad = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
}

function fmtDuration(seconds) {
  const total = Math.max(0, Math.floor(Number(seconds) || 0));
  const days = Math.floor(total / 86400);
  const hours = Math.floor((total % 86400) / 3600);
  const mins = Math.floor((total % 3600) / 60);
  const secs = total % 60;
  if (days) return `${days} 天 ${hours} 小时`;
  if (hours) return `${hours} 小时 ${mins} 分`;
  if (mins) return `${mins} 分 ${secs} 秒`;
  return `${secs} 秒`;
}

function renderHealth() {
  if (!state) return;
  const type = state.adapter?.type || 'mock';
  const conn = state.connection || {};
  const health = state.health || {};
  const cState = conn.state || (type === 'mock' ? 'mock' : 'idle');
  const labels = {
    mock: '演练模式', idle: '未连接', connecting: '连接中', connected: '已连接',
    reconnecting: '重连中', disconnected: '已断开', stopped: '已停止',
  };
  const stateText = labels[cState] || cState;
  const bad = type !== 'mock' && !['connected', 'connecting'].includes(cState);
  const msg = health.messages || {};
  const mem = health.memory || {};
  const items = [
    ['运行时间', fmtDuration(health.uptime), ''],
    ['内存（RSS）', fmtBytes(mem.rss || 0), ''],
    ['启动时间', fmtTime(health.startedAt), 'small'],
    ['QQ 连接', type === 'mock' ? '演练模式' : stateText, bad ? 'bad' : (cState === 'connected' ? 'good' : 'warn')],
    ['今日收到消息', String(msg.received ?? 0), ''],
    ['今日失败', String(msg.failed ?? 0), msg.failed ? 'bad' : 'good'],
  ];
  const grid = $('#healthGrid');
  if (grid) {
    grid.innerHTML = items.map(([k, v, cls]) => `<div class="health-item ${cls === 'bad' || cls === 'good' || cls === 'warn' ? cls : ''}"><div class="k">${html(k)}</div><div class="v ${cls === 'small' ? 'small' : ''}">${html(v)}</div></div>`).join('');
  }
  const tag = $('#healthConnTag');
  if (tag) {
    tag.textContent = type === 'mock' ? '演练' : stateText;
    tag.className = `tag ${bad ? 'warn' : cState === 'connected' ? 'good' : ''}`.trim();
  }
  const banner = $('#healthBanner');
  if (banner) {
    if (bad) {
      banner.innerHTML = `⚠ QQ 连接异常（${html(stateText)}）${conn.lastError ? `：${html(conn.lastError)}` : ''}<span class="health-banner-hint">控制台仍可正常使用，可以去「QQ 接入」查看或重新连接。</span>`;
      banner.hidden = false;
    } else {
      banner.innerHTML = '';
      banner.hidden = true;
    }
  }
}

function renderQQConnection() {
  if (!state) return;
  const type = state.adapter?.type || 'mock';
  const conn = state.connection || {};
  const cState = conn.state || (type === 'mock' ? 'mock' : 'idle');
  const labels = {
    mock: ['演练模式', ''],
    idle: ['未启动', ''],
    connecting: ['连接中…', 'warn'],
    connected: ['已连接', 'good'],
    reconnecting: ['重连中…', 'warn'],
    stopped: ['已停止', ''],
    disconnected: ['已断开', 'warn'],
    unknown: ['未知', 'warn'],
  };
  const [label, tone] = labels[cState] || [cState, ''];
  const tag = $('#qqStateTag');
  tag.textContent = label;
  tag.className = `tag${tone ? ` ${tone}` : ''}`;
  const official = type === 'official';
  const typeLabel = official ? '官方机器人' : 'OneBot 11';
  $('#qqModeDesc').textContent = type === 'mock'
    ? '演练模式：消息只在本地模拟，不会连接真实 QQ。'
    : `接入 QQ：${typeLabel}，当前${label}${cState === 'reconnecting' && conn.reconnectAttempts ? `（第 ${conn.reconnectAttempts} 次重连）` : ''}。`;
  $('#qqModeValue').textContent = type === 'mock' ? '演练模式（mock）' : `接入 QQ（${official ? 'official 官方机器人' : 'onebot'}）`;
  $('#qqWsLabel').textContent = official ? '官方 AppID' : 'WebSocket 地址';
  $('#qqWsValue').textContent = official
    ? (state.adapter?.appId || '未设置')
    : (state.adapter?.wsUrl || '—');
  $('#qqTokenLabel').textContent = official ? 'AppSecret' : '访问 token';
  $('#qqTokenValue').textContent = official
    ? (state.adapter?.hasAppSecret ? '已保存（留空保持不变）' : '未设置')
    : (state.adapter?.hasAccessToken ? '已保存（留空保持不变）' : '未设置');
  $('#qqConnectedAt').textContent = fmtTime(conn.connectedAt || conn.lastConnectAt);
  $('#qqLastMessageAt').textContent = fmtTime(conn.lastMessageAt);
  const errEl = $('#qqLastError');
  errEl.textContent = conn.lastError || '无';
  errEl.classList.toggle('danger-text', Boolean(conn.lastError));
  const f = $('#qqForm');
  if (f?.accessToken) {
    f.accessToken.placeholder = state.adapter?.hasAccessToken
      ? '已保存 token；留空保持不变，填写可替换'
      : '没有保存 token，可留空';
  }
  if (f?.appSecret) {
    f.appSecret.placeholder = state.adapter?.hasAppSecret
      ? '已保存，留空保持不变'
      : '填写 QQ 开放平台的 AppSecret';
  }
}

function renderQQForm() {
  if (!state) return;
  const f = $('#qqForm');
  if (!f) return;
  const type = ['onebot', 'official'].includes(state.adapter?.type) ? state.adapter.type : 'mock';
  qqPick = type;
  updateQQFormMode(type);
  updateQQModeCopy(type);
  f.appId.value = state.adapter?.appId || '';
  f.appSecret.value = '';
  f.wsUrl.value = state.adapter?.wsUrl || DEFAULT_ONEBOT_WS_URL;
  f.accessToken.value = '';
  f.clearAccessToken.checked = false;
  f.allowedUsers.value = (state.access?.allowedUsers || []).join('\n');
  f.allowedGroups.value = (state.access?.allowedGroups || []).join('\n');
  f.ownerUsers.value = (state.access?.ownerUsers || []).join('\n');
  f.allowPrivate.checked = state.access?.allowPrivate !== false;
  f.allowAll.checked = Boolean(state.access?.allowAll);
  $('#qqHint').textContent = '';
}

function updateQQFormMode(type) {
  const f = $('#qqForm');
  if (!f) return;
  const official = type === 'official';
  const onebot = type === 'onebot';
  for (const name of ['wsUrl', 'accessToken', 'clearAccessToken']) {
    const el = f.elements?.[name] || f.querySelector(`[name="${name}"]`);
    const label = el?.closest('label');
    if (label) label.hidden = !onebot;
  }
  for (const id of ['qqOfficialWarning', 'qqAppIdLabel', 'qqAppSecretLabel']) {
    const el = $('#' + id);
    if (el) el.hidden = !official;
  }
  const testBtn = $('#qqTestBtn');
  if (testBtn) testBtn.hidden = !onebot;
}

function chooseQQMode(mode) {
  if (!['onebot', 'official', 'mock'].includes(mode)) return;
  qqPick = mode;
  updateQQFormMode(mode);
  updateQQModeCopy(mode);
  const hint = $('#qqHint');
  if (hint) hint.textContent = '';
}

function updateQQModeCopy(type) {
  const mode = ['mock', 'onebot', 'official'].includes(type) ? type : 'mock';
  const copy = {
    mock: '演练模式：消息只在本地模拟，不会连接真实 QQ。想接真实 QQ，点上面的「QQ 协议」或「腾讯官方机器人」。',
    onebot: 'QQ 协议（NapCat / OneBot 11）：先扫码登录 QQ 小号，再填下方 WebSocket 地址和访问白名单，保存后立即生效。',
    official: '腾讯官方机器人：填 AppID 和 AppSecret、配好访问白名单，保存后立即生效，不用装 NapCat 或扫码。',
  };
  const desc = $('#qqSectionDesc');
  if (desc) desc.textContent = copy[mode];
  const show = (selector, visible) => {
    const el = $(selector);
    if (el) el.hidden = !visible;
  };
  show('#napcatCard', mode === 'onebot');
  show('#qqManualLinks', mode === 'onebot');
  show('#qqNapcatGuide', mode === 'onebot');
  show('#qqOfficialGuide', mode === 'official');
  show('#qqMockGuide', mode === 'mock');
  for (const el of $$('[data-qq-mode]')) {
    const active = el.dataset.qqMode === mode;
    el.classList.toggle('is-active', active);
    if (el.classList.contains('qq-choice')) {
      const go = el.querySelector('.qq-choice-go');
      if (go) go.textContent = active ? '已选中' : '选择这个方式 →';
    }
  }
}

function fmtBytes(n) {
  const v = Number(n) || 0;
  if (v >= 1024 * 1024) return `${(v / 1024 / 1024).toFixed(1)} MB`;
  if (v >= 1024) return `${(v / 1024).toFixed(1)} KB`;
  return `${v} B`;
}

function renderNapcat() {
  if (!state) return;
  const card = $('#napcatCard');
  if (!card) return;
  const tag = $('#napcatTag');
  const desc = $('#napcatDesc');
  const progress = $('#napcatProgress');
  const errorEl = $('#napcatError');
  const info = $('#napcatInfo');
  const qrWrap = $('#napcatQrWrap');
  const qrBox = $('#napcatQrBox');
  const installBtn = $('#napcatInstallBtn');
  const startBtn = $('#napcatStartBtn');
  const stopBtn = $('#napcatStopBtn');
  const refreshBtn = $('#napcatRefreshQrBtn');
  const webuiLink = $('#napcatWebuiLink');
  const titleEl = $('#napcatTitle');
  const isLinux = napcat?.platform === 'linux';
  const platformText = napcat?.platform === 'linux'
    ? `Linux ${napcat.arch || ''}`.trim()
    : napcat?.platform === 'win32'
      ? 'Windows'
      : `${napcat?.platform || '未知系统'}${napcat?.arch ? `/${napcat.arch}` : ''}`;
  if (titleEl) titleEl.textContent = isLinux ? '一键接入 QQ（Linux）' : napcat?.platform === 'win32' ? '一键接入 QQ（Windows）' : '一键接入 QQ';
  if (!napcat) {
    tag.textContent = '检查中…';
    tag.className = 'tag';
    desc.textContent = '正在检查本机 NapCat 状态…';
    return;
  }
  const install = napcat.install || {};
  const dl = install.download || {};
  const login = napcat.login || {};
  const downloading = Boolean(dl.active) || install.phase === 'downloading';
  const extracting = install.phase === 'extracting';
  const configuring = install.phase === 'configuring';
  const preparing = install.phase === 'preparing';
  const installing = downloading || extracting || configuring || preparing;
  const installed = Boolean(napcat.installed);
  const running = Boolean(napcat.running);
  const errorText = install.error || login.error || login.napcatError || napcat.processError || '';

  if (!napcat.featureSupported) {
    tag.textContent = isLinux ? '不支持此架构' : '不支持';
    tag.className = 'tag';
    desc.textContent = `一键接入支持 Windows 与 Linux x64（Ubuntu/Debian）；当前系统为 ${platformText}，请按下方「三步连上 QQ」手动接入。`;
    for (const el of [installBtn, startBtn, stopBtn, refreshBtn, webuiLink, info, qrWrap, progress, errorEl]) el.hidden = true;
    return;
  }

  progress.hidden = !installing;
  if (!progress.hidden) {
    const pct = extracting || configuring || preparing ? 100 : Math.max(0, Math.min(100, Number(dl.percent) || 0));
    $('#napcatBarFill').style.width = `${pct}%`;
    $('#napcatProgressText').textContent = downloading
      ? `正在下载 ${dl.label || (isLinux ? 'QQ 与 NapCat' : 'NapCat')}：${pct}%（${fmtBytes(dl.received)} / ${fmtBytes(dl.total)}）${dl.resumedFrom ? ' · 已从上次进度续传' : ''}${dl.attempt > 1 ? ` · 来源 ${dl.attempt}` : ''}`
      : extracting
        ? `正在解压 ${dl.label || (isLinux ? 'QQ 与 NapCat' : 'NapCat')}…`
        : configuring
          ? '正在写入 QQ + NapCat 启动配置…'
          : '正在检查并安装 Linux 运行依赖（Xvfb、QQ 共享库，可能需要 apt）…';
  }
  errorEl.hidden = !errorText;
  errorEl.textContent = errorText;
  info.hidden = false;

  let label = '未安装';
  let tone = '';
  if (downloading) { label = '下载中…'; tone = 'warn'; }
  else if (extracting) { label = '解压中…'; tone = 'warn'; }
  else if (configuring) { label = '配置中…'; tone = 'warn'; }
  else if (preparing) { label = '准备运行环境…'; tone = 'warn'; }
  else if (!installed) { label = install.error ? '安装失败' : '未安装'; tone = install.error ? 'warn' : ''; }
  else if (!running) { label = '已安装未启动'; tone = ''; }
  else if (login.loggedIn) { label = '已登录'; tone = 'good'; }
  else { label = login.phase ? '等待登录' : '运行中'; tone = 'warn'; }
  tag.textContent = label;
  tag.className = `tag${tone ? ` ${tone}` : ''}`;
  desc.textContent = !installed
    ? (isLinux
      ? '控制台会下载 Linux QQ 与 NapCat（约 204MB）、校验解压，自动检查并用 apt 安装 Xvfb 与 QQ 运行库（需要 root 或免密 sudo），然后写好在 127.0.0.1:3001 上的 OneBot 11 WebSocket 配置。'
      : '控制台会下载 NapCat 便携包（约 118MB）、校验后解压到数据目录，并写好在 127.0.0.1:3001 上的 OneBot 11 WebSocket 配置。')
    : !running
      ? 'NapCat 已装好，点「启动 NapCat」开始；启动后在本页扫码登录 QQ 小号。'
      : login.loggedIn
        ? 'NapCat 运行中，QQ 已登录；小鱼会自动接入 ws://127.0.0.1:3001，切换结果见下方。'
        : 'NapCat 正在运行，等待登录：在下方用手机 QQ 扫码，登录后会自动切到本机 OneBot WebSocket。';

  installBtn.hidden = installed || installing;
  installBtn.disabled = napcatBusy;
  installBtn.textContent = install.error
    ? (isLinux ? '重新下载并安装 QQ + NapCat' : '重新下载并安装 NapCat')
    : (isLinux ? '下载并安装 Linux QQ + NapCat（约 204MB）' : '下载并安装 NapCat（约 118MB）');
  startBtn.hidden = !installed || running;
  startBtn.disabled = napcatBusy;
  stopBtn.hidden = !running;
  stopBtn.disabled = napcatBusy;
  refreshBtn.hidden = !(running && !login.loggedIn);
  refreshBtn.disabled = napcatBusy;
  webuiLink.hidden = !running;
  webuiLink.href = napcat.webuiUrl || 'http://127.0.0.1:6099/webui';

  $('#napcatInstalledValue').textContent = installed ? `已安装（NapCat ${napcat.version || ''}）` : '未安装';
  $('#napcatProcessValue').textContent = running ? `运行中（PID ${napcat.pid ?? '—'}）` : '未运行';
  const who = login.info;
  $('#napcatLoginValue').textContent = login.loggedIn
    ? `${who?.nick || 'QQ'}${who?.uin ? `（${who.uin}）` : ''} 已登录${login.isOffline ? ' · 离线' : ''}`
    : (login.phase ? `未登录（${login.phase}）` : '未登录');
  const sw = napcat.autoSwitch || {};
  $('#napcatAutoSwitchValue').textContent = sw.attempted
    ? (sw.ok === true ? '已自动切到本机 OneBot' : sw.ok === false ? `失败：${sw.message || '未知原因'}` : (sw.message || '切换中…'))
    : '尚未触发';

  const qr = running && !login.loggedIn && login.qr ? login.qr : '';
  qrWrap.hidden = !qr;
  if (qr) {
    if (qr !== napcatQrShown) {
      qrBox.innerHTML = renderSVG(qr, { pixelSize: 6, whiteColor: '#ffffff', blackColor: '#1b2b52', border: 2 });
      napcatQrShown = qr;
    }
  } else if (napcatQrShown) {
    napcatQrShown = '';
    qrBox.innerHTML = '';
  }
}

async function refreshNapcat() {
  if (!state || document.hidden || napcatRefreshing) return;
  napcatRefreshing = true;
  try {
    const data = await api('/api/napcat/status');
    napcat = data;
    renderNapcat();
    if (data?.login?.loggedIn && state.adapter?.type !== 'onebot') {
      state = await api('/api/state');
      renderAll();
    }
  } catch {} finally {
    napcatRefreshing = false;
  }
}

function readFileAsDataUrl(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('读取图片失败'));
    reader.readAsDataURL(file);
  });
}

function syncCardArtDraft(force = false) {
  const ca = state?.cardArt || {};
  if (force || !cardArtDraft) {
    cardArtDraft = {
      mode: ca.mode === 'fixed' ? 'fixed' : 'random',
      selectedId: String(ca.selectedId || ''),
      disabledBuiltin: Array.isArray(ca.disabledBuiltin) ? [...ca.disabledBuiltin] : [],
    };
  }
  return cardArtDraft;
}

function cardArtName(ca, id) {
  const all = [...(ca?.builtin || []), ...(ca?.custom || [])];
  return all.find((art) => art.id === id)?.name || '';
}

function renderCardArt() {
  if (!state?.cardArt) return;
  const grid = $('#cardArtGrid');
  if (!grid) return;
  const ca = state.cardArt;
  const draft = syncCardArtDraft();
  const builtin = ca.builtin || [];
  const custom = ca.custom || [];
  const deleted = Array.isArray(ca.deletedBuiltin) ? ca.deletedBuiltin : [];
  const count = $('#cardArtCount');
  if (count) count.textContent = `内置 ${builtin.length} 张 · 自定义 ${custom.length} 张${deleted.length ? ` · 已删除 ${deleted.length} 张` : ''}`;
  const restoreBtn = $('#cardArtRestoreBtn');
  if (restoreBtn) {
    restoreBtn.hidden = deleted.length === 0;
    restoreBtn.textContent = `恢复已删除内置 (${deleted.length})`;
  }
  $$('input[name="cardArtMode"]').forEach((el) => { el.checked = el.value === draft.mode; });
  const items = [];
  for (const art of custom) {
    items.push(`<div class="card-art-item${draft.selectedId === art.id ? ' selected' : ''}">
      <button type="button" class="card-art-thumb" data-art-select="${html(art.id)}" title="${html(art.name)}"><img loading="lazy" src="${html(art.url)}" alt="${html(art.name)}"></button>
      <div class="card-art-meta"><span class="name" title="${html(art.name)}">${html(art.name)}</span><button type="button" data-art-remove="${html(art.id)}" data-art-kind="custom" title="删除这张自定义背景">删</button></div>
    </div>`);
  }
  for (const art of builtin) {
    const off = draft.disabledBuiltin.includes(art.name);
    items.push(`<div class="card-art-item${draft.selectedId === art.id ? ' selected' : ''}${off ? ' off' : ''}">
      <button type="button" class="card-art-thumb" data-art-select="${html(art.id)}" title="${html(art.name)}"><img loading="lazy" src="${html(art.url)}" alt="${html(art.name)}"></button>
      <div class="card-art-meta"><span class="name" title="${html(art.name)}">${html(art.name)}</span><label title="参与随机背景"><input type="checkbox" data-art-enabled="${html(art.name)}"${off ? '' : ' checked'}>随机</label><button type="button" data-art-remove="${html(art.id)}" data-art-kind="builtin" title="删除这张内置背景">删</button></div>
    </div>`);
  }
  grid.innerHTML = items.length ? items.join('') : '<div class="empty">还没有可用的背景图。</div>';
  const hint = $('#cardArtHint');
  if (hint) {
    if (draft.mode === 'fixed' && !draft.selectedId) hint.textContent = '固定模式：点一张图片设为背景。';
    else if (draft.mode === 'fixed') hint.textContent = `固定使用：${cardArtName(ca, draft.selectedId) || '已选图片'}`;
    else hint.textContent = '每次随机：从勾选了「随机」的背景里抽一张。';
  }
}

function renderAll() {
  if (!state) return;
  applyTheme(state.theme);
  renderChrome();
  renderStats();
  renderPlugins();
  renderSettings();
  renderCardArt();
  renderUpdate();
  renderQQForm();
  renderQQConnection();
  renderHealth();
  renderNapcat();
  const chatCard = $('#chatCard');
  chatCard.hidden = !(state.features?.mockChat && state.adapter.type === 'mock');
  $('#chatModeTag').textContent = state.adapter.type === 'mock' ? 'mock' : state.adapter.type;
}

function switchTab(tab) {
  if (!TAB_NAMES.includes(tab)) tab = 'home';
  activeTab = tab;
  $$('.tab').forEach((b) => b.classList.toggle('active', b.dataset.tab === tab));
  $$('.view').forEach((v) => v.classList.toggle('active', v.id === `view-${tab}`));
  const nextHash = `#${tab}`;
  if (window.location.hash !== nextHash) {
    try {
      window.history.replaceState(null, '', nextHash);
    } catch {
      window.location.hash = nextHash;
    }
  }
  if (tab === 'qq' && state) refreshNapcat();
  if (tab === 'plugins' && state) renderPlugins();
  if (tab === 'update' && state) refreshUpdatePanel();
  if (tab === 'logs' && state) {
    if (!logLoaded) fetchLogs({ reset: true });
    else if (!logPaused) fetchLogs();
  }
}

async function loadState() {
  try {
    const data = await api('/api/state');
    state = data;
    showApp();
  } catch (err) {
    if (!err.setupRequired && !/请先登录/.test(err.message)) showLogin();
    $('#loginError').textContent = '';
  }
}

function addBubble(kind, text) {
  const el = document.createElement('div');
  el.className = `bubble ${kind}`;
  el.textContent = text;
  const log = $('#chatLog');
  log.appendChild(el);
  log.scrollTop = log.scrollHeight;
}

async function sendMock(text) {
  const value = String(text || '').trim();
  if (!value) return;
  addBubble('user', value);
  try {
    const data = await api('/api/dev/mock-message', { method: 'POST', body: JSON.stringify({ text: value }) });
    const replies = data.replies || [];
    if (!replies.length) addBubble('bot', data.result?.denied ? '（被访问控制拦下了）' : '（没有匹配到指令）');
    for (const r of replies) {
      if (r.type === 'text') addBubble('bot', r.text);
      else if (r.type === 'image') addBubble('bot', `[图片] ${r.filename}（${r.bytes} 字节）`);
    }
  } catch (err) {
    addBubble('bot', `出错：${err.message}`);
  }
}

function bindEvents() {
  $('#loginForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    $('#loginError').textContent = '';
    const tokenInput = $('#tokenInput');
    const token = tokenInput.value;
    try {
      if (setupMode) {
        const confirmInput = $('#tokenConfirmInput');
        if (token.length < 8 || token.length > 256) {
          $('#loginError').textContent = '口令长度需为 8 到 256 个字符';
          return;
        }
        if (token !== confirmInput.value) {
          $('#loginError').textContent = '两次输入的口令不一致';
          return;
        }
        await api('/api/setup', { method: 'POST', body: JSON.stringify({ token }) });
        confirmInput.value = '';
      } else {
        await api('/api/login', { method: 'POST', body: JSON.stringify({ token }) });
      }
      tokenInput.value = '';
      await loadState();
    } catch (err) {
      $('#loginError').textContent = err.message;
    }
  });
  $('#logoutBtn').addEventListener('click', async () => {
    try { await api('/api/logout', { method: 'POST', body: '{}' }); } catch {}
    state = null;
    showLogin();
  });

  const downloadModal = $('#appDownloadModal');
  if (downloadModal) {
  if (!isConsoleApp) $('#downloadAppBtn').addEventListener('click', openAppDownload);
    $('#appDownloadClose').addEventListener('click', () => closeAppDownload());
    downloadModal.addEventListener('click', (event) => {
      if (event.target === downloadModal) closeAppDownload();
    });
    downloadModal.addEventListener('keydown', handleAppDownloadKeydown);
    $('#appAccessToggle').addEventListener('change', (event) => {
      void setConsoleAccess(Boolean(event.target.checked));
    });
    $('#appExternalQrBtn').addEventListener('click', applyExternalQr);
    $('#appExternalUrl').addEventListener('keydown', (event) => {
      if (event.key === 'Enter') {
        event.preventDefault();
        applyExternalQr();
      }
    });
    $('#appExternalUrl').addEventListener('input', (event) => {
      if (String(event.target.value || '').trim() === '') {
        try { localStorage.removeItem(EXTERNAL_CONSOLE_URL_KEY); } catch {}
        renderAppDownload();
      }
    });
  }

  $('#installBtn').addEventListener('click', async () => {
    if (!installPrompt) return;
    installPrompt.prompt();
    try {
      await installPrompt.userChoice;
    } catch {}
    installPrompt = null;
    $('#installBtn').hidden = true;
  });
  $('#tabs').addEventListener('click', (e) => {
    const btn = e.target.closest('[data-tab]');
    if (btn) switchTab(btn.dataset.tab);
  });
  $('#pluginGroups').addEventListener('change', async (e) => {
    const cb = e.target.closest('[data-plugin-toggle]');
    if (!cb) return;
    const id = cb.dataset.pluginToggle;
    cb.disabled = true;
    try {
      const res = await api(`/api/plugins/${encodeURIComponent(id)}/toggle`, { method: 'POST', body: JSON.stringify({ enabled: cb.checked }) });
      state.plugins = state.plugins.map((p) => (p.id === id ? res.plugin : p));
      state = await api('/api/state');
      if (market) {
        const fresh = state.plugins.find((p) => p.id === id);
        if (fresh) {
          for (const item of market.plugins || []) {
            if (item.id !== id) continue;
            item.enabled = fresh.enabled;
            item.loaded = fresh.loaded;
            item.error = fresh.error || null;
          }
        }
      }
      renderAll();
      toast(`${id} 已${res.plugin.enabled ? '启用' : '停用'}`);
    } catch (err) {
      cb.checked = !cb.checked;
      toast(`操作失败：${err.message}`);
    } finally {
      cb.disabled = false;
    }
  });
  const marketModal = $('#marketModal');
  if (marketModal) {
    $('#marketModalClose').addEventListener('click', () => closeMarketModal(false));
    $('#marketModalCancel').addEventListener('click', () => closeMarketModal(false));
    $('#marketModalConfirm').addEventListener('click', () => closeMarketModal(true));
    marketModal.addEventListener('click', (event) => {
      if (event.target === marketModal) closeMarketModal(false);
    });
    marketModal.addEventListener('keydown', (event) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        closeMarketModal(false);
      }
    });
  }
  $('#marketChips')?.addEventListener('click', (e) => {
    const chip = e.target.closest('[data-market-cat]');
    if (!chip) return;
    marketCategory = chip.dataset.marketCat;
    renderMarketContent();
  });
  $('#marketTierChips')?.addEventListener('click', (e) => {
    const chip = e.target.closest('[data-market-tier]');
    if (!chip) return;
    marketTier = chip.dataset.marketTier;
    renderMarketContent();
  });
  $('#marketRefreshBtn')?.addEventListener('click', async (e) => {
    const btn = e.currentTarget;
    btn.disabled = true;
    try {
      await loadMarket(true);
      toast(marketError ? `市场加载失败：${marketError}` : '插件市场已刷新');
    } finally {
      btn.disabled = false;
    }
  });
  $('#pluginGroups').addEventListener('click', async (e) => {
    const btn = e.target.closest('[data-market-install],[data-market-update],[data-market-uninstall]');
    if (!btn) return;
    btn.disabled = true;
    try {
      if (btn.dataset.marketInstall) {
        const name = btn.dataset.marketInstall;
        const prep = await api('/api/market/install', { method: 'POST', body: JSON.stringify({ name }) });
        if (!prep.needsConfirm) {
          await reloadAfterMarketChange();
          return;
        }
        const ok = await openMarketModal({
          title: `安装 ${prep.plan.title}`,
          body: renderMarketModalPlan(prep.plan),
          confirmText: '安装并启用',
        });
        if (!ok) return;
        const res = await api('/api/market/install', { method: 'POST', body: JSON.stringify({ name, confirm: true }) });
        await reloadAfterMarketChange();
        toast(`已安装 ${res.plugin?.name || name}`);
      } else if (btn.dataset.marketUpdate) {
        const id = btn.dataset.marketUpdate;
        const item = (market?.plugins || []).find((p) => p.id === id);
        const ok = await openMarketModal({
          title: `更新 ${item?.name || id}`,
          body: `<p>将从 v${html(item?.version || '?')} 更新到 v${html(item?.latestVersion || '?')}。</p><p class="muted">会先卸载旧版本再装入新版本，插件配置上的改动不会丢；如果更新失败会自动恢复旧版本。</p>`,
          confirmText: '更新',
        });
        if (!ok) return;
        await api('/api/market/update', { method: 'POST', body: JSON.stringify({ id }) });
        await reloadAfterMarketChange();
        toast(`${item?.name || id} 已更新`);
      } else if (btn.dataset.marketUninstall) {
        const id = btn.dataset.marketUninstall;
        const item = (market?.plugins || []).find((p) => p.id === id);
        const ok = await openMarketModal({
          title: `卸载 ${item?.name || id}`,
          body: `<p>确定从本机卸载「${html(item?.name || id)}」吗？</p><p class="muted">插件文件会被删掉，但它写在数据目录里的配置和数据会保留。</p>`,
          confirmText: '卸载',
          danger: true,
        });
        if (!ok) return;
        await api('/api/market/uninstall', { method: 'POST', body: JSON.stringify({ id }) });
        await reloadAfterMarketChange();
        toast(`${item?.name || id} 已卸载`);
      }
    } catch (err) {
      toast(`操作失败：${err.message}`);
    } finally {
      btn.disabled = false;
    }
  });
  $('#cardArtGrid').addEventListener('click', async (e) => {
    const removeBtn = e.target.closest('[data-art-remove]');
    if (removeBtn) {
      const isBuiltin = removeBtn.dataset.artKind === 'builtin';
      const prompt = isBuiltin
        ? '删除这张内置背景吗？删除后不再出现在背景列表和随机池里，之后可以用「恢复已删除内置」找回。'
        : '删除这张自定义背景吗？此操作不能恢复。';
      if (!window.confirm(prompt)) return;
      removeBtn.disabled = true;
      try {
        const data = await api('/api/card-art/remove', { method: 'POST', body: JSON.stringify({ id: removeBtn.dataset.artRemove }) });
        state.cardArt = data.cardArt;
        cardArtDraft = null;
        renderCardArt();
        toast(isBuiltin ? '已删除内置背景' : '已删除自定义背景');
      } catch (err) {
        removeBtn.disabled = false;
        toast(`删除失败：${err.message}`);
      }
      return;
    }
    const selectBtn = e.target.closest('[data-art-select]');
    if (selectBtn) {
      const draft = syncCardArtDraft();
      const artId = selectBtn.dataset.artSelect;
      const builtin = (state.cardArt?.builtin || []).find((art) => art.id === artId);
      if (builtin) draft.disabledBuiltin = draft.disabledBuiltin.filter((name) => name !== builtin.name);
      draft.selectedId = artId;
      draft.mode = 'fixed';
      renderCardArt();
    }
  });
  $('#cardArtGrid').addEventListener('change', (e) => {
    const cb = e.target.closest('[data-art-enabled]');
    if (!cb) return;
    const draft = syncCardArtDraft();
    const name = cb.dataset.artEnabled;
    if (cb.checked) {
      draft.disabledBuiltin = draft.disabledBuiltin.filter((item) => item !== name);
    } else {
      draft.disabledBuiltin = [...new Set([...draft.disabledBuiltin, name])];
      const selected = (state.cardArt?.builtin || []).find((art) => art.id === draft.selectedId);
      if (selected?.name === name) {
        draft.selectedId = '';
        if (draft.mode === 'fixed') draft.mode = 'random';
      }
    }
    renderCardArt();
  });
  $$('input[name="cardArtMode"]').forEach((el) => {
    el.addEventListener('change', () => {
      if (!el.checked) return;
      const draft = syncCardArtDraft();
      draft.mode = el.value === 'fixed' ? 'fixed' : 'random';
      renderCardArt();
    });
  });
  $('#cardArtUpload').addEventListener('change', async (e) => {
    const input = e.target;
    const file = input.files?.[0];
    if (!file) return;
    if (cardArtUploading) return;
    if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) {
      toast('只支持 jpg / png / webp 图片');
      input.value = '';
      return;
    }
    if (file.size > (state.cardArt?.maxUploadBytes || 8 * 1024 * 1024)) {
      toast('图片太大了，最大 8MB');
      input.value = '';
      return;
    }
    cardArtUploading = true;
    const hint = $('#cardArtHint');
    if (hint) hint.textContent = '正在上传背景…';
    try {
      const dataUrl = await readFileAsDataUrl(file);
      const data = await api('/api/card-art/upload', { method: 'POST', body: JSON.stringify({ name: file.name, dataUrl }) });
      state.cardArt = data.cardArt;
      cardArtDraft = null;
      syncCardArtDraft(true);
      if (data.uploaded?.id) {
        cardArtDraft.selectedId = data.uploaded.id;
        cardArtDraft.mode = 'fixed';
      }
      renderCardArt();
      toast('已上传，点「保存背景设置」后生效～');
    } catch (err) {
      toast(`上传失败：${err.message}`);
    } finally {
      cardArtUploading = false;
      input.value = '';
      renderCardArt();
    }
  });
  $('#cardArtSaveBtn').addEventListener('click', async () => {
    const draft = syncCardArtDraft();
    try {
      const data = await api('/api/card-art/config', { method: 'POST', body: JSON.stringify(draft) });
      state.cardArt = data.cardArt;
      cardArtDraft = null;
      renderCardArt();
      toast('背景设置已保存');
    } catch (err) {
      toast(`保存失败：${err.message}`);
    }
  });
  $('#cardArtRestoreBtn').addEventListener('click', async () => {
    const restoreBtn = $('#cardArtRestoreBtn');
    const deleted = state.cardArt?.deletedBuiltin?.length || 0;
    if (!deleted) return;
    if (!window.confirm(`恢复已删除的 ${deleted} 张内置背景吗？`)) return;
    restoreBtn.disabled = true;
    try {
      const data = await api('/api/card-art/restore', { method: 'POST', body: JSON.stringify({}) });
      state.cardArt = data.cardArt;
      cardArtDraft = null;
      renderCardArt();
      toast(`已恢复 ${Array.isArray(data.restored) ? data.restored.length : deleted} 张内置背景`);
    } catch (err) {
      toast(`恢复失败：${err.message}`);
    } finally {
      restoreBtn.disabled = false;
    }
  });
  $('#chatForm').addEventListener('submit', (e) => {
    e.preventDefault();
    const input = $('#chatInput');
    const v = input.value;
    input.value = '';
    sendMock(v);
  });
  $('#quickChips').addEventListener('click', (e) => {
    const b = e.target.closest('[data-send]');
    if (b) sendMock(b.dataset.send);
  });
  for (const el of $$('#settingsForm input')) {
    el.addEventListener('input', () => {
      const f = $('#settingsForm');
      $('#radiusLabel').textContent = `${f.radius.value}px`;
      const preview = {
        ...state.theme,
        accent: f.accent.value, accentSoft: mixHex(f.accent.value, '#ffffff', 0.86),
        background: f.background.value, surface: f.surface.value, text: f.text.value, radius: Number(f.radius.value),
      };
      applyTheme(preview);
    });
  }
  $('#settingsForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    const f = e.target;
    try {
      const payload = {
        brand: { name: f.brandName.value, englishName: f.brandEnglish.value, tagline: f.tagline.value, footer: f.footer.value },
        theme: {
          accent: f.accent.value, accentSoft: mixHex(f.accent.value, '#ffffff', 0.86), background: f.background.value,
          surface: f.surface.value, text: f.text.value, radius: Number(f.radius.value),
        },
        command: { prefixes: f.prefixes.value.split(',').map((x) => x.trim()).filter(Boolean) },
      };
      state = await api('/api/settings', { method: 'POST', body: JSON.stringify(payload) });
      renderAll();
      toast('自定义已保存');
    } catch (err) {
      toast(`保存失败：${err.message}`);
    }
  });
  $('#resetThemeBtn').addEventListener('click', () => {
    applyTheme(DEFAULT_THEME);
    const f = $('#settingsForm');
    Object.assign(f, {});
  });
  $('#tokenForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    const f = e.target;
    const newToken = f.newToken.value;
    if (newToken !== f.confirmToken.value) {
      toast('两次输入的新口令不一致');
      return;
    }
    try {
      await api('/api/admin-token', {
        method: 'POST',
        body: JSON.stringify({ currentToken: f.currentToken.value, newToken }),
      });
      f.reset();
      state = await api('/api/state');
      renderSettings();
      toast('管理员口令已修改，其他会话已失效');
    } catch (err) {
      toast(`修改失败：${err.message}`);
    }
  });
  $('#checkUpdateBtn').addEventListener('click', async () => {
    if (updateChecking) return;
    updateChecking = true;
    updateChecked = null;
    setUpdateNotice('检查中…');
    renderUpdate();
    try {
      const res = await api('/api/update');
      if (!res.configured) setUpdateNotice('还没有配置更新清单地址');
      else if (res.error) setUpdateNotice(`检查失败：${res.error}`, 'text-bad');
      else if (res.available) {
        updateChecked = { available: true, latestVersion: res.latestVersion };
        const notes = res.notes ? `：${res.notes}` : '';
        const tip = state.update?.supervised ? '点「一键更新」开始。' : '当前不是看护进程托管，请用命令行更新并重启。';
        setUpdateNotice(`发现新版本 v${res.latestVersion}${notes}。${tip}`);
      } else setUpdateNotice(`已经是最新版本（v${state.version}）`);
    } catch (err) {
      setUpdateNotice(`检查失败：${err.message}`, 'text-bad');
    } finally {
      updateChecking = false;
      renderUpdate();
    }
  });
  $('#applyUpdateBtn').addEventListener('click', async () => {
    if (updateStarting || !updateChecked?.available) return;
    if (!confirm(`确认更新到 v${updateChecked.latestVersion}？更新时服务会重启，页面稍后自动刷新。`)) return;
    updateStarting = true;
    setUpdateNotice('正在提交更新任务…');
    renderUpdate();
    try {
      const data = await api('/api/update/apply', { method: 'POST', body: '{}' });
      state.update = { ...(state.update || {}), ...data };
      updatePollFails = 0;
      toast('已开始更新');
      renderUpdate();
      ensureUpdatePolling();
    } catch (err) {
      setUpdateNotice(`更新失败：${err.message}`, 'text-bad');
    } finally {
      updateStarting = false;
      renderUpdate();
    }
  });
  $('#rollbackUpdateBtn').addEventListener('click', async () => {
    if (updateStarting || !state.update?.previousVersion) return;
    if (!confirm(`确认回滚到 v${state.update.previousVersion}？当前版本会保留在 releases 里。`)) return;
    updateStarting = true;
    setUpdateNotice('正在提交回滚任务…');
    renderUpdate();
    try {
      const data = await api('/api/update/rollback', { method: 'POST', body: '{}' });
      state.update = { ...(state.update || {}), ...data };
      updatePollFails = 0;
      toast('已开始回滚');
      renderUpdate();
      ensureUpdatePolling();
    } catch (err) {
      setUpdateNotice(`回滚失败：${err.message}`, 'text-bad');
    } finally {
      updateStarting = false;
      renderUpdate();
    }
  });

  $('#qqPicker').addEventListener('click', (e) => {
    const btn = e.target.closest('[data-qq-mode]');
    if (btn) chooseQQMode(btn.dataset.qqMode);
  });

  $('#qqForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    const f = e.target;
    const mode = qqPick;
    const wsUrl = f.wsUrl.value.trim();
    const accessToken = f.accessToken.value.trim();
    const appId = f.appId.value.trim();
    const appSecret = f.appSecret.value.trim();
    if (mode === 'onebot' && !wsUrl) {
      $('#qqHint').textContent = '接入 QQ 需要先填 WebSocket 地址';
      return;
    }
    if (mode === 'official') {
      if (!appId) {
        $('#qqHint').textContent = '官方机器人需要先填 AppID';
        return;
      }
      const savedAppId = state.adapter?.appId || '';
      if (!appSecret && (!state.adapter?.hasAppSecret || appId !== savedAppId)) {
        $('#qqHint').textContent = appId !== savedAppId
          ? '换了 AppID 要重新填 AppSecret'
          : '官方机器人需要先填 AppSecret';
        return;
      }
    }
    if (accessToken && f.clearAccessToken.checked) {
      $('#qqHint').textContent = '不能同时填写新 token 和勾选清除';
      return;
    }
    const payload = {
      mode,
      wsUrl,
      accessToken,
      clearAccessToken: f.clearAccessToken.checked,
      access: {
        allowedUsers: f.allowedUsers.value,
        allowedGroups: f.allowedGroups.value,
        ownerUsers: f.ownerUsers.value,
        allowPrivate: f.allowPrivate.checked,
        allowAll: f.allowAll.checked,
      },
    };
    if (mode === 'official') {
      payload.appId = appId;
      payload.appSecret = appSecret;
    }
    const btn = $('#qqSaveBtn');
    btn.disabled = true;
    $('#qqHint').textContent = '保存中…';
    try {
      state = await api('/api/adapter/config', { method: 'POST', body: JSON.stringify(payload) });
      renderAll();
      $('#qqHint').textContent = state.adapter.type === 'onebot'
        ? '已保存并应用，正在连接 QQ…'
        : state.adapter.type === 'official'
          ? '已保存并应用，官方机器人正在启动连接…'
          : '已保存并应用，当前是演练模式';
      toast('QQ 接入配置已保存');
    } catch (err) {
      $('#qqHint').textContent = `保存失败：${err.message}`;
      toast(`保存失败：${err.message}`);
    } finally {
      btn.disabled = false;
    }
  });

  $('#qqTestBtn').addEventListener('click', async () => {
    const f = $('#qqForm');
    const wsUrl = f.wsUrl.value.trim();
    const accessToken = f.accessToken.value.trim();
    const hint = $('#qqHint');
    const mode = qqPick;
    if (mode === 'official') {
      hint.textContent = '官方机器人使用 AppID / AppSecret 直连，无需测试 WebSocket 地址';
      return;
    }
    if (!wsUrl) {
      hint.textContent = '先填 NapCat 的 WebSocket 地址再测试';
      return;
    }
    if (accessToken && f.clearAccessToken.checked) {
      hint.textContent = '不能同时填写新 token 和勾选清除';
      return;
    }
    const btn = $('#qqTestBtn');
    btn.disabled = true;
    hint.textContent = '测试连接中…（最长 5 秒）';
    try {
      const res = await api('/api/adapter/test', {
        method: 'POST',
        body: JSON.stringify({ mode: 'onebot', wsUrl, accessToken, clearAccessToken: f.clearAccessToken.checked }),
      });
      const t = res.tested || {};
      hint.textContent = t.ok ? `连接成功（握手 ${t.latencyMs} ms）` : `连接失败：${t.error || '未知原因'}`;
    } catch (err) {
      hint.textContent = `测试失败：${err.message}`;
    } finally {
      btn.disabled = false;
    }
  });

  const napcatAction = async (path, okText, failText) => {
    if (napcatBusy) return;
    napcatBusy = true;
    renderNapcat();
    try {
      const data = await api(path, { method: 'POST', body: '{}' });
      napcat = data;
      if (okText) toast(okText);
    } catch (err) {
      toast(`${failText}：${err.message}`);
      await refreshNapcat();
    } finally {
      napcatBusy = false;
      renderNapcat();
    }
  };
  $('#napcatInstallBtn').addEventListener('click', () => napcatAction('/api/napcat/install', '已开始下载 QQ 接入组件，完成后点「启动 NapCat」', '安装失败'));
  $('#napcatStartBtn').addEventListener('click', () => napcatAction('/api/napcat/start', 'NapCat 已启动，请看二维码登录', '启动失败'));
  $('#napcatStopBtn').addEventListener('click', () => napcatAction('/api/napcat/stop', 'NapCat 已停止', '停止失败'));
  $('#napcatRefreshQrBtn').addEventListener('click', () => napcatAction('/api/napcat/refresh-qr', '', '刷新二维码失败'));
}

async function refreshLive() {
  if (!state || document.hidden) return;
  try {
    const data = await api('/api/state');
    state = data;
    renderChrome();
    renderStats();
    renderQQConnection();
    renderHealth();
    renderPlugins();
  } catch {}
}

function fmtLogTime(iso) {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '--:--:--';
  const pad = (n) => String(n).padStart(2, '0');
  return `${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
}

function fmtLogText(message) {
  return String(message ?? '').replace(/^\[(?:message|napcat|plugin:[^\]]+)\]\s*/, '');
}

function renderLogs() {
  const list = $('#logList');
  if (!list) return;
  const stick = list.scrollTop + list.clientHeight >= list.scrollHeight - 48;
  const visible = logEntries.filter((entry) => logSource === 'all' || (entry.source || 'bot') === logSource);
  if (!visible.length) {
    const emptyText = logEntries.length ? '这个来源还没有日志。' : '还没有日志。';
    list.innerHTML = `<div class="log-empty"><img src="/console/icons/fanfan/cat-sleep.svg" alt="" width="46" height="46"><span>${emptyText}</span></div>`;
  } else {
    list.innerHTML = visible.map((entry) => {
      const source = LOG_SOURCE_META[entry.source] ? entry.source : 'bot';
      const level = LOG_LEVEL_META[entry.level] ? entry.level : 'info';
      const sourceMeta = LOG_SOURCE_META[source];
      const levelMeta = LOG_LEVEL_META[level];
      return `<div class="log-line ${level}" data-source="${source}">`
        + '<div class="log-line-head">'
        + `<span class="log-badge src-${source}"><img src="${sourceMeta.icon}" alt="" width="14" height="14">${sourceMeta.label}</span>`
        + `<span class="log-level"><img src="${levelMeta.icon}" alt="" width="13" height="13">${levelMeta.label}</span>`
        + `<span class="log-time">${html(fmtLogTime(entry.time))}</span>`
        + '</div>'
        + `<div class="log-text">${html(fmtLogText(entry.message))}</div>`
        + '</div>';
    }).join('');
  }
  if (stick) list.scrollTop = list.scrollHeight;
  const meta = $('#logMeta');
  if (meta) {
    const levelText = logLevel === 'debug' ? '全部' : `${logLevel} 及以上`;
    const sourceText = logSource === 'all' ? '全部来源' : LOG_SOURCE_META[logSource].label;
    meta.textContent = `显示 ${visible.length} 条 · 来源：${sourceText} · 级别：${levelText} · 内存保留 500 条，文件最多 7 天${logPaused ? ' · 已暂停' : ''}`;
  }
}

async function fetchLogs({ reset = false } = {}) {
  if (!state || logLoading) return;
  logLoading = true;
  try {
    if (reset) {
      logEntries = [];
      logSince = 0;
    }
    const params = new URLSearchParams();
    params.set('since', String(logSince));
    params.set('level', logLevel);
    if (logSource !== 'all') params.set('source', logSource);
    params.set('limit', reset ? '500' : '200');
    const data = await api(`/api/logs?${params.toString()}`);
    const incoming = Array.isArray(data.entries) ? data.entries : [];
    if (reset) logEntries = incoming;
    else if (incoming.length) logEntries = logEntries.concat(incoming).slice(-500);
    if (Number.isFinite(Number(data.lastSeq))) logSince = Math.max(logSince, Number(data.lastSeq));
    if (reset) logLoaded = true;
    renderLogs();
  } catch (err) {
    const meta = $('#logMeta');
    if (meta) meta.textContent = `日志加载失败：${err.message}`;
  } finally {
    logLoading = false;
  }
}

function bindLogEvents() {
  const levelSelect = $('#logLevel');
  if (!levelSelect) return;
  for (const button of document.querySelectorAll('#logSources .log-source')) {
    button.addEventListener('click', () => {
      const next = button.dataset.logSource || 'all';
      if (next === logSource) return;
      logSource = next;
      for (const item of document.querySelectorAll('#logSources .log-source')) {
        const active = item === button;
        item.classList.toggle('is-active', active);
        item.setAttribute('aria-selected', active ? 'true' : 'false');
      }
      fetchLogs({ reset: true });
    });
  }
  levelSelect.addEventListener('change', () => {
    logLevel = levelSelect.value;
    fetchLogs({ reset: true });
  });
  $('#logPauseBtn').addEventListener('click', () => {
    logPaused = !logPaused;
    $('#logPauseLabel').textContent = logPaused ? '继续' : '暂停';
    if (!logPaused) fetchLogs();
    renderLogs();
  });
  $('#logRefreshBtn').addEventListener('click', () => fetchLogs({ reset: true }));
  $('#logClearBtn').addEventListener('click', () => {
    logEntries = [];
    renderLogs();
  });
}

function mixHex(a, b, ratio) {
  const pa = hexToRgb(a), pb = hexToRgb(b);
  if (!pa || !pb) return a;
  const c = pa.map((v, i) => Math.round(v * (1 - ratio) + pb[i] * ratio));
  return '#' + c.map((v) => v.toString(16).padStart(2, '0')).join('');
}
function hexToRgb(h) {
  const m = /^#([0-9a-f]{6})$/i.exec(String(h));
  if (!m) return null;
  return [0, 2, 4].map((i) => parseInt(m[1].slice(i, i + 2), 16));
}

window.addEventListener('hashchange', () => {
  if (!state) return;
  const next = tabFromHash();
  if (next && next !== activeTab) switchTab(next);
});

bindLogEvents();
bindEvents();
setInterval(refreshLive, 5000);
setInterval(() => {
  if (state && !document.hidden && activeTab === 'qq') refreshNapcat();
}, 2000);
setInterval(() => {
  if (state && !document.hidden && activeTab === 'logs' && !logPaused) fetchLogs();
}, 2000);
loadState();
