import crypto from 'node:crypto'
import { MiHoYoError } from './mihoyo.mjs'
import { ownHsrRole } from './hsr-namecard.mjs'
import { CHARACTER_ALIASES } from './character-aliases.mjs'
import { getSrProfileMeta, normalizeSrElement } from './sr-artis.mjs'

export const SR_PROFILE_API = 'https://api-takumi-record.mihoyo.com/game_record/app/hkrpg/api/'
export const SR_PROFILE_FP_URL = 'https://public-data-api.mihoyo.com/device-fp/api/getFp'
export const SR_PROFILE_SALT = 'xV8v4Qu54lUKrEYFZkJhB8cuOh9Asafs'
const UA = 'Mozilla/5.0 (Linux; Android 13; XQ-BC52 Build/61.2.A.0.472A; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/111.0.5563.116 Mobile Safari/537.36 miHoYoBBS/2.73.1'
export const SR_PROFILE_UID_RE = /^\d{8,12}$/

function md5 (s) {
  return crypto.createHash('md5').update(String(s), 'utf8').digest('hex')
}

// 与自用脚本 xg.ds 一致：r 为 6 位纯数字（允许前导 0）
function srDs (query = '', body = '') {
  const t = Math.floor(Date.now() / 1000)
  const r = String(crypto.randomInt(0, 1000000)).padStart(6, '0')
  return `${t},${r},${md5(`salt=${SR_PROFILE_SALT}&t=${t}&r=${r}&b=${body}&q=${query}`)}`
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

function setCookieList (res) {
  try {
    if (typeof res?.headers?.getSetCookie === 'function') return res.headers.getSetCookie()
    const value = res?.headers?.get?.('set-cookie')
    return value ? [value] : []
  } catch {
    return []
  }
}

function cookieExtraOf (res) {
  return setCookieList(res).map((c) => String(c).split(';')[0]).filter(Boolean)
}

function queryWithCookie (cookie, extra) {
  if (!extra?.length) return cookie
  return [cookie, ...extra].join('; ')
}

async function getSrFp (ctx, cookie, deviceId) {
  const body = fpBody(deviceId)
  let res
  try {
    res = await ctx.fetch(SR_PROFILE_FP_URL, {
      method: 'POST',
      headers: {
        'x-rpc-app_version': '2.73.1',
        'x-rpc-client_type': '5',
        'User-Agent': UA,
        Referer: 'https://act.mihoyo.com/',
        Cookie: cookie,
        DS: srDs('', body),
        'Content-Type': 'application/json',
      },
      body,
    })
  } catch {
    throw new MiHoYoError('米游社设备校验没连上，稍后再试试～')
  }
  let j
  try {
    j = await res.json()
  } catch {
    throw new MiHoYoError('米游社设备校验返回的数据看不懂，稍后再试试～')
  }
  const ret = Number(j?.retcode)
  const fp = String(j?.data?.device_fp || '')
  if (ret === 1034 || ret === 10035) {
    throw new MiHoYoError('米游社角色面板接口要人机验证了（1034），稍后再试试～', { code: 'captcha' })
  }
  if (ret !== 0 || !fp) throw new MiHoYoError('米游社设备校验没通过，稍后再试试～')
  return { fp, extra: cookieExtraOf(res) }
}

export function resolveSrCharacterName (raw) {
  const name = String(raw ?? '').trim()
  if (!name) return ''
  return CHARACTER_ALIASES.sr?.[name.toLowerCase()] || name
}

/**
 * 解析动态崩铁角色面板指令，如 `~流萤`、`～昔涟123456789`。
 * 仅识别崩铁别名表中的名字，其它消息返回 null。
 */
export function parseSrProfileRequest (text) {
  const raw = String(text ?? '').trim()
  const pref = /^(?:@\S+\s*)?[~～/！!]\s*([\s\S]+)$/u.exec(raw)
  if (!pref) return null
  const body = pref[1].trim()
  if (!body) return null
  const lower = body.toLowerCase()
  const aliases = CHARACTER_ALIASES.sr || {}
  if (aliases[lower]) return { game: 'sr', name: aliases[lower], targetUid: '' }
  for (let n = 12; n >= 8; n--) {
    if (lower.length <= n) continue
    const tail = lower.slice(-n)
    if (!/^\d+$/.test(tail)) continue
    const head = lower.slice(0, -n).trim()
    if (head && aliases[head]) return { game: 'sr', name: aliases[head], targetUid: tail }
  }
  return null
}

async function fetchAvatarInfo (ctx, cookie, extra, deviceId, fp, uid, region, query) {
  let res
  try {
    res = await ctx.fetch(`${SR_PROFILE_API}avatar/info?${query}`, {
      headers: {
        'x-rpc-app_version': '2.73.1',
        'x-rpc-client_type': '5',
        'User-Agent': UA,
        Referer: 'https://act.mihoyo.com/',
        Origin: 'https://act.mihoyo.com',
        Cookie: queryWithCookie(cookie, extra),
        DS: srDs(query),
        'x-rpc-device_id': deviceId,
        'x-rpc-device_name': 'Sony XQ-BC52',
        'x-rpc-device_model': 'XQ-BC52',
        'x-rpc-csm_source': 'myself',
        'x-rpc-device_fp': fp,
      },
    })
  } catch {
    throw new MiHoYoError('米游社角色面板接口没连上，稍后再试试～')
  }
  let j
  try {
    j = await res.json()
  } catch {
    throw new MiHoYoError('米游社角色面板接口返回异常了，稍后再试试～')
  }
  if (!j || typeof j !== 'object' || Array.isArray(j)) throw new MiHoYoError('米游社角色面板接口返回异常了，稍后再试试～')
  for (const c of cookieExtraOf(res)) if (!extra.includes(c)) extra.push(c)
  return j
}

/**
 * 查询崩铁角色面板。只使用调用者当前绑定，不借用其他人的 Cookie。
 * @param {object} ctx
 * @param {object} binding { uid, region, ck, deviceId? }
 * @param {{ name: string, targetUid?: string, userId?: string, nickname?: string, generatedAt?: string }} options
 */
export async function loadSrProfile (ctx, binding, options = {}) {
  if (!binding?.ck) throw new MiHoYoError('还没绑定米游社账号呢，先发「~扫码绑定」绑定吧～')
  const requested = String(options.name ?? '').trim()
  if (!requested) throw new MiHoYoError('要查哪个角色呀～ 可以发：~流萤')
  const name = resolveSrCharacterName(requested)
  if (!name) throw new MiHoYoError('要查哪个角色呀～ 可以发：~流萤')
  const targetRaw = options.targetUid !== undefined && options.targetUid !== null && String(options.targetUid).trim() !== ''
  const targetUid = targetRaw ? String(options.targetUid).trim() : ''
  if (targetRaw && !SR_PROFILE_UID_RE.test(targetUid)) {
    throw new MiHoYoError('UID 好像写得不对哦～ 应该是 9 位数字～')
  }

  const own = await ownHsrRole(ctx, binding)
  const uid = targetRaw ? targetUid : String(own.uid)
  const ownRegion = String(own.region || binding.region || 'prod_gf_cn')
  const { fp, extra } = await getSrFp(ctx, own.cookie, own.deviceId)

  const regions = targetRaw
    ? [...new Set([ownRegion, 'prod_gf_cn', 'prod_qd_cn'])]
    : [ownRegion]
  let data = null
  let region = ownRegion
  let lastFail = null
  for (const rg of regions) {
    const query = `need_wiki=true&role_id=${encodeURIComponent(uid)}&server=${encodeURIComponent(rg)}`
    const j = await fetchAvatarInfo(ctx, own.cookie, extra, own.deviceId, fp, uid, rg, query)
    const ret = Number(j.retcode)
    if (ret === 0) {
      data = j.data && typeof j.data === 'object' && !Array.isArray(j.data) ? j.data : {}
      region = rg
      break
    }
    if (ret === 1034 || ret === 10035) {
      throw new MiHoYoError('米游社角色面板接口要人机验证了（1034），稍后再试试～', { code: 'captcha' })
    }
    if (ret === -100 || ret === 10001) {
      throw new MiHoYoError('米游社登录态过期了，私聊小鱼重新绑定一次 Cookie 吧～')
    }
    lastFail = j
    if (!targetRaw) break
  }
  if (!data) {
    if (targetRaw) {
      throw new MiHoYoError(`没查到 UID ${uid} 的公开崩铁角色面板哦～ 可能对方没有公开角色展示、UID 写错了，或者区服不对～`)
    }
    const ret = lastFail?.retcode
    throw new MiHoYoError(`崩铁角色面板没查到（${ret ?? '?'}：${lastFail?.message || ''}）`)
  }

  const avatars = Array.isArray(data.avatar_list) ? data.avatar_list : []
  let av = avatars.find((a) => String(a?.name || '') === name)
  if (!av) {
    if (targetRaw) {
      throw new MiHoYoError(`没在 UID ${uid} 的公开角色里找到「${name}」哦～ 可能对方没有公开这个角色或者名字不对～`)
    }
    throw new MiHoYoError(`没找到崩铁角色「${name}」哦，看看名字有没有打错～`)
  }
  const cname = String(av.name || name)
  const element = normalizeSrElement(av.element)
  return {
    kind: 'sr-profile',
    uid,
    region,
    target: targetRaw,
    qq: targetRaw ? '' : String(options.userId || ''),
    nickname: targetRaw ? '' : String(options.nickname || ''),
    name: cname,
    element,
    elementRaw: String(av.element || '').toLowerCase(),
    data,
    avatar: av,
    meta: getSrProfileMeta(cname),
    generatedAt: options.generatedAt || new Date().toISOString(),
  }
}
