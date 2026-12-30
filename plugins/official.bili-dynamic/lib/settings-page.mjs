export function settingsPageHtml() {
  return `<!DOCTYPE html>
<html lang="zh-CN">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>B 站动态推送 · 小鱼机器人</title>
<style>
body{margin:0;background:var(--yc-bg);color:var(--yc-text);font-family:var(--yc-font)}
header{padding:18px 22px 6px}
header h1{margin:0;font-size:22px}
header p{margin:6px 0 0;font-size:13px;color:var(--yc-muted)}
main{max-width:920px;padding:12px 22px 40px}
.card{border:1px solid color-mix(in srgb,var(--yc-text) 14%,transparent);border-radius:16px;background:color-mix(in srgb,var(--yc-surface,#fff) 88%,transparent);padding:18px 20px;margin-top:14px}
.hint{font-size:13px;line-height:1.7;color:var(--yc-muted)}
.section-title{font-size:16px;font-weight:600;margin:0 0 4px}
.row{display:flex;gap:10px;align-items:center;flex-wrap:wrap}
.btn{border:1px solid color-mix(in srgb,var(--yc-text) 20%,transparent);background:transparent;color:var(--yc-text);border-radius:10px;padding:8px 14px;font:inherit;font-size:13px;cursor:pointer}
.btn.primary{background:var(--yc-accent);border-color:transparent;color:#fff}
.btn:active{opacity:.75}
textarea,input[type=text]{width:100%;box-sizing:border-box;background:var(--yc-bg);color:var(--yc-text);border:1px solid color-mix(in srgb,var(--yc-text) 18%,transparent);border-radius:10px;padding:9px 11px;font:inherit;font-size:13px}
textarea{min-height:84px;resize:vertical}
.game{border-left:4px solid var(--yc-accent)}
.game-head{display:flex;justify-content:space-between;align-items:center;gap:10px}
.game-head b{font-size:16px}
.switch{font-size:13px;display:flex;align-items:center;gap:6px;white-space:nowrap}
.status{font-size:12px;color:var(--yc-muted);margin-top:10px;line-height:1.6;word-break:break-all}
.badge{display:inline-block;border-radius:999px;padding:2px 9px;font-size:12px;margin-left:8px;vertical-align:1px}
.badge.ok{background:color-mix(in srgb,var(--yc-accent) 16%,transparent);color:var(--yc-accent)}
.badge.bad{background:rgba(180,50,40,.12);color:#b44237}
.err{color:#b44237}
.ok{color:#2c7a57}
.games{display:flex;flex-direction:column;gap:0}
@media (max-width:560px){main{padding:10px 12px 32px}.card{padding:14px}.btn{flex:1}}
</style>
</head>
<body>
<header>
  <h1>B 站动态推送</h1>
  <p>每 60 秒检查一次原神 / 崩坏：星穹铁道 / 绝区零 / 星布谷地的 B 站官方动态</p>
</header>
<main>
  <div class="card">
    <div class="section-title">B 站登录态（Cookie）</div>
    <p class="hint">B 站现在要求登录才能拿动态。用浏览器登录 bilibili.com，打开开发者工具 → 网络 → 任意请求里的 Cookie，整段复制到下面保存即可（只存在本机插件存储里）。</p>
    <textarea id="cookie" placeholder="粘贴 Cookie，例如 SESSDATA=...; bili_jct=...; buvid3=...; buvid4=...; DedeUserID=..."></textarea>
    <div class="row" style="margin-top:10px">
      <button class="btn primary" id="saveCookie">保存 Cookie</button>
      <button class="btn" id="testCookie">测试 Cookie</button>
      <span id="cookieState" class="badge"></span>
    </div>
  </div>

  <div class="card">
    <div class="row" style="justify-content:space-between">
      <div class="section-title" style="margin:0">游戏动态与推送群</div>
      <div class="row">
        <button class="btn" id="reloadBtn">刷新</button>
        <button class="btn" id="runNow">立即检查并推送</button>
        <button class="btn primary" id="saveAll">保存设置</button>
      </div>
    </div>
    <p class="hint" style="margin:8px 0 0">每个游戏可单独开关；群号留空表示只记录不推送。多个群号用空格或逗号隔开。抽奖 / 中奖 / 开奖类动态会自动过滤。</p>
    <div id="games" class="games" style="margin-top:12px"></div>
    <div id="msg" class="status"></div>
  </div>
</main>
<script>
(function () {
  var gamesEl = document.getElementById('games');
  var msgEl = document.getElementById('msg');
  var cookieEl = document.getElementById('cookie');
  var cookieState = document.getElementById('cookieState');
  var COLORS = { '401742377': '#6b9fe8', '1340190821': '#8c7ae6', '1636034895': '#f08a4b', '3546622923377024': '#59b98a' };
  var accounts = [];

  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function fmt(iso) {
    if (!iso) return '';
    try { return new Date(iso).toLocaleString('zh-CN', { hour12: false }); } catch (e) { return String(iso); }
  }
  function api(path, opts) {
    opts = opts || {};
    opts.headers = Object.assign({ 'Content-Type': 'application/json' }, opts.headers || {});
    return fetch('/api/plugins/official.bili-dynamic' + path, opts).then(function (r) {
      return r.json().catch(function () { return {}; }).then(function (j) {
        if (!r.ok) throw new Error(j.error || ('HTTP ' + r.status));
        return j;
      });
    });
  }
  function statusText(st) {
    if (!st) return '还没检查过';
    var parts = [];
    if (st.error) parts.push('失败：' + st.error);
    else parts.push('拉了 ' + (st.count || 0) + ' 条');
    if (st.seeded) parts.push('首次记录（不补发）');
    if (st.pushed) parts.push('推送 ' + st.pushed + ' 条');
    if (st.filtered) parts.push('过滤抽奖 ' + st.filtered + ' 条');
    return (st.at ? fmt(st.at) + ' · ' : '') + parts.join(' · ');
  }
  function render() {
    gamesEl.innerHTML = accounts.map(function (a) {
      var st = a.status || null;
      var cls = st && st.error ? 'err' : '';
      return '<div class="card game" style="border-left-color:' + (COLORS[a.uid] || 'var(--yc-accent)') + '">'
        + '<div class="game-head"><div><b>' + esc(a.name) + '</b><span class="hint" style="margin-left:8px">UID ' + esc(a.uid) + '</span></div>'
        + '<label class="switch"><input type="checkbox" data-role="enabled" ' + (a.enabled ? 'checked' : '') + '> 推送</label></div>'
        + '<label class="hint" style="display:block;margin:10px 0 4px">QQ 群号</label>'
        + '<input type="text" data-role="groups" value="' + esc((a.groups || []).join(' ')) + '" placeholder="例如 123456789 987654321">'
        + '<div class="status ' + cls + '">' + esc(statusText(st)) + '</div>'
        + '</div>';
    }).join('') || '<div class="hint">加载中…</div>';
  }
  function load() {
    return api('/settings').then(function (d) {
      accounts = d.accounts || [];
      cookieState.textContent = d.cookieSet ? 'Cookie 已保存（不回显）' : '还没有保存 Cookie';
      cookieState.className = 'badge ' + (d.cookieSet ? 'ok' : 'bad');
      render();
    }).catch(function (e) { msgEl.textContent = '加载失败：' + e.message; });
  }
  function collectAccounts() {
    var out = [];
    gamesEl.querySelectorAll('.game').forEach(function (card, idx) {
      if (!accounts[idx]) return;
      out.push({
        uid: accounts[idx].uid,
        enabled: card.querySelector('[data-role=enabled]').checked,
        groups: card.querySelector('[data-role=groups]').value
      });
    });
    return out;
  }
  document.getElementById('saveCookie').addEventListener('click', function () {
    var v = cookieEl.value.trim();
    if (!v) { msgEl.textContent = '先粘贴 Cookie 再保存哦'; return; }
    api('/settings', { method: 'POST', body: JSON.stringify({ cookie: v }) }).then(function () {
      cookieEl.value = '';
      msgEl.textContent = 'Cookie 已保存';
      msgEl.className = 'status ok';
      return load();
    }).catch(function (e) { msgEl.textContent = '保存失败：' + e.message; msgEl.className = 'status err'; });
  });
  document.getElementById('testCookie').addEventListener('click', function () {
    msgEl.textContent = '测试中…';
    msgEl.className = 'status';
    api('/test-cookie', { method: 'POST' }).then(function (d) {
      msgEl.textContent = (d.valid ? '✅ ' : '❌ ') + (d.message || (d.valid ? 'Cookie 有效' : 'Cookie 无效'));
      msgEl.className = 'status ' + (d.valid ? 'ok' : 'err');
    }).catch(function (e) {
      msgEl.textContent = '测试失败：' + e.message;
      msgEl.className = 'status err';
    });
  });
  document.getElementById('saveAll').addEventListener('click', function () {
    api('/settings', { method: 'POST', body: JSON.stringify({ accounts: collectAccounts() }) }).then(function () {
      msgEl.textContent = '设置已保存';
      msgEl.className = 'status ok';
      return load();
    }).catch(function (e) {
      msgEl.textContent = '保存失败：' + e.message;
      msgEl.className = 'status err';
    });
  });
  document.getElementById('runNow').addEventListener('click', function () {
    if (!confirm('现在立刻检查 B 站动态，并把新动态推送到已配置的群？')) return;
    msgEl.textContent = '检查中…';
    msgEl.className = 'status';
    api('/run', { method: 'POST' }).then(function (d) {
      if (d.busy) { msgEl.textContent = '正在检查中，稍后再试'; return; }
      if (d.error) { msgEl.textContent = '检查失败：' + d.error; msgEl.className = 'status err'; return; }
      var summary = (d.results || []).map(function (r) {
        return r.name + '：' + (r.error ? ('失败 ' + r.error) : ('新动态 ' + (r.pushed || 0) + ' 条，过滤 ' + (r.filtered || 0) + ' 条'));
      }).join('；');
      msgEl.textContent = '完成：' + (summary || '没有启用的账号');
      msgEl.className = 'status ok';
      return load();
    }).catch(function (e) {
      msgEl.textContent = '检查失败：' + e.message;
      msgEl.className = 'status err';
    });
  });
  document.getElementById('reloadBtn').addEventListener('click', function () {
    msgEl.textContent = '';
    load();
  });
  load();
})();
</script>
</body>
</html>`
}
