import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { resolveWithin } from '../../src/storage.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const SEED_DIR = path.join(HERE, 'assets');
const ALLOWED = new Map([
  ['.svg', 'image/svg+xml'],
  ['.png', 'image/png'],
  ['.jpg', 'image/jpeg'],
  ['.jpeg', 'image/jpeg'],
  ['.webp', 'image/webp'],
]);

function listAssets(root) {
  return fs.readdirSync(root).filter((f) => ALLOWED.has(path.extname(f).toLowerCase())).sort();
}

function pageHtml() {
  return `<!doctype html>
<html lang="zh-CN">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>素材图鉴 · 小鱼机器人</title>
<style>
body{margin:0;background:var(--yc-bg);color:var(--yc-text);font-family:var(--yc-font);}
header{padding:20px 24px;display:flex;align-items:center;justify-content:space-between;gap:12px;border-bottom:1px solid color-mix(in srgb,var(--yc-text) 10%,transparent);background:var(--yc-surface);position:sticky;top:0;z-index:2;}
h1{margin:0;font-size:20px}.sub{color:var(--yc-muted);font-size:13px;margin-top:4px}
a{color:var(--yc-accent);text-decoration:none;font-weight:600}
main{padding:18px;max-width:1100px;margin:0 auto}
.grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(190px,1fr));gap:14px}
.card{background:var(--yc-surface);border-radius:var(--yc-radius);overflow:hidden;box-shadow:0 8px 24px rgba(15,35,70,.08);border:1px solid color-mix(in srgb,var(--yc-text) 8%,transparent)}
.card img{display:block;width:100%;aspect-ratio:4/5;object-fit:cover;background:var(--yc-accent-soft)}
.meta{padding:10px 12px;font-size:13px;display:flex;justify-content:space-between;gap:8px;align-items:center}
.meta a{font-size:12px}
.empty{padding:40px;text-align:center;color:var(--yc-muted)}
.hint{color:var(--yc-muted);font-size:13px;margin:0 0 14px}
</style>
</head>
<body>
<header><div><h1>🐟 素材图鉴</h1><div class="sub">小鱼机器人官方示例插件 · 全部为项目自带示例素材</div></div><a href="/console/">返回控制台</a></header>
<main><p class="hint" id="hint">正在加载…</p><div class="grid" id="grid"></div></main>
<script>
async function load(){
  const grid=document.getElementById('grid'), hint=document.getElementById('hint');
  try{
    const res=await fetch('/api/plugins/official.gallery/list');
    if(!res.ok) throw new Error('HTTP '+res.status);
    const data=await res.json();
    hint.textContent='共 '+data.count+' 张素材（示例包；第三方素材应以独立素材包分发）';
    grid.innerHTML=data.items.map(it=>'<div class="card"><img loading="lazy" src="'+it.url+'" alt="'+it.name+'"><div class="meta"><span>'+it.name+'</span><a href="'+it.url+'" target="_blank" rel="noopener">查看</a></div></div>').join('')||'<div class="empty">素材库还是空的</div>';
  }catch(e){hint.textContent='加载失败：'+e.message;}
}
load();
</script>
</body>
</html>`;
}

export default {
  async setup(ctx) {
    const assetDir = ctx.assetDir();
    for (const file of fs.existsSync(SEED_DIR) ? fs.readdirSync(SEED_DIR) : []) {
      const dest = path.join(assetDir, file);
      if (!fs.existsSync(dest)) fs.copyFileSync(path.join(SEED_DIR, file), dest);
    }
    ctx.command('gallery', {
      aliases: ['素材', '图鉴', '随机素材'],
      description: '从内置素材包随机抽一张图',
      usage: '~gallery',
      async handler() {
        const files = listAssets(assetDir);
        if (!files.length) return '素材库还是空的。';
        const name = files[Math.floor(Math.random() * files.length)];
        const buffer = fs.readFileSync(path.join(assetDir, name));
        return {
          text: `🐟 抽到一张素材：${name}`,
          image: { filename: name, buffer, contentType: ALLOWED.get(path.extname(name).toLowerCase()) },
        };
      },
    });
    ctx.web.route('GET', '/list', async () => {
      const items = listAssets(assetDir).map((name) => ({
        name,
        url: `/api/plugins/official.gallery/file/${encodeURIComponent(name)}`,
      }));
      return { items, count: items.length };
    });
    ctx.web.route('GET', '/file/:name', async ({ params }) => {
      const name = path.basename(String(params.name || ''));
      if (!ALLOWED.has(path.extname(name).toLowerCase())) return { status: 404, body: 'not found' };
      const file = resolveWithin(assetDir, name);
      if (!fs.existsSync(file)) return { status: 404, body: 'not found' };
      return {
        status: 200,
        headers: { 'Content-Type': ALLOWED.get(path.extname(name).toLowerCase()), 'Cache-Control': 'private, max-age=60' },
        body: fs.readFileSync(file),
      };
    });
    ctx.web.page({ slug: 'index', title: '素材图鉴', nav: 'more', html: pageHtml() });
  },
};
