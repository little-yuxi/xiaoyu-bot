import fs from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { pluginAssetRoot } from '../../../../src/asset-roots.mjs'
import { screenshotHtml } from './html-shot.mjs'
import { esc, imageUri, selectArt, artStyle } from './namecard-html.mjs'
import { ZZZ_ENDGAME_MODES, ZZZ_ENDGAME_REGIONS } from './zzz-endgame.mjs'

const HERE = path.dirname(fileURLToPath(import.meta.url))
const ASSETS = pluginAssetRoot('official.miyoushe', path.join(HERE, '..', '..', 'assets', 'miyoushe'))
const IMAGE_KEYS = new Set(['avatar_icon', 'role_square_url', 'icon', 'bangboo_rectangle_url', 'medal_icon'])
const TOWER_SEASONS = [
  ['climbing_tower_s1', 'S1 赛季'],
  ['climbing_tower_s2', 'S2 赛季'],
  ['climbing_tower_s3', 'S3 赛季'],
  ['climbing_tower_s4', 'S4 赛季'],
]

function isObject (v) {
  return Boolean(v) && typeof v === 'object' && !Array.isArray(v)
}

function intValue (v) {
  if (v === null || v === undefined || v === '') return 0
  const n = Number(v)
  return Number.isFinite(n) ? Math.trunc(n) : 0
}

function num (v) {
  if (v === null || v === undefined) return ''
  const n = Number(v)
  if (Number.isFinite(n)) return Math.trunc(n).toLocaleString('en-US')
  return esc(v)
}

function pct (v) {
  if (v === null || v === undefined || v === '') return '—'
  const n = Number(v)
  if (!Number.isFinite(n)) return '—'
  return `${(Math.trunc(n) / 100).toFixed(2)}%`
}

function fmtPeriod (a, b) {
  const one = (t) => {
    if (!isObject(t) || !t.year) return ''
    const y = intValue(t.year)
    const m = intValue(t.month)
    const d = intValue(t.day)
    const hh = String(intValue(t.hour)).padStart(2, '0')
    const mm = String(intValue(t.minute)).padStart(2, '0')
    return `${y}.${m}.${d} ${hh}:${mm}`
  }
  const x = one(a)
  const y = one(b)
  if (x && y) return `${x} – ${y}`
  return x || y || ''
}

function fmtTimer (t) {
  if (!isObject(t)) return ''
  const m = String(intValue(t.minute)).padStart(2, '0')
  const s = String(intValue(t.second)).padStart(2, '0')
  return `${m}:${s}`
}

function stars (star, total = 3) {
  const s = Math.max(0, intValue(star))
  let t = intValue(total)
  if (!t) t = s || 3
  if (t < s) t = s
  const off = t > s ? `<span class="off">${'★'.repeat(t - s)}</span>` : ''
  return `<span class="stars">${'★'.repeat(s)}${off}</span>`
}

function localNow (date = new Date()) {
  const p = (v) => String(v).padStart(2, '0')
  return `${date.getFullYear()}-${p(date.getMonth() + 1)}-${p(date.getDate())} ${p(date.getHours())}:${p(date.getMinutes())}`
}

function collectImageUrls (node, out, seen = new Set()) {
  if (!node || typeof node !== 'object' || seen.has(node)) return
  seen.add(node)
  if (Array.isArray(node)) {
    for (const item of node) collectImageUrls(item, out, seen)
    return
  }
  for (const [key, value] of Object.entries(node)) {
    if (IMAGE_KEYS.has(key) && typeof value === 'string' && /^(https?:\/\/|data:image\/)/.test(value)) out.add(value)
    else if (value && typeof value === 'object') collectImageUrls(value, out, seen)
  }
}

export function collectZzzEndgameImages (data) {
  const urls = new Set()
  collectImageUrls(data, urls)
  return [...urls]
}

function topHtml (label, periodText) {
  return `<div class="top"><div class="brand">绝区零 · <b>${esc(label)}</b></div><div class="period">${esc(periodText)}</div></div>`
}

function heroHtml (nick, uid, region, iconUrl, urlFor) {
  const u = urlFor(iconUrl || '')
  const av = u ? `<div class="hava"><img src="${esc(u)}" alt=""></div>` : ''
  return `<div class="${u ? 'hero' : 'hero noava'}">${av}<div class="htxt"><div class="hname">${esc(nick || '绝区零玩家')}</div><div class="hsub">UID ${esc(uid)} · ${esc(ZZZ_ENDGAME_REGIONS[region] || region || '官服')}</div></div></div>`
}

function tailHtml (now) {
  return `<div class="notes">数据来自米游社 · 绝区零战绩总览</div><div class="footer">Created By 小鱼 ｜ ${esc(now)}</div>`
}

function emptyHtml (prefix, mode, uid, periodText, now) {
  const what = ZZZ_ENDGAME_MODES[mode]?.label || mode
  return `${prefix}<div class="sec empty"><div class="ebig">本期还没有${esc(what)}记录</div><div class="esub">打完${esc(what)}后，再来查查战绩吧～<br>UID ${esc(uid)} · ${esc(periodText || '常驻玩法')}</div></div>${tailHtml(now)}`
}

function avatarHtml (a, urlFor) {
  const av = isObject(a) ? a : {}
  const u = urlFor(String(av.role_square_url || av.icon || ''))
  const img = u ? `<img src="${esc(u)}" alt="">` : ''
  const rk = intValue(av.rank)
  const badge = rk > 0 ? `<span class="rk">${rk}画</span>` : ''
  return `<div class="av">${img}${badge}</div>`
}

function teamHtml (avlist, buddy, urlFor) {
  const parts = (Array.isArray(avlist) ? avlist : []).map((a) => avatarHtml(a, urlFor))
  const bu = isObject(buddy) ? String(buddy.bangboo_rectangle_url || '') : ''
  if (bu) {
    const u = urlFor(bu)
    if (u) parts.push(`<div class="bang"><img src="${esc(u)}" alt=""></div>`)
  }
  return parts.join('')
}

function bossRowHtml (it, urlFor, showBuffer = true) {
  const obj = isObject(it) ? it : {}
  const bosses = Array.isArray(obj.boss) ? obj.boss : []
  const boss = isObject(bosses[0]) ? bosses[0] : {}
  const name = boss.name || '未知首领'
  const icon = urlFor(String(boss.icon || ''))
  const iconHtml = icon ? `<img src="${esc(icon)}" alt="">` : ''
  const score = obj.score
  const scoreHtml = score !== null && score !== undefined ? `<div class="bscore">${num(score)}</div>` : ''
  const st = stars(obj.star, obj.total_star || 3)
  const timer = fmtTimer(obj.challenge_time)
  const tips = Array.isArray(obj.buffer) ? obj.buffer : []
  const buf = isObject(tips[0]) ? tips[0] : {}
  const bname = buf.name || ''
  const buffHtml = showBuffer && bname ? `<span class="tag">增益：${esc(bname)}</span>` : ''
  const ct = isObject(obj.challenge_time) ? obj.challenge_time : {}
  let timeHtml = ''
  if (ct.year) {
    const mm = String(intValue(ct.month)).padStart(2, '0')
    const dd = String(intValue(ct.day)).padStart(2, '0')
    const hh = String(intValue(ct.hour)).padStart(2, '0')
    const mi = String(intValue(ct.minute)).padStart(2, '0')
    timeHtml = `<span>${mm}-${dd} ${hh}:${mi}</span>`
  }
  const team = teamHtml(obj.avatar_list, obj.buddy, urlFor)
  return `<div class="brow"><div class="bico">${iconHtml}</div><div class="bbody"><div class="bhead"><div class="bossname">${esc(name)}</div>${st}${scoreHtml}</div><div class="bsub">${buffHtml}${timeHtml}</div><div class="bteam">${team}</div></div></div>`
}

function buildDeadlyContent (info, urlFor, now) {
  const d = isObject(info.data) ? info.data : {}
  const periodText = fmtPeriod(d.start_time, d.end_time)
  const prefix = topHtml(ZZZ_ENDGAME_MODES.deadly.label, periodText) +
    heroHtml(info.nickname, info.uid, info.region, d.avatar_icon || '', urlFor)
  if (info.empty) return emptyHtml(prefix, 'deadly', info.uid, periodText, now)
  const total = d.total_score
  const mx = d.total_max_score || 195000
  let width = 0
  try {
    const p = Number(total) / Number(mx) * 100
    if (Number.isFinite(p)) width = Math.max(0, Math.min(100, p))
  } catch {}
  const starsText = `${intValue(d.total_star)}★`
  const overview = `<div class="overview"><div class="ovline"><div><div class="score">${total !== null && total !== undefined ? num(total) : '—'}<small>/${num(mx)}</small></div></div><div class="rank">本期评分<b>前 ${esc(pct(d.rank_percent))}</b></div></div><div class="bar"><i style="width:${width.toFixed(2)}%"></i></div><div class="ovfoot"><span class="pass">总星数 ${esc(starsText)}</span><span>共 ${(Array.isArray(d.list) ? d.list : []).length} 位首领</span></div></div>`
  const list = Array.isArray(d.list) ? d.list : []
  let body = `<div class="sec"><div class="ttl"><span class="dot"></span>首领战绩<span class="layer-r">${esc(periodText)}</span></div>${list.map((it) => bossRowHtml(it, urlFor)).join('')}</div>`
  const hard = Array.isArray(d.hard_list) ? d.hard_list : []
  if (hard.length && d.has_hard) {
    body += `<div class="sec"><div class="ttl"><span class="dot"></span>极限模式<span class="layer-r">前 ${esc(pct(d.hard_rank_percent))}</span></div>${hard.map((it) => bossRowHtml(it, urlFor)).join('')}</div>`
  }
  return `${prefix}${overview}${body}${tailHtml(now)}`
}

function isPlayedHoloItem (it) {
  if (!isObject(it)) return false
  return (it.challenge_time !== null && it.challenge_time !== undefined) ||
    (Array.isArray(it.avatar_list) && it.avatar_list.length > 0)
}

function buildHoloContent (info, urlFor, now) {
  const d = isObject(info.data) ? info.data : {}
  const periodText = fmtPeriod(d.start_time, d.end_time)
  const prefix = topHtml(ZZZ_ENDGAME_MODES.holo.label, periodText) +
    heroHtml(info.nickname, info.uid, info.region, '', urlFor)
  if (info.empty) return emptyHtml(prefix, 'holo', info.uid, periodText, now)
  const items = Array.isArray(d.list) ? d.list : []
  const played = items.filter(isPlayedHoloItem)
  const starSum = played.reduce((sum, it) => sum + intValue(it?.star), 0)
  let bestRank = null
  for (const it of played) {
    const v = intValue(it?.rank)
    if (v > 0 && (bestRank === null || v < bestRank)) bestRank = v
  }
  const width = items.length ? (played.length / items.length * 100) : 0
  const overview = `<div class="overview"><div class="ovline"><div><div class="score">${played.length}<small>/${items.length}</small></div></div><div class="rank">已挑战首领<b>${starSum ? `总星数 ${starSum}★` : '本期未挑战'}</b></div></div><div class="bar"><i style="width:${width.toFixed(2)}%"></i></div><div class="ovfoot"><span class="pass">${bestRank ? `最佳排名 前 ${pct(bestRank)}` : '还没有挑战记录'}</span><span>共 ${items.length} 位首领</span></div></div>`
  const rows = items.map((raw) => {
    const it = isObject(raw) ? raw : {}
    const boss = isObject(it.boss) ? it.boss : {}
    const medal = isObject(boss.medal) ? boss.medal : {}
    const hasPlayed = isPlayedHoloItem(it)
    const icon = urlFor(String(boss.icon || ''))
    let medalHtml = ''
    if (hasPlayed && medal.medal_icon) {
      const mu = urlFor(String(medal.medal_icon))
      if (mu) medalHtml = `<div class="medal"><img src="${esc(mu)}" alt=""></div>`
    }
    let rankHtml = ''
    if (hasPlayed) {
      const rv = intValue(it.rank)
      if (rv > 0) rankHtml = `<span class="tag gold">前 ${esc(pct(rv))}</span>`
      if (medal.is_no_injured) rankHtml += '<span class="tag green">无伤</span>'
    }
    const status = hasPlayed ? stars(it.star, 3) : '<span class="tag">未挑战</span>'
    const timer = hasPlayed ? fmtTimer(it.challenge_time) : ''
    const timeHtml = timer && hasPlayed ? `<span>用时 ${esc(timer)}</span>` : ''
    const team = hasPlayed ? teamHtml(it.avatar_list, null, urlFor) : ''
    return `<div class="brow"><div class="bico">${icon ? `<img src="${esc(icon)}" alt="">` : ''}</div><div class="bbody"><div class="bhead"><div class="bossname">${esc(boss.name || '未知首领')}</div>${medalHtml}${status}${rankHtml}</div><div class="bsub">${timeHtml}</div>${team ? `<div class="bteam">${team}</div>` : ''}</div></div>`
  }).join('')
  return `${prefix}${overview}<div class="sec"><div class="ttl"><span class="dot"></span>首领战绩<span class="layer-r">${esc(periodText)}</span></div>${rows}</div>${tailHtml(now)}`
}

function buildTowerContent (info, urlFor, now) {
  const d = isObject(info.data) ? info.data : {}
  const periodText = '常驻玩法'
  const prefix = topHtml(ZZZ_ENDGAME_MODES.tower.label, periodText) +
    heroHtml(info.nickname, info.uid, info.region, '', urlFor)
  if (info.empty) return emptyHtml(prefix, 'tower', info.uid, periodText, now)
  const seasons = []
  for (const [key, label] of TOWER_SEASONS) {
    const obj = d[key]
    if (!isObject(obj) || !Object.keys(obj).length) continue
    const li = isObject(obj.layer_info) && Object.keys(obj.layer_info).length ? obj.layer_info : null
    const mi = isObject(obj.mvp_info) && Object.keys(obj.mvp_info).length ? obj.mvp_info : null
    const layer = li ? li.climbing_tower_layer : obj.climbing_tower_layer
    const score = li ? li.total_score : null
    const mvp = mi ? mi.floor_mvp_num : obj.floor_mvp_num
    const rp = mi ? mi.rank_percent : null
    const badge = (li ? li.medal_icon : null) || obj.medal_icon
    const bu = urlFor(String(badge || ''))
    const badgeHtml = bu ? `<div class="sbadge"><img src="${esc(bu)}" alt=""></div>` : ''
    const meta = []
    if (layer !== null && layer !== undefined) meta.push(`层数 <b>${esc(layer)}</b>`)
    if (score !== null && score !== undefined) meta.push(`总积分 <b>${num(score)}</b>`)
    if (mvp !== null && mvp !== undefined) meta.push(`MVP <b>${esc(mvp)}</b>`)
    if (rp !== null && rp !== undefined) meta.push(`排名 <b>前 ${esc(pct(rp))}</b>`)
    if (!meta.length) continue
    let avatars = ''
    const avlist = Array.isArray(obj.display_avatar_rank_list) ? obj.display_avatar_rank_list.slice(0, 8) : []
    if (avlist.length) {
      const cells = avlist.map((a) => {
        const item = isObject(a) ? a : {}
        const u = urlFor(String(item.icon || ''))
        return `<div class="avitem">${u ? `<img src="${esc(u)}" alt="">` : ''}<div class="aname">${esc(item.name || '')}</div><b>${num(item.score)}</b></div>`
      })
      avatars = `<div class="avlist">${cells.join('')}</div>`
    }
    seasons.push(`<div class="sec"><div class="season"><div class="smark">${esc(label)}</div>${badgeHtml}<div class="sbody"><div class="sname">${esc(label)}战绩</div><div class="smeta">${meta.join('')}</div></div></div>${avatars}</div>`)
  }
  if (!seasons.length) return emptyHtml(prefix, 'tower', info.uid, periodText, now)
  return `${prefix}${seasons.join('')}${tailHtml(now)}`
}

/** 生成绝区零终局卡片的 HTML 正文（不含模板）；可注入 urlFor 供单元测试。 */
export function buildZzzEndgameContent (info, { urlFor = () => '', now = localNow() } = {}) {
  const mode = String(info?.mode || '').trim().toLowerCase()
  if (mode === 'deadly') return buildDeadlyContent(info, urlFor, now)
  if (mode === 'holo') return buildHoloContent(info, urlFor, now)
  if (mode === 'tower') return buildTowerContent(info, urlFor, now)
  throw new Error('缺少绝区零终局玩法')
}

/**
 * 用自用绝区零终局 HTML 模板渲染卡片（无头 Chromium 截图）。
 */
export async function renderZzzEndgameHtml (info, options = {}) {
  if (!info?.data) throw new Error('缺少绝区零终局战绩数据')
  const mode = String(info.mode || '').trim().toLowerCase()
  if (!ZZZ_ENDGAME_MODES[mode]) throw new Error('缺少绝区零终局玩法')

  const images = options.images instanceof Map ? options.images : null
  const uris = new Map()
  const urls = collectZzzEndgameImages(info.data)
  await Promise.all(urls.map(async (url) => {
    if (images?.has(url)) {
      const uri = images.get(url)
      if (uri) uris.set(url, uri)
      return
    }
    if (url.startsWith('data:image/')) {
      uris.set(url, url)
      return
    }
    const uri = await imageUri(url)
    if (uri) uris.set(url, uri)
  }))
  const urlFor = (url) => (url ? (uris.get(String(url)) || '') : '')
  const now = options.now || localNow()
  const content = buildZzzEndgameContent(info, { urlFor, now })

  let artIndex = []
  try { artIndex = JSON.parse(await fs.readFile(path.join(ASSETS, 'card-art', 'index.json'), 'utf8')) } catch {}
  const art = selectArt(artIndex, options.art)
  let template = await fs.readFile(path.join(ASSETS, 'templates', 'zzz-endgame.html'), 'utf8')
  template = template
    .replace('__FONT__', () => pathToFileURL(path.join(ASSETS, 'ZCOOLKuaiLe.ttf')).href)
    .replace('__CONTENT__', () => content)
    .replace('__ART_STYLE__', () => artStyle(art))
  return screenshotHtml(template, { width: 600, scale: 2, baseDir: ASSETS })
}

