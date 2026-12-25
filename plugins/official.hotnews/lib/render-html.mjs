// 小鱼卡片 · 热搜（自用版 HTML 模板）+ 无头 Chromium 截图
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { screenshotHtml } from './html-shot.mjs'
import { SHARED_ASSETS, artCss, assetUri, pickArt } from './card-assets.mjs'

const HERE = path.dirname(fileURLToPath(import.meta.url))
let templateCache = null

function esc (v) {
  return String(v ?? '').replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;').replaceAll("'", '&#39;')
}

function template () {
  if (!templateCache) templateCache = fs.readFileSync(path.join(HERE, 'hot-card.html'), 'utf8')
  return templateCache
}

function rowHtml (item, idx) {
  const rank = Number(item?.rank) || idx + 1
  const title = esc(item?.title)
  if (item?.error) {
    return `<div class="row"><span class="no">!</span><span class="txt">${title}</span></div>`
  }
  const cls = rank <= 3 ? ` top${rank}` : ''
  const hot = item?.hot ? `<span class="hot">${esc(item.hot)}</span>` : ''
  return `<div class="row"><span class="no${cls}">${rank}</span><span class="txt">${title}</span>${hot}</div>`
}

export async function renderHotCardHtml ({ source, title, badge = '', items = [], dateText = '', stampText = '', art } = {}) {
  const chosen = art || pickArt()
  const bili = source === 'bilibili'
  const icon = bili ? '🔥' : '💡'
  const sign = bili ? '小鱼 · 数据来自 B站' : '小鱼 · 数据来自 知乎'
  const php = path.join(SHARED_ASSETS, 'fanfan-emoji.js')
  const fanfan = fs.existsSync(php) ? `<script src="${assetUri('fanfan-emoji.js')}"></script>` : ''
  const rows = (Array.isArray(items) ? items : []).map((it, i) => rowHtml(it, i)).join('\n')
  const html = template()
    .replaceAll('__FONT__', assetUri('ZCOOLKuaiLe.ttf'))
    .replaceAll('__BG__', assetUri('hot-bg.jpg'))
    .replaceAll('__ART_CSS__', artCss(chosen))
    .replaceAll('__ICON__', icon)
    .replaceAll('__TITLE__', esc(title))
    .replaceAll('__DATE__', esc(dateText))
    .replaceAll('__BADGE__', esc(badge))
    .replaceAll('__ROWS__', rows)
    .replaceAll('__SIGN__', sign)
    .replaceAll('__UPDATED__', esc(stampText))
    .replaceAll('__FANFAN__', fanfan)
  return screenshotHtml(html, { width: 600, scale: 2 })
}
