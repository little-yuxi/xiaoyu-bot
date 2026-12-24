import crypto from 'node:crypto'
import { buildFullCookie, genDs, MiHoYoError } from './mihoyo.mjs'

export const GS_ABYSS_API = 'https://api-takumi-record.mihoyo.com/game_record/app/genshin/api/spiralAbyss'
export const GS_ABYSS_FP_URL = 'https://public-data-api.mihoyo.com/device-fp/api/getFp'
export const GS_ABYSS_SALT = 'xV8v4Qu54lUKrEYFZkJhB8cuOh9Asafs'

const UA = 'Mozilla/5.0 (Linux; Android 13; XQ-BC52 Build/61.2.A.0.472A; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/111.0.5563.116 Mobile Safari/537.36 miHoYoBBS/2.73.1'
const CAPTCHA_CODES = new Set([1034, 10035])
const INVALID_CODES = new Set([-100, 10001, 10103])
const PRIVATE_CODES = new Set([10102, -501000])

function isObject (v) {
  return Boolean(v) && typeof v === 'object' && !Array.isArray(v)
}

/** 接受 current/prev、本期/上期等写法，返回接口的 schedule_type。 */
export function normalizeAbyssSchedule (value) {
  const v = String(value ?? 'current').trim().toLowerCase()
  if (v === 'prev' || v === 'previous' || v === 'history' || v === '上期' || v === '历史' || v === '2') return 'prev'
  return 'current'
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

async function getFp (ctx, cookie, deviceId) {
  const body = fpBody(deviceId)
  const j = await fetchObject(ctx, GS_ABYSS_FP_URL, {
    method: 'POST',
    headers: {
      'x-rpc-app_version': '2.73.1',
      'x-rpc-client_type': '5',
      'User-Agent': UA,
      Referer: 'https://act.mihoyo.com/',
      Cookie: cookie,
      DS: genDs(GS_ABYSS_SALT, { body }),
      'Content-Type': 'application/json',
    },
    body,
  }, '米游社设备校验没连上，稍后再试试～', '米游社设备校验返回的数据看不懂，稍后再试试～')
  const fp = String(j?.data?.device_fp || '')
  if (Number(j.retcode) !== 0 || !fp) throw new MiHoYoError('米游社设备校验没通过，稍后再试试～')
  return fp
}

function recordHeaders (cookie, deviceId, fp, query) {
  return {
    'x-rpc-app_version': '2.73.1',
    'x-rpc-client_type': '5',
    'User-Agent': UA,
    Referer: 'https://act.mihoyo.com/',
    Origin: 'https://act.mihoyo.com',
    Cookie: cookie,
    DS: genDs(GS_ABYSS_SALT, { query }),
    'x-rpc-device_id': deviceId,
    'x-rpc-device_name': 'Sony XQ-BC52',
    'x-rpc-device_model': 'XQ-BC52',
    'x-rpc-csm_source': 'myself',
    'x-rpc-device_fp': fp,
  }
}

/**
 * 读取当前绑定米游社账号的原神深境螺旋战绩。
 * 只使用绑定内的 Cookie，不查询或借用其他用户的绑定。
 */
export async function loadGsAbyss (ctx, binding, options = {}) {
  const uid = String(binding?.uid || '').trim()
  if (!/^\d+$/.test(uid)) {
    throw new MiHoYoError('没找到你的米游社绑定 UID，私聊小鱼重新绑定一次吧～')
  }
  const scheduleType = normalizeAbyssSchedule(options.scheduleType)
  const schedule = scheduleType === 'prev' ? 2 : 1
  const region = String(binding?.region || 'cn_gf01')
  const { cookie, deviceId } = await buildFullCookie(ctx, binding)
  const fp = await getFp(ctx, cookie, deviceId)
  const query = `role_id=${encodeURIComponent(uid)}&schedule_type=${schedule}&server=${encodeURIComponent(region)}`
  const j = await fetchObject(ctx, `${GS_ABYSS_API}?${query}`, {
    headers: recordHeaders(cookie, deviceId, fp, query),
  }, '深渊战绩接口没连上，稍后再试试～', '深渊战绩接口返回的数据看不懂，稍后再试试～')

  const ret = Number(j.retcode)
  const msg = String(j.message || '')
  if (ret === 0) {
    if (!isObject(j.data)) throw new MiHoYoError('深渊战绩接口返回的数据看不懂，稍后再试试～')
    return {
      kind: 'gs-abyss',
      uid,
      region,
      nickname: String(binding?.nickname || '旅行者'),
      scheduleType,
      data: j.data,
      generatedAt: options.generatedAt || new Date().toISOString(),
    }
  }
  if (CAPTCHA_CODES.has(ret)) {
    throw new MiHoYoError('米游社深渊接口要人机验证了（1034），稍后再试试～')
  }
  if (INVALID_CODES.has(ret)) {
    throw new MiHoYoError('米游社登录态过期了，私聊小鱼重新绑定一次 Cookie 吧～')
  }
  if (ret === 5003) {
    throw new MiHoYoError('米游社那边说账号异常，暂时查不到深渊，等一会儿再试试～')
  }
  if (PRIVATE_CODES.has(ret) || /未公开|未公开角色/.test(msg)) {
    throw new MiHoYoError('米游社深境螺旋数据没有公开，或者还没有绑定角色～')
  }
  throw new MiHoYoError(`深渊战绩没查成（${j.retcode ?? '未知'}${msg ? `：${msg}` : ''}）`)
}
