import crypto from 'node:crypto'

export const PASSPORT = 'https://passport-api.mihoyo.com'
export const ROLE_URL = 'https://api-takumi.mihoyo.com/binding/api/getUserGameRolesByCookie?game_biz=hk4e_cn'
export const LUNA_URL = 'https://api-takumi.mihoyo.com/event/luna'
export const QR_SALT = 'xV8v4Qu54lUKrEYFZkJhB8cuOh9Asafs'
export const PASS_SALT = 'JwYDpKvLj6MrMqqYU6jTKF17KNO2PXoS'
export const SIGN_SALT = 'xV8v4Qu54lUKrEYFZkJhB8cuOh9Asafs'
export const GS_SIGN_ACT = 'e202311201442471'
export const HYG_SIGN_ACT = 'e202611241658231'
export const HSR_SIGN_ACT = 'e202304121516551'

const APP_ID = 'bll8iq97cem8'
const UA_OKHTTP = 'okhttp/4.8.0'
const UA_QR = 'Mozilla/5.0 miHoYoBBS/2.90.1 Capture/2.2.0'
const UA_PASS = 'Mozilla/5.0 (Linux; Android 12; Unspecified Device) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/103.0.5060.129 Mobile Safari/537.36 miHoYoBBS/2.106.2'
const UA_SIGN = 'Mozilla/5.0 miHoYoBBS/2.73.1'
const UA_ROLE_SIGN = 'Mozilla/5.0 (Linux; Android 13; XQ-BC52 Build/61.2.A.0.472A; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/111.0.5563.116 Mobile Safari/537.36 miHoYoBBS/2.118.1'

export class MiHoYoError extends Error {
  constructor (message, opts = {}) {
    super(message)
    this.name = 'MiHoYoError'
    if (opts.code !== undefined) this.code = opts.code
    this.fatal = Boolean(opts.fatal)
  }
}

function md5 (s) {
  return crypto.createHash('md5').update(s, 'utf8').digest('hex')
}

function randAlnum (n) {
  const chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789'
  return Array.from(crypto.randomBytes(n), (b) => chars[b % chars.length]).join('')
}

export function genDs (salt, { body = '', query = '', kind = 'numeric' } = {}) {
  const t = Math.floor(Date.now() / 1000)
  const r = kind === 'alnum' ? randAlnum(6) : String(crypto.randomInt(100001, 200001))
  return `${t},${r},${md5(`salt=${salt}&t=${t}&r=${r}&b=${body}&q=${query}`)}`
}

function assertObject (value, fallbackMsg) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new MiHoYoError(fallbackMsg || '米游社返回的数据看不懂，稍后再试试～')
  return value
}

async function fetchJson (ctx, url, init, networkMsg) {
  let res
  try {
    res = await ctx.fetch(url, init)
  } catch {
    throw new MiHoYoError(networkMsg || '米游社连不上，稍后再试试')
  }
  try {
    return assertObject(await res.json(), networkMsg || '米游社返回的数据看不懂，稍后再试试～')
  } catch (err) {
    if (err instanceof MiHoYoError) throw err
    throw new MiHoYoError(networkMsg || '米游社返回的数据看不懂，稍后再试试～')
  }
}

function pick (parts, keys) {
  for (const key of keys) {
    const value = parts[key]
    if (typeof value === 'string' && value.trim()) return value.trim()
  }
  return ''
}

/**
 * 把用户发来的 Cookie 文本变成字段表（保留原值，不打印）。区分大小写按常见小写字段处理。
 */
export function normCookie (text) {
  let raw = String(text || '').trim()
  raw = raw.replace(/^(?:~?\s*原神抽卡记录绑定|#?小鱼抽卡绑定)\s*/, '')
  const re = /(?:^|[^a-z0-9_])(?=(?:ltuid|ltmid|ltoken|stoken|stuid|mid|account_id|cookie_token|login_uid)[a-z0-9_]*\s*=)/i
  const m = re.exec(raw)
  if (m) raw = raw.slice(m.index + m[0].length)
  raw = raw.trim()
  if (/^cookie\s*:/i.test(raw)) raw = raw.replace(/^cookie\s*:/i, '').trim()
  raw = raw.replace(/^["']|["']$/g, '').replace(/\s+/g, ' ')
  const parts = Object.create(null)
  for (const seg of raw.split(';')) {
    const s = seg.trim()
    const i = s.indexOf('=')
    if (i <= 0) continue
    const key = s.slice(0, i).trim()
    let value = s.slice(i + 1).trim()
    if (!/^[a-z0-9_]+$/i.test(key)) continue
    if ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'"))) value = value.slice(1, -1)
    parts[key] = value
  }
  return { raw, parts }
}

export function makeAuthCookie (parts) {
  const uidp = pick(parts, ['stuid', 'ltuid', 'ltuid_v2', 'login_uid', 'account_id', 'account_id_v2'])
  const stoken = pick(parts, ['stoken', 'stoken_v2'])
  const ltoken = pick(parts, ['ltoken', 'ltoken_v2'])
  const mid = pick(parts, ['mid', 'ltmid_v2', 'account_mid_v2'])
  const missing = []
  if (!uidp) missing.push('stuid/ltuid')
  if (!stoken) missing.push('stoken')
  if (!ltoken) missing.push('ltoken')
  if (!mid) missing.push('mid')
  if (missing.length) {
    throw new MiHoYoError(`Cookie 不完整，缺少：${missing.join('、')}。请从米游社登录后复制完整 Cookie 再试～`)
  }
  return {
    uidp,
    mid,
    cookie: `stuid=${uidp}; stoken=${stoken}; ltoken=${ltoken}; mid=${mid}`,
  }
}

function qrHeaders (deviceId, body) {
  return {
    'User-Agent': UA_QR,
    Accept: '*/*',
    'Accept-Language': 'zh-cn',
    'Content-Type': 'application/json; charset=UTF-8',
    DS: genDs(QR_SALT, { body }),
    'x-rpc-app_id': APP_ID,
    'x-rpc-client_type': '3',
    'x-rpc-app_version': '2.90.1',
    'x-rpc-sdk_version': '2.90.1',
    'x-rpc-account_version': '2.90.1',
    'x-rpc-game_biz': 'bbs_cn',
    'x-rpc-device_id': deviceId,
  }
}

async function appExchange (ctx, stoken, mid, dstType, deviceId) {
  const body = JSON.stringify({ dst_token_type: dstType, src_token: { token: stoken, token_type: 1 }, mid })
  const headers = {
    'content-type': 'application/json',
    DS: genDs(PASS_SALT, { body }),
    'User-Agent': UA_PASS,
    'x-rpc-app_version': '2.106.2',
    'x-rpc-client_type': '2',
    'x-rpc-app_id': APP_ID,
    'x-rpc-device_id': deviceId,
    'x-rpc-device_name': 'Mihoyo Capture',
    'x-rpc-device_model': 'Mi 14',
    'x-rpc-game_biz': 'bbs_cn',
    'x-rpc-sdk_version': '2.44.0',
    'x-rpc-account_version': '2.44.0',
    'x-rpc-lifecycle_id': crypto.randomUUID(),
  }
  const j = await fetchJson(ctx, `${PASSPORT}/account/ma-cn-session/app/exchange`, { method: 'POST', headers, body }, '米游社连不上，稍后再试试')
  if (j.retcode !== 0) {
    throw new MiHoYoError(`扫码换票失败（${j.retcode} ${j.message || ''}）`)
  }
  const token = j?.data?.token?.token
  if (!token) throw new MiHoYoError('扫码换票失败：米游社没有返回 token，稍后再试试～')
  return String(token)
}

/** 申请米游社二维码登录：返回本次票据（含 deviceId / ticket / 登录 url）。 */
export async function createQrLogin (ctx) {
  const deviceId = crypto.randomUUID().replaceAll('-', '').toUpperCase()
  const body = '{}'
  const j = await fetchJson(ctx, `${PASSPORT}/account/ma-cn-passport/app/createQRLogin`, {
    method: 'POST', headers: qrHeaders(deviceId, body), body,
  }, '米游社连不上，稍后再试试')
  if (j.retcode !== 0) throw new MiHoYoError(`米游社二维码没生成出来（${j.retcode} ${j.message || ''}）`)
  const data = assertObject(j.data)
  if (!data.url || !data.ticket) throw new MiHoYoError('米游社二维码没生成出来，稍后再试试～')
  return { deviceId, url: String(data.url), ticket: String(data.ticket) }
}

/**
 * 查询扫码状态。pending/scanned/expired/confirmed；confirmed 时顺带完成 token 兑换并返回 Cookie。
 * 扫码 Cookie 只驻留内存并交给调用方保存到插件私有存储，不写日志、不落盘。
 */
export async function queryQrLogin (ctx, { deviceId, ticket }) {
  const body = JSON.stringify({ ticket: String(ticket) })
  const j = await fetchJson(ctx, `${PASSPORT}/account/ma-cn-passport/app/queryQRLoginStatus`, {
    method: 'POST', headers: qrHeaders(deviceId, body), body,
  }, '米游社连不上，稍后再试试')
  const rc = Number(j.retcode)
  const data = j.data && typeof j.data === 'object' ? j.data : {}
  const status = String(data.status || '').toLowerCase()
  if (rc === -3501 || rc === -3505 || status === 'expired') return { status: 'expired' }
  if (rc !== 0) throw new MiHoYoError(`扫码查询失败（${rc} ${j.message || ''}）`)
  if (status === 'created' || status === 'pending') return { status: 'pending' }
  if (status === 'scanned' || status === 'scannedwaitingconfirmation') return { status: 'scanned' }
  if (status !== 'confirmed') return { status: 'pending' }

  const tokens = Array.isArray(data.tokens) ? data.tokens : []
  const tok = tokens.find((t) => t?.token_type === 1 || t?.name === 'stoken_v2' || t?.name === 'stoken')
  const stoken = String(tok?.token || '')
  const user = data.user_info && typeof data.user_info === 'object' ? data.user_info : {}
  const uidp = String(user.aid || user.uid || user.account_id || '')
  const mid = String(user.mid || user.aid || '')
  if (!stoken || !uidp || !mid) {
    throw new MiHoYoError('扫码确认了，但登录信息没拿全，重新发一次「~扫码绑定」试试吧～', { fatal: true })
  }
  let ltoken; let cookieToken
  try {
    ltoken = await appExchange(ctx, stoken, mid, 2, deviceId)
    cookieToken = await appExchange(ctx, stoken, mid, 4, deviceId)
  } catch (err) {
    throw new MiHoYoError(err.message || '扫码换票失败，稍后再试试～', { fatal: true, code: err.code })
  }
  const cookie = [
    `account_id_v2=${uidp}`, `account_mid_v2=${mid}`, `cookie_token_v2=${cookieToken}`,
    `ltmid_v2=${mid}`, `ltoken_v2=${ltoken}`, `ltuid_v2=${uidp}`,
    `account_id=${uidp}`, `ltuid=${uidp}`, `stuid=${uidp}`, `mid=${mid}`,
    `stoken=${stoken}`, `stoken_v2=${stoken}`, `ltoken=${ltoken}`, `cookie_token=${cookieToken}`,
  ].join('; ')
  return { status: 'confirmed', cookie }
}

export function signErrText (j) {
  const code = Number(j?.retcode)
  const msg = String(j?.message || '')
  if ([-100, 10001, 10103].includes(code) || msg.includes('登录')) {
    return '登录态过期了，重新发一次「~扫码绑定」绑定吧～'
  }
  if ([1034, 10035, 10041].includes(code)) {
    return '米游社要验证码，今天先在 App 里手动签一下吧～'
  }
  return `米游社返回异常（${j?.retcode} ${msg}）`
}

/** 用完整 Cookie 取米游社角色列表（原神签到绑定）。 */
export async function queryRoles (ctx, rawCookie) {
  const headers = {
    Cookie: rawCookie,
    'User-Agent': 'okhttp/4.8.0',
    'x-rpc-app_version': '2.70.1',
    'x-rpc-client_type': '5',
    'x-rpc-sys_version': '12',
    'x-rpc-channel': 'mihoyo',
    'x-rpc-device_id': crypto.randomUUID(),
    'x-rpc-device_name': 'Xiaomi',
    'x-rpc-device_model': 'MI 13',
  }
  const j = await fetchJson(ctx, ROLE_URL, { headers }, '米游社连不上，稍后再试试')
  if (Number(j.retcode) !== 0) throw new MiHoYoError(signErrText(j))
  const list = Array.isArray(j?.data?.list) ? j.data.list.filter((r) => r?.game_uid && r?.game_biz === 'hk4e_cn') : []
  if (!list.length) throw new MiHoYoError('这个 Cookie 下没有找到原神角色，确认登录的是国服账号再试试～')
  const role = list.find((r) => r.is_chosen) || list[0]
  const uid = String(role.game_uid || '')
  if (!/^\d+$/.test(uid)) throw new MiHoYoError('这个 Cookie 下没有找到可用的原神角色，确认登录的是国服账号再试试～')
  return {
    uid,
    nickname: String(role.nickname || ''),
    region: String(role.region || 'cn_gf01'),
    count: list.length,
  }
}

/** 用绑定里保存的最小 Cookie（stoken/mid/stuid 等）重新换到签到可用的完整 Cookie。 */
export async function buildFullCookie (ctx, binding) {
  const { parts } = normCookie(binding?.ck || '')
  const stoken = pick(parts, ['stoken', 'stoken_v2'])
  const ltokenOld = pick(parts, ['ltoken', 'ltoken_v2'])
  const mid = pick(parts, ['mid', 'ltmid_v2', 'account_mid_v2'])
  const uidp = pick(parts, ['stuid', 'ltuid', 'ltuid_v2', 'account_id', 'account_id_v2'])
  if (!(stoken && ltokenOld && mid && uidp)) {
    throw new MiHoYoError('登录信息不完整，重新发一次「~扫码绑定」绑定吧～')
  }
  const deviceId = String(binding?.deviceId || crypto.randomUUID())
  let ltoken; let cookieToken
  try {
    ltoken = await appExchange(ctx, stoken, mid, 2, deviceId)
    cookieToken = await appExchange(ctx, stoken, mid, 4, deviceId)
  } catch (err) {
    throw new MiHoYoError(`米游社登录态过期了，重新发一次「~扫码绑定」绑定吧～（${err.message || '换票失败'}）`)
  }
  const cookie = [
    `account_id_v2=${uidp}`, `account_mid_v2=${mid}`, `cookie_token_v2=${cookieToken}`,
    `ltmid_v2=${mid}`, `ltoken_v2=${ltoken}`, `ltuid_v2=${uidp}`,
    `account_id=${uidp}`, `ltuid=${uidp}`, `stuid=${uidp}`, `mid=${mid}`,
    `stoken=${stoken}`, `stoken_v2=${stoken}`, `ltoken=${ltoken}`, `cookie_token=${cookieToken}`,
  ].join('; ')
  return { cookie, deviceId }
}

function lunaHeaders (cookie, deviceId, query, body = '', signgame = 'hk4e') {
  return {
    Cookie: cookie,
    DS: genDs(SIGN_SALT, { body, query, kind: 'alnum' }),
    'x-rpc-signgame': signgame,
    'x-rpc-app_version': '2.73.1',
    'x-rpc-client_type': '5',
    'x-rpc-channel': 'miyousheluodi',
    'x-rpc-platform': 'android',
    'User-Agent': UA_SIGN,
    Referer: 'https://act.mihoyo.com/',
    'X-Requested-With': 'com.mihoyo.hyperion',
    'x-rpc-device_id': deviceId,
  }
}

export async function signRoleList (ctx, cookie, deviceId, biz, signgame) {
  const query = `game_biz=${biz}`
  const headers = {
    Cookie: cookie,
    DS: genDs(SIGN_SALT, { query, kind: 'alnum' }),
    'x-rpc-signgame': signgame,
    'x-rpc-app_version': '2.118.1',
    'x-rpc-client_type': '2',
    'x-rpc-sys_version': '13',
    'x-rpc-channel': 'mihoyo',
    'User-Agent': UA_ROLE_SIGN,
    Referer: 'https://act.mihoyo.com/',
    Origin: 'https://act.mihoyo.com',
    'x-rpc-device_id': deviceId,
  }
  const j = await fetchJson(ctx, `https://api-takumi.mihoyo.com/binding/api/getUserGameRolesByCookie?${query}`, { headers }, '米游社连不上，稍后再试试')
  if (Number(j.retcode) !== 0) throw new MiHoYoError(signErrText(j))
  return Array.isArray(j?.data?.list) ? j.data.list : []
}

async function signLunaDetail (ctx, pathKind, actId, uid, region, signgame, cookie, deviceId) {
  const base = String(pathKind || '').replace(/\/+$/, '')
  const infoQuery = `lang=zh-cn&act_id=${actId}&uid=${uid}&region=${region}`
  const infoPath = base ? `${base}/info` : 'info'
  const j = await fetchJson(ctx, `${LUNA_URL}/${infoPath}?${infoQuery}`, {
    headers: lunaHeaders(cookie, deviceId, infoQuery, '', signgame),
  }, '米游社连不上，稍后再试试')
  if (Number(j.retcode) !== 0) throw new MiHoYoError(signErrText(j))
  const info = j?.data && typeof j.data === 'object' ? j.data : {}
  const days = Number(info.total_sign_day) || 0
  if (info.is_sign) return { text: `今天已经签到过啦（本月累计 ${days} 天）`, day: days }
  const body = JSON.stringify({ act_id: actId, region, uid, lang: 'zh-cn' })
  const signPath = base ? `${base}/sign` : 'sign'
  const j2 = await fetchJson(ctx, `${LUNA_URL}/${signPath}`, {
    method: 'POST',
    headers: { ...lunaHeaders(cookie, deviceId, infoQuery, body, signgame), 'Content-Type': 'application/json', Accept: 'application/json' },
    body,
  }, '签到请求没发出去，稍后再试试')
  if (Number(j2.retcode) === 0) {
    if (j2?.data?.success === 0) return { text: `今天已经签到过啦（本月累计 ${days} 天）`, day: days }
    return { text: `签到成功 ✅（本月累计 ${days + 1} 天）`, day: days + 1 }
  }
  if (Number(j2.retcode) === -5003) return { text: `今天已经签到过啦（本月累计 ${days} 天）`, day: days }
  throw new MiHoYoError(signErrText(j2))
}

async function signLuna (ctx, pathKind, actId, uid, region, signgame, cookie, deviceId) {
  return (await signLunaDetail(ctx, pathKind, actId, uid, region, signgame, cookie, deviceId)).text
}

function pickHsrRole (roles) {
  const list = (Array.isArray(roles) ? roles : []).filter((r) => /^\d+$/.test(String(r?.game_uid || '')))
  if (!list.length) return null
  return list.find((r) => /^(?:prod_gf|prod_official)/.test(String(r?.region || ''))) ||
    list.find((r) => r?.is_chosen) ||
    list[0]
}

/** 查询崩铁签到某一天的奖励（接口异常时返回空串，不影响签到结果）。 */
async function lunaTodayReward (ctx, actId, day, signgame, cookie, deviceId) {
  if (!(Number(day) > 0)) return ''
  const query = `act_id=${actId}&lang=zh-cn`
  const j = await fetchJson(ctx, `${LUNA_URL}/home?${query}`, {
    headers: lunaHeaders(cookie, deviceId, query, '', signgame),
  }, '米游社连不上，稍后再试试')
  if (Number(j.retcode) !== 0) return ''
  const awards = Array.isArray(j?.data?.awards) ? j.data.awards : []
  if (!awards.length) return ''
  const aw = awards[(Number(day) - 1) % awards.length] || {}
  const name = String(aw.name || '')
  if (!name) return ''
  return `${name}×${Number(aw.cnt) || 0}`
}

/** 角色列表没带昵称时，用游戏记录卡接口兜底查崩铁昵称。 */
async function fetchHsrNickname (ctx, cookie, uid) {
  const { parts } = normCookie(cookie)
  const ltuid = pick(parts, ['ltuid', 'stuid', 'ltuid_v2', 'account_id', 'account_id_v2'])
  if (!ltuid) return ''
  const query = `uid=${ltuid}`
  const j = await fetchJson(ctx, `https://api-takumi-record.mihoyo.com/game_record/card/wapi/getGameRecordCard?${query}`, {
    headers: {
      Cookie: cookie,
      DS: genDs(SIGN_SALT, { query, kind: 'alnum' }),
      'x-rpc-app_version': '2.73.1',
      'x-rpc-client_type': '5',
      'x-rpc-channel': 'miyousheluodi',
      'x-rpc-platform': 'android',
      'User-Agent': UA_SIGN,
    },
  }, '米游社连不上，稍后再试试')
  if (Number(j.retcode) !== 0) return ''
  const list = Array.isArray(j?.data?.list) ? j.data.list : []
  const item = list.find((r) => String(r?.game_role_id || '') === String(uid))
  return String(item?.nickname || '')
}

async function signHsr (ctx, cookie, deviceId, role) {
  const uid = String(role.game_uid)
  const region = String(role.region || 'prod_gf_cn')
  const { text, day } = await signLunaDetail(ctx, '', HSR_SIGN_ACT, uid, region, 'hkrpg', cookie, deviceId)
  const nickname = String(role.nickname || '').trim() || await fetchHsrNickname(ctx, cookie, uid).catch(() => '')
  let reward = ''
  try {
    reward = await lunaTodayReward(ctx, HSR_SIGN_ACT, day, 'hkrpg', cookie, deviceId)
  } catch {}
  const extras = []
  if (nickname) extras.push(`开拓者：${nickname}`)
  if (reward) extras.push(`今日奖励：${reward}`)
  return extras.length ? `${text}｜${extras.join('｜')}` : text
}

/** 原神 + 星布谷地 + 崩铁签到，返回多行结果（单边失败不影响另一边）。 */
export async function signAccount (ctx, binding) {
  const { cookie, deviceId } = await buildFullCookie(ctx, binding)
  const lines = []
  try {
    lines.push('原神：' + await signLuna(ctx, 'hk4e', GS_SIGN_ACT, String(binding.uid), String(binding.region || 'cn_gf01'), 'hk4e', cookie, deviceId))
  } catch (err) {
    lines.push('原神：❌ ' + (err?.message || '签到失败'))
  }
  try {
    const roles = (await signRoleList(ctx, cookie, deviceId, 'hyg_cn', 'hyg')).filter((r) => r?.game_uid)
    const role = roles.find((r) => String(r.region || '').startsWith('prod_gf') || String(r.region || '').startsWith('prod_official')) || roles[0]
    if (!role) {
      lines.push('星布谷地：没有找到角色，跳过啦')
    } else {
      lines.push('星布谷地：' + await signLuna(ctx, '', HYG_SIGN_ACT, String(role.game_uid), String(role.region || 'prod_gf_cn'), 'hyg', cookie, deviceId))
    }
  } catch (err) {
    lines.push('星布谷地：❌ ' + (err?.message || '签到失败'))
  }
  try {
    const roles = await signRoleList(ctx, cookie, deviceId, 'hkrpg_cn', 'hkrpg')
    const role = pickHsrRole(roles)
    if (!role) {
      lines.push('崩铁：没有找到角色，跳过啦')
    } else {
      lines.push('崩铁：' + await signHsr(ctx, cookie, deviceId, role))
    }
  } catch (err) {
    lines.push('崩铁：❌ ' + (err?.message || '签到失败'))
  }
  return lines.join('\n')
}
