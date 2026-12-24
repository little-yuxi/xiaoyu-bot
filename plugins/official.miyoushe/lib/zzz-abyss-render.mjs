import {
  THEME,
  Canvas,
  bodyFont,
  encodePng,
  drawText,
  drawScaledText,
  measure,
  trimEllipsis,
  wrapText,
  fmtInt,
  drawHeader,
  drawBackground,
  drawFooter,
} from './gacha-render.mjs'
import { ZZZ_ABYSS_LAYERS, zzzAbyssNoDataText } from './zzz-abyss.mjs'

const W = 1200
const CARD_X = 42
const CARD_W = W - CARD_X * 2
const INNER_PAD = 24
const INNER_W = CARD_W - INNER_PAD * 2
const LINE_H = 38
const HEADER_TOP = 34
const HEADER_H = 186
const CARD_GAP = 20
const NOTE = '式舆防卫战战绩来自米游社，每期更新后刷新一下哦；仅展示公开战绩，纯文字卡片不附带游戏图标。'
const SOURCE = '数据来自米游社 · 绝区零式舆防卫战'
const REGION_NAMES = { prod_gf_cn: '官服', prod_qd_cn: 'B服' }

function isObject (v) {
  return Boolean(v) && typeof v === 'object' && !Array.isArray(v)
}

function hasValue (v) {
  return v !== null && v !== undefined && v !== ''
}

function num (v, fallback = 0) {
  const n = Number(v)
  return Number.isFinite(n) ? n : fallback
}

function finiteOrNull (v) {
  if (!hasValue(v)) return null
  const n = Number(v)
  return Number.isFinite(n) ? n : null
}

function pad2 (n) {
  return String(Math.trunc(num(n))).padStart(2, '0')
}

function timeParts (value) {
  if (isObject(value) && value.year !== undefined) {
    return {
      year: Math.trunc(num(value.year)),
      month: Math.trunc(num(value.month)),
      day: Math.trunc(num(value.day)),
      hour: Math.trunc(num(value.hour ?? 0)),
      minute: Math.trunc(num(value.minute ?? 0)),
    }
  }
  const n = Number(value)
  if (Number.isFinite(n) && n > 0) {
    const d = new Date(n * 1000 + 8 * 3600 * 1000)
    return {
      year: d.getUTCFullYear(),
      month: d.getUTCMonth() + 1,
      day: d.getUTCDate(),
      hour: d.getUTCHours(),
      minute: d.getUTCMinutes(),
    }
  }
  return null
}

function fmtTime (value) {
  const p = timeParts(value)
  return p ? `${pad2(p.month)}-${pad2(p.day)} ${pad2(p.hour)}:${pad2(p.minute)}` : ''
}

function fmtPeriodPoint (value) {
  const p = timeParts(value)
  return p ? `${p.year}.${p.month}.${p.day} ${pad2(p.hour)}:${pad2(p.minute)}` : ''
}

function fmtPeriod (begin, end) {
  const a = fmtPeriodPoint(begin)
  const b = fmtPeriodPoint(end)
  if (a && b) return `${a} – ${b}`
  return a || b
}

function bufferTitle (buffer) {
  if (!buffer) return ''
  if (typeof buffer === 'string') return buffer.trim()
  if (isObject(buffer)) return String(buffer.title || buffer.name || '').trim()
  return ''
}

function ratingText (value) {
  return String(value ?? '').trim()
}

function ratingStyle (rating) {
  const r = ratingText(rating).toUpperCase()
  if (r.startsWith('S')) return { bg: THEME.goldSoft, edge: THEME.goldEdge, fg: THEME.goldDeep }
  if (r.startsWith('A')) return { bg: THEME.greenSoft, edge: THEME.greenEdge, fg: THEME.green }
  if (r.startsWith('B')) return { bg: THEME.blueSoft, edge: THEME.blueEdge, fg: THEME.primaryDark }
  return { bg: '#F4F7FB', edge: '#DCE5F0', fg: THEME.muted }
}

function avatarLabel (a, index) {
  const name = String(a?.name_mi18n || a?.role_name || a?.avatar_name || a?.name || '').trim()
  const rank = Math.trunc(num(a?.rank, 0))
  const lv = hasValue(a?.level) ? `Lv.${a.level}` : ''
  if (name) return `${name}${rank > 0 ? ` ${rank}画` : ''}${lv ? ` ${lv}` : ''}`
  const bits = []
  if (rank > 0) bits.push(`${rank}画`)
  if (lv) bits.push(lv)
  return `代理人${index + 1}${bits.length ? `（${bits.join(' · ')}）` : ''}`
}

function teamText (avatars, buddy) {
  const parts = (Array.isArray(avatars) ? avatars : [])
    .filter(isObject)
    .map((a, i) => avatarLabel(a, i))
  if (isObject(buddy) && (buddy.id !== undefined || buddy.bangboo_rectangle_url)) {
    parts.push(hasValue(buddy.level) ? `邦布 Lv.${buddy.level}` : '邦布')
  }
  return parts.join(' · ')
}

function wrappedLines (prefix, value, font, maxWidth, maxLines = 3) {
  const text = `${prefix}${String(value || '—')}`
  const wrapped = wrapText(text, font, maxWidth, maxLines)
  const lines = wrapped.lines
  if (wrapped.truncated && lines.length) {
    let last = lines[lines.length - 1]
    const dots = font.index.has('…') ? '…' : '...'
    while (last && measure(last + dots, font) > maxWidth) last = Array.from(last).slice(0, -1).join('')
    lines[lines.length - 1] = last + dots
  }
  return lines
}

/** 队伍按「 · 」分项换行，避免把「邦布 Lv.60」从中间拆开。 */
function teamWrappedLines (prefix, value, font, maxWidth, maxLines = 3) {
  const parts = String(value || '').split(' · ').filter(Boolean)
  if (!parts.length) return wrappedLines(prefix, '—', font, maxWidth, maxLines)
  const lines = []
  let cur = ''
  for (const part of parts) {
    const candidate = cur
      ? `${cur} · ${part}`
      : `${lines.length ? '' : prefix}${part}`
    if (measure(candidate, font) <= maxWidth) {
      cur = candidate
      continue
    }
    if (cur) {
      lines.push(cur)
      cur = part
      continue
    }
    const wrapped = wrapText(candidate, font, maxWidth, Math.max(1, maxLines - lines.length))
    for (const line of wrapped.lines) lines.push(line)
    cur = ''
  }
  if (cur) lines.push(cur)
  if (lines.length <= maxLines) return lines
  const kept = lines.slice(0, maxLines)
  const dots = font.index.has('…') ? '…' : '...'
  let last = kept[kept.length - 1]
  while (last && measure(last + dots, font) > maxWidth) last = Array.from(last).slice(0, -1).join('')
  kept[kept.length - 1] = last + dots
  return kept
}

function roomView (room, index) {
  const buffer = bufferTitle(room?.buffer)
  return {
    index,
    rating: ratingText(room?.rating),
    score: finiteOrNull(room?.score),
    maxScore: finiteOrNull(room?.max_score),
    time: fmtTime(room?.challenge_time),
    buffer,
    team: teamText(room?.avatar_list, room?.buddy),
  }
}

/** 把式舆防卫战接口数据整理成可测试的只读视图。 */
export function buildZzzAbyssView (info) {
  if (!isObject(info) || !isObject(info.data)) throw new Error('缺少绝区零式舆防卫战数据')
  const data = info.data
  const h = isObject(data.hadal_info_v2) ? data.hadal_info_v2 : {}
  const brief = isObject(h.brief) ? h.brief : {}
  const period = info.period === 'prev' ? 'prev' : 'current'
  const periodWord = period === 'prev' ? '上期' : '本期'
  const range = fmtPeriod(h.hadal_begin_time, h.hadal_end_time)
  const periodText = range ? `${range} · ${periodWord}` : `式舆防卫战 · ${periodWord}`

  const layers = []
  for (const def of ZZZ_ABYSS_LAYERS) {
    const layer = isObject(h[def.key]) ? h[def.key] : null
    const rooms = (Array.isArray(layer?.layer_challenge_info_list) ? layer.layer_challenge_info_list : [])
      .filter(isObject)
    if (!rooms.length) continue
    if (def.key === 'fitfh_layer_detail') {
      layers.push({
        key: def.key,
        label: def.label,
        kind: 'fifth',
        count: rooms.length,
        rooms: rooms.map((room, i) => roomView(room, i + 1)),
      })
    } else {
      const firstRoomTime = rooms.map((r) => fmtTime(r.challenge_time)).find(Boolean) || ''
      layers.push({
        key: def.key,
        label: def.label,
        kind: 'layer',
        rating: ratingText(layer?.rating),
        time: fmtTime(layer?.challenge_time) || firstRoomTime,
        buffer: bufferTitle(layer?.buffer),
        lineups: rooms.map((room, i) => ({
          index: i + 1,
          time: fmtTime(room?.challenge_time),
          rating: ratingText(room?.rating),
          team: teamText(room?.avatar_list, room?.buddy),
        })),
      })
    }
  }

  const hasAny = Object.keys(brief).length > 0 || layers.length > 0
  if (!hasAny) {
    return {
      kind: 'zzz-abyss',
      title: '绝区零式舆防卫战',
      uid: String(info.uid || ''),
      region: String(info.region || ''),
      regionName: REGION_NAMES[info.region] || String(info.region || '官服'),
      target: Boolean(info.target),
      nickname: String(info.nickname || data.nick_name || '绝区零绳匠'),
      level: info.level ?? null,
      period,
      periodWord,
      periodText,
      generatedAt: info.generatedAt || new Date().toISOString(),
      empty: true,
      emptyMessage: zzzAbyssNoDataText(period),
      overview: null,
      layers: [],
    }
  }

  const score = finiteOrNull(brief.score)
  const maxScoreRaw = finiteOrNull(brief.max_score)
  const maxScore = maxScoreRaw && maxScoreRaw > 0 ? maxScoreRaw : 150000
  const rankPercent = finiteOrNull(brief.rank_percent)
  const pct = score === null ? 0 : Math.max(0, Math.min(100, (score / maxScore) * 100))
  const passFifth = Boolean(h.pass_fifth_floor)
  const stateText = passFifth ? '已通关第五防线' : '还没通关第五防线'

  return {
    kind: 'zzz-abyss',
    title: '绝区零式舆防卫战',
    uid: String(info.uid || ''),
    region: String(info.region || ''),
    regionName: REGION_NAMES[info.region] || String(info.region || '官服'),
    target: Boolean(info.target),
    nickname: String(info.nickname || data.nick_name || '绝区零绳匠'),
    level: info.level ?? null,
    period,
    periodWord,
    periodText,
    generatedAt: info.generatedAt || new Date().toISOString(),
    empty: false,
    emptyMessage: '',
    overview: {
      rating: ratingText(brief.rating),
      score,
      maxScore,
      rankPercent,
      pct,
      passFifth,
      stateText,
      layerCount: layers.length,
    },
    layers,
  }
}

function sectionTitle (cv, top, title, right, font) {
  cv.roundRect(CARD_X + INNER_PAD, top + 22, 6, 34, 3, THEME.primary)
  drawText(cv, title, CARD_X + INNER_PAD + 18, top + 20, font, THEME.text)
  if (right) {
    const maxRight = INNER_W - measure(title, font) - 36
    const text = trimEllipsis(String(right), font, Math.max(80, maxRight))
    const rw = measure(text, font)
    drawText(cv, text, CARD_X + CARD_W - INNER_PAD - rw, top + 22, font, THEME.muted)
  }
}

function drawRatingBadge (cv, rating, x, y, font, height = 42) {
  const text = ratingText(rating)
  if (!text) return 0
  const st = ratingStyle(text)
  const w = Math.max(58, Math.ceil(measure(text, font) + 34))
  cv.borderRect(x, y, w, height, height / 2, st.edge, st.bg)
  drawText(cv, text, x + (w - measure(text, font)) / 2, y + (height - font.size) / 2 - 1, font, st.fg)
  return w
}

function overviewCard (view, font) {
  const ov = view.overview
  const h = 254
  return {
    h,
    draw (cv, top) {
      cv.borderRect(CARD_X, top, CARD_W, h, 26, THEME.edge, '#FFFFFF')
      sectionTitle(cv, top, '式舆总览', view.periodText, font)
      const x = CARD_X + INNER_PAD
      const y = top + 78

      const scoreText = ov.score === null ? '—' : fmtInt(ov.score)
      const scoreW = drawScaledText(cv, trimEllipsis(scoreText, font, (INNER_W - 190) / 2), x, y, font, THEME.text, 2)
      const maxText = `/${fmtInt(ov.maxScore)}`
      drawText(cv, maxText, x + scoreW + 8, y + 26, font, THEME.muted)

      const rating = ov.rating
      if (rating) {
        const badgeW = Math.max(58, Math.ceil(measure(rating, font) + 34))
        drawRatingBadge(cv, rating, CARD_X + CARD_W - INNER_PAD - badgeW, top + 72, font, 44)
      }
      const rankText = ov.rankPercent !== null ? `前 ${(ov.rankPercent / 100).toFixed(2)}%` : '排名 —'
      const rankW = measure(rankText, font)
      drawText(cv, rankText, CARD_X + CARD_W - INNER_PAD - rankW, top + 128, font, THEME.goldDeep)

      const barY = top + 166
      const barH = 16
      cv.roundRect(x, barY, INNER_W, barH, 8, '#E6F0FA')
      const fillW = Math.round((INNER_W * ov.pct) / 100)
      if (fillW > 0) cv.roundRect(x, barY, fillW, barH, 8, THEME.primary)

      drawText(cv, ov.stateText, x, top + 200, font, ov.passFifth ? THEME.green : THEME.muted)
      const layersText = `${ov.layerCount} 个防线显示`
      const layersW = measure(layersText, font)
      drawText(cv, layersText, CARD_X + CARD_W - INNER_PAD - layersW, top + 200, font, THEME.muted)
    },
  }
}

function fifthLayerCard (layer, font) {
  const roomPad = 20
  const roomW = INNER_W
  const roomInnerW = roomW - roomPad * 2
  const rooms = layer.rooms.map((room) => {
    const teamLines = teamWrappedLines('队伍：', room.team, font, roomInnerW, 3)
    const metaParts = []
    if (room.buffer) metaParts.push(`增益：${room.buffer}`)
    if (room.time) metaParts.push(room.time)
    const meta = metaParts.join(' · ')
    const metaLines = meta ? wrappedLines('', meta, font, roomInnerW, 2) : []
    const h = roomPad + 38 + teamLines.length * LINE_H + (metaLines.length ? 8 + metaLines.length * LINE_H : 0) + roomPad
    return { room, teamLines, metaLines, h }
  })
  const innerTop = 74
  const roomsH = rooms.reduce((sum, r) => sum + r.h, 0) + Math.max(0, rooms.length - 1) * 12
  const h = innerTop + roomsH + 22
  return {
    h,
    draw (cv, top) {
      cv.borderRect(CARD_X, top, CARD_W, h, 26, THEME.edge, '#FFFFFF')
      sectionTitle(cv, top, layer.label, `共 ${layer.count} 间`, font)
      let y = top + innerTop
      for (const item of rooms) {
        const room = item.room
        cv.borderRect(CARD_X + INNER_PAD, y, roomW, item.h, 16, '#E1ECF9', '#FAFDFF')
        const x = CARD_X + INNER_PAD + roomPad
        const title = `第 ${room.index} 间`
        drawText(cv, title, x, y + 18, font, THEME.text)
        let badgeX = x + measure(title, font) + 14
        if (room.rating) badgeX += drawRatingBadge(cv, room.rating, badgeX, y + 12, font, 34) + 10
        if (room.score !== null) {
          const score = `${fmtInt(room.score)}${room.maxScore !== null ? `/${fmtInt(room.maxScore)}` : ''}`
          const sw = measure(score, font)
          drawText(cv, score, CARD_X + INNER_PAD + roomW - roomPad - sw, y + 18, font, THEME.primary)
        }
        let ty = y + roomPad + 38
        for (const line of item.teamLines) {
          drawText(cv, line, x, ty, font, THEME.muted, roomInnerW)
          ty += LINE_H
        }
        if (item.metaLines.length) {
          ty += 8
          for (const line of item.metaLines) {
            drawText(cv, line, x, ty, font, THEME.muted, roomInnerW)
            ty += LINE_H
          }
        }
        y += item.h + 12
      }
    },
  }
}

function lowerLayerCard (layer, font) {
  const innerW = INNER_W - 32
  const bufferLines = layer.buffer ? wrappedLines('增益：', layer.buffer, font, innerW, 2) : []
  const lineups = layer.lineups.map((l) => {
    const tag = `${l.index}队${l.time ? `（${l.time}）` : ''}`
    const lines = teamWrappedLines(`${tag}：`, l.team, font, innerW, 3)
    return { lines, h: lines.length * LINE_H + 6 }
  })
  const contentTop = 74
  const bufferH = bufferLines.length ? bufferLines.length * LINE_H + 8 : 0
  const lineupsH = lineups.reduce((sum, l) => sum + l.h, 0)
  const h = contentTop + bufferH + lineupsH + 22
  return {
    h,
    draw (cv, top) {
      cv.borderRect(CARD_X, top, CARD_W, h, 26, THEME.edge, '#FFFFFF')
      const rightBits = []
      if (layer.rating) rightBits.push(layer.rating)
      if (layer.time) rightBits.push(layer.time)
      sectionTitle(cv, top, layer.label, rightBits.join(' · '), font)
      const x = CARD_X + INNER_PAD + 16
      let y = top + contentTop
      for (const line of bufferLines) {
        drawText(cv, line, x, y, font, THEME.primary, innerW)
        y += LINE_H
      }
      y += bufferH ? 8 : 0
      for (const item of lineups) {
        for (const line of item.lines) {
          drawText(cv, line, x, y, font, THEME.muted, innerW)
          y += LINE_H
        }
        y += 6
      }
    },
  }
}

function emptyCard (view, font) {
  const msgLines = wrapText(view.emptyMessage, font, INNER_W - 48, 2).lines
  const boxH = 22 + msgLines.length * LINE_H + 14 + LINE_H + 18
  const h = 74 + boxH + 24
  return {
    h,
    draw (cv, top) {
      cv.borderRect(CARD_X, top, CARD_W, h, 26, THEME.edge, '#FFFFFF')
      sectionTitle(cv, top, '式舆防卫战战绩', view.periodText, font)
      const y = top + 74
      cv.borderRect(CARD_X + INNER_PAD, y, INNER_W, boxH, 16, THEME.blueEdge, THEME.blueSoft)
      let ty = y + 22
      for (const line of msgLines) {
        drawText(cv, line, CARD_X + INNER_PAD + 24, ty, font, THEME.text)
        ty += LINE_H
      }
      ty += 14
      drawText(cv, `UID ${view.uid} · ${view.regionName} · ${view.periodWord}`, CARD_X + INNER_PAD + 24, ty, font, THEME.muted)
    },
  }
}

/** 渲染绝区零式舆防卫战卡片（纯文字、无游戏图标）。 */
export function renderZzzAbyss (info) {
  const view = buildZzzAbyssView(info)
  const font = bodyFont()
  const blocks = []
  if (view.empty) {
    blocks.push(emptyCard(view, font))
  } else {
    blocks.push(overviewCard(view, font))
    for (const layer of view.layers) {
      blocks.push(layer.kind === 'fifth' ? fifthLayerCard(layer, font) : lowerLayerCard(layer, font))
    }
  }
  let y = HEADER_TOP + HEADER_H + 20
  let bottom = y
  for (const b of blocks) bottom += b.h + CARD_GAP
  bottom -= CARD_GAP
  const footerTop = bottom + 24
  const footerBottom = footerTop + wrapText(NOTE, font, CARD_W - 40, 2).lines.length * LINE_H + 14 + LINE_H
  const H = footerBottom + 40
  const cv = new Canvas(W, H, THEME.bg)
  drawBackground(cv, H)
  drawHeader(cv, { uid: view.uid, nickname: view.nickname }, font, {
    kicker: '米游社 · 绝区零',
    title: '绝区零式舆防卫战',
  })
  for (const b of blocks) {
    b.draw(cv, y)
    y += b.h + CARD_GAP
  }
  drawFooter(cv, footerTop, font, view.generatedAt, NOTE, SOURCE)
  return encodePng(W, H, cv.buf)
}
