import { buildFullCookie, MiHoYoError } from './mihoyo.mjs'
import { getZzzFp, zzzRecordHeaders, ownZzzRole } from './zzz-namecard.mjs'
import { normalizeZzzEndgamePeriod } from './zzz-endgame.mjs'

export const ZZZ_MORE_API = 'https://api-takumi-record.mihoyo.com/event/game_record_zzz/api/zzz/'
export const ZZZ_MORE_FP_URL = 'https://public-data-api.mihoyo.com/device-fp/api/getFp'
export const ZZZ_MORE_SALT = 'xV8v4Qu54lUKrEYFZkJhB8cuOh9Asafs'

export const ZZZ_MORE_MODES = {
  front: { label: '临界推演', short: '临界推演', paths: ['void_front_battle_period_detail'], periodic: true },
  front2: { label: '启幕编演', short: '启幕编演', paths: ['void_front_battle_period_detail_v2'], periodic: true },
  nursery: { label: '枯萎苗圃', short: '枯萎苗圃', paths: ['abyss_abstract', 'abyss_detail'], periodic: false },
  lost: { label: '迷失之地', short: '迷失之地', paths: ['abysss2_abstract'], periodic: false },
  maze: { label: '迷宫诡域', short: '迷宫诡域', paths: ['zenkov_abstract_info', 'zenkov_detail'], periodic: false },
}

export const ZZZ_MORE_REGIONS = { prod_gf_cn: '官服', prod_qd_cn: 'B服' }
const CAPTCHA_CODES = new Set([1034, 10035])
const INVALID_CODES = new Set([-100, 10001, 10103])
const PRIVATE_CODES = new Set([10102, -501000])
const NO_ROLE_CODE = 10110
const DIGITS_UID = /^\d{8,12}$/

function isObject (v) {
  return Boolean(v) && typeof v === 'object' && !Array.isArray(v)
}

function truthyField (v) {
  if (isObject(v)) return Object.keys(v).length > 0
  if (Array.isArray(v)) return v.length > 0
  return Boolean(v)
}

/** 接受 current/prev、本期/上期、历史等写法；不认识返回 null。 */
export function normalizeZzzMorePeriod (value) {
  return normalizeZzzEndgamePeriod(value)
}

export function zzzMoreNoDataText (mode) {
  const label = ZZZ_MORE_MODES[mode]?.label || '终局'
  if (mode === 'maze') return `本赛季还没有${label}记录`
  return `本期还没有${label}记录`
}

function frontDetail (data) {
  return isObject(data?.void_front_battle_detail) ? data.void_front_battle_detail : {}
}

/** 是否有该玩法可展示的数据（与自用脚本 _is_empty 口径一致）。 */
export function hasZzzMoreData (mode, data, detail = {}) {
  if (!isObject(data)) return false
  if (mode === 'front') {
    const d = frontDetail(data)
    if (!isObject(d) || !Object.keys(d).length) return false
    const brief = isObject(d.void_front_battle_abstract_info_brief) ? d.void_front_battle_abstract_info_brief : {}
    const boss = isObject(d.boss_challenge_record) ? d.boss_challenge_record : {}
    const stages = Array.isArray(d.main_challenge_record_list) ? d.main_challenge_record_list : []
    return truthyField(brief.total_score) || truthyField(boss) || stages.length > 0
  }
  if (mode === 'front2') {
    return truthyField(data.has_detail_record) && Array.isArray(data.record_list) && data.record_list.length > 0
  }
  if (mode === 'nursery' || mode === 'lost') {
    return truthyField(data.abyss_level)
  }
  if (mode === 'maze') {
    const records = Array.isArray(detail?.record_list) ? detail.record_list : []
    return truthyField(data.season_unlock) || truthyField(data.season_data) || (Array.isArray(data.map_list) && data.map_list.length > 0) || records.length > 0
  }
  return false
}

async function fetchObject (ctx, url, init, label) {
  let res
  try {
    res = await ctx.fetch(url, init)
  } catch {
    throw new MiHoYoError(`米游社绝区零${label}接口没连上，稍后再试试～`)
  }
  let j
  try {
    j = await res.json()
  } catch {
    throw new MiHoYoError(`米游社绝区零${label}接口返回的数据看不懂，稍后再试试～`)
  }
  if (!isObject(j)) throw new MiHoYoError(`米游社绝区零${label}接口返回的数据看不懂，稍后再试试～`)
  return j
}

function raiseApiError (j, label, target, uid) {
  const ret = Number(j.retcode)
  const msg = String(j.message || '')
  if (ret === 0) return
  if (CAPTCHA_CODES.has(ret) || /验证码/.test(msg)) {
    throw new MiHoYoError(`米游社绝区零${label}接口要人机验证了（1034），稍后再试试～`)
  }
  if (INVALID_CODES.has(ret)) {
    throw new MiHoYoError('米游社登录态过期了，私聊小鱼重新绑定一次 Cookie 吧～')
  }
  if (ret === NO_ROLE_CODE) {
    if (target) {
      throw new MiHoYoError(`没查到 UID ${uid} 的绝区零${label}记录哦～ 可能 UID 写错了、对方没公开战绩，或者还没绑定绝区零角色～`)
    }
    throw new MiHoYoError('米游社没有返回你的绝区零角色数据，可能还没绑定绝区零角色哦～')
  }
  if (PRIVATE_CODES.has(ret) || msg.includes('未公开')) {
    if (target) {
      throw new MiHoYoError(`UID ${uid} 的绝区零${label}战绩没有公开哦～ 让对方在米游社把战绩设为公开后再查吧～`)
    }
    throw new MiHoYoError(`米游社绝区零${label}战绩没有公开，检查一下米游社里的公开设置吧～`)
  }
  throw new MiHoYoError(`米游社绝区零${label}接口返回异常（${msg || ret}），稍后再试试～`)
}

/**
 * 查询绝区零临界推演 / 启幕编演 / 枯萎苗圃 / 迷失之地 / 迷宫诡域。
 * 只使用调用者自己的绑定 Cookie，不借用其他用户的绑定；指定 UID 仅查官服公开战绩。
 */
export async function loadZzzMore (ctx, binding, options = {}) {
  if (!binding?.ck) throw new MiHoYoError('还没绑定米游社账号呢，先发「~扫码绑定」绑定吧～')
  const mode = String(options.mode ?? '').trim().toLowerCase()
  const def = ZZZ_MORE_MODES[mode]
  if (!def) throw new MiHoYoError('不认识的绝区零终局玩法～')
  let period = normalizeZzzMorePeriod(options.period ?? 'current')
  if (!period) throw new MiHoYoError(`绝区零${def.label}战绩只分本期和上期哦～`)
  if (!def.periodic) period = 'current'

  const hasTarget = options.targetUid !== undefined && options.targetUid !== null && String(options.targetUid).trim() !== ''
  const targetUid = hasTarget ? String(options.targetUid).trim() : ''
  if (hasTarget && !DIGITS_UID.test(targetUid)) {
    throw new MiHoYoError('UID 好像写得不对哦～ 应该是 8-12 位数字～')
  }

  const scheduleType = def.periodic ? (period === 'prev' ? 2 : 1) : null
  let uid
  let region
  let nickname
  let level
  let cookie
  let deviceId

  if (hasTarget) {
    uid = targetUid
    region = 'prod_gf_cn'
    nickname = ''
    level = null
    ;({ cookie, deviceId } = await buildFullCookie(ctx, binding))
  } else {
    const own = await ownZzzRole(ctx, binding)
    uid = own.uid
    region = own.region
    nickname = own.nickname
    level = own.level
    cookie = own.cookie
    deviceId = own.deviceId
  }

  const fp = await getZzzFp(ctx, cookie, deviceId)
  const getData = async (path, query, label = def.label) => {
    const j = await fetchObject(ctx, `${ZZZ_MORE_API}${path}?${query}`, {
      headers: zzzRecordHeaders(cookie, deviceId, fp, query),
    }, label)
    raiseApiError(j, label, hasTarget, uid)
    return isObject(j.data) ? j.data : {}
  }
  const baseQuery = `lang=zh-cn&uid=${encodeURIComponent(uid)}&region=${encodeURIComponent(region)}`
  const periodicQuery = `${baseQuery}&schedule_type=${scheduleType}`

  let data
  let detail = {}
  if (mode === 'front') {
    data = await getData(def.paths[0], periodicQuery)
  } else if (mode === 'front2') {
    data = await getData(def.paths[0], periodicQuery)
  } else if (mode === 'nursery') {
    const roleQuery = `lang=zh-cn&role_id=${encodeURIComponent(uid)}&server=${encodeURIComponent(region)}`
    data = await getData('abyss_abstract', roleQuery)
    detail = await getData('abyss_detail', `${roleQuery}&type=3`)
  } else if (mode === 'lost') {
    data = await getData('abysss2_abstract', baseQuery)
  } else {
    data = await getData('zenkov_abstract_info', baseQuery)
    detail = await getData('zenkov_detail', baseQuery)
  }

  if (hasTarget) nickname = String(data.nick_name || detail.nick_name || '').trim() || nickname
  if (!nickname) nickname = String(data.nick_name || detail.nick_name || '').trim() || '绝区零玩家'

  return {
    kind: 'zzz-more',
    mode,
    label: def.label,
    uid,
    region,
    target: hasTarget,
    nickname,
    level,
    period,
    scheduleType,
    empty: !hasZzzMoreData(mode, data, detail),
    data,
    detail,
    generatedAt: options.generatedAt || new Date().toISOString(),
  }
}
