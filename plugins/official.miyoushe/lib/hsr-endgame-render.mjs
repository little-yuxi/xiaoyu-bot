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
import { SR_CHARACTER_NAMES } from './sr-character-names.mjs'
import { hsrEndgameNoDataText } from './hsr-endgame.mjs'

const W = 1200
const CARD_X = 42
const CARD_W = W - CARD_X * 2
const INNER_PAD = 24
const INNER_W = CARD_W - INNER_PAD * 2
const LINE_H = 38
const HEADER_TOP = 34
const HEADER_H = 186
const CARD_GAP = 20

const MODE_LABELS = { chaos: '混沌回忆', story: '虚构叙事', boss: '末日幻影', peak: '异相仲裁' }
const MODE_TITLES = { chaos: '崩铁混沌回忆', story: '崩铁虚构叙事', boss: '崩铁末日幻影', peak: '崩铁异相仲裁' }
const OVERVIEW_TITLES = { chaos: '混沌小总览', story: '虚构小总览', boss: '末日小总览', peak: '异相小总览' }
const SECTION_TITLES = { chaos: '最高层阵容', story: '最高层舞台', boss: '首领战况' }
const NOTES = {
  chaos: '混沌回忆战绩来自米游社，每期更新后刷新一下哦；仅展示公开战绩，纯文字卡片不附带游戏图标。',
  story: '虚构叙事战绩来自米游社，每期更新后刷新一下哦；仅展示公开战绩，纯文字卡片不附带游戏图标。',
  boss: '末日幻影战绩来自米游社，每期更新后刷新一下哦；仅展示公开战绩，纯文字卡片不附带游戏图标。',
  peak: '异相仲裁战绩来自米游社，每期更新后刷新一下哦；仅展示公开战绩，纯文字卡片不附带游戏图标。',
}

function isObject (v) {
  return Boolean(v) && typeof v === 'object' && !Array.isArray(v)
}

function num (v, fallback = 0) {
  const n = Number(v)
  return Number.isFinite(n) ? n : fallback
}

function pad2 (n) {
  return String(Math.trunc(num(n))).padStart(2, '0')
}

function buffText (value) {
  if (!value) return ''
  if (typeof value === 'string') return value
  if (isObject(value)) return String(value.name_mi18n || value.name || '')
  return ''
}

function timeParts (value) {
  if (isObject(value) && value.month !== undefined && value.day !== undefined) {
    return {
      month: pad2(value.month),
      day: pad2(value.day),
      hour: pad2(value.hour ?? 0),
      minute: pad2(value.minute ?? 0),
    }
  }
  const n = Number(value)
  if (Number.isFinite(n) && n > 0) {
    const d = new Date(n * 1000 + 8 * 3600 * 1000)
    return {
      month: pad2(d.getUTCMonth() + 1),
      day: pad2(d.getUTCDate()),
      hour: pad2(d.getUTCHours()),
      minute: pad2(d.getUTCMinutes()),
    }
  }
  return null
}

function fmtDateTime (value) {
  const p = timeParts(value)
  return p ? `${p.month}-${p.day} ${p.hour}:${p.minute}` : ''
}

function dateRangeText (group) {
  if (!isObject(group)) return ''
  const start = timeParts(group.begin_time ?? group.start_time)
  const end = timeParts(group.end_time)
  if (!start || !end) return ''
  return `${start.month}-${start.day} ～ ${end.month}-${end.day}`
}

function periodGroup (groups, period) {
  const list = (Array.isArray(groups) ? groups : []).filter(isObject)
  if (!list.length) return null
  if (period === 'prev') {
    return list.find((g) => String(g.status || '') === 'End') || list[1] || null
  }
  return list.find((g) => String(g.status || '') !== 'End') || list[0] || null
}

function floorSuffix (maxFloor) {
  const text = String(maxFloor ?? '')
  const m = /其([一二三四五六七八九十]+)$/.exec(text)
  if (m) return `其${m[1]}`
  return text ? text.slice(-3) : '—'
}

function characterName (id, fallback) {
  const key = String(id ?? '').trim()
  if (key && SR_CHARACTER_NAMES[key]) return fontSafe(SR_CHARACTER_NAMES[key])
  if (fallback) return fontSafe(fallback)
  return key ? `角色 ${key}` : '未知角色'
}

// 字体只有全角星号 ＊，没有 ★；避免动态角色名在卡片上变成问号。
function fontSafe (text) {
  return String(text ?? '').replaceAll('★', '＊')
}

function formatAvatars (avatars) {
  if (!Array.isArray(avatars)) return []
  return avatars
    .filter((a) => isObject(a) && (a.id !== undefined || a.name))
    .map((a) => ({
      id: String(a.id ?? ''),
      name: characterName(a.id, a.name),
      level: a.level === undefined || a.level === null || a.level === '' ? '' : String(a.level),
    }))
}

function hasNodeRecord (node) {
  return isObject(node) && ((Array.isArray(node.avatars) && node.avatars.length > 0) || num(node.challenge_time) > 0)
}

function emptyView (mode, period, info) {
  return {
    kind: 'hsr-endgame',
    mode,
    modeLabel: MODE_LABELS[mode] || '终局',
    title: MODE_TITLES[mode] || '崩铁终局战绩',
    period,
    periodWord: period === 'prev' ? '上期' : '本期',
    periodName: '',
    periodLabel: '',
    uid: String(info.uid || ''),
    nickname: String(info.nickname || '开拓者'),
    region: String(info.region || ''),
    target: Boolean(info.target),
    generatedAt: info.generatedAt || new Date().toISOString(),
    overviewTitle: OVERVIEW_TITLES[mode] || '终局小总览',
    modeBanner: '',
    rankText: '',
    extra: '',
    metrics: [],
    sections: [],
    empty: true,
    emptyMessage: hsrEndgameNoDataText(mode, period),
  }
}

function buildNormalView (info, base) {
  const { mode, period } = base
  const who = period === 'prev' ? '上期' : '本期'
  const data = info.data
  const floors = (Array.isArray(data?.all_floor_detail) ? data.all_floor_detail : []).filter(isObject)
  const floor = floors.find((f) => [1, 2, 3].some((i) => hasNodeRecord(f[`node_${i}`]))) || null
  if (!floor) return emptyView(mode, period, info)

  const group = periodGroup(data.groups, period)
  const pname = String(group?.name_mi18n || '')
  const stageName = String(floor.name || '')
  const sectionTitle = SECTION_TITLES[mode] || '最高层阵容'
  const range = dateRangeText(group)
  const cards = []
  const bossNames = mode === 'boss'
    ? [group?.upper_boss?.name_mi18n, group?.lower_boss?.name_mi18n, group?.tierce_boss?.name_mi18n]
    : []
  for (const i of [1, 2, 3]) {
    const node = floor[`node_${i}`]
    if (!isObject(node)) continue
    const time = fmtDateTime(node.challenge_time)
    const avatars = formatAvatars(node.avatars)
    if (!avatars.length && !time) continue
    cards.push({
      title: mode === 'boss' ? String(bossNames[i - 1] || `首领${i}`) : `节点${i}`,
      subtitle: time,
      score: mode === 'story' || mode === 'boss'
        ? (node.score === undefined || node.score === null ? null : num(node.score))
        : null,
      stars: null,
      starMax: 3,
      buff: mode === 'story' || mode === 'boss' ? buffText(node.buff) : '',
      avatars,
    })
  }
  if (!cards.length) return emptyView(mode, period, info)

  let metrics
  if (mode === 'boss') {
    const maxFloor = String(data.max_floor || stageName || '')
    const m = /难度\s*0*(\d+)/.exec(maxFloor)
    const diff = m ? `难度${m[1]}` : (maxFloor || '—')
    let totalScore = 0
    for (const i of [1, 2, 3]) totalScore += num(floor[`node_${i}`]?.score)
    metrics = [
      { label: '最高难度', value: diff, unit: '', sub: pname },
      { label: '战斗次数', value: String(Math.trunc(num(data.battle_num))), unit: '次', sub: who },
      { label: '总得分', value: fmtInt(totalScore), unit: '分', sub: '最高难度场次' },
    ]
  } else {
    metrics = [
      { label: '总轮次', value: String(Math.trunc(num(floor.round_num ?? data.round_num))), unit: '轮', sub: '最高层' },
      { label: '最高层', value: floorSuffix(data.max_floor), unit: '', sub: pname },
      { label: '战斗次数', value: String(Math.trunc(num(data.battle_num))), unit: '次', sub: who },
    ]
  }

  return {
    ...base,
    periodName: pname,
    periodLabel: `${who}${pname ? ` · ${pname}` : ''}`,
    extra: range ? `活动时间 ${range}` : '',
    metrics,
    floorName: stageName,
    floorStars: num(floor.star_num),
    floorStarMax: 4,
    sections: [{ title: sectionTitle, cards }],
  }
}

function buildPeakView (info, base) {
  const { mode, period } = base
  const who = period === 'prev' ? '上期' : '本期'
  const data = info.data
  const records = (Array.isArray(data?.challenge_peak_records) ? data.challenge_peak_records : []).filter(isObject)
  if (!records.length) return emptyView(mode, period, info)
  if (period === 'prev' && records.length < 2) return emptyView(mode, period, info)
  const rec = records[period === 'prev' ? 1 : 0]
  if (!isObject(rec)) return emptyView(mode, period, info)

  const group = isObject(rec.group) ? rec.group : {}
  const bossInfo = isObject(rec.boss_info) ? rec.boss_info : {}
  const bossRec = isObject(rec.boss_record) ? rec.boss_record : {}
  const hasBoss = Boolean(bossRec.has_challenge_record)
  const mobRecs = (Array.isArray(rec.mob_records) ? rec.mob_records : []).filter(isObject)
  const mobInfos = new Map()
  for (const infoItem of (Array.isArray(rec.mob_infos) ? rec.mob_infos : [])) {
    if (isObject(infoItem) && infoItem.maze_id !== undefined) mobInfos.set(String(infoItem.maze_id), infoItem)
  }
  const mobCards = []
  for (const mr of mobRecs) {
    const mobInfo = mobInfos.get(String(mr.maze_id))
    const avatars = formatAvatars(mr.avatars)
    if (!mobInfo && !avatars.length) continue
    const time = fmtDateTime(mr.challenge_time)
    const sub = [
      mobInfo?.monster_name ? String(mobInfo.monster_name) : '',
      `${Math.trunc(num(mr.round_num))}轮`,
      time,
    ].filter(Boolean).join(' · ')
    mobCards.push({
      title: String(mobInfo?.name || '骑士'),
      subtitle: sub,
      score: null,
      stars: Math.max(0, Math.min(3, Math.trunc(num(mr.star_num)))),
      starMax: 3,
      buff: '',
      avatars,
    })
  }
  const bossCards = []
  if (hasBoss) {
    const hardMode = bossRec.hard_mode ? '绝境王棋' : '普通王棋'
    const time = fmtDateTime(bossRec.challenge_time)
    const sub = [hardMode, `${Math.trunc(num(bossRec.round_num))}轮`, time].filter(Boolean).join(' · ')
    bossCards.push({
      title: String(bossInfo.name_mi18n || '王棋首领'),
      subtitle: sub,
      score: null,
      stars: null,
      starMax: 3,
      buff: buffText(bossRec.buff),
      avatars: formatAvatars(bossRec.avatars),
    })
  }
  if (!bossCards.length && !mobCards.length) return emptyView(mode, period, info)

  const hardMode = bossRec.hard_mode ? '绝境王棋' : '普通王棋'
  const brief = isObject(data.challenge_peak_best_record_brief) ? data.challenge_peak_best_record_brief : {}
  let totalBattle = num(brief.total_battle_num)
  if (!totalBattle) totalBattle = num(rec.battle_num) + (hasBoss ? 1 : 0)
  const rankIcon = bossRec.challenge_peak_rank_icon || brief.challenge_peak_rank_icon || ''
  const rankType = String(bossRec.challenge_peak_rank_icon_type || brief.challenge_peak_rank_icon_type || '')
  let rankText = ''
  if (rankIcon || rankType) {
    const label = rankType.endsWith('Ultra')
      ? '彩框 · Ultra'
      : (rankType.replace('ChallengePeakRankIconType', '') || '头像框')
    rankText = `王棋头像框 · ${label}`
  }
  const range = dateRangeText(group)
  const extra = [group.name_mi18n, range].filter(Boolean).join(' · ')
  const pname = String(bossInfo.name_mi18n || group.name_mi18n || '异相仲裁')
  const sections = []
  if (bossCards.length) sections.push({ title: '王棋挑战', cards: bossCards })
  if (mobCards.length) sections.push({ title: '骑士挑战', cards: mobCards })
  const mobStars = num(rec.mob_stars)
  const bossRound = hasBoss ? (bossRec.round_num ?? '—') : '—'
  const metrics = [
    { label: '王棋结果', value: hasBoss ? '已通关' : '未通关', unit: '', sub: hardMode },
    { label: '王棋轮次', value: String(bossRound), unit: hasBoss && bossRec.round_num !== undefined && bossRec.round_num !== null ? '轮' : '', sub: String(bossInfo.name_mi18n || '王棋') },
    { label: '骑士星数', value: `${Math.trunc(mobStars)}/9`, unit: '', sub: '三位骑士' },
    { label: '战斗次数', value: String(Math.trunc(totalBattle)), unit: '次', sub: who },
  ]
  return {
    ...base,
    periodName: pname,
    periodLabel: `${who} · ${pname}`,
    modeBanner: hardMode,
    rankText,
    extra,
    metrics,
    sections,
    maxMetrics: 4,
  }
}

/** 把崩铁四终局接口数据整理为可测试的只读视图。 */
export function buildHsrEndgameView (info) {
  if (!isObject(info)) throw new Error('缺少崩铁终局战绩数据')
  const mode = info.mode
  if (!MODE_LABELS[mode]) throw new Error('不认识的崩铁终局玩法')
  const period = info.period === 'prev' ? 'prev' : 'current'
  const base = {
    kind: 'hsr-endgame',
    mode,
    modeLabel: MODE_LABELS[mode],
    title: MODE_TITLES[mode],
    period,
    periodWord: period === 'prev' ? '上期' : '本期',
    uid: String(info.uid || ''),
    nickname: String(info.nickname || '开拓者'),
    level: info.level ?? null,
    region: String(info.region || ''),
    target: Boolean(info.target),
    generatedAt: info.generatedAt || new Date().toISOString(),
    overviewTitle: OVERVIEW_TITLES[mode],
    modeBanner: '',
    rankText: '',
    extra: '',
    metrics: [],
    sections: [],
    empty: false,
    emptyMessage: '',
  }
  return mode === 'peak' ? buildPeakView(info, base) : buildNormalView(info, base)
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

function wrapLabeledLines (label, value, font, maxWidth) {
  const prefix = label ? `${label} ` : ''
  const full = prefix + String(value || '')
  const wrapped = wrapText(full, font, maxWidth, 4)
  const lines = wrapped.lines
  if (wrapped.truncated && lines.length) {
    let last = lines[lines.length - 1]
    const dots = font.index.has('…') ? '…' : '...'
    while (last && measure(last + dots, font) > maxWidth) last = Array.from(last).slice(0, -1).join('')
    lines[lines.length - 1] = last + dots
  }
  return lines
}

function makeNodeCard (card, font) {
  const pad = 18
  const innerW = CARD_W - INNER_PAD * 2
  const teamText = card.avatars.map((a) => `${a.name}${a.level ? ` Lv.${a.level}` : ''}`).join(' · ')
  const teamLines = teamText ? wrapLabeledLines('队伍', teamText, font, innerW - pad * 2) : []
  const subLines = card.subtitle ? wrapLabeledLines('', card.subtitle, font, innerW - pad * 2) : []
  const buffLines = card.buff ? wrapLabeledLines('祝福', card.buff, font, innerW - pad * 2) : []
  const h = pad + 42 + subLines.length * LINE_H + buffLines.length * LINE_H + teamLines.length * LINE_H + pad
  return {
    h,
    draw (cv, top) {
      cv.borderRect(CARD_X + INNER_PAD, top, innerW, h, 16, '#E1ECF9', '#FAFDFF')
      const x = CARD_X + INNER_PAD + pad
      const maxW = innerW - pad * 2
      let right = ''
      if (card.score !== null) right = `得分 ${fmtInt(card.score)}`
      else if (card.stars !== null) right = `${card.stars}/${card.starMax} 星`
      const rightW = right ? measure(right, font) + 18 : 0
      if (right) drawText(cv, right, CARD_X + CARD_W - INNER_PAD - pad - measure(right, font), top + pad + 2, font, THEME.primary)
      drawText(cv, trimEllipsis(card.title, font, Math.max(100, maxW - rightW)), x, top + pad + 2, font, THEME.text)
      let y = top + pad + 42
      for (const line of subLines) {
        drawText(cv, line, x, y, font, THEME.muted, maxW)
        y += LINE_H
      }
      for (const line of buffLines) {
        drawText(cv, line, x, y, font, THEME.primary, maxW)
        y += LINE_H
      }
      for (const line of teamLines) {
        drawText(cv, line, x, y, font, THEME.muted, maxW)
        y += LINE_H
      }
    },
  }
}

function sectionCard (section, font, opts = {}) {
  const cards = (Array.isArray(section.cards) ? section.cards : []).map((c) => makeNodeCard(c, font))
  const floorBar = opts.floor ? 52 : 0
  const innerTop = 74 + floorBar
  const cardsH = cards.reduce((sum, c) => sum + c.h, 0) + Math.max(0, cards.length - 1) * 12
  const h = innerTop + cardsH + 22
  return {
    h,
    draw (cv, top) {
      cv.borderRect(CARD_X, top, CARD_W, h, 26, THEME.edge, '#FFFFFF')
      sectionTitle(cv, top, section.title, opts.right || '', font)
      let y = top + 74
      if (opts.floor) {
        const x = CARD_X + INNER_PAD
        drawText(cv, trimEllipsis(opts.floor, font, INNER_W - 150), x, y + 4, font, THEME.text)
        const stars = `${opts.floorStars}/${opts.floorStarMax} 星`
        drawText(cv, stars, CARD_X + CARD_W - INNER_PAD - measure(stars, font), y + 4, font, THEME.primary)
        y += floorBar
      }
      for (const c of cards) {
        c.draw(cv, y)
        y += c.h + 12
      }
    },
  }
}

function overviewCard (view, font) {
  const extraLines = []
  if (view.modeBanner) extraLines.push({ text: view.modeBanner, color: THEME.primary })
  if (view.extra) extraLines.push({ text: view.extra, color: THEME.muted })
  if (view.rankText) extraLines.push({ text: view.rankText, color: THEME.muted })
  const metrics = view.metrics
  const cols = metrics.length || 1
  const gap = 12
  const tileW = Math.floor((INNER_W - gap * (cols - 1)) / cols)
  const tileH = 156
  const wrappedExtras = []
  for (const line of extraLines) {
    const wrapped = wrapText(line.text, font, INNER_W - 4, 2)
    for (const l of wrapped.lines) wrappedExtras.push({ text: l, color: line.color })
  }
  const h = 74 + tileH + (wrappedExtras.length ? 12 + wrappedExtras.length * LINE_H : 0) + 24
  return {
    h,
    draw (cv, top) {
      cv.borderRect(CARD_X, top, CARD_W, h, 26, THEME.edge, '#FFFFFF')
      sectionTitle(cv, top, view.overviewTitle, view.periodLabel, font)
      const y = top + 74
      for (let i = 0; i < metrics.length; i++) {
        const m = metrics[i]
        const x = CARD_X + INNER_PAD + i * (tileW + gap)
        cv.borderRect(x, y, tileW, tileH, 16, '#E1ECF9', '#FAFDFF')
        drawText(cv, m.label, x + 14, y + 10, font, THEME.muted, tileW - 28)
        const value = String(m.value ?? '—')
        const unit = String(m.unit || '')
        const valueW = measure(value, font) * 2
        const unitW = unit ? measure(unit, font) + 6 : 0
        const scale = valueW + unitW <= tileW - 28 ? 2 : 1
        const valueY = y + (scale === 2 ? 46 : 58)
        const drawnW = drawScaledText(cv, trimEllipsis(value, font, (tileW - 28) / scale), x + 14, valueY, font, THEME.text, scale)
        if (unit) drawText(cv, unit, x + 14 + drawnW + 6, scale === 2 ? y + 84 : y + 62, font, THEME.muted)
        if (m.sub) drawText(cv, String(m.sub), x + 14, y + 114, font, THEME.muted, tileW - 28)
      }
      let ny = y + tileH + 12
      for (const line of wrappedExtras) {
        drawText(cv, line.text, CARD_X + INNER_PAD, ny, font, line.color, INNER_W)
        ny += LINE_H
      }
    },
  }
}

function emptyCard (view, font) {
  const lines = wrapText(view.emptyMessage || '暂时没有记录～', font, INNER_W - 40, 3).lines
  const boxH = 36 + lines.length * LINE_H + 16
  const h = 74 + boxH + 24
  return {
    h,
    draw (cv, top) {
      cv.borderRect(CARD_X, top, CARD_W, h, 26, THEME.edge, '#FFFFFF')
      sectionTitle(cv, top, `${view.modeLabel}战绩`, view.periodLabel, font)
      const y = top + 74
      cv.borderRect(CARD_X + INNER_PAD, y, INNER_W, boxH, 16, THEME.blueEdge, THEME.blueSoft)
      let ty = y + 16
      for (const line of lines) {
        drawText(cv, line, CARD_X + INNER_PAD + 20, ty, font, THEME.muted)
        ty += LINE_H
      }
    },
  }
}

/** 渲染崩铁终局战绩卡（纯文字、无游戏图标）。 */
export function renderHsrEndgame (info) {
  const view = buildHsrEndgameView(info)
  const font = bodyFont()
  const blocks = []
  if (view.empty) {
    blocks.push(emptyCard(view, font))
  } else {
    blocks.push(overviewCard(view, font))
    for (const section of view.sections) {
      const opts = {}
      if (view.mode !== 'peak') {
        opts.floor = view.floorName
        opts.floorStars = view.floorStars
        opts.floorStarMax = view.floorStarMax
      }
      blocks.push(sectionCard(section, font, opts))
    }
  }
  let y = HEADER_TOP + HEADER_H + 20
  let bottom = y
  for (const b of blocks) bottom += b.h + CARD_GAP
  bottom -= CARD_GAP
  const footerTop = bottom + 24
  const note = NOTES[view.mode] || NOTES.chaos
  const footerBottom = footerTop + wrapText(note, font, CARD_W - 40, 2).lines.length * LINE_H + 14 + LINE_H
  const H = footerBottom + 40
  const cv = new Canvas(W, H, THEME.bg)
  drawBackground(cv, H)
  drawHeader(cv, { uid: view.uid, nickname: view.nickname }, font, {
    kicker: '米游社 · 崩坏：星穹铁道',
    title: view.title,
  })
  for (const b of blocks) {
    b.draw(cv, y)
    y += b.h + CARD_GAP
  }
  drawFooter(cv, footerTop, font, view.generatedAt, note, '数据来自米游社 · 崩坏：星穹铁道战绩')
  return encodePng(W, H, cv.buf)
}
