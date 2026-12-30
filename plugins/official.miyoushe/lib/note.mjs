// 米游社「实时便笺」——体力查询、回满时间与提醒判断。
// 纯数据模块：所有网络请求都通过传入的 ctx.fetch，方便测试替身。
import { buildFullCookie, genDs, signRoleList, MiHoYoError } from './mihoyo.mjs'

const RECORD_API = 'https://api-takumi-record.mihoyo.com'
const APP_VERSION = '2.73.1'
const UA_RECORD = 'Mozilla/5.0 (Linux; Android 13; XQ-BC52 Build/61.2.A.0.472A; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/111.0.5563.116 Mobile Safari/537.36 miHoYoBBS/2.73.1'
// 国服 dailyNote / note 的 DS2 salt（X4）
export const STAMINA_SALT = 'xV8v4Qu54lUKrEYFZkJhB8cuOh9Asafs'
// 只要剩这么点时间就回满，就提醒（秒）
export const STAMINA_ALERT_SECONDS = 30 * 60
const FULL_COOKIE_TTL = 3 * 60 * 60 * 1000
const ROLES_TTL = 12 * 60 * 60 * 1000

export const STAMINA_GAMES = [
  { id: 'gs', name: '原神', unit: '树脂', path: '/game_record/app/genshin/api/dailyNote', referer: 'https://webstatic.mihoyo.com' },
  { id: 'hsr', name: '崩铁', unit: '开拓力', path: '/game_record/app/hkrpg/api/note', referer: 'https://webstatic.mihoyo.com' },
  { id: 'zzz', name: '绝区零', unit: '电量', path: '/event/game_record_zzz/api/zzz/note', referer: 'https://act.mihoyo.com' },
]

export function shanghaiDate (d = new Date()) {
  try {
    const parts = new Intl.DateTimeFormat('en-CA', {
      timeZone: 'Asia/Shanghai', year: 'numeric', month: '2-digit', day: '2-digit',
    }).formatToParts(d)
    const p = Object.fromEntries(parts.map((x) => [x.type, x.value]))
    return `${p.year}-${p.month}-${p.day}`
  } catch {
    return d.toISOString().slice(0, 10)
  }
}

export function shanghaiTime (d = new Date()) {
  try {
    return new Intl.DateTimeFormat('zh-CN', {
      timeZone: 'Asia/Shanghai', hour: '2-digit', minute: '2-digit', hour12: false,
    }).format(d)
  } catch {
    return ''
  }
}

export function formatDuration (seconds) {
  const s = Math.max(0, Math.round(Number(seconds) || 0))
  if (s <= 0) return '已经满啦'
  if (s < 60) return '不到 1 分钟'
  const m = Math.floor(s / 60)
  if (m < 60) return `${m} 分钟`
  const h = Math.floor(m / 60)
  const mm = m % 60
  return mm ? `${h} 小时 ${mm} 分钟` : `${h} 小时`
}

export function noteErrText (j) {
  const code = Number(j?.retcode)
  const msg = String(j?.message || '')
  if ([-100, 10001, 10103].includes(code) || /登录/.test(msg)) {
    return '登录态过期了，重新发一次「~扫码绑定」绑定吧～'
  }
  if ([1034, 10035, 10041, 5003].includes(code)) {
    return '米游社要验证码 / 账号有风险，稍后再试试～'
  }
  if ([-110, 1028].includes(code)) return '米游社说查太快了，稍后再试试～'
  if (code === 10101) return '米游社说今天查的次数太多啦，明天再试试～'
  if (code === 10102) return '游戏数据没公开，去米游社里开一下公开再试试～'
  if (code === 10104) return '不能查别人的便笺哦～'
  return `米游社返回异常（${j?.retcode} ${msg}）`
}

export function isLoginErrorText (text) {
  return /登录态过期|登录.*过期|重新发一次「~扫码绑定」|Cookie 无效/.test(String(text || ''))
}

function num (v) {
  const n = Number(v)
  return Number.isFinite(n) ? n : 0
}

export function parseStaminaNote (gameId, data) {
  const d = data && typeof data === 'object' ? data : {}
  if (gameId === 'gs') {
    return { current: num(d.current_resin), max: num(d.max_resin), recoverSeconds: num(d.resin_recovery_time) }
  }
  if (gameId === 'hsr') {
    return { current: num(d.current_stamina), max: num(d.max_stamina), recoverSeconds: num(d.stamina_recover_time) }
  }
  const e = d.energy && typeof d.energy === 'object' ? d.energy : {}
  const p = e.progress && typeof e.progress === 'object' ? e.progress : {}
  return { current: num(p.current), max: num(p.max), recoverSeconds: num(e.restore) }
}

function pickRole (roles, { preferMain = false } = {}) {
  const list = (Array.isArray(roles) ? roles : []).filter((r) => /^\d+$/.test(String(r?.game_uid || '')))
  if (!list.length) return null
  if (preferMain) {
    const main = list.find((r) => /^(?:prod_gf|prod_official)/.test(String(r?.region || '')))
    if (main) return main
  }
  return list.find((r) => r?.is_chosen) || list[0]
}

function roleOf (list, opts) {
  const pick = pickRole(list, opts)
  if (!pick) return null
  return { uid: String(pick.game_uid), region: String(pick.region || 'prod_gf_cn') }
}

async function cachedFullCookie (ctx, userId, binding) {
  const key = `cache:full-cookie:${userId}`
  const cached = await ctx.storage.get(key)
  if (cached && cached.ck === binding.ck && Date.now() - Number(cached.at || 0) < FULL_COOKIE_TTL) {
    return { cookie: cached.cookie, deviceId: cached.deviceId }
  }
  const built = await buildFullCookie(ctx, binding)
  const deviceId = String(built.deviceId || binding.deviceId || '')
  try {
    await ctx.storage.set(key, { cookie: built.cookie, deviceId, ck: binding.ck, at: Date.now() })
  } catch {}
  return { cookie: built.cookie, deviceId }
}

async function cachedRoles (ctx, userId, cookie, deviceId) {
  const key = `cache:roles:${userId}`
  const cached = await ctx.storage.get(key)
  if (cached && Date.now() - Number(cached.at || 0) < ROLES_TTL) return cached
  const out = { at: Date.now(), hsr: null, zzz: null }
  try {
    out.hsr = roleOf(await signRoleList(ctx, cookie, deviceId, 'hkrpg_cn', 'hkrpg'), { preferMain: true })
  } catch {}
  try {
    out.zzz = roleOf(await signRoleList(ctx, cookie, deviceId, 'nap_cn', 'nap'))
  } catch {}
  try { await ctx.storage.set(key, out) } catch {}
  return out
}

async function fetchStaminaNote (ctx, game, cookie, deviceId, role) {
  const query = `role_id=${role.uid}&server=${role.region}`
  const headers = {
    Cookie: cookie,
    DS: genDs(STAMINA_SALT, { query }),
    'x-rpc-app_version': APP_VERSION,
    'x-rpc-client_type': '5',
    'x-rpc-device_id': deviceId,
    'x-rpc-tool_verison': 'v5.0.1-ys',
    'x-rpc-channel': 'miyousheluodi',
    'x-rpc-platform': 'android',
    'X-Requested-With': 'com.mihoyo.hyperion',
    'User-Agent': UA_RECORD,
    Referer: game.referer,
    Origin: game.referer,
    Accept: 'application/json',
  }
  if (game.id === 'zzz') {
    headers['x-rpc-game_biz'] = 'nap_cn'
    headers['x-rpc-signgame'] = 'zzz'
  }
  let res
  try {
    res = await ctx.fetch(`${RECORD_API}${game.path}?${query}`, { headers })
  } catch {
    throw new MiHoYoError('米游社连不上，稍后再试试～')
  }
  let j
  try {
    j = await res.json()
  } catch {
    throw new MiHoYoError('米游社返回的数据看不懂，稍后再试试～')
  }
  if (Number(j?.retcode) !== 0) {
    const err = new MiHoYoError(noteErrText(j))
    err.code = Number(j?.retcode)
    throw err
  }
  return parseStaminaNote(game.id, j?.data)
}

/**
 * 查一个绑定用户的「原神 / 崩铁 / 绝区零」体力。
 * 返回 [{ id, name, unit, ok, current, max, recoverSeconds, skip?, error? }, ...]
 */
export async function loadStamina (ctx, userId, binding) {
  const { cookie, deviceId } = await cachedFullCookie(ctx, userId, binding)
  const roles = await cachedRoles(ctx, userId, cookie, deviceId)
  const targets = {
    gs: { uid: String(binding.uid || ''), region: String(binding.region || 'cn_gf01') },
    hsr: roles.hsr,
    zzz: roles.zzz,
  }
  const out = []
  for (const game of STAMINA_GAMES) {
    const role = targets[game.id]
    if (!role?.uid) {
      out.push({ id: game.id, name: game.name, unit: game.unit, ok: false, skip: true })
      continue
    }
    try {
      const data = await fetchStaminaNote(ctx, game, cookie, deviceId, role)
      out.push({ id: game.id, name: game.name, unit: game.unit, ok: true, ...data })
    } catch (err) {
      out.push({
        id: game.id,
        name: game.name,
        unit: game.unit,
        ok: false,
        skip: false,
        error: String(err?.message || '查询失败'),
        code: err?.code,
      })
    }
  }
  return out
}
