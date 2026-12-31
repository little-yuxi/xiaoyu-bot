import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { pluginAssetRoot } from '../../../../src/asset-roots.mjs'
import { screenshotHtml } from './html-shot.mjs'
import { imageUri } from './namecard-html.mjs'
import {
  ARTI_MAIN, ELEMENT_KEY, ELEMENT_STATS, GOOD_SUBS, PROP, STAT_ORDER,
  computeProfileWeights, getWeaponPassive, scoreRelics, statValue,
} from './gs-artis.mjs'

const HERE = path.dirname(fileURLToPath(import.meta.url))
const ASSETS = pluginAssetRoot('official.miyoushe', path.join(HERE, '..', '..', 'assets', 'miyoushe'))
const PROFILE_ASSETS = path.join(ASSETS, 'gs-profile')
const CONS = { 0: '零命', 1: '一命', 2: '二命', 3: '三命', 4: '四命', 5: '五命', 6: '六命' }
const HOT_LABELS = new Set(['暴击率', '暴击伤害', '元素充能效率'])

function esc (v) {
  return String(v ?? '').replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;').replaceAll("'", '&#39;')
}

function localUri (file) {
  try {
    if (fs.existsSync(file)) return pathToFileURL(file).href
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

/**
 * 组装与原神角色面板有关的纯数据（评分、评级、套装、武器被动等）。
 * 不发网络请求，方便测试。
 */
export async function buildGsProfileView (profile) {
  if (!profile?.char) throw new Error('缺少原神角色面板数据')
  const item = profile.char
  const base = item.base || {}
  const weapon = item.weapon || {}
  const cname = base.name || profile.name || ''
  const baseLevel = base.level
  const consNum = Number(base.actived_constellation_num) || 0
  const consLabel = CONS[consNum] || `${consNum}命`
  const stats = []
  for (const [pt, label] of STAT_ORDER) {
    const val = statValue(item.selected_properties || [], pt)
    if (!val) continue
    if (ELEMENT_STATS[pt] && ['0.0%', '0%', '0'].includes(val)) continue
    if (pt === 41 && base.element !== 'Electro' && ['0.0%', '0%'].includes(val)) continue
    const isPct = val.endsWith('%')
    stats.push({
      label,
      num: isPct ? val.slice(0, -1) : val,
      unit: isPct ? '%' : '',
      hot: HOT_LABELS.has(label) || label.includes('伤害加成'),
    })
  }
  const talents = (item.skills || []).filter((sk) => sk?.skill_type === 1).slice(0, 3)
  const cons = (item.constellations || []).slice(0, 6)
  const wtype = weapon.type_name || ''
  const passive = getWeaponPassive(weapon.name || '', wtype, weapon.affix_level)
  const main = weapon.main_property || {}
  const sub = weapon.sub_property || {}
  const weaponAtts = []
  if (main.final) weaponAtts.push(`基础攻击 ${main.final}`)
  if (sub.final) weaponAtts.push(`${PROP[sub.property_type] || '副属性'} ${sub.final}`)

  const relics = Array.isArray(item.relics) ? item.relics : []
  const setCount = {}
  for (const r of relics) {
    const sn = r?.set?.name || '未知套装'
    setCount[sn] = (setCount[sn] || 0) + 1
  }
  const sets = []
  const seen = new Set()
  for (const r of relics) {
    const st = r?.set || {}
    const sn = st.name || ''
    if (!sn || seen.has(sn)) continue
    seen.add(sn)
    const cnt = setCount[sn] || 0
    if (cnt < 2) continue
    const affixes = []
    for (const aff of st.affixes || []) {
      if (cnt < Number(aff.activation_number || 0)) continue
      affixes.push({ activation: aff.activation_number, effect: aff.effect || '' })
    }
    sets.push({ name: sn, count: cnt, affixes })
  }

  const weighted = computeProfileWeights(profile)
  const cfg = await weighted.call
  const scored = scoreRelics(relics, weighted.meta, cfg, profile.element || weighted.elemEn || '')
  const scores = scored.scores
  const scorePill = scores.length
    ? { total: Number(scored.totalMark.toFixed(1)), cls: scored.totalCls }
    : null

  const artifacts = relics.map((r, idx) => {
    const mainProp = r.main_property || {}
    const mtype = mainProp.property_type
    const subs = (r.sub_property_list || []).map((sp) => {
      const pt = sp.property_type
      const val = String(sp.value ?? '')
      const times = Number(sp.times) || 0
      return { label: PROP[pt] || `属性${pt}`, value: val, times, good: GOOD_SUBS.has(Number(pt)) }
    })
    const mainKey = ARTI_MAIN[Number(r.pos) || 0]?.[Number(mtype)]
    return {
      name: r.name || '', level: r.level, set: r.set?.name || '', posName: r.pos_name || '',
      mainLabel: PROP[mtype] || '主属性', mainValue: mainProp.value, mainKey,
      subs,
      icon: r.icon || '',
      score: scores[idx] || null,
    }
  })

  return {
    cname, base, baseLevel, consNum, consLabel, weapon, weaponType: wtype,
    weaponAtts, passive, talents, cons, stats, sets, artifacts,
    scorePill, weightTitle: scored.title || '', elemKey: ELEMENT_KEY[profile.element] || '',
    relicTotalCls: scored.totalCls, relicTotal: scored.totalMark,
  }
}

export function buildGsProfileContent (profile, view, res = {}) {
  const base = view.base
  const uid = profile.uid || ''
  const cname = view.cname
  const splash = res.splash || ''
  const face = res.face || ''
  const qqNick = String(res.qqNickname || '')
  const elemIcon = res.elemIcon || ''
  const img = (uri, alt = '') => uri ? `<img src="${esc(uri)}" alt="${esc(alt)}">` : ''
  const hero = `<div class="hero">
      <div class="hero-bg" style="background-image:url('${esc(splash)}')"></div>
      <div class="hero-inner">
        <div class="hero-top">
          <div class="top-left">
            <div class="face-ring">${img(face, cname)}</div>
            ${qqNick ? `<div class="qq-line">${esc(qqNick)}</div>` : ''}
            <div class="uid-line">UID ${esc(uid)}</div>
          </div>
          <div class="top-right">
            <div class="name-block">
              <div class="char-name">${esc(cname)}</div>
              <div class="sub-row">
                ${elemIcon ? `<span class="elem-icon"><img src="${esc(elemIcon)}"></span>` : ''}
                <div class="char-sub"><span class="tag lv">Lv.${esc(view.baseLevel)}</span><span class="tag cons">${esc(view.consLabel)}</span><span class="tag">好感 ${esc(base.fetter)}</span></div>
              </div>
            </div>
          </div>
        </div>
        <div class="hero-mid"><div class="talents">${view.talents.map((sk) => `<div class="talent">${img(res.talentIcons?.get?.(sk.icon) || res.icons?.get?.(sk.icon) || res.iconMap?.[sk.icon], sk.level)}<b>${esc(sk.level)}</b></div>`).join('')}</div><div class="cons">${view.cons.map((c) => `<div class="cons-item${c.is_actived ? '' : ' off'}">${img(res.icons?.get?.(c.icon) || res.iconMap?.[c.icon])}</div>`).join('')}</div></div>
      </div>
    </div>`
  const statHtml = view.stats.map((s) => `<div class="stat${s.hot ? ' hot' : ''}"><div class="k">${esc(s.label)}</div><div class="v">${esc(s.num)}<small>${esc(s.unit)}</small></div></div>`).join('')
  const wicon = res.iconMap?.[view.weapon.icon] || res.icons?.get?.(view.weapon.icon) || ''
  const watts = view.weaponAtts.map((t) => `<span class="w-att">${esc(t)}</span>`).join('')
  const weaponHtml = `<div class="weapon-row">
      <div class="w-icon">${img(wicon)}<b>精${esc(view.weapon.affix_level)}</b></div>
      <div style="min-width:0;flex:1">
        <div class="w-name">${esc(view.weapon.name)}<span class="w-stars">${'★'.repeat(Math.max(0, Number(view.weapon.rarity) || 0))}</span></div>
        <div class="w-meta">Lv.${esc(view.weapon.level)} · ${esc(view.weaponType)} · 精${esc(view.weapon.affix_level)}</div>
        <div class="w-atts">${watts}</div>
      </div>
    </div>`
    + (view.passive.text ? `<div class="w-pass"><div class="w-pass-title">精${esc(view.weapon.affix_level)} · ${esc(view.passive.title || '武器特效')}</div><div class="w-pass-text">${esc(view.passive.text)}</div></div>` : '')
  const buffsHtml = view.sets.length
    ? `<div class="set-buffs"><div class="set-buffs-title">套装效果</div>${view.sets.map((sb) => `<div class="sb"><div class="sb-head"><span class="sb-name">${esc(sb.name)}</span><span class="sb-count">${sb.count}件</span></div>${sb.affixes.map((aff) => `<div class="sb-eff on"><span class="sb-pc">${esc(aff.activation)}件套</span><span>${esc(aff.effect)}</span></div>`).join('')}</div>`).join('')}</div>`
    : '<div class="set-buffs empty">暂无套装效果</div>'
  const scorePill = view.scorePill
    ? `<span class="score-pill"><b>${esc(view.scorePill.total.toFixed(1))}</b>分<span class="grade g-${esc(view.scorePill.cls)}">${esc(view.scorePill.cls)}</span></span>`
    : ''
  const artsHtml = view.artifacts.map((art) => {
    const scHtml = art.score
      ? `<div class="art-score"><b>${esc(art.score.score.toFixed(1))}</b><span class="grade g-${esc(art.score.cls)}">${esc(art.score.cls)}</span></div>`
      : ''
    return `<div class="art">
          <div class="art-top">
            <div class="art-icon">${img(res.iconMap?.[art.icon] || res.icons?.get?.(art.icon))}<b>+${esc(art.level)}</b></div>
            <div class="art-name"><div class="an">${esc(art.name)}</div><div class="aset">${esc(art.set)} · ${esc(art.posName)}</div></div>
            ${scHtml}
          </div>
          <div class="art-main"><span>${esc(art.mainLabel)}</span><b>+${esc(art.mainValue)}</b></div>
          <div class="subs">${art.subs.map((sp) => `<span class="sub${sp.good ? ' good' : ''}"><span>${esc(sp.label)} +${esc(sp.value)}</span>${sp.times > 0 ? `<em>×${sp.times}</em>` : ''}</span>`).join('')}</div>
        </div>`
  }).join('')
  const cons = `<div class="content">
      <div class="sec"><div class="sec-title"><span class="bar"></span>面板属性</div><div class="stats">${statHtml}</div></div>
      <div class="sec"><div class="sec-title"><span class="bar"></span>武器</div>${weaponHtml}</div>
      <div class="sec"><div class="sec-title"><span class="bar"></span>圣遗物${scorePill}<span class="rule-pill">评分来自喵喵插件</span></div><div class="art-grid">${artsHtml}${buffsHtml}</div></div>
      <div class="footer">Created By 小鱼 ｜ ${esc(fmtTime(profile.generatedAt))}</div>
    </div>`
  return hero + cons
}

async function localOrRemoteIcon (url) {
  if (!url) return ''
  return imageUri(url)
}

/**
 * 渲染原神角色面板 HTML 卡片（1200px PNG）。
 */
export async function renderGsProfileHtml (profile, options = {}) {
  if (!profile?.char) throw new Error('缺少原神角色面板数据')
  const view = await buildGsProfileView(profile)
  const cname = view.cname
  let splash = localUri(path.join(PROFILE_ASSETS, 'splash', `${cname}.webp`))
  if (!splash) splash = await imageUri(view.base.image || '')
  let face = ''
  if (profile.qq) {
    try { face = await imageUri(`https://q1.qlogo.cn/g?b=qq&nk=${encodeURIComponent(profile.qq)}&s=640`) } catch {}
  }
  if (!face) face = localUri(path.join(PROFILE_ASSETS, 'face', `${cname}.webp`)) || await localOrRemoteIcon(view.base.icon || '')
  const elem = view.elemKey ? localUri(path.join(PROFILE_ASSETS, 'element', `${view.elemKey}.png`)) : ''
  const urls = []
  view.talents.forEach((sk) => urls.push(sk.icon))
  view.cons.forEach((c) => urls.push(c.icon))
  urls.push(view.weapon.icon)
  view.artifacts.forEach((a) => urls.push(a.icon))
  const unique = [...new Set(urls.filter(Boolean))]
  const pairs = await Promise.all(unique.map(async (u) => [u, await imageUri(u)]))
  const iconMap = Object.fromEntries(pairs)
  const content = buildGsProfileContent(profile, view, {
    splash, face, qqNickname: profile.nickname || '', elemIcon: elem, iconMap,
  })
  let template = await fs.promises.readFile(path.join(ASSETS, 'templates', 'gs-profile.html'), 'utf8')
  const font = localUri(path.join(ASSETS, 'ZCOOLKuaiLe.ttf'))
  template = template
    .replace('__FONT__', font)
    .replace('<div class="frame">', view.elemKey ? `<div class="frame theme-${esc(view.elemKey)}">` : '<div class="frame">')
    .replace('__CONTENT__', content)
  return screenshotHtml(template, { width: 600, scale: 2, baseDir: ASSETS })
}
