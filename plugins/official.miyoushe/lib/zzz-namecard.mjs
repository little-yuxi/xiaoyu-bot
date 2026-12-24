import crypto from 'node:crypto'
import { buildFullCookie, genDs, signRoleList, MiHoYoError } from './mihoyo.mjs'

export const ZZZ_NAMECARD_API = 'https://api-takumi-record.mihoyo.com/event/game_record_zzz/api/zzz/'
export const ZZZ_NAMECARD_FP_URL = 'https://public-data-api.mihoyo.com/device-fp/api/getFp'
export const ZZZ_NAMECARD_SALT = 'xV8v4Qu54lUKrEYFZkJhB8cuOh9Asafs'

const UA = 'Mozilla/5.0 (Linux; Android 13; XQ-BC52 Build/61.2.A.0.472A; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/111.0.5563.116 Mobile Safari/537.36 miHoYoBBS/2.73.1'
const CAPTCHA_CODES = new Set([1034, 10035])
const INVALID_CODES = new Set([-100, 10001, 10103])
const PRIVATE_CODES = new Set([10102, -501000])
const DIGITS_UID = /^\d{8,12}$/

function isObject (v) {
  return Boolean(v) && typeof v === 'object' && !Array.isArray(v)
}

async function fetchObject (ctx, url, init, networkMsg, parseMsg) {
  let res
  try {
    res = await ctx.fetch(url, init)
  } catch {
    throw new MiHoYoError(networkMsg)
  }
  let j
  try {
    j = await res.json()
  } catch {
    throw new MiHoYoError(parseMsg)
  }
  if (!isObject(j)) throw new MiHoYoError(parseMsg)
  return j
}

function fpBody (deviceId) {
  const did = String(deviceId || crypto.randomUUID()).toUpperCase()
  const ext = '{"proxyStatus":"0","accelerometer":"-0.159515x-0.830887x-0.682495","ramCapacity":"3746",'
    + `"IDFV":"${did}","gyroscope":"-0.191951x-0.112927x0.632637","isJailBreak":"0",`
    + '"model":"iPhone12,5","ramRemain":"115","chargeStatus":"1","networkType":"WIFI","vendor":"--",'
    + '"osVersion":"17.0.2","batteryStatus":"50","screenSize":"414×896","cpuCores":"6","appMemory":"55",'
    + '"romCapacity":"488153","romRemain":"157348","cpuType":"CPU_TYPE_ARM64",'
    + '"magnetometer":"-84.426331x-89.708435x-37.117889"}'
  return JSON.stringify({
    seed_id: crypto.randomUUID(),
    device_id: did,
    platform: '1',
    seed_time: String(Date.now()),
    ext_fields: ext,
    app_name: 'bbs_cn',
    device_fp: '38d7ee834d1e9',
  })
}

export async function getZzzFp (ctx, cookie, deviceId) {
  const body = fpBody(deviceId)
  const j = await fetchObject(ctx, ZZZ_NAMECARD_FP_URL, {
    method: 'POST',
    headers: {
      'x-rpc-app_version': '2.73.1',
      'x-rpc-client_type': '5',
      'User-Agent': UA,
      Referer: 'https://act.mihoyo.com/',
      Cookie: cookie,
      DS: genDs(ZZZ_NAMECARD_SALT, { body }),
      'Content-Type': 'application/json',
    },
    body,
  }, '米游社设备校验没连上，稍后再试试～', '米游社设备校验返回的数据看不懂，稍后再试试～')
  const fp = String(j?.data?.device_fp || '')
  if (Number(j.retcode) !== 0 || !fp) throw new MiHoYoError('米游社设备校验没通过，稍后再试试～')
  return fp
}

export function zzzRecordHeaders (cookie, deviceId, fp, query) {
  return {
    'x-rpc-app_version': '2.73.1',
    'x-rpc-client_type': '5',
    'User-Agent': UA,
    Referer: 'https://act.mihoyo.com/',
    Origin: 'https://act.mihoyo.com',
    Cookie: cookie,
    DS: genDs(ZZZ_NAMECARD_SALT, { query }),
    'x-rpc-device_id': deviceId,
    'x-rpc-device_name': 'Sony XQ-BC52',
    'x-rpc-device_model': 'XQ-BC52',
    'x-rpc-csm_source': 'myself',
    'x-rpc-device_fp': fp,
  }
}

export async function ownZzzRole (ctx, binding) {
  const { cookie, deviceId } = await buildFullCookie(ctx, binding)
  const roles = (await signRoleList(ctx, cookie, deviceId, 'nap_cn', 'nap'))
    .filter((r) => /^\d+$/.test(String(r?.game_uid || '')))
  if (!roles.length) {
    throw new MiHoYoError('这个 Cookie 下面没找到绝区零角色哦～ 确认登录的是有绝区零角色的米游社账号再绑定试试')
  }
  const role = roles.find((r) => r?.is_chosen) || roles[0]
  return {
    uid: String(role.game_uid),
    region: String(role.region || 'prod_gf_cn'),
    nickname: String(role.nickname || binding.nickname || '绝区零玩家'),
    level: role.level,
    cookie,
    deviceId,
  }
}

async function queryIndex (ctx, cookie, deviceId, fp, uid, region) {
  const query = `lang=zh-cn&role_id=${encodeURIComponent(uid)}&server=${encodeURIComponent(region)}`
  return fetchObject(ctx, `${ZZZ_NAMECARD_API}index?${query}`, {
    headers: zzzRecordHeaders(cookie, deviceId, fp, query),
  }, '米游社绝区零面板接口没连上，稍后再试试～', '米游社绝区零面板接口返回的数据看不懂，稍后再试试～')
}

/**
 * 查询绝区零绳匠名片（玩家资料总览）。只使用调用者自己的绑定 Cookie，不借用其他用户的绑定。
 * targetUid 为空时查绑定角色；传 UID 时查公开资料。
 */
export async function loadZzzNamecard (ctx, binding, options = {}) {
  if (!binding?.ck) throw new MiHoYoError('还没绑定米游社账号呢，先发「~扫码绑定」绑定吧～')
  const hasTarget = options.targetUid !== undefined && options.targetUid !== null && String(options.targetUid).trim() !== ''
  const targetUid = hasTarget ? String(options.targetUid).trim() : ''
  if (hasTarget && !DIGITS_UID.test(targetUid)) throw new MiHoYoError('UID 好像写得不对哦～ 应该是 8-12 位数字～')

  let info
  if (hasTarget) {
    const { cookie, deviceId } = await buildFullCookie(ctx, binding)
    info = {
      uid: targetUid,
      region: 'prod_gf_cn',
      nickname: '',
      level: null,
      cookie,
      deviceId,
    }
  } else {
    info = await ownZzzRole(ctx, binding)
  }

  const fp = await getZzzFp(ctx, info.cookie, info.deviceId)
  const j = await queryIndex(ctx, info.cookie, info.deviceId, fp, info.uid, info.region)
  const ret = Number(j.retcode)
  const msg = String(j.message || '')
  if (ret === 0) {
    return {
      kind: 'zzz-namecard',
      uid: info.uid,
      region: info.region,
      target: hasTarget,
      nickname: info.nickname || '绝区零玩家',
      level: info.level,
      data: isObject(j.data) ? j.data : {},
      generatedAt: options.generatedAt || new Date().toISOString(),
    }
  }

  if (CAPTCHA_CODES.has(ret)) {
    throw new MiHoYoError('米游社绝区零面板要人机验证了（1034），稍后再试试～')
  }
  if (PRIVATE_CODES.has(ret) || msg.includes('未公开')) {
    if (hasTarget) {
      throw new MiHoYoError(`UID ${info.uid} 的绝区零资料没有公开哦～ 让对方在米游社把绝区零战绩设为公开后再查吧～`)
    }
    throw new MiHoYoError('绝区零资料没有公开，检查一下米游社里的资料公开设置吧～')
  }
  if (!hasTarget && INVALID_CODES.has(ret)) {
    throw new MiHoYoError('米游社登录态过期了，私聊小鱼重新绑定一次 Cookie 吧～')
  }
  if (hasTarget) {
    throw new MiHoYoError(`没查到 UID ${info.uid} 的公开绝区零资料哦～ 可能 UID 写错了，或者没有这个角色～`)
  }
  throw new MiHoYoError(`绝区零资料查询失败（${ret ?? '未知'}：${msg || '没有返回原因'}）`)
}
