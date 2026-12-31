import fs from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { pluginAssetRoot } from '../../../../src/asset-roots.mjs'
import { screenshotHtml } from './html-shot.mjs'
import { esc, imageUri, selectArt, artStyle } from './namecard-html.mjs'
import { ZZZ_MORE_MODES, ZZZ_MORE_REGIONS, hasZzzMoreData, zzzMoreNoDataText } from './zzz-more.mjs'

const HERE = path.dirname(fileURLToPath(import.meta.url))
const ASSETS = pluginAssetRoot('official.miyoushe', path.join(HERE, '..', '..', 'assets', 'miyoushe'))
const IMAGE_KEYS = new Set([
  'avatar_icon', 'role_square_url', 'icon', 'icon_url', 'bangboo_rectangle_url',
  'bangboo_icon', 'boss_icon', 'bond_icon', 'medal_icon',
])
const NURSERY_COLLECT_LABELS = ['鸣徽图鉴', '特殊区域记录', '哨站课题', '异域模块', '战术棱镜方案']
const LOST_COLLECT_LABELS = ['探究勋证', '武备图鉴', '战术档案', '异域模块', '战术棱镜方案', '零号碎片', '空洞异闻']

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

function pct (numv, denv) {
  const a = Number(numv || 0)
  const b = Number(denv || 0)
  if (!Number.isFinite(a) || !Number.isFinite(b) || b <= 0) return 0
  return Math.max(0, Math.min(100, (a * 100) / b))
}

function rankPct (v) {
  const n = Number(v || 0)
  if (!Number.isFinite(n) || n <= 0) return '—'
  return `前 ${(Math.trunc(n) / 100).toFixed(2)}%`
}

function dt (t, withTime = true) {
  if (!isObject(t) || !t.year) return ''
  const p = (x) => String(intValue(x)).padStart(2, '0')
  let s = `${intValue(t.year)}.${p(t.month)}.${p(t.day)}`
  if (withTime) s += ` ${p(t.hour)}:${p(t.minute)}`
  return s
}

function period (a, b) {
  const x = dt(a, true)
  const y = dt(b, true)
  if (x && y) return `${x} – ${y}`
  return x || y || ''
}

function secs (v) {
  const s = intValue(v)
  if (s <= 0) return '—'
  const h = Math.floor(s / 3600)
  const m = Math.floor((s % 3600) / 60)
  const sec = s % 60
  const p = (x) => String(x).padStart(2, '0')
  return h ? `${h}:${p(m)}:${p(sec)}` : `${m}:${p(sec)}`
}

function timeSecs (t) {
  if (!isObject(t)) return 0
  return intValue(t.day) * 86400 + intValue(t.hour) * 3600 + intValue(t.minute) * 60 + intValue(t.second)
}

function bar (cur, mx) {
  return `<div class="prog"><i style="width:${pct(cur, mx).toFixed(1)}%"></i></div>`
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

export function collectZzzMoreImages (info) {
  const urls = new Set()
  collectImageUrls(info?.data, urls)
  collectImageUrls(info?.detail, urls)
  return [...urls]
}

function topHtml (label, periodText) {
  return `<div class="top"><div class="brand">绝区零 · <b>${esc(label)}</b></div><div class="period">${esc(periodText)}</div></div>`
}

function heroHtml (nick, uid, region, iconUrl, urlFor) {
  const u = urlFor(iconUrl || '')
  const av = u ? `<div class="hava"><img src="${esc(u)}" alt=""></div>` : ''
  return `<div class="${u ? 'hero' : 'hero noava'}">${av}<div class="htxt"><div class="hname">${esc(nick || '绝区零玩家')}</div><div class="hsub">UID ${esc(uid)} · ${esc(ZZZ_MORE_REGIONS[region] || region || '官服')}</div></div></div>`
}

function tailHtml (now) {
  return `<div class="notes">数据来自米游社 · 绝区零战绩总览</div><div class="footer">Created By 小鱼 ｜ ${esc(now)}</div>`
}

function emptyHtml (prefix, what, uid, periodText, now, sub = '') {
  return `${prefix}<div class="sec empty"><div class="ebig">${esc(sub || `本期还没有${what}记录`)}</div><div class="esub">打完${esc(what)}后，再来查查战绩吧～<br>UID ${esc(uid)} · ${esc(periodText || '常驻玩法')}</div></div>${tailHtml(now)}`
}

function avatarHtml (a, urlFor) {
  const av = isObject(a) ? a : {}
  const u = urlFor(String(av.role_square_url || ''))
  const rk = intValue(av.rank)
  const badge = rk ? `<span class="rk">${esc(rk)}</span>` : ''
  return `<div class="av"><img src="${esc(u)}" alt="">${badge}</div>`
}

function teamHtml (avlist, buddy, urlFor) {
  const out = []
  for (const a of Array.isArray(avlist) ? avlist : []) {
    if (!isObject(a) || !a.role_square_url) continue
    out.push(avatarHtml(a, urlFor))
  }
  const buddies = Array.isArray(buddy) ? buddy : (buddy ? [buddy] : [])
  for (const b of buddies) {
    if (!isObject(b)) continue
    const u = String(b.bangboo_rectangle_url || b.bangboo_icon || '')
    if (!u) continue
    const uri = urlFor(u)
    if (uri) out.push(`<div class="bang"><img src="${esc(uri)}" alt=""></div>`)
  }
  return out.length ? `<div class="team">${out.join('')}</div>` : ''
}

function statHtml (label, valueHtml, small = '', barHtml = '') {
  const sm = small ? `<small>${esc(small)}</small>` : ''
  return `<div class="stat"><div class="lb">${esc(label)}</div><div class="vl">${valueHtml}${sm}</div>${barHtml}</div>`
}

function buildFront (info, urlFor, now) {
  const data = isObject(info.data) ? info.data : {}
  const detail = isObject(data.void_front_battle_detail) ? data.void_front_battle_detail : {}
  const brief = isObject(detail.void_front_battle_abstract_info_brief) ? detail.void_front_battle_abstract_info_brief : {}
  const role = isObject(detail.role_basic_info) ? detail.role_basic_info : {}
  const nick = role.nickname || info.nickname || '绝区零玩家'
  const periodText = period(brief.start_time, brief.end_time)
  const prefix = topHtml('临界推演', periodText) + heroHtml(nick, info.uid, info.region, role.icon, urlFor)
  if (!hasZzzMoreData('front', data)) return emptyHtml(prefix, '临界推演', info.uid, periodText, now)

  const total = brief.total_score || 0
  const mx = brief.max_score || 0
  const ratio = pct(total, mx)
  const tags = []
  if (brief.has_ending_record && brief.ending_record_name) tags.push(`<span class="tag gold">结局 · ${esc(brief.ending_record_name)}</span>`)
  if (brief.start_time) tags.push(`<span class="tag blue">${esc(dt(brief.start_time))} 开启</span>`)
  const overview = `<div class="overview"><div class="ovline"><div><div class="score">${num(total)}<small>/ ${num(mx)} 分</small></div><div class="ovtags">${tags.join('')}</div></div><div class="rank">全服排名<b>${esc(rankPct(brief.rank_percent))}</b></div></div><div class="bar"><i style="width:${ratio.toFixed(1)}%"></i></div><div class="ovfoot"><span>综合得分进度</span><span>${ratio.toFixed(1)}%</span></div></div>`

  const sections = []
  const bossRec = isObject(detail.boss_challenge_record) ? detail.boss_challenge_record : {}
  const bossMain = isObject(bossRec.main_challenge_record) ? bossRec.main_challenge_record : null
  if (bossMain) {
    const bi = isObject(bossRec.boss_info) ? bossRec.boss_info : {}
    const star = String(bossMain.star || '')
    const buf = isObject(bossMain.buffer) ? String(bossMain.buffer.name || '') : ''
    const subs = Array.isArray(bossMain.sub_challenge_record) ? bossMain.sub_challenge_record : []
    const subtags = subs.slice(0, 4)
      .map((s) => `<span class="tag">${esc(s?.name || '')} ${esc(s?.star || '')}</span>`).join('')
    const team = teamHtml(bossMain.avatar_list, bossMain.buddy, urlFor)
    const row = `<div class="brow"><div class="bico"><img src="${esc(urlFor(bi.icon || ''))}" alt=""></div><div class="bbody"><div class="bhead"><span class="tag gold">首领</span><span class="bossname">${esc(bi.name || '首领挑战')}</span><span class="rbadge ${esc(star)}">${esc(star)}</span></div><div class="bsub"><span>${esc(bossMain.name || '最终挑战')}</span><span>得分 ${num(bossMain.score)} / ${num(bossMain.max_score)}</span><span>评分比 ${esc(bossMain.score_ratio || '—')}</span><span class="rtime">${esc(dt(bossMain.challenge_time))}</span></div>${buf ? `<div class="bsub"><span class="tag">增益 · ${esc(buf)}</span></div>` : ''}${team}${subtags ? `<div class="bsub">${subtags}</div>` : ''}</div></div>`
    sections.push(`<div class="sec"><div class="ttl"><span class="dot"></span>首领挑战<span class="layer-r">最高 ${esc(bi.name || '')}</span></div>${row}</div>`)
  }
  const stages = Array.isArray(detail.main_challenge_record_list) ? detail.main_challenge_record_list : []
  if (stages.length) {
    const rows = []
    for (const r of stages) {
      if (!isObject(r)) continue
      const star = String(r.star || '')
      const buf = isObject(r.buffer) ? String(r.buffer.name || '') : ''
      const team = teamHtml(r.avatar_list, r.buddy, urlFor)
      rows.push(`<div class="brow"><div class="bbody"><div class="bhead"><span class="rno">${esc(r.name || 'STAGE')}</span><span class="rbadge ${esc(star)}">${esc(star)}</span><span class="bscore">${num(r.score)}<small> / ${num(r.max_score)}</small></span>${buf ? `<span class="tag">增益 · ${esc(buf)}</span>` : ''}</div><div class="rsub"><span>评分比 ${esc(r.score_ratio || '—')}</span><span class="rtime">${esc(dt(r.challenge_time))}</span></div>${team}</div></div>`)
    }
    if (rows.length) sections.push(`<div class="sec"><div class="ttl"><span class="dot"></span>阶段战绩</div>${rows.join('')}</div>`)
  }
  return prefix + overview + sections.join('') + tailHtml(now)
}

function buildFront2 (info, urlFor, now) {
  const d = isObject(info.data) ? info.data : {}
  const nick = d.nick_name || info.nickname || '绝区零玩家'
  const periodText = period(d.start_time, d.end_time)
  const prefix = topHtml('启幕编演', periodText) + heroHtml(nick, info.uid, info.region, d.avatar_icon, urlFor)
  if (!d.has_detail_record || !Array.isArray(d.record_list) || !d.record_list.length) {
    return emptyHtml(prefix, '启幕编演', info.uid, periodText, now)
  }
  const total = d.total_score || 0
  const startTag = d.start_time ? `<span class="tag blue">${esc(dt(d.start_time))} 开启</span>` : ''
  const overview = `<div class="overview"><div class="ovline"><div><div class="score">${num(total)}<small>分</small></div><div class="ovtags">${startTag}<span class="tag gold">第 ${esc(d.season_id || '—')} 赛季</span></div></div><div class="rank">全服排名<b>${esc(rankPct(d.rank_percent))}</b></div></div><div class="ovfoot"><span>共 ${d.record_list.length} 场挑战</span><span>启幕编演</span></div></div>`
  const rows = []
  for (const r of d.record_list) {
    if (!isObject(r)) continue
    const rarity = String(r.score_rarity || '')
    const team1 = teamHtml(r.team1, null, urlFor)
    const team2 = teamHtml(r.team2, null, urlFor)
    const bonds = []
    for (const b of (Array.isArray(r.bond_list) ? r.bond_list : []).slice(0, 12)) {
      if (!isObject(b) || !b.bond_icon) continue
      const val = b.valid_avatar_num !== null && b.valid_avatar_num !== undefined ? b.valid_avatar_num : '?'
      bonds.push(`<span class="bond"><img src="${esc(urlFor(b.bond_icon))}" alt="">×${esc(val)}</span>`)
    }
    rows.push(`<div class="room"><div class="mon"><img src="${esc(urlFor(r.boss_icon || ''))}" alt=""></div><div class="rbody"><div class="rhead"><span class="rno">${esc(r.chapter_name || '启幕编演')}</span><span class="rno">${esc(rarity)}</span><span class="rscore" style="margin-left:auto">${num(r.score)}<small>分</small></span></div><div class="rsub"><span>${esc(r.room_name || '')}</span><span class="rtime">${esc(dt(r.challenge_time))}</span></div>${team1 ? `<div class="teamline"><span class="tl">一队</span>${team1}</div>` : ''}${team2 ? `<div class="teamline"><span class="tl">二队</span>${team2}</div>` : ''}${bonds.length ? `<div class="bondline"><span class="bl">羁绊</span>${bonds.join('')}</div>` : ''}</div></div>`)
  }
  return prefix + overview + `<div class="sec"><div class="ttl"><span class="dot"></span>挑战记录<span class="layer-r">${esc(periodText)}</span></div>${rows.join('')}</div>` + tailHtml(now)
}

function collectGrid (items, labels, fallbackPrefix) {
  const cells = []
  for (let i = 0; i < items.length; i++) {
    const it = items[i]
    if (!isObject(it)) continue
    const label = labels[i] || `${fallbackPrefix} ${i + 1}`
    cells.push(`<div class="collect-item"><div class="cl"><span>${esc(label)}</span><b>${num(it.cur_collect)} / ${num(it.max_collect)}</b></div>${bar(it.cur_collect, it.max_collect)}</div>`)
  }
  return cells.join('')
}

function buildNursery (info, urlFor, now) {
  const d = isObject(info.data) ? info.data : {}
  const detail = isObject(info.detail) ? info.detail : {}
  const prefix = topHtml('枯萎苗圃', '常驻玩法') + heroHtml(info.nickname || '绝区零玩家', info.uid, info.region, '', urlFor)
  if (!Object.keys(d).length || !d.abyss_level) return emptyHtml(prefix, '枯萎苗圃', info.uid, '常驻玩法', now)
  const lv = isObject(d.abyss_level) ? d.abyss_level : {}
  const tl = isObject(d.abyss_talent) ? d.abyss_talent : {}
  const summary = `<div class="sec"><div class="ttl"><span class="dot"></span>执照与机略</div><div class="stats">${statHtml('执照等级', num(lv.cur_level), `/ ${num(lv.max_level)}`, bar(lv.cur_level, lv.max_level))}${statHtml('作战机略', num(tl.cur_talent), `/ ${num(tl.max_talent)}`, bar(tl.cur_talent, tl.max_talent))}</div></div>`
  const cells = collectGrid(Array.isArray(d.abyss_collect) ? d.abyss_collect.slice(0, 5) : [], NURSERY_COLLECT_LABELS, '图鉴')
  const collect = cells ? `<div class="sec"><div class="ttl"><span class="dot"></span>收集数据</div><div class="collect-grid">${cells}</div></div>` : ''
  let extra = ''
  const th = detail.abyss_throne_max
  if (isObject(th)) {
    const teamItems = []
    for (const a of (Array.isArray(th.avatar_list) ? th.avatar_list : []).slice(0, 3)) {
      if (!isObject(a) || !a.role_square_url) continue
      const dm = a.damage_rate
      const badge = dm !== null && dm !== undefined ? `<span class="rk">${esc(dm)}%</span>` : ''
      teamItems.push(`<div class="av"><img src="${esc(urlFor(a.role_square_url))}" alt="">${badge}</div>`)
    }
    let buddy = ''
    const bl = Array.isArray(th.buddy_list) ? th.buddy_list : []
    if (bl.length && isObject(bl[0]) && bl[0].bangboo_rectangle_url) {
      buddy = `<div class="bang"><img src="${esc(urlFor(bl[0].bangboo_rectangle_url))}" alt=""></div>`
    }
    const teamhtml = (teamItems.length || buddy) ? `<div class="team">${teamItems.join('')}${buddy}</div>` : ''
    const dur = isObject(th.challenge_time) ? secs(timeSecs(th.challenge_time)) : secs(th.time)
    extra = `<div class="sec"><div class="ttl"><span class="dot"></span>刀耕火焚<span class="layer-r">${esc(th.quest_name || '')}</span></div><div class="stats">${statHtml('探索耗时', esc(dur))}${statHtml('对首领最高伤害', num(th.max_damage))}</div>${teamhtml}</div>`
  } else if (isObject(d.abyss_throne) && d.abyss_throne.max_damage) {
    extra = `<div class="sec"><div class="ttl"><span class="dot"></span>刀耕火焚</div><div class="stats">${statHtml('对首领最高伤害', num(d.abyss_throne.max_damage))}</div></div>`
  }
  return prefix + summary + collect + extra + tailHtml(now)
}

function modeBlock (title, obj, urlFor) {
  if (!isObject(obj)) return ''
  const has = Boolean(obj.has_data) || Boolean(obj.max_name) || Boolean(obj.max_count) || Boolean(obj.best_time)
  const head = `<div class="sec"><div class="ttl"><span class="dot"></span>${esc(title)}</div>`
  if (!has) return `${head}<div class="esub" style="margin-top:2px">暂无通关记录</div></div>`
  const first = obj.max_name
    ? statHtml('已通关最高难度', esc(obj.max_name), `以太活性 ${obj.heat_count}`)
    : statHtml('最高难度', '—')
  return `${head}<div class="stats">${first}${statHtml('通关最高难度次数', num(obj.max_count))}${statHtml('最短通关耗时', esc(secs(obj.best_time)))}</div></div>`
}

function buildLost (info, urlFor, now) {
  const d = isObject(info.data) ? info.data : {}
  const prefix = topHtml('迷失之地', '常驻玩法') + heroHtml(info.nickname || '绝区零玩家', info.uid, info.region, '', urlFor)
  if (!Object.keys(d).length || !d.abyss_level) return emptyHtml(prefix, '迷失之地', info.uid, '常驻玩法', now)
  const lv = isObject(d.abyss_level) ? d.abyss_level : {}
  const du = isObject(d.abyss_duty) ? d.abyss_duty : {}
  const tk = isObject(d.abyss_task) ? d.abyss_task : {}
  const summary = `<div class="sec"><div class="ttl"><span class="dot"></span>执照与任务</div><div class="stats">${statHtml('执照等级', num(lv.cur_level), `/ ${num(lv.max_level)}`, bar(lv.cur_level, lv.max_level))}${statHtml('悬赏委托进度', num(du.cur_duty), `/ ${num(du.max_duty)}`, bar(du.cur_duty, du.max_duty))}${statHtml('探索任务', num(tk.cur_task), `/ ${num(tk.max_task)}`, bar(tk.cur_task, tk.max_task))}</div></div>`
  const cells = collectGrid(Array.isArray(d.abyss_collect) ? d.abyss_collect.slice(0, 7) : [], LOST_COLLECT_LABELS, '收集')
  const collect = cells ? `<div class="sec"><div class="ttl"><span class="dot"></span>收集数据</div><div class="collect-grid">${cells}</div></div>` : ''
  const matrix = modeBlock('矩阵行动', d.abyss_max, urlFor)
  const special = modeBlock('特遣调查', d.abyss_task_force_investigation_max, urlFor)
  let forced = ''
  const sp = d.special_mission
  if (isObject(sp)) {
    if (sp.has_data || sp.best_time) {
      forced = `<div class="sec"><div class="ttl"><span class="dot"></span>特殊任务</div><div class="stats">${statHtml('最高热度', num(sp.heat_count), '热度')}${statHtml('最高难度', num(sp.high_difficulty))}${statHtml('通关次数', num(sp.max_count))}${statHtml('最短耗时', esc(secs(sp.best_time)))}</div></div>`
    } else {
      forced = '<div class="sec"><div class="ttl"><span class="dot"></span>特殊任务</div><div class="esub" style="margin-top:2px">暂无通关记录</div></div>'
    }
  }
  return prefix + summary + collect + matrix + special + forced + tailHtml(now)
}

function diffCn (v) {
  const map = { Hell: '高危', Hard: '困难', Normal: '普通', Easy: '简单' }
  return map[String(v || '')] || String(v || '—')
}

function buildMaze (info, urlFor, now) {
  const d = isObject(info.data) ? info.data : {}
  const detail = isObject(info.detail) ? info.detail : {}
  const nick = d.nick_name || info.nickname || '绝区零玩家'
  const prefix = topHtml('迷宫诡域', '常驻玩法') + heroHtml(nick, info.uid, info.region, d.avatar_icon, urlFor)
  if (!hasZzzMoreData('maze', d, detail)) {
    return emptyHtml(prefix, '迷宫诡域', info.uid, '常驻玩法', now, '本赛季还没有迷宫诡域记录')
  }
  const sd = isObject(d.season_data) ? d.season_data : {}
  const quest = isObject(sd.season_quest) ? sd.season_quest : {}
  const coin = isObject(sd.season_coin) ? sd.season_coin : {}
  const maxRank = d.is_show_percent ? rankPct(d.max_rank) : (d.max_rank ? num(d.max_rank) : '—')
  const overview = `<div class="sec"><div class="ttl"><span class="dot"></span>赛季总览<span class="layer-r">第 ${esc(sd.cur_season_id || '—')} 赛季</span></div><div class="stats">${statHtml('赛季等级', num(sd.season_level), '级')}${statHtml('赛季阶段', num(sd.season_stage), '阶段')}${statHtml('赛季委托', num(quest.cur_quest), `/ ${num(quest.max_quest)}`, bar(quest.cur_quest, quest.max_quest))}${statHtml('赛季代币', num(coin.cur_coin), `/ ${num(coin.max_coin)}`, bar(coin.cur_coin, coin.max_coin))}${statHtml('累计带出', esc(d.collect_total_value || '—'))}${statHtml('Z级贵重物品', num(d.big_red_num))}${statHtml('百万撤离次数', num(d.millions_evacuations))}${statHtml('本赛季最高排名', esc(maxRank))}</div></div>`
  const sections = [overview]
  const maps = Array.isArray(d.map_list) ? d.map_list : []
  if (maps.length) {
    const cells = []
    for (const m of maps) {
      if (!isObject(m)) continue
      const rankv = m.is_show_percent ? rankPct(m.max_rank) : (m.max_rank ? num(m.max_rank) : '—')
      const leave = `${(Number(m.leave_percent || 0) / 100).toFixed(2)}%`
      cells.push(`<div class="mapcard"><div class="mn">${esc(m.map_name || '—')}</div><div class="mv"><span>撤离率 <b>${esc(leave)}</b></span><span>最高带出 <b>${esc(m.max_price || '—')}</b></span><span>最高排名 <b>${esc(rankv)}</b></span></div></div>`)
    }
    if (cells.length) sections.push(`<div class="sec"><div class="ttl"><span class="dot"></span>地图 · 高危模式</div><div class="maps">${cells.join('')}</div></div>`)
  }
  const cd = d.collection_data
  if (isObject(cd) && Object.keys(cd).length) {
    const medal = isObject(cd.medal_data) ? cd.medal_data : {}
    const goods = isObject(cd.goods_data) ? cd.goods_data : {}
    sections.push(`<div class="sec"><div class="ttl"><span class="dot"></span>珍品图鉴</div><div class="stats">${statHtml('勋章墙', num(medal.cur), `/ ${num(medal.total)}`, bar(medal.cur, medal.total))}${statHtml('收藏展示', num(goods.cur), `/ ${num(goods.total)}`, bar(goods.cur, goods.total))}</div></div>`)
  }
  const recs = Array.isArray(detail.record_list) ? detail.record_list : []
  if (recs.length) {
    const rows = []
    for (const r of recs) {
      if (!isObject(r)) continue
      const team = teamHtml(r.avatar_list, null, urlFor)
      const items = []
      const itemList = Array.isArray(r.item_list) ? r.item_list : []
      for (const it of itemList.slice(0, 5)) {
        if (isObject(it) && it.icon_url) items.push(`<img src="${esc(urlFor(it.icon_url))}" alt="">`)
      }
      const more = itemList.length - items.length
      const itemsHtml = items.length ? `<div class="items">${items.join('')}${more > 0 ? `<span class="more">+${more}</span>` : ''}</div>` : ''
      const dtVal = r.challenge_time
      const dur = esc(secs(timeSecs(dtVal))) || '—'
      const success = r.is_success
      const tag = success ? '<span class="tag green">撤离成功</span>' : '<span class="tag">撤离失败</span>'
      rows.push(`<div class="brow"><div class="bbody"><div class="bhead"><span class="bossname">${esc(r.map_name || '—')}</span><span class="tag">${esc(diffCn(r.difficult))}</span>${tag}<span class="bscore">${esc(num(r.material_total_value))}<small> 带出</small></span></div><div class="rsub"><span>${esc(dt(r.start_time))}</span><span>探索时长 ${dur || '—'}</span></div>${team}${itemsHtml}</div></div>`)
    }
    if (rows.length) sections.push(`<div class="sec"><div class="ttl"><span class="dot"></span>探索记录<span class="layer-r">共 ${recs.length} 条</span></div>${rows.join('')}</div>`)
  }
  return prefix + sections.join('') + tailHtml(now)
}

/** 生成绝区零其余玩法卡片的 HTML 正文（不含模板）；可注入 urlFor 供单元测试。 */
export function buildZzzMoreContent (info, { urlFor = () => '', now = localNow() } = {}) {
  const mode = String(info?.mode || '').trim().toLowerCase()
  if (mode === 'front') return buildFront(info, urlFor, now)
  if (mode === 'front2') return buildFront2(info, urlFor, now)
  if (mode === 'nursery') return buildNursery(info, urlFor, now)
  if (mode === 'lost') return buildLost(info, urlFor, now)
  if (mode === 'maze') return buildMaze(info, urlFor, now)
  throw new Error('缺少绝区零玩法')
}

/** 用自用绝区零玩法 HTML 模板渲染卡片（无头 Chromium 截图）。 */
export async function renderZzzMoreHtml (info, options = {}) {
  if (!info?.data) throw new Error('缺少绝区零战绩数据')
  const mode = String(info.mode || '').trim().toLowerCase()
  if (!ZZZ_MORE_MODES[mode]) throw new Error('缺少绝区零玩法')
  const images = options.images instanceof Map ? options.images : null
  const uris = new Map()
  const urls = collectZzzMoreImages(info)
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
  const content = buildZzzMoreContent(info, { urlFor, now })
  let artIndex = []
  try { artIndex = JSON.parse(await fs.readFile(path.join(ASSETS, 'card-art', 'index.json'), 'utf8')) } catch {}
  const art = selectArt(artIndex, options.art)
  let template = await fs.readFile(path.join(ASSETS, 'templates', 'zzz-more.html'), 'utf8')
  template = template
    .replace('__FONT__', () => pathToFileURL(path.join(ASSETS, 'ZCOOLKuaiLe.ttf')).href)
    .replace('__CONTENT__', () => content)
    .replace('__ART_STYLE__', () => artStyle(art))
  return screenshotHtml(template, { width: 600, scale: 2, baseDir: ASSETS })
}
