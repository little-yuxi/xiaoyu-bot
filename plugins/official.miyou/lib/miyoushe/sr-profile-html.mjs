import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { pluginAssetRoot } from '../../../../src/asset-roots.mjs'
import { screenshotHtml } from './html-shot.mjs'
import { esc, imageUri } from './namecard-html.mjs'
import {
  SR_ATTR_BASE, SR_ELEMENT_INFO, SR_POS_NAME, SR_PROFILE_META, SR_STAT_ORDER, SR_SUB_MAP,
  cleanMiao, getSrProfileMeta, getSrWeights, getSrWeaponMeta, getSrWeaponSkill,
  normalizeSrElement, scoreSrRelics,
} from './sr-artis.mjs'
import { SR_ARTIFACT_PIECE_SET, SR_ARTIFACT_SETS } from './sr-artifact-meta.mjs'

const HERE = path.dirname(fileURLToPath(import.meta.url))
const ASSETS = pluginAssetRoot('official.miyoushe', path.join(HERE, '..', '..', 'assets', 'miyoushe'))
const PROFILE_ASSETS = path.join(ASSETS, 'hsr-profile')
const MAIN_SKILL_KINDS = new Set(['普攻', '战技', '终结技', '天赋', '秘技'])
const HOT_STATS = new Set(['暴击率', '暴击伤害', '速度', '能量恢复效率', '击破特攻'])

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

function iconLookup (res, url) {
  return res.iconMap?.[url] || res.icons?.get?.(url) || ''
}

/**
 * 组装与原神面板同构的崩铁角色面板纯数据（不发网络请求，便于测试）。
 */
export function buildSrProfileView (profile) {
  if (!profile?.avatar) throw new Error('缺少崩铁角色面板数据')
  const avatar = profile.avatar
  const data = profile.data || {}
  const meta = profile.meta || getSrProfileMeta(profile.name)
  const cname = String(avatar.name || profile.name || '')
  const elemKey = normalizeSrElement(avatar.element || profile.element)
  const elem = SR_ELEMENT_INFO[elemKey]
  const propInfo = data.property_info || {}
  const propName = (pt, fallback = '') => propInfo[String(pt)]?.name || fallback || `属性${pt}`
  const consNum = Number(avatar.rank) || 0
  const pathName = String(meta.weapon || '')
  const servant = avatar.servant_detail || {}
  const servantName = String(servant.servant_name || '')
  const tags = [{ cls: 'lv', text: `Lv.${avatar.level ?? ''}` }, { cls: 'cons', text: `星魂 ${consNum}` }]
  if (pathName) tags.push({ cls: '', text: pathName })
  if (servantName) tags.push({ cls: '', text: `忆灵 ${servantName}` })

  const mainSkills = (avatar.skills || [])
    .filter((sk) => sk?.is_activated && MAIN_SKILL_KINDS.has(sk?.remake))
    .slice(0, 5)
  const servantSkills = (servant.servant_skills || []).filter((sk) => sk?.is_activated).slice(0, 2)
  const talents = [...mainSkills, ...servantSkills].map((sk) => ({
    level: sk.level,
    icon: String(sk.item_url || sk.icon || ''),
    remake: String(sk.remake || ''),
  }))
  const cons = (avatar.ranks || []).slice(0, 6).map((r) => ({
    icon: String(r.icon || ''),
    is_unlocked: !!r.is_unlocked,
    name: String(r.name || ''),
  }))

  const props = avatar.properties || []
  const stats = []
  for (const [pt, fallback] of SR_STAT_ORDER) {
    const p = props.find((x) => Number(x?.property_type) === Number(pt))
    if (!p) continue
    const val = String(p.final ?? '0')
    if (['0', '0.0%', '0%', '0.0', ''].includes(val)) continue
    const label = propName(pt, fallback)
    const isPct = val.endsWith('%')
    stats.push({
      label,
      num: isPct ? val.slice(0, -1) : val,
      unit: isPct ? '%' : '',
      hot: HOT_STATS.has(label) || label.includes('伤害提高'),
    })
  }

  const weaponRaw = avatar.equip || {}
  const wname = String(weaponRaw.name || '')
  const wtype = String(meta.weapon || '')
  const wmeta = getSrWeaponMeta(wtype, wname)
  const wrank = Number(weaponRaw.rank) || 1
  let weapon = null
  if (wname) {
    const skill = getSrWeaponSkill(wmeta, wrank)
    weapon = {
      name: wname,
      rarity: Number(weaponRaw.rarity) || 0,
      level: weaponRaw.level,
      rank: wrank,
      type: String(wmeta.type || wtype || '光锥'),
      icon: String(weaponRaw.icon || ''),
      passive: { title: skill.title || '光锥技能', text: skill.text },
    }
  }

  const relics = [...(avatar.relics || []), ...(avatar.ornaments || [])]
  const weights = getSrWeights(cname)
  const cfg = { title: '通用', attrWeight: weights }
  const scored = scoreSrRelics(relics, meta, cfg, elemKey)
  const goodKeys = new Set(Object.entries(weights).filter(([, v]) => v).map(([k]) => k))
  const setCounts = {}
  for (const r of relics) {
    const sn = SR_ARTIFACT_PIECE_SET[r?.name] || ''
    if (sn) setCounts[sn] = (setCounts[sn] || 0) + 1
  }
  const artifacts = relics.map((r, idx) => {
    const pos = Number(r?.pos) || 0
    const main = r?.main_property || {}
    const subs = (r?.properties || []).map((sp) => {
      const pt = sp?.property_type
      const key = SR_SUB_MAP[pt] || ''
      const isGood = goodKeys.has(key) || (SR_ATTR_BASE[key] ? goodKeys.has(SR_ATTR_BASE[key]) : false)
      return {
        label: propName(pt),
        value: String(sp?.value ?? ''),
        times: Number(sp?.times) || 0,
        good: !!isGood,
      }
    })
    const sc = scored.scores[idx] || null
    return {
      name: String(r?.name || ''),
      level: r?.level,
      pos,
      posName: SR_POS_NAME[pos] || '',
      set: SR_ARTIFACT_PIECE_SET[r?.name] || '',
      icon: String(r?.icon || ''),
      mainLabel: propName(main.property_type),
      mainValue: String(main.value ?? ''),
      subs,
      score: sc ? { score: sc.score, cls: sc.cls } : null,
    }
  })
  const sets = []
  for (const [sn, cnt] of Object.entries(setCounts)) {
    if (cnt < 2) continue
    const affixes = []
    for (const [need, eff] of Object.entries(SR_ARTIFACT_SETS[sn] || {})) {
      const needNum = Number(need)
      if (!Number.isFinite(needNum) || cnt < needNum) continue
      affixes.push({ need: needNum, effect: cleanMiao(eff) })
    }
    if (affixes.length) sets.push({ name: sn, count: cnt, affixes })
  }
  const scorePill = scored.scores.length
    ? { total: Number(scored.totalMark.toFixed(1)), cls: scored.totalCls }
    : null

  return {
    cname,
    elemKey,
    elem,
    tags,
    talents,
    cons,
    stats,
    weapon,
    artifacts,
    sets,
    scorePill,
    weights,
    artShift: Number.isFinite(Number(meta.artShift)) ? Number(meta.artShift) : 0,
    artPosY: Number.isFinite(Number(meta.artPosY)) ? Number(meta.artPosY) : 80,
  }
}

export function buildSrProfileContent (profile, view, res = {}) {
  const avatar = profile.avatar || {}
  const uid = profile.uid || ''
  const img = (uri, alt = '') => uri ? `<img src="${esc(uri)}" alt="${esc(alt)}">` : ''
  const icon = (url) => iconLookup(res, url)
  const qqLine = res.qqNickname ? `<div class="qq-line">${esc(res.qqNickname)}</div>` : ''
  const elemHtml = res.elemIcon
    ? `<span class="elem-icon"><img src="${esc(res.elemIcon)}"></span>`
    : ''
  const tagsHtml = view.tags.map((t) => `<span class="tag${t.cls ? ' ' + t.cls : ''}">${esc(t.text)}</span>`).join('')
  const talentsHtml = view.talents
    .filter((sk) => icon(sk.icon))
    .map((sk) => `<div class="talent">${img(icon(sk.icon), sk.remake)}<b>${esc(sk.level)}</b></div>`)
    .join('')
  const consHtml = view.cons
    .filter((c) => c.icon && icon(c.icon))
    .map((c) => `<div class="cons-item${c.is_unlocked ? '' : ' off'}">${img(icon(c.icon), c.name)}</div>`)
    .join('')
  const statHtml = view.stats
    .map((s) => `<div class="stat${s.hot ? ' hot' : ''}"><div class="k">${esc(s.label)}</div><div class="v">${esc(s.num)}<small>${esc(s.unit)}</small></div></div>`)
    .join('')
  let weaponHtml = '<div class="set-buffs empty">暂无装备光锥</div>'
  if (view.weapon) {
    const w = view.weapon
    const wicon = icon(w.icon)
    weaponHtml = `<div class="weapon-row">
      <div class="w-icon">${img(wicon, w.name)}<b>叠影${esc(w.rank)}</b></div>
      <div style="min-width:0;flex:1">
        <div class="w-name">${esc(w.name)}<span class="w-stars">${'★'.repeat(Math.max(0, w.rarity))}</span></div>
        <div class="w-meta">Lv.${esc(w.level)} · ${esc(w.type)} · 叠影 ${esc(w.rank)}</div>
      </div>
    </div>`
    if (w.passive.text) {
      weaponHtml += `<div class="w-pass"><div class="w-pass-title">叠影${esc(w.rank)} · ${esc(w.passive.title)}</div><div class="w-pass-text">${esc(w.passive.text)}</div></div>`
    }
  }
  const scorePill = view.scorePill
    ? `<span class="score-pill"><b>${esc(view.scorePill.total.toFixed(1))}</b>分<span class="grade g-${esc(view.scorePill.cls)}">${esc(view.scorePill.cls)}</span></span>`
    : ''
  const artsHtml = view.artifacts.map((art) => {
    const scHtml = art.score
      ? `<div class="art-score"><b>${esc(art.score.score.toFixed(1))}</b><span class="grade g-${esc(art.score.cls)}">${esc(art.score.cls)}</span></div>`
      : ''
    const subsHtml = art.subs.map((sp) => `<span class="sub${sp.good ? ' good' : ''}"><span>${esc(sp.label)} +${esc(sp.value)}</span>${sp.times > 0 ? `<em>×${sp.times}</em>` : ''}</span>`).join('')
    return `<div class="art">
          <div class="art-top">
            <div class="art-icon">${img(icon(art.icon), art.name)}<b>+${esc(art.level)}</b></div>
            <div class="art-name"><div class="an">${esc(art.name)}</div><div class="aset">${esc(art.set)} · ${esc(art.posName)}</div></div>
            ${scHtml}
          </div>
          <div class="art-main"><span>${esc(art.mainLabel)}</span><b>+${esc(art.mainValue)}</b></div>
          <div class="subs">${subsHtml}</div>
        </div>`
  }).join('')
  const buffsRows = view.sets.map((sn) => `<div class="sb"><div class="sb-head"><span class="sb-name">${esc(sn.name)}</span><span class="sb-count">${sn.count}件</span></div>${sn.affixes.map((aff) => `<div class="sb-eff on"><span class="sb-pc">${aff.need}件套</span><span>${esc(aff.effect)}</span></div>`).join('')}</div>`).join('')
  const buffsHtml = buffsRows ? `<div class="set-buffs hsr-set"><div class="set-buffs-title">套装效果</div>${buffsRows}</div>` : ''
  const splash = res.splash || ''
  const face = res.face || ''
  const heroStyle = `background-image:url('${esc(splash)}');background-position:calc(50% + ${view.artShift}px) ${view.artPosY}%`
  const content = `<div class="hero">
      <div class="hero-blur" style="${heroStyle}"></div>
      <div class="hero-bg" style="${heroStyle}"></div>
      <div class="hero-inner">
        <div class="hero-top">
          <div class="top-left">
            <div class="face-ring">${img(face, view.cname)}</div>
            ${qqLine}
            <div class="uid-line">UID ${esc(uid)}</div>
          </div>
          <div class="top-right">
            <div class="name-block">
              <div class="char-name">${esc(view.cname)}</div>
              <div class="sub-row">${elemHtml}<div class="char-sub">${tagsHtml}</div></div>
            </div>
          </div>
        </div>
        <div class="hero-mid"><div class="talents">${talentsHtml}</div><div class="cons">${consHtml}</div></div>
      </div>
    </div>
    <div class="content">
      <div class="sec"><div class="sec-title"><span class="bar"></span>面板属性</div><div class="stats">${statHtml}</div></div>
      <div class="sec"><div class="sec-title"><span class="bar"></span>光锥</div>${weaponHtml}</div>
      <div class="sec"><div class="sec-title"><span class="bar"></span>遗器${scorePill}<span class="rule-pill">评分来自喵喵插件</span></div><div class="art-grid">${artsHtml}</div>${buffsHtml}</div>
      <div class="footer">Created By 小鱼 ｜ ${esc(fmtTime(profile.generatedAt))}</div>
    </div>`
  return content
}

/**
 * 渲染崩铁角色面板 HTML 卡片（1200px PNG）。
 */
export async function renderSrProfileHtml (profile, options = {}) {
  if (!profile?.avatar) throw new Error('缺少崩铁角色面板数据')
  const view = buildSrProfileView(profile)
  const avatar = profile.avatar
  const cname = view.cname
  let splash = localUri(path.join(PROFILE_ASSETS, 'splash', `${cname}.webp`))
  if (!splash) splash = await imageUri(avatar.image || avatar.preview || avatar.icon || '')
  let face = ''
  if (profile.qq) {
    try {
      face = await imageUri(`https://q1.qlogo.cn/g?b=qq&nk=${encodeURIComponent(profile.qq)}&s=640`)
    } catch {}
  }
  if (!face) face = localUri(path.join(PROFILE_ASSETS, 'face', `${cname}.webp`)) || await imageUri(avatar.icon || '')
  const elemIcon = localUri(path.join(PROFILE_ASSETS, 'element', view.elem.icon))
  const iconUrls = []
  view.talents.forEach((sk) => iconUrls.push(sk.icon))
  view.cons.forEach((c) => iconUrls.push(c.icon))
  if (view.weapon) iconUrls.push(view.weapon.icon)
  view.artifacts.forEach((a) => iconUrls.push(a.icon))
  const unique = [...new Set(iconUrls.filter(Boolean))]
  const iconMap = { ...(options.iconMap || {}) }
  await Promise.all(unique.map(async (u) => {
    if (!iconMap[u]) iconMap[u] = await imageUri(u)
  }))
  const content = buildSrProfileContent(profile, view, {
    splash, face, qqNickname: profile.nickname || '', elemIcon, iconMap,
  })
  let template = await fs.promises.readFile(path.join(ASSETS, 'templates', 'hsr-profile.html'), 'utf8')
  const font = localUri(path.join(ASSETS, 'ZCOOLKuaiLe.ttf'))
  template = template
    .replace('__FONT__', font)
    .replace('<div class="frame hsr">', `<div class="frame hsr theme-${esc(view.elem.theme)}">`)
    .replace('__CONTENT__', content)
  return screenshotHtml(template, { width: 600, scale: 2, baseDir: ASSETS })
}

export { SR_PROFILE_META, getSrWeights, getSrWeaponMeta, getSrWeaponSkill, cleanMiao }
