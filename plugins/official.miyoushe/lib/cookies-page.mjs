// 控制台「Cookie 管理」页面（挂在控制台「应用页」里）
export function cookiesPageHtml () {
  return `<!doctype html>
<html lang="zh-CN">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Cookie 管理 · 小鱼机器人</title>
<style>
body{margin:0;background:var(--yc-bg);color:var(--yc-text);font-family:var(--yc-font);}
header{padding:20px 24px;display:flex;align-items:center;justify-content:space-between;gap:12px;border-bottom:1px solid color-mix(in srgb,var(--yc-text) 10%,transparent);background:var(--yc-surface);position:sticky;top:0;z-index:2;}
h1{margin:0;font-size:20px}.sub{color:var(--yc-muted);font-size:13px;margin-top:4px}
a{color:var(--yc-accent);text-decoration:none;font-weight:600}
main{padding:18px;max-width:960px;margin:0 auto}
.hint{color:var(--yc-muted);font-size:13px;margin:0 0 14px;line-height:1.6}
.list{display:grid;gap:12px}
.item{background:var(--yc-surface);border-radius:var(--yc-radius);padding:14px 16px;border:1px solid color-mix(in srgb,var(--yc-text) 8%,transparent);box-shadow:0 8px 24px rgba(15,35,70,.06);display:flex;gap:14px;flex-wrap:wrap;align-items:flex-start}
.who{flex:1;min-width:220px}
.name{font-size:16px;font-weight:700;display:flex;align-items:center;gap:8px;flex-wrap:wrap}
.qq{font-size:13px;color:var(--yc-muted)}
.meta{font-size:13px;color:var(--yc-muted);margin-top:6px;line-height:1.7}
.pill{display:inline-block;font-size:12px;border-radius:999px;padding:1px 9px;border:1px solid color-mix(in srgb,var(--yc-text) 18%,transparent);color:var(--yc-muted);margin-left:6px;white-space:nowrap}
.pill.ok{color:#2c7a57;border-color:#9ed8ba;background:#e5f7ed}
.pill.bad{color:#a34137;border-color:#f1b3aa;background:#ffe9e5}
.pill.off{color:var(--yc-muted)}
.actions{display:flex;gap:8px;flex-wrap:wrap;align-items:center}
button{border:1px solid color-mix(in srgb,var(--yc-text) 18%,transparent);background:var(--yc-surface);color:var(--yc-text);border-radius:999px;padding:6px 14px;font:inherit;font-size:13px;cursor:pointer}
button.danger{color:#a34137;border-color:#f1b3aa}
button:disabled{opacity:.55;cursor:default}
.empty{padding:40px;text-align:center;color:var(--yc-muted)}
</style>
</head>
<body>
<header><div><h1>🍪 Cookie 管理</h1><div class="sub">米游社绑定 · 谁能用 · Cookie 还能不能用 · 手动删除</div></div><a href="/console/">返回控制台</a></header>
<main>
<p class="hint" id="hint">正在加载…</p>
<div class="list" id="list"></div>
</main>
<script>
function esc(s){return String(s==null?'':s).replace(/[&<>"']/g,function(c){return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c];});}
function fmtTime(iso){if(!iso)return '—';try{return new Date(iso).toLocaleString('zh-CN',{hour12:false});}catch(e){return String(iso);}}
function pill(text, cls){return '<span class="pill '+(cls||'')+'">'+esc(text)+'</span>';}
function itemHtml(it){
  var qq = (it.qqName ? esc(it.qqName)+' ' : '') + '（QQ ' + esc(it.userId) + '）';
  var ms = (it.nickname || '米游社玩家') + ' · UID ' + esc(it.uid || '?') + ' · ' + esc(it.region || '');
  var bound = '绑定于 ' + fmtTime(it.boundAt) + (it.days != null ? '（第 ' + it.days + ' 天）' : '');
  var check;
  if (!it.check) check = '还没检测过';
  else check = (it.check.ok ? '有效' : '失效') + ' · ' + fmtTime(it.check.at) + (it.check.message ? ' · ' + it.check.message : '');
  var checkCls = it.check ? (it.check.ok ? 'ok' : 'bad') : 'off';
  var feats = pill('自动签到 ' + (it.autoSign ? '开' : '关'), it.autoSign ? 'ok' : 'off') + pill('体力提醒 ' + (it.stamina ? '开' : '关'), it.stamina ? 'ok' : 'off');
  if (it.autoSign && it.autoSignGroup) feats += ' <span class="qq">签到群 ' + esc(it.autoSignGroup) + '</span>';
  if (it.stamina && it.staminaGroup) feats += ' <span class="qq">提醒群 ' + esc(it.staminaGroup) + '</span>';
  return '<div class="item"><div class="who"><div class="name">'+esc(it.qqName || '未记录昵称')+'<span class="qq">'+qq+'</span></div>'
    +'<div class="meta">'+esc(ms)+'<br>'+esc(bound)+'</div>'
    +'<div class="meta">Cookie 状态：'+pill(check, checkCls)+'</div>'
    +'<div class="meta">'+feats+'</div></div>'
    +'<div class="actions"><button data-act="check" data-uid="'+esc(it.userId)+'">检测</button><button class="danger" data-act="del" data-uid="'+esc(it.userId)+'">删除</button></div></div>';
}
async function load(){
  var hint=document.getElementById('hint'), list=document.getElementById('list');
  try{
    var res=await fetch('/api/plugins/official.miyoushe/cookies');
    if(!res.ok) throw new Error('HTTP '+res.status);
    var data=await res.json();
    hint.textContent='共 '+data.total+' 人绑定了米游社（按 QQ 统计；列表只在本控制台可见）';
    list.innerHTML=(data.items||[]).map(itemHtml).join('')||'<div class="empty">还没有人绑定米游社哦～</div>';
  }catch(e){hint.textContent='加载失败：'+e.message;}
}
document.getElementById('list').addEventListener('click', async function(ev){
  var btn=ev.target.closest('button[data-act]');
  if(!btn) return;
  var uid=btn.getAttribute('data-uid'), act=btn.getAttribute('data-act');
  if(act==='del'){
    if(!confirm('确定删除 QQ '+uid+' 的米游社绑定吗？删掉后该用户需要重新扫码绑定。')) return;
    btn.disabled=true;
    try{
      var res=await fetch('/api/plugins/official.miyoushe/cookies/'+encodeURIComponent(uid),{method:'DELETE'});
      if(!res.ok) throw new Error('HTTP '+res.status);
      await load();
    }catch(e){btn.disabled=false;alert('删除失败：'+e.message);}
  }else if(act==='check'){
    btn.disabled=true; btn.textContent='检测中…';
    try{
      var res2=await fetch('/api/plugins/official.miyoushe/cookies/'+encodeURIComponent(uid)+'/check',{method:'POST'});
      if(!res2.ok) throw new Error('HTTP '+res2.status);
      await load();
    }catch(e2){btn.disabled=false;btn.textContent='检测';alert('检测失败：'+e2.message);}
  }
});
load();
</script>
</body>
</html>`
}
