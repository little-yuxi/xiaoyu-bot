import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { pluginAssetRoot } from '../../../../src/asset-roots.mjs'
import { screenshotHtml } from './html-shot.mjs'
import { esc, imageUri } from './namecard-html.mjs'
import {
  ZZZ_ELEMENT, ZZZ_ELEMENT_SUB, ZZZ_PROP_ICON, ZZZ_PROFESSION, ZZZ_HOT_STATS, ZZZ_SHORT_NAMES,
  BASE_VALUES, PCT_IDS, zzzScoreSetup, zzzEquipScore, zzzEnhanceCount,
  zzzDiscGrade, zzzOverallGrade, cleanMiao,
} from './zzz-artis.mjs'

const HERE = path.dirname(fileURLToPath(import.meta.url))
const ASSETS = pluginAssetRoot('official.miyoushe', path.join(HERE, '..', '..', 'assets', 'miyoushe'))
const PROFILE_ASSETS = path.join(ASSETS, 'zzz-profile')
const FALLBACK_ACCENT = '#7f8ea3'
const SHORT_SKILLS = { 0: '普攻', 1: '特殊', 2: '闪避', 3: '连携', 4: '终结', 5: '核心', 6: '支援' }
const BLUE_STATS = new Set(['攻击力', '防御力', '生命值', '冲击力', '能量自动回复'])

function localUri (file) {
  try {
    if (file && fs.existsSync(file)) return pathToFileURL(file).href
  } catch {}
  return ''
}

function fmtTime (value) {
  try {
    const parts = new Intl.DateTimeFormat('zh-CN', {
      timeZone: 'Asia/Shanghai', year: 'numeric', month: '2-digit', day: '2-digit',
      hour: '2-digit', minute: '2-digit', hour12: false,
    }).formatToParts(new Date(value || Date.now()))
    const p = Object.fromEntries(parts.map((x) => [x.type, x.value]))
    return `${p.year}-${p.month}-${p.day} ${p.hour}:${p.minute}`
  } catch {
    return String(value || '')
  }
}

function accentKey (accent) {
  return String(accent || FALLBACK_ACCENT).replace('#', '').toLowerCase()
}

function propIconUri (accent, iconFile) {
  if (!iconFile) return ''
  const dir = accentKey(accent)
  let uri = localUri(path.join(PROFILE_ASSETS, 'props', dir, iconFile))
  if (!uri) uri = localUri(path.join(PROFILE_ASSETS, 'props', accentKey(FALLBACK_ACCENT), iconFile))
  return uri
}

/**
 * 组装绝区零角色面板视图（纯数据，不发网络请求）。
 */
export function buildZzzProfileView (profile) {
  if (!profile?.avatar) throw new Error('缺少绝区零角色面板数据')
  const av = profile.avatar
  const elemCode = String(av.element_type ?? '')
  const elemKey = `${elemCode}:${Number(av.sub_element_type) || 0}`
  const knownElem = ZZZ_ELEMENT_SUB[elemKey] || ZZZ_ELEMENT[elemCode]
  const elem = knownElem || { name: '', color: '#9aa3b2', icon: 'Physical' }
  const accent = knownElem?.color || FALLBACK_ACCENT
  const fullName = String(av.full_name_mi18n || av.name_mi18n || profile.name || '')
  const cname = String(av.name_mi18n || profile.name || '')
  const prof = ZZZ_PROFESSION[Number(av.avatar_profession) || 0] || ''
  const rarity = String(av.rarity || '').toUpperCase()
  const rank = Number(av.rank) || 0
  const level = profile.level || av.level || '—'

  const stats = []
  for (const p of av.properties || []) {
    const value = String(p?.final || p?.base || '').trim()
    if (!value) continue
    const label = String(p?.property_name || '')
    const cls = (ZZZ_HOT_STATS.has(label) || label.endsWith('伤害加成'))
      ? ' hot'
      : (BLUE_STATS.has(label) ? ' blue' : '')
    const iconFile = ZZZ_PROP_ICON[label] || ''
    stats.push({
      label,
      value,
      cls,
      iconFile,
      iconUri: propIconUri(accent, iconFile),
    })
  }

  const weaponRaw = av.weapon || {}
  const weaponChips = []
  for (const p of [...(weaponRaw.main_properties || []), ...(weaponRaw.properties || [])]) {
    const value = String(p?.base || '').trim()
    if (value) weaponChips.push({ label: String(p?.property_name || ''), value })
  }
  const weapon = {
    name: String(weaponRaw.name || '—'),
    icon: String(weaponRaw.icon || ''),
    star: Number(weaponRaw.star) || 0,
    rarity: String(weaponRaw.rarity || ''),
    level: weaponRaw.level || '—',
    talentTitle: String(weaponRaw.talent_title || ''),
    chips: weaponChips,
  }

  const skills = [...(av.skills || [])]
    .sort((a, b) => Number(a?.skill_type || 0) - Number(b?.skill_type || 0))
    .map((s) => {
      const type = Number(s?.skill_type || 0)
      return {
        level: s?.level || '—',
        label: SHORT_SKILLS[type] || '技能',
      }
    })

  const setup = zzzScoreSetup(av)
  const weights = setup.weights
  const equips = [...(av.equip || [])]
    .sort((a, b) => Number(a?.equipment_type || 0) - Number(b?.equipment_type || 0))
  const setMap = new Map()
  const discs = []
  let totalScore = 0
  let totalValid = 0
  for (const e of equips) {
    const suitName = String(e?.equip_suit?.name || '')
    if (suitName) setMap.set(suitName, (setMap.get(suitName) || 0) + 1)
    const main = (e?.main_properties || [{}])[0] || {}
    const { score, valid } = zzzEquipScore(e, weights)
    totalScore += score
    totalValid += valid
    const subs = []
    for (const sp of (e?.properties || []).slice(0, 4)) {
      const pid = Number(sp?.property_id || 0)
      const w = weights[pid] || 0
      const count = zzzEnhanceCount(pid, sp?.base)
      subs.push({
        label: String(sp?.property_name || ''),
        value: String(sp?.base || ''),
        times: count,
        hot: w > 0,
      })
    }
    const rarityLower = String(e?.rarity || '').toLowerCase()
    discs.push({
      pos: Number(e?.equipment_type || 0),
      rarityClass: rarityLower,
      rarityLabel: { s: 'S', a: 'A', b: 'B' }[rarityLower] || '?',
      level: e?.level || 0,
      score,
      grade: zzzDiscGrade(score),
      name: String(e?.name || ''),
      mainLabel: String(main?.property_name || ''),
      mainValue: String(main?.base || ''),
      subs,
    })
  }
  const overallGrade = zzzOverallGrade(totalScore)

  const sets = []
  for (const [name, count] of setMap) {
    const first = equips.find((e) => String(e?.equip_suit?.name || '') === name)
    sets.push({ name, count, desc: cleanMiao(first?.equip_suit?.desc1 || '') })
  }

  const agg = new Map()
  for (const e of equips) {
    for (const sp of e?.properties || []) {
      const pid = Number(sp?.property_id || 0)
      let a = agg.get(pid)
      if (!a) {
        a = { pid, name: ZZZ_SHORT_NAMES[pid] || String(sp?.property_name || ''), count: 0 }
        agg.set(pid, a)
      }
      a.count += zzzEnhanceCount(pid, sp?.base) + 1
    }
  }
  const statCells = []
  for (const a of agg.values()) {
    let val = '0'
    if (BASE_VALUES[a.pid] !== undefined) {
      val = (BASE_VALUES[a.pid] * a.count).toFixed(1)
      if (PCT_IDS.has(a.pid)) val += '%'
    }
    const w = weights[a.pid] || 0
    const cls = w >= 1 ? 'great' : (w >= 0.75 ? 'good' : (w > 0 ? 'useful' : 'useless'))
    statCells.push({ count: a.count, weight: w, name: a.name, value: val, cls })
  }
  statCells.sort((a, b) => (b.count - a.count) || (b.weight - a.weight))
  const topStats = statCells.slice(0, 9)
  const usefulStats = topStats.filter((x) => x.weight > 0).reduce((s, x) => s + x.count, 0)
  const effectiveStats = topStats.filter((x) => x.weight > 0).reduce((s, x) => s + x.count * x.weight, 0)
  const pips = Array.from({ length: 6 }, (_, i) => i + 1 <= rank)

  return {
    uid: String(profile.uid || ''),
    cname,
    fullName,
    elemCode,
    elemName: elem.name,
    elemColor: elem.color,
    elemIcon: elem.icon,
    accent,
    prof,
    rarity,
    rank,
    level,
    stats,
    weapon,
    skills,
    ruleName: setup.ruleName,
    weights,
    discs,
    totalScore,
    totalValid,
    overallGrade,
    sets,
    topStats,
    usefulStats,
    effectiveStats,
    pips,
  }
}

function fmtScore (n) {
  return Number(n || 0).toFixed(2)
}

/**
 * 组装绝区零角色面板 HTML（与原自用模板内容同构）。
 */
export function buildZzzProfileContent (profile, view, res = {}) {
  const elemIconUri = res.elemIconUri || localUri(path.join(PROFILE_ASSETS, 'elements', `${view.elemIcon}.png`))
  const elemIconHtml = `<span class="elem-icon"><img src="${esc(elemIconUri)}" alt=""></span>`
  const artStyle = res.artUri ? ` style="background-image:url('${esc(res.artUri)}')"` : ''
  const statHtml = view.stats.map((p) => {
    const iconHtml = p.iconUri ? `<img class="prop-icon" src="${esc(p.iconUri)}" alt="">` : ''
    return `<div class="prop${p.cls}"><div class="k">${iconHtml}${esc(p.label)}</div><div class="v">${esc(p.value)}</div></div>`
  }).join('')
  const weapon = view.weapon
  const wchips = weapon.chips.map((c) => `<span class="wchip">${esc(c.label)} ${esc(c.value)}</span>`).join('')
  const weaponHtml = `<div class="weapon">
      <div class="wicon"><img src="${esc(res.weaponUri || '')}"><b>${esc(weapon.level)}</b></div>
      <div class="wbody">
        <div class="wname">${esc(weapon.name)} <span class="stars">${'★'.repeat(weapon.star)}</span></div>
        <div class="wmeta">${esc(weapon.rarity)} · Lv.${esc(weapon.level)} · ${esc(weapon.talentTitle)}</div>
        <div class="wchips">${wchips}</div>
      </div>
    </div>`
  const skillHtml = view.skills.map((s) => `<div class="skill"><div class="l">${esc(s.level)}</div><div class="t">${esc(s.label)}</div></div>`).join('')
  const footerHtml = `<div class="footer">Created By 小鱼 ｜ ${esc(fmtTime(profile.generatedAt))}</div>`

  const discHtml = view.discs.map((d) => {
    const subsHtml = d.subs.map((sp) => {
      const hit = sp.times > 0 ? ` <span class="hit">+${sp.times}</span>` : ''
      return `<div class="dsub${sp.hot ? ' hot' : ''}"><span>${esc(sp.label)}</span><em>${esc(sp.value)}${hit}</em></div>`
    }).join('')
    return `<div class="disc">
          <div class="disc-top"><span class="dpos">${String(d.pos).padStart(2, '0')}</span><span class="drar ${esc(d.rarityClass)}">${esc(d.rarityLabel)}</span><span class="dlv">等级${esc(d.level)}</span></div>
          <div class="dscore"><span class="g">${esc(d.grade)}</span><span>${fmtScore(d.score)}</span></div>
          <div class="dname">${esc(d.name)}</div>
          <div class="dmain"><span>${esc(d.mainLabel)}</span><b>${esc(d.mainValue)}</b></div>
          <div class="dsubs">${subsHtml}</div>
        </div>`
  }).join('')
  const setsHtml = view.sets.length
    ? `<div class="sets">${view.sets.map((s) => `<div class="setline"><span class="setchip">${esc(s.name)} ×${s.count}</span><span>${esc(s.desc)}</span></div>`).join('')}</div>`
    : ''
  const statGrid = view.topStats.map((c) => `<div class="stat-item ${c.cls}"><span class="title"><span class="count">${c.count}</span> ${esc(c.name)}</span><span class="value">+${esc(c.value)}</span></div>`).join('')
  const pipsHtml = view.pips.map((on, idx) => `<span class="pip${on ? ' on' : ''}">${idx + 1}</span>`).join('')
  const hero = `<div class="hero">
      <div class="art"${artStyle}></div><div class="art-fade"></div>
      <div class="uid">UID ${esc(view.uid)}</div>
      <div class="side">
        <div class="name-line"><span class="rar">${esc(view.rarity)}</span>${elemIconHtml}<span class="cname">${esc(view.fullName)}</span></div>
        <div class="cfull">${esc(view.cname)}${view.prof ? ` · ${esc(view.prof)}` : ''}</div>
        <div class="lvline"><span class="lv">Lv.${esc(view.level)}</span><div class="pips">${pipsHtml}</div></div>
        <div class="props">${statHtml}</div>
        ${weaponHtml}
      </div>
      <div class="skills">${skillHtml}</div>
    </div>`
  const discs = `<div class="discs">
      <div class="disc-overview">
      <div class="disc-head"><div class="dtitle">驱动盘信息</div></div>
      <div class="equip-stats">
        <div class="stats-left">
          <div class="score-box"><span class="grade">${esc(view.overallGrade)}</span><span class="num">${fmtScore(view.totalScore)}<small>分</small></span></div>
          <div class="rule-name">规则：<b>${esc(view.ruleName)}</b></div>
        </div>
        <div class="stats-right">
          <div class="prop-stats">${statGrid}</div>
          <div class="useful-line">有益词条数：<b>${view.usefulStats}</b> ｜ 有效词条数：<b>${fmtScore(view.effectiveStats)}</b></div>
        </div>
      </div>
      </div>
      <div class="disc-grid">${discHtml}</div>${setsHtml}
      <div class="note">评分规则参考 ZZZ-Plugin（AGPL-3.0）｜按公式复算：主词条、等级/稀有度、理论最大词条与角色权重</div>
      ${footerHtml}
    </div>`
  return `<div class="frame-inner" style="--accent:${esc(view.accent)}">${hero}${discs}</div>`
}

/**
 * 渲染绝区零角色面板 HTML 卡片（1200px PNG）。
 */
export async function renderZzzProfileHtml (profile, options = {}) {
  if (!profile?.avatar) throw new Error('缺少绝区零角色面板数据')
  const view = buildZzzProfileView(profile)
  const av = profile.avatar
  let artUri = ''
  if (options.artUri !== undefined) {
    artUri = options.artUri
  } else {
    const artUrl = av.role_vertical_painting_url || av.role_square_url || av.group_icon_path
    if (artUrl) artUri = await imageUri(String(artUrl))
  }
  let weaponUri = ''
  if (options.weaponImage !== undefined) {
    weaponUri = options.weaponImage
  } else if (av.weapon?.icon) {
    weaponUri = await imageUri(String(av.weapon.icon))
  }
  const content = buildZzzProfileContent(profile, view, { artUri, weaponUri })
  let template = await fs.promises.readFile(path.join(ASSETS, 'templates', 'zzz-profile.html'), 'utf8')
  const font = localUri(path.join(ASSETS, 'ZCOOLKuaiLe.ttf'))
  template = template
    .replace('__FONT__', font)
    .replace('<div class="frame">', `<div class="frame" style="--accent:${esc(view.accent)}">`)
    .replace('__CONTENT__', content)
  return screenshotHtml(template, { width: 600, scale: 2, baseDir: ASSETS })
}
