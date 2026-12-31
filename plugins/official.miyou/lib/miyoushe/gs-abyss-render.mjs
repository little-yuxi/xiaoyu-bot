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
import { GS_CHARACTER_NAMES } from './gs-character-names.mjs'

const W = 1200
const CARD_X = 42
const CARD_W = W - CARD_X * 2
const INNER_PAD = 24
const INNER_W = CARD_W - INNER_PAD * 2
const LINE_H = 38
const HEADER_TOP = 34
const HEADER_H = 186
const CARD_GAP = 20
const NOTE = '数据来自米游社 · 深境螺旋战绩；仅展示公开战绩，纯文字卡片不附带游戏图标。'

const RANK_SPECS = [
  ['最强一击', 'damage_rank'],
  ['最多击破', 'defeat_rank'],
  ['承受伤害', 'take_damage_rank'],
  ['元素战技', 'normal_skill_rank'],
  ['元素爆发', 'energy_skill_rank'],
  ['出战最多', 'reveal_rank'],
]
const COUNT_RANKS = new Set(['defeat_rank', 'normal_skill_rank', 'energy_skill_rank', 'reveal_rank'])

function isObject (v) {
  return Boolean(v) && typeof v === 'object' && !Array.isArray(v)
}

function num (v, fallback = 0) {
  const n = Number(v)
  return Number.isFinite(n) ? n : fallback
}

function shown (v, fallback = '—') {
  return v === null || v === undefined || v === '' ? fallback : String(v)
}

function intText (v, fallback = '—') {
  if (v === null || v === undefined || v === '') return fallback
  const n = Number(v)
  return Number.isFinite(n) ? fmtInt(Math.trunc(n)) : fallback
}

function characterName (id) {
  const key = String(id ?? '').trim()
  if (!key) return '未知角色'
  return GS_CHARACTER_NAMES[key] || `角色 ${key}`
}

function rankFirst (value) {
  if (Array.isArray(value)) {
    for (const item of value) {
      if (isObject(item) && item.avatar_id !== undefined && item.avatar_id !== null) return item
    }
    return null
  }
  if (isObject(value)) {
    if (value.avatar_id !== undefined && value.avatar_id !== null) return value
    for (const item of Object.values(value)) {
      if (isObject(item) && item.avatar_id !== undefined && item.avatar_id !== null) return item
    }
  }
  return null
}

function rankValue (key, value) {
  if (value === null || value === undefined || value === '') return '—'
  const n = Number(value)
  if (!Number.isFinite(n)) return String(value)
  if ((key === 'damage_rank' || key === 'take_damage_rank') && n >= 1000) {
    return `${(n / 10000).toFixed(1)}w`
  }
  if (COUNT_RANKS.has(key)) return `${Math.trunc(n)}次`
  return fmtInt(Math.trunc(n))
}

function periodText (startTime, scheduleType) {
  const name = scheduleType === 'prev' ? '上期' : '本期'
  const ts = Number(startTime)
  if (!Number.isFinite(ts) || ts <= 0) return name
  const d = new Date(ts * 1000 + 8 * 3600 * 1000)
  const year = d.getUTCFullYear()
  const month = d.getUTCMonth() + 1
  if (!Number.isFinite(year) || !Number.isFinite(month)) return name
  return `${name} · ${year}年${month}月期`
}

function battleAvatars (battle) {
  const avatars = Array.isArray(battle?.avatars) ? battle.avatars : []
  return avatars.map((a) => ({
    id: shown(a?.id ?? a?.avatar_id, ''),
    name: characterName(a?.id ?? a?.avatar_id),
    level: shown(a?.level, ''),
  }))
}

/** 把深境螺旋接口数据整理成只读视图，供渲染和测试使用。 */
export function buildGsAbyssView (info) {
  if (!info || typeof info !== 'object' || !isObject(info.data)) {
    throw new Error('缺少深渊战绩数据')
  }
  const raw = info.data
  const scheduleType = info.scheduleType === 'prev' ? 'prev' : 'current'
  const battles = num(raw.total_battle_times)
  const wins = num(raw.total_win_times)
  const records = []
  for (const [label, key] of RANK_SPECS) {
    const entry = rankFirst(raw[key])
    if (!entry) continue
    records.push({
      key,
      label,
      value: rankValue(key, entry.value),
      character: characterName(entry.avatar_id),
    })
  }

  const floors = Array.isArray(raw.floors) ? raw.floors : []
  const floorRaw = floors.find((f) => String(f?.index) === '12')
  let floor = null
  if (floorRaw) {
    const levels = (Array.isArray(floorRaw.levels) ? floorRaw.levels : []).map((lv) => {
      const list = Array.isArray(lv?.battles) ? lv.battles : []
      const up = list.find((b) => Number(b?.index) === 1)
      const down = list.find((b) => Number(b?.index) !== 1)
      return {
        index: shown(lv?.index, '—'),
        star: num(lv?.star),
        maxStar: num(lv?.max_star, 3),
        sides: [
          { label: '上半', avatars: battleAvatars(up) },
          { label: '下半', avatars: battleAvatars(down) },
        ],
      }
    })
    if (levels.length) {
      floor = {
        index: '12',
        star: num(floorRaw.star),
        maxStar: num(floorRaw.max_star, 9),
        levels,
      }
    }
  }

  let emptyFloor = null
  if (!floor) {
    if (!floorRaw && scheduleType === 'current') {
      emptyFloor = {
        title: '本期还没有第12层明细',
        hint: '小鱼只拿到最深抵达和渊星，发「~原神深渊 上期」可以看上期第12层～',
      }
    } else if (!floorRaw && scheduleType === 'prev') {
      emptyFloor = {
        title: '上期没有第12层战绩',
        hint: '这一期可能没打到第12层，或者米游社没有返回明细～',
      }
    } else {
      emptyFloor = {
        title: '第12层暂时没有战斗明细',
        hint: '米游社还没有返回这一层的战斗记录，稍后再看看～',
      }
    }
  }

  return {
    uid: shown(info.uid, ''),
    nickname: shown(info.nickname, '旅行者'),
    scheduleType,
    periodLabel: periodText(raw.start_time, scheduleType),
    generatedAt: info.generatedAt || new Date().toISOString(),
    metrics: [
      { label: '渊星', value: intText(raw.total_star), unit: '星' },
      { label: '最深抵达', value: shown(raw.max_floor), unit: '' },
      { label: '战斗次数', value: intText(raw.total_battle_times), unit: '次' },
      { label: '获胜次数', value: intText(raw.total_win_times), unit: '次' },
    ],
    winRate: battles > 0 ? `${((wins / battles) * 100).toFixed(1).replace(/\.0$/, '')}%` : '—',
    records,
    floor,
    emptyFloor,
  }
}

function sectionTitle (cv, top, title, right, font) {
  cv.roundRect(CARD_X + INNER_PAD, top + 22, 6, 34, 3, THEME.primary)
  drawText(cv, title, CARD_X + INNER_PAD + 18, top + 20, font, THEME.text)
  if (right) {
    const rw = measure(right, font)
    drawText(cv, right, CARD_X + CARD_W - INNER_PAD - rw, top + 22, font, THEME.muted)
  }
}

function overviewCard (view, font) {
  const gap = 12
  const tileW = Math.floor((INNER_W - gap * 3) / 4)
  const tileH = 128
  const narr = `胜率 ${view.winRate}（获胜 ${view.metrics[3].value} 次 / 战斗 ${view.metrics[2].value} 次）`
  const narrLines = wrapText(narr, font, INNER_W - 4, 2).lines
  const h = 74 + tileH + 12 + narrLines.length * LINE_H + 24
  return {
    h,
    draw (cv, top) {
      cv.borderRect(CARD_X, top, CARD_W, h, 26, THEME.edge, '#FFFFFF')
      sectionTitle(cv, top, '深境螺旋总览', view.periodLabel, font)
      const y = top + 74
      for (let i = 0; i < view.metrics.length; i++) {
        const m = view.metrics[i]
        const x = CARD_X + INNER_PAD + i * (tileW + gap)
        cv.borderRect(x, y, tileW, tileH, 16, '#E1ECF9', '#FAFDFF')
        drawText(cv, m.label, x + 14, y + 12, font, THEME.muted, tileW - 28)
        const value = String(m.value ?? '—')
        const unit = String(m.unit || '')
        const valueW = measure(value, font) * 2
        const unitW = unit ? measure(unit, font) + 6 : 0
        const scale = valueW + unitW <= tileW - 28 ? 2 : 1
        const valueY = y + (scale === 2 ? 48 : 60)
        const drawnW = drawScaledText(cv, trimEllipsis(value, font, (tileW - 28) / scale), x + 14, valueY, font, THEME.text, scale)
        if (unit) drawText(cv, unit, x + 14 + drawnW + 6, scale === 2 ? y + 84 : y + 64, font, THEME.muted)
      }
      let ny = y + tileH + 12
      for (const line of narrLines) {
        drawText(cv, line, CARD_X + INNER_PAD, ny, font, THEME.muted)
        ny += LINE_H
      }
    },
  }
}

function ranksCard (view, font) {
  const cols = 3
  const gap = 12
  const tileW = Math.floor((INNER_W - gap * (cols - 1)) / cols)
  const tileH = 112
  const list = view.records
  const rows = Math.ceil(list.length / cols)
  const bodyH = list.length ? rows * tileH + (rows - 1) * gap : 92
  const h = 74 + bodyH + 24
  return {
    h,
    draw (cv, top) {
      cv.borderRect(CARD_X, top, CARD_W, h, 26, THEME.edge, '#FFFFFF')
      sectionTitle(cv, top, '战斗数据', '', font)
      const y0 = top + 74
      if (!list.length) {
        cv.borderRect(CARD_X + INNER_PAD, y0, INNER_W, 92, 16, THEME.blueEdge, THEME.blueSoft)
        drawText(cv, '这一期还没有战斗数据，等打完深渊再来看看～', CARD_X + INNER_PAD + 18, y0 + 28, font, THEME.muted)
        return
      }
      for (let i = 0; i < list.length; i++) {
        const r = list[i]
        const x = CARD_X + INNER_PAD + (i % cols) * (tileW + gap)
        const y = y0 + Math.floor(i / cols) * (tileH + gap)
        cv.borderRect(x, y, tileW, tileH, 16, THEME.blueEdge, '#FAFDFF')
        drawText(cv, r.label, x + 16, y + 10, font, THEME.muted, tileW - 32)
        const name = trimEllipsis(r.character, font, tileW - 32 - measure(r.label, font) - 14)
        const nameW = measure(name, font)
        drawText(cv, name, x + tileW - 16 - nameW, y + 10, font, THEME.muted)
        const value = trimEllipsis(r.value, font, (tileW - 32) / 2)
        const valueW = measure(value, font) * 2
        if (valueW <= tileW - 32) drawScaledText(cv, value, x + 16, y + 44, font, THEME.text, 2)
        else drawText(cv, value, x + 16, y + 46, font, THEME.text, tileW - 32)
      }
    },
  }
}

function sideAvatarRows (side) {
  return Math.max(1, Math.ceil(side.avatars.length / 2))
}

function floorsCard (view, font) {
  const floor = view.floor
  const empty = view.emptyFloor
  if (!floor) {
    const title = empty?.title || '本期还没有第12层明细'
    const hintLines = wrapText(empty?.hint || '', font, INNER_W - 36, 2).lines
    const boxH = 44 + hintLines.length * 30 + 8
    const h = 74 + boxH + 24
    return {
      h,
      draw (cv, top) {
        cv.borderRect(CARD_X, top, CARD_W, h, 26, THEME.edge, '#FFFFFF')
        sectionTitle(cv, top, '每层战绩', '', font)
        const y = top + 74
        cv.borderRect(CARD_X + INNER_PAD, y, INNER_W, boxH, 16, THEME.blueEdge, THEME.blueSoft)
        drawText(cv, title, CARD_X + INNER_PAD + 18, y + 10, font, THEME.text)
        let hy = y + 44
        for (const line of hintLines) {
          drawText(cv, line, CARD_X + INNER_PAD + 18, hy, font, THEME.muted)
          hy += 30
        }
      },
    }
  }
  const gap = 12
  const sideW = Math.floor((INNER_W - gap) / 2)
  const sideInner = 28
  const colW = Math.floor((sideW - sideInner - 8) / 2)
  const sideH = (side) => 42 + sideAvatarRows(side) * 30 + 10
  const levelH = (lv) => 42 + Math.max(...lv.sides.map(sideH)) + 12
  const bodyH = floor.levels.reduce((sum, lv, i) => sum + levelH(lv) + (i ? gap : 0), 0)
  const h = 74 + bodyH + 24
  return {
    h,
    draw (cv, top) {
      cv.borderRect(CARD_X, top, CARD_W, h, 26, THEME.edge, '#FFFFFF')
      sectionTitle(cv, top, '每层战绩', `第${floor.index}层 · ${floor.star}/${floor.maxStar} 星`, font)
      let y = top + 74
      for (const lv of floor.levels) {
        const lh = levelH(lv)
        cv.borderRect(CARD_X + INNER_PAD, y, INNER_W, lh, 16, THEME.blueEdge, '#FAFDFF')
        drawText(cv, `第${lv.index}间`, CARD_X + INNER_PAD + 16, y + 8, font, THEME.text)
        const star = trimEllipsis(`${lv.star}/${lv.maxStar} 星`, font, 120)
        drawText(cv, star, CARD_X + INNER_PAD + INNER_W - 16 - measure(star, font), y + 8, font, THEME.muted)
        const sy = y + 42
        for (let s = 0; s < lv.sides.length; s++) {
          const side = lv.sides[s]
          const sx = CARD_X + INNER_PAD + s * (sideW + gap)
          const sh = sideH(side)
          cv.borderRect(sx, sy, sideW, sh, 14, '#E1ECF9', '#FFFFFF')
          drawText(cv, side.label, sx + 12, sy + 6, font, THEME.primaryDark)
          if (!side.avatars.length) {
            drawText(cv, '没有记录', sx + 12, sy + 42, font, THEME.muted)
          } else {
            for (let i = 0; i < side.avatars.length; i++) {
              const a = side.avatars[i]
              const ax = sx + 12 + (i % 2) * (colW + 8)
              const ay = sy + 42 + Math.floor(i / 2) * 30
              const text = trimEllipsis(`${a.name}${a.level ? ` Lv.${a.level}` : ''}`, font, colW)
              drawText(cv, text, ax, ay, font, THEME.text)
            }
          }
        }
        y += lh + gap
      }
    },
  }
}

/** 渲染原神深境螺旋战绩（纯文字/色块，1200px PNG）。 */
export function renderGsAbyss (info) {
  const view = buildGsAbyssView(info)
  const font = bodyFont()
  const blocks = [
    overviewCard(view, font),
    ranksCard(view, font),
    floorsCard(view, font),
  ]
  let y = HEADER_TOP + HEADER_H + 20
  let bottom = y
  for (const b of blocks) bottom += b.h + CARD_GAP
  bottom -= CARD_GAP
  const footerTop = bottom + 24
  const noteLines = wrapText(NOTE, font, CARD_W - 40, 2).lines.length
  const footerBottom = footerTop + noteLines * LINE_H + 14 + LINE_H
  const H = footerBottom + 40
  const cv = new Canvas(W, H, THEME.bg)
  drawBackground(cv, H)
  drawHeader(cv, { uid: view.uid, nickname: view.nickname }, font, {
    kicker: '米游社 · 原神',
    title: '原神深境螺旋战绩',
  })
  for (const b of blocks) {
    b.draw(cv, y)
    y += b.h + CARD_GAP
  }
  drawFooter(cv, footerTop, font, view.generatedAt, NOTE, '数据来自米游社 · 深境螺旋战绩')
  return encodePng(W, H, cv.buf)
}
