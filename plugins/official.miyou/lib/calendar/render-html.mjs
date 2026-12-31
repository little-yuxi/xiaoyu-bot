// 小鱼卡片 · 游戏日历（自用版 HTML 模板）+ 无头 Chromium 截图
// 原神额外把「深境螺旋 / 幻想真境剧诗 / 幽境危战」三个深渊玩法做成重点块。
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { screenshotHtml } from './html-shot.mjs'
import { SHARED_ASSETS, artCss, assetUri, pickArt } from './card-assets.mjs'

const HERE = path.dirname(fileURLToPath(import.meta.url))
const TZ_SHIFT = 8 * 3600 * 1000
const DAY = 86400000
let templateCache = null

const GAMES = {
  gs: { title: '原神日历', name: '原神' },
  sr: { title: '崩铁日历', name: '崩坏：星穹铁道' },
  zzz: { title: '绝区零日历', name: '绝区零' },
  xbgd: { title: '星布谷地日历', name: '星布谷地' },
}

const CAT_COLORS = {
  character: '#F29BBE', weapon: '#F0B05A', event: '#62B5E6', pass: '#A795E5',
  abyss: '#7E95DE', 'abyss-1': '#7E95DE', 'abyss-2': '#78A9C9', 'abyss-3': '#9388D7',
  'abyss-4': '#D994C8', newAbyss: '#D994C8', permanent: '#85C4BC', saga: '#8064D9',
}
const CAT_EMOJI = {
  character: '🌟', weapon: '⚔️', event: '🎉', pass: '📜', abyss: '🌙',
  'abyss-1': '🌙', 'abyss-2': '🎭', 'abyss-3': '🌘', 'abyss-4': '⚖️',
  newAbyss: '🎭', permanent: '🌿', saga: '🌘',
}

const MODE_STYLES = {
  'abyss-1': { name: '🌙 混沌回忆', color: '#5E8FE8', bg: 'rgba(231,239,255,.92)', border: '#9FBCF2' },
  'abyss-2': { name: '🎭 虚构叙事', color: '#2FA3B8', bg: 'rgba(227,248,250,.92)', border: '#8DD3DF' },
  'abyss-3': { name: '🌘 末日幻影', color: '#8064D9', bg: 'rgba(241,235,255,.92)', border: '#B6A2EE' },
  'abyss-4': { name: '👑 异相仲裁 · 王棋', color: '#D9793C', bg: 'rgba(255,239,222,.94)', border: '#F0B27E' },
  abyss: { name: '🌙 深境螺旋', color: '#5E8FE8', bg: 'rgba(231,239,255,.92)', border: '#9FBCF2' },
  newAbyss: { name: '🎭 幻想真境剧诗', color: '#C76AA6', bg: 'rgba(255,238,248,.92)', border: '#F1B6DA' },
  saga: { name: '🌘 幽境危战', color: '#8064D9', bg: 'rgba(241,235,255,.92)', border: '#B6A2EE' },
}

function esc (v) {
  return String(v ?? '').replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;').replaceAll("'", '&#39;')
}

function cstParts (ms) {
  const d = new Date(Number(ms) + TZ_SHIFT)
  return { y: d.getUTCFullYear(), m: d.getUTCMonth() + 1, d: d.getUTCDate(), hh: d.getUTCHours(), mm: d.getUTCMinutes() }
}
function pad2 (n) { return String(n).padStart(2, '0') }
function dateKeyCst (ms) {
  const p = cstParts(ms)
  return `${p.y}-${pad2(p.m)}-${pad2(p.d)}`
}
function nowStr () {
  const p = cstParts(Date.now())
  return `${p.y}-${pad2(p.m)}-${pad2(p.d)} ${pad2(p.hh)}:${pad2(p.mm)}`
}

function shortText (text, n = 28) {
  const s = String(text ?? '').replace(/\s+/g, ' ').trim()
  const arr = Array.from(s)
  return arr.length <= n ? s : arr.slice(0, n - 1).join('') + '…'
}

function flattenItems (data) {
  const out = []
  for (const cat of data?.categories || []) {
    const ck = cat?.key || ''
    for (const it of cat?.items || []) {
      const x = { ...it, _cat: ck, _cat_label: cat?.label || '' }
      x._perm = ck === 'permanent' || Boolean(it?.permanent) || it?.label === '常驻开放'
      out.push(x)
    }
  }
  return out
}

function relOf (it) {
  const label = String(it?.label || '')
  if (label.includes(' · ')) return label.split(' · ')[1].trim()
  return label || (it?._perm ? '常驻开放' : '')
}

function fmtDuration (ms) {
  const total = Math.max(0, Math.trunc(Number(ms) || 0))
  const minutes = Math.floor(total / 60000)
  const days = Math.floor(minutes / 1440)
  const rem = minutes % 1440
  const hours = Math.floor(rem / 60)
  const mins = rem % 60
  if (days >= 1) return hours ? `${days}天${hours}小时` : `${days}天`
  if (hours >= 1) return mins ? `${hours}小时${mins}分` : `${hours}小时`
  return `${Math.max(1, mins)}分钟`
}

function itemHtml (it, state, nowMs) {
  const ck = it?._cat || ''
  const color = CAT_COLORS[ck] || '#7EA8D6'
  const emoji = CAT_EMOJI[ck] || '📅'
  const cat = it?._cat_label || '活动'
  const title = esc(it?.title)
  if (state === 'permanent') {
    return `<div class="cgl-perm"><span class="cgl-ptag" style="color:${color}">${emoji} ${esc(cat)}</span><span class="cgl-pn" title="${title}">${title}</span></div>`
  }
  const s = Number(it?.startMs) || 0
  const e = Number(it?.endMs) || 0
  let pct
  let leftTxt
  let cls
  if (state === 'upcoming') {
    pct = 0
    leftTxt = '还有 ' + fmtDuration(Math.max(0, s - nowMs)) + ' 开始'
    cls = ' upcoming'
  } else {
    const total = e - s
    pct = total <= 0 ? 0 : Math.max(0, Math.min(100, Math.round((nowMs - s) * 100 / total)))
    const left = Math.max(0, e - nowMs)
    leftTxt = '剩 ' + fmtDuration(left)
    cls = left <= 3 * DAY ? ' soon' : ''
  }
  return `<div class="cgl-item${cls}" style="--cc:${color}">` +
    `<div class="cgl-line"><span class="cgl-tag" style="background:${color}">${emoji} ${esc(cat)}</span>` +
    `<span class="cgl-title" title="${title}">${title}</span>` +
    `<span class="cgl-pct">${pct}%</span></div>` +
    `<div class="cgl-bbar"><div class="cgl-track"><div class="cgl-fill" style="width:${pct}%"></div></div>` +
    `<span class="cgl-left">${esc(leftTxt)}</span></div>` +
    `</div>`
}

function modeTileHtml (it, nowMs, key) {
  const st = MODE_STYLES[key] || { name: it?.title || '玩法', color: '#7E95DE', bg: 'rgba(240,245,255,.9)', border: '#B6D0F0' }
  const s = Number(it?.startMs) || 0
  const e = Number(it?.endMs) || 0
  let pct
  let leftTxt
  let stateTxt
  let cls
  if (it?.upcoming) {
    pct = 0
    leftTxt = '还有 ' + fmtDuration(Math.max(0, s - nowMs)) + ' 开始'
    stateTxt = '即将开始'
    cls = ' upcoming'
  } else {
    const total = e - s
    pct = total <= 0 ? 0 : Math.max(0, Math.min(100, Math.round((nowMs - s) * 100 / total)))
    const left = Math.max(0, e - nowMs)
    leftTxt = '剩 ' + fmtDuration(left)
    stateTxt = '进行中'
    cls = left <= 3 * DAY ? ' soon' : ''
  }
  return `<div class="cgl-mode${cls}" style="--mc:${st.color};--mb:${st.border};--mg:${st.bg}">` +
    `<div class="cgl-mtop"><span class="cgl-mname" title="${esc(it?.title)}">${esc(st.name)}</span>` +
    `<span class="cgl-mpct">${pct}%</span></div>` +
    `<div class="cgl-mbar"><div class="cgl-mfill" style="width:${pct}%"></div></div>` +
    `<div class="cgl-mfoot"><span class="cgl-mleft">${esc(leftTxt)}</span><span class="cgl-mstate">${stateTxt}</span></div>` +
    `</div>`
}

export function buildCalendarContent (data, game) {
  const meta = GAMES[game]
  if (!meta) throw new Error('只看原神、崩铁、绝区零或星布谷地日历哦～')
  const nowMs = Number(data?.nowMs) || Date.now()
  const items = flattenItems(data)
  const allOngoing = items.filter((x) => x.ongoing && !x._perm).sort((a, b) => (a.endMs || 0) - (b.endMs || 0))
  const upcoming = items.filter((x) => x.upcoming && !x._perm).sort((a, b) => (a.startMs || 0) - (b.startMs || 0))
  const permanent = items.filter((x) => x._perm)
  const ending = allOngoing.filter((x) => (x.endMs || 0) - nowMs <= 3 * DAY)

  const modeItems = []
  const excluded = new Set()
  if (game === 'sr') {
    const modeOrder = ['abyss-1', 'abyss-2', 'abyss-3', 'abyss-4']
    const byCat = {}
    for (const x of items) {
      if (modeOrder.includes(x._cat) && (x.ongoing || x.upcoming) && !byCat[x._cat]) byCat[x._cat] = x
    }
    for (const k of modeOrder) if (byCat[k]) modeItems.push({ key: k, item: byCat[k] })
    for (const m of modeItems) excluded.add(m.item)
  } else if (game === 'gs') {
    const abyss = allOngoing.concat(upcoming).find((x) => x._cat === 'abyss')
    const newAbyss = allOngoing.concat(upcoming).find((x) => x._cat === 'newAbyss')
    const saga = allOngoing.concat(upcoming).find((x) => x._cat === 'event' && /幽境危战/.test(String(x.title || '')))
    if (abyss) modeItems.push({ key: 'abyss', item: abyss })
    if (newAbyss) modeItems.push({ key: 'newAbyss', item: newAbyss })
    if (saga) modeItems.push({ key: 'saga', item: saga })
    for (const m of modeItems) excluded.add(m.item)
  }
  const ongoing = allOngoing.filter((x) => !excluded.has(x))
  const upcomingDisplay = upcoming.filter((x) => !excluded.has(x))

  const days = data?.days || []
  const todayIdx = Math.max(0, days.findIndex((d) => d?.isToday))
  const today = days[todayIdx] || { month: 0, day: 0, wdText: '' }
  const dateLabel = `${Number(today.month) || 0}月${Number(today.day) || 0}日 · 周${today.wdText || ''}`

  const week = days.slice(todayIdx, todayIdx + 7)
  const startCnt = {}
  const endCnt = {}
  for (const it of items) {
    if (it._perm) continue
    try {
      if (it.startMs) {
        const k = dateKeyCst(it.startMs)
        startCnt[k] = (startCnt[k] || 0) + 1
      }
      if (it.endMs) {
        const k = dateKeyCst(it.endMs)
        endCnt[k] = (endCnt[k] || 0) + 1
      }
    } catch {}
  }
  const weekHtml = week.map((d) => {
    const k = d?.date || ''
    const so = startCnt[k] || 0
    const eo = endCnt[k] || 0
    const tags = []
    if (so) tags.push(`<i class="cgl-so">开${so}</i>`)
    if (eo) tags.push(`<i class="cgl-eo">结${eo}</i>`)
    if (!tags.length) tags.push('<i class="cgl-none">·</i>')
    return `<div class="cgl-day${d?.isToday ? ' today' : ''}">` +
      `<div class="cgl-dw">${esc(d?.isToday ? '今天' : '周' + String(d?.wdText || ''))}</div>` +
      `<div class="cgl-dd">${Number(d?.month) || 0}/${Number(d?.day) || 0}</div>` +
      `<div class="cgl-tags">${tags.join('')}</div></div>`
  }).join('')

  let hint
  if (ending.length) hint = `最近要结束：<b>${esc(shortText(ending[0].title, 30))}</b> · ${esc(relOf(ending[0]))}`
  else if (upcoming.length) hint = `接下来：<b>${esc(shortText(upcoming[0].title, 30))}</b> · ${esc(String(upcoming[0].start || ''))} 开始`
  else hint = '今天没有特别赶的活动，慢慢来就好～'

  const parts = [
    `<h1><span class="fish">🐟</span>${esc(meta.title)}<span class="fish">🐟</span></h1>`,
    `<div class="cgl-sub">📅 ${esc(dateLabel)} · 小鱼陪你安排游戏日常</div>`,
    `<div class="cgl-pills"><span class="pill">${esc(meta.name)}</span><span class="pill">更新 ${esc(String(data?.nowText || '').slice(11, 16))}</span></div>`,
    `<div class="cgl-ov"><div class="cgl-stats">` +
      `<div class="cgl-stat"><b>${allOngoing.length}</b>进行中</div>` +
      `<div class="cgl-stat"><b>${upcoming.length}</b>即将开始</div>` +
      `<div class="cgl-stat"><b>${ending.length}</b>3天内结束</div>` +
      `</div>` +
      `<div class="cgl-hint">${hint}</div>` +
      `<div class="cgl-week">${weekHtml}</div></div>`,
  ]

  if ((game === 'sr' || game === 'gs') && modeItems.length) {
    const three = modeItems.length === 3 ? ' three' : ''
    const tiles = modeItems.map((m) => modeTileHtml(m.item, nowMs, m.key)).join('')
    parts.push(
      `<div class="cgl-sec cgl-mode-sec"><div class="cgl-h"><span class="cgl-hbar"></span>深渊挑战<span class="cgl-n">${modeItems.length} 个玩法</span></div>` +
      `<div class="cgl-modes${three}">${tiles}</div></div>`
    )
  }
  if (ongoing.length) {
    parts.push(`<div class="cgl-sec"><div class="cgl-h"><span class="cgl-hbar"></span>正在进行<span class="cgl-n">${ongoing.length}</span></div>`)
    parts.push(...ongoing.map((it) => itemHtml(it, 'ongoing', nowMs)))
    parts.push('</div>')
  }
  if (upcomingDisplay.length) {
    parts.push(`<div class="cgl-sec"><div class="cgl-h"><span class="cgl-hbar"></span>即将开始<span class="cgl-n">${upcomingDisplay.length}</span></div>`)
    parts.push(...upcomingDisplay.map((it) => itemHtml(it, 'upcoming', nowMs)))
    parts.push('</div>')
  }
  if (permanent.length) {
    parts.push(`<div class="cgl-sec"><div class="cgl-h"><span class="cgl-hbar"></span>常驻开放<span class="cgl-n">${permanent.length}</span></div>`)
    parts.push(...permanent.map((it) => itemHtml(it, 'permanent', nowMs)))
    parts.push('</div>')
  }
  if (!(ongoing.length || upcomingDisplay.length || permanent.length)) {
    parts.push('<div class="cgl-empty">这段时间没有查到日历活动哦～ 过一会儿再来看看小鱼～</div>')
  }
  parts.push(
    `<div class="note">发 ~原神日历 / ~崩铁日历 / ~绝区零日历 / ~星布谷地日历 随时看～ · 数据更新 ${esc(String(data?.nowText || '').slice(0, 16))}</div>` +
    `<div class="footer">Created By 小鱼 ｜ ${esc(nowStr())}</div>`
  )
  return parts.join('')
}

export async function renderCalendarCardHtml (data, game = 'gs', { art } = {}) {
  if (!GAMES[game]) throw new Error('只看原神、崩铁、绝区零或星布谷地日历哦～')
  if (!templateCache) templateCache = fs.readFileSync(path.join(HERE, 'calendar.html'), 'utf8')
  const chosen = art || pickArt()
  const fpath = path.join(SHARED_ASSETS, 'fanfan-emoji.js')
  const fanfan = fs.existsSync(fpath) ? `<script src="${assetUri('fanfan-emoji.js')}"></script>` : ''
  const html = templateCache
    .replaceAll('__FONT__', assetUri('ZCOOLKuaiLe.ttf'))
    .replaceAll('__CONTENT__', buildCalendarContent(data, game))
    .replaceAll('__ART_CSS__', artCss(chosen))
    .replaceAll('__FANFAN__', fanfan)
  return screenshotHtml(html, { width: 600, scale: 2 })
}
