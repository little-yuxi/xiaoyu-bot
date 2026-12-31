import fs from 'node:fs'
import path from 'node:path'
import zlib from 'node:zlib'
import { fileURLToPath } from 'node:url'

const HERE = path.dirname(fileURLToPath(import.meta.url))
const ASSETS = path.join(HERE, '..', '..', 'assets', 'calendar')
const DAY = 86400000

const THEMES = {
  gs: { bg: '#F5F9FF', soft: '#E7F0FF', primary: '#5B8DEF', dark: '#3157A8', text: '#24324A', muted: '#7384A0' },
  sr: { bg: '#F8F6FF', soft: '#ECE6FF', primary: '#7C5CE7', dark: '#5A3FC0', text: '#2A2447', muted: '#7B7199' },
  zzz: { bg: '#F3FBFA', soft: '#DDF6F2', primary: '#12B5A5', dark: '#0B7F75', text: '#18333D', muted: '#6A8B90' },
  xbgd: { bg: '#F8FCF6', soft: '#E6F7E3', primary: '#62A85A', dark: '#3E7B3A', text: '#25402B', muted: '#75907A' },
}

function rgb (hex) {
  const h = hex.replace('#', '')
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
    this.fill = this.buf.fill.bind(this.buf)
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
  const full = Array.from(src)
  if (full.length > consumed || lines.length > maxLines) {
    let last = lines[lines.length - 1] || ''
    while (last && measure(last + '…', font) > maxWidth) last = Array.from(last).slice(0, -1).join('')
    lines[lines.length - 1] = last + '…'
  }
  return lines.length ? lines : ['']
}

function rangeText (data) {
  const s = String(data.startText || '').slice(5, 10)
  const e = String(data.endText || '').slice(5, 10)
  return s && e ? `${s} ~ ${e}` : ''
}

export function renderCalendarCard (data) {
  const theme = THEMES[data.game] || THEMES.gs
  const F = fonts()
  const W = 1200
  const PAD = 54
  const CW = W - PAD * 2
  const TITLE_MAX = CW - 60
  const nowMs = data.nowMs || Date.now()

  const sections = []
  for (const cat of data.categories || []) {
    const items = (cat.items || []).filter((it) => it && it.title)
    if (!items.length) continue
    const rows = items.map((it) => {
      let status = '即将开始'
      let chip = '#8A9AB5'
      if (it.ongoing) {
        if (String(it.label || '').includes('常驻')) status = '常驻开放'
        else if (it.endMs && it.endMs - nowMs <= 3 * DAY) status = '快结束啦'
        else status = '进行中'
        chip = status === '快结束啦' ? '#EE9A45' : theme.primary
      }
      const chipW = Math.ceil(measure(status, F.body) + 32)
      const titleMax = Math.max(300, CW - 60 - chipW - 22)
      const lines = wrapText(it.title, F.body, titleMax, 2)
      const h = 92 + (lines.length - 1) * 38
      return { it, status, chip, chipW, lines, h }
    })
    sections.push({ label: cat.label, rows })
  }

  let y = 372
  for (const sec of sections) {
    y += 48
    for (const r of sec.rows) y += r.h + 14
    y += 16
  }
  const H = y + 62
  const cv = new Canvas(W, H, theme.bg)
  cv.circle(W - 70, 26, 160, theme.soft)
  cv.circle(W - 300, -54, 96, theme.soft)
  cv.circle(24, H - 40, 150, theme.soft)

  cv.roundRect(36, 34, W - 72, 220, 32, '#FFFFFF')
  cv.roundRect(36, 34, 14, 220, 7, theme.primary)
  const label = `小鱼日历 · ${data.name || ''}`
  drawText(cv, label, 76, 58, F.body, theme.primary)
  drawText(cv, `${data.name || ''}日历`, 74, 96, F.head, theme.text)
  const rng = rangeText(data)
  if (rng) drawText(cv, `本期 ${rng}`, 76, 168, F.body, theme.muted)
  const upd = `更新 ${String(data.nowText || '').slice(5, 16)}`
  drawText(cv, upd, W - 74 - measure(upd, F.body), 168, F.body, theme.muted)

  const stats = [
    { label: `进行中 ${data.summary?.ongoing?.length || 0}`, color: theme.primary },
    { label: `快结束 ${data.summary?.endingSoon?.length || 0}`, color: '#EE9A45' },
    { label: `即将开始 ${data.summary?.upcoming?.length || 0}`, color: '#8A9AB5' },
  ]
  let sx = PAD
  for (const s of stats) {
    const w = Math.ceil(measure(s.label, F.body) + 52)
    cv.roundRect(sx, 278, w, 60, 30, s.color)
    drawText(cv, s.label, sx + 26, 293, F.body, '#FFFFFF')
    sx += w + 18
  }

  let cy = 372
  for (const sec of sections) {
    cv.roundRect(PAD, cy + 6, 8, 28, 4, theme.primary)
    drawText(cv, sec.label || '', PAD + 22, cy, F.body, theme.text)
    cy += 48
    for (const r of sec.rows) {
      const { it, status, chip, chipW, lines, h } = r
      cv.borderRect(PAD, cy, CW, h, 18, '#E5EAF5', '#FFFFFF')
      cv.roundRect(PAD, cy + 14, 8, h - 28, 4, theme.primary)
      const chipX = PAD + CW - 24 - chipW
      cv.roundRect(chipX, cy + 16, chipW, 38, 19, chip)
      drawText(cv, status, chipX + 16, cy + 20, F.body, '#FFFFFF')
      for (let i = 0; i < lines.length; i++) {
        drawText(cv, lines[i], PAD + 30, cy + 12 + i * 38, F.body, theme.text)
      }
      const dates = `${it.start || ''} ~ ${it.end || ''}`
      drawText(cv, dates, PAD + 30, cy + h - 38, F.body, theme.muted)
      cy += h + 14
    }
    cy += 16
  }

  const foot = '小鱼日历 · 数据来自米游社官方公告 · 以游戏内为准'
  drawText(cv, foot, (W - measure(foot, F.body)) / 2, H - 44, F.body, theme.muted)
  return encodePng(W, H, cv.buf)
}
