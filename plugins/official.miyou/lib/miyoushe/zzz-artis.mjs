// SPDX-License-Identifier: AGPL-3.0-only
// ZZZ score rules are derived from ZZZ-Plugin (AGPL-3.0) via ./zzz-profile-meta.mjs.
// Distributed as part of the official.miyoushe plugin under AGPL-3.0-only; see LICENSE-AGPL-3.0.txt.
import {
  ZZZ_PROFILE_SCORE_RULES,
  ZZZ_PROFILE_SCORE_RULE_ALIASES,
} from './zzz-profile-meta.mjs'

export const ZZZ_ELEMENT = {
  200: { name: '物理', color: '#F0D12A', icon: 'Physical' },
  201: { name: '火', color: '#FF5522', icon: 'Fire' },
  202: { name: '冰', color: '#3FE0E3', icon: 'Ice' },
  203: { name: '电', color: '#2EB6FF', icon: 'Electric' },
  204: { name: '风', color: '#A4C0F4', icon: 'Wind' },
  205: { name: '以太', color: '#FE427E', icon: 'Ether' },
  300: { name: '流明', color: '#FDB4E7', icon: 'Lumiflux' },
}

// 副属性（element_type:sub_element_type），如 201:5 = 燎源
export const ZZZ_ELEMENT_SUB = {
  '201:5': { name: '燎源', color: '#FF5522', icon: 'Fire' },
}

export const ZZZ_PROP_ICON = {
  生命值: 'IconHpMax.png',
  攻击力: 'IconAttack.png',
  防御力: 'IconDef.png',
  冲击力: 'IconBreakStun.png',
  暴击率: 'IconCrit.png',
  暴击伤害: 'IconCritDam.png',
  异常掌控: 'IconElementAbnormalPower.png',
  异常精通: 'IconElementMystery.png',
  穿透率: 'IconPenRatio.png',
  穿透值: 'IconPenValue.png',
  能量自动回复: 'IconSpRecover.png',
  物理属性伤害加成: 'IconPhysDmg.png',
  火属性伤害加成: 'IconFire.png',
  冰属性伤害加成: 'IconIce.png',
  雷属性伤害加成: 'IconThunder.png',
  电属性伤害加成: 'IconThunder.png',
  以太属性伤害加成: 'IconDungeonBuffEther.png',
  风属性伤害加成: 'IconWind.png',
}

export const ZZZ_PROFESSION = { 1: '强攻', 2: '击破', 3: '异常', 4: '支援', 5: '防护', 6: '命破', 7: '锋御' }
export const ZZZ_HOT_STATS = new Set([
  '攻击力', '暴击率', '暴击伤害', '穿透率', '火属性伤害加成', '冰属性伤害加成',
  '雷属性伤害加成', '物理属性伤害加成', '以太属性伤害加成',
])
export const ZZZ_SHORT_NAMES = {
  11102: '生命', 11103: '生命', 12102: '攻击', 12103: '攻击', 13102: '防御', 13103: '防御',
  20103: '暴击', 21103: '暴伤', 23103: '穿透率', 23203: '穿透', 12202: '冲击',
  30502: '能量', 31203: '精通', 31402: '掌控', 31503: '物理伤', 31603: '火伤',
  31703: '冰伤', 31803: '电伤', 31903: '以太伤', 32303: '风伤',
}

const BASE_VALUES = {
  11102: 3, 11103: 112, 12102: 3, 12103: 19, 13102: 4.8, 13103: 15,
  20103: 2.4, 21103: 4.8, 23203: 9, 31203: 9,
}
const BASE_KEYS = Object.keys(BASE_VALUES).map(Number)
const MAIN_STATS = {
  1: [11103],
  2: [12103],
  3: [13103],
  4: [11102, 12102, 13102, 20103, 21103, 31203],
  5: [11102, 12102, 13102, 23103, 31503, 31603, 31703, 31803, 32303, 31903],
  6: [11102, 12102, 12202, 13102, 30502, 31402],
}
const NAME_TO_ID = {
  生命值百分比: 11102, 生命值: 11103, 攻击力百分比: 12102, 攻击力: 12103,
  防御力百分比: 13102, 防御力: 13103, 冲击力: 12202, 暴击率: 20103,
  暴击伤害: 21103, 穿透率: 23103, 穿透值: 23203, 能量自动回复: 30502,
  异常精通: 31203, 异常掌控: 31402,
}
const ELEM_TO_ID = { 200: 31503, 201: 31603, 202: 31703, 203: 31803, 204: 32303, 205: 31903 }
const PCT_IDS = new Set([11102, 12102, 13102, 20103, 21103])
const RARITY_MULT = { S: 1, A: 2 / 3, B: 1 / 3 }
const WEIGHT_TABLES = {
  '主C·双爆': { 攻击力百分比: 0.75, 暴击率: 1, 暴击伤害: 1, 穿透率: 1, 穿透值: 0.25, 属性伤害加成: 1 },
  '主C·异常': { 攻击力百分比: 0.75, 穿透率: 1, 穿透值: 0.25, 异常精通: 1, 异常掌控: 1, 属性伤害加成: 1 },
  '辅助·双爆': { 攻击力百分比: 0.75, 暴击率: 1, 暴击伤害: 1, 穿透率: 0.75, 穿透值: 0.25, 能量自动回复: 1, 属性伤害加成: 1 },
  '辅助·攻击': { 攻击力百分比: 1, 暴击率: 1, 暴击伤害: 0.75, 穿透率: 0.75, 穿透值: 0.25, 能量自动回复: 1, 属性伤害加成: 1 },
  '辅助·异常': { 攻击力百分比: 0.75, 穿透率: 0.75, 穿透值: 0.25, 能量自动回复: 1, 异常精通: 1, 异常掌控: 1, 属性伤害加成: 1 },
  '冲击·双爆': { 攻击力百分比: 0.75, 冲击力: 1, 暴击率: 1, 暴击伤害: 1, 穿透率: 0.75, 穿透值: 0.25, 能量自动回复: 1, 属性伤害加成: 1 },
  '冲击·攻击': { 攻击力百分比: 1, 冲击力: 1, 暴击率: 1, 暴击伤害: 0.75, 穿透率: 0.75, 穿透值: 0.25, 能量自动回复: 1, 属性伤害加成: 1 },
  '冲击·异常': { 攻击力百分比: 0.75, 冲击力: 1, 穿透率: 0.75, 穿透值: 0.25, 能量自动回复: 1, 异常精通: 1, 异常掌控: 1, 属性伤害加成: 1 },
  '命破·双爆': { 生命值百分比: 0.5, 攻击力百分比: 0.25, 暴击率: 1, 暴击伤害: 1, 属性伤害加成: 1 },
  '锋御·双爆': { 防御力百分比: 1, 暴击率: 1, 暴击伤害: 0.75, 穿透率: 1, 穿透值: 0.3, 属性伤害加成: 1 },
}
const SCORE_RULE_ALIASES = {
  安比: '安比·德玛拉', 猫又: '猫宫又奈', 妮可: '妮可·德玛拉', 伊德海莉: '伊德海莉·墨菲',
  可琳: '可琳·威克斯', 凯撒: '凯撒·金', 比利: '比利·奇德', 雅: '星见雅',
  珂蕾妲: '珂蕾妲·贝洛伯格', 安东: '安东·伊万诺夫', 本: '本·比格', 莱卡恩: '冯·莱卡恩',
  露西: '露西亚娜·德·蒙特夫', 柏妮思: '柏妮思·怀特', 格莉丝: '格莉丝·霍华德',
  艾莲: '艾莲·乔', 悠真: '浅羽悠真', 丽娜: '亚历山德丽娜·莎芭丝缇安', 柳: '月城柳',
  简: '简·杜', 赛斯: '赛斯·洛威尔', 雨果: '雨果·维拉德', 奥菲丝: '奥菲丝·马格努森&「鬼火」',
  伊芙琳: '伊芙琳 · 舒瓦利耶', 薇薇安: '薇薇安·班希', 波可娜: '波可娜·费雷尼',
  爱丽丝: '爱丽丝·泰姆菲尔德', 柚叶: '浮波柚叶', 真斗: '狛野真斗', 卢西娅: '卢西娅·艾洛温',
  星徽·比利: '星徽·比利·奇德', 维琳娜: '维琳娜·艾嘉德', 诺姆: '诺姆·霍洛维尔',
  蕾米埃尔: '蕾米埃尔·丹', 希格莉德: '希格莉德·德拉叙尔', 克拉蕾: '克拉蕾·弗林特',
  洛克茜: '洛克茜·伊芙莉塔·普莱斯', 赛维里安: '赛维里安·洛威尔', 菲欧妮: '菲欧妮·蕾法爱菈',
  塞西莉亚: 'Partner_Name_1671',
}
const PROF_DEFAULT_RULES = {
  1: ['主C·双爆'], 2: ['冲击·双爆', '冲击·攻击', '冲击·异常'],
  3: ['主C·异常', '辅助·异常'], 4: ['辅助·双爆', '辅助·异常'],
  5: ['辅助·双爆', '辅助·异常'], 6: ['命破·双爆'], 7: ['锋御·双爆'],
}
const ELEM_NAME_TO_ID = {
  物理属性伤害加成: 31503, 火属性伤害加成: 31603, 冰属性伤害加成: 31703,
  雷属性伤害加成: 31803, 电属性伤害加成: 31803, 风属性伤害加成: 32303,
  以太属性伤害加成: 31903,
}
const SCORE_RULES_NORM = Object.fromEntries(
  Object.entries(ZZZ_PROFILE_SCORE_RULES || {}).map(([k, v]) => [k.replaceAll('「', '').replaceAll('」', ''), v]),
)
// 与自用脚本一致，别名表在运行时读取；这里以生成的静态表兜底。
const RULE_ALIASES = { ...SCORE_RULE_ALIASES, ...(ZZZ_PROFILE_SCORE_RULE_ALIASES || {}) }

export function cleanMiao (text) {
  return String(text || '').replace(/<[^>]+>/g, '')
}

export function zzzStatValue (av, name) {
  for (const p of av?.properties || []) {
    if (String(p?.property_name || '') !== name) continue
    const raw = String(p?.final || p?.base || '0').trim()
    if (raw.endsWith('%')) {
      const n = Number.parseFloat(raw.slice(0, -1))
      return Number.isFinite(n) ? n / 100 : 0
    }
    const n = Number.parseFloat(raw)
    return Number.isFinite(n) ? n : 0
  }
  return 0
}

export function zzzRuleMatch (rule, st) {
  const { ATK: atk, CRITRate: cr, CRITDMG: cd, AnomalyMastery: am, AnomalyProficiency: ap } = st
  if (rule === '主C·双爆') return atk > 2400 && cr * 2 + cd >= 2.2 && am < 150 && ap < 200
  if (rule === '主C·异常') {
    if (cr * 2 + cd >= 2 || atk < 2400) return false
    return (am >= 180 && ap >= 200) || (am >= 120 && ap >= 300) || (am >= 150 && ap >= 250)
  }
  if (rule === '辅助·双爆') return cr * 2 + cd >= 1.5 && ap < 200
  if (rule === '辅助·攻击') return cr * 2 + cd >= 1.5
  if (rule === '辅助·异常') return cr * 2 + cd < 2 && ap >= 200
  if (rule === '冲击·双爆') return cr * 2 + cd >= 1.5 && am < 150 && ap < 200
  if (rule === '冲击·攻击') return atk > 2000 && cr * 2 + cd >= 1 && am < 150 && ap < 200
  if (rule === '冲击·异常') return cr * 2 + cd < 2 && (am >= 150 || ap >= 200)
  return rule === '命破·双爆' || rule === '锋御·双爆'
}

function weightPid (nm, av) {
  if (nm === '属性伤害加成') return ELEM_TO_ID[Number(av?.element_type || 0)] || 0
  if (NAME_TO_ID[nm]) return NAME_TO_ID[nm]
  return ELEM_NAME_TO_ID[nm] || 0
}

function applyWeightMap (srcWeights, av, weights, clearZero = false) {
  for (const [nm, val] of Object.entries(srcWeights || {})) {
    const pid = weightPid(nm, av)
    if (!pid) continue
    if (!val) {
      if (clearZero) delete weights[pid]
      continue
    }
    weights[pid] = Number(val)
  }
}

export function zzzScoreSetup (av) {
  const prof = Number(av?.avatar_profession || 0)
  const rawName = String(av?.name_mi18n || '')
  const name = rawName.replaceAll('「', '').replaceAll('」', '').trim()
  let rawDefn = Object.prototype.hasOwnProperty.call(SCORE_RULES_NORM, name) ? SCORE_RULES_NORM[name] : null
  if (rawDefn === null) {
    const alias = RULE_ALIASES[name]
    if (alias !== undefined) rawDefn = SCORE_RULES_NORM[alias] ?? null
  }
  if (rawDefn === null && (name === '哲' || name === '铃')) rawDefn = {}
  const defn = rawDefn || {}
  let ruleName = '默认'
  const weights = {}

  if (rawDefn !== null && Object.keys(rawDefn).length === 0) {
    // 无评分规则的角色留空权重
  } else if (defn.weights && typeof defn.weights === 'object' && !Array.isArray(defn.weights)) {
    ruleName = '默认'
    applyWeightMap(defn.weights, av, weights)
  } else {
    let rules = Array.isArray(defn.rules) ? defn.rules : []
    if (!rules.length) rules = PROF_DEFAULT_RULES[prof] || ['主C·双爆']
    ruleName = rules[0]
    if (rules.length > 1) {
      const st = {
        ATK: zzzStatValue(av, '攻击力'),
        CRITRate: zzzStatValue(av, '暴击率'),
        CRITDMG: zzzStatValue(av, '暴击伤害'),
        AnomalyMastery: zzzStatValue(av, '异常掌控'),
        AnomalyProficiency: zzzStatValue(av, '异常精通'),
      }
      ruleName = rules.find((r) => zzzRuleMatch(r, st)) || rules[0]
    }
    applyWeightMap(WEIGHT_TABLES[ruleName] || WEIGHT_TABLES['主C·双爆'], av, weights)
    if (defn.overrides) {
      applyWeightMap(defn.overrides, av, weights, true)
      ruleName += '·改'
    }
    const st = {
      ATK: zzzStatValue(av, '攻击力'),
      CRITRate: zzzStatValue(av, '暴击率'),
      CRITDMG: zzzStatValue(av, '暴击伤害'),
      AnomalyMastery: zzzStatValue(av, '异常掌控'),
      AnomalyProficiency: zzzStatValue(av, '异常精通'),
    }
    if (name === '薇薇安' && Number(av?.rank || 0) >= 4) {
      ruleName = '高影画'
      applyWeightMap({ 暴击伤害: 0.25 }, av, weights, true)
    }
    if (name === '本' && st.CRITRate * 2 + st.CRITDMG >= 2) {
      ruleName = '你没戴安全帽！'
      applyWeightMap({
        生命值百分比: 0, 攻击力百分比: 0.75, 防御力百分比: 0.5, 冲击力: 0, 暴击率: 1,
        暴击伤害: 1, 穿透率: 1, 穿透值: 0.25, 能量自动回复: 0, 异常精通: 0, 异常掌控: 0,
        火属性伤害加成: 1,
      }, av, weights, true)
    }
    if (name === '爱丽丝' && st.CRITRate * 2 + st.CRITDMG >= 2 && st.AnomalyProficiency < 300) {
      ruleName = '直伤流'
      applyWeightMap({
        生命值百分比: 0, 攻击力百分比: 0.75, 防御力百分比: 0, 冲击力: 0, 暴击率: 1,
        暴击伤害: 1, 穿透率: 1, 穿透值: 0.25, 能量自动回复: 0, 异常精通: 0.5,
        异常掌控: 0, 物理属性伤害加成: 1,
      }, av, weights, true)
    }
  }

  const base = {}
  for (const p of av?.properties || []) {
    const nm = String(p?.property_name || '')
    const raw = String(p?.base || '0').replace('%', '').trim()
    const n = Number(raw)
    if (raw !== '' && Number.isFinite(n)) base[nm] = n
  }
  for (const [small, big, nm] of [[11103, 11102, '生命值'], [12103, 12102, '攻击力'], [13103, 13102, '防御力']]) {
    if (weights[big] && base[nm]) {
      weights[small] = Math.round((BASE_VALUES[small] * 100 / (BASE_VALUES[big] * base[nm]) * weights[big]) * 100) / 100
    }
  }
  return { ruleName, weights }
}

export function zzzEnhanceCount (pid, base) {
  const bv = BASE_VALUES[pid]
  if (!bv) return 0
  const raw = Number(String(base ?? '0').replace('%', ''))
  if (!Number.isFinite(raw)) return 0
  return Math.max(0, Math.trunc(raw / bv - 1))
}

export function zzzDiscGrade (score) {
  if (score <= 12) return 'C'
  if (score < 20) return 'B'
  if (score < 28) return 'A'
  if (score < 32) return 'S'
  if (score < 36) return 'SS'
  if (score < 40) return 'SSS'
  if (score < 48) return 'ACE'
  return 'MAX'
}

export function zzzOverallGrade (score) {
  if (score < 80) return 'C'
  if (score < 120) return 'B'
  if (score < 160) return 'A'
  if (score < 180) return 'S'
  if (score < 200) return 'SS'
  if (score < 220) return 'SSS'
  if (score < 280) return 'ACE'
  return 'MAX'
}

export function zzzEquipScore (e, weights) {
  const partition = Number(e?.equipment_type || 0)
  if (!MAIN_STATS[partition]) return { score: 0, valid: 0 }
  const mainid = Number((e?.main_properties || [{}])[0]?.property_id || 0)
  const levelMult = 0.25 + Number(e?.level || 0) * 0.05
  const rarityMult = RARITY_MULT[String(e?.rarity || 'S').toUpperCase()] ?? 1
  let actual = 0
  let valid = 0
  for (const sp of e?.properties || []) {
    const pid = Number(sp?.property_id || 0)
    const wt = weights[pid] || 0
    if (!wt) continue
    valid++
    const cnt = zzzEnhanceCount(pid, sp?.base)
    actual += wt * (cnt + 1)
  }
  const subs = BASE_KEYS.filter((k) => k !== mainid && (weights[k] || 0) > 0)
  subs.sort((a, b) => (weights[b] || 0) - (weights[a] || 0))
  const top = subs.slice(0, 4)
  const maxCount = top.length ? (weights[top[0]] || 0) * 6 + top.slice(1).reduce((s, k) => s + (weights[k] || 0), 0) : 0
  if (!maxCount) return { score: 0, valid }
  let score
  if (partition <= 3) {
    const minScore = 12 * levelMult * rarityMult
    score = actual === 0 ? minScore : Math.max(actual / maxCount * levelMult * rarityMult * 55, minScore)
  } else {
    const cands = MAIN_STATS[partition].filter((k) => (weights[k] || 0) > 0)
    let best = null
    for (const k of cands) if (best === null || (weights[k] || 0) > (weights[best] || 0)) best = k
    const mainScore = best === null ? 12 : 12 * (weights[mainid] || 0) / (weights[best] || 0)
    score = (mainScore + actual / maxCount * 43) * levelMult * rarityMult
  }
  return { score, valid }
}

export { BASE_VALUES, PCT_IDS }
