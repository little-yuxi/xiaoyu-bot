import zlib from 'node:zlib'
import { encode } from './uqr.mjs'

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
  const rowLen = width * 3 + 1
  const raw = Buffer.alloc(rowLen * height)
  for (let y = 0; y < height; y++) {
    raw[y * rowLen] = 0
    rgbBuf.copy(raw, y * rowLen + 1, y * width * 3, (y + 1) * width * 3)
  }
  const idat = zlib.deflateSync(raw, { level: 9 })
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A]),
    pngChunk('IHDR', ihdr),
    pngChunk('IDAT', idat),
    pngChunk('IEND', Buffer.alloc(0)),
  ])
}

/**
 * 生成白底黑码的二维码 PNG。二维码内容只在内存中用于本次登录，不写磁盘、不打印。
 * @param {string} text 二维码内容（米游社登录 url）
 * @param {{size?: number, ecc?: 'L'|'M'|'Q'|'H', border?: number}} opts
 */
export function renderQrPng (text, opts = {}) {
  const size = Math.max(160, Math.min(1600, Math.floor(Number(opts.size) || 720)))
  const ecc = ['L', 'M', 'Q', 'H'].includes(opts.ecc) ? opts.ecc : 'M'
  const border = Number.isFinite(Number(opts.border)) ? Math.max(0, Math.min(16, Math.floor(Number(opts.border)))) : 4
  const qr = encode(String(text), { ecc, border })
  const n = qr.size
  const scale = Math.max(3, Math.floor(size / n))
  const px = n * scale
  const rgb = Buffer.alloc(px * px * 3, 255)
  for (let my = 0; my < n; my++) {
    for (let mx = 0; mx < n; mx++) {
      if (!qr.data[my][mx]) continue
      for (let dy = 0; dy < scale; dy++) {
        const y = my * scale + dy
        const row = y * px * 3
        rgb.fill(0, row + mx * scale * 3, row + (mx + 1) * scale * 3)
      }
    }
  }
  return { buffer: encodePng(px, px, rgb), width: px, height: px, modules: n, version: qr.version, border }
}
