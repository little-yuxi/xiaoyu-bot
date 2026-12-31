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

const W = 1200
const CARD_X = 42
const CARD_W = W - CARD_X * 2
const INNER_PAD = 24
const INNER_W = CARD_W - INNER_PAD * 2
const LINE_H = 38
const HEADER_TOP = 34
const HEADER_H = 186
const CARD_GAP = 20
const NAME_NOTE = '数据来自米游社 · 崩铁战绩总览；仅展示公开战绩，纯文字卡片不附带游戏图标。'

const REGION_NAMES = {
  prod_gf_cn: '星穹列车',
  prod_qd_cn: '无名客',
}

const ENDGAME_STYLES = {
  chaos: { edge: THEME.blueEdge, soft: THEME.blueSoft, color: THEME.primaryDark },
  story: { edge: THEME.goldEdge, soft: THEME.goldSoft, color: THEME.goldDeep },
  boss: { edge: THEME.redEdge, soft: THEME.redSoft, color: THEME.red },
  peak: { edge: THEME.greenEdge, soft: THEME.greenSoft, color: THEME.green },
}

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
  return Number.isFinite(n) ? fmtInt(n) : fallback
}

function hasValue (v) {
  return v !== null && v !== undefined && v !== ''
}

function endgameTiles (raw) {
  const eg = isObject(raw) ? raw : {}
  const tiles = []
  for (const [key, label] of [['chaos', '混沌回忆'], ['story', '虚构叙事'], ['boss', '末日幻影']]) {
    const d = eg[key]
    if (!isObject(d) || d.has_data === false) {
      tiles.push({ key, label, main: '本期暂无记录', sub: '还没打哦～', off: true })
      continue
    }
    const main = shown(d.max_floor, '本期暂无记录')
    const floor = Array.isArray(d.all_floor_detail) && isObject(d.all_floor_detail[0]) ? d.all_floor_detail[0] : {}
    let sub = '—'
    if (key === 'chaos') {
      if (hasValue(floor.round_num)) sub = `使用 ${floor.round_num} 轮`
    } else {
      let total = 0
      for (const i of [1, 2, 3]) {
        const node = isObject(floor[`node_${i}`]) ? floor[`node_${i}`] : {}
        const score = Number(node.score)
        if (Number.isFinite(score)) total += score
      }
      if (total > 0) sub = `最终 ${fmtInt(total)} 分`
      else if (hasValue(floor.round_num)) sub = `使用 ${floor.round_num} 轮`
    }
    tiles.push({ key, label, main, sub, off: false })
  }

  const peak = isObject(eg.peak) ? eg.peak : null
  const recs = Array.isArray(peak?.challenge_peak_records) ? peak.challenge_peak_records : []
  if (!recs.length) {
    tiles.push({ key: 'peak', label: '异相仲裁', main: '本期暂无记录', sub: '还没打哦～', off: true })
  } else {
    const rec = isObject(recs[0]) ? recs[0] : {}
    const boss = isObject(rec.boss_info) ? rec.boss_info : {}
    const br = isObject(rec.boss_record) ? rec.boss_record : {}
    const brief = isObject(peak.challenge_peak_best_record_brief) ? peak.challenge_peak_best_record_brief : {}
    const cleared = Boolean(br.has_challenge_record) || Boolean(rec.has_challenge_record)
    const main = !cleared ? '本期暂无记录' : (br.hard_mode ? '绝境王棋' : '普通王棋')
    const parts = [String(boss.name_mi18n || '王棋')]
    if (cleared && hasValue(br.round_num)) parts.push(`王棋 ${br.round_num} 轮`)
    const rt = String(brief.challenge_peak_rank_icon_type || br.challenge_peak_rank_icon_type || '')
    if (rt.includes('Ultra')) parts.push('彩框')
    else if (rt) parts.push(rt.replace('ChallengePeakRankIconType', '') || rt)
    tiles.push({ key: 'peak', label: '异相仲裁', main, sub: parts.join(' · '), off: false })
  }
  return tiles
}

/** 把接口原始数据整理成渲染所需的只读视图。 */
export function buildHsrNamecardView (info) {
  if (!info || typeof info !== 'object' || !isObject(info.data)) {
    throw new Error('缺少崩铁名片数据')
  }
  const data = info.data
  const stats = isObject(data.stats) ? data.stats : {}
  const avatars = Array.isArray(data.avatar_list) ? data.avatar_list : []
  const chosen = avatars.filter((a) => a?.is_chosen)
  const picked = chosen.length
    ? chosen.slice(0, 12)
    : [...avatars].sort((a, b) => {
        const dr = num(b?.rarity) - num(a?.rarity)
        if (dr !== 0) return dr
        const dl = num(b?.level) - num(a?.level)
        return dl !== 0 ? dl : num(b?.rank) - num(a?.rank)
      }).slice(0, 8)
  const characters = picked.map((a) => ({
    name: String(a?.name || '未知角色'),
    rarity: num(a?.rarity, 4),
    level: shown(a?.level),
    rank: num(a?.rank, 0),
    equip: String(a?.equip?.name || ''),
  }))

  const uid = shown(info.uid, '')
  const nickname = String(info.nickname || '开拓者')
  const regionName = REGION_NAMES[info.region] || String(info.region || '星穹列车')
  const season = String(stats.season_title || '').trim() || '—'
  const narr = []
  if (hasValue(info.level)) narr.push(`开拓等级 ${info.level}`)
  narr.push(`赛季称号 ${season}`)
  const avatarNumber = hasValue(stats.avatar_num) ? stats.avatar_num : avatars.length

  return {
    uid,
    nickname,
    regionName,
    season,
    generatedAt: info.generatedAt || new Date().toISOString(),
    target: Boolean(info.target),
    metrics: [
      { label: '活跃天数', value: intText(stats.active_days), unit: '天' },
      { label: '成就', value: intText(stats.achievement_num), unit: '个' },
      { label: '角色', value: intText(avatarNumber), unit: '位' },
      { label: '战利品', value: intText(stats.chest_num), unit: '个' },
    ],
    narrative: narr.join(' · '),
    endgames: endgameTiles(info.endgames),
    characters,
    avatarCount: intText(avatarNumber),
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
  const narr = view.narrative ? wrapText(view.narrative, font, INNER_W - 4, 2) : null
  const h = 74 + tileH + (narr ? 16 + narr.lines.length * LINE_H : 0) + 24
  return {
    h,
    draw (cv, top) {
      cv.borderRect(CARD_X, top, CARD_W, h, 26, THEME.edge, '#FFFFFF')
      sectionTitle(cv, top, '开拓者总览', '', font)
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
        const drawnW = drawScaledText(cv, value, x + 14, valueY, font, THEME.text, scale)
        if (unit) drawText(cv, unit, x + 14 + drawnW + 6, scale === 2 ? y + 84 : y + 64, font, THEME.muted)
      }
      if (narr) {
        let ny = y + tileH + 16
        for (const line of narr.lines) {
          drawText(cv, line, CARD_X + INNER_PAD, ny, font, THEME.muted)
          ny += LINE_H
        }
      }
    },
  }
}

function endgameCard (view, font) {
  const cols = 2
  const gap = 12
  const tileW = Math.floor((INNER_W - gap) / cols)
  const tileH = 130
  const rows = 2
  const h = 74 + rows * tileH + (rows - 1) * gap + 24
  return {
    h,
    draw (cv, top) {
      cv.borderRect(CARD_X, top, CARD_W, h, 26, THEME.edge, '#FFFFFF')
      sectionTitle(cv, top, '终局战绩', '本期', font)
      const y0 = top + 74
      for (let i = 0; i < view.endgames.length; i++) {
        const c = view.endgames[i]
        const style = ENDGAME_STYLES[c.key] || ENDGAME_STYLES.chaos
        const x = CARD_X + INNER_PAD + (i % cols) * (tileW + gap)
        const y = y0 + Math.floor(i / cols) * (tileH + gap)
        const edge = c.off ? THEME.edge : style.edge
        const soft = c.off ? '#F7FAFC' : style.soft
        const color = c.off ? THEME.muted : style.color
        cv.borderRect(x, y, tileW, tileH, 16, edge, soft)
        drawText(cv, c.label, x + 16, y + 10, font, THEME.muted, tileW - 32)
        const main = trimEllipsis(c.main, font, tileW - 32)
        if (measure(main, font) * 2 <= tileW - 32) drawScaledText(cv, main, x + 16, y + 38, font, color, 2)
        else drawText(cv, main, x + 16, y + 52, font, color, tileW - 32)
        drawText(cv, trimEllipsis(c.sub, font, tileW - 32), x + 16, y + 96, font, THEME.muted)
      }
    },
  }
}

function charactersCard (view, font) {
  const cols = 4
  const gap = 12
  const tileW = Math.floor((INNER_W - gap * (cols - 1)) / cols)
  const tileH = 122
  const empty = !view.characters.length
  const rows = empty ? 1 : Math.ceil(view.characters.length / cols)
  const gridH = empty ? 92 : rows * tileH + (rows - 1) * gap
  const h = 74 + gridH + 24
  const right = view.avatarCount && view.avatarCount !== '—' ? `共 ${view.avatarCount} 位` : ''
  return {
    h,
    draw (cv, top) {
      cv.borderRect(CARD_X, top, CARD_W, h, 26, THEME.edge, '#FFFFFF')
      sectionTitle(cv, top, '展示角色', right, font)
      const y0 = top + 74
      if (empty) {
        cv.borderRect(CARD_X + INNER_PAD, y0, INNER_W, 92, 16, THEME.blueEdge, THEME.blueSoft)
        drawText(cv, '还没有可展示的角色～', CARD_X + INNER_PAD + 18, y0 + 28, font, THEME.muted)
        return
      }
      for (let i = 0; i < view.characters.length; i++) {
        const c = view.characters[i]
        const x = CARD_X + INNER_PAD + (i % cols) * (tileW + gap)
        const y = y0 + Math.floor(i / cols) * (tileH + gap)
        const gold = c.rarity >= 5
        cv.borderRect(x, y, tileW, tileH, 16, gold ? THEME.goldEdge : THEME.blueEdge, gold ? THEME.goldSoft : THEME.blueSoft)
        drawText(cv, trimEllipsis(c.name, font, tileW - 28), x + 14, y + 10, font, THEME.text)
        drawText(cv, `Lv.${c.level} · ${c.rank}魂`, x + 14, y + 46, font, gold ? THEME.goldDeep : THEME.primaryDark, tileW - 28)
        if (c.equip) drawText(cv, trimEllipsis(c.equip, font, tileW - 28), x + 14, y + 82, font, THEME.muted)
      }
    },
  }
}

/** 渲染崩铁开拓者名片（纯文字/色块，1200px PNG）。 */
export function renderHsrNamecard (info) {
  const view = buildHsrNamecardView(info)
  const font = bodyFont()
  const blocks = [
    overviewCard(view, font),
    endgameCard(view, font),
    charactersCard(view, font),
  ]
  let y = HEADER_TOP + HEADER_H + 20
  let bottom = y
  for (const b of blocks) bottom += b.h + CARD_GAP
  bottom -= CARD_GAP
  const footerTop = bottom + 24
  const noteLines = wrapText(NAME_NOTE, font, CARD_W - 40, 2).lines.length
  const footerBottom = footerTop + noteLines * LINE_H + 14 + LINE_H
  const H = footerBottom + 40
  const cv = new Canvas(W, H, THEME.bg)
  drawBackground(cv, H)
  drawHeader(cv, { uid: view.uid, nickname: view.nickname }, font, {
    kicker: `米游社 · ${view.regionName}`,
    title: '崩铁开拓者名片',
  })
  for (const b of blocks) {
    b.draw(cv, y)
    y += b.h + CARD_GAP
  }
  drawFooter(cv, footerTop, font, view.generatedAt, NAME_NOTE, '数据来自米游社 · 崩铁战绩总览')
  return encodePng(W, H, cv.buf)
}
