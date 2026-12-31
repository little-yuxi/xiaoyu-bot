import crypto from 'node:crypto'
import { buildFullCookie, genDs, MiHoYoError } from './mihoyo.mjs'

export const GS_NAMECARD_API = 'https://api-takumi-record.mihoyo.com/game_record/app/genshin/api/'
export const GS_NAMECARD_FP_URL = 'https://public-data-api.mihoyo.com/device-fp/api/getFp'
export const GS_NAMECARD_SALT = 'xV8v4Qu54lUKrEYFZkJhB8cuOh9Asafs'

const UA = 'Mozilla/5.0 (Linux; Android 13; XQ-BC52 Build/61.2.A.0.472A; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/111.0.5563.116 Mobile Safari/537.36 miHoYoBBS/2.73.1'
const CAPTCHA_CODES = new Set([1034, 10035])
const INVALID_CODES = new Set([-100, 10001, 10103])
const PRIVATE_CODES = new Set([10102, -501000])
const DIGITS_UID = /^\d{9}$/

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
  if (!j || typeof j !== 'object' || Array.isArray(j)) throw new MiHoYoError(parseMsg)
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
  const j = await fetchObject(ctx, GS_NAMECARD_FP_URL, {
    method: 'POST',
    headers: {
      'x-rpc-app_version': '2.73.1',
      'x-rpc-client_type': '5',
      'User-Agent': UA,
      Referer: 'https://act.mihoyo.com/',
      Cookie: cookie,
      DS: genDs(GS_NAMECARD_SALT, { body }),
      'Content-Type': 'application/json',
    },
    body,
  }, '米游社设备校验没连上，稍后再试试～', '米游社设备校验返回的数据看不懂，稍后再试试～')
  const fp = String(j?.data?.device_fp || '')
  if (Number(j.retcode) !== 0 || !fp) throw new MiHoYoError('米游社设备校验没通过，稍后再试试～')
  return fp
}

async function queryIndex (ctx, cookie, deviceId, fp, uid, region) {
  const query = `role_id=${encodeURIComponent(uid)}&server=${encodeURIComponent(region)}`
  return fetchObject(ctx, `${GS_NAMECARD_API}index?${query}`, {
    headers: {
      'x-rpc-app_version': '2.73.1',
      'x-rpc-client_type': '5',
      'User-Agent': UA,
      Referer: 'https://act.mihoyo.com/',
      Origin: 'https://act.mihoyo.com',
      Cookie: cookie,
      DS: genDs(GS_NAMECARD_SALT, { query }),
      'x-rpc-device_id': deviceId,
      'x-rpc-device_name': 'Sony XQ-BC52',
      'x-rpc-device_model': 'XQ-BC52',
      'x-rpc-csm_source': 'myself',
      'x-rpc-device_fp': fp,
    },
  }, '原神战绩接口没连上，稍后再试试～', '原神战绩接口返回的数据看不懂，稍后再试试～')
}

async function queryWithCookie (ctx, binding, uid, regions, target) {
  const { cookie, deviceId } = await buildFullCookie(ctx, binding)
  const fp = await getFp(ctx, cookie, deviceId)
  let lastRet = null
  let lastMsg = ''
  let captcha = false
  let isPrivate = false
  let invalid = false
  for (const region of regions) {
    const j = await queryIndex(ctx, cookie, deviceId, fp, uid, region)
    const ret = Number(j.retcode)
    const msg = String(j.message || '')
    if (ret === 0) {
      const data = j?.data && typeof j.data === 'object' && !Array.isArray(j.data) ? j.data : {}
      return { result: { data, uid, region, target }, captcha: false, private: false, invalid: false, lastRet, lastMsg }
    }
    lastRet = ret
    lastMsg = msg
    if (CAPTCHA_CODES.has(ret)) {
      captcha = true
      break
    }
    if (INVALID_CODES.has(ret)) {
      invalid = true
      if (target) continue
      break
    }
    if (PRIVATE_CODES.has(ret) || msg.includes('未公开')) {
      isPrivate = true
      if (target) continue
      break
    }
    if (!target) break
  }
  return { result: null, captcha, private: isPrivate, invalid, lastRet, lastMsg }
}

/**
 * 查询原神旅人名片（战绩总览）。只使用调用者自己的绑定 Cookie，不借用其他用户的绑定。
 * targetUid 为空时查绑定角色；传 UID 时按绑定区服、天空岛、世界树顺序尝试公开战绩。
 */
export async function loadGsNamecard (ctx, binding, options = {}) {
  if (!binding?.ck) throw new MiHoYoError('还没绑定米游社账号呢，先发「~扫码绑定」绑定吧～')
  const target = options.targetUid !== undefined && options.targetUid !== null && String(options.targetUid).trim() !== ''
  const targetUid = target ? String(options.targetUid).trim() : ''
  if (target && !DIGITS_UID.test(targetUid)) throw new MiHoYoError('UID 好像写得不对哦～ 应该是 9 位数字～')
  const uid = target ? targetUid : String(binding.uid || '')
  const ownRegion = String(binding.region || 'cn_gf01')
  const regions = target
    ? [...new Set([ownRegion, 'cn_gf01', 'cn_qd01'])]
    : [ownRegion]
  const q = await queryWithCookie(ctx, binding, uid, regions, target)
  if (q.result) {
    return {
      kind: 'gs-namecard',
      uid: q.result.uid,
      region: q.result.region,
      target,
      data: q.result.data,
      generatedAt: options.generatedAt || new Date().toISOString(),
    }
  }
  if (q.private) {
    if (target) throw new MiHoYoError(`UID ${uid} 的原神战绩数据没有公开哦～ 让对方在米游社把原神战绩设为公开后再查吧～`)
    throw new MiHoYoError('原神战绩数据没有公开，检查一下米游社里的战绩公开设置吧～')
  }
  if (q.captcha) {
    throw new MiHoYoError('米游社战绩接口要人机验证了（1034），暂时查不了～ 去米游社 App「我的 → 我的角色」里手动加载一次，验证过了再试～')
  }
  if (!target && q.invalid) {
    throw new MiHoYoError('米游社登录态过期了，私聊小鱼重新绑定一次 Cookie 吧～')
  }
  if (target) {
    throw new MiHoYoError(`没查到 UID ${uid} 的公开原神战绩哦～ 可能 UID 写错了、区服不对，或者没有这个角色～`)
  }
  throw new MiHoYoError(`原神战绩查询失败（${q.lastRet ?? '未知'}：${q.lastMsg || '没有返回原因'}）`)
}
