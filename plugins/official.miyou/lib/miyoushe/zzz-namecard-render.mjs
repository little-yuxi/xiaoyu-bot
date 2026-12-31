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
const NAME_NOTE = '数据来自米游社 · 绝区零战绩总览；仅展示公开资料，纯文字卡片不附带游戏图标。'

const ENDGAME_STYLES = {
  defense: { edge: THEME.blueEdge, soft: THEME.blueSoft, color: THEME.primaryDark },
  hadal: { edge: THEME.goldEdge, soft: THEME.goldSoft, color: THEME.goldDeep },
  frontier: { edge: THEME.redEdge, soft: THEME.redSoft, color: THEME.red },
  frontier2: { edge: THEME.greenEdge, soft: THEME.greenSoft, color: THEME.green },
  tower: { edge: THEME.blueEdge, soft: THEME.blueSoft, color: THEME.primaryDark },
  rab: { edge: THEME.greenEdge, soft: THEME.greenSoft, color: THEME.green },
}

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

function intText (v, fallback = '—') {
  if (!hasValue(v)) return fallback
  const n = Number(v)
  return Number.isFinite(n) ? fmtInt(Math.trunc(n)) : fallback
}

function rankText (raw) {
  const n = num(raw, 0)
  return n > 0 ? `前 ${(n / 100).toFixed(2)}%` : ''
}

function endgameTiles (stats) {
  const tiles = []
  const off = (key, label) => tiles.push({ key, label, main: '本期暂无记录', sub: '还没打哦～', off: true })

  const stable = Math.trunc(num(stats.stable_zone_layer_count, 0))
  const cur = Math.trunc(num(stats.cur_period_zone_layer_count, 0))
  const fullS = Math.trunc(num(stats.challenge_full_s_times, 0))
  if (stable || cur) {
    const bits = []
    if (cur) bits.push(`本期 ${cur} 层`)
    if (fullS) bits.push(`满星 ${fullS} 次`)
    tiles.push({
      key: 'defense',
      label: '式舆防卫战',
      main: stable ? `稳定区 ${stable} 层` : `本期 ${cur} 层`,
      sub: bits.join(' · '),
      off: false,
    })
  } else off('defense', '式舆防卫战')

  const hadal = isObject(stats.hadal_brief) && isObject(stats.hadal_brief.hadal_brief_v2) ? stats.hadal_brief.hadal_brief_v2 : {}
  const hadalScore = Math.trunc(num(hadal.score, 0))
  if (hadalScore > 0) {
    const bits = []
    const rating = String(hadal.rating || '').trim()
    if (rating) bits.push(`${rating} 评级`)
    const rp = rankText(hadal.rank_percent)
    if (rp) bits.push(rp)
    const maxScore = Math.trunc(num(hadal.max_score, 0))
    if (maxScore > 0) bits.push(`满分 ${fmtInt(maxScore)} 分`)
    tiles.push({ key: 'hadal', label: '危局强袭战', main: `${fmtInt(hadalScore)} 分`, sub: bits.join(' · '), off: false })
  } else off('hadal', '危局强袭战')

  const frontier = isObject(stats.void_front_brief) ? stats.void_front_brief : {}
  const frontierScore = Math.trunc(num(frontier.total_score, 0))
  if (frontierScore > 0) {
    const bits = []
    const ending = String(frontier.ending_record_name || '').trim()
    if (ending) bits.push(`结局「${ending}」`)
    const rp = rankText(frontier.rank_percent)
    if (rp) bits.push(rp)
    tiles.push({ key: 'frontier', label: '临界推演', main: `${fmtInt(frontierScore)} 分`, sub: bits.join(' · '), off: false })
  } else off('frontier', '临界推演')

  const frontier2 = isObject(stats.void_front_brief_v2) ? stats.void_front_brief_v2 : {}
  const frontier2Score = Math.trunc(num(frontier2.total_score, 0))
  if (frontier2Score > 0) {
    const bits = []
    const rp = rankText(frontier2.rank_percent)
    if (rp) bits.push(rp)
    tiles.push({ key: 'frontier2', label: '启幕编演', main: `${fmtInt(frontier2Score)} 分`, sub: bits.join(' · '), off: false })
  } else off('frontier2', '启幕编演')

  const tower = Math.trunc(num(stats.climbing_tower_layer, 0))
  if (tower > 0) {
    tiles.push({
      key: 'tower',
      label: '拟真鏖战试炼',
      main: `第 ${tower} 层`,
      sub: `百层试炼${tower >= 100 ? '已通关' : '挑战中'}`,
      off: false,
    })
  } else off('tower', '拟真鏖战试炼')

  const rab = isObject(stats.rab_brief) ? stats.rab_brief : {}
  const rabScore = Math.trunc(num(rab.highest_score, 0))
  if (rabScore > 0) {
    const bits = []
    const stage = Math.trunc(num(rab.cur_stage, 0))
    if (stage > 0) bits.push(`第 ${stage} 阶段`)
    const rank = num(rab.rank, 0)
    if (rank > 0 && rank < 9999) bits.push(`前 ${(rank / 100).toFixed(2)}%`)
    tiles.push({ key: 'rab', label: '枯萎苗圃', main: `${fmtInt(rabScore)} 分`, sub: bits.join(' · '), off: false })
  } else off('rab', '枯萎苗圃')

  return tiles
}

/** 把接口原始数据整理成渲染需要的只读视图。 */
export function buildZzzNamecardView (info) {
  if (!info || typeof info !== 'object' || !info.data || typeof info.data !== 'object') {
    throw new Error('缺少绝区零名片数据')
  }
  const d = info.data
  const stats = isObject(d.stats) ? d.stats : {}
  const gameShow = isObject(d.game_data_show) ? d.game_data_show : {}
  const uid = String(info.uid || '')
  const nickname = String(info.nickname || stats.nickname || '绝区零玩家')
  const level = hasValue(info.level) ? info.level : stats.level
  const world = String(stats.world_level_name || '').trim()
  const title = String(gameShow.personal_title || '').trim()
  const coins = (Array.isArray(stats.commemorative_coins_list) ? stats.commemorative_coins_list : [])
    .reduce((sum, c) => sum + Math.trunc(num(c?.num, 0)), 0)

  const identityParts = []
  if (hasValue(level)) identityParts.push(`绳匠等级 Lv.${level}`)
  if (world) identityParts.push(`绳匠头衔 ${world}`)
  if (title) identityParts.push(`个人称号「${title}」`)
  if (coins > 0) identityParts.push(`调查协会纪念币 ${fmtInt(coins)} 枚`)

  const avatars = Array.isArray(d.avatar_list) ? d.avatar_list : []
  const chosen = avatars.filter((a) => a?.is_chosen)
  const picked = (chosen.length ? chosen : [...avatars].sort((a, b) => {
    const r = (String(b?.rarity || '') === 'S' ? 1 : 0) - (String(a?.rarity || '') === 'S' ? 1 : 0)
    if (r !== 0) return r
    const lv = num(b?.level, 0) - num(a?.level, 0)
    if (lv !== 0) return lv
    return num(b?.rank, 0) - num(a?.rank, 0)
  })).slice(0, 8)
  const characters = picked.map((a) => ({
    name: String(a?.name_mi18n || a?.name || '未知代理人'),
    level: hasValue(a?.level) ? String(a.level) : '',
    rarity: String(a?.rarity || '').trim(),
    camp: String(a?.camp_name_mi18n || '').trim(),
  }))

  const areasRaw = Array.isArray(d.area_collections) ? d.area_collections : []
  const areas = [...areasRaw]
    .sort((a, b) => num(b?.collection_progress, 0) - num(a?.collection_progress, 0))
    .slice(0, 10)
    .map((a) => ({
      name: String(a?.name || '未知区域'),
      pct: Math.max(0, Math.min(100, Math.trunc(num(a?.collection_progress, 0)))),
    }))

  const avatarCount = hasValue(stats.avatar_num) ? intText(stats.avatar_num) : ''

  return {
    uid,
    nickname,
    level,
    generatedAt: info.generatedAt || new Date().toISOString(),
    target: Boolean(info.target),
    identity: identityParts.join(' · '),
    metrics: [
      { label: '活跃天数', value: intText(stats.active_days), unit: '天' },
      { label: '代理人', value: intText(stats.avatar_num), unit: '位' },
      { label: '邦布', value: intText(stats.buddy_num), unit: '只' },
      { label: '成就', value: intText(stats.achievement_count), unit: '个' },
    ],
    endgames: endgameTiles(stats),
    characters,
    avatarCount,
    areas,
    areaTotal: areasRaw.length,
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
  const note = view.identity ? wrapText(view.identity, font, INNER_W - 4, 2) : null
  const h = 74 + tileH + (note ? 16 + note.lines.length * LINE_H : 0) + 24
  return {
    h,
    draw (cv, top) {
      cv.borderRect(CARD_X, top, CARD_W, h, 26, THEME.edge, '#FFFFFF')
      sectionTitle(cv, top, '绳匠总览', '', font)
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
      if (note) {
        let ny = y + tileH + 16
        for (const line of note.lines) {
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
  const rows = 3
  const h = 74 + rows * tileH + (rows - 1) * gap + 24
  return {
    h,
    draw (cv, top) {
      cv.borderRect(CARD_X, top, CARD_W, h, 26, THEME.edge, '#FFFFFF')
      sectionTitle(cv, top, '玩法记录', '本期', font)
      const y0 = top + 74
      for (let i = 0; i < view.endgames.length; i++) {
        const c = view.endgames[i]
        const style = ENDGAME_STYLES[c.key] || ENDGAME_STYLES.defense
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
  const right = view.avatarCount ? `共 ${view.avatarCount} 位` : ''
  return {
    h,
    draw (cv, top) {
      cv.borderRect(CARD_X, top, CARD_W, h, 26, THEME.edge, '#FFFFFF')
      sectionTitle(cv, top, '展示代理人', right, font)
      const y0 = top + 74
      if (empty) {
        cv.borderRect(CARD_X + INNER_PAD, y0, INNER_W, 92, 16, THEME.blueEdge, THEME.blueSoft)
        drawText(cv, '还没有可展示的代理人～', CARD_X + INNER_PAD + 18, y0 + 28, font, THEME.muted)
        return
      }
      for (let i = 0; i < view.characters.length; i++) {
        const c = view.characters[i]
        const x = CARD_X + INNER_PAD + (i % cols) * (tileW + gap)
        const y = y0 + Math.floor(i / cols) * (tileH + gap)
        const s = c.rarity === 'S'
        cv.borderRect(x, y, tileW, tileH, 16, s ? THEME.goldEdge : THEME.blueEdge, s ? THEME.goldSoft : THEME.blueSoft)
        drawText(cv, trimEllipsis(c.name, font, tileW - 28), x + 14, y + 10, font, THEME.text)
        const bits = []
        if (c.level) bits.push(`Lv.${c.level}`)
        if (c.rarity) bits.push(`${c.rarity}级`)
        drawText(cv, bits.join(' · ') || '—', x + 14, y + 46, font, s ? THEME.goldDeep : THEME.primaryDark, tileW - 28)
        if (c.camp) drawText(cv, trimEllipsis(c.camp, font, tileW - 28), x + 14, y + 82, font, THEME.muted)
      }
    },
  }
}

function areasCard (view, font) {
  const cols = 2
  const gapX = 12
  const gapY = 10
  const tileW = Math.floor((INNER_W - gapX) / cols)
  const tileH = 66
  const rows = Math.ceil(view.areas.length / cols)
  const h = 74 + rows * tileH + (rows - 1) * gapY + 24
  const right = view.areaTotal ? `共 ${view.areaTotal} 处` : ''
  return {
    h,
    draw (cv, top) {
      cv.borderRect(CARD_X, top, CARD_W, h, 26, THEME.edge, '#FFFFFF')
      sectionTitle(cv, top, '地区收集', right, font)
      const y0 = top + 74
      for (let i = 0; i < view.areas.length; i++) {
        const a = view.areas[i]
        const x = CARD_X + INNER_PAD + (i % cols) * (tileW + gapX)
        const y = y0 + Math.floor(i / cols) * (tileH + gapY)
        cv.borderRect(x, y, tileW, tileH, 14, THEME.edge, '#FAFDFF')
        drawText(cv, trimEllipsis(a.name, font, tileW - 110), x + 14, y + 8, font, THEME.text, tileW - 100)
        const pctText = `${a.pct}%`
        const pw = measure(pctText, font)
        drawText(cv, pctText, x + tileW - 14 - pw, y + 8, font, THEME.primaryDark)
        const barW = tileW - 28
        cv.roundRect(x + 14, y + 46, barW, 8, 4, THEME.line)
        if (a.pct > 0) cv.roundRect(x + 14, y + 46, Math.max(8, Math.floor(barW * a.pct / 100)), 8, 4, THEME.primary)
      }
    },
  }
}

/** 渲染绝区零绳匠名片（纯文字/色块，1200px PNG）。 */
export function renderZzzNamecard (info) {
  const view = buildZzzNamecardView(info)
  const font = bodyFont()
  const blocks = [overviewCard(view, font), endgameCard(view, font), charactersCard(view, font)]
  if (view.areas.length) blocks.push(areasCard(view, font))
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
    kicker: '米游社 · 绝区零',
    title: '绝区零绳匠名片',
  })
  for (const b of blocks) {
    b.draw(cv, y)
    y += b.h + CARD_GAP
  }
  drawFooter(cv, footerTop, font, view.generatedAt, NAME_NOTE, '数据来自米游社 · 绝区零战绩总览')
  return encodePng(W, H, cv.buf)
}
