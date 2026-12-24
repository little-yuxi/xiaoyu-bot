import { buildFullCookie, MiHoYoError } from './mihoyo.mjs'
import { getZzzFp, zzzRecordHeaders, ownZzzRole } from './zzz-namecard.mjs'

export const ZZZ_ABYSS_API = 'https://api-takumi-record.mihoyo.com/event/game_record_zzz/api/zzz/'
export const ZZZ_ABYSS_ENDPOINT = 'hadal_info_v2'
export const ZZZ_ABYSS_FP_URL = 'https://public-data-api.mihoyo.com/device-fp/api/getFp'
export const ZZZ_ABYSS_SALT = 'xV8v4Qu54lUKrEYFZkJhB8cuOh9Asafs'

export const ZZZ_ABYSS_LAYERS = [
  { key: 'fitfh_layer_detail', label: '第五防线' },
  { key: 'fourth_layer_detail', label: '第四防线' },
  { key: 'third_layer_detail', label: '第三防线' },
  { key: 'second_layer_detail', label: '第二防线' },
  { key: 'first_layer_detail', label: '第一防线' },
]

const CAPTCHA_CODES = new Set([1034, 10035])
const INVALID_CODES = new Set([-100, 10001, 10103])
const PRIVATE_CODES = new Set([10102, -501000])
const NO_ROLE_CODE = 10110
const DIGITS_UID = /^\d{8,12}$/

function isObject (v) {
  return Boolean(v) && typeof v === 'object' && !Array.isArray(v)
}

function layerRooms (h, key) {
  const layer = isObject(h?.[key]) ? h[key] : null
  const rooms = Array.isArray(layer?.layer_challenge_info_list) ? layer.layer_challenge_info_list : []
  return { layer, rooms: rooms.filter(isObject) }
}

/** 接受 current/prev、本期/上期、历史等写法；不认识返回 null。 */
export function normalizeZzzAbyssPeriod (value) {
  const v = String(value ?? '').trim().toLowerCase()
  if (v === '' || v === 'current' || v === '本期' || v === '当前' || v === '1') return 'current'
  if (v === 'prev' || v === 'previous' || v === 'history' || v === '上期' || v === '往期' || v === '历史' || v === '2') return 'prev'
  return null
}

export function zzzAbyssNoDataText (period) {
  return `${period === 'prev' ? '上期' : '本期'}还没有式舆防卫战记录`
}

/** 是否有该期式舆防卫战总览或任一层房间明细。 */
export function hasZzzAbyssData (data) {
  if (!isObject(data)) return false
  const h = isObject(data.hadal_info_v2) ? data.hadal_info_v2 : null
  if (!h) return false
  if (Object.keys(isObject(h.brief) ? h.brief : {}).length > 0) return true
  return ZZZ_ABYSS_LAYERS.some((def) => layerRooms(h, def.key).rooms.length > 0)
}

async function fetchObject (ctx, url, init) {
  let res
  try {
    res = await ctx.fetch(url, init)
  } catch {
    throw new MiHoYoError('米游社绝区零深渊接口没连上，稍后再试试～')
  }
  let j
  try {
    j = await res.json()
  } catch {
    throw new MiHoYoError('米游社绝区零深渊接口返回的数据看不懂，稍后再试试～')
  }
  if (!isObject(j)) throw new MiHoYoError('米游社绝区零深渊接口返回的数据看不懂，稍后再试试～')
  return j
}

async function queryHadal (ctx, cookie, deviceId, fp, uid, region, scheduleType) {
  const query = `lang=zh-cn&role_id=${encodeURIComponent(uid)}&server=${encodeURIComponent(region)}&schedule_type=${scheduleType}`
  return fetchObject(ctx, `${ZZZ_ABYSS_API}${ZZZ_ABYSS_ENDPOINT}?${query}`, {
    headers: zzzRecordHeaders(cookie, deviceId, fp, query),
  })
}

function raiseApiError (j, target, uid) {
  const ret = Number(j.retcode)
  const msg = String(j.message || '')
  if (ret === 0) return
  if (CAPTCHA_CODES.has(ret) || /验证码/.test(msg)) {
    throw new MiHoYoError('米游社绝区零深渊接口要人机验证了（1034），稍后再试试～')
  }
  if (INVALID_CODES.has(ret)) {
    throw new MiHoYoError('米游社登录态过期了，私聊小鱼重新绑定一次 Cookie 吧～')
  }
  if (ret === NO_ROLE_CODE) {
    if (target) {
      throw new MiHoYoError(`没查到 UID ${uid} 的绝区零式舆防卫战记录哦～ 可能 UID 写错了、对方没公开战绩，或者还没绑定绝区零角色～`)
    }
    throw new MiHoYoError('米游社没有返回你的绝区零角色数据，可能还没绑定绝区零角色哦～')
  }
  if (PRIVATE_CODES.has(ret) || msg.includes('未公开')) {
    if (target) {
      throw new MiHoYoError(`UID ${uid} 的绝区零式舆防卫战战绩没有公开哦～ 让对方在米游社把战绩设为公开后再查吧～`)
    }
    throw new MiHoYoError('米游社绝区零式舆防卫战战绩没有公开，检查一下米游社里的公开设置吧～')
  }
  throw new MiHoYoError(`米游社绝区零深渊接口报错了（${msg || ret}），稍后再试试～`)
}

/**
 * 查询绝区零式舆防卫战（深渊）当前/上期战绩。
 * 只使用调用者自己的绑定 Cookie，不借用其他用户的绑定；指定 UID 仅查官服公开战绩。
 */
export async function loadZzzAbyss (ctx, binding, options = {}) {
  if (!binding?.ck) throw new MiHoYoError('还没绑定米游社账号呢，先发「~扫码绑定」绑定吧～')
  const period = normalizeZzzAbyssPeriod(options.period ?? 'current')
  if (!period) throw new MiHoYoError('绝区零深渊战绩只分本期和上期哦，可以发：~绝区零深渊 [上期] [UID]')

  const hasTarget = options.targetUid !== undefined && options.targetUid !== null && String(options.targetUid).trim() !== ''
  const targetUid = hasTarget ? String(options.targetUid).trim() : ''
  if (hasTarget && !DIGITS_UID.test(targetUid)) {
    throw new MiHoYoError('UID 好像写得不对哦～ 应该是 8-12 位数字～')
  }

  const scheduleType = period === 'prev' ? 2 : 1
  let uid
  let region
  let nickname
  let level
  let cookie
  let deviceId

  if (hasTarget) {
    uid = targetUid
    region = 'prod_gf_cn'
    nickname = '绝区零绳匠'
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
  const j = await queryHadal(ctx, cookie, deviceId, fp, uid, region, scheduleType)
  raiseApiError(j, hasTarget, uid)

  const data = isObject(j.data) ? j.data : {}
  const ver = String(data.hadal_ver || '').trim().toLowerCase()
  if (ver && !ver.startsWith('v2')) {
    throw new MiHoYoError('这期式舆防卫战数据还没更新成新版，过一会儿再试试～')
  }
  if (hasTarget) nickname = String(data.nick_name || '').trim() || nickname

  return {
    kind: 'zzz-abyss',
    uid,
    region,
    target: hasTarget,
    nickname,
    level,
    period,
    scheduleType,
    data,
    generatedAt: options.generatedAt || new Date().toISOString(),
  }
}
