import fs from 'node:fs'
import path from 'node:path'
import zlib from 'node:zlib'
import { fileURLToPath } from 'node:url'

const HERE = path.dirname(fileURLToPath(import.meta.url))
const ASSETS = path.join(HERE, '..', 'assets')

export const THEMES = {
  bilibili: { bg: '#F4FAFF', soft: '#E1F3FF', primary: '#00AEEC', dark: '#07698F', text: '#1B2A38', muted: '#6B8195', gold: '#FF7A45' },
  zhihu: { bg: '#F4F8FF', soft: '#E3EDFF', primary: '#056DE8', dark: '#0B4AA8', text: '#1D2738', muted: '#6C7D97', gold: '#FF8A3D' },
}

function rgb (hex) {
  const h = String(hex).replace('#', '')
  return Buffer.from([parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16)])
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
    for (let yy = Math.max(0, Math.floor(y)); yy < Math.min(this.h, Math.floor(y + h)); yy++) this.span(x, yy, w, col)
  }

  roundRect (x, y, w, h, r, c) {
    const col = rgb(c)
    const rr = Math.max(0, Math.min(r, w / 2, h / 2))
    const y0 = Math.max(0, Math.floor(y))
    const y1 = Math.min(this.h, Math.floor(y + h))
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

let FONTS = null
function fonts () {
  if (!FONTS) FONTS = { body: loadFont('font-body'), head: loadFont('font-head') }
  return FONTS
}

function advanceOf (font, ch) {
  const i = font.index.get(ch)
  return i == null ? font.size : font.advances[i]
}

function measure (text, font) {
  let w = 0
  for (const ch of text) w += advanceOf(font, ch)
  return w
}

function drawText (canvas, text, x, y, font, color, maxWidth = Infinity) {
  const col = rgb(color)
  let cx = x
  for (const ch of text) {
    const i = font.index.get(ch)
    const adv = advanceOf(font, ch)
    if (cx + adv > x + maxWidth + 0.5) break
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

function wrapText (text, font, maxWidth, maxLines = 2) {
  const src = String(text || '').replace(/\s+/g, ' ').trim()
  const lines = []
  let line = ''
  let width = 0
  for (const ch of src) {
    const adv = advanceOf(font, ch)
    if (width + adv > maxWidth && line) {
      lines.push(line)
      line = ''
      width = 0
      if (lines.length >= maxLines) break
    }
    line += ch
    width += adv
  }
  if (line && lines.length < maxLines) lines.push(line)
  const consumed = lines.join('').length
  if (Array.from(src).length > consumed || lines.length > maxLines) {
    let last = lines[lines.length - 1] || ''
    while (last && measure(last + '…', font) > maxWidth) last = Array.from(last).slice(0, -1).join('')
    lines[lines.length - 1] = last + '…'
  }
  return lines.length ? lines : ['']
}

function drawScaledText (canvas, text, x, y, font, color, scale = 2) {
  const col = rgb(color)
  let cx = x
  for (const ch of text) {
    const i = font.index.get(ch)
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

export function formatHotCount (value) {
  const n = Number(value)
  if (!Number.isFinite(n) || n < 0) return ''
  if (n >= 100000000) return `${Math.round(n / 100000000)}亿`
  if (n >= 10000) return `${Math.round(n / 10000)}万`
  return String(Math.round(n))
}

/**
 * Render one hot-list card (Bilibili or Zhihu) as a pure-Node PNG.
 * data: { source, title, badge, items: [{ rank?, title, hot?, error? }], dateText, stampText }
 */
export function renderHotCard (data) {
  const source = data.source === 'zhihu' ? 'zhihu' : 'bilibili'
  const theme = THEMES[source]
  const F = fonts()
  const W = 1200
  const PAD = 54
  const CW = W - PAD * 2
  const items = (Array.isArray(data.items) ? data.items : []).slice(0, 10)
  const rows = items.map((it, i) => {
    const error = Boolean(it.error)
    const rank = it.rank ?? i + 1
    const hot = it.hot ? String(it.hot) : ''
    const hotW = hot ? Math.ceil(measure(hot, F.body)) : 0
    const contentX = error ? PAD + 28 : PAD + 66
    const titleMax = Math.max(200, CW - (contentX - PAD) - 30 - (hotW ? hotW + 38 : 0))
    const lines = error ? [String(it.title || '暂时没有数据')] : wrapText(it.title || '（无标题）', F.body, titleMax, 2)
    return { error, rank, hot, hotW, lines, h: Math.max(92, 24 + lines.length * 38 + 20) }
  })
  if (!rows.length) rows.push({ error: true, rank: 0, hot: '', hotW: 0, lines: ['这会儿没有热榜数据'], h: 92 })

  let y = 312
  for (const r of rows) y += r.h + 14
  const H = y + 76
  const cv = new Canvas(W, H, theme.bg)
  cv.circle(W - 70, 26, 160, theme.soft)
  cv.circle(W - 300, -54, 96, theme.soft)
  cv.circle(24, H - 42, 150, theme.soft)

  const headerH = 230
  cv.roundRect(36, 34, W - 72, headerH, 32, '#FFFFFF')
  cv.roundRect(36, 34, 14, headerH, 7, theme.primary)

  const label = `小鱼热搜 · ${source === 'bilibili' ? 'B站' : '知乎'}`
  drawText(cv, label, 76, 58, F.body, theme.primary)
  drawScaledText(cv, data.title || (source === 'bilibili' ? 'B站热搜' : '知乎热搜'), 74, 96, F.body, theme.text, 2)

  const badge = data.badge || (source === 'bilibili' ? '综合热门' : '实时热榜')
  const badgeW = Math.ceil(measure(badge, F.body) + 48)
  const badgeX = W - 74 - badgeW
  cv.roundRect(badgeX, 62, badgeW, 56, 28, theme.primary)
  drawText(cv, badge, badgeX + 24, 75, F.body, '#FFFFFF')

  const dateText = data.dateText || ''
  const stampText = data.stampText || ''
  drawText(cv, dateText, 76, 192, F.body, theme.muted)
  if (stampText) {
    const upd = `更新 ${stampText}`
    drawText(cv, upd, W - 74 - measure(upd, F.body), 192, F.body, theme.muted)
  }

  let cy = 312
  for (const r of rows) {
    cv.borderRect(PAD, cy, CW, r.h, 18, '#E3EAF6', '#FFFFFF')
    if (r.error) {
      drawText(cv, r.lines[0], PAD + 28, cy + 26, F.body, theme.muted, CW - 56)
    } else {
      const medal = r.rank === 1 ? '#FF5C7A' : r.rank === 2 ? '#FF8A3D' : r.rank === 3 ? '#F2B233' : null
      const bc = medal || theme.soft
      const tc = medal ? '#FFFFFF' : theme.primary
      cv.circle(PAD + 34, cy + 46, 20, bc)
      const num = String(r.rank)
      drawText(cv, num, PAD + 34 - measure(num, F.body) / 2, cy + 30, F.body, tc)
      const contentX = PAD + 66
      for (let i = 0; i < r.lines.length; i++) {
        drawText(cv, r.lines[i], contentX, cy + 18 + i * 38, F.body, theme.text)
      }
      if (r.hot) drawText(cv, r.hot, PAD + CW - 26 - r.hotW, cy + 18, F.body, theme.muted)
    }
    cy += r.h + 14
  }

  const foot = `小鱼热搜 · 数据来自 ${source === 'bilibili' ? 'B站' : '知乎'} · 仅供参考`
  drawText(cv, foot, (W - measure(foot, F.body)) / 2, H - 48, F.body, theme.muted)
  return encodePng(W, H, cv.buf)
}
