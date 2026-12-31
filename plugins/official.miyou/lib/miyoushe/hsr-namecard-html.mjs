import fs from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { pluginAssetRoot } from '../../../../src/asset-roots.mjs'
import { screenshotHtml } from './html-shot.mjs'
import { esc, fmtInt, imageUri, selectArt, artStyle } from './namecard-html.mjs'

const HERE = path.dirname(fileURLToPath(import.meta.url))
const ASSETS = pluginAssetRoot('official.miyoushe', path.join(HERE, '..', '..', 'assets', 'miyoushe'))
const REGION_NAMES = { prod_gf_cn: '星穹列车', prod_qd_cn: '无名客' }

function endgameTiles (info) {
  const eg = info.endgames || {}
  if (!Object.keys(eg).length) return ''
  const tiles = []
  const tile = (label, main, sub, off = false) => {
    tiles.push(`<div class="eg${off ? ' off' : ''}"><div class="eg-k">${esc(label)}</div><div class="eg-main">${esc(main)}</div><div class="eg-sub">${esc(sub)}</div></div>`)
  }
  for (const [key, label] of [['chaos', '混沌回忆'], ['story', '虚构叙事'], ['boss', '末日幻影']]) {
    const d = eg[key]
    if (!d || d.has_data === false) { tile(label, '本期暂无记录', '还没打哦～', true); continue }
    const main = String(d.max_floor || '本期暂无记录')
    const floor = (d.all_floor_detail || [{}])[0] || {}
    let sub = '—'
    if (key === 'chaos') {
      if (floor.round_num !== null && floor.round_num !== undefined && floor.round_num !== '') sub = `使用 ${floor.round_num} 轮`
    } else {
      let total = 0
      for (const i of [1, 2, 3]) { const n = Number(floor[`node_${i}`]?.score); if (Number.isFinite(n)) total += n }
      if (total > 0) sub = `最终 ${fmtInt(total)} 分`
      else if (floor.round_num !== null && floor.round_num !== undefined && floor.round_num !== '') sub = `使用 ${floor.round_num} 轮`
    }
    tile(label, main, sub)
  }
  const peak = eg.peak || {}
  const recs = peak.challenge_peak_records || []
  if (!recs.length) tile('异相仲裁', '本期暂无记录', '还没打哦～', true)
  else {
    const rec = recs[0] || {}
    const boss = rec.boss_info || {}
    const br = rec.boss_record || {}
    const brief = peak.challenge_peak_best_record_brief || {}
    const cleared = Boolean(br.has_challenge_record) || Boolean(rec.has_challenge_record)
    let main = '本期暂无记录'
    if (cleared) main = br.hard_mode ? '绝境王棋' : '普通王棋'
    const parts = [String(boss.name_mi18n || '王棋')]
    if (cleared && br.round_num !== null && br.round_num !== undefined && br.round_num !== '') parts.push(`王棋 ${br.round_num} 轮`)
    const rt = String(brief.challenge_peak_rank_icon_type || br.challenge_peak_rank_icon_type || '')
    if (rt.includes('Ultra')) parts.push('彩框')
    else if (rt) parts.push(rt.replace('ChallengePeakRankIconType', '') || rt)
    tile('异相仲裁', main, parts.join(' · '))
  }
  return `<div class="sec"><div class="ttl"><span class="bar"></span>终局战绩<span class="right">本期</span></div><div class="egs">${tiles.join('')}</div></div>`
}

export async function renderHsrNamecardHtml (info, options = {}) {
  if (!info?.data) throw new Error('缺少崩铁名片数据')
  const d = info.data
  const stats = d.stats || {}
  const uid = info.uid || ''
  const nickname = String(info.nickname || '开拓者')
  const regionName = REGION_NAMES[info.region] || String(info.region || '星穹列车')
  const level = info.level
  const head = await imageUri(d.cur_head_icon_url || '')
  const peakIcon = await imageUri(stats.peak_rank_icon || '')
  const season = String(stats.season_title || '').trim() || '—'
  const htag = (k, v, icon = '') => `<span class="htag">${icon ? `<img class="htag-icon" src="${icon}" alt="">` : ''}<span class="hk">${esc(k)}</span><b>${esc(v)}</b></span>`
  const hero = `<div class="sec hero"><div class="hero-ava">${head ? `<img src="${head}" alt="">` : ''}</div><div class="hero-txt"><div class="hero-name">${esc(nickname)}</div><div class="hero-sub">UID ${esc(uid)} · ${esc(regionName)}${level !== null && level !== undefined && level !== '' ? ` · 开拓等级 ${esc(level)}` : ''}</div><div class="hero-tags">${htag('赛季称号', season, peakIcon)}</div></div></div>`
  const metricHtml = [['活跃天数', fmtInt(stats.active_days), '天'], ['成就', fmtInt(stats.achievement_num), '个'], ['角色', fmtInt(stats.avatar_num), '位'], ['战利品', fmtInt(stats.chest_num), '个']]
    .map(([k, v, u]) => `<div class="metric"><div class="k">${k}</div><div class="v">${v} <small>${u}</small></div></div>`).join('')
  const overview = `<div class="sec"><div class="ttl"><span class="bar"></span>开拓者总览</div><div class="metrics">${metricHtml}</div></div>`
  const avatars = Array.isArray(d.avatar_list) ? d.avatar_list : []
  const chosen = avatars.filter(a => a?.is_chosen)
  const shown = (chosen.length ? chosen : [...avatars].sort((a, b) => (Number(b?.rarity) || 0) - (Number(a?.rarity) || 0) || (Number(b?.level) || 0) - (Number(a?.level) || 0) || (Number(b?.rank) || 0) - (Number(a?.rank) || 0))).slice(0, chosen.length ? 12 : 8)
  await Promise.all(shown.map(async (a) => {
    a._iconUri = await imageUri(a.icon || '')
    if (a.equip?.name) a._equipUri = await imageUri(a.equip.icon || '')
  }))
  const tiles = shown.map((a) => {
    const nm = String(a.name || '未知角色')
    const star = Number(a.rank) || 0
    const equip = a.equip || {}
    const lc = equip.name
      ? `<div class="char-lc">${a._equipUri ? `<img src="${a._equipUri}" alt="">` : ''}<span>${esc(equip.name)}</span></div>`
      : ''
    return `<div class="char"><div class="char-ava">${a._iconUri ? `<img src="${a._iconUri}" alt="">` : ''}</div><div class="char-name">${esc(nm)}</div><div class="char-lv">Lv.<b>${esc(a.level)}</b> · <b>${esc(star)}魂</b></div>${lc}</div>`
  }).join('')
  const chars = `<div class="sec"><div class="ttl"><span class="bar"></span>展示角色${stats.avatar_num !== null && stats.avatar_num !== undefined && stats.avatar_num !== '' ? `<span class="right">共 ${esc(fmtInt(stats.avatar_num))} 位</span>` : ''}</div><div class="chars">${tiles || '<div class="empty" style="grid-column:span 4">还没有可展示的角色～</div>'}</div></div>`
  const content = `<h1><span class="fish">🐟</span><span class="tt">崩铁开拓者名片</span><span class="fish">🐟</span></h1>${hero}${overview}${endgameTiles(info)}${chars}<div class="note">数据来自米游社 · 崩铁战绩总览</div><div class="footer">Created By 小鱼 ｜ ${new Date().toLocaleString('zh-CN', { hour12: false })}</div>`
  let index = []
  try { index = JSON.parse(await fs.readFile(path.join(ASSETS, 'card-art', 'index.json'), 'utf8')) } catch {}
  const art = selectArt(index, options.art)
  let template = await fs.readFile(path.join(ASSETS, 'templates', 'hsr-namecard.html'), 'utf8')
  template = template.replace('__FONT__', pathToFileURL(path.join(ASSETS, 'ZCOOLKuaiLe.ttf')).href)
    .replace('__CONTENT__', content)
    .replace('__ART_STYLE__', artStyle(art))
  return screenshotHtml(template, { width: 600, scale: 2, baseDir: ASSETS })
}
