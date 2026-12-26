const $ = (sel, root = document) => root.querySelector(sel);
const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];

const html = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

let state = null;
let activeTab = 'home';
let toastTimer = null;
let installPrompt = null;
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
    showLogin();
    throw new Error(data?.error || '请先登录');
  }
  if (!res.ok || data?.ok === false) throw new Error(data?.error || `请求失败 HTTP ${res.status}`);
  return data;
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
  state = null;
  $('#appView').hidden = true;
  $('#loginView').hidden = false;
  $('#tokenInput').focus();
}

function showApp() {
  $('#loginView').hidden = true;
  $('#appView').hidden = false;
  renderChrome();
  renderAll();
  switchTab(activeTab);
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
  const cs = state.connection?.state;
  const suffix = cs === 'connected' ? '已连接'
    : cs === 'connecting' ? '连接中'
      : cs === 'reconnecting' ? '重连中'
        : cs === 'stopped' ? '已停止' : '未连接';
  return `onebot · ${suffix}`;
}

function renderStats() {
  const s = state.stats;
  const cards = [
    [s.pluginsEnabled + '/' + s.pluginsTotal, '已启用插件'],
    [s.commands, '可用指令'],
    [s.pages, '插件页面'],
    [s.jobs, '定时任务'],
  ];
  $('#statCards').innerHTML = cards.map(([num, label]) => `<div class="stat"><div class="num">${html(num)}</div><div class="label">${html(label)}</div></div>`).join('');
}

function renderPlugins() {
  const plugins = state.plugins || [];
  if (!plugins.length) {
    $('#pluginsList').innerHTML = '<div class="empty">还没有发现插件。</div>';
    return;
  }
  $('#pluginsList').innerHTML = plugins.map((p) => {
    const perms = (p.permissions || []).map((x) => `<span class="perm">${html(x)}</span>`).join('');
    const pages = (p.pages || []).map((pg) => `<a href="${html(pg.url || `/p/${encodeURIComponent(p.id)}/${encodeURIComponent(pg.slug)}`)}" target="_blank" rel="noopener">${html(pg.title)} ↗</a>`).join('');
    return `<article class="plugin-card">
      <div class="plugin-top">
        <div><div class="plugin-title">${html(p.name)}</div><div class="plugin-id">${html(p.id)} · v${html(p.version)}${p.author ? ` · ${html(p.author)}` : ''}</div></div>
        <span class="tag">${p.enabled ? '已启用' : '已停用'}</span>
      </div>
      <p class="plugin-desc">${html(p.description || '暂无描述')}</p>
      <div class="plugin-meta">${perms}${p.error ? `<span class="perm" style="color:#c23">加载错误：${html(p.error)}</span>` : ''}</div>
      <div class="plugin-actions">
        <label class="switch"><input type="checkbox" data-plugin-toggle="${html(p.id)}" ${p.enabled ? 'checked' : ''}><span class="track"></span>${p.enabled ? '已启用' : '已停用'}</label>
        <div class="page-links">${pages}</div>
      </div>
    </article>`;
  }).join('');
}

function renderPages() {
  const pages = state.pages || [];
  if (!pages.length) {
    $('#pagesList').innerHTML = '<div class="empty">还没有插件注册页面。启用带有页面能力的插件后会出现在这里。</div>';
    return;
  }
  $('#pagesList').innerHTML = pages.map((pg) => `<div class="page-card"><div><b>${html(pg.title)}</b><small>${html(pg.pluginId)} · ${html(pg.nav)}</small></div><a class="button-link" href="${html(pg.url)}" target="_blank" rel="noopener">打开 ↗</a></div>`).join('');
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
    generated: '首次启动已生成随机口令；可以在这里改成自己的口令，写入数据目录的 admin-token。',
    explicit: '当前口令由启动参数指定；在这里修改后会写入数据目录的 admin-token。',
    config: '当前口令来自配置文件；建议在这里改成自己的口令，写入数据目录的 admin-token。',
  };
  $('#tokenHint').textContent = hints[source] || hints.config;
}

function renderUpdate() {
  $('#updateCurrent').textContent = `当前版本 v${state.version}`;
  $('#updateManifest').textContent = state.update.manifestUrl ? `更新清单：${state.update.manifestUrl}` : '未配置更新清单（config.update.manifestUrl 或 XIAOYU_BOT_UPDATE_URL）';
  $('#updateResult').textContent = '';
  $('#updateResult').className = 'muted';
}

function fmtTime(iso) {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  const pad = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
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
    unknown: ['未知', 'warn'],
  };
  const [label, tone] = labels[cState] || [cState, ''];
  const tag = $('#qqStateTag');
  tag.textContent = label;
  tag.className = `tag${tone ? ` ${tone}` : ''}`;
  $('#qqModeDesc').textContent = type === 'mock'
    ? '演练模式：消息只在本地模拟，不会连接真实 QQ。'
    : `接入 QQ：OneBot 11，当前${label}${cState === 'reconnecting' && conn.reconnectAttempts ? `（第 ${conn.reconnectAttempts} 次重连）` : ''}。`;
  $('#qqModeValue').textContent = type === 'mock' ? '演练模式（mock）' : '接入 QQ（onebot）';
  $('#qqWsValue').textContent = state.adapter?.wsUrl || '—';
  $('#qqTokenValue').textContent = state.adapter?.hasAccessToken ? '已保存（留空保持不变）' : '未设置';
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
}

function renderQQForm() {
  if (!state) return;
  const f = $('#qqForm');
  if (!f) return;
  const type = state.adapter?.type === 'onebot' ? 'onebot' : 'mock';
  for (const radio of $$('input[name="mode"]', f)) radio.checked = radio.value === type;
  f.wsUrl.value = state.adapter?.wsUrl || '';
  f.accessToken.value = '';
  f.clearAccessToken.checked = false;
  f.allowedUsers.value = (state.access?.allowedUsers || []).join('\n');
  f.allowedGroups.value = (state.access?.allowedGroups || []).join('\n');
  f.allowPrivate.checked = state.access?.allowPrivate !== false;
  f.allowAll.checked = Boolean(state.access?.allowAll);
  $('#qqHint').textContent = '';
}

function renderAll() {
  if (!state) return;
  applyTheme(state.theme);
  renderChrome();
  renderStats();
  renderPlugins();
  renderPages();
  renderSettings();
  renderUpdate();
  renderQQForm();
  renderQQConnection();
  const chatCard = $('#chatCard');
  chatCard.hidden = !(state.features?.mockChat && state.adapter.type === 'mock');
  $('#chatModeTag').textContent = state.adapter.type === 'mock' ? 'mock' : state.adapter.type;
}

function switchTab(tab) {
  activeTab = tab;
  $$('.tab').forEach((b) => b.classList.toggle('active', b.dataset.tab === tab));
  $$('.view').forEach((v) => v.classList.toggle('active', v.id === `view-${tab}`));
}

async function loadState() {
  try {
    const data = await api('/api/state');
    state = data;
    showApp();
  } catch (err) {
    if (!/请先登录/.test(err.message)) showLogin();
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
    try {
      await api('/api/login', { method: 'POST', body: JSON.stringify({ token: $('#tokenInput').value }) });
      $('#tokenInput').value = '';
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
  $('#pluginsList').addEventListener('change', async (e) => {
    const cb = e.target.closest('[data-plugin-toggle]');
    if (!cb) return;
    const id = cb.dataset.pluginToggle;
    cb.disabled = true;
    try {
      const res = await api(`/api/plugins/${encodeURIComponent(id)}/toggle`, { method: 'POST', body: JSON.stringify({ enabled: cb.checked }) });
      state.plugins = state.plugins.map((p) => (p.id === id ? res.plugin : p));
      state = await api('/api/state');
      renderAll();
      toast(`${id} 已${res.plugin.enabled ? '启用' : '停用'}`);
    } catch (err) {
      cb.checked = !cb.checked;
      toast(`操作失败：${err.message}`);
    } finally {
      cb.disabled = false;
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
    const el = $('#updateResult');
    el.textContent = '检查中…';
    el.className = 'muted';
    try {
      const res = await api('/api/update');
      if (!res.configured) el.textContent = '还没有配置更新清单地址';
      else if (res.error) el.textContent = `检查失败：${res.error}`;
      else if (res.available) el.textContent = `发现新版本 v${res.latestVersion}${res.notes ? `：${res.notes}` : ''}`;
      else el.textContent = '已经是最新版本';
    } catch (err) {
      el.textContent = `检查失败：${err.message}`;
    }
  });

  $('#qqForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    const f = e.target;
    const mode = $('input[name="mode"]:checked', f)?.value || 'mock';
    const wsUrl = f.wsUrl.value.trim();
    const accessToken = f.accessToken.value.trim();
    if (mode === 'onebot' && !wsUrl) {
      $('#qqHint').textContent = '接入 QQ 需要先填 WebSocket 地址';
      return;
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
        allowPrivate: f.allowPrivate.checked,
        allowAll: f.allowAll.checked,
      },
    };
    const btn = $('#qqSaveBtn');
    btn.disabled = true;
    $('#qqHint').textContent = '保存中…';
    try {
      state = await api('/api/adapter/config', { method: 'POST', body: JSON.stringify(payload) });
      renderAll();
      $('#qqHint').textContent = state.adapter.type === 'onebot' ? '已保存并应用，正在连接 QQ…' : '已保存并应用，当前是演练模式';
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
}

async function refreshLive() {
  if (!state || document.hidden) return;
  try {
    const data = await api('/api/state');
    state = data;
    renderChrome();
    renderStats();
    renderQQConnection();
  } catch {}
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

bindEvents();
setInterval(refreshLive, 5000);
loadState();
