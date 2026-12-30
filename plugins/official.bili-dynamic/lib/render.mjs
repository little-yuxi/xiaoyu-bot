import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { screenshotHtml } from './html-shot.mjs'
import { SHARED_ASSETS, artCss, assetUri, pickArt } from './card-assets.mjs'

const HERE = path.dirname(fileURLToPath(import.meta.url))
let templateCache = null

function template() {
  if (!templateCache) templateCache = fs.readFileSync(path.join(HERE, 'card.html'), 'utf8')
  return templateCache
}

function esc(value) {
  return String(value ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]))
}

function truncate(text, max) {
  const s = String(text ?? '')
  return s.length > max ? s.slice(0, max - 2) + '…' : s
}

function titleFontSize(text, base = 48) {
  let size = base
  while (size > 30 && text.length * size * 1.04 > 522) size -= 2
  return size
}

export function bjDateStamp(now = new Date()) {
  const date = now.toLocaleDateString('sv-SE', { timeZone: 'Asia/Shanghai' })
  const time = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Shanghai', hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
  }).format(now)
  const weekday = new Intl.DateTimeFormat('zh-CN', { timeZone: 'Asia/Shanghai', weekday: 'long' }).format(now)
  return `${date} ${time} ${weekday}`
}

function itemHtml(item, multi) {
  const date = esc(item.date || '动态')
  const title = esc(truncate(item.title, 40))
  const summary = esc(truncate(item.summary, multi ? 52 : 220))
  const imgs = Array.isArray(item.imgPaths) ? item.imgPaths : []
  const more = item.more ? `<span class="badge more">${esc(item.more)}</span>` : ''
  if (multi) {
    if (imgs.length) {
      return `<div class="item hasimg"><div class="ph thumb"><img src="${esc(pathToFileURL(imgs[0]).href)}" alt="">${more}</div>`
        + `<div class="itemtext"><span class="tag">${date}</span><span class="title">${title}</span><div class="desc">${summary}</div></div></div>`
    }
    return `<div class="item"><span class="tag">${date}</span><span class="title">${title}</span><div class="desc">${summary}</div></div>`
  }
  if (imgs.length) {
    const cells = imgs.map((p, i) => `<div class="ph"><img src="${esc(pathToFileURL(p).href)}" alt=""><span class="badge long">长图</span>${i === 0 ? more : ''}</div>`).join('')
    return `<div class="item"><span class="tag">${date}</span><span class="title">${title}</span><div class="desc">${summary}</div>`
      + `<div class="imgs${imgs.length === 1 ? ' one' : ''}">${cells}</div></div>`
  }
  return `<div class="item"><span class="tag">${date}</span><span class="title">${title}</span><div class="desc">${summary}</div></div>`
}

export function buildDynamicCardHtml({ game, sub, tip, items = [], dateText, art } = {}) {
  const multi = items.length > 1
  const heading = `${game || 'B 站'} · 动态速报`
  const fanfanFile = path.join(SHARED_ASSETS, 'fanfan-emoji.js')
  const fanfan = fs.existsSync(fanfanFile) ? `<script src="${esc(assetUri('fanfan-emoji.js'))}"></script>` : ''
  return template()
    .replaceAll('__FONT__', assetUri('ZCOOLKuaiLe.ttf'))
    .replaceAll('__ART_CSS__', artCss(art || pickArt()))
    .replaceAll('__TITLE__', `<span style="font-size:${titleFontSize(heading)}px">${esc(heading)}</span>`)
    .replaceAll('__SUB__', esc(sub || '本鱼蹲到新动态啦～'))
    .replaceAll('__ITEMS__', items.map((item) => itemHtml(item, multi)).join('\n'))
    .replaceAll('__TIP__', esc(tip || '有新动态本鱼就报，不用自己去刷～'))
    .replaceAll('__DATE__', esc(dateText || bjDateStamp()))
    .replaceAll('__FANFAN__', fanfan)
}

export async function downloadDynamicImage(ctx, url, basePath) {
  try {
    let u = String(url || '').trim()
    if (!u) return ''
    if (u.startsWith('//')) u = 'https:' + u
    u = u.replace(/^http:\/\//, 'https://')
    const res = await ctx.fetch(u, {
      headers: {
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/152.0.0.0 Safari/537.36',
        Referer: 'https://www.bilibili.com/',
        Accept: 'image/avif,image/webp,image/apng,image/*,*/*;q=0.8',
      },
      signal: AbortSignal.timeout(12000),
    })
    if (!res.ok) throw new Error(`HTTP ${res.status}`)
    const ct = String(res.headers.get('content-type') || '').toLowerCase()
    if (ct && !ct.startsWith('image/')) throw new Error(`不是图片（${ct}）`)
    const buf = Buffer.from(await res.arrayBuffer())
    if (buf.length < 500) throw new Error('图片太小')
    if (buf.length > 15 * 1024 * 1024) throw new Error('图片超过 15MB')
    const ext = ct.includes('png') ? '.png' : ct.includes('gif') ? '.gif' : ct.includes('webp') ? '.webp' : '.jpg'
    const file = basePath + ext
    fs.writeFileSync(file, buf)
    return file
  } catch (err) {
    ctx.logger?.warn?.(`B站动态图片下载失败：${err?.message || err}`)
    return ''
  }
}

export async function renderDynamicCard(ctx, { game, sub, tip, dyns = [], art } = {}) {
  const multi = dyns.length > 1
  const maxImgs = multi ? 1 : 4
  const workDir = await fs.promises.mkdtemp(path.join(os.tmpdir(), 'yuxi-bili-dyn-'))
  try {
    let seq = 0
    const items = []
    for (const dyn of dyns) {
      const all = Array.isArray(dyn.images) ? dyn.images : []
      const imgPaths = []
      for (const url of all.slice(0, maxImgs)) {
        const file = await downloadDynamicImage(ctx, url, path.join(workDir, `img-${seq++}`))
        if (file) imgPaths.push(file)
      }
      items.push({ ...dyn, imgPaths, more: all.length > maxImgs ? `+${all.length - maxImgs}` : '' })
    }
    const html = buildDynamicCardHtml({ game, sub, tip, items, art })
    return await screenshotHtml(html, { width: 600, scale: 2 })
  } finally {
    await fs.promises.rm(workDir, { recursive: true, force: true }).catch(() => {})
  }
}
