import crypto from 'node:crypto'
import { genDs, MiHoYoError } from './mihoyo.mjs'

export const AUTH_SALT = 'sjdNFJB7XxyDWGIAk0eTV8AOCfMJmyEo'
export const GEN_URL = 'https://api-takumi.mihoyo.com/binding/api/genAuthKey'
export const GACHA_URL = 'https://public-operation-hk4e.mihoyo.com/gacha_info/api/getGachaLog'

export const POOLS = Object.freeze([
  { gid: '301', name: '角色活动祈愿' },
  { gid: '302', name: '武器活动祈愿' },
  { gid: '200', name: '常驻祈愿' },
  { gid: '100', name: '新手祈愿' },
  { gid: '500', name: '集录祈愿' },
])

export const POOL_NAMES = Object.freeze(Object.fromEntries(POOLS.map((p) => [p.gid, p.name])))

export const POOL_ALIASES = Object.freeze({
  角色: '301', 角色池: '301', 角色活动: '301', 角色活动祈愿: '301',
  武器: '302', 武器池: '302', 武器活动: '302', 武器活动祈愿: '302',
  常驻: '200', 常驻池: '200', 常驻祈愿: '200',
  新手: '100', 新手池: '100', 新手祈愿: '100',
  集录: '500', 集录池: '500', 集录祈愿: '500',
})

const STANDARD_CHARS = new Set(['迪卢克', '琴', '莫娜', '七七', '刻晴', '提纳里', '迪希雅', '梦见月瑞希'])
const STANDARD_WEAPONS = new Set(['天空之刃', '天空之傲', '天空之卷', '天空之翼', '天空之脊', '狼的末路', '阿莫斯之弓', '四风原典', '风鹰剑', '和璞鸢', '磐岩结绿'])

export function resolvePoolArg (text) {
  return POOL_ALIASES[String(text ?? '').trim()] || null
}

export function rankOf (item) {
  const n = Number(item?.rank_type)
  return Number.isFinite(n) ? n : 3
}

export function isStandardItem (gid, name) {
  if (gid === '301') return STANDARD_CHARS.has(name)
  if (gid === '302') return STANDARD_WEAPONS.has(name)
  return false
}

function cleanRecord (it) {
  if (!it || typeof it !== 'object') return null
  const name = String(it.name ?? '').trim()
  if (!name) return null
  return {
    id: String(it.id ?? ''),
    name,
    item_type: String(it.item_type ?? ''),
    rank_type: String(it.rank_type ?? ''),
    time: String(it.time ?? ''),
    gacha_type: String(it.gacha_type ?? ''),
  }
}

function recordsOf (value) {
  const src = Array.isArray(value) ? value : Array.isArray(value?.records) ? value.records : []
  return src.map(cleanRecord).filter(Boolean)
}

function recordKey (r) {
  if (r.id) return 'id:' + r.id
  return [r.time, r.gacha_type, r.name, r.item_type, r.rank_type].join('|')
}

/** 把本地缓存与本次新记录合并去重，新的记录覆盖旧缓存，保持时间倒序。 */
export function mergeGachaRecords (oldRecords, fetchedRecords) {
  const map = new Map()
  for (const r of [...recordsOf(oldRecords), ...recordsOf(fetchedRecords)]) map.set(recordKey(r), r)
  return [...map.values()].sort((a, b) => {
    if (a.time !== b.time) return a.time < b.time ? 1 : -1
    return String(b.id).localeCompare(String(a.id))
  })
}

export function computePoolStats (records, complete, gid) {
  const recs = recordsOf(records)
  const fiveIdx = []
  let fourCount = 0
  for (let i = 0; i < recs.length; i++) {
    const rk = Number(recs[i].rank_type)
    if (rk === 5) fiveIdx.push(i)
    else if (rk === 4) fourCount++
  }
  const fiveCount = fiveIdx.length
  const pity = fiveIdx.length ? fiveIdx[0] : recs.length
  const pityDisp = fiveIdx.length || complete ? String(pity) : `${pity}+`
  const hist = []
  for (let n = 0; n < fiveIdx.length; n++) {
    const idx = fiveIdx[n]
    let pulls; let exact
    if (n + 1 < fiveIdx.length) {
      pulls = fiveIdx[n + 1] - idx
      exact = true
    } else {
      pulls = recs.length - idx
      exact = Boolean(complete)
    }
    const name = recs[idx].name
    hist.push({
      name,
      itemType: recs[idx].item_type,
      time: recs[idx].time,
      pulls,
      exact,
      off: gid === '301' || gid === '302' ? isStandardItem(gid, name) : false,
    })
  }
  const exactPulls = hist.filter((h) => h.exact).map((h) => h.pulls)
  const totalToFive = exactPulls.reduce((a, b) => a + b, 0)
  const avg = exactPulls.length ? totalToFive / exactPulls.length : null
  let wins = 0
  let losses = 0
  if (gid === '301') {
    let guaranteed = false
    for (let n = fiveIdx.length - 1; n >= 0; n--) {
      const name = recs[fiveIdx[n]].name
      if (isStandardItem('301', name)) {
        losses++
        guaranteed = true
      } else {
        if (!guaranteed) wins++
        guaranteed = false
      }
    }
  }
  const upCount = hist.filter((h) => h.exact && !h.off).length
  return {
    gid,
    name: POOL_NAMES[gid] || '抽卡',
    records: recs,
    complete: Boolean(complete),
    total: recs.length,
    fiveCount,
    fourCount,
    pity,
    pityDisp,
    hist,
    avg,
    wins,
    losses,
    totalToFive,
    upCount,
    perUp: upCount ? totalToFive / upCount : null,
  }
}

function authKeyError (j) {
  const rc = Number(j?.retcode)
  const msg = String(j?.message || '')
  if ([-100, -10002, 10001, 10103].includes(rc) || msg.includes('登录')) {
    return new MiHoYoError('米游社登录态过期了，重新发一次「~扫码绑定」绑定吧～', { fatal: true })
  }
  if ([-110, -1, 10304].includes(rc) || /频繁|太多/.test(msg)) {
    return new MiHoYoError('米游社抽卡接口在喘口气（查得太频繁），过一会儿再试试～')
  }
  return new MiHoYoError(`米游社抽卡接口返回异常（${j?.retcode} ${msg}）`)
}

async function requestJson (ctx, url, init, networkMsg) {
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
    throw new MiHoYoError('米游社抽卡接口返回的数据看不懂，稍后再试试～')
  }
  if (!j || typeof j !== 'object' || Array.isArray(j)) throw new MiHoYoError('米游社抽卡接口返回的数据看不懂，稍后再试试～')
  return j
}

/** 用绑定里的最小 Cookie 换抽卡记录查询用的 authkey。 */
export async function genGachaAuthkey (ctx, binding) {
  if (!binding?.ck || !binding?.uid) throw new MiHoYoError('还没绑定米游社账号呢，先发「~扫码绑定」绑定吧～')
  const deviceId = String(binding.deviceId || crypto.randomUUID())
  const body = JSON.stringify({
    auth_appid: 'webview_gacha',
    game_biz: 'hk4e_cn',
    game_uid: String(binding.uid),
    region: String(binding.region || 'cn_gf01'),
  })
  const headers = {
    'User-Agent': 'okhttp/4.8.0',
    'Content-Type': 'application/json',
    'x-rpc-app_version': '2.70.1',
    'x-rpc-client_type': '5',
    'x-rpc-sys_version': '12',
    'x-rpc-channel': 'mihoyo',
    'x-rpc-device_id': deviceId,
    'x-rpc-device_name': 'Xiaomi',
    'x-rpc-device_model': 'MI 13',
    DS: genDs(AUTH_SALT),
    Cookie: String(binding.ck),
    Referer: 'https://app.mihoyo.com',
    Origin: 'https://webstatic.mihoyo.com',
  }
  const j = await requestJson(ctx, GEN_URL, { method: 'POST', headers, body }, '米游社抽卡接口连不上，稍后再试试～')
  if (Number(j.retcode) !== 0) throw authKeyError(j)
  const authkey = String(j?.data?.authkey || '')
  if (!authkey) throw new MiHoYoError('米游社没有返回抽卡凭证，稍后再试试～')
  return authkey
}

const defaultSleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))

/** 拉取一个池子的全部抽卡记录（按接口顺序新→旧），返回规范化记录与是否完整读完。 */
export async function fetchGachaPool (ctx, authkey, binding, gid, options = {}) {
  const sleep = options.sleep || defaultSleep
  const delayMs = Number.isFinite(options.delayMs) ? Math.max(0, options.delayMs) : 250
  const retryDelayMs = Number.isFinite(options.retryDelayMs) ? Math.max(0, options.retryDelayMs) : 2000
  const maxAttempts = Number.isFinite(options.maxAttempts) ? Math.max(1, options.maxAttempts) : 5
  const region = String(binding.region || 'cn_gf01')
  const records = []
  let endId = '0'
  let page = 1
  let complete = false
  const seenEndIds = new Set()
  while (true) {
    const params = new URLSearchParams()
    params.set('authkey_ver', '1')
    params.set('lang', 'zh-cn')
    params.set('gacha_type', gid)
    params.set('page', String(page))
    params.set('size', '20')
    params.set('end_id', endId)
    params.set('authkey', authkey)
    params.set('region', region)
    const url = `${GACHA_URL}?${params.toString()}`
    let j = null
    let lastErr = ''
    for (let attempt = 0; attempt < maxAttempts; attempt++) {
      try {
        const res = await ctx.fetch(url, { headers: { 'User-Agent': 'okhttp/4.8.0' } })
        j = await res.json()
      } catch {
        j = null
        lastErr = '网络开小差'
        if (attempt + 1 < maxAttempts) await sleep(retryDelayMs * (attempt + 1))
        continue
      }
      if (!j || typeof j !== 'object' || Array.isArray(j)) {
        lastErr = '数据异常'
        if (attempt + 1 < maxAttempts) await sleep(retryDelayMs * (attempt + 1))
        continue
      }
      const rc = Number(j.retcode)
      if (rc === 0) break
      const msg = String(j.message || '')
      lastErr = `${j.retcode} ${msg}`
      if ([-110, -1, 10304].includes(rc) || /频繁|太多/.test(msg)) {
        if (attempt + 1 < maxAttempts) await sleep(retryDelayMs * (attempt + 1))
        continue
      }
      break
    }
    if (!j || Number(j.retcode) !== 0) {
      if (/频繁|太多/.test(lastErr)) throw new MiHoYoError('米游社抽卡接口在喘口气（查得太频繁），过一会儿再试试～')
      throw new MiHoYoError('米游社抽卡接口出错，稍后再试～')
    }
    const list = Array.isArray(j?.data?.list) ? j.data.list : []
    if (!list.length) {
      complete = true
      break
    }
    records.push(...list)
    if (list.length < 20) {
      complete = true
      break
    }
    const nextId = String(list[list.length - 1]?.id ?? '')
    if (!nextId || seenEndIds.has(nextId)) {
      complete = true
      break
    }
    seenEndIds.add(nextId)
    endId = nextId
    page++
    if (delayMs) await sleep(delayMs)
  }
  return { records: recordsOf(records), complete }
}

export function gachaCacheKey (userId, uid, gid) {
  return `gacha:v1:${encodeURIComponent(String(userId))}:${encodeURIComponent(String(uid))}:${gid}`
}

async function readCache (ctx, key) {
  try {
    return await ctx.storage.get(key)
  } catch {
    return null
  }
}

async function fetchPoolWithCache (ctx, binding, userId, gid, authkey, options) {
  const fresh = await fetchGachaPool(ctx, authkey, binding, gid, options)
  const key = gachaCacheKey(userId, binding.uid, gid)
  const merged = mergeGachaRecords(await readCache(ctx, key), fresh.records)
  await ctx.storage.set(key, { records: merged, updatedAt: new Date().toISOString() })
  return computePoolStats(merged, fresh.complete, gid)
}

function summarize (pools) {
  const total = pools.reduce((a, p) => a + p.total, 0)
  const fiveTotal = pools.reduce((a, p) => a + p.fiveCount, 0)
  const exactPulls = pools.flatMap((p) => p.hist.filter((h) => h.exact).map((h) => h.pulls))
  const avg = exactPulls.length ? exactPulls.reduce((a, b) => a + b, 0) / exactPulls.length : null
  const c301 = pools.find((p) => p.gid === '301')
  const wins = c301?.wins || 0
  const losses = c301?.losses || 0
  return { total, fiveTotal, avg, wins, losses, den: wins + losses, seenPools: pools.length }
}

function baseView (ctx, binding, userId, generatedAt) {
  return {
    uid: String(binding.uid || ''),
    nickname: String(binding.nickname || '旅行者'),
    generatedAt: generatedAt || new Date().toISOString(),
  }
}

/** 总览：读取五个池子并汇总（与自用 `~原神抽卡记录` 一致）。 */
export async function loadGachaOverview (ctx, binding, userId, options = {}) {
  if (!binding?.ck || !binding?.uid) throw new MiHoYoError('还没绑定米游社账号呢，先发「~扫码绑定」绑定吧～')
  const authkey = await genGachaAuthkey(ctx, binding)
  const pools = await Promise.all(POOLS.map((p) => fetchPoolWithCache(ctx, binding, userId, p.gid, authkey, options)))
  return { kind: 'overview', ...baseView(ctx, binding, userId, options.generatedAt), pools, summary: summarize(pools) }
}

/** 单池详情：读取指定池子的完整记录与累计统计。 */
export async function loadGachaPool (ctx, binding, userId, gid, options = {}) {
  if (!binding?.ck || !binding?.uid) throw new MiHoYoError('还没绑定米游社账号呢，先发「~扫码绑定」绑定吧～')
  const authkey = await genGachaAuthkey(ctx, binding)
  return {
    kind: 'pool',
    ...baseView(ctx, binding, userId, options.generatedAt),
    pool: await fetchPoolWithCache(ctx, binding, userId, gid, authkey, options),
  }
}
