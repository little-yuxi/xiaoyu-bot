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
const NAME_NOTE = '数据来自米游社 · 原神战绩总览；仅展示公开战绩，纯文字卡片不附带游戏图标。'

const REGION_SHORT = {
  '层岩巨渊·地下矿区': '地下矿区',
  '沉玉谷·上谷': '沉玉谷·上',
  '沉玉谷·南陵': '沉玉谷·南',
  龙脊雪山: '雪山',
}

const CONS_LABEL = { 0: '零命', 1: '一命', 2: '二命', 3: '三命', 4: '四命', 5: '五命', 6: '六命' }

function num (v, fallback = 0) {
  const n = Number(v)
  return Number.isFinite(n) ? n : fallback
}

function shown (v, fallback = '—') {
  return v === null || v === undefined || v === '' ? fallback : String(v)
}

function pctText (pct) {
  return pct.toFixed(1).replace(/\.0$/, '') + '%'
}

function asAvatarList (value) {
  return Array.isArray(value) ? value : []
}

function regionLabel (region) {
  if (region === 'cn_qd01') return '世界树'
  if (region === 'cn_gf01') return '天空岛'
  return String(region || '天空岛')
}

/** 把接口原始数据整理成渲染需要的只读视图。 */
export function buildGsNamecardView (info) {
  if (!info || typeof info !== 'object' || !info.data || typeof info.data !== 'object') {
    throw new Error('缺少原神名片数据')
  }
  const d = info.data
  const role = d.role && typeof d.role === 'object' ? d.role : {}
  const stats = d.stats && typeof d.stats === 'object' ? d.stats : {}
  const uid = shown(role.game_uid ?? info.uid, '')
  const nickname = String(role.nickname || '旅行者')
  const regionName = regionLabel(role.region || info.region)
  const level = shown(role.level)
  const abyss = shown(stats.spiral_abyss, '未挑战')
  const roleCombat = stats.role_combat && typeof stats.role_combat === 'object' ? stats.role_combat : {}
  const theater = roleCombat.has_data ? (roleCombat.max_round_id ? `第${roleCombat.max_round_id}幕` : '已挑战') : '未挑战'
  const hardChallenge = stats.hard_challenge && typeof stats.hard_challenge === 'object' ? stats.hard_challenge : {}
  const saga = hardChallenge.has_data ? (hardChallenge.difficulty ? `N${hardChallenge.difficulty}` : '已挑战') : '未挑战'
  const chestTotal = ['precious_chest_number', 'luxurious_chest_number', 'exquisite_chest_number', 'common_chest_number', 'magic_chest_number']
    .reduce((sum, key) => sum + num(stats[key], 0), 0)
  const avatarCount = stats.avatar_number
  const homes = Array.isArray(d.homes) ? d.homes : []
  const narr = [`冒险等阶 ${level}`]
  if (stats.way_point_number !== null && stats.way_point_number !== undefined && stats.way_point_number !== '') narr.push(`传送点 ${fmtInt(num(stats.way_point_number))}`)
  if (stats.domain_number !== null && stats.domain_number !== undefined && stats.domain_number !== '') narr.push(`秘境 ${fmtInt(num(stats.domain_number))}`)
  if (homes.length) narr.push(`洞天 ${homes.length} 处`)
  if (stats.full_fetter_avatar_num !== null && stats.full_fetter_avatar_num !== undefined && stats.full_fetter_avatar_num !== '') narr.push(`满好感 ${fmtInt(num(stats.full_fetter_avatar_num))} 位`)

  const explorations = []
  let fullCount = 0
  for (const item of Array.isArray(d.world_explorations) ? d.world_explorations : []) {
    const raw = num(item?.exploration_percentage, 0) / 10
    if (raw <= 0) continue
    if (raw >= 100) fullCount++
    const name = String(item?.name || '未知区域')
    explorations.push({ name, short: REGION_SHORT[name] || name, pct: raw, text: pctText(raw) })
  }

  const avatars = asAvatarList(d.avatars)
  const chosen = avatars.filter((a) => a?.is_chosen)
  const picked = chosen.length
    ? chosen.slice(0, 12)
    : [...avatars].sort((a, b) => {
        const dr = num(b?.rarity) - num(a?.rarity)
        return dr !== 0 ? dr : num(b?.level) - num(a?.level)
      }).slice(0, 8)
  const characters = picked.map((a) => {
    const cons = num(a?.actived_constellation_num, 0)
    const ft = a?.fetter
    return {
      name: String(a?.name || '未知角色'),
      rarity: num(a?.rarity, 4),
      level: shown(a?.level),
      constellation: CONS_LABEL[cons] || `${cons}命`,
      fetter: ft === null || ft === undefined || ft === '' ? '' : String(ft),
    }
  })

  return {
    uid,
    nickname,
    regionName,
    level,
    generatedAt: info.generatedAt || new Date().toISOString(),
    target: Boolean(info.target),
    challenges: [
      { label: '深境螺旋', value: abyss, soft: THEME.blueSoft, edge: THEME.blueEdge, color: THEME.primaryDark },
      { label: '幻想真境剧诗', value: theater, soft: THEME.goldSoft, edge: THEME.goldEdge, color: THEME.goldDeep },
      { label: '幽境危战', value: saga, soft: THEME.greenSoft, edge: THEME.greenEdge, color: THEME.green },
    ],
    metrics: [
      { label: '活跃天数', value: fmtInt(num(stats.active_day_number)), unit: '天' },
      { label: '成就', value: fmtInt(num(stats.achievement_number)), unit: '个' },
      { label: '角色', value: fmtInt(num(avatarCount ?? avatars.length)), unit: '位' },
      { label: '宝箱', value: fmtInt(chestTotal), unit: '个' },
    ],
    narrative: narr.join(' · '),
    explorations,
    fullCount,
    characters,
    avatarCount: fmtInt(num(avatarCount ?? avatars.length)),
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

function challengeCard (view, font) {
  const h = 220
  const gap = 12
  const tileW = Math.floor((INNER_W - gap * 2) / 3)
  const tileH = 122
  return {
    h,
    draw (cv, top) {
      cv.borderRect(CARD_X, top, CARD_W, h, 26, THEME.edge, '#FFFFFF')
      sectionTitle(cv, top, '挑战进度', '', font)
      const y = top + 72
      for (let i = 0; i < view.challenges.length; i++) {
        const c = view.challenges[i]
        const x = CARD_X + INNER_PAD + i * (tileW + gap)
        cv.borderRect(x, y, tileW, tileH, 16, c.edge, c.soft)
        drawText(cv, c.label, x + 16, y + 12, font, THEME.muted, tileW - 32)
        const value = trimEllipsis(c.value, font, tileW - 32)
        drawScaledText(cv, value, x + 16, y + 46, font, c.color, 2)
      }
    },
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
      sectionTitle(cv, top, '旅人总览', '', font)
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

function explorationCard (view, font) {
  const cols = 4
  const gap = 12
  const tileW = Math.floor((INNER_W - gap * (cols - 1)) / cols)
  const tileH = 96
  const empty = !view.explorations.length
  const rows = empty ? 1 : Math.ceil(view.explorations.length / cols)
  const gridH = empty ? 84 : rows * tileH + (rows - 1) * gap
  const h = 74 + gridH + 24
  const right = empty ? '' : `共 ${view.explorations.length} 处 · 已满 ${view.fullCount} 处`
  return {
    h,
    draw (cv, top) {
      cv.borderRect(CARD_X, top, CARD_W, h, 26, THEME.edge, '#FFFFFF')
      sectionTitle(cv, top, '世界探索', right, font)
      const y0 = top + 74
      if (empty) {
        cv.borderRect(CARD_X + INNER_PAD, y0, INNER_W, 84, 16, THEME.blueEdge, THEME.blueSoft)
        drawText(cv, '提瓦特区域都满探索啦～', CARD_X + INNER_PAD + 18, y0 + 24, font, THEME.muted)
        return
      }
      for (let i = 0; i < view.explorations.length; i++) {
        const it = view.explorations[i]
        const x = CARD_X + INNER_PAD + (i % cols) * (tileW + gap)
        const y = y0 + Math.floor(i / cols) * (tileH + gap)
        cv.borderRect(x, y, tileW, tileH, 16, '#E1ECF9', '#FAFDFF')
        drawText(cv, trimEllipsis(it.short, font, tileW - 28), x + 14, y + 10, font, THEME.text)
        drawText(cv, it.text, x + 14, y + 44, font, THEME.primaryDark)
        const bw = tileW - 28
        const by = y + 78
        cv.roundRect(x + 14, by, bw, 6, 3, '#E4EFFB')
        cv.roundRect(x + 14, by, Math.max(6, bw * Math.min(100, it.pct) / 100), 6, 3, it.pct >= 100 ? THEME.green : THEME.primary)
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
  const right = `共 ${view.avatarCount} 位`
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
        drawText(cv, `Lv.${c.level} · ${c.constellation}`, x + 14, y + 46, font, gold ? THEME.goldDeep : THEME.primaryDark, tileW - 28)
        if (c.fetter !== '') drawText(cv, `好感 ${c.fetter}`, x + 14, y + 82, font, THEME.muted, tileW - 28)
      }
    },
  }
}

/** 渲染原神旅人名片（纯文字/色块，1200px PNG）。 */
export function renderGsNamecard (info) {
  const view = buildGsNamecardView(info)
  const font = bodyFont()
  const blocks = [
    challengeCard(view, font),
    overviewCard(view, font),
    explorationCard(view, font),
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
    title: '原神旅人名片',
  })
  for (const b of blocks) {
    b.draw(cv, y)
    y += b.h + CARD_GAP
  }
  drawFooter(cv, footerTop, font, view.generatedAt, NAME_NOTE, '数据来自米游社 · 原神战绩总览')
  return encodePng(W, H, cv.buf)
}
