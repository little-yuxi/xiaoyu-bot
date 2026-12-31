// 签到便笺：把 signAccount 的文本结果解析成小鱼卡片
import path from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { pluginAssetRoot } from '../../../../src/asset-roots.mjs'
import { screenshotHtml } from './html-shot.mjs'
import { shanghaiTime, shanghaiDate } from './note.mjs'

const HERE = path.dirname(fileURLToPath(import.meta.url))
const ASSETS = pluginAssetRoot('official.miyoushe', path.join(HERE, '..', '..', 'assets', 'miyoushe'))

function esc (v) {
  return String(v ?? '').replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;').replaceAll("'", '&#39;')
}

export function parseSignLines (text) {
  const rows = []
  for (const raw of String(text || '').split(/\r?\n/)) {
    const line = raw.trim()
    if (!line) continue
    const m = line.match(/^([^：:]{1,16})[：:]\s*(.*)$/)
    const name = m ? m[1].trim() : ''
    const detailRaw = m ? m[2].trim() : line
    const detail = detailRaw.replace(/^❌\s*/, '')
    let tone = 'good'
    let label = '成功'
    if (/已经签到|已签到|已经签过|签过啦/.test(detail)) { tone = 'done'; label = '已签' }
    if (/没有找到角色|跳过/.test(detail)) { tone = 'skip'; label = '跳过' }
    if (/❌|失败|异常|过期|验证码|风控|连不上|没发出去/.test(detailRaw)) { tone = 'bad'; label = '失败' }
    rows.push({ name: name || '米游社', detail, tone, label })
  }
  return rows
}

export function buildSignView ({ owner = '', rows = [], now = new Date() } = {}) {
  return {
    owner: String(owner || ''),
    time: shanghaiTime(now),
    date: shanghaiDate(now),
    rows: (Array.isArray(rows) ? rows : []).map((r) => {
      const tone = ['good', 'done', 'bad', 'skip'].includes(r?.tone) ? r.tone : 'good'
      const label = { good: '成功', done: '已签', skip: '跳过', bad: '失败' }[tone] || '成功'
      return {
        name: String(r?.name || '米游社'),
        detail: String(r?.detail || ''),
        tone,
        label: String(r?.label || label),
      }
    }),
  }
}

export function signHtml (view) {
  const rows = view.rows.map((r) => `<div class="card ${esc(r.tone)}"><div class="head"><div class="gname">${esc(r.name)}</div><span class="badge ${esc(r.tone)}">${esc(r.label)}</span></div><div class="detail">${esc(r.detail)}</div></div>`).join('')
  const content = `<h1><span class="fish">🐟</span><span class="tt">签到便笺</span><span class="fish">🐟</span></h1>
<div class="sub">${view.owner ? `${esc(view.owner)} · ` : ''}${esc(view.time)}</div>
${rows || '<div class="empty">没有签到结果～</div>'}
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
.card{background:rgba(255,255,255,.74);border:2px solid rgba(165,197,238,.68);border-radius:22px;padding:13px 16px;margin-top:12px;box-shadow:0 6px 16px rgba(120,160,215,.13),inset 0 1px 0 rgba(255,255,255,.9)}
.head{display:flex;align-items:center;gap:8px}
.gname{font-size:22px;color:#3d5f95;letter-spacing:1px;flex:1;min-width:0}
.badge{display:inline-flex;align-items:center;border-radius:999px;padding:1px 10px;font-size:13px;border:1.5px solid #9ed8ba;color:#2c7a57;background:#e5f7ed;white-space:nowrap}
.badge.done{border-color:#9fc5f0;color:#2d5d9c;background:#e5f1ff}
.badge.bad{border-color:#f1b3aa;color:#a34137;background:#ffe9e5}
.badge.skip{border-color:#c9d4e4;color:#62718a;background:#eef3fa}
.detail{font-size:14px;color:#5d7396;margin-top:6px;line-height:1.55;word-break:break-word}
.card.bad{border-color:rgba(240,170,160,.6);background:rgba(255,240,238,.8)}
.empty{margin-top:12px;text-align:center;color:#6b87ad;font-size:14px;line-height:1.7;padding:12px 8px;background:rgba(255,255,255,.55);border-radius:14px;border:1.5px dashed rgba(165,197,238,.65)}
.footer{text-align:center;font-size:14px;color:rgba(255,255,255,.97);margin-top:14px;letter-spacing:.3px;text-shadow:0 1px 3px rgba(28,48,88,.45)}
</style></head><body>
<div class="frame"><div class="content">${content}</div></div>
</body></html>`
}

export async function renderSignCard (view) {
  const html = signHtml(view)
  return screenshotHtml(html, { width: 600, scale: 2, baseDir: ASSETS })
}
