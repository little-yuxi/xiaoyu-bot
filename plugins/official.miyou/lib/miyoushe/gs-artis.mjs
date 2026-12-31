// 原神圣遗物评分（移植自 miao-plugin 的 ArtisMark / ArtisMarkCfg，MIT）
// 角色专属 artis.js 与 artis-mark.js 在 build-gs-profile-assets.py 中复制到 lib/miao-gs/。
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { GS_CHARACTER_META } from './gs-character-meta.mjs'
import { GS_WEAPON_PASSIVE } from './gs-weapon-passive.mjs'

const HERE = path.dirname(fileURLToPath(import.meta.url))
const MIAO_ROOT = path.join(HERE, 'miao-gs')

export const WEAPON_TYPE_DIR = {
  长柄武器: 'polearm', 单手剑: 'sword', 双手剑: 'claymore', 弓: 'bow', 法器: 'catalyst',
}

export const ELEMENT_CN = {
  Pyro: '火', Hydro: '水', Anemo: '风', Electro: '雷', Dendro: '草', Cryo: '冰', Geo: '岩',
}
export const ELEMENT_KEY = {
  Pyro: 'pyro', Hydro: 'hydro', Anemo: 'anemo', Electro: 'electro', Dendro: 'dendro', Cryo: 'cryo', Geo: 'geo',
}
export const PROP = {
  2: '生命值', 3: '生命值', 4: '攻击力', 5: '攻击力', 6: '攻击力',
  7: '防御力', 8: '防御力', 9: '防御力', 20: '暴击率', 22: '暴击伤害', 23: '元素充能效率', 28: '元素精通',
  40: '火元素伤害加成', 41: '雷元素伤害加成', 42: '水元素伤害加成', 43: '草元素伤害加成',
  44: '风元素伤害加成', 45: '冰元素伤害加成', 46: '岩元素伤害加成', 47: '物理伤害加成',
}
export const STAT_ORDER = [
  [2000, '生命值'], [2001, '攻击力'], [2002, '防御力'], [28, '元素精通'],
  [20, '暴击率'], [22, '暴击伤害'], [23, '元素充能效率'], [41, '雷元素伤害加成'],
]
export const ELEMENT_STATS = { 40: '火', 41: '雷', 42: '水', 43: '草', 44: '风', 45: '冰', 46: '岩' }
export const GOOD_SUBS = new Set([20, 22, 23, 28, 6, 3])
export const CHARACTER_ALIASES = { 雷神: '雷电将军', 影: '雷电将军' }

const ATTR_VALUE = {
  atk: 3.885 * 1.5, atkPlus: 3.885 * 5, def: 3.885 * 1.875, defPlus: 3.885 * 6,
  hp: 3.885 * 1.5, hpPlus: 3.885 * 1.875 * 41, cpct: 3.885, cdmg: 3.885 * 2,
  mastery: 3.885 * 6, recharge: 3.885 / 0.6, dmg: 3.885 * 1.5,
  phy: 3.885 * 1.875, heal: 3.885 / 1.3,
}
const ATTR_BASE = { hpPlus: 'hp', atkPlus: 'atk', defPlus: 'def' }
const SUB_ATTR = ['atk', 'atkPlus', 'def', 'defPlus', 'hp', 'hpPlus', 'mastery', 'recharge', 'cpct', 'cdmg']
const MAIN_ATTR = {
  3: ['atk', 'def', 'hp', 'mastery', 'recharge'],
  4: ['atk', 'def', 'hp', 'mastery', 'dmg', 'phy'],
  5: ['atk', 'def', 'hp', 'mastery', 'heal', 'cpct', 'cdmg'],
}
export const ARTI_MAIN = {
  1: { 2: 'hpPlus' },
  2: { 5: 'atkPlus' },
  3: { 3: 'hp', 6: 'atk', 9: 'def', 23: 'recharge', 28: 'mastery' },
  4: { 3: 'hp', 6: 'atk', 9: 'def', 28: 'mastery', 30: 'phy', 40: 'pyro', 41: 'electro',
    42: 'hydro', 43: 'dendro', 44: 'anemo', 45: 'geo', 46: 'cryo' },
  5: { 3: 'hp', 6: 'atk', 9: 'def', 20: 'cpct', 22: 'cdmg', 26: 'heal', 28: 'mastery' },
}
const SUB_MAP = { 6: 'atk', 5: 'atkPlus', 3: 'hp', 2: 'hpPlus', 9: 'def', 8: 'defPlus', 20: 'cpct', 22: 'cdmg', 23: 'recharge', 28: 'mastery' }
const MARK_CLASSES = [['D', 7], ['C', 14], ['B', 21], ['A', 28], ['S', 35], ['SS', 42], ['SSS', 49], ['ACE', 56], ['MAX', 70]]
const WEAPON_CFG = {
  磐岩结绿: { attr: 'hp', abbr: '绿剑', max: 30, min: 15 },
  猎人之径: { attr: 'mastery' },
  薙草之稻光: { attr: 'recharge', abbr: '薙刀' },
  护摩之杖: { attr: 'hp', abbr: '护摩', max: 18, min: 10 },
}
const SET_ALIAS = { 冰套: '冰风迷途的勇士' }

export function attrNum (raw) {
  const s = String(raw ?? '0').trim()
  if (s.endsWith('%')) {
    const n = Number(s.slice(0, -1))
    return Number.isFinite(n) ? n : 0
  }
  const n = Number(s)
  return Number.isFinite(n) ? n : 0
}

export function statValue (props, ptype) {
  for (const p of props || []) {
    if (Number(p?.property_type) === Number(ptype)) return String(p?.final ?? p?.value ?? '')
  }
  return ''
}

export function getMarkClass (mark) {
  for (const [name, limit] of MARK_CLASSES) if (mark < limit) return name
  return 'MAX'
}

function getMaxAttr (attrs, candidates, maxLen = 1, ban = '') {
  const arr = []
  candidates.forEach((a, i) => {
    if (a === ban || !attrs[a]) return
    arr.push([a, attrs[a].fixWeight, i])
  })
  arr.sort((x, y) => (y[1] - x[1]) || (y[2] - x[2]))
  return arr.slice(0, maxLen).map((x) => x[0])
}

export function getCharacterMeta (name) {
  return GS_CHARACTER_META[name] || { abbr: name, baseAttr: { hp: 14000, atk: 230, def: 700 } }
}

export function getWeaponPassive (name, typeName, refine) {
  const key = `${WEAPON_TYPE_DIR[typeName] || ''}|${name}`
  const w = GS_WEAPON_PASSIVE[key]
  if (!w) return { title: '', text: '' }
  const idx = Math.max(0, Math.min(4, Number(refine || 1) - 1))
  const text = String(w.text || '').replace(/\$\[(\d+)\]/g, (_, n) => {
    const arr = w.datas?.[String(n)] || []
    return arr[idx] ?? ''
  })
  return { title: w.title || '', text }
}

let usefulAttrPromise = null
async function usefulAttr () {
  if (!usefulAttrPromise) {
    usefulAttrPromise = import(pathToFileURL(path.join(MIAO_ROOT, 'artifact', 'artis-mark.js')).href)
      .then((m) => m.usefulAttr || {}).catch(() => ({}))
  }
  return usefulAttrPromise
}

/**
 * 按自用版流程计算角色圣遗物权重（会执行角色 artis.js）。
 * @returns {{title:string, attrWeight:Object}}
 */
export async function computeGsArtisWeights ({ name, abbr, elem, attr, weapon, setCounts, mainKeys, cons }) {
  const all = await usefulAttr()
  const wn = weapon?.name || ''
  const setAlias = SET_ALIAS
  const artis = {
    is (arg, pos) {
      if (pos !== undefined) {
        const wanted = String(arg).split(',')
        const list = String(pos).split(',').map(Number)
        return list.every((p) => wanted.includes(mainKeys?.[p - 1] || ''))
      }
      const s = String(arg)
      const m = s.match(/^(.+?)(\d)$/)
      if (!m) return false
      const count = Number(m[2])
      const key = m[1]
      const full = setAlias[key] || key
      return Object.entries(setCounts || {}).some(([sn, c]) => c >= count && (sn.includes(key) || sn === full))
    },
  }
  const rule = (title, attrWeight) => ({ title, attrWeight })
  function makeDef (baseWeight, title = []) {
    const weight = { ...(baseWeight || all[name] || {}) }
    const check = (key, max = 75, maxPlus = 75, isWeapon = true) => {
      const original = weight[key] || 0
      if (original < max) {
        const plus = isWeapon ? maxPlus * (1 + (weapon?.affix || 1) / 5) / 2 : maxPlus
        weight[key] = Math.min(Math.round(original + plus), max)
        return true
      }
      return false
    }
    const weaponCheck = (key, maxAffixAttr = 20, minAffixAttr = 10, max = 100) => {
      const original = weight[key] || 0
      if (original === max) return false
      const plus = minAffixAttr + (maxAffixAttr - minAffixAttr) * ((weapon?.affix || 1) - 1) / 4
      weight[key] = Math.min(Math.round(original + plus), max)
      return true
    }
    const wn = weapon?.name || ''
    if (weight.atk > 0 && WEAPON_CFG[wn]) {
      const wCfg = WEAPON_CFG[wn]
      if (weaponCheck(wCfg.attr, wCfg.max || 20, wCfg.min || 10)) title.push(wCfg.abbr || wn)
    }
    const maxWeight = Math.max(weight.atk || 0, weight.hp || 0, weight.def || 0, weight.mastery || 0)
    if (artis.is('绝缘4') && check('recharge', maxWeight, 75, false)) title.push('绝缘4')
    if (/^西风(长枪|大剑|剑|猎弓|秘典)$/.test(wn) && weight.cpct < 100) {
      weight.cpct = 100
      title.push('西风')
    }
    title = title.length > 0 ? title.join('|') : '通用'
    return { title: `${abbr || name}-${title}`, attrWeight: weight }
  }
  const def = (attrWeight, title = []) => makeDef(attrWeight, title)
  const charPath = path.join(MIAO_ROOT, 'character', String(name), 'artis.js')
  if (fs.existsSync(charPath)) {
    try {
      const mod = await import(pathToFileURL(charPath).href)
      if (typeof mod.default === 'function') {
        const out = mod.default({ attr, elem: elem || '', artis, rule, def, weapon: weapon || {}, cons })
        if (out) return out
      }
    } catch {}
  }
  const defaultWeight = { atk: 75, cpct: 100, cdmg: 100, dmg: 100, phy: 100 }
  return def(all[name] || defaultWeight)
}

export function computeProfileWeights (data) {
  const item = data.char || {}
  const base = item.base || {}
  const weapon = item.weapon || {}
  const relics = item.relics || []
  const props = item.selected_properties || []
  const meta = getCharacterMeta(base.name || '')
  const elemName = ELEMENT_CN[base.element] || ''
  const elemPt = { 雷: 41, 火: 40, 水: 42, 草: 43, 风: 44, 冰: 45, 岩: 46 }[elemName]
  const attr = {
    hp: attrNum(statValue(props, 2000)),
    atk: attrNum(statValue(props, 2001)),
    def: attrNum(statValue(props, 2002)),
    mastery: attrNum(statValue(props, 28)),
    cpct: attrNum(statValue(props, 20)),
    cdmg: attrNum(statValue(props, 22)),
    recharge: attrNum(statValue(props, 23)),
    phy: attrNum(statValue(props, 47)),
  }
  if (elemPt) attr.dmg = attrNum(statValue(props, elemPt))
  const setCounts = {}
  for (const r of relics) {
    const sn = r?.set?.name || ''
    setCounts[sn] = (setCounts[sn] || 0) + 1
  }
  const mainKeys = relics.map((r) => ARTI_MAIN[Number(r?.pos) || 0]?.[Number(r?.main_property?.property_type)])
  return {
    meta,
    metaIn: { ...meta, elem: base.element === 'Anemo' ? '风' : (elemName || '') },
    call: computeGsArtisWeights({
      name: base.name || '',
      abbr: meta.abbr || base.name || '',
      elem: elemName,
      attr,
      weapon: { name: weapon.name || '', affix: Number(weapon.affix_level) || 1 },
      setCounts,
      mainKeys,
      cons: Number(base.actived_constellation_num) || 0,
    }),
    mainKeys,
    elemEn: base.element || '',
  }
}

export function scoreRelics (relics, meta, cfg, elemEn) {
  const weights = cfg?.attrWeight || {}
  if (!Object.keys(weights).length || !relics?.length) return { scores: [], totalMark: 0, totalCls: 'D', title: '' }
  const baseAttr = meta?.baseAttr || { hp: 14000, atk: 230, def: 700 }
  const attrs = {}
  for (const [key, av] of Object.entries(ATTR_VALUE)) {
    const bs = ATTR_BASE[key] || ''
    const w = weights[key] || (bs ? weights[bs] : 0) || 0
    if (!w) continue
    if (bs) {
      const plus = bs === 'atk' ? 520 : 0
      const denom = ATTR_VALUE[bs] * ((baseAttr[bs] || 0) + plus)
      attrs[key] = {
        weight: w,
        mark: w / ATTR_VALUE[bs] / ((baseAttr[bs] || 0) + plus) * 100,
        fixWeight: w * av / ATTR_VALUE[bs] / ((baseAttr[bs] || 0) + plus) * 100,
      }
    } else {
      attrs[key] = { weight: w, mark: w / av, fixWeight: w }
    }
  }
  const posMax = {}
  for (let idx = 1; idx <= 5; idx++) {
    let total = 0
    let mMark = 0
    let mAttr
    if (idx === 1) mAttr = 'hpPlus'
    else if (idx === 2) mAttr = 'atkPlus'
    else {
      const cand = getMaxAttr(attrs, MAIN_ATTR[idx])
      if (cand.length) {
        mAttr = cand[0]
        mMark = attrs[mAttr].fixWeight
        total += mMark * 2
      } else mAttr = MAIN_ATTR[idx][0]
    }
    const sAttr = getMaxAttr(attrs, SUB_ATTR, 4, mAttr)
    sAttr.forEach((a, aIdx) => { total += attrs[a].fixWeight * (aIdx === 0 ? 6 : 1) })
    posMax[idx] = total
    posMax['m' + idx] = mMark
  }
  const elemKey = ELEMENT_KEY[elemEn] || ''
  const scores = []
  for (const r of relics) {
    const pos = Number(r?.pos || 0)
    const main = r?.main_property || {}
    const mtype = Number(main.property_type)
    const key = ARTI_MAIN[pos]?.[mtype]
    if (!key) { scores.push({ score: 0, cls: 'D' }); continue }
    const mainVal = attrNum(main.value)
    const mainKey = pos === 4 && Object.values(ELEMENT_KEY).includes(key) && (key === elemKey || String(elemEn).toLowerCase() === 'multi')
      ? 'dmg' : key
    let pMax = posMax[pos] || 0
    let fixPct = 1
    let ret = 0
    if (pos >= 3) {
      if (key !== 'recharge') {
        const mMax = posMax['m' + pos] || 0
        if (mMax > 0) fixPct = Math.max(0, Math.min(1, (attrs[mainKey]?.weight || 0) / mMax))
        if (['atk', 'hp', 'def'].includes(mainKey) && (attrs[mainKey]?.weight || 0) >= 75) fixPct = 1
      }
      ret += (attrs[mainKey]?.mark || 0) * mainVal / 4
      let mm = (attrs[mainKey]?.fixWeight || 0) * 2
      getMaxAttr(attrs, SUB_ATTR, 4, mainKey).forEach((a, aIdx) => { mm += attrs[a].fixWeight * (aIdx === 0 ? 6 : 1) })
      pMax = Math.max(pMax, mm)
    }
    for (const sp of r.sub_property_list || []) {
      const k = SUB_MAP[Number(sp?.property_type)]
      if (!k || !attrs[k]) continue
      ret += attrs[k].mark * attrNum(sp.value)
    }
    const mark = pMax > 0 ? Math.min(ret * (1 + fixPct) / 2 / pMax * 66, 70) : 0
    scores.push({ score: mark, cls: getMarkClass(mark) })
  }
  const total = scores.reduce((s, x) => s + x.score, 0)
  return { scores, totalMark: total, totalCls: getMarkClass(total / 5), title: cfg?.title || '' }
}
