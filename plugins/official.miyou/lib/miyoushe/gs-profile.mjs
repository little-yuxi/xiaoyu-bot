import crypto from 'node:crypto'
import { buildFullCookie, MiHoYoError } from './mihoyo.mjs'
import { CHARACTER_ALIASES } from './character-aliases.mjs'
import { ELEMENT_CN, getCharacterMeta } from './gs-artis.mjs'

export const GS_PROFILE_API = 'https://api-takumi-record.mihoyo.com/game_record/app/genshin/api/'
export const GS_PROFILE_FP_URL = 'https://public-data-api.mihoyo.com/device-fp/api/getFp'
export const GS_PROFILE_SALT = 'xV8v4Qu54lUKrEYFZkJhB8cuOh9Asafs'
export const GS_PROFILE_UA = 'Mozilla/5.0 (Linux; Android 13; XQ-BC52 Build/61.2.A.0.472A; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/111.0.5563.116 Mobile Safari/537.36 miHoYoBBS/2.73.1'
export const GS_PROFILE_UID_RE = /^\d{8,12}$/
const CAPTCHA_CODES = new Set([1034, 10035])
const PROFILE_ALIASES = { 雷神: '雷电将军', 影: '雷电将军' }

function md5 (s) {
  return crypto.createHash('md5').update(String(s), 'utf8').digest('hex')
}

// 角色面板接口沿用自用脚本的 6 位纯数字随机 DS（与 genDs 的 numeric 区间不同）
function profileDs (body = '', query = '') {
  const t = Math.floor(Date.now() / 1000)
  const r = String(crypto.randomInt(0, 1000000)).padStart(6, '0')
  return `${t},${r},${md5(`salt=${GS_PROFILE_SALT}&t=${t}&r=${r}&b=${body}&q=${query}`)}`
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

async function readJson (ctx, url, init, networkMsg, parseMsg) {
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

async function getFp (ctx, cookie, deviceId) {
  const body = fpBody(deviceId)
  let res
  try {
    res = await ctx.fetch(GS_PROFILE_FP_URL, {
      method: 'POST',
      headers: {
        'x-rpc-app_version': '2.73.1',
        'x-rpc-client_type': '5',
        'User-Agent': GS_PROFILE_UA,
        Referer: 'https://act.mihoyo.com/',
        Cookie: cookie,
        DS: profileDs(body),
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
  const fp = String(j?.data?.device_fp || '')
  if (Number(j.retcode) !== 0 || !fp) throw new MiHoYoError('米游社设备校验没通过，稍后再试试～')
  // 设备指纹接口会下发 aliyungf_tc 等 WAF Cookie，后续请求必须带上
  let setCookies = []
  try {
    if (typeof res.headers?.getSetCookie === 'function') setCookies = res.headers.getSetCookie()
    else if (res.headers?.get?.('set-cookie')) setCookies = [res.headers.get('set-cookie')]
  } catch {}
  const extra = setCookies.map((c) => String(c).split(';')[0]).filter(Boolean).join('; ')
  return { fp, cookieExtra: extra }
}

export function resolveGsCharacterName (raw) {
  const name = String(raw ?? '').trim()
  if (!name) return ''
  const key = name.toLowerCase()
  return CHARACTER_ALIASES.gs?.[key] || PROFILE_ALIASES[name] || name
}

/**
 * 解析动态角色面板指令，如 `~甘雨`、`～雷神123456789`。
 * 仅识别 CHARACTER_ALIASES 中归到原神的角色名，其它消息一律返回 null。
 */
export function parseGsProfileRequest (text) {
  const raw = String(text ?? '').trim()
  const pref = /^(?:@\S+\s*)?[~～/！!]\s*([\s\S]+)$/u.exec(raw)
  if (!pref) return null
  const body = pref[1].trim()
  if (!body) return null
  const lower = body.toLowerCase()
  const aliases = CHARACTER_ALIASES.gs || {}
  if (aliases[lower]) return { game: 'gs', name: aliases[lower], targetUid: '' }
  for (let n = 12; n >= 8; n--) {
    if (lower.length <= n) continue
    const tail = lower.slice(-n)
    if (!/^\d+$/.test(tail)) continue
    const head = lower.slice(0, -n).trim()
    if (head && aliases[head]) return { game: 'gs', name: aliases[head], targetUid: tail }
  }
  return null
}

/**
 * 查询原神角色面板。只使用调用者当前绑定，不借用其他人的 Cookie。
 * @param {object} ctx
 * @param {object} binding  { uid, region, ck, deviceId, nickname? }
 * @param {{ name: string, targetUid?: string, userId?: string, nickname?: string, generatedAt?: string }} options
 */
export async function loadGsProfile (ctx, binding, options = {}) {
  if (!binding?.ck) throw new MiHoYoError('还没绑定米游社账号呢，先发「~扫码绑定」绑定吧～')
  const ownUid = String(binding.uid || '')
  const requested = String(options.name ?? '').trim()
  if (!requested) throw new MiHoYoError('要查哪个角色呀～ 可以发：~甘雨')
  const name = resolveGsCharacterName(requested)
  const targetRaw = options.targetUid !== undefined && options.targetUid !== null && String(options.targetUid).trim() !== ''
  const targetUid = targetRaw ? String(options.targetUid).trim() : ''
  if (targetRaw && !GS_PROFILE_UID_RE.test(targetUid)) throw new MiHoYoError('UID 好像写得不对哦～ 应该是 9 位数字～')
  const uid = targetRaw ? targetUid : ownUid
  const ownRegion = String(binding.region || 'cn_gf01')
  const { cookie, deviceId: baseDeviceId } = await buildFullCookie(ctx, binding)
  const did = `Yz-${md5(ownUid).slice(0, 5)}`
  const { fp, cookieExtra } = await getFp(ctx, cookie, did)
  const headers = {
    'x-rpc-app_version': '2.73.1',
    'x-rpc-client_type': '5',
    'User-Agent': GS_PROFILE_UA,
    Referer: 'https://act.mihoyo.com/',
    Origin: 'https://act.mihoyo.com',
    Cookie: cookieExtra ? `${cookie}; ${cookieExtra}` : cookie,
    'x-rpc-device_id': did,
    'x-rpc-device_fp': fp,
    'x-rpc-device_name': 'Sony XQ-BC52',
    'x-rpc-device_model': 'XQ-BC52',
    'x-rpc-csm_source': 'myself',
    'Content-Type': 'application/json',
  }
  const post = async (kind, obj) => {
    const body = JSON.stringify(obj)
    const res = await readJson(ctx, `${GS_PROFILE_API}${kind}`, {
      method: 'POST',
      headers: { ...headers, DS: profileDs(body) },
      body,
    }, '米游社面板接口没连上，稍后再试试～', '米游社面板接口返回异常了，稍后再试试～')
    const ret = Number(res.retcode)
    if (ret !== 0) {
      if (CAPTCHA_CODES.has(ret)) throw new MiHoYoError('米游社面板接口要人机验证了（1034），稍后再试试～', { code: 'captcha' })
      throw new MiHoYoError(`米游社面板接口报错：${res.message || res.retcode}`)
    }
    return res.data && typeof res.data === 'object' && !Array.isArray(res.data) ? res.data : {}
  }

  let region = ownRegion
  let chars = []
  if (targetRaw) {
    for (const rg of [...new Set([ownRegion, 'cn_gf01', 'cn_qd01'])]) {
      try {
        const j = await post('character/list', { role_id: uid, server: rg })
        chars = Array.isArray(j.list) ? j.list : []
      } catch (err) {
        if (err?.code === 'captcha') throw err
        chars = []
        continue
      }
      if (chars.length) { region = rg; break }
    }
    if (!chars.length) {
      throw new MiHoYoError(`没查到 UID ${uid} 的公开角色面板哦～ 可能对方没有公开角色展示、UID 写错了，或者没有这个角色～`)
    }
  } else {
    const j = await post('character/list', { role_id: uid, server: region })
    chars = Array.isArray(j.list) ? j.list : []
  }
  let hit = chars.filter((c) => String(c?.name || '') === name)
  if (!hit.length) hit = chars.filter((c) => String(c?.name || '').includes(name))
  if (!hit.length) {
    if (targetRaw) throw new MiHoYoError(`没在 UID ${uid} 的公开角色里找到「${requested}」哦～ 可能对方没有公开这个角色或者名字不对～`)
    throw new MiHoYoError(`没找到角色「${requested}」哦，可能没抽到或者名字不对～`)
  }
  const charId = hit[0].id
  let detail
  try {
    detail = await post('character/detail', { role_id: uid, server: region, character_ids: [charId] })
  } catch (err) {
    if (err?.code === 'captcha') throw err
    if (targetRaw) throw new MiHoYoError(`没查到 UID ${uid} 的「${requested}」详情哦～ 可能对方没有公开角色详情～`)
    throw err
  }
  const lst = Array.isArray(detail.list) ? detail.list : []
  if (!lst.length) {
    if (targetRaw) throw new MiHoYoError(`没查到 UID ${uid} 的「${requested}」详情哦～ 可能对方没有公开角色详情～`)
    throw new MiHoYoError('没拿到这个角色的详情，可能米游社没公开角色展示～')
  }
  const char = lst[0]
  const base = char.base || {}
  const meta = getCharacterMeta(base.name || name)
  return {
    kind: 'gs-profile',
    uid,
    region,
    target: targetRaw,
    qq: targetRaw ? '' : String(options.userId || ''),
    nickname: targetRaw ? '' : String(options.nickname || ''),
    name: base.name || name,
    element: base.element || '',
    elementCn: ELEMENT_CN[base.element] || '',
    char,
    meta,
    generatedAt: options.generatedAt || new Date().toISOString(),
  }
}

export { PROFILE_ALIASES }
