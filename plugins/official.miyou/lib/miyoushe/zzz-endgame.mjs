import { buildFullCookie, MiHoYoError } from './mihoyo.mjs'
import { getZzzFp, zzzRecordHeaders, ownZzzRole } from './zzz-namecard.mjs'

export const ZZZ_ENDGAME_API = 'https://api-takumi-record.mihoyo.com/event/game_record_zzz/api/zzz/'
export const ZZZ_ENDGAME_FP_URL = 'https://public-data-api.mihoyo.com/device-fp/api/getFp'
export const ZZZ_ENDGAME_SALT = 'xV8v4Qu54lUKrEYFZkJhB8cuOh9Asafs'

export const ZZZ_ENDGAME_MODES = {
  deadly: { endpoint: 'hadal_mem_detail_v2', label: '危局强袭战', short: '危局' },
  holo: { endpoint: 'holo_boss_detail', label: '拟境湮灭战', short: '拟境' },
  tower: { endpoint: 'climbing_tower_detail', label: '拟真鏖战试炼', short: '爬塔' },
}

export const ZZZ_ENDGAME_REGIONS = { prod_gf_cn: '官服', prod_qd_cn: 'B服' }
const TOWER_KEYS = ['climbing_tower_s1', 'climbing_tower_s2', 'climbing_tower_s3', 'climbing_tower_s4']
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
  return Boolean(v)
}

/** 接受 current/prev、本期/上期、历史等写法；不认识返回 null。 */
export function normalizeZzzEndgamePeriod (value) {
  const v = String(value ?? '').trim().toLowerCase()
  if (v === '' || v === 'current' || v === '本期' || v === '当前' || v === '1') return 'current'
  if (v === 'prev' || v === 'previous' || v === 'history' || v === '上期' || v === '往期' || v === '历史' || v === '2') return 'prev'
  return null
}

export function zzzEndgameNoDataText (mode, period = 'current') {
  const label = ZZZ_ENDGAME_MODES[mode]?.label || '终局'
  if (mode === 'tower') return `还没有${label}记录`
  return `${period === 'prev' ? '上期' : '本期'}还没有${label}记录`
}

function isPlayedHolo (it) {
  if (!isObject(it)) return false
  return it.challenge_time !== null && it.challenge_time !== undefined
}

/** 是否有该玩法可展示的数据。 */
export function hasZzzEndgameData (mode, data) {
  if (!isObject(data)) return false
  if (mode === 'deadly') {
    return (Array.isArray(data.list) && data.list.length > 0) || (Array.isArray(data.hard_list) && data.hard_list.length > 0)
  }
  if (mode === 'holo') {
    if (!data.unlock || !Array.isArray(data.list) || !data.list.length) return false
    return data.list.some((it) => isPlayedHolo(it) || (Array.isArray(it?.avatar_list) && it.avatar_list.length > 0))
  }
  if (mode === 'tower') {
    return TOWER_KEYS.some((key) => {
      const obj = data[key]
      return isObject(obj) && (truthyField(obj.layer_info) || truthyField(obj.climbing_tower_layer) || truthyField(obj.medal_icon))
    })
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
 * 查询绝区零危局强袭战 / 拟境湮灭战 / 拟真鏖战试炼。
 * 只使用调用者自己的绑定 Cookie，不借用其他用户的绑定；指定 UID 仅查官服公开战绩。
 */
export async function loadZzzEndgame (ctx, binding, options = {}) {
  if (!binding?.ck) throw new MiHoYoError('还没绑定米游社账号呢，先发「~扫码绑定」绑定吧～')
  const mode = String(options.mode ?? '').trim().toLowerCase()
  const def = ZZZ_ENDGAME_MODES[mode]
  if (!def) throw new MiHoYoError('不认识的绝区零终局玩法～')
  let period = normalizeZzzEndgamePeriod(options.period ?? 'current')
  if (!period) throw new MiHoYoError(`绝区零${def.label}战绩只分本期和上期哦～`)
  if (mode === 'tower') period = 'current'

  const hasTarget = options.targetUid !== undefined && options.targetUid !== null && String(options.targetUid).trim() !== ''
  const targetUid = hasTarget ? String(options.targetUid).trim() : ''
  if (hasTarget && !DIGITS_UID.test(targetUid)) {
    throw new MiHoYoError('UID 好像写得不对哦～ 应该是 8-12 位数字～')
  }

  const scheduleType = mode === 'tower' ? null : (period === 'prev' ? 2 : 1)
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
  const query = mode === 'tower'
    ? `lang=zh-cn&uid=${encodeURIComponent(uid)}&region=${encodeURIComponent(region)}`
    : `lang=zh-cn&uid=${encodeURIComponent(uid)}&region=${encodeURIComponent(region)}&schedule_type=${scheduleType}`
  const j = await fetchObject(ctx, `${ZZZ_ENDGAME_API}${def.endpoint}?${query}`, {
    headers: zzzRecordHeaders(cookie, deviceId, fp, query),
  }, def.label)
  raiseApiError(j, def.label, hasTarget, uid)

  const data = isObject(j.data) ? j.data : {}
  if (hasTarget) nickname = String(data.nick_name || '').trim() || nickname
  if (!nickname) nickname = String(data.nick_name || '').trim() || '绝区零玩家'

  return {
    kind: 'zzz-endgame',
    mode,
    label: def.label,
    uid,
    region,
    target: hasTarget,
    nickname,
    level,
    period,
    scheduleType,
    empty: !hasZzzEndgameData(mode, data),
    data,
    generatedAt: options.generatedAt || new Date().toISOString(),
  }
}

