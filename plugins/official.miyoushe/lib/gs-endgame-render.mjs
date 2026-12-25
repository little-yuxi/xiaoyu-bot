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

const MODE_NAMES = { 1: '简单', 2: '普通', 3: '困难', 4: '卓越', 5: '月谕' }
const ROMAN = ['', 'I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X', 'XI', 'XII']
const NOTE_THEATER = '数据来自米游社 · 幻想真境剧诗战绩；仅展示公开战绩，纯文字卡片不附带游戏图标。'
const NOTE_SAGA = '数据来自米游社 · 幽境危战战绩；仅展示公开战绩，纯文字卡片不附带游戏图标。'
const SOURCE_THEATER = '数据来自米游社 · 幻想真境剧诗战绩'
const SOURCE_SAGA = '数据来自米游社 · 幽境危战战绩'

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

function pad2 (n) {
  return String(Math.trunc(num(n))).padStart(2, '0')
}

function characterName (id, fallback) {
  const key = String(id ?? '').trim()
  if (key && GS_CHARACTER_NAMES[key]) return GS_CHARACTER_NAMES[key]
  if (fallback) return String(fallback)
  return key ? `角色 ${key}` : '未知角色'
}

function fmtTs (ts) {
  const n = Number(ts)
  if (!Number.isFinite(n) || n <= 0) return ''
  const d = new Date(n * 1000 + 8 * 3600 * 1000)
  return `${pad2(d.getUTCMonth() + 1)}-${pad2(d.getUTCDate())} ${pad2(d.getUTCHours())}:${pad2(d.getUTCMinutes())}`
}

function fmtDps (value) {
  const n = Number(value)
  if (!Number.isFinite(n)) return '—'
  if (n >= 10000) return `${(n / 10000).toFixed(1)}w`
  return String(Math.trunc(n))
}

function dateRangeText (sched) {
  const sd = sched?.start_date_time
  const ed = sched?.end_date_time
  if (!isObject(sd) || !isObject(ed)) return ''
  const keys = ['month', 'day']
  if (!keys.every((k) => sd[k] !== undefined && ed[k] !== undefined)) return ''
  return `${pad2(sd.month)}-${pad2(sd.day)} ～ ${pad2(ed.month)}-${pad2(ed.day)}`
}

function periodWord (period) {
  return period === 'prev' ? '上期' : '本期'
}

function scheduleStartMs (sched) {
  const st = sched?.start_date_time
  if (!isObject(st)) return null
  const year = num(st.year, NaN)
  const month = num(st.month, NaN)
  const day = num(st.day, NaN)
  const hour = num(st.hour, NaN)
  const minute = num(st.minute, NaN)
  if (![year, month, day, hour, minute].every(Number.isFinite)) return null
  return Date.UTC(year, month - 1, day, hour, minute) - 8 * 3600 * 1000
}

function buildTheaterView (info, period) {
  const arr = Array.isArray(info?.data?.data) ? info.data.data : []
  const item = arr[period === 'prev' ? 1 : 0] || null
  const detail = item?.detail || {}
  const roundsRaw = Array.isArray(detail.rounds_data) ? detail.rounds_data : []
  const base = {
    mode: 'theater',
    uid: shown(info.uid, ''),
    nickname: shown(info.nickname, '旅行者'),
    period,
    generatedAt: info.generatedAt || new Date().toISOString(),
  }
  if (!item || !item.has_detail_data || !roundsRaw.length) {
    return {
      ...base,
      empty: true,
      emptyMessage: period === 'prev'
        ? '上期没有幻想真境剧诗记录～'
        : '这一期还没有幻想真境剧诗记录，等打完再来看看吧～',
    }
  }

  const stat = item.stat || {}
  const dstat = detail.detail_stat || {}
  const sched = item.schedule || {}
  const sd = sched.start_date_time || {}
  const year = sd.year
  const month = sd.month
  const diffId = num(dstat.difficulty_id || stat.difficulty_id, 0)
  const mode = MODE_NAMES[diffId] || '未知'
  const periodLabel = year && month
    ? `${periodWord(period)} · ${year}年${month}月 · ${mode}模式`
    : `${periodWord(period)} · ${mode}模式`
  const medals = Array.isArray(stat.get_medal_round_list)
    ? stat.get_medal_round_list
    : (Array.isArray(dstat.get_medal_round_list) ? dstat.get_medal_round_list : [])
  const got = medals.filter(Boolean).length
  const total = medals.length || roundsRaw.length
  const maxRound = num(dstat.max_round_id ?? stat.max_round_id ?? roundsRaw.length, roundsRaw.length)
  const tarot = dstat.tarot_finished_cnt ?? stat.tarot_finished_cnt ?? 0
  const coin = stat.coin_num ?? 0
  const totalTime = num(detail.fight_statisic?.total_use_time, 0)
  const bonus = num(stat.avatar_bonus_num, 0)
  const rent = num(stat.rent_cnt, 0)

  const rounds = roundsRaw.map((rd) => {
    const sp = rd?.splendour_buff || {}
    const buffs = (Array.isArray(sp.buffs) ? sp.buffs : []).map((b) => ({
      name: shown(b?.name, '祝福'),
      level: num(b?.level, 0),
    }))
    const serial = num(rd?.tarot_serial_no, 0)
    const avatars = (Array.isArray(rd?.avatars) ? rd.avatars : []).map((a) => {
      const id = a?.avatar_id ?? a?.id
      const type = num(a?.avatar_type, 1)
      return {
        id: shown(id, ''),
        name: characterName(id, a?.name),
        level: shown(a?.level, ''),
        type,
        tag: type === 2 ? '试用' : (type === 3 ? '助演' : ''),
      }
    })
    return {
      roundId: shown(rd?.round_id, '—'),
      isTarot: Boolean(rd?.is_tarot),
      title: rd?.is_tarot
        ? `圣牌挑战 ${ROMAN[serial] || serial || '—'}`
        : `第${shown(rd?.round_id, '—')}幕`,
      gotMedal: Boolean(rd?.is_get_medal),
      finishAt: fmtTs(rd?.finish_time),
      avatars,
      buffLevel: num(sp.summary?.total_level, 0),
      buffs,
      enemies: (Array.isArray(rd?.enemies) ? rd.enemies : []).map((e) => String(e?.name || '')).filter(Boolean),
      choices: (Array.isArray(rd?.choice_cards) ? rd.choice_cards : []).map((c) => String(c?.name || '')).filter(Boolean),
    }
  })

  return {
    ...base,
    empty: false,
    periodLabel,
    difficultyId: diffId,
    modeName: mode,
    metrics: [
      { label: '星章', value: `${got}/${total}`, unit: '', sub: '已获得' },
      { label: '最佳记录', value: `第${maxRound}幕`, unit: '', sub: `${mode}模式` },
      { label: '圣牌', value: String(tarot), unit: '', sub: '已通过' },
      { label: '幻剧之花', value: String(coin), unit: '', sub: '本期消耗' },
    ],
    extra: `总耗时 ${totalTime}秒 · 场外声援 ${bonus}次 · 助演 ${rent}次`,
    rounds,
  }
}

function buildSagaMode (mdata, key, label) {
  const m = isObject(mdata) ? mdata : {}
  const best = isObject(m.best) ? m.best : {}
  const hasData = Boolean(m.has_data) && Object.keys(best).length > 0
  if (!hasData) {
    return { key, label, hasData: false, difficulty: null, second: null, bestLabel: '—', challenges: [] }
  }
  const difficulty = shown(best.difficulty, '—')
  const second = best.second === null || best.second === undefined ? null : num(best.second, 0)
  const challenges = (Array.isArray(m.challenge) ? m.challenge : []).map((c) => {
    const monster = isObject(c?.monster) ? c.monster : {}
    const records = (Array.isArray(c?.best_avatar) ? c.best_avatar : []).slice(0, 2).map((b, i) => ({
      label: i === 0 ? '最强一击' : '最高总伤害',
      name: characterName(b?.avatar_id, b?.name),
      dps: fmtDps(b?.dps),
    }))
    return {
      name: shown(c?.name || monster.name, '强敌'),
      level: shown(monster.level, ''),
      second: c?.second === null || c?.second === undefined ? null : num(c.second, 0),
      records,
      teams: (Array.isArray(c?.teams) ? c.teams : []).map((t) => String(t?.name || '')).filter(Boolean),
    }
  })
  return {
    key,
    label,
    hasData: true,
    difficulty,
    second,
    bestLabel: `N${difficulty} · ${second ?? '—'}秒`,
    challenges,
  }
}

function buildSagaView (info, period) {
  const arr = Array.isArray(info?.data?.data) ? info.data.data : []
  const item = arr[period === 'prev' ? 1 : 0] || null
  const base = {
    mode: 'saga',
    uid: shown(info.uid, ''),
    nickname: shown(info.nickname, '旅行者'),
    period,
    generatedAt: info.generatedAt || new Date().toISOString(),
  }
  if (!item) {
    return { ...base, empty: true, emptyMessage: '没有查到幽境危战的数据，稍后再试试吧～' }
  }
  const sched = item.schedule || {}
  const single = isObject(item.single) ? item.single : {}
  const mp = isObject(item.mp) ? item.mp : {}
  if (!single.has_data && !mp.has_data) {
    let message
    if (period === 'prev') {
      message = '上期没有幽境危战挑战记录～'
    } else {
      const st = sched.start_date_time || {}
      const startMs = scheduleStartMs(sched)
      const genMs = Date.parse(info.generatedAt || '')
      const nowMs = Number.isFinite(genMs) ? genMs : Date.now()
      message = startMs !== null && nowMs < startMs
        ? `本期「${sched.name || '幽境危战'}」还没开启哦～ ${st.month}月${st.day}日 ${pad2(st.hour)}:${pad2(st.minute)} 开始，开启后再来看看吧～`
        : '这一期还没有幽境危战记录，等挑战之后再来看看吧～'
    }
    return { ...base, empty: true, emptyMessage: message }
  }

  const singleMode = buildSagaMode(single, 'single', '单人挑战')
  const mpMode = buildSagaMode(mp, 'mp', '组队挑战')
  const sName = String(sched.name || '幽境危战')
  const periodLabel = `${periodWord(period)} · ${sName}`
  const range = dateRangeText(sched)
  return {
    ...base,
    empty: false,
    periodLabel,
    scheduleName: sName,
    dateRange: range,
    modes: [singleMode, mpMode],
    metrics: [
      {
        label: '单人难度',
        value: singleMode.hasData ? `N${singleMode.difficulty}` : '—',
        unit: '',
        sub: singleMode.hasData ? '已挑战' : '未挑战',
      },
      {
        label: '单人用时',
        value: singleMode.hasData && singleMode.second !== null ? String(singleMode.second) : '—',
        unit: singleMode.hasData && singleMode.second !== null ? '秒' : '',
        sub: singleMode.hasData ? '单人挑战' : '未挑战',
      },
      {
        label: '组队难度',
        value: mpMode.hasData ? `N${mpMode.difficulty}` : '—',
        unit: '',
        sub: mpMode.hasData ? '已挑战' : '未挑战',
      },
      {
        label: '组队用时',
        value: mpMode.hasData && mpMode.second !== null ? String(mpMode.second) : '—',
        unit: mpMode.hasData && mpMode.second !== null ? '秒' : '',
        sub: mpMode.hasData ? '组队挑战' : '未挑战',
      },
    ],
    extra: range ? `活动时间 ${range}` : '',
  }
}

/** 把米游社剧诗或幽境接口数据整理为只读视图。 */
export function buildGsEndgameView (info) {
  if (!info || typeof info !== 'object') throw new Error('缺少终局战绩数据')
  const mode = info.mode
  if (mode === 'theater') return buildTheaterView(info, info.period === 'prev' ? 'prev' : 'current')
  if (mode === 'saga') return buildSagaView(info, info.period === 'prev' ? 'prev' : 'current')
  throw new Error('缺少终局战绩类型')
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

function overviewCard (view, font) {
  const gap = 12
  const tileW = Math.floor((INNER_W - gap * 3) / 4)
  const tileH = 156
  const extraLines = view.extra ? wrapText(view.extra, font, INNER_W - 4, 2).lines : []
  const h = 74 + tileH + (extraLines.length ? 12 + extraLines.length * LINE_H : 0) + 24
  return {
    h,
    draw (cv, top) {
      cv.borderRect(CARD_X, top, CARD_W, h, 26, THEME.edge, '#FFFFFF')
      sectionTitle(cv, top, view.mode === 'theater' ? '幻想真境剧诗总览' : '幽境危战总览', view.periodLabel, font)
      const y = top + 74
      for (let i = 0; i < view.metrics.length; i++) {
        const m = view.metrics[i]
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
      for (const line of extraLines) {
        drawText(cv, line, CARD_X + INNER_PAD, ny, font, THEME.muted)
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
      sectionTitle(cv, top, view.mode === 'theater' ? '幻想真境剧诗记录' : '幽境危战记录', '', font)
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

function makeTheaterRoundBlock (rd, font) {
  const boxX = CARD_X + INNER_PAD
  const boxW = INNER_W
  const p = 16
  const innerX = boxX + p
  const cw = boxW - p * 2
  const colW = Math.floor((cw - 12) / 2)
  const avLines = rd.avatars.length
    ? rd.avatars.map((a) => `${a.name}${a.level ? ` Lv.${a.level}` : ''}${a.tag ? `（${a.tag}）` : ''}`)
    : ['没有队伍记录']
  const avRows = Math.ceil(avLines.length / 2)
  const avLineH = 32
  const metas = []
  if (rd.buffLevel || rd.buffs.length) {
    const detail = rd.buffs.map((b) => `${b.name} Lv.${b.level}`).join(' / ')
    metas.push({
      text: `祝福 Lv.${rd.buffLevel}${detail ? ` · ${detail}` : ''}`,
      lines: wrapText(`祝福 Lv.${rd.buffLevel}${detail ? ` · ${detail}` : ''}`, font, cw, 2).lines,
    })
  }
  if (rd.enemies.length) {
    const t = `敌人：${rd.enemies.join(' / ')}`
    metas.push({ text: t, lines: wrapText(t, font, cw, 2).lines })
  }
  if (rd.choices.length) {
    const t = `收获：${rd.choices.join(' / ')}`
    metas.push({ text: t, lines: wrapText(t, font, cw, 2).lines })
  }
  const metaH = metas.reduce((sum, m) => sum + m.lines.length * 30 + 4, 0)
  const h = 14 + 36 + avRows * avLineH + 8 + metaH + 8
  return {
    h,
    draw (cv, top) {
      cv.borderRect(boxX, top, boxW, h, 16, THEME.blueEdge, '#FAFDFF')
      const titleY = top + 12
      drawText(cv, rd.title, innerX, titleY, font, rd.isTarot ? THEME.primaryDark : THEME.text, cw - 280)
      const right = `${rd.gotMedal ? '已得星章' : '未得星章'}${rd.finishAt ? ` · ${rd.finishAt}` : ''}`
      const rw = measure(right, font)
      drawText(cv, right, innerX + cw - rw, titleY, font, rd.gotMedal ? THEME.primaryDark : THEME.muted)
      let y = titleY + 36
      for (let i = 0; i < avLines.length; i++) {
        const x = innerX + (i % 2) * (colW + 12)
        drawText(cv, trimEllipsis(avLines[i], font, colW), x, y + Math.floor(i / 2) * avLineH, font, THEME.text)
      }
      y += avRows * avLineH + 8
      for (const m of metas) {
        for (const line of m.lines) {
          drawText(cv, line, innerX, y, font, THEME.muted)
          y += 30
        }
        y += 4
      }
    },
  }
}

function theaterRoundsCard (view, font) {
  const blocks = view.rounds.map((rd) => makeTheaterRoundBlock(rd, font))
  const gap = 12
  const total = blocks.reduce((s, b) => s + b.h, 0) + Math.max(0, blocks.length - 1) * gap
  const h = 74 + total + 24
  return {
    h,
    draw (cv, top) {
      cv.borderRect(CARD_X, top, CARD_W, h, 26, THEME.edge, '#FFFFFF')
      sectionTitle(cv, top, '演出记录', `共 ${view.rounds.length} 幕`, font)
      let y = top + 74
      for (const b of blocks) {
        b.draw(cv, y)
        y += b.h + gap
      }
    },
  }
}

function makeSagaChallengeBlock (ch, font) {
  const boxX = CARD_X + INNER_PAD
  const boxW = INNER_W
  const p = 14
  const innerX = boxX + p
  const cw = boxW - p * 2
  const recs = ch.records.slice(0, 2)
  const recGap = 12
  const recW = recs.length ? Math.floor((cw - recGap * (recs.length - 1)) / recs.length) : 0
  const teamLines = ch.teams.length ? wrapText(`队伍：${ch.teams.join(' / ')}`, font, cw, 2).lines : []
  const recH = recs.length ? 76 : 0
  const h = 14 + 36 + (recs.length ? 8 + recH : 0) + (teamLines.length ? 10 + teamLines.length * 32 : 0) + 12
  return {
    h,
    draw (cv, top) {
      cv.borderRect(boxX, top, boxW, h, 14, THEME.blueEdge, '#FFFFFF')
      const timeText = `用时 ${ch.second ?? '—'}秒`
      const timeW = measure(timeText, font)
      const name = trimEllipsis(`${ch.name}${ch.level ? ` · Lv.${ch.level}` : ''}`, font, cw - timeW - 16)
      drawText(cv, name, innerX, top + 12, font, THEME.text)
      drawText(cv, timeText, innerX + cw - timeW, top + 12, font, THEME.muted)
      let y = top + 14 + 36
      if (recs.length) {
        y += 8
        for (let i = 0; i < recs.length; i++) {
          const r = recs[i]
          const x = innerX + i * (recW + recGap)
          cv.borderRect(x, y, recW, recH, 12, '#E1ECF9', '#FAFDFF')
          drawText(cv, r.label, x + 12, y + 4, font, THEME.muted, recW - 24)
          const nameW = measure(r.name, font)
          const labelW = measure(r.label, font)
          if (labelW + nameW + 34 <= recW) {
            drawText(cv, r.name, x + recW - 12 - nameW, y + 4, font, THEME.muted, nameW)
          }
          drawText(cv, r.dps, x + 12, y + 36, font, THEME.text)
        }
        y += recH
      }
      if (teamLines.length) {
        y += 10
        for (const line of teamLines) {
          drawText(cv, line, innerX, y, font, THEME.muted)
          y += 32
        }
      }
    },
  }
}

function sagaModeCard (mode, font) {
  const blocks = mode.challenges.map((c) => makeSagaChallengeBlock(c, font))
  const gap = 12
  const bodyH = blocks.length
    ? blocks.reduce((s, b) => s + b.h, 0) + (blocks.length - 1) * gap
    : 62
  const h = 74 + bodyH + 24
  return {
    h,
    draw (cv, top) {
      cv.borderRect(CARD_X, top, CARD_W, h, 26, THEME.edge, '#FFFFFF')
      sectionTitle(cv, top, mode.label, mode.bestLabel, font)
      if (!blocks.length) {
        const y = top + 74
        cv.borderRect(CARD_X + INNER_PAD, y, INNER_W, 62, 16, THEME.blueEdge, THEME.blueSoft)
        drawText(cv, '这一模式还没有强敌记录～', CARD_X + INNER_PAD + 20, y + 16, font, THEME.muted)
        return
      }
      let y = top + 74
      for (const b of blocks) {
        b.draw(cv, y)
        y += b.h + gap
      }
    },
  }
}

/** 渲染原神幻想真境剧诗或幽境危战战绩（纯文字/色块，1200px PNG）。 */
export function renderGsEndgame (info) {
  const view = buildGsEndgameView(info)
  const font = bodyFont()
  const blocks = []
  if (view.empty) {
    blocks.push(emptyCard(view, font))
  } else {
    blocks.push(overviewCard(view, font))
    if (view.mode === 'theater') {
      blocks.push(theaterRoundsCard(view, font))
    } else {
      for (const mode of view.modes) {
        if (mode.hasData) blocks.push(sagaModeCard(mode, font))
      }
    }
  }
  let y = HEADER_TOP + HEADER_H + 20
  let bottom = y
  for (const b of blocks) bottom += b.h + CARD_GAP
  bottom -= CARD_GAP
  const footerTop = bottom + 24
  const note = view.mode === 'theater' ? NOTE_THEATER : NOTE_SAGA
  const source = view.mode === 'theater' ? SOURCE_THEATER : SOURCE_SAGA
  const footerBottom = footerTop + wrapText(note, font, CARD_W - 40, 2).lines.length * LINE_H + 14 + LINE_H
  const H = footerBottom + 40
  const cv = new Canvas(W, H, THEME.bg)
  drawBackground(cv, H)
  drawHeader(cv, { uid: view.uid, nickname: view.nickname }, font, {
    kicker: '米游社 · 原神',
    title: view.mode === 'theater' ? '原神幻想真境剧诗战绩' : '原神幽境危战战绩',
  })
  for (const b of blocks) {
    b.draw(cv, y)
    y += b.h + CARD_GAP
  }
  drawFooter(cv, footerTop, font, view.generatedAt, note, source)
  return encodePng(W, H, cv.buf)
}
