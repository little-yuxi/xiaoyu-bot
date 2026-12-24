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
const HYG_NOTE = '数据来自米游社 · 星布谷地种星人名片；仅展示公开名片，纯文字卡片不附带游戏图标。'

function num (v, fallback = 0) {
  const n = Number(v)
  return Number.isFinite(n) ? n : fallback
}

function shown (v, fallback = '—') {
  return v === null || v === undefined || v === '' ? fallback : String(v)
}

function pad2 (n) {
  return String(n).padStart(2, '0')
}

function fmtTs (value) {
  if (value === null || value === undefined || value === '') return '—'
  const seconds = Number(value)
  if (!Number.isFinite(seconds) || seconds <= 0) return '—'
  const d = new Date((seconds + 8 * 3600) * 1000)
  return `${d.getUTCFullYear()}-${pad2(d.getUTCMonth() + 1)}-${pad2(d.getUTCDate())} ${pad2(d.getUTCHours())}:${pad2(d.getUTCMinutes())}`
}

function regionLabel (region, role, card) {
  return shown(card?.region_name || role?.region_name, region === 'prod_qd_cn' ? '未知区服' : '露卡之心')
}

function onlineLabel (raw) {
  if (raw === null || raw === undefined || raw === '') return '—'
  if (raw === true || raw === 1 || raw === '1' || raw === 'true' || raw === 'True') return '在线'
  return '离线'
}

/** 把接口原始数据整理成渲染需要的只读视图。 */
export function buildHygNamecardView (info) {
  if (!info || typeof info !== 'object' || (!info.index && !info.basic && !info.role)) {
    throw new Error('缺少星布谷地名片数据')
  }
  const role = info.role && typeof info.role === 'object' ? info.role : {}
  const basic = info.basic && typeof info.basic === 'object' ? info.basic : {}
  const index = info.index && typeof info.index === 'object' ? info.index : {}
  const npc = info.npc && typeof info.npc === 'object' ? info.npc : {}
  const card = info.card && typeof info.card === 'object' ? info.card : {}
  const stats = info.cardStats && typeof info.cardStats === 'object' ? info.cardStats : {}
  const uid = shown(role.game_uid ?? info.uid, '')
  const nickname = String(basic.nickname || role.nickname || '星布谷地种星人')
  const regionName = regionLabel(info.region, role, card)
  const rawGalaxy = String(basic.galaxy_name || role.galaxy_name || '').trim()
  const galaxy = rawGalaxy && !rawGalaxy.endsWith('星系') ? `${rawGalaxy}星系` : rawGalaxy
  const level = card.level ?? basic.planet_tree_level ?? role.planet_tree_level ?? 0
  const loginDays = basic.cumulative_login_days || stats['入住天数'] || 0
  const treeLevel = basic.planet_tree_level || role.planet_tree_level || 0
  const npcList = Array.isArray(index.npc_list) && index.npc_list.length
    ? index.npc_list
    : (Array.isArray(npc.nap_list) ? npc.nap_list : [])
  const npcs = npcList.map((it) => ({
    name: String(it?.name_mi18n || it?.name || '未知友邻'),
    favor: it?.favor_level === null || it?.favor_level === undefined || it?.favor_level === '' ? '—' : String(it.favor_level),
  }))
  const codex = index.codex && typeof index.codex === 'object' ? index.codex : {}
  const total = codex.total_progress && typeof codex.total_progress === 'object' ? codex.total_progress : {}
  const cur = num(total.cur, 0)
  const tot = num(total.total, 0)
  const percent = total.percent !== null && total.percent !== undefined
    ? num(total.percent, 0)
    : (tot ? Math.round(cur * 1000 / tot) / 10 : 0)
  const codexRows = (Array.isArray(codex.list) ? codex.list : []).map((it) => {
    const c = num(it?.cur, 0)
    const t = num(it?.total, 0)
    return {
      name: String(it?.name || '-'),
      cur: c,
      total: t,
      pct: t ? Math.max(0, Math.min(100, c * 100 / t)) : 0,
    }
  })
  const codexScore = String(codex.codex_score || '0')
  const houseScore = shown(stats['房屋评分'], '—')
  const achievement = index.achievement && typeof index.achievement === 'object' ? index.achievement : {}
  const achRaw = achievement.most_recent_score
  const regRaw = role.register_time || basic.register_time
  const lastRaw = role.last_login_time || basic.last_login_time
  const onlineRaw = role.is_online ?? basic.is_online
  const narrative = [
    galaxy || null,
    `入住第 ${fmtInt(num(loginDays))} 天`,
    `露卡树 ${level} 级`,
    `友邻 ${npcs.length} 位`,
    `万象收藏 ${percent.toFixed(1).replace(/\.0$/, '')}%`,
  ].filter(Boolean).join(' · ')

  return {
    uid,
    nickname,
    regionName,
    galaxy: galaxy || '—',
    level: String(level),
    generatedAt: info.generatedAt || new Date().toISOString(),
    target: Boolean(info.target),
    metrics: [
      { label: '入住天数', value: fmtInt(num(loginDays)), unit: '天' },
      { label: '露卡树', value: String(level), unit: '级' },
      { label: '入住友邻', value: fmtInt(npcs.length), unit: '位' },
      { label: '万象收藏', value: `${percent.toFixed(1).replace(/\.0$/, '')}%`, unit: '' },
    ],
    narrative,
    profile: [
      { label: '当前星系', value: galaxy || '—' },
      { label: '注册时间', value: fmtTs(regRaw) },
      { label: '最近登录', value: fmtTs(lastRaw) },
      { label: '在线状态', value: onlineLabel(onlineRaw) },
      { label: '成就分', value: achRaw === null || achRaw === undefined || achRaw === '' ? '—' : `${achRaw} 分` },
      { label: '万象收藏值', value: codexScore },
      { label: '房屋评分', value: houseScore },
    ],
    npcs,
    codex: { cur, total: tot, percent, score: codexScore, scoreText: shown(codexScore, '0'), rows: codexRows },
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
      sectionTitle(cv, top, '种星人总览', '', font)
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

function profileCard (view, font) {
  const cols = 3
  const gap = 12
  const tileW = Math.floor((INNER_W - gap * (cols - 1)) / cols)
  const tileH = 84
  const rows = Math.ceil(view.profile.length / cols)
  const gridH = rows * tileH + (rows - 1) * gap
  const h = 74 + gridH + 24
  return {
    h,
    draw (cv, top) {
      cv.borderRect(CARD_X, top, CARD_W, h, 26, THEME.edge, '#FFFFFF')
      sectionTitle(cv, top, '种星人档案', '', font)
      const y0 = top + 74
      for (let i = 0; i < view.profile.length; i++) {
        const it = view.profile[i]
        const x = CARD_X + INNER_PAD + (i % cols) * (tileW + gap)
        const y = y0 + Math.floor(i / cols) * (tileH + gap)
        cv.borderRect(x, y, tileW, tileH, 16, '#E1ECF9', '#FAFDFF')
        drawText(cv, it.label, x + 14, y + 10, font, THEME.muted, tileW - 28)
        drawText(cv, trimEllipsis(it.value, font, tileW - 28), x + 14, y + 44, font, THEME.text, tileW - 28)
      }
    },
  }
}

function npcsCard (view, font) {
  const cols = 4
  const gap = 12
  const tileW = Math.floor((INNER_W - gap * (cols - 1)) / cols)
  const tileH = 100
  const empty = !view.npcs.length
  const rows = empty ? 1 : Math.ceil(view.npcs.length / cols)
  const gridH = empty ? 84 : rows * tileH + (rows - 1) * gap
  const h = 74 + gridH + 24
  return {
    h,
    draw (cv, top) {
      cv.borderRect(CARD_X, top, CARD_W, h, 26, THEME.edge, '#FFFFFF')
      sectionTitle(cv, top, '友邻', `共 ${view.npcs.length} 位`, font)
      const y0 = top + 74
      if (empty) {
        cv.borderRect(CARD_X + INNER_PAD, y0, INNER_W, 84, 16, THEME.blueEdge, THEME.blueSoft)
        drawText(cv, '还没有遇见友邻～', CARD_X + INNER_PAD + 18, y0 + 23, font, THEME.muted)
        return
      }
      for (let i = 0; i < view.npcs.length; i++) {
        const it = view.npcs[i]
        const x = CARD_X + INNER_PAD + (i % cols) * (tileW + gap)
        const y = y0 + Math.floor(i / cols) * (tileH + gap)
        cv.borderRect(x, y, tileW, tileH, 16, '#E1ECF9', '#FAFDFF')
        drawText(cv, trimEllipsis(it.name, font, tileW - 28), x + 14, y + 10, font, THEME.text, tileW - 28)
        drawText(cv, `好感 Lv.${it.favor}`, x + 14, y + 54, font, THEME.primaryDark, tileW - 28)
      }
    },
  }
}

function codexCard (view, font) {
  const rowH = 46
  const rows = view.codex.rows
  const empty = !rows.length
  const gridH = empty ? 84 : rows.length * rowH
  const h = 74 + gridH + 24
  const right = `${view.codex.cur}/${view.codex.total} · ${view.codex.percent.toFixed(1).replace(/\.0$/, '')}%`
  return {
    h,
    draw (cv, top) {
      cv.borderRect(CARD_X, top, CARD_W, h, 26, THEME.edge, '#FFFFFF')
      sectionTitle(cv, top, '万象收藏', right, font)
      const y0 = top + 74
      if (empty) {
        cv.borderRect(CARD_X + INNER_PAD, y0, INNER_W, 84, 16, THEME.blueEdge, THEME.blueSoft)
        drawText(cv, '还没有万象收藏数据～', CARD_X + INNER_PAD + 18, y0 + 23, font, THEME.muted)
        return
      }
      const nameW = 230
      const barX = CARD_X + INNER_PAD + 250
      const valW = 130
      const barW = INNER_W - 250 - valW - 16
      for (let i = 0; i < rows.length; i++) {
        const it = rows[i]
        const y = y0 + i * rowH
        drawText(cv, trimEllipsis(it.name, font, nameW), CARD_X + INNER_PAD, y + 2, font, THEME.text, nameW)
        cv.roundRect(barX, y + 10, barW, 14, 7, '#E4EFFB')
        cv.roundRect(barX, y + 10, Math.max(4, barW * it.pct / 100), 14, 7, it.pct >= 100 ? THEME.green : THEME.primary)
        drawText(cv, `${fmtInt(it.cur)}/${fmtInt(it.total)}`, barX + barW + 16, y + 2, font, THEME.muted, valW)
      }
    },
  }
}

/** 渲染星布谷地种星人名片（纯文字/色块，1200px PNG）。 */
export function renderHygNamecard (info) {
  const view = buildHygNamecardView(info)
  const font = bodyFont()
  const blocks = [
    overviewCard(view, font),
    profileCard(view, font),
    npcsCard(view, font),
    codexCard(view, font),
  ]
  let y = HEADER_TOP + HEADER_H + 20
  let bottom = y
  for (const b of blocks) bottom += b.h + CARD_GAP
  bottom -= CARD_GAP
  const footerTop = bottom + 24
  const noteLines = wrapText(HYG_NOTE, font, CARD_W - 40, 2).lines.length
  const H = footerTop + noteLines * LINE_H + 14 + LINE_H + 40
  const cv = new Canvas(W, H, THEME.bg)
  drawBackground(cv, H)
  drawHeader(cv, { uid: view.uid, nickname: view.nickname }, font, {
    kicker: `米游社 · ${view.regionName}`,
    title: '星布谷地名片',
  })
  for (const b of blocks) {
    b.draw(cv, y)
    y += b.h + CARD_GAP
  }
  drawFooter(cv, footerTop, font, view.generatedAt, HYG_NOTE, '数据来自米游社 · 星布谷地种星人名片')
  return encodePng(W, H, cv.buf)
}
