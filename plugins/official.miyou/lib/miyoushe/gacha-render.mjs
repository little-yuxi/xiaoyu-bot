import fs from 'node:fs'
import path from 'node:path'
import zlib from 'node:zlib'
import { fileURLToPath } from 'node:url'
import { pluginAssetRoot } from '../../../../src/asset-roots.mjs'

const HERE = path.dirname(fileURLToPath(import.meta.url))
const ASSETS = pluginAssetRoot('official.miyoushe', path.join(HERE, '..', '..', 'assets', 'miyoushe'))

const W = 1200
const CARD_X = 42
const CARD_W = W - CARD_X * 2
const INNER_PAD = 24
const INNER_W = CARD_W - INNER_PAD * 2
const LINE_H = 38
const HEADER_TOP = 34
const HEADER_H = 186
const CARD_GAP = 20
const METRIC_H = 166
const TILE_GAP = 12
const COLS = 5

const THEME = {
  bg: '#F0F7FF', text: '#1F3045', muted: '#6A819A', primary: '#3E77C9', primaryDark: '#2D5E9F',
  card: '#FFFFFF', edge: '#D9E7F6', soft: '#E2F0FF', line: '#E6F0FA',
  gold: '#D99A22', goldDeep: '#8F5C0A', goldSoft: '#FFF8E7', goldEdge: '#F0DFBC',
  green: '#278A64', greenSoft: '#EEFBF5', greenEdge: '#C1E6D4', greenCircle: '#D4F2E3',
  red: '#C64E4E', redSoft: '#FFF3F1', redEdge: '#F0CBC6', redCircle: '#FFE1DD',
  blueSoft: '#EDF5FF', blueEdge: '#D5E6FA', circleBlue: '#E6F0FF',
}

const POOL_STYLES = {
  301: { pill: '#4E7AD8', soft: '#EEF4FF' },
  302: { pill: '#CE8823', soft: '#FFF7EA' },
  200: { pill: '#746DC8', soft: '#F3F2FF' },
  100: { pill: '#2D9B87', soft: '#ECF9F5' },
  500: { pill: '#9862C4', soft: '#F9F1FF' },
}

const RGB_CACHE = new Map()
function rgb (hex) {
  const key = String(hex)
  let v = RGB_CACHE.get(key)
  if (!v) {
    const h = key.replace('#', '')
    v = Buffer.from([parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16)])
    RGB_CACHE.set(key, v)
  }
  return v
}

function crc32 (buf) {
  let c
  const table = crc32.table || (crc32.table = (() => {
    const t = new Uint32Array(256)
    for (let n = 0; n < 256; n++) {
      c = n
      for (let k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1
      t[n] = c >>> 0
    }
    return t
  })())
  let crc = 0xFFFFFFFF
  for (let i = 0; i < buf.length; i++) crc = table[(crc ^ buf[i]) & 0xFF] ^ (crc >>> 8)
  return (crc ^ 0xFFFFFFFF) >>> 0
}

function pngChunk (type, data) {
  const len = Buffer.alloc(4)
  len.writeUInt32BE(data.length, 0)
  const body = Buffer.concat([Buffer.from(type, 'ascii'), data])
  const crc = Buffer.alloc(4)
  crc.writeUInt32BE(crc32(body), 0)
  return Buffer.concat([len, body, crc])
}

export function encodePng (width, height, rgbBuf) {
  const ihdr = Buffer.alloc(13)
  ihdr.writeUInt32BE(width, 0)
  ihdr.writeUInt32BE(height, 4)
  ihdr[8] = 8
  ihdr[9] = 2
  const raw = Buffer.alloc((width * 3 + 1) * height)
  for (let y = 0; y < height; y++) {
    raw[y * (width * 3 + 1)] = 0
    rgbBuf.copy(raw, y * (width * 3 + 1) + 1, y * width * 3, (y + 1) * width * 3)
  }
  const idat = zlib.deflateSync(raw, { level: 9 })
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A]),
    pngChunk('IHDR', ihdr),
    pngChunk('IDAT', idat),
    pngChunk('IEND', Buffer.alloc(0)),
  ])
}

class Canvas {
  constructor (w, h, bg) {
    this.w = w
    this.h = h
    this.buf = Buffer.alloc(w * h * 3)
    this.rect(0, 0, w, h, bg)
  }

  span (x, y, len, c) {
    const x0 = Math.max(0, Math.floor(x))
    const x1 = Math.min(this.w, Math.floor(x + len))
    if (y < 0 || y >= this.h || x1 <= x0) return
    for (let i = x0; i < x1; i++) {
      const p = (y * this.w + i) * 3
      this.buf[p] = c[0]
      this.buf[p + 1] = c[1]
      this.buf[p + 2] = c[2]
    }
  }

  rect (x, y, w, h, c) {
    const col = rgb(c)
    const y0 = Math.max(0, Math.floor(y))
    const y1 = Math.min(this.h, Math.ceil(y + h))
    for (let yy = y0; yy < y1; yy++) this.span(x, yy, w, col)
  }

  roundRect (x, y, w, h, r, c) {
    const col = rgb(c)
    const rr = Math.max(0, Math.min(r, w / 2, h / 2))
    const y0 = Math.max(0, Math.floor(y))
    const y1 = Math.min(this.h, Math.ceil(y + h))
    for (let yy = y0; yy < y1; yy++) {
      const dy = Math.min(yy - y + 0.5, y + h - yy - 0.5)
      const inset = dy >= rr ? 0 : rr - Math.sqrt(Math.max(0, rr * rr - (rr - dy) * (rr - dy)))
      this.span(Math.ceil(x + inset), yy, w - inset * 2, col)
    }
  }

  borderRect (x, y, w, h, r, border, fill) {
    this.roundRect(x, y, w, h, r, border)
    this.roundRect(x + 2, y + 2, w - 4, h - 4, Math.max(0, r - 2), fill)
  }

  circle (cx, cy, r, c) {
    const col = rgb(c)
    const y0 = Math.max(0, Math.floor(cy - r))
    const y1 = Math.min(this.h, Math.ceil(cy + r))
    for (let yy = y0; yy < y1; yy++) {
      const dy = yy + 0.5 - cy
      const dx = Math.sqrt(Math.max(0, r * r - dy * dy))
      this.span(Math.floor(cx - dx), yy, dx * 2, col)
    }
  }
}

function loadFont (name) {
  const meta = JSON.parse(fs.readFileSync(path.join(ASSETS, name + '.json'), 'utf8'))
  const bits = zlib.inflateSync(fs.readFileSync(path.join(ASSETS, name + '.bin')))
  const chars = Array.from(meta.chars)
  const index = new Map()
  for (let i = 0; i < chars.length; i++) index.set(chars[i], i)
  return { ...meta, bits, index }
}

let FONT_CACHE = null
function bodyFont () {
  if (!FONT_CACHE) FONT_CACHE = loadFont('font-body')
  return FONT_CACHE
}

function glyphIndex (font, ch) {
  const i = font.index.get(ch)
  return i == null ? font.index.get('?') : i
}

function advanceOf (font, ch) {
  const i = font.index.get(ch)
  return i == null ? font.size : font.advances[i]
}

function measure (text, font) {
  let w = 0
  for (const ch of String(text ?? '')) w += advanceOf(font, ch)
  return w
}

function drawText (canvas, text, x, y, font, color, maxWidth = Infinity) {
  const col = rgb(color)
  let cx = x
  for (const ch of String(text ?? '')) {
    const adv = advanceOf(font, ch)
    if (cx + adv > x + maxWidth + 0.5) break
    const i = glyphIndex(font, ch)
    if (i != null) {
      const gx = (i % font.cols) * font.size
      const gy = Math.floor(i / font.cols) * font.size
      for (let py = 0; py < font.size; py++) {
        const yy = y + py
        if (yy < 0 || yy >= canvas.h) continue
        const row = (gy + py) * font.widthPx + gx
        for (let px = 0; px < font.size; px++) {
          const xx = cx + px
          if (xx < 0 || xx >= canvas.w) continue
          const bit = row + px
          if ((font.bits[bit >> 3] >> (bit & 7)) & 1) {
            const p = (yy * canvas.w + xx) * 3
            canvas.buf[p] = col[0]
            canvas.buf[p + 1] = col[1]
            canvas.buf[p + 2] = col[2]
          }
        }
      }
    }
    cx += adv
  }
  return cx - x
}

function drawScaledText (canvas, text, x, y, font, color, scale = 2) {
  const col = rgb(color)
  let cx = x
  for (const ch of String(text ?? '')) {
    const i = glyphIndex(font, ch)
    const adv = advanceOf(font, ch) * scale
    if (i != null) {
      const gx = (i % font.cols) * font.size
      const gy = Math.floor(i / font.cols) * font.size
      for (let py = 0; py < font.size; py++) {
        for (let px = 0; px < font.size; px++) {
          const bit = (gy + py) * font.widthPx + gx + px
          if (!((font.bits[bit >> 3] >> (bit & 7)) & 1)) continue
          for (let sy = 0; sy < scale; sy++) {
            for (let sx = 0; sx < scale; sx++) {
              const xx = Math.floor(cx) + px * scale + sx
              const yy = y + py * scale + sy
              if (xx < 0 || xx >= canvas.w || yy < 0 || yy >= canvas.h) continue
              const p = (yy * canvas.w + xx) * 3
              canvas.buf[p] = col[0]
              canvas.buf[p + 1] = col[1]
              canvas.buf[p + 2] = col[2]
            }
          }
        }
      }
    }
    cx += adv
  }
  return cx - x
}

function trimEllipsis (text, font, maxWidth) {
  let chars = Array.from(String(text ?? ''))
  const dots = font.index.has('…') ? '…' : '...'
  if (measure(text, font) <= maxWidth) return String(text ?? '')
  while (chars.length && measure(chars.join('') + dots, font) > maxWidth) chars = chars.slice(0, -1)
  return chars.join('') + dots
}

function wrapText (text, font, maxWidth, maxLines = 2) {
  const src = String(text ?? '').replace(/\s+/g, ' ').trim()
  if (!src) return { lines: [''], truncated: false }
  let lines = []
  let line = ''
  let width = 0
  for (const ch of src) {
    const adv = advanceOf(font, ch)
    if (line && width + adv > maxWidth) {
      lines.push(line)
      line = ''
      width = 0
    }
    line += ch
    width += adv
  }
  if (line) lines.push(line)
  let truncated = false
  if (lines.length > maxLines) {
    lines = lines.slice(0, maxLines)
    const dots = font.index.has('…') ? '…' : '...'
    let last = lines[maxLines - 1]
    while (last && measure(last + dots, font) > maxWidth) last = Array.from(last).slice(0, -1).join('')
    lines[maxLines - 1] = last + dots
    truncated = true
  }
  return { lines, truncated }
}

function fmtInt (n) {
  return String(Math.round(Number(n))).replace(/\B(?=(\d{3})+(?!\d))/g, ',')
}

function fmtOne (n) {
  return Number.isFinite(n) ? Number(n).toFixed(1) : '—'
}

function shortTime (s) {
  const str = String(s || '')
  return str.length >= 16 ? str.slice(5, 16) : str
}

function formatLocal (iso) {
  const d = iso ? new Date(iso) : new Date()
  const t = Number.isNaN(d.getTime()) ? new Date() : d
  const p = (n) => String(n).padStart(2, '0')
  return `${t.getFullYear()}-${p(t.getMonth() + 1)}-${p(t.getDate())} ${p(t.getHours())}:${p(t.getMinutes())}`
}

function pillWidth (text, font, padX = 18) {
  return Math.ceil(measure(text, font) + padX * 2)
}

function drawPill (cv, text, x, y, font, opts = {}) {
  const padX = opts.padX ?? 18
  const h = opts.height ?? 46
  const w = pillWidth(text, font, padX)
  const bg = opts.bg || THEME.blueSoft
  const border = opts.border || THEME.blueEdge
  const fg = opts.fg || THEME.primaryDark
  if (border) cv.borderRect(x, y, w, h, h / 2, border, bg)
  else cv.roundRect(x, y, w, h, h / 2, bg)
  drawText(cv, text, x + padX, y + (h - font.size) / 2 - 1, font, fg, w - padX * 2)
  return w
}

function drawHeader (cv, data, font, opts = {}) {
  const x = CARD_X
  const y = HEADER_TOP
  const w = CARD_W
  cv.borderRect(x, y, w, HEADER_H, 32, '#E0EDFA', '#FFFFFF')
  cv.roundRect(x, y, 14, HEADER_H, 7, THEME.primary)
  drawText(cv, opts.kicker || '小鱼抽卡记录 · 米游社', x + 34, y + 20, font, THEME.primary)
  drawScaledText(cv, opts.title || '原神抽卡记录', x + 32, y + 54, font, THEME.text, 2)

  const uidText = `UID ${data.uid || ''}`
  const uidW = pillWidth(uidText, font)
  drawPill(cv, uidText, x + w - 24 - uidW, y + 42, font)

  const nick = trimEllipsis(String(data.nickname || '旅行者'), font, 220)
  const nickW = pillWidth(nick, font)
  drawPill(cv, nick, x + w - 24 - nickW, y + 100, font)
}

function drawBackground (cv, H) {
  cv.circle(W - 66, 8, 160, '#DDEEFF')
  cv.circle(W - 310, -66, 92, '#E7F2FF')
  cv.circle(16, H - 46, 154, '#E3F1FF')
}

function metricRate (summary) {
  const den = Number(summary?.den) || 0
  if (!den) return { value: '—', sub: '暂无角色池记录' }
  const wins = Number(summary.wins) || 0
  const losses = Number(summary.losses) || 0
  return { value: `${(wins / den * 100).toFixed(1)}%`, sub: `${wins}胜${losses}歪` }
}

function buildMetrics (data, kind, font) {
  if (kind === 'overview') {
    const s = data.summary || {}
    const rate = metricRate(s)
    const avg = Number.isFinite(s.avg) ? s.avg : null
    return [
      { label: '一共抽了', value: String(s.total ?? 0), unit: '抽', sub: `已读 ${s.seenPools ?? 0} 个池子` },
      { label: '出了五星', value: String(s.fiveTotal ?? 0), unit: '个', sub: '金色小星星' },
      { label: '平均每金', value: avg == null ? '—' : fmtOne(avg), unit: avg == null ? '' : '抽', sub: '所有池子平均' },
      { label: '小保底不歪', value: rate.value, unit: '', sub: rate.sub },
    ]
  }
  const p = data.pool
  const totalText = p.complete ? String(p.total) : `${p.total}+`
  const avg = Number.isFinite(p.avg) ? p.avg : null
  const avgValue = avg == null ? '—' : fmtOne(avg)
  const avgUnit = avg == null ? '' : '抽'
  const avgSub = avg == null ? '还没有可用的五星间隔' : `约 ${fmtInt(avg * 160)} 原石`
  const perUp = Number.isFinite(p.perUp) ? p.perUp : null
  const upValue = perUp == null ? '—' : fmtOne(perUp)
  const upUnit = perUp == null ? '' : '抽'
  const upSub = perUp == null ? '暂无 UP 记录' : `约 ${fmtInt(perUp * 160)} 原石`
  const totalSub = p.complete ? '本池记录' : '按已读记录'
  if (p.gid === '301') {
    const rate = metricRate({ wins: p.wins, losses: p.losses, den: p.wins + p.losses })
    return [
      { label: '小保底不歪', value: rate.value, unit: '', sub: rate.sub },
      { label: '总抽数', value: totalText, unit: '', sub: totalSub },
      { label: '每UP角色花费', value: upValue, unit: upUnit, sub: upSub },
      { label: '五星数量', value: String(p.fiveCount), unit: '金', sub: `四星 ${p.fourCount}` },
    ]
  }
  if (p.gid === '302') {
    return [
      { label: '平均每金', value: avgValue, unit: avgUnit, sub: avgSub },
      { label: '总抽数', value: totalText, unit: '', sub: totalSub },
      { label: '每UP武器花费', value: upValue, unit: upUnit, sub: upSub },
      { label: '五星数量', value: String(p.fiveCount), unit: '金', sub: `四星 ${p.fourCount}` },
    ]
  }
  return [
    { label: '平均每金', value: avgValue, unit: avgUnit, sub: avgSub },
    { label: '总抽数', value: totalText, unit: '', sub: totalSub },
    { label: '五星数量', value: String(p.fiveCount), unit: '金', sub: `四星 ${p.fourCount}` },
    { label: '四星数量', value: String(p.fourCount), unit: '个', sub: `已读 ${p.total} 条` },
  ]
}

const METRIC_GAP = 12
const METRIC_W = Math.floor((INNER_W - METRIC_GAP * 3) / 4)

function drawMetricsTitle (cv, top, title, font) {
  cv.roundRect(CARD_X + INNER_PAD, top + 22, 6, 34, 3, THEME.primary)
  drawText(cv, title, CARD_X + INNER_PAD + 18, top + 20, font, THEME.text)
}

function drawMetricRow (cv, metrics, top, font) {
  const y = top + 78
  for (let i = 0; i < 4; i++) {
    const m = metrics[i]
    if (!m) continue
    const x = CARD_X + INNER_PAD + i * (METRIC_W + METRIC_GAP)
    cv.borderRect(x, y, METRIC_W, METRIC_H, 16, '#E1ECF9', '#FAFDFF')
    drawText(cv, m.label, x + 14, y + 14, font, THEME.muted, METRIC_W - 28)
    const value = String(m.value ?? '—')
    const unit = String(m.unit ?? '')
    const fullW = measure(value, font) * 2 + (unit ? measure(unit, font) + 6 : 0)
    const scale = fullW <= METRIC_W - 28 ? 2 : 1
    const valueY = y + (scale === 2 ? 52 : 70)
    const valueW = drawScaledText(cv, value, x + 14, valueY, font, THEME.text, scale)
    if (unit) drawText(cv, unit, x + 14 + valueW + 6, y + (scale === 2 ? 84 : 74), font, THEME.muted)
    drawText(cv, String(m.sub ?? ''), x + 14, y + 124, font, THEME.muted, METRIC_W - 28)
  }
}

function metricsCard (metrics, title, font) {
  return {
    h: 268,
    draw (cv, top) {
      cv.borderRect(CARD_X, top, CARD_W, 268, 26, THEME.edge, '#FFFFFF')
      drawMetricsTitle(cv, top, title, font)
      drawMetricRow(cv, metrics, top, font)
    },
  }
}

function tileStyle (tile) {
  if (tile.kind === 'pity') {
    return { fill: THEME.greenSoft, edge: THEME.greenEdge, circle: THEME.greenCircle, pull: THEME.green, badgeBg: THEME.green, badgeFg: '#FFFFFF', initial: THEME.green }
  }
  if (tile.off) {
    return { fill: THEME.redSoft, edge: THEME.redEdge, circle: THEME.redCircle, pull: THEME.red, badgeBg: THEME.red, badgeFg: '#FFFFFF', initial: THEME.red }
  }
  if (tile.up) {
    return { fill: THEME.goldSoft, edge: THEME.goldEdge, circle: '#FFEEC9', pull: THEME.goldDeep, badgeBg: '#DF9A1F', badgeFg: '#FFFFFF', initial: THEME.goldDeep }
  }
  return { fill: '#F7FAFF', edge: '#DCE9F8', circle: THEME.circleBlue, pull: THEME.text, badgeBg: '#6D86A6', badgeFg: '#FFFFFF', initial: '#365F95' }
}

function drawTile (cv, tile, x, y, w, h, font, detail) {
  const st = tileStyle(tile)
  cv.borderRect(x, y, w, h, 16, st.edge, st.fill)
  const cx = x + w / 2
  const cy = y + 54
  cv.circle(cx, cy, 32, st.circle)
  const init = tile.initial || '?'
  const initW = measure(init, font) * 2
  drawScaledText(cv, init, cx - initW / 2, cy - 30, font, st.initial, 2)
  if (tile.badge) {
    const bw = Math.max(44, Math.ceil(measure(tile.badge, font) + 20))
    const bx = x + w - bw - 10
    const by = y + 10
    cv.roundRect(bx, by, bw, 36, 18, st.badgeBg)
    drawText(cv, tile.badge, bx + (bw - measure(tile.badge, font)) / 2, by + 3, font, st.badgeFg)
  }
  const nameWrap = wrapText(tile.name, font, w - 16, 2)
  let ny = y + (nameWrap.lines.length === 1 ? 110 : 94)
  for (const line of nameWrap.lines) {
    drawText(cv, line, x + (w - measure(line, font)) / 2, ny, font, '#2B3A50', w - 8)
    ny += LINE_H
  }
  const pull = trimEllipsis(tile.pull, font, w - 16)
  drawText(cv, pull, x + (w - measure(pull, font)) / 2, y + 174, font, st.pull, w - 8)
  if (detail && tile.date) {
    const date = trimEllipsis(tile.date, font, w - 16)
    drawText(cv, date, x + (w - measure(date, font)) / 2, y + 210, font, THEME.muted, w - 8)
  }
}

function drawTileGrid (cv, tiles, x, y, w, h, gap, font, detail, showUp) {
  for (let i = 0; i < tiles.length; i++) {
    const row = Math.floor(i / COLS)
    const col = i % COLS
    const tile = tiles[i]
    if (showUp && tile.up) tile.badge = tile.badge || 'UP'
    drawTile(cv, tile, x + col * (w + gap), y + row * (h + gap), w, h, font, detail)
  }
}

function makeTile (h, gid, opts = {}) {
  const name = String(h.name || '?')
  const pulls = h.exact ? `${h.pulls} 抽` : `${h.pulls}+ 抽`
  const up = opts.kind !== 'pity' && (gid === '301' || gid === '302') && !h.off
  return {
    kind: opts.kind || 'hist',
    initial: Array.from(name)[0] || '?',
    name,
    pull: opts.kind === 'pity' ? `已垫 ${h.pityDisp} 抽` : pulls,
    badge: h.off && opts.kind !== 'pity' ? '歪' : (opts.showUp && up ? 'UP' : ''),
    up,
    off: Boolean(h.off),
    date: opts.kind === 'pity' ? (opts.detail ? '下个五星' : null) : (opts.detail ? shortTime(h.time) : null),
  }
}

function poolDesc (pool) {
  const parts = []
  if (pool.gid === '301') {
    const den = pool.wins + pool.losses
    if (den) parts.push(`小保底不歪 ${(pool.wins / den * 100).toFixed(1)}%（${pool.wins}胜${pool.losses}歪）`)
    else parts.push('角色池还没有歪过记录～')
  }
  if (Number.isFinite(pool.avg)) parts.push(`平均每金 ${pool.avg.toFixed(1)} 抽`)
  if (!pool.complete) parts.push('记录还没翻完，统计可能不全～')
  return parts.join(' · ')
}

function layoutPoolSection (pool, detail, font) {
  const innerX = CARD_X + INNER_PAD
  const desc = poolDesc(pool)
  const descWrap = desc ? wrapText(desc, font, INNER_W, 2) : { lines: [] }
  const descBlock = descWrap.lines.length ? 10 + descWrap.lines.length * LINE_H : 0
  const showUp = !detail
  let hist = detail ? pool.hist.filter((h) => h.exact) : pool.hist
  const histTotal = hist.length
  hist = hist.slice(0, 30)
  const pityTile = { kind: 'pity', initial: '?', name: '当前垫抽', pull: `已垫 ${pool.pityDisp} 抽`, badge: '', off: false, up: false, date: detail ? '下个五星' : null }
  const tiles = pool.total
    ? [pityTile, ...hist.map((h) => makeTile(h, pool.gid, { showUp, detail }))]
    : []
  const tileH = detail ? 254 : 218
  const tileW = Math.floor((INNER_W - (COLS - 1) * TILE_GAP) / COLS)
  const rows = Math.ceil(tiles.length / COLS)
  const tilesH = rows ? rows * tileH + (rows - 1) * TILE_GAP : 0
  const notes = []
  if (pool.total && (pool.gid === '301' || pool.gid === '302') && pool.fiveCount) notes.push('红卡是歪，金卡是出金；绿色是当前已垫抽数')
  if (pool.total && !pool.complete && pool.fiveCount) notes.push('更早的记录没读完，最早一个五星的抽数先不计入～')
  if (histTotal > hist.length) notes.push(`只展示最近 ${hist.length} 个金`)
  const noteWraps = notes.map((n) => wrapText(n, font, INNER_W, 2))
  const notesH = noteWraps.reduce((a, w) => a + w.lines.length * LINE_H, 0) + Math.max(0, noteWraps.length - 1) * 4

  const emptyText = '这个池子还是空白呢～'
  const emptySub = '等小鱼下次来翻，这里就会有啦～'
  const bodyTop = 24 + 48 + descBlock + 14
  const height = 24 + 48 + descBlock + 14 + (tiles.length ? tilesH + (notes.length ? 12 + notesH : 0) : 50) + 24

  return {
    h: height,
    draw (cv, top) {
      cv.borderRect(CARD_X, top, CARD_W, height, 26, THEME.edge, '#FFFFFF')
      const px = innerX
      const py = top + 24
      const style = POOL_STYLES[pool.gid] || { pill: THEME.primary, soft: THEME.soft }
      const pillW = pillWidth(pool.name, font, 16)
      drawPill(cv, pool.name, px, py, font, { bg: style.pill, border: null, fg: '#FFFFFF', padX: 16, height: 48 })
      const meta = `共 ${pool.total} 抽 · ${pool.fiveCount} 金 · 已垫 ${pool.pityDisp} 抽`
      const metaMax = INNER_W - pillW - 24
      const metaText = trimEllipsis(meta, font, metaMax)
      drawText(cv, metaText, px + INNER_W - measure(metaText, font), py + 9, font, THEME.muted)
      let cy = py + 48
      if (descWrap.lines.length) {
        cy += 10
        for (const line of descWrap.lines) {
          drawText(cv, line, px, cy, font, THEME.muted, INNER_W)
          cy += LINE_H
        }
      }
      cy += 14
      if (!tiles.length) {
        drawText(cv, emptyText, px, cy, font, THEME.muted)
        drawText(cv, emptySub, px, cy + 42, font, THEME.muted)
        return
      }
      drawTileGrid(cv, tiles, px, cy, tileW, tileH, TILE_GAP, font, detail, showUp)
      let ny = cy + tilesH + 12
      for (const w of noteWraps) {
        for (const line of w.lines) {
          drawText(cv, line, px, ny, font, THEME.muted, INNER_W)
          ny += LINE_H
        }
        ny += 4
      }
    },
  }
}

function analysisText (pool) {
  if (!pool.fiveCount) return '这个池子还没出过五星，小鱼陪你等～'
  const total = pool.totalToFive
  const up = pool.upCount
  if (pool.gid === '301' || pool.gid === '302') {
    let s = `经分析，你的 ${pool.fiveCount} 个金总花费 ${total} 抽（约 ${fmtInt(total * 160)} 原石），其中包含 ${up} 个限定五星和 ${pool.fiveCount - up} 个常驻五星。`
    if (!pool.complete) s += '更早的记录没读完，平均与不歪率按已读记录估算～'
    return s
  }
  let s = `经分析，你的 ${pool.fiveCount} 个金共花费 ${total} 抽（约 ${fmtInt(total * 160)} 原石）。`
  if (!pool.complete) s += '更早的记录没读完，平均按已读记录估算～'
  return s
}

function layoutHistoryCard (pool, font) {
  const metrics = buildMetrics({ pool }, 'pool', font)
  const analysis = analysisText(pool)
  const analysisWrap = wrapText(analysis, font, INNER_W, 4)
  const analysisH = analysisWrap.lines.length * LINE_H
  const exactHist = pool.hist.filter((h) => h.exact)
  const shown = exactHist.slice(0, 30)
  const pityTile = { kind: 'pity', initial: '?', name: '当前垫抽', pull: `已垫 ${pool.pityDisp} 抽`, badge: '', off: false, up: false, date: '下个五星' }
  const tiles = [pityTile, ...shown.map((h) => makeTile(h, pool.gid, { showUp: false, detail: true }))]
  const tileW = Math.floor((INNER_W - (COLS - 1) * TILE_GAP) / COLS)
  const tileH = 254
  const rows = Math.ceil(tiles.length / COLS)
  const tilesH = rows * tileH + (rows - 1) * TILE_GAP
  const notes = []
  if (pool.gid === '301' || pool.gid === '302') notes.push('红卡是歪，金卡是出金；绿色是当前已垫抽数')
  if (!pool.complete && pool.fiveCount) notes.push('更早的记录没读完，最早一个五星的抽数先不计入～')
  if (exactHist.length > shown.length) notes.push(`只展示最近 ${shown.length} 个金`)
  const noteWraps = notes.map((n) => wrapText(n, font, INNER_W, 2))
  const notesH = noteWraps.reduce((a, w) => a + w.lines.length * LINE_H, 0) + Math.max(0, noteWraps.length - 1) * 4
  const yMetricsOffset = 24 + 44 + 10
  const yAnalysisOffset = yMetricsOffset + METRIC_H + 14
  const yTilesOffset = yAnalysisOffset + analysisH + 16
  const height = yTilesOffset + tilesH + (notes.length ? 12 + notesH : 0) + 24

  return {
    h: height,
    draw (cv, top) {
      cv.borderRect(CARD_X, top, CARD_W, height, 26, '#E3EDF8', '#FFFFFF')
      cv.roundRect(CARD_X + INNER_PAD, top + 22, 6, 34, 3, THEME.primary)
      drawText(cv, '出金历史', CARD_X + INNER_PAD + 18, top + 20, font, THEME.text)
      drawMetricRow(cv, metrics, top, font)
      let ay = top + yAnalysisOffset
      for (const line of analysisWrap.lines) {
        drawText(cv, line, CARD_X + INNER_PAD, ay, font, THEME.text, INNER_W)
        ay += LINE_H
      }
      const tilesTop = top + yTilesOffset
      drawTileGrid(cv, tiles, CARD_X + INNER_PAD, tilesTop, tileW, tileH, TILE_GAP, font, true, false)
      let ny = tilesTop + tilesH + 12
      for (const w of noteWraps) {
        for (const line of w.lines) {
          drawText(cv, line, CARD_X + INNER_PAD, ny, font, THEME.muted, INNER_W)
          ny += LINE_H
        }
        ny += 4
      }
    },
  }
}

function layoutRecentCard (pool, font) {
  const display = pool.records.slice(0, 40)
  const rowH = 54
  const rowGap = 4
  const rowsH = display.length * rowH + Math.max(0, display.length - 1) * rowGap
  const moreNote = pool.total > display.length ? `仅展示最近 ${display.length} 条，共 ${pool.total} 条记录` : ''
  const noteWrap = moreNote ? wrapText(moreNote, font, INNER_W, 1) : null
  const noteH = noteWrap ? 10 + noteWrap.lines.length * LINE_H : 0
  const height = 24 + 44 + 10 + rowsH + noteH + 24
  return {
    h: height,
    draw (cv, top) {
      cv.borderRect(CARD_X, top, CARD_W, height, 26, THEME.edge, '#FFFFFF')
      cv.roundRect(CARD_X + INNER_PAD, top + 22, 6, 34, 3, THEME.primary)
      drawText(cv, '最近记录', CARD_X + INNER_PAD + 18, top + 20, font, THEME.text)
      const meta = `共 ${pool.total} 条`
      drawText(cv, meta, CARD_X + INNER_PAD + INNER_W - measure(meta, font), top + 20, font, THEME.muted)
      let ry = top + 24 + 44 + 10
      for (let i = 0; i < display.length; i++) {
        const r = display[i]
        const x = CARD_X + INNER_PAD
        cv.roundRect(x, ry, INNER_W, rowH, 14, i % 2 ? '#F6FAFF' : '#FBFDFF')
        const rank = Number(r.rank_type) || 3
        const tag = `${rank}星`
        const tagBg = rank === 5 ? '#D9981A' : rank === 4 ? '#8B64D0' : rank === 3 ? '#6898CC' : '#92A4B6'
        const tw = 64
        cv.roundRect(x + 12, ry + 8, tw, 38, 12, tagBg)
        drawText(cv, tag, x + 12 + (tw - measure(tag, font)) / 2, ry + 11, font, '#FFFFFF')
        const name = trimEllipsis(r.name || '?', font, 430)
        drawText(cv, name, x + 88, ry + 12, font, THEME.text, 430)
        const type = trimEllipsis(r.item_type || '', font, 170)
        drawText(cv, type, x + 540, ry + 12, font, THEME.muted, 170)
        const time = shortTime(r.time)
        drawText(cv, time, x + INNER_W - 16 - measure(time, font), ry + 12, font, THEME.muted)
        ry += rowH + rowGap
      }
      if (noteWrap) {
        drawText(cv, noteWrap.lines[0], CARD_X + INNER_PAD, ry + 10, font, THEME.muted, INNER_W)
      }
    },
  }
}

function emptyDetailCard (font) {
  const height = 164
  return {
    h: height,
    draw (cv, top) {
      cv.borderRect(CARD_X, top, CARD_W, height, 26, THEME.edge, '#FFFFFF')
      drawText(cv, '这个池子里还没有抽卡记录', CARD_X + INNER_PAD, top + 44, font, THEME.text)
      drawText(cv, '等小鱼下次来翻，这里就会有啦～', CARD_X + INNER_PAD, top + 92, font, THEME.muted)
    },
  }
}

function drawFooter (cv, y, font, generatedAt, note = '米游社只保留最近 1 年的抽卡记录，更早的小鱼会帮你存着哦', source = '数据来自米游社抽卡记录接口') {
  const noteWrap = wrapText(note, font, CARD_W - 40, 2)
  let cy = y
  for (const line of noteWrap.lines) {
    drawText(cv, line, (W - measure(line, font)) / 2, cy, font, THEME.muted)
    cy += LINE_H
  }
  cy += 14
  const footer = `Created By 小鱼 · ${source} · ${formatLocal(generatedAt)}`
  drawText(cv, footer, (W - measure(footer, font)) / 2, cy, font, THEME.muted)
  return cy + LINE_H
}

/**
 * 渲染原神抽卡记录卡片（总览或单池）。
 * data: see lib/gacha.mjs loadGachaOverview / loadGachaPool
 */
export function renderGachaCard (data) {
  if (!data || typeof data !== 'object') throw new Error('缺少抽卡数据')
  const font = bodyFont()
  const kind = data.kind === 'pool' ? 'pool' : 'overview'
  const blocks = []
  if (kind === 'overview') {
    const metrics = buildMetrics(data, kind, font)
    blocks.push(metricsCard(metrics, '抽卡小总览', font))
    const pools = Array.isArray(data.pools) ? data.pools : []
    for (const p of pools) {
      if (!p) continue
      const show = p.gid === '301' || p.gid === '302' || p.gid === '200' || ((p.gid === '100' || p.gid === '500') && p.fiveCount > 0)
      if (!show) continue
      blocks.push(layoutPoolSection(p, false, font))
    }
  } else if (data.pool && data.pool.total > 0) {
    blocks.push(layoutHistoryCard(data.pool, font))
    blocks.push(layoutRecentCard(data.pool, font))
  } else {
    blocks.push(emptyDetailCard(font))
  }

  let y = HEADER_TOP + HEADER_H + 20
  let bottom = y
  for (const b of blocks) {
    bottom += b.h + CARD_GAP
  }
  bottom -= CARD_GAP
  const footerTop = bottom + 24
  const fontFooterBottom = footerTop + wrapText('米游社只保留最近 1 年的抽卡记录，更早的小鱼会帮你存着哦', font, CARD_W - 40, 2).lines.length * LINE_H + 14 + LINE_H
  const H = fontFooterBottom + 40
  const cv = new Canvas(W, H, THEME.bg)
  drawBackground(cv, H)
  drawHeader(cv, data, font)
  for (const b of blocks) {
    b.draw(cv, y)
    y += b.h + CARD_GAP
  }
  drawFooter(cv, footerTop, font, data.generatedAt)
  return encodePng(W, H, cv.buf)
}

const SR_NOTE = '星铁官方小程序只给五星记录和当前垫抽，没有每抽明细哦'
const SR_LIMITED = new Set(['11', '12', '21', '22'])
const SR_BASE_POOLS = new Set(['11', '12', '1'])
const SR_POOL_STYLES = {
  11: { pill: '#4E7AD8' },
  12: { pill: '#CE8823' },
  1: { pill: '#746DC8' },
  2: { pill: '#2D9B87' },
  21: { pill: '#B8664C' },
  22: { pill: '#9A61B8' },
}

function srRateText (wins, losses) {
  const den = Number(wins) + Number(losses)
  if (!den) return { value: '—', sub: '暂无记录' }
  return { value: `${(wins / den * 100).toFixed(1)}%`, sub: `${wins}胜${losses}歪` }
}

function buildSrMetrics (data, kind) {
  if (kind === 'overview') {
    const s = data.summary || {}
    const rate = srRateText(Number(s.wins) || 0, Number(s.losses) || 0)
    const avg = Number.isFinite(s.avg) ? s.avg : null
    return [
      { label: '一共抽了', value: String(s.total ?? 0), unit: '抽', sub: `已读 ${s.seenPools ?? 0} 个池子` },
      { label: '出了五星', value: String(s.fiveTotal ?? 0), unit: '个', sub: '金色小星星' },
      { label: '平均每金', value: avg == null ? '—' : fmtOne(avg), unit: avg == null ? '' : '抽', sub: '所有池子平均' },
      { label: '小保底不歪', value: rate.value, unit: '', sub: rate.sub },
    ]
  }
  const p = data.pool || {}
  const totalText = p.complete === false ? `${p.total ?? 0}+` : String(p.total ?? 0)
  const avg = Number.isFinite(p.avg) ? p.avg : null
  const rate = srRateText(Number(p.wins) || 0, Number(p.losses) || 0)
  const base = [
    { label: '总抽数', value: totalText, unit: '', sub: p.complete === false ? '按已读记录' : '这个池子' },
    { label: '五星数量', value: String(p.fiveCount ?? 0), unit: '金', sub: '只算已出五星' },
    { label: '平均每金', value: avg == null ? '—' : fmtOne(avg), unit: avg == null ? '' : '抽', sub: '总抽 ÷ 五星' },
    { label: '当前垫抽', value: String(p.pity ?? 0), unit: '抽', sub: '下个五星还差' },
  ]
  if (String(p.gid) === '11') return [{ label: '小保底不歪', value: rate.value, unit: '', sub: rate.sub }, ...base.slice(0, 3)]
  return [base[2], base[0], base[1], base[3]]
}

function srPoolDesc (pool) {
  const parts = []
  const gid = String(pool.gid)
  const wins = Number(pool.wins) || 0
  const losses = Number(pool.losses) || 0
  if (gid === '11' && wins + losses) parts.push(`小保底不歪 ${(wins / (wins + losses) * 100).toFixed(1)}%（${wins}胜${losses}歪）`)
  if (Number.isFinite(pool.avg)) parts.push(`平均每金 ${pool.avg.toFixed(1)} 抽`)
  if (pool.complete === false) parts.push('记录还没翻完，统计可能不全～')
  return parts.join(' · ')
}

function makeSrTile (h, gid) {
  const limited = SR_LIMITED.has(String(gid))
  const up = limited && Boolean(h.is_up)
  const off = limited && !up
  return {
    kind: 'hist',
    initial: Array.from(String(h.name || '?'))[0] || '?',
    name: String(h.name || '?'),
    pull: `${Number(h.pulls) || 0} 抽`,
    badge: off ? '歪' : (up ? 'UP' : ''),
    up,
    off,
    date: null,
  }
}

function layoutSrPoolSection (pool, font) {
  const innerX = CARD_X + INNER_PAD
  const gid = String(pool.gid || '')
  const desc = srPoolDesc(pool)
  const descWrap = desc ? wrapText(desc, font, INNER_W, 2) : { lines: [] }
  const descBlock = descWrap.lines.length ? 10 + descWrap.lines.length * LINE_H : 0
  const records = Array.isArray(pool.records) ? pool.records : []
  const shown = records.slice(0, 30)
  const hasData = records.length > 0 || Number(pool.pity) > 0 || Number(pool.total) > 0
  const tiles = hasData
    ? [
        { kind: 'pity', initial: '?', name: '当前垫抽', pull: `已垫 ${Number(pool.pity) || 0} 抽`, badge: '', up: false, off: false, date: null },
        ...shown.map((h) => makeSrTile(h, gid)),
      ]
    : []
  const tileW = Math.floor((INNER_W - (COLS - 1) * TILE_GAP) / COLS)
  const rows = Math.ceil(tiles.length / COLS)
  const tilesH = rows ? rows * 218 + (rows - 1) * TILE_GAP : 0
  const notes = []
  if (hasData && SR_LIMITED.has(gid)) notes.push('金卡是 UP，红卡是歪；绿色为当前垫抽')
  if (records.length > shown.length) notes.push(`只展示最近 ${shown.length} 个金`)
  if (pool.complete === false) notes.push('更早的记录没读完，统计可能不全～')
  const noteWraps = notes.map((n) => wrapText(n, font, INNER_W, 2))
  const notesH = noteWraps.reduce((a, w) => a + w.lines.length * LINE_H, 0) + Math.max(0, noteWraps.length - 1) * 4
  const bodyTop = 24 + 48 + descBlock + 14
  const height = 24 + 48 + descBlock + 14 + (tiles.length ? tilesH + (notes.length ? 12 + notesH : 0) : 50) + 24

  return {
    h: height,
    draw (cv, top) {
      cv.borderRect(CARD_X, top, CARD_W, height, 26, THEME.edge, '#FFFFFF')
      const px = innerX
      const py = top + 24
      const style = SR_POOL_STYLES[gid] || { pill: THEME.primary }
      const name = String(pool.name || '跃迁')
      const pillW = pillWidth(name, font, 16)
      drawPill(cv, name, px, py, font, { bg: style.pill, border: null, fg: '#FFFFFF', padX: 16, height: 48 })
      const meta = `共 ${Number(pool.total) || 0} 抽 · ${Number(pool.fiveCount) || 0} 金 · 已垫 ${Number(pool.pity) || 0} 抽`
      const metaText = trimEllipsis(meta, font, INNER_W - pillW - 24)
      drawText(cv, metaText, px + INNER_W - measure(metaText, font), py + 9, font, THEME.muted)
      let cy = py + 48
      if (descWrap.lines.length) {
        cy += 10
        for (const line of descWrap.lines) {
          drawText(cv, line, px, cy, font, THEME.muted, INNER_W)
          cy += LINE_H
        }
      }
      cy += 14
      if (!tiles.length) {
        drawText(cv, '这个池子还是空白呢～', px, cy, font, THEME.muted)
        drawText(cv, '等小鱼下次来翻，这里就会有啦～', px, cy + 42, font, THEME.muted)
        return
      }
      drawTileGrid(cv, tiles, px, cy, tileW, 218, TILE_GAP, font, false, false)
      let ny = cy + tilesH + 12
      for (const w of noteWraps) {
        for (const line of w.lines) {
          drawText(cv, line, px, ny, font, THEME.muted, INNER_W)
          ny += LINE_H
        }
        ny += 4
      }
    },
  }
}

/**
 * 渲染崩铁抽卡记录卡片（六池总览或单池）。
 * data: see lib/gacha-sr.mjs loadSrGachaOverview / loadSrGachaPool
 */
export function renderSrGachaCard (data) {
  if (!data || typeof data !== 'object') throw new Error('缺少崩铁抽卡数据')
  const font = bodyFont()
  const kind = data.kind === 'sr-pool' ? 'pool' : 'overview'
  const blocks = []
  if (kind === 'overview') {
    blocks.push(metricsCard(buildSrMetrics(data, kind), '抽卡小总览', font))
    const pools = Array.isArray(data.pools) ? data.pools : []
    for (const p of pools) {
      if (!p) continue
      const gid = String(p.gid)
      const show = SR_BASE_POOLS.has(gid) || ((gid === '2' || gid === '21' || gid === '22') && (Number(p.fiveCount) > 0 || Number(p.pity) > 0))
      if (show) blocks.push(layoutSrPoolSection(p, font))
    }
  } else {
    const p = data.pool && typeof data.pool === 'object' ? data.pool : {}
    blocks.push(metricsCard(buildSrMetrics({ pool: p }, kind), `崩铁抽卡 · ${p.name || '跃迁'}`, font))
    blocks.push(layoutSrPoolSection(p, font))
  }

  let y = HEADER_TOP + HEADER_H + 20
  let bottom = y
  for (const b of blocks) bottom += b.h + CARD_GAP
  bottom -= CARD_GAP
  const footerTop = bottom + 24
  const footerBottom = footerTop + wrapText(SR_NOTE, font, CARD_W - 40, 2).lines.length * LINE_H + 14 + LINE_H
  const H = footerBottom + 40
  const cv = new Canvas(W, H, THEME.bg)
  drawBackground(cv, H)
  drawHeader(cv, data, font, { kicker: '小鱼抽卡记录 · 米游社', title: '崩铁抽卡记录' })
  for (const b of blocks) {
    b.draw(cv, y)
    y += b.h + CARD_GAP
  }
  drawFooter(cv, footerTop, font, data.generatedAt, SR_NOTE)
  return encodePng(W, H, cv.buf)
}

const ZZZ_POOL_STYLES = {
  2001: { pill: '#4E7AD8' },
  3001: { pill: '#CE8823' },
  5001: { pill: '#746DC8' },
  1001: { pill: '#2D9B87' },
  12001: { pill: '#9862C4' },
  13001: { pill: '#C95B7E' },
}
const ZZZ_BASE_POOLS = new Set(['2001', '3001', '5001', '1001'])
const ZZZ_NOTE = '米游社只保留最近 1 年的抽卡记录，更早的小鱼会帮你存着；发「~绝区零抽卡记录 独家/音擎/邦布/常驻/重映/回响」看单个频段～'

function buildZzzMetrics (data, kind) {
  if (kind === 'overview') {
    const s = data.summary || {}
    const avg = Number.isFinite(s.avg) ? s.avg : null
    const rate = Number.isFinite(s.rate) ? s.rate : null
    return [
      { label: '一共抽了', value: String(s.total ?? 0), unit: '抽', sub: `已读 ${s.seenPools ?? 0} 个频段` },
      { label: '出了S信号', value: String(s.sTotal ?? 0), unit: '个', sub: 'S 级记录' },
      { label: '平均每S', value: avg == null ? '—' : fmtOne(avg), unit: avg == null ? '' : '抽', sub: '所有频段平均' },
      { label: 'S 出率', value: rate == null ? '—' : `${rate.toFixed(1)}%`, unit: '', sub: 'S 数 / 总抽数' },
    ]
  }
  const p = data.pool || {}
  const totalText = p.complete === false ? `${p.total ?? 0}+` : String(p.total ?? 0)
  const avg = Number.isFinite(p.avg) ? p.avg : null
  return [
    { label: '总抽数', value: totalText, unit: '', sub: p.complete === false ? '按已读记录' : '这个频段' },
    { label: '出了S信号', value: String(p.sCount ?? 0), unit: '个', sub: 'S 级记录' },
    { label: '平均每S', value: avg == null ? '—' : fmtOne(avg), unit: avg == null ? '' : '抽', sub: '按完整间隔算' },
    { label: '当前垫抽', value: String(p.pityDisp ?? p.pity ?? 0), unit: '抽', sub: '下个 S 还差' },
  ]
}

function zzzPoolDesc (pool) {
  const parts = []
  if (Number.isFinite(pool.avg)) parts.push(`平均每个S ${pool.avg.toFixed(1)} 抽`)
  if (pool.complete === false) parts.push('记录还没翻完，统计可能不全～')
  return parts.join(' · ')
}

function makeZzzTile (h) {
  return {
    kind: 'hist',
    initial: Array.from(String(h.name || '?'))[0] || '?',
    name: String(h.name || '?'),
    pull: h.exact ? `${Number(h.pulls) || 0} 抽` : `${Number(h.pulls) || 0}+ 抽`,
    badge: 'S',
    up: true,
    off: false,
    date: null,
  }
}

function layoutZzzPoolSection (pool, font) {
  const innerX = CARD_X + INNER_PAD
  const gid = String(pool.gid || '')
  const desc = zzzPoolDesc(pool)
  const descWrap = desc ? wrapText(desc, font, INNER_W, 2) : { lines: [] }
  const descBlock = descWrap.lines.length ? 10 + descWrap.lines.length * LINE_H : 0
  const allHist = Array.isArray(pool.hist) ? pool.hist : []
  const shown = allHist.slice(0, 30)
  const hasData = Number(pool.total) > 0 || allHist.length > 0 || Number(pool.pity) > 0
  const tiles = hasData
    ? [
        {
          kind: 'pity', initial: '?', name: '当前垫抽',
          pull: `已垫 ${pool.pityDisp ?? pool.pity ?? 0} 抽`,
          badge: '', up: false, off: false, date: null,
        },
        ...shown.map(makeZzzTile),
      ]
    : []
  const tileW = Math.floor((INNER_W - (COLS - 1) * TILE_GAP) / COLS)
  const rows = Math.ceil(tiles.length / COLS)
  const tilesH = rows ? rows * 218 + (rows - 1) * TILE_GAP : 0
  const notes = []
  if (hasData && allHist.length === 0) notes.push('还没见到 S 级信号，小鱼继续帮你攒运气～')
  if (allHist.length > shown.length) notes.push(`只展示最近 ${shown.length} 个 S`)
  if (pool.complete === false) notes.push('更早的记录没读完，统计可能不全～')
  const noteWraps = notes.map((n) => wrapText(n, font, INNER_W, 2))
  const notesH = noteWraps.reduce((a, w) => a + w.lines.length * LINE_H, 0) + Math.max(0, noteWraps.length - 1) * 4
  const height = 24 + 48 + descBlock + 14 + (tiles.length ? tilesH + (notes.length ? 12 + notesH : 0) : 50) + 24

  return {
    h: height,
    draw (cv, top) {
      cv.borderRect(CARD_X, top, CARD_W, height, 26, THEME.edge, '#FFFFFF')
      const px = innerX
      const py = top + 24
      const style = ZZZ_POOL_STYLES[gid] || { pill: THEME.primary }
      const name = String(pool.name || '频段')
      const pillW = pillWidth(name, font, 16)
      drawPill(cv, name, px, py, font, { bg: style.pill, border: null, fg: '#FFFFFF', padX: 16, height: 48 })
      const meta = `共 ${Number(pool.total) || 0} 抽 · S ${Number(pool.sCount) || 0} 个 · 已垫 ${pool.pityDisp ?? pool.pity ?? 0} 抽`
      const metaText = trimEllipsis(meta, font, INNER_W - pillW - 24)
      drawText(cv, metaText, px + INNER_W - measure(metaText, font), py + 9, font, THEME.muted)
      let cy = py + 48
      if (descWrap.lines.length) {
        cy += 10
        for (const line of descWrap.lines) {
          drawText(cv, line, px, cy, font, THEME.muted, INNER_W)
          cy += LINE_H
        }
      }
      cy += 14
      if (!tiles.length) {
        drawText(cv, '还没抽过这个频段呢～', px, cy, font, THEME.muted)
        drawText(cv, '等小鱼下次来翻，这里就会有啦～', px, cy + 42, font, THEME.muted)
        return
      }
      drawTileGrid(cv, tiles, px, cy, tileW, 218, TILE_GAP, font, false, false)
      let ny = cy + tilesH + 12
      for (const w of noteWraps) {
        for (const line of w.lines) {
          drawText(cv, line, px, ny, font, THEME.muted, INNER_W)
          ny += LINE_H
        }
        ny += 4
      }
    },
  }
}

/**
 * 渲染绝区零抽卡记录卡片（六频段总览或单频段）。
 * data: see lib/gacha-zzz.mjs loadZzzGachaOverview / loadZzzGachaPool
 */
export function renderZzzGachaCard (data) {
  if (!data || typeof data !== 'object') throw new Error('缺少绝区零抽卡数据')
  const font = bodyFont()
  const kind = data.kind === 'zzz-pool' ? 'pool' : 'overview'
  const blocks = []
  if (kind === 'overview') {
    blocks.push(metricsCard(buildZzzMetrics(data, kind), '抽卡小总览', font))
    const pools = Array.isArray(data.pools) ? data.pools : []
    for (const p of pools) {
      if (!p) continue
      const gid = String(p.gid)
      const show = ZZZ_BASE_POOLS.has(gid)
        || ((gid === '12001' || gid === '13001') && (Number(p.total) > 0 || Number(p.sCount) > 0))
      if (show) blocks.push(layoutZzzPoolSection(p, font))
    }
  } else {
    const p = data.pool && typeof data.pool === 'object' ? data.pool : {}
    blocks.push(metricsCard(buildZzzMetrics({ pool: p }, kind), `绝区零抽卡 · ${p.name || '频段'}`, font))
    blocks.push(layoutZzzPoolSection(p, font))
  }

  let y = HEADER_TOP + HEADER_H + 20
  let bottom = y
  for (const b of blocks) bottom += b.h + CARD_GAP
  bottom -= CARD_GAP
  const footerTop = bottom + 24
  const footerBottom = footerTop + wrapText(ZZZ_NOTE, font, CARD_W - 40, 2).lines.length * LINE_H + 14 + LINE_H
  const H = footerBottom + 40
  const cv = new Canvas(W, H, THEME.bg)
  drawBackground(cv, H)
  drawHeader(cv, data, font, { kicker: '小鱼抽卡记录 · 米游社', title: '绝区零抽卡记录' })
  for (const b of blocks) {
    b.draw(cv, y)
    y += b.h + CARD_GAP
  }
  drawFooter(cv, footerTop, font, data.generatedAt, ZZZ_NOTE)
  return encodePng(W, H, cv.buf)
}

// 供角色名片等纯文字卡片复用的基础绘制原语；不影响抽卡卡片本身的行为。
export {
  THEME,
  Canvas,
  bodyFont,
  drawText,
  drawScaledText,
  measure,
  trimEllipsis,
  wrapText,
  fmtInt,
  drawHeader,
  drawBackground,
  drawFooter,
}
