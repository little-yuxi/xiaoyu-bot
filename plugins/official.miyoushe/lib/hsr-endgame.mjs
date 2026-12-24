import { buildFullCookie, MiHoYoError } from './mihoyo.mjs'
import { getHsrFp, hsrRecordHeaders, ownHsrRole } from './hsr-namecard.mjs'

export const HSR_ENDGAME_API = 'https://api-takumi-record.mihoyo.com/game_record/app/hkrpg/api/'
export const HSR_ENDGAME_FP_URL = 'https://public-data-api.mihoyo.com/device-fp/api/getFp'
export const HSR_ENDGAME_SALT = 'xV8v4Qu54lUKrEYFZkJhB8cuOh9Asafs'

const CAPTCHA_CODES = new Set([1034, 10035])
const INVALID_CODES = new Set([-100, 10001, 10103])
const PRIVATE_CODES = new Set([10102, -501000])
const DIGITS_UID = /^\d{9}$/

export const HSR_ENDGAME_MODES = {
  chaos: {
    label: '混沌回忆',
    endpoint: 'challenge',
    schedule: { current: '1', prev: '2' },
  },
  story: {
    label: '虚构叙事',
    endpoint: 'challenge_story',
    schedule: { current: 'Current', prev: 'Last' },
  },
  boss: {
    label: '末日幻影',
    endpoint: 'challenge_boss',
    schedule: { current: 'Current', prev: 'Last' },
  },
  peak: {
    label: '异相仲裁',
    endpoint: 'challenge_peak',
    schedule: { current: 'CurrentBest', prev: 'History' },
  },
}

function isObject (v) {
  return Boolean(v) && typeof v === 'object' && !Array.isArray(v)
}

function modeSpec (mode) {
  const spec = HSR_ENDGAME_MODES[mode]
  if (!spec) throw new MiHoYoError('不认识的崩铁终局玩法，只支持混沌回忆、虚构叙事、末日幻影和异相仲裁～')
  return spec
}

/** 接受 current/prev、本期/上期等写法；不认识的写法返回 null。 */
export function normalizeHsrEndgamePeriod (value) {
  const v = String(value ?? '').trim().toLowerCase()
  if (v === '' || v === 'current' || v === '本期' || v === '当前' || v === '1') return 'current'
  if (v === 'prev' || v === 'previous' || v === 'history' || v === '上期' || v === '历史' || v === '2') return 'prev'
  return null
}

export function hsrEndgameNoDataText (mode, period) {
  const spec = HSR_ENDGAME_MODES[mode] || { label: '终局' }
  const who = period === 'prev' ? '上期' : '本期'
  return `${who}还没有${spec.label}的记录，先去挑战一下吧～`
}

function hasNodeRecord (node) {
  return isObject(node) && ((Array.isArray(node.avatars) && node.avatars.length > 0) || Number(node.challenge_time) > 0)
}

function peakRecordHasData (record) {
  if (!isObject(record)) return false
  if (record.has_challenge_record) return true
  if (record.boss_record?.has_challenge_record) return true
  const mobs = Array.isArray(record.mob_records) ? record.mob_records : []
  return mobs.some((m) => isObject(m) && (
    Number(m.round_num) > 0
    || Number(m.star_num) > 0
    || (Array.isArray(m.avatars) && m.avatars.length > 0)
  ))
}

/** 数据是否真的包含该玩法的当/上期记录。 */
export function hasHsrEndgameData (mode, period, data) {
  if (!isObject(data)) return false
  if (mode === 'peak') {
    const records = Array.isArray(data.challenge_peak_records) ? data.challenge_peak_records : []
    if (!records.length) return false
    if (period === 'prev' && records.length < 2) return false
    return peakRecordHasData(records[period === 'prev' ? 1 : 0])
  }
  if (data.has_data === false) return false
  const floors = Array.isArray(data.all_floor_detail) ? data.all_floor_detail : []
  return floors.some((floor) => isObject(floor) && [1, 2, 3].some((i) => hasNodeRecord(floor[`node_${i}`])))
}

async function fetchJson (ctx, url, init, label) {
  let res
  try {
    res = await ctx.fetch(url, init)
  } catch {
    throw new MiHoYoError(`米游社${label}接口没连上，稍后再试试～`)
  }
  let j
  try {
    j = await res.json()
  } catch {
    throw new MiHoYoError(`米游社${label}接口返回的数据看不懂，稍后再试试～`)
  }
  if (!isObject(j)) throw new MiHoYoError(`米游社${label}接口返回的数据看不懂，稍后再试试～`)
  return j
}

async function queryMode (ctx, cookie, deviceId, fp, uid, region, spec, period, label) {
  const schedule = spec.schedule[period]
  const query = `role_id=${encodeURIComponent(uid)}&schedule_type=${schedule}&server=${encodeURIComponent(region)}`
  return fetchJson(ctx, `${HSR_ENDGAME_API}${spec.endpoint}?${query}`, {
    headers: hsrRecordHeaders(cookie, deviceId, fp, query),
  }, label)
}

function raiseOwnApiError (j, label) {
  const ret = Number(j.retcode)
  const msg = String(j.message || '')
  if (CAPTCHA_CODES.has(ret)) {
    throw new MiHoYoError(`米游社${label}接口要人机验证了（1034），稍后再试试～`)
  }
  if (INVALID_CODES.has(ret)) {
    throw new MiHoYoError('米游社登录态过期了，私聊小鱼重新绑定一次 Cookie 吧～')
  }
  if (ret === 5003) {
    throw new MiHoYoError(`米游社那边说账号异常，暂时查不到${label}，等一会儿再试试～`)
  }
  if (PRIVATE_CODES.has(ret) || /未公开/.test(msg)) {
    throw new MiHoYoError(`米游社${label}数据没有公开，或者还没有绑定角色～`)
  }
  throw new MiHoYoError(`${label}没查成（${j.retcode ?? '未知'}${msg ? `：${msg}` : ''}）`)
}

/**
 * 读取当前绑定账号的崩铁混沌回忆 / 虚构叙事 / 末日幻影 / 异相仲裁战绩。
 * 只使用调用者自己的绑定 Cookie，不查询或借用其他用户的绑定。
 */
export async function loadHsrEndgame (ctx, binding, options = {}) {
  if (!binding?.ck) throw new MiHoYoError('还没绑定米游社账号呢，先发「~扫码绑定」绑定吧～')
  const mode = String(options.mode || 'chaos')
  const spec = modeSpec(mode)
  const label = spec.label
  const period = normalizeHsrEndgamePeriod(options.period ?? 'current')
  if (!period) throw new MiHoYoError('崩铁终局战绩只分本期和上期哦，可以发：本期 / 上期')

  const target = options.targetUid !== undefined && options.targetUid !== null && String(options.targetUid).trim() !== ''
  const targetUid = target ? String(options.targetUid).trim() : ''
  if (target && !DIGITS_UID.test(targetUid)) throw new MiHoYoError('UID 好像写得不对哦～ 应该是 9 位数字～')

  let uid
  let region
  let nickname
  let level
  let cookie
  let deviceId
  let j

  if (target) {
    uid = targetUid
    nickname = '开拓者'
    level = null
    ;({ cookie, deviceId } = await buildFullCookie(ctx, binding))
    const fp = await getHsrFp(ctx, cookie, deviceId)
    const regions = ['prod_gf_cn', 'prod_qd_cn']
    let lastRet = null
    let lastMsg = ''
    let captcha = false
    let invalid = false
    let priv = false
    for (const tryRegion of regions) {
      const result = await queryMode(ctx, cookie, deviceId, fp, uid, tryRegion, spec, period, label)
      const ret = Number(result.retcode)
      const msg = String(result.message || '')
      if (ret === 0) {
        if (!isObject(result.data)) throw new MiHoYoError(`米游社${label}接口返回的数据看不懂，稍后再试试～`)
        j = result
        region = tryRegion
        nickname = String(result.data?.role?.nickname || '开拓者')
        level = result.data?.role?.level ?? null
        break
      }
      lastRet = ret
      lastMsg = msg
      if (CAPTCHA_CODES.has(ret)) {
        captcha = true
        break
      }
      if (INVALID_CODES.has(ret)) {
        invalid = true
        continue
      }
      if (PRIVATE_CODES.has(ret) || msg.includes('未公开')) {
        priv = true
        continue
      }
    }
    if (!j) {
      if (captcha) throw new MiHoYoError(`米游社${label}接口要人机验证了（1034），稍后再试试～`)
      if (priv || invalid) {
        throw new MiHoYoError(`没查到 UID ${uid} 的公开${label}战绩哦～ 可能 UID 写错了、区服不对，或者对方没有公开战绩～`)
      }
      throw new MiHoYoError(`没查到 UID ${uid} 的公开${label}战绩哦～ 可能 UID 写错了、区服不对，或者没有这个角色～`)
    }
  } else {
    const own = await ownHsrRole(ctx, binding)
    uid = own.uid
    region = own.region
    nickname = own.nickname
    level = own.level
    cookie = own.cookie
    deviceId = own.deviceId
    const fp = await getHsrFp(ctx, cookie, deviceId)
    j = await queryMode(ctx, cookie, deviceId, fp, uid, region, spec, period, label)
    if (Number(j.retcode) !== 0) raiseOwnApiError(j, label)
    if (!isObject(j.data)) throw new MiHoYoError(`米游社${label}接口返回的数据看不懂，稍后再试试～`)
  }

  if (!hasHsrEndgameData(mode, period, j.data)) {
    throw new MiHoYoError(hsrEndgameNoDataText(mode, period))
  }

  return {
    kind: 'hsr-endgame',
    mode,
    uid,
    region,
    target,
    nickname,
    level,
    period,
    data: j.data,
    generatedAt: options.generatedAt || new Date().toISOString(),
  }
}
