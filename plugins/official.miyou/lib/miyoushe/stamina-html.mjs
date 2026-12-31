// 体力便笺：把 loadStamina 的结果做成小鱼卡片
import path from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { pluginAssetRoot } from '../../../../src/asset-roots.mjs'
import { screenshotHtml } from './html-shot.mjs'
import { formatDuration, shanghaiTime, shanghaiDate } from './note.mjs'

const HERE = path.dirname(fileURLToPath(import.meta.url))
const ASSETS = pluginAssetRoot('official.miyoushe', path.join(HERE, '..', '..', 'assets', 'miyoushe'))

function esc (v) {
  return String(v ?? '').replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;').replaceAll("'", '&#39;')
}

export function buildStaminaView ({ owner = '', games = [], now = new Date() } = {}) {
  const rows = (Array.isArray(games) ? games : []).map((g) => {
    const name = String(g?.name || '')
    const unit = String(g?.unit || '')
    if (!g?.ok) {
      const skip = Boolean(g?.skip)
      return {
        id: g?.id, name, unit, current: null, max: null, percent: 0,
        tone: skip ? 'skip' : 'bad',
        tip: skip ? '没有找到角色，先跳过啦' : String(g?.error || '查询失败'),
        short: skip ? '跳过' : '查询失败',
      }
    }
    const current = Number(g.current) || 0
    const max = Number(g.max) || 0
    const percent = max > 0 ? Math.max(0, Math.min(100, Math.round((current / max) * 100))) : 0
    const secs = Number(g.recoverSeconds) || 0
    const full = secs <= 0 || current >= max
    return {
      id: g.id, name, unit, current, max, percent,
      tone: full ? 'full' : 'good',
      tip: full ? '已经满啦，快去清一下～' : `约 ${formatDuration(secs)} 后回满`,
      short: full ? '已满' : formatDuration(secs),
      recoverSeconds: secs,
    }
  })
  return { owner: String(owner || ''), time: shanghaiTime(now), date: shanghaiDate(now), rows }
}

export function staminaHtml (view) {
  const rows = view.rows.map((r) => {
    const nums = r.current === null ? '—' : `${r.current}<small>/${r.max}</small>`
    const unit = r.current === null ? '' : `<small>${esc(r.unit)}</small>`
    const bar = r.current === null ? '' : `<div class="bar"><span style="width:${r.percent}%"></span></div>`
    return `<div class="card ${esc(r.tone)}"><div class="head"><div class="gname">${esc(r.name)}</div><div class="nums">${nums}${unit}</div></div>${bar}<div class="tip">${esc(r.tip)}</div></div>`
  }).join('')
  const content = `<h1><span class="fish">🐟</span><span class="tt">体力便笺</span><span class="fish">🐟</span></h1>
<div class="sub">${view.owner ? `${esc(view.owner)} · ` : ''}${esc(view.time)}</div>
${rows || '<div class="empty">没有查询到游戏～</div>'}
<div class="footer">Created By 小鱼 ｜ ${esc(view.date)}</div>`
  const font = pathToFileURL(path.join(ASSETS, 'ZCOOLKuaiLe.ttf')).href
  return `<!DOCTYPE html>
<html lang="zh-CN"><head><meta charset="utf-8"><meta name="viewport" content="width=600, initial-scale=1">
<style>
*{margin:0;padding:0;box-sizing:border-box}
@font-face{font-family:'ZCOOL KuaiLe';src:url('${font}') format('truetype');font-display:swap}
html,body{margin:0;padding:0;background:transparent}
body{width:600px;font-family:'ZCOOL KuaiLe',"Noto Color Emoji","Noto Sans CJK SC",sans-serif;font-weight:700;color:#355486}
.frame{position:relative;width:600px;border-radius:36px;overflow:hidden;background:linear-gradient(158deg,#f4faff 0%,#e0efff 45%,#cfe4ff 100%);padding:26px 24px 18px}
.frame::before{content:'';position:absolute;inset:0;pointer-events:none;background:rgba(244,250,255,.35)}
.frame::after{content:'';position:absolute;inset:0;border-radius:36px;border:3px solid rgba(255,255,255,.78);pointer-events:none}
.content{position:relative;z-index:2}
h1{margin-top:2px;display:flex;align-items:center;justify-content:center;gap:4px;font-size:40px;line-height:1.25;color:#3d5f95;font-weight:800;-webkit-text-stroke:1.1px #3d5f95;paint-order:stroke fill;text-shadow:0 2px 0 #fff,0 6px 16px rgba(110,150,220,.28)}
h1 .fish{display:inline-block;width:30px;text-align:center;font-size:22px;flex:none}
h1 .tt{display:inline-block;letter-spacing:2px;margin-right:-2px}
.sub{font-size:14px;color:#6b87ad;text-align:center;margin-top:2px}
.card{background:rgba(255,255,255,.72);border:2px solid rgba(165,197,238,.68);border-radius:22px;padding:14px 16px;margin-top:12px;box-shadow:0 6px 16px rgba(120,160,215,.13),inset 0 1px 0 rgba(255,255,255,.9)}
.head{display:flex;align-items:baseline;gap:8px}
.gname{font-size:22px;color:#3d5f95;letter-spacing:1px}
.nums{margin-left:auto;font-size:27px;color:#3d5f95;line-height:1.1}
.nums small{font-size:13px;color:#7f9cc3;margin-left:3px}
.bar{height:12px;border-radius:999px;background:rgba(170,200,240,.35);overflow:hidden;margin-top:8px}
.bar>span{display:block;height:100%;border-radius:999px;background:linear-gradient(90deg,#7cc4ff,#4a8ee0)}
.card.full .bar>span{background:linear-gradient(90deg,#ffcc80,#f2994a)}
.tip{font-size:13px;color:#6b87ad;margin-top:7px}
.card.full .tip{color:#9a6517}
.card.bad{background:rgba(255,240,238,.78);border-color:rgba(240,170,160,.55)}
.card.bad .tip,.card.skip .tip{color:#9a5a55}
.empty{margin-top:12px;text-align:center;color:#6b87ad;font-size:14px;line-height:1.7;padding:12px 8px;background:rgba(255,255,255,.55);border-radius:14px;border:1.5px dashed rgba(165,197,238,.65)}
.footer{text-align:center;font-size:14px;color:rgba(255,255,255,.97);margin-top:14px;letter-spacing:.3px;text-shadow:0 1px 3px rgba(28,48,88,.45)}
</style></head><body>
<div class="frame"><div class="content">${content}</div></div>
</body></html>`
}

export async function renderStaminaCard (view) {
  const html = staminaHtml(view)
  return screenshotHtml(html, { width: 600, scale: 2, baseDir: ASSETS })
}

export function staminaText (view) {
  const lines = view.rows.map((r) => {
    if (r.current === null) return `${r.name}：${r.tip}`
    return `${r.name}：${r.current}/${r.max} ${r.unit}，${r.tip}`
  })
  return `体力便笺：\n${lines.join('\n')}`
}
