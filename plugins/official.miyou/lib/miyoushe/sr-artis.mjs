// 崩铁遗器评分与面板展示辅助（沿用喵喵插件的 ArtisMark 规则，MIT）
import { usefulAttr } from './miao-sr/artifact/artis-mark.mjs'
import { SR_PROFILE_META } from './sr-profile-meta.mjs'
import { SR_WEAPON_META } from './sr-weapon-meta.mjs'

export { SR_PROFILE_META, SR_WEAPON_META }

export const SR_ELEMENT_INFO = {
  ice: { cn: '冰', theme: 'ice', icon: 'elm-ice.webp', accent: '#4ba6d8' },
  fire: { cn: '火', theme: 'fire', icon: 'elem-fire.webp', accent: '#e06345' },
  wind: { cn: '风', theme: 'wind', icon: 'elem-wind.webp', accent: '#27b3a2' },
  lightning: { cn: '雷', theme: 'lightning', icon: 'elem-elec.webp', accent: '#8b64e0' },
  physical: { cn: '物理', theme: 'physical', icon: 'elem-phy.webp', accent: '#9aa3b2' },
  quantum: { cn: '量子', theme: 'quantum', icon: 'elem-auantum.webp', accent: '#5f58d8' },
  imaginary: { cn: '虚数', theme: 'imaginary', icon: 'elem-imaginary.webp', accent: '#d3ad4d' },
}
export const SR_ELEMENT_ALIAS = { elec: 'lightning', thunder: 'lightning', phy: 'physical' }
export const SR_POS_NAME = { 1: '头部', 2: '手部', 3: '躯干', 4: '脚部', 5: '位面球', 6: '连结绳' }
export const SR_STAT_ORDER = [
  [1, '生命值'], [2, '攻击力'], [3, '防御力'], [4, '速度'], [5, '暴击率'],
  [6, '暴击伤害'], [7, '治疗量加成'], [9, '能量恢复效率'], [10, '效果命中'],
  [11, '效果抵抗'], [58, '击破特攻'], [12, '物理属性伤害提高'], [14, '火属性伤害提高'],
  [16, '冰属性伤害提高'], [18, '雷属性伤害提高'], [20, '风属性伤害提高'],
  [22, '量子属性伤害提高'], [24, '虚数属性伤害提高'], [71, '欢愉度'],
]
export const SR_MAIN_MAP = {
  1: { 27: 'hpPlus' },
  2: { 29: 'atkPlus' },
  3: { 32: 'hp', 33: 'atk', 34: 'def', 52: 'cpct', 53: 'cdmg', 55: 'heal', 56: 'effPct' },
  4: { 32: 'hp', 33: 'atk', 34: 'def', 51: 'speed' },
  5: {
    32: 'hp', 33: 'atk', 34: 'def', 12: 'dmg', 14: 'dmg', 16: 'dmg', 18: 'dmg',
    20: 'dmg', 22: 'dmg', 24: 'dmg',
  },
  6: { 32: 'hp', 33: 'atk', 34: 'def', 54: 'recharge', 58: 'stance', 59: 'stance' },
}
export const SR_SUB_MAP = {
  27: 'hpPlus', 29: 'atkPlus', 31: 'defPlus', 32: 'hp', 33: 'atk', 34: 'def',
  51: 'speed', 52: 'cpct', 53: 'cdmg', 54: 'recharge', 55: 'heal', 56: 'effPct',
  57: 'effDef', 58: 'stance', 59: 'stance',
}
export const SR_ATTR_VALUE = {
  atk: 4.32, atkPlus: 127 / 6, def: 5.4, defPlus: 127 / 6,
  hp: 4.32, hpPlus: 254 / 6, speed: 2.6, cpct: 3.24, cdmg: 6.48,
  recharge: 3.11, dmg: 6.22, heal: 5.53, stance: 6.48,
  effPct: 4.32, effDef: 4.32,
}
export const SR_ATTR_BASE = { hpPlus: 'hp', atkPlus: 'atk', defPlus: 'def' }
export const SR_SUB_ATTR = [
  'atk', 'atkPlus', 'def', 'defPlus', 'hp', 'hpPlus', 'speed',
  'cpct', 'cdmg', 'effPct', 'effDef', 'stance',
]
const MAIN_ATTR = {
  3: ['atk', 'def', 'hp', 'cpct', 'cdmg', 'heal', 'effPct'],
  4: ['atk', 'def', 'hp', 'speed'],
  5: ['atk', 'def', 'hp', 'dmg'],
  6: ['atk', 'def', 'hp', 'recharge', 'stance'],
}
const MARK_CLASSES = [['D', 7], ['C', 14], ['B', 21], ['A', 28], ['S', 35], ['SS', 42], ['SSS', 49], ['ACE', 56], ['MAX', 70]]
const GENERIC_WEIGHTS = { atk: 75, cpct: 100, cdmg: 100, dmg: 100, speed: 100 }

export function srAttrNum (raw) {
  const text = String(raw ?? '0').trim()
  const num = Number(text.endsWith('%') ? text.slice(0, -1) : text)
  return Number.isFinite(num) ? num : 0
}

export function normalizeSrElement (raw) {
  const key = String(raw ?? '').toLowerCase()
  const mapped = SR_ELEMENT_ALIAS[key] || key
  return SR_ELEMENT_INFO[mapped] ? mapped : 'lightning'
}

export function getSrProfileMeta (cname) {
  return SR_PROFILE_META[cname] || { weapon: '', baseAttr: { hp: 14000, atk: 230, def: 700 }, artShift: 0, artPosY: 80 }
}

export function getSrWeights (cname) {
  return usefulAttr[cname] || GENERIC_WEIGHTS
}

export function getSrWeaponMeta (wtype, wname) {
  if (!wtype || !wname) return {}
  return SR_WEAPON_META[`${wtype}|${wname}`] || {}
}

export function cleanMiao (text) {
  return String(text ?? '').replace(/<nobr>|<\/nobr>|<span>|<\/span>|<br\s*\/?>|<[^>]+>/g, '')
}

export function getSrWeaponSkill (wmeta, wrank) {
  const skill = wmeta?.skill || {}
  const tables = skill.tables || {}
  let text = String(skill.desc || '')
  text = text.replace(/\$(\d+)\[i\]/g, (_m, n) => {
    const arr = tables[String(n)] || []
    return arr.length >= wrank ? String(arr[wrank - 1]) : ''
  })
  return { title: String(skill.name || ''), text: cleanMiao(text) }
}

export function getMarkClass (mark) {
  for (const [name, limit] of MARK_CLASSES) if (mark < limit) return name
  return 'MAX'
}

export function getMaxSrAttr (attrs, candidates, maxLen = 1, ban = '') {
  const arr = []
  candidates.forEach((a, i) => {
    if (a === ban || !attrs[a]) return
    arr.push([a, attrs[a].fixWeight, i])
  })
  arr.sort((x, y) => (y[1] - x[1]) || (y[2] - x[2]))
  return arr.slice(0, maxLen).map((x) => x[0])
}

export function scoreSrRelics (relics, meta, cfg, _elemRaw = '') {
  const weights = cfg?.attrWeight || {}
  if (!Object.keys(weights).length || !Array.isArray(relics) || !relics.length) {
    return { scores: [], totalMark: 0, totalCls: 'D', weights }
  }
  const baseAttr = meta?.baseAttr || { hp: 14000, atk: 230, def: 700 }
  const attrs = {}
  for (const [key, av] of Object.entries(SR_ATTR_VALUE)) {
    const bs = SR_ATTR_BASE[key] || ''
    const w = weights[key] || (bs ? weights[bs] : 0) || 0
    if (!w) continue
    if (bs) {
      const plus = bs === 'atk' ? 520 : 0
      const mark = w / SR_ATTR_VALUE[bs] / ((baseAttr[bs] || 0) + plus) * 100
      const fw = w * av / SR_ATTR_VALUE[bs] / ((baseAttr[bs] || 0) + plus) * 100
      attrs[key] = { weight: w, mark, fixWeight: fw }
    } else {
      attrs[key] = { weight: w, mark: w / av, fixWeight: w }
    }
  }
  const posMax = {}
  for (let pos = 1; pos <= 6; pos++) {
    let total = 0
    let mMark = 0
    let mAttr = ''
    if (pos === 1) {
      mAttr = 'hpPlus'
    } else if (pos === 2) {
      mAttr = 'atkPlus'
    } else {
      const cand = getMaxSrAttr(attrs, MAIN_ATTR[pos])
      if (cand.length) {
        mAttr = cand[0]
        mMark = attrs[cand[0]].fixWeight
        total += mMark * 2
      } else {
        mAttr = MAIN_ATTR[pos][0]
      }
    }
    const subs = getMaxSrAttr(attrs, SR_SUB_ATTR, 4, mAttr)
    subs.forEach((a, idx) => {
      total += attrs[a].fixWeight * (idx === 0 ? 6 : 1)
    })
    posMax[pos] = total
    posMax['m' + pos] = mMark
  }
  const scores = relics.map((r) => {
    const pos = Number(r?.pos) || 0
    const main = r?.main_property || {}
    const key = SR_MAIN_MAP[pos]?.[main.property_type]
    if (!key) return { score: 0, cls: 'D' }
    const mainVal = srAttrNum(main.value)
    let pMax = posMax[pos] || 0
    let fixPct = 1
    let ret = 0
    if (pos >= 3) {
      if (key !== 'recharge') {
        const mMax = posMax['m' + pos] || 0
        if (mMax > 0) fixPct = Math.max(0, Math.min(1, (attrs[key]?.weight || 0) / mMax))
      }
      ret += (attrs[key]?.mark || 0) * mainVal / 4
      let mm = (attrs[key]?.fixWeight || 0) * 2
      getMaxSrAttr(attrs, SR_SUB_ATTR, 4, key).forEach((a, idx) => {
        mm += attrs[a].fixWeight * (idx === 0 ? 6 : 1)
      })
      pMax = Math.max(pMax, mm)
    }
    for (const sp of r?.properties || []) {
      const k = SR_SUB_MAP[sp?.property_type]
      if (!k || !attrs[k]) continue
      ret += attrs[k].mark * srAttrNum(sp.value)
    }
    const mark = pMax > 0 ? Math.min(ret * (1 + fixPct) / 2 / pMax * 66, 70) : 0
    return { score: mark, cls: getMarkClass(mark) }
  })
  const total = scores.reduce((a, x) => a + x.score, 0)
  return { scores, totalMark: total, totalCls: getMarkClass(total / 6), weights }
}
