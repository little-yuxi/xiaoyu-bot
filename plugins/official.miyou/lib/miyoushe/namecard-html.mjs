import fs from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { pluginAssetRoot } from '../../../../src/asset-roots.mjs'
import { screenshotHtml } from './html-shot.mjs'

const HERE = path.dirname(fileURLToPath(import.meta.url))
const ASSETS = pluginAssetRoot('official.miyoushe', path.join(HERE, '..', '..', 'assets', 'miyoushe'))
const UA = 'Mozilla/5.0 (Linux; Android 13; XQ-BC52 Build/61.2.A.0.472A; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/111.0.5563.116 Mobile Safari/537.36 miHoYoBBS/2.73.1'

export const REGION_ICONS = {
  '至冬': '至冬.png', '空之神殿': '空之神殿.png', '风息山': '风息山.png',
  '挪德卡莱': '挪德卡莱.png', '远古圣山': '远古圣山.png', '纳塔': '纳塔.png',
  '旧日之海': '旧日之海.png', '枫丹': '枫丹.png', '须弥': '须弥.png',
  '沉玉谷': '沉玉谷.png', '沉玉谷·上谷': '沉玉谷.png', '沉玉谷·南陵': '沉玉谷.png',
  '来歆山': '沉玉谷.png', '层岩巨渊': '层岩巨渊.png',
  '层岩巨渊·地下矿区': '层岩巨渊.png', '渊下宫': '渊下宫.png',
  '稻妻': '稻妻.png', '龙脊雪山': '雪山.png', '璃月': '璃月.png', '蒙德': '蒙德.png',
}
export const REGION_SHORT = {
  '层岩巨渊·地下矿区': '地下矿区', '沉玉谷·上谷': '沉玉谷·上', '沉玉谷·南陵': '沉玉谷·南', '龙脊雪山': '雪山',
}
const CONS = { 0: '零命', 1: '一命', 2: '二命', 3: '三命', 4: '四命', 5: '五命', 6: '六命' }

const imageCache = new Map()
export function esc (v) {
  return String(v ?? '').replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;').replaceAll("'", '&#39;')
}
export function fmtInt (n) {
  const num = Number(n)
  if (!Number.isFinite(num)) return '0'
  return Math.round(num).toLocaleString('en-US')
}
export async function imageUri (url) {
  if (!url) return ''
  if (imageCache.has(url)) return imageCache.get(url)
  try {
    const res = await fetch(url, { headers: { 'User-Agent': UA, Referer: 'https://act.mihoyo.com/' }, signal: AbortSignal.timeout(20000) })
    if (!res.ok) return ''
    const type = res.headers.get('content-type') || 'image/png'
    const uri = `data:${type.split(';')[0]};base64,${Buffer.from(await res.arrayBuffer()).toString('base64')}`
    imageCache.set(url, uri)
    return uri
  } catch {
    return ''
  }
}
function regionIconUri (name) {
  const fn = REGION_ICONS[name]
  return fn ? pathToFileURL(path.join(ASSETS, 'regions', fn)).href : ''
}
export function selectArt (index, name) {
  if (!index.length) return null
  if (name) {
    const hit = index.find(x => x.name === name)
    if (hit) return hit
  }
  return index[Math.floor(Math.random() * index.length)]
}
export function artStyle (art) {
  if (!art) return ''
  const image = pathToFileURL(path.join(ASSETS, 'card-art', art.file)).href
  return `<style>
.frame{background-image:url("${image}")!important;background-size:cover!important;background-position:center 30%!important;background-repeat:no-repeat!important}
.frame::before{background:linear-gradient(180deg,${art.veil}c2 0%,${art.veil}96 42%,${art.veil}5c 66%,${art.band}e6 100%)!important}
.frame::after{box-shadow:inset 0 0 0 3px rgba(255,255,255,.72);border-radius:36px}
.ttl,.hero-name,.metric .v,.expl-pct,.char-lv b{color:${art.deep}!important;-webkit-text-stroke-color:${art.deep}!important}
.hero-sub,.ttl .right,.metric .k,.char-lv{color:${art.sub}!important}
.expl-name,.hero-sub{color:#456894!important}
</style>`
}

export function buildGsNamecardContent (info, { art, icons = {}, avatar = '' } = {}) {
  if (!info || typeof info !== 'object' || !info.data || typeof info.data !== 'object') throw new Error('缺少原神名片数据')
  const d = info.data
  const role = d.role || {}
  const stats = d.stats || {}
  const uid = role.game_uid || info.uid || ''
  const nickname = String(role.nickname || '旅行者')
  const regionName = String(role.region || (info.region === 'cn_gf01' ? '天空岛' : '世界树'))
  const level = role.level
  const active = stats.active_day_number
  const ach = stats.achievement_number
  const avatarsN = stats.avatar_number
  const fetter = stats.full_fetter_avatar_num
  const waypoint = stats.way_point_number
  const domain = stats.domain_number
  const abyss = stats.spiral_abyss || '未挑战'
  const chestTotal = ['precious_chest_number', 'luxurious_chest_number', 'exquisite_chest_number', 'common_chest_number', 'magic_chest_number']
    .reduce((sum, k) => sum + (Number(stats[k]) || 0), 0)
  const homes = Array.isArray(d.homes) ? d.homes : []
  const roleCombat = stats.role_combat || {}
  const theater = roleCombat.has_data ? (roleCombat.max_round_id ? `第${roleCombat.max_round_id}幕` : '已挑战') : '未挑战'
  const hard = stats.hard_challenge || {}
  const saga = hard.has_data ? (hard.difficulty ? `N${hard.difficulty}` : '已挑战') : '未挑战'
  const tags = [['深境螺旋', String(abyss)], ['幻想真境剧诗', theater], ['幽境危战', saga]]
    .map(([k, v]) => `<span class="htag"><span class="hk">${esc(k)}</span><b>${esc(v)}</b></span>`).join('')
  const hero = `<div class="sec hero"><div class="hero-ava">${avatar ? `<img src="${avatar}" alt="">` : ''}</div><div class="hero-txt"><div class="hero-name">${esc(nickname)}</div><div class="hero-sub">UID ${esc(uid)} · ${esc(regionName)} · 冒险等阶 ${esc(level)}</div><div class="hero-tags">${tags}</div></div></div>`
  const metrics = [
    ['活跃天数', fmtInt(active), '天'], ['成就', fmtInt(ach), '个'], ['角色', fmtInt(avatarsN), '位'], ['宝箱', fmtInt(chestTotal), '个'],
  ].map(([k, v, u]) => `<div class="metric"><div class="k">${k}</div><div class="v">${v} <small>${u}</small></div></div>`).join('')
  const narr = []
  if (waypoint !== null && waypoint !== undefined && waypoint !== '') narr.push(`传送点 <b>${fmtInt(waypoint)}</b>`)
  if (domain !== null && domain !== undefined && domain !== '') narr.push(`秘境 <b>${fmtInt(domain)}</b>`)
  if (homes.length) narr.push(`洞天 <b>${homes.length}</b> 处`)
  if (fetter !== null && fetter !== undefined && fetter !== '') narr.push(`满好感 <b>${fmtInt(fetter)}</b> 位`)
  const overview = `<div class="sec"><div class="ttl"><span class="bar"></span>旅人总览</div><div class="metrics">${metrics}</div>${narr.length ? `<div class="narr">${narr.join(' · ')}</div>` : ''}</div>`

  const expl = []
  let full = 0
  for (const it of Array.isArray(d.world_explorations) ? d.world_explorations : []) {
    const name = String(it?.name || '未知区域')
    const pct = (Number(it?.exploration_percentage) || 0) / 10
    if (pct <= 0) continue
    if (pct >= 100) full++
    const icon = icons[name] || ''
    expl.push(`<div class="expl-item"><div class="expl-icon">${icon ? `<img src="${icon}" alt="">` : ''}</div><div class="expl-name">${esc(REGION_SHORT[name] || name)}</div><div class="expl-pct">${esc(String(Number(pct.toFixed(1))) + '%')}</div></div>`)
  }
  const exploreSec = `<div class="sec"><div class="ttl"><span class="bar"></span>世界探索${expl.length ? `<span class="right">共 ${expl.length} 处 · 已满 ${full} 处</span>` : ''}</div><div class="expl">${expl.length ? expl.join('') : '<div class="empty">提瓦特区域都满探索啦～</div>'}</div></div>`

  const avatars = Array.isArray(d.avatars) ? d.avatars : []
  const chosen = avatars.filter(a => a?.is_chosen)
  const shown = chosen.length
    ? chosen.slice(0, 12)
    : [...avatars].sort((a, b) => (Number(b?.rarity) || 0) - (Number(a?.rarity) || 0) || (Number(b?.level) || 0) - (Number(a?.level) || 0)).slice(0, 8)
  const tiles = shown.map((a) => {
    const name = String(a?.name || '未知角色')
    const lv = a?.level
    const cons = Number(a?.actived_constellation_num) || 0
    const cLabel = CONS[cons] || `${cons}命`
    const ft = a?.fetter
    const uri = a?._imageUri || ''
    return `<div class="char"><div class="char-ava">${uri ? `<img src="${uri}" alt="">` : ''}</div><div class="char-name">${esc(name)}</div><div class="char-lv">Lv.<b>${esc(lv)}</b> · <b>${esc(cLabel)}</b>${ft !== null && ft !== undefined && ft !== '' ? ` · 好感 ${esc(ft)}` : ''}</div></div>`
  }).join('')
  const charsSec = `<div class="sec"><div class="ttl"><span class="bar"></span>展示角色${avatarsN !== null && avatarsN !== undefined && avatarsN !== '' ? `<span class="right">共 ${esc(fmtInt(avatarsN))} 位</span>` : ''}</div><div class="chars">${tiles || '<div class="empty" style="grid-column:span 4">还没有可展示的角色～</div>'}</div></div>`
  return `<h1><span class="fish">🐟</span><span class="tt">原神旅人名片</span><span class="fish">🐟</span></h1>${hero}${overview}${exploreSec}${charsSec}<div class="note">数据来自米游社 · 原神战绩总览</div><div class="footer">Created By 小鱼 ｜ ${new Date().toLocaleString('zh-CN', { hour12: false })}</div>`
}

export async function renderGsNamecardHtml (info, options = {}) {
  if (!info?.data) throw new Error('缺少原神名片数据')
  const d = info.data
  let artIndex = []
  try { artIndex = JSON.parse(await fs.readFile(path.join(ASSETS, 'card-art', 'index.json'), 'utf8')) } catch {}
  const art = selectArt(artIndex, options.art)
  const icons = {}
  for (const name of Object.keys(REGION_ICONS)) icons[name] = regionIconUri(name)
  const avatar = await imageUri(d.role?.game_head_icon || d.role?.AvatarUrl || '')
  const avatars = Array.isArray(d.avatars) ? d.avatars : []
  const picked = (avatars.filter(a => a?.is_chosen).length ? avatars.filter(a => a?.is_chosen).slice(0, 12) : [...avatars].sort((a, b) => (Number(b?.rarity) || 0) - (Number(a?.rarity) || 0) || (Number(b?.level) || 0) - (Number(a?.level) || 0)).slice(0, 8))
  await Promise.all(picked.map(async (a) => { a._imageUri = await imageUri(a.image || a.icon || '') }))
  const content = buildGsNamecardContent(info, { art, icons, avatar })
  let template = await fs.readFile(path.join(ASSETS, 'templates', 'gs-namecard.html'), 'utf8')
  template = template.replace('__FONT__', pathToFileURL(path.join(ASSETS, 'ZCOOLKuaiLe.ttf')).href)
    .replace('__CONTENT__', content)
    .replace('__ART_STYLE__', artStyle(art))
  return screenshotHtml(template, { width: 600, scale: 2, baseDir: ASSETS })
}
