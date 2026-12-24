import crypto from 'node:crypto'
import { MiHoYoError } from './mihoyo.mjs'
import { ownZzzRole } from './zzz-namecard.mjs'
import { CHARACTER_ALIASES } from './character-aliases.mjs'

export const ZZZ_PROFILE_API = 'https://api-takumi-record.mihoyo.com/event/game_record_zzz/api/zzz/'
export const ZZZ_PROFILE_FP_URL = 'https://public-data-api.mihoyo.com/device-fp/api/getFp'
export const ZZZ_PROFILE_SALT = 'xV8v4Qu54lUKrEYFZkJhB8cuOh9Asafs'
export const ZZZ_PROFILE_UID_RE = /^\d{8,12}$/

const UA = 'Mozilla/5.0 (Linux; Android 13; XQ-BC52 Build/61.2.A.0.472A; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/111.0.5563.116 Mobile Safari/537.36 miHoYoBBS/2.73.1'
const CAPTCHA_CODES = new Set([1034, 10035])
const LOGIN_EXPIRED_CODES = new Set([-100, 10001])

function md5 (s) {
  return crypto.createHash('md5').update(String(s), 'utf8').digest('hex')
}

// 自用脚本的 DS 随机数为 6 位纯数字（允许前导 0）
export function zzzProfileDs (query = '', body = '') {
  const t = Math.floor(Date.now() / 1000)
  const r = String(crypto.randomInt(0, 1000000)).padStart(6, '0')
  return `${t},${r},${md5(`salt=${ZZZ_PROFILE_SALT}&t=${t}&r=${r}&b=${body}&q=${query}`)}`
}

function fpBody (deviceId) {
  const did = String(deviceId || crypto.randomUUID()).toUpperCase()
  const ext = ('{"proxyStatus":"0","accelerometer":"-0.159515x-0.830887x-0.682495","ramCapacity":"3746",'
    + `"IDFV":"${did}","gyroscope":"-0.191951x-0.112927x0.632637","isJailBreak":"0",`
    + '"model":"iPhone12,5","ramRemain":"115","chargeStatus":"1","networkType":"WIFI","vendor":"--",'
    + '"osVersion":"17.0.2","batteryStatus":"50","screenSize":"414×896","cpuCores":"6","appMemory":"55",'
    + '"romCapacity":"488153","romRemain":"157348","cpuType":"CPU_TYPE_ARM64",'
    + '"magnetometer":"-84.426331x-89.708435x-37.117889"}').replaceAll('×', '\\u00d7')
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

function cookiePairs (res) {
  return setCookieList(res).map((c) => String(c).split(';')[0]).filter(Boolean)
}

function mergeCookieExtra (current, res) {
  const list = current ? String(current).split(/;\s*/).filter(Boolean) : []
  for (const pair of cookiePairs(res)) if (!list.includes(pair)) list.push(pair)
  return list.join('; ')
}

function cookieHeader (cookie, extra) {
  return extra ? `${cookie}; ${extra}` : cookie
}

async function fetchJson (ctx, url, init, networkMsg, parseMsg) {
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
  return { res, j }
}

async function getZzzProfileFp (ctx, cookie, deviceId) {
  const body = fpBody(deviceId)
  const { res, j } = await fetchJson(ctx, ZZZ_PROFILE_FP_URL, {
    method: 'POST',
    headers: {
      'x-rpc-app_version': '2.73.1',
      'x-rpc-client_type': '5',
      'User-Agent': UA,
      Referer: 'https://act.mihoyo.com/',
      Cookie: cookie,
      DS: zzzProfileDs('', body),
      'Content-Type': 'application/json',
    },
    body,
  }, '米游社设备校验没连上，稍后再试试～', '米游社设备校验返回的数据看不懂，稍后再试试～')
  const fp = String(j?.data?.device_fp || '')
  if (Number(j.retcode) !== 0 || !fp) throw new MiHoYoError('米游社设备校验没通过，稍后再试试～')
  return { fp, cookieExtra: mergeCookieExtra('', res) }
}

export function resolveZzzCharacterName (raw) {
  const name = String(raw ?? '').trim()
  if (!name) return ''
  return CHARACTER_ALIASES.zzz?.[name.toLowerCase()] || name
}

/**
 * 解析动态绝区零角色面板指令，如 `~艾莲`、`～绝猫又123456789`。
 * 只识别归类到绝区零的别名，其它消息返回 null。
 */
export function parseZzzProfileRequest (text) {
  const raw = String(text ?? '').trim()
  const pref = /^(?:@\S+\s*)?[~～/！!]\s*([\s\S]+)$/u.exec(raw)
  if (!pref) return null
  const body = pref[1].trim()
  if (!body) return null
  const lower = body.toLowerCase()
  const aliases = CHARACTER_ALIASES.zzz || {}
  if (aliases[lower]) return { game: 'zzz', name: aliases[lower], targetUid: '' }
  for (let n = 12; n >= 8; n--) {
    if (lower.length <= n) continue
    const tail = lower.slice(-n)
    if (!/^\d+$/.test(tail)) continue
    const head = lower.slice(0, -n).trim()
    if (head && aliases[head]) return { game: 'zzz', name: aliases[head], targetUid: tail }
  }
  return null
}

async function requestProfileApi (ctx, cookie, deviceId, fp, state, uid, region, path, extraQuery = '') {
  const query = `lang=zh-cn&role_id=${uid}&server=${region}${extraQuery}`
  const { res, j } = await fetchJson(ctx, `${ZZZ_PROFILE_API}${path}?${query}`, {
    headers: {
      'x-rpc-app_version': '2.73.1',
      'x-rpc-client_type': '5',
      'User-Agent': UA,
      Referer: 'https://act.mihoyo.com/',
      Origin: 'https://act.mihoyo.com',
      Cookie: cookieHeader(cookie, state.cookieExtra),
      DS: zzzProfileDs(query),
      'x-rpc-device_id': deviceId,
      'x-rpc-device_name': 'Sony XQ-BC52',
      'x-rpc-device_model': 'XQ-BC52',
      'x-rpc-csm_source': 'myself',
      'x-rpc-device_fp': fp,
    },
  }, '米游社绝区零面板接口没连上，稍后再试试～', '米游社绝区零面板接口返回的数据看不懂，稍后再试试～')
  state.cookieExtra = mergeCookieExtra(state.cookieExtra, res)
  const ret = Number(j.retcode || 0)
  if (ret === 0) return (j.data && typeof j.data === 'object' && !Array.isArray(j.data)) ? j.data : {}
  if (CAPTCHA_CODES.has(ret)) {
    throw new MiHoYoError('米游社绝区零面板要人机验证了（1034），稍后再试试～', { code: 'captcha' })
  }
  if (LOGIN_EXPIRED_CODES.has(ret)) {
    throw new MiHoYoError('米游社登录态过期了，私聊小鱼重新绑定一次 Cookie 吧～')
  }
  throw new MiHoYoError(`米游社绝区零面板接口报错：${j.message || ret}`)
}

/**
 * 查询绝区零角色面板。只使用调用者自己的绑定 Cookie，不借用其他用户的绑定。
 * @param {object} ctx
 * @param {object} binding { uid, region, ck, deviceId, nickname? }
 * @param {{ name: string, targetUid?: string, userId?: string, nickname?: string, generatedAt?: string }} options
 */
export async function loadZzzProfile (ctx, binding, options = {}) {
  if (!binding?.ck) throw new MiHoYoError('还没绑定米游社账号呢，先发「~扫码绑定」绑定吧～')
  const requested = String(options.name ?? '').trim()
  if (!requested) throw new MiHoYoError('要查哪个绝区零角色呀～ 可以发：~艾莲')
  const name = resolveZzzCharacterName(requested)
  if (!name) throw new MiHoYoError('要查哪个绝区零角色呀～ 可以发：~艾莲')
  const targetRaw = options.targetUid !== undefined && options.targetUid !== null && String(options.targetUid).trim() !== ''
  const targetUid = targetRaw ? String(options.targetUid).trim() : ''
  if (targetRaw && !ZZZ_PROFILE_UID_RE.test(targetUid)) {
    throw new MiHoYoError('UID 好像写得不对哦～ 应该是 8-12 位数字～')
  }

  const own = await ownZzzRole(ctx, binding)
  const uid = targetRaw ? targetUid : String(own.uid)
  const region = targetRaw ? 'prod_gf_cn' : String(own.region || 'prod_gf_cn')
  const { fp, cookieExtra } = await getZzzProfileFp(ctx, own.cookie, own.deviceId)
  if (!fp) throw new MiHoYoError('米游社设备校验没通过，稍后再试试～')
  const state = { cookieExtra }

  let basic
  try {
    basic = await requestProfileApi(ctx, own.cookie, own.deviceId, fp, state, uid, region, 'avatar/basic')
  } catch (err) {
    if (targetRaw && !err?.code) {
      throw new MiHoYoError(`没查到 UID ${uid} 的公开绝区零角色列表哦～ 可能对方没公开战绩或 UID 写错了～`)
    }
    throw err
  }
  const avatars = Array.isArray(basic.avatar_list) ? basic.avatar_list : []
  let hit = avatars.find((a) => a?.name_mi18n === name || a?.full_name_mi18n === name)
  if (!hit) hit = avatars.find((a) => name && (String(a?.name_mi18n || '').includes(name) || String(a?.full_name_mi18n || '').includes(name)))
  if (!hit) {
    if (targetRaw) throw new MiHoYoError(`没在 UID ${uid} 的公开角色里找到「${name}」哦～ 可能对方没有公开这个角色或者名字不对～`)
    throw new MiHoYoError(`没找到绝区零角色「${name}」哦，可能还没抽到或名字不对～`)
  }

  let info
  try {
    info = await requestProfileApi(ctx, own.cookie, own.deviceId, fp, state, uid, region, 'avatar/info', `&id_list[]=${hit.id}&need_wiki=false`)
  } catch (err) {
    if (targetRaw && !err?.code) {
      throw new MiHoYoError(`没查到 UID ${uid} 的「${name}」详情哦～ 可能对方没公开角色详情～`)
    }
    throw err
  }
  const detail = (Array.isArray(info.avatar_list) && info.avatar_list[0]) || {}
  const merged = { ...hit, ...(detail && typeof detail === 'object' && !Array.isArray(detail) ? detail : {}) }
  const cname = String(merged.name_mi18n || name)

  return {
    kind: 'zzz-profile',
    uid,
    region,
    target: targetRaw,
    qq: targetRaw ? '' : String(options.userId || ''),
    nickname: targetRaw ? '' : String(options.nickname || own.nickname || ''),
    level: targetRaw ? 0 : (own.level || 0),
    name: cname,
    data: {},
    avatar: merged,
    generatedAt: options.generatedAt || new Date().toISOString(),
  }
}
