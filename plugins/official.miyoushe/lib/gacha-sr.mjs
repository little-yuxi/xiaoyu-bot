import { buildFullCookie, signRoleList, signErrText, MiHoYoError } from './mihoyo.mjs'
import { gachaCacheKey } from './gacha.mjs'

export const SR_BADGE_LOGIN_URL = 'https://api-takumi.mihoyo.com/common/badge/v1/login/account'
export const SR_GACHA_ROOT = 'https://act-api-takumi.mihoyo.com/event/rpg_gacha_record'

export const SR_POOLS = Object.freeze([
  { gid: '11', name: '角色活动' },
  { gid: '12', name: '光锥活动' },
  { gid: '1', name: '常驻跃迁' },
  { gid: '2', name: '新手跃迁' },
  { gid: '21', name: '联动角色' },
  { gid: '22', name: '联动光锥' },
])

export const SR_POOL_NAMES = Object.freeze(Object.fromEntries(SR_POOLS.map((p) => [p.gid, p.name])))

export const SR_ALIASES = Object.freeze({
  角色: '11', 角色池: '11', 角色活动: '11',
  光锥: '12', 光锥池: '12', 光锥活动: '12', 武器: '12', 武器池: '12', 武器活动: '12',
  常驻: '1', 常驻池: '1', 常驻跃迁: '1',
  新手: '2', 新手池: '2', 新手跃迁: '2',
  联动: '21', 联动角色: '21', 联动光锥: '22', 联动武器: '22',
})

const LIMITED_GIDS = new Set(['11', '12', '21', '22'])
const defaultSleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))

export function resolveSrPoolArg (text) {
  return SR_ALIASES[String(text ?? '').trim()] || null
}

export function isSrLimitedPool (gid) {
  return LIMITED_GIDS.has(String(gid))
}

function cleanSrRecord (raw) {
  if (!raw || typeof raw !== 'object') return null
  const name = String(raw.name ?? '').trim()
  if (!name) return null
  const pulls = Number(raw.pulls)
  return {
    name,
    item_type: String(raw.item_type ?? ''),
    icon_url: String(raw.icon_url ?? raw.icon ?? ''),
    is_up: Boolean(raw.is_up),
    pulls: Number.isFinite(pulls) ? Math.max(0, Math.trunc(pulls)) : 0,
    id: String(raw.id ?? ''),
  }
}

function asRecords (value) {
  const list = Array.isArray(value) ? value : Array.isArray(value?.records) ? value.records : []
  return list.map(cleanSrRecord).filter(Boolean)
}

function srRecordKey (r) {
  if (r.id) return 'id:' + r.id
  return ['raw', r.name, r.item_type, r.is_up ? '1' : '0', r.pulls].join('|')
}

/**
 * 崩铁小程序接口只返回五星与当前垫抽；缓存保持接口顺序（新→旧），
 * 本次新记录在前面，旧缓存只补本次没翻到的记录，不按时间排序。
 */
export function mergeSrRecords (oldRecords, fetchedRecords) {
  const seen = new Set()
  const out = []
  for (const r of [...asRecords(fetchedRecords), ...asRecords(oldRecords)]) {
    const key = srRecordKey(r)
    if (seen.has(key)) continue
    seen.add(key)
    out.push(r)
  }
  return out
}

export function srComputePoolStats (records, pity, gid, complete = true) {
  const recs = asRecords(records)
  const gidStr = String(gid)
  const fiveCount = recs.length
  const pityN = Math.max(0, Math.trunc(Number(pity) || 0))
  const total = recs.reduce((sum, r) => sum + r.pulls, 0) + pityN
  let wins = 0
  let losses = 0
  if (gidStr === '11') {
    let guaranteed = false
    for (let i = recs.length - 1; i >= 0; i--) {
      if (recs[i].is_up) {
        if (!guaranteed) wins++
        guaranteed = false
      } else {
        losses++
        guaranteed = true
      }
    }
  }
  return {
    gid: gidStr,
    name: SR_POOL_NAMES[gidStr] || '跃迁',
    records: recs,
    fiveCount,
    pity: pityN,
    total,
    wins,
    losses,
    avg: fiveCount ? total / fiveCount : null,
    complete: complete !== false,
  }
}

async function requestObject (ctx, url, init, networkMsg, parseMsg) {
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
  return { json: j, response: res }
}

function absorbCookies (jar, res) {
  const list = typeof res?.headers?.getSetCookie === 'function' ? res.headers.getSetCookie() : []
  for (const raw of list) {
    const pair = String(raw).split(';')[0]
    const eq = pair.indexOf('=')
    if (eq > 0) jar[pair.slice(0, eq).trim()] = pair.slice(eq + 1).trim()
  }
  return jar
}

function cookieHeader (jar) {
  return Object.entries(jar).map(([k, v]) => `${k}=${v}`).join('; ')
}

async function srRequest (ctx, session, extra) {
  const params = new URLSearchParams()
  params.set('badge_region', session.region)
  params.set('badge_uid', session.uid)
  params.set('game_biz', 'hkrpg_cn')
  params.set('region', session.region)
  params.set('uid', session.uid)
  for (const [k, v] of Object.entries(extra || {})) params.set(k, String(v))
  const url = `${SR_GACHA_ROOT}/five_star_list?${params.toString()}`
  const headers = {
    Accept: 'application/json, text/plain, */*',
    Origin: 'https://act.mihoyo.com',
    Referer: 'https://act.mihoyo.com/sr/event/gt-aio/gacha-records/index.html',
    'User-Agent': 'Mozilla/5.0',
    'x-rpc-device_id': session.deviceId,
    'x-rpc-jump_source': 'wechatmp',
    'x-rpc-platform': '4',
  }
  if (session.cookies && Object.keys(session.cookies).length) headers.Cookie = cookieHeader(session.cookies)
  const { json: j, response } = await requestObject(ctx, url, { headers }, '星铁抽卡接口连不上，稍后再试试', '星铁抽卡接口返回的数据看不懂，稍后再试试～')
  absorbCookies(session.cookies || (session.cookies = {}), response)
  if (Number(j.retcode) !== 0) {
    throw new MiHoYoError(`星铁抽卡接口返回异常（${j.retcode} ${j.message || ''}）`)
  }
  return j.data && typeof j.data === 'object' && !Array.isArray(j.data) ? j.data : {}
}

/** 绑定最小 Cookie → 兑换完整 Cookie → 找崩铁角色 → 小程序徽章登录。 */
export async function createSrSession (ctx, binding) {
  if (!binding?.ck) throw new MiHoYoError('还没绑定米游社账号呢，先发「~扫码绑定」绑定吧～')
  const { cookie, deviceId } = await buildFullCookie(ctx, binding)
  const roles = await signRoleList(ctx, cookie, deviceId, 'hkrpg_cn', 'hkrpg')
  const usable = (Array.isArray(roles) ? roles : []).filter((r) => /^\d+$/.test(String(r?.game_uid || '')))
  if (!usable.length) {
    throw new MiHoYoError('这个 Cookie 下面没找到崩铁角色哦～ 确认登录的是有崩铁角色的米游社账号再绑定试试')
  }
  const role = usable.find((r) => r.is_chosen) || usable[0]
  const uid = String(role.game_uid)
  const region = String(role.region || 'prod_gf_cn')
  const nickname = String(role.nickname || binding.nickname || '开拓者')
  const body = JSON.stringify({ uid, region, game_biz: 'hkrpg_cn', lang: 'zh-cn' })
  const { json: j, response } = await requestObject(ctx, SR_BADGE_LOGIN_URL, {
    method: 'POST',
    headers: {
      Cookie: cookie,
      Origin: 'https://act.mihoyo.com',
      Referer: 'https://act.mihoyo.com/',
      Accept: 'application/json, text/plain, */*',
      'Content-Type': 'application/json',
      'User-Agent': 'Mozilla/5.0',
    },
    body,
  }, '崩铁登录接口连不上，稍后再试试', '崩铁登录接口返回的数据看不懂，稍后再试试～')
  if (Number(j.retcode) !== 0) {
    const code = Number(j.retcode)
    if ([-100, 10001, 10103].includes(code)) throw new MiHoYoError(signErrText(j), { fatal: true })
    throw new MiHoYoError(`崩铁登录接口返回异常（${j.retcode} ${j.message || ''}）`)
  }
  // 徽章登录会下发 e_hkrpg_token，后续崩铁抽卡接口必须带上，否则返回 -100。
  const cookies = absorbCookies({}, response)
  return { uid, region, nickname, deviceId, cookies }
}

/** 分页拉取崩铁 five_star_list：五星记录 + 末尾当前垫抽。 */
export async function fetchSrPool (ctx, session, gid, options = {}) {
  const sleep = options.sleep || defaultSleep
  const delayMs = Number.isFinite(options.delayMs) ? Math.max(0, options.delayMs) : 150
  const records = []
  let pity = 0
  let cursor = null
  let complete = true
  for (let page = 0; page < 60; page++) {
    const extra = { gacha_type: String(gid) }
    if (cursor) Object.assign(extra, cursor)
    const data = await srRequest(ctx, session, extra)
    const list = Array.isArray(data.list) ? data.list : []
    for (const raw of list) {
      if (!raw || typeof raw !== 'object') continue
      if (!raw.item || typeof raw.item !== 'object') {
        const n = Number(raw.gacha_count)
        if (Number.isFinite(n)) pity = Math.max(0, Math.trunc(n))
        continue
      }
      records.push({
        name: String(raw.item.name ?? ''),
        item_type: String(raw.item.item_type ?? ''),
        icon_url: String(raw.item.icon ?? ''),
        is_up: Boolean(raw.is_up),
        pulls: Number.isFinite(Number(raw.gacha_count)) ? Math.max(0, Math.trunc(Number(raw.gacha_count))) : 0,
        id: String(raw.id ?? ''),
      })
    }
    if (!data.has_more) break
    const vid = String(data.version_id ?? '')
    const mid = String(data.next_max_id ?? '')
    if (!vid || !mid) break
    cursor = { version_id: vid, max_id: mid }
    if (delayMs) await sleep(delayMs)
    if (page === 59) complete = false
  }
  return { records, pity, complete }
}

async function readCache (ctx, key) {
  try {
    return await ctx.storage.get(key)
  } catch {
    return null
  }
}

async function fetchSrPoolWithCache (ctx, binding, userId, session, gid, options) {
  const fresh = await fetchSrPool(ctx, session, gid, options)
  const key = gachaCacheKey(userId, session.uid, gid)
  const merged = mergeSrRecords(await readCache(ctx, key), fresh.records)
  await ctx.storage.set(key, { records: merged, updatedAt: new Date().toISOString() })
  return srComputePoolStats(merged, fresh.pity, gid, fresh.complete)
}

/** 总览：六池（角色/光锥/常驻/新手/联动角色/联动光锥）。 */
export async function loadSrGachaOverview (ctx, binding, userId, options = {}) {
  const session = await createSrSession(ctx, binding)
  const pools = []
  for (const p of SR_POOLS) {
    pools.push(await fetchSrPoolWithCache(ctx, binding, userId, session, p.gid, options))
  }
  const total = pools.reduce((sum, p) => sum + p.total, 0)
  const fiveTotal = pools.reduce((sum, p) => sum + p.fiveCount, 0)
  const c11 = pools.find((p) => p.gid === '11')
  const wins = c11?.wins || 0
  const losses = c11?.losses || 0
  return {
    kind: 'sr-overview',
    uid: session.uid,
    nickname: session.nickname,
    generatedAt: options.generatedAt || new Date().toISOString(),
    pools,
    summary: {
      total,
      fiveTotal,
      avg: fiveTotal ? total / fiveTotal : null,
      wins,
      losses,
      den: wins + losses,
      seenPools: pools.length,
    },
  }
}

/** 单池：指定 gid 的五星历史与当前垫抽。 */
export async function loadSrGachaPool (ctx, binding, userId, gid, options = {}) {
  const session = await createSrSession(ctx, binding)
  return {
    kind: 'sr-pool',
    uid: session.uid,
    nickname: session.nickname,
    generatedAt: options.generatedAt || new Date().toISOString(),
    pool: await fetchSrPoolWithCache(ctx, binding, userId, session, gid, options),
  }
}
