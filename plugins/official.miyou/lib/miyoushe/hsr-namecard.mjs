import crypto from 'node:crypto'
import { buildFullCookie, genDs, signRoleList, MiHoYoError } from './mihoyo.mjs'

export const HSR_NAMECARD_API = 'https://api-takumi-record.mihoyo.com/game_record/app/hkrpg/api/'
export const HSR_NAMECARD_FP_URL = 'https://public-data-api.mihoyo.com/device-fp/api/getFp'
export const HSR_NAMECARD_SALT = 'xV8v4Qu54lUKrEYFZkJhB8cuOh9Asafs'

const UA = 'Mozilla/5.0 (Linux; Android 13; XQ-BC52 Build/61.2.A.0.472A; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/111.0.5563.116 Mobile Safari/537.36 miHoYoBBS/2.73.1'
const CAPTCHA_CODES = new Set([1034, 10035])
const INVALID_CODES = new Set([-100, 10001, 10103])
const PRIVATE_CODES = new Set([10102, -501000])
const DIGITS_UID = /^\d{9}$/

const ENDGAME_SPECS = [
  { key: 'chaos', endpoint: 'challenge', schedule: '1' },
  { key: 'story', endpoint: 'challenge_story', schedule: 'Current' },
  { key: 'boss', endpoint: 'challenge_boss', schedule: 'Current' },
  { key: 'peak', endpoint: 'challenge_peak', schedule: 'CurrentBest' },
]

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

export async function getHsrFp (ctx, cookie, deviceId) {
  const body = fpBody(deviceId)
  const j = await fetchObject(ctx, HSR_NAMECARD_FP_URL, {
    method: 'POST',
    headers: {
      'x-rpc-app_version': '2.73.1',
      'x-rpc-client_type': '5',
      'User-Agent': UA,
      Referer: 'https://act.mihoyo.com/',
      Cookie: cookie,
      DS: genDs(HSR_NAMECARD_SALT, { body }),
      'Content-Type': 'application/json',
    },
    body,
  }, '米游社设备校验没连上，稍后再试试～', '米游社设备校验返回的数据看不懂，稍后再试试～')
  const fp = String(j?.data?.device_fp || '')
  if (Number(j.retcode) !== 0 || !fp) throw new MiHoYoError('米游社设备校验没通过，稍后再试试～')
  return fp
}

export function hsrRecordHeaders (cookie, deviceId, fp, query) {
  return {
    'x-rpc-app_version': '2.73.1',
    'x-rpc-client_type': '5',
    'User-Agent': UA,
    Referer: 'https://act.mihoyo.com/',
    Origin: 'https://act.mihoyo.com',
    Cookie: cookie,
    DS: genDs(HSR_NAMECARD_SALT, { query }),
    'x-rpc-device_id': deviceId,
    'x-rpc-device_name': 'Sony XQ-BC52',
    'x-rpc-device_model': 'XQ-BC52',
    'x-rpc-csm_source': 'myself',
    'x-rpc-device_fp': fp,
  }
}

export async function ownHsrRole (ctx, binding) {
  const { cookie, deviceId } = await buildFullCookie(ctx, binding)
  const roles = (await signRoleList(ctx, cookie, deviceId, 'hkrpg_cn', 'hkrpg'))
    .filter((r) => /^\d+$/.test(String(r?.game_uid || '')))
  if (!roles.length) {
    throw new MiHoYoError('这个 Cookie 下面没找到崩铁角色哦～ 确认登录的是有崩铁角色的米游社账号再绑定试试')
  }
  const role = roles.find((r) => r?.is_chosen) || roles[0]
  return {
    uid: String(role.game_uid),
    region: String(role.region || 'prod_gf_cn'),
    nickname: String(role.nickname || binding.nickname || '开拓者'),
    level: role.level,
    cookie,
    deviceId,
  }
}

async function queryIndex (ctx, cookie, deviceId, fp, uid, region) {
  const query = `role_id=${encodeURIComponent(uid)}&server=${encodeURIComponent(region)}`
  return fetchObject(ctx, `${HSR_NAMECARD_API}index?${query}`, {
    headers: hsrRecordHeaders(cookie, deviceId, fp, query),
  }, '崩铁战绩接口没连上，稍后再试试～', '崩铁战绩接口返回的数据看不懂，稍后再试试～')
}

async function queryEndgame (ctx, cookie, deviceId, fp, uid, region, spec) {
  const query = `role_id=${encodeURIComponent(uid)}&schedule_type=${spec.schedule}&server=${encodeURIComponent(region)}`
  return fetchObject(ctx, `${HSR_NAMECARD_API}${spec.endpoint}?${query}`, {
    headers: hsrRecordHeaders(cookie, deviceId, fp, query),
  }, '崩铁终局战绩接口没连上，稍后再试试～', '崩铁终局战绩接口返回的数据看不懂，稍后再试试～')
}

async function queryWithCookie (ctx, cookie, deviceId, fp, uid, regions, target) {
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
      return {
        result: { data: isObject(j.data) ? j.data : {}, uid, region, target },
        captcha: false,
        private: false,
        invalid: false,
        lastRet,
        lastMsg,
      }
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

async function fetchEndgames (ctx, cookie, deviceId, fp, uid, region) {
  const out = {}
  for (const spec of ENDGAME_SPECS) {
    try {
      const j = await queryEndgame(ctx, cookie, deviceId, fp, uid, region, spec)
      out[spec.key] = Number(j.retcode) === 0 && isObject(j.data) ? j.data : null
    } catch {
      out[spec.key] = null
    }
  }
  return out
}

/**
 * 查询崩铁开拓者名片（战绩总览与本期终局）。只使用调用者自己的绑定 Cookie，不借用其他用户的绑定。
 * targetUid 为空时查绑定角色；传 UID 时在星穹列车、无名客区服中查公开战绩。
 */
export async function loadHsrNamecard (ctx, binding, options = {}) {
  if (!binding?.ck) throw new MiHoYoError('还没绑定米游社账号呢，先发「~扫码绑定」绑定吧～')
  const target = options.targetUid !== undefined && options.targetUid !== null && String(options.targetUid).trim() !== ''
  const targetUid = target ? String(options.targetUid).trim() : ''
  if (target && !DIGITS_UID.test(targetUid)) throw new MiHoYoError('UID 好像写得不对哦～ 应该是 9 位数字～')

  let uid; let regions; let nickname; let level; let cookie; let deviceId
  if (target) {
    uid = targetUid
    regions = ['prod_gf_cn', 'prod_qd_cn']
    nickname = ''
    level = null
    ;({ cookie, deviceId } = await buildFullCookie(ctx, binding))
  } else {
    const own = await ownHsrRole(ctx, binding)
    uid = own.uid
    regions = [own.region]
    nickname = own.nickname
    level = own.level
    cookie = own.cookie
    deviceId = own.deviceId
  }

  const fp = await getHsrFp(ctx, cookie, deviceId)
  const q = await queryWithCookie(ctx, cookie, deviceId, fp, uid, regions, target)
  if (q.result) {
    const endgames = await fetchEndgames(ctx, cookie, deviceId, fp, uid, q.result.region)
    return {
      kind: 'hsr-namecard',
      uid,
      region: q.result.region,
      target,
      nickname: nickname || '开拓者',
      level,
      data: q.result.data,
      endgames,
      generatedAt: options.generatedAt || new Date().toISOString(),
    }
  }
  if (q.private) {
    if (target) throw new MiHoYoError(`UID ${uid} 的崩铁战绩数据没有公开哦～ 让对方在米游社把崩铁战绩设为公开后再查吧～`)
    throw new MiHoYoError('崩铁战绩数据没有公开，检查一下米游社里的战绩公开设置吧～')
  }
  if (q.captcha) {
    throw new MiHoYoError('米游社战绩接口要人机验证了（1034），暂时查不了～ 去米游社 App「我的 → 我的角色」里手动加载一次，验证过了再试～')
  }
  if (!target && q.invalid) {
    throw new MiHoYoError('米游社登录态过期了，私聊小鱼重新绑定一次 Cookie 吧～')
  }
  if (target) {
    throw new MiHoYoError(`没查到 UID ${uid} 的公开崩铁战绩哦～ 可能 UID 写错了、区服不对，或者没有这个角色～`)
  }
  throw new MiHoYoError(`崩铁战绩查询失败（${q.lastRet ?? '未知'}：${q.lastMsg || '没有返回原因'}）`)
}
