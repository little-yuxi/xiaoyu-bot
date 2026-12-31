import fs from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { pluginAssetRoot } from '../../../../src/asset-roots.mjs'
import { screenshotHtml } from './html-shot.mjs'
import { esc, fmtInt, imageUri, selectArt, artStyle } from './namecard-html.mjs'

const HERE = path.dirname(fileURLToPath(import.meta.url))
const ASSETS = pluginAssetRoot('official.miyoushe', path.join(HERE, '..', '..', 'assets', 'miyoushe'))

export async function renderZzzNamecardHtml (info, options = {}) {
  if (!info?.data) throw new Error('缺少绝区零名片数据')
  const d = info.data
  const stats = d.stats || {}
  const uid = info.uid || ''
  const nickname = String(info.nickname || '绝区零玩家')
  const level = info.level
  const world = String(stats.world_level_name || '').trim()
  const title = String(d.game_data_show?.personal_title || '').trim()
  const avatars = d.avatar_list || []
  const areas = d.area_collections || []
  let shownAv = avatars.filter(a => a?.is_chosen)
  if (!shownAv.length) {
    shownAv = [...avatars].sort((a, b) => (0 * (b.rarity === 'S') - 0 * (a.rarity === 'S')) + (a.rarity === 'S' ? -1 : 0) - (b.rarity === 'S' ? -1 : 0) || Number(b.level || 0) - Number(a.level || 0) || Number(b.rank || 0) - Number(a.rank || 0))
  }
  shownAv = shownAv.slice(0, 8)
  const shownAreas = [...areas].sort((a, b) => Number(b.collection_progress || 0) - Number(a.collection_progress || 0)).slice(0, 10)
  const head = await imageUri(d.cur_head_icon_url || '')
  await Promise.all(shownAv.map(async a => { a._uri = await imageUri(a.role_square_url || a.group_icon_path || '') }))
  await Promise.all(shownAreas.map(async a => { a._uri = await imageUri(a.icon || '') }))
  const tags = []
  if (level !== null && level !== undefined && level !== '') tags.push(`<span class="htag"><span class="hk">绳匠等级</span><b>Lv.${esc(level)}</b></span>`)
  if (world) tags.push(`<span class="htag"><span class="hk">绳匠头衔</span><b>${esc(world)}</b></span>`)
  if (title) tags.push(`<span class="htag"><span class="hk">个人称号</span><b>${esc(title)}</b></span>`)
  const hero = `<div class="sec hero"><div class="hero-ava">${head ? `<img src="${head}" alt="">` : ''}</div><div class="hero-txt"><div class="hero-name">${esc(nickname)}</div><div class="hero-sub">UID ${esc(uid)}</div><div class="hero-tags">${tags.join('')}</div></div></div>`
  const coins = (stats.commemorative_coins_list || []).reduce((s, c) => s + Number(c?.num || 0), 0)
  const metricHtml = [['活跃天数', fmtInt(stats.active_days), '天'], ['代理人', fmtInt(stats.avatar_num), '位'], ['邦布', fmtInt(stats.buddy_num), '只'], ['成就', fmtInt(stats.achievement_count), '个']]
    .map(([k, v, u]) => `<div class="metric"><div class="k">${k}</div><div class="v">${v} <small>${u}</small></div></div>`).join('')
  const narrParts = []
  if (coins > 0) narrParts.push(`调查协会纪念币 ${coins} 枚`)
  if (title) narrParts.push(`个人称号「${title}」`)
  const narr = narrParts.length ? `<div class="narr"><span>${esc(narrParts.join(' · '))}</span></div>` : ''
  const overview = `<div class="sec"><div class="ttl"><span class="bar"></span>绳匠总览</div><div class="metrics">${metricHtml}</div>${narr}</div>`
  const tiles = []
  const tile = (label, main, sub = '', off = false) => tiles.push(`<div class="eg${off ? ' off' : ''}"><div class="eg-k">${esc(label)}</div><div class="eg-main">${esc(main)}</div><div class="eg-sub">${esc(sub)}</div></div>`)
  const stable = Number(stats.stable_zone_layer_count) || 0
  const cur = Number(stats.cur_period_zone_layer_count) || 0
  const fullS = Number(stats.challenge_full_s_times) || 0
  if (stable || cur) {
    const bits = []
    if (cur) bits.push(`本期 ${cur} 层`)
    if (fullS) bits.push(`满星 ${fullS} 次`)
    tile('式舆防卫战', stable ? `稳定区 ${stable} 层` : `本期 ${cur} 层`, bits.join(' · '))
  } else tile('式舆防卫战', '本期暂无记录', '还没打哦～', true)
  const hadal = stats.hadal_brief?.hadal_brief_v2 || {}
  const hs = Number(hadal.score) || 0
  if (hs > 0) {
    const bits = []
    const rating = String(hadal.rating || '').trim()
    if (rating) bits.push(`${rating} 评级`)
    const rp = Number(hadal.rank_percent) || 0
    if (rp > 0) bits.push(`前 ${(rp / 100).toFixed(2)}%`)
    const mx = Number(hadal.max_score) || 0
    if (mx) bits.push(`满分 ${fmtInt(mx)} 分`)
    tile('危局强袭战', `${fmtInt(hs)} 分`, bits.join(' · '))
  } else tile('危局强袭战', '本期暂无记录', '还没打哦～', true)
  const fb = stats.void_front_brief || {}
  const fbScore = Number(fb.total_score) || 0
  if (fbScore > 0) {
    const bits = []
    const ending = String(fb.ending_record_name || '').trim()
    if (ending) bits.push(`结局「${ending}」`)
    const rp = Number(fb.rank_percent) || 0
    if (rp > 0) bits.push(`前 ${(rp / 100).toFixed(2)}%`)
    tile('临界推演', `${fmtInt(fbScore)} 分`, bits.join(' · '))
  } else tile('临界推演', '本期暂无记录', '还没打哦～', true)
  const fb2 = stats.void_front_brief_v2 || {}
  const f2 = Number(fb2.total_score) || 0
  if (f2 > 0) {
    const rp = Number(fb2.rank_percent) || 0
    tile('启幕编演', `${fmtInt(f2)} 分`, rp > 0 ? `前 ${(rp / 100).toFixed(2)}%` : '')
  } else tile('启幕编演', '本期暂无记录', '还没打哦～', true)
  const tower = Number(stats.climbing_tower_layer) || 0
  if (tower > 0) tile('拟真鏖战试炼', `第 ${tower} 层`, '百层试炼' + (tower >= 100 ? '已通关' : '挑战中'))
  else tile('拟真鏖战试炼', '本期暂无记录', '还没打哦～', true)
  const rab = stats.rab_brief || {}
  const rs = Number(rab.highest_score) || 0
  if (rs > 0) {
    const bits = []
    const stage = Number(rab.cur_stage) || 0
    if (stage) bits.push(`第 ${stage} 阶段`)
    const rp = Number(rab.rank) || 0
    if (rp && rp < 9999) bits.push(`前 ${(rp / 100).toFixed(2)}%`)
    tile('枯萎苗圃', `${fmtInt(rs)} 分`, bits.join(' · '))
  } else tile('枯萎苗圃', '本期暂无记录', '还没打哦～', true)
  const endgames = `<div class="sec"><div class="ttl"><span class="bar"></span>玩法记录<span class="right">本期</span></div><div class="egs">${tiles.join('')}</div></div>`
  const chars = shownAv.map(a => {
    const nm = String(a.name_mi18n || a.name || '未知代理人')
    const lvBits = []
    if (a.level !== null && a.level !== undefined && a.level !== '') lvBits.push(`Lv.<b>${esc(a.level)}</b>`)
    const rarity = String(a.rarity || '').trim()
    if (rarity) lvBits.push(`<b>${esc(rarity)}</b>级`)
    const camp = String(a.camp_name_mi18n || '').trim()
    return `<div class="char"><div class="char-ava">${a._uri ? `<img src="${a._uri}" alt="">` : ''}</div><div class="char-name">${esc(nm)}</div><div class="char-lv">${lvBits.join(' · ')}</div>${camp ? `<div class="char-lc"><span>${esc(camp)}</span></div>` : ''}</div>`
  }).join('') || '<div class="empty" style="grid-column:span 4">还没有可展示的代理人～</div>'
  const charsSec = `<div class="sec"><div class="ttl"><span class="bar"></span>展示代理人${stats.avatar_num !== null && stats.avatar_num !== undefined && stats.avatar_num !== '' ? `<span class="right">共 ${esc(fmtInt(stats.avatar_num))} 位</span>` : ''}</div><div class="chars">${chars}</div></div>`
  const areaHtml = shownAreas.map(a => {
    let pct = Number(a.collection_progress) || 0
    pct = Math.max(0, Math.min(100, pct))
    return `<div class="area-item"><span class="area-icon">${a._uri ? `<img src="${a._uri}" alt="">` : ''}</span><div class="area-body"><div class="area-top"><span class="area-name">${esc(a.name || '未知区域')}</span><b class="area-pct">${pct}%</b></div><div class="area-bar"><i style="width:${pct}%"></i></div></div></div>`
  }).join('')
  const areasSec = areaHtml ? `<div class="sec"><div class="ttl"><span class="bar"></span>地区收集${areas.length ? `<span class="right">共 ${areas.length} 处</span>` : ''}</div><div class="area-grid">${areaHtml}</div></div>` : ''
  const content = `<h1><span class="fish">🐟</span><span class="tt">绝区零绳匠名片</span><span class="fish">🐟</span></h1>${hero}${overview}${endgames}${charsSec}${areasSec}<div class="note">数据来自米游社 · 绝区零战绩总览</div><div class="footer">Created By 小鱼 ｜ ${new Date().toLocaleString('zh-CN', { hour12: false })}</div>`
  let index = []
  try { index = JSON.parse(await fs.readFile(path.join(ASSETS, 'card-art', 'index.json'), 'utf8')) } catch {}
  const art = selectArt(index, options.art)
  let template = await fs.readFile(path.join(ASSETS, 'templates', 'zzz-namecard.html'), 'utf8')
  template = template.replace('__FONT__', pathToFileURL(path.join(ASSETS, 'ZCOOLKuaiLe.ttf')).href)
    .replace('__CONTENT__', content)
    .replace('__ART_STYLE__', artStyle(art))
  return screenshotHtml(template, { width: 600, scale: 2, baseDir: ASSETS })
}
