import crypto from 'node:crypto'
import { buildFullCookie, signRoleList, signErrText, genDs, MiHoYoError } from './mihoyo.mjs'
import { AUTH_SALT, GEN_URL, gachaCacheKey } from './gacha.mjs'

export const ZZZ_GACHA_URL = 'https://public-operation-nap.mihoyo.com/common/gacha_record/api/getGachaLog'
export const ZZZ_GACHA_ID = '2c1f5692fdfbb733a08733f9eb69d32aed1d37'

export const ZZZ_POOLS = Object.freeze([
  { gid: '2001', name: '独家频段' },
  { gid: '3001', name: '音擎频段' },
  { gid: '5001', name: '邦布频段' },
  { gid: '1001', name: '常驻频段' },
  { gid: '12001', name: '独家重映' },
  { gid: '13001', name: '音擎回响' },
])

export const ZZZ_POOL_NAMES = Object.freeze(Object.fromEntries(ZZZ_POOLS.map((p) => [p.gid, p.name])))

export const ZZZ_ALIASES = Object.freeze({
  独家: '2001', 独家频段: '2001', 角色: '2001', 角色池: '2001', 限定: '2001',
  音擎: '3001', 音擎频段: '3001', 武器: '3001', 武器池: '3001',
  邦布: '5001', 邦布频段: '5001', 邦布池: '5001',
  常驻: '1001', 常驻频段: '1001', 常驻池: '1001',
  重映: '12001', 独家重映: '12001',
  回响: '13001', 音擎回响: '13001',
})

const defaultSleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))

export function resolveZzzPoolArg (text) {
  return ZZZ_ALIASES[String(text ?? '').trim()] || null
}

function cleanZzzRecord (raw) {
  if (!raw || typeof raw !== 'object') return null
  const name = String(raw.name ?? '').trim()
  if (!name) return null
  return {
    id: String(raw.id ?? ''),
    name,
    item_type: String(raw.item_type ?? ''),
    rank_type: String(raw.rank_type ?? ''),
    time: String(raw.time ?? ''),
    gacha_type: String(raw.gacha_type ?? ''),
  }
}

function asRecords (value) {
  const list = Array.isArray(value) ? value : Array.isArray(value?.records) ? value.records : []
  return list.map(cleanZzzRecord).filter(Boolean)
}

function zzzRecordKey (r) {
  if (r.id) return 'id:' + r.id
  return [r.time, r.gacha_type, r.name, r.item_type, r.rank_type].join('|')
}

/** 绝区零有完整时间轴：按 id 去重，再按时间（相同时按 id）新→旧排序。 */
export function mergeZzzRecords (oldRecords, fetchedRecords) {
  const map = new Map()
  for (const r of [...asRecords(oldRecords), ...asRecords(fetchedRecords)]) map.set(zzzRecordKey(r), r)
  return [...map.values()].sort((a, b) => {
    if (a.time !== b.time) return a.time < b.time ? 1 : -1
    return String(b.id).localeCompare(String(a.id))
  })
}

export function zzzComputePoolStats (records, complete, gid) {
  const recs = asRecords(records)
  const sIdx = []
  for (let i = 0; i < recs.length; i++) if (Number(recs[i].rank_type) === 4) sIdx.push(i)
  const sCount = sIdx.length
  const completeFlag = complete !== false
  const pity = sCount ? sIdx[0] : recs.length
  const pityDisp = sCount || completeFlag ? String(pity) : `${pity}+`
  const hist = []
  for (let n = 0; n < sIdx.length; n++) {
    const idx = sIdx[n]
    let pulls; let exact
    if (n + 1 < sIdx.length) {
      pulls = sIdx[n + 1] - idx
      exact = true
    } else {
      pulls = recs.length - idx
      exact = completeFlag
    }
    hist.push({
      name: recs[idx].name,
      item_type: recs[idx].item_type,
      pulls,
      exact,
      time: recs[idx].time,
    })
  }
  const exactVals = hist.filter((h) => h.exact).map((h) => h.pulls)
  const avg = exactVals.length ? exactVals.reduce((a, b) => a + b, 0) / exactVals.length : null
  return {
    gid: String(gid),
    name: ZZZ_POOL_NAMES[String(gid)] || '绝区零',
    records: recs,
    total: recs.length,
    sCount,
    pity,
    pityDisp,
    hist,
    avg,
    complete: completeFlag,
  }
}

async function requestJsonObject (ctx, url, init, networkMsg, parseMsg) {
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

/** 绑定 Cookie → 完整 Cookie → 找绝区零角色 → 换绝区零抽卡 authkey。 */
export async function createZzzSession (ctx, binding) {
  if (!binding?.ck) throw new MiHoYoError('还没绑定米游社账号呢，先发「~扫码绑定」绑定吧～')
  const { cookie, deviceId } = await buildFullCookie(ctx, binding)
  const roles = await signRoleList(ctx, cookie, deviceId, 'nap_cn', 'nap')
  const usable = (Array.isArray(roles) ? roles : []).filter(
    (r) => r?.game_biz === 'nap_cn' && /^\d+$/.test(String(r?.game_uid ?? '')),
  )
  if (!usable.length) {
    throw new MiHoYoError('这个 Cookie 下面没找到绝区零角色哦～ 确认登录的是有绝区零角色的米游社账号再绑定试试')
  }
  const role = usable.find((r) => r.is_chosen) || usable[0]
  const uid = String(role.game_uid)
  const region = String(role.region || 'prod_gf_cn')
  const nickname = String(role.nickname || binding.nickname || '绳匠')
  const body = JSON.stringify({
    auth_appid: 'webview_gacha',
    game_biz: 'nap_cn',
    game_uid: uid,
    region,
  })
  const headers = {
    'User-Agent': 'okhttp/4.8.0',
    'Content-Type': 'application/json',
    'x-rpc-app_version': '2.70.1',
    'x-rpc-client_type': '5',
    'x-rpc-sys_version': '12',
    'x-rpc-channel': 'mihoyo',
    'x-rpc-device_id': deviceId || crypto.randomUUID(),
    'x-rpc-device_name': 'Xiaomi',
    'x-rpc-device_model': 'MI 13',
    DS: genDs(AUTH_SALT),
    Cookie: cookie,
    Referer: 'https://app.mihoyo.com',
    Origin: 'https://webstatic.mihoyo.com',
  }
  const j = await requestJsonObject(
    ctx,
    GEN_URL,
    { method: 'POST', headers, body },
    '绝区零抽卡接口连不上，稍后再试试～',
    '绝区零抽卡接口返回的数据看不懂，稍后再试试～',
  )
  const rc = Number(j.retcode)
  const msg = String(j.message || '')
  if (rc !== 0) {
    if ([-100, -10002, 10001, 10103].includes(rc) || msg.includes('登录')) {
      throw new MiHoYoError('米游社登录态过期了，重新发一次「~扫码绑定」绑定吧～', { fatal: true })
    }
    if ([-110, -1, 10304].includes(rc) || /频繁|太多/.test(msg)) {
      throw new MiHoYoError('绝区零抽卡接口在喘口气（查得太频繁），过一会儿再试试～')
    }
    throw new MiHoYoError(`绝区零抽卡接口返回异常（${rc} ${msg}）`)
  }
  const authkey = String(j?.data?.authkey || '')
  if (!authkey) throw new MiHoYoError('米游社没有返回绝区零抽卡凭证，稍后再试试～')
  return { uid, region, nickname, deviceId, cookie, authkey }
}

function zzzBaseGachaType (gid) {
  return gid === '13001' ? '103' : gid === '12001' ? '102' : String(gid)[0]
}

/** 分页拉取一个频段的完整抽卡记录（接口顺序新→旧）。 */
export async function fetchZzzPool (ctx, session, gid, options = {}) {
  const sleep = options.sleep || defaultSleep
  const delayMs = Number.isFinite(options.delayMs) ? Math.max(0, options.delayMs) : 250
  const retryDelayMs = Number.isFinite(options.retryDelayMs) ? Math.max(0, options.retryDelayMs) : 2000
  const maxAttempts = Number.isFinite(options.maxAttempts) ? Math.max(1, options.maxAttempts) : 4
  const maxPages = Number.isFinite(options.maxPages) ? Math.max(1, options.maxPages) : 100
  const gidStr = String(gid)
  const base = zzzBaseGachaType(gidStr)
  const records = []
  let endId = '0'
  let complete = false
  for (let page = 1; page <= maxPages; page++) {
    const query = new URLSearchParams()
    const pairs = [
      ['authkey_ver', '1'],
      ['sign_type', '2'],
      ['auth_appid', 'webview_gacha'],
      ['init_log_gacha_type', gidStr],
      ['init_log_gacha_base_type', base],
      ['gacha_id', ZZZ_GACHA_ID],
      ['timestamp', String(Math.floor(Date.now() / 1000))],
      ['lang', 'zh-cn'],
      ['device_type', 'mobile'],
      ['plat_type', 'ios'],
      ['region', session.region],
      ['authkey', session.authkey],
      ['game_biz', 'nap_cn'],
      ['gacha_type', gidStr],
      ['real_gacha_type', base],
      ['page', String(page)],
      ['size', '20'],
      ['end_id', endId],
    ]
    for (const [k, v] of pairs) query.set(k, v)
    const url = `${ZZZ_GACHA_URL}?${query.toString()}`
    let j = null
    for (let attempt = 0; attempt < maxAttempts; attempt++) {
      let res
      try {
        res = await ctx.fetch(url, { headers: { 'User-Agent': 'okhttp/4.8.0' } })
      } catch {
        if (attempt + 1 < maxAttempts) {
          if (retryDelayMs) await sleep(retryDelayMs)
          continue
        }
        throw new MiHoYoError('绝区零抽卡接口连不上，稍后再试试～')
      }
      try {
        j = await res.json()
      } catch {
        throw new MiHoYoError('绝区零抽卡接口返回的数据看不懂，稍后再试试～')
      }
      if (!j || typeof j !== 'object' || Array.isArray(j)) {
        throw new MiHoYoError('绝区零抽卡接口返回的数据看不懂，稍后再试试～')
      }
      const rc = Number(j.retcode)
      if (rc === 0) break
      const msg = String(j.message || '')
      if ([-110, -1, 10304].includes(rc) || /频繁|太多/.test(msg)) {
        if (attempt + 1 < maxAttempts) {
          j = null
          if (retryDelayMs) await sleep(retryDelayMs)
          continue
        }
        throw new MiHoYoError('绝区零抽卡接口在喘口气（查得太频繁），过一会儿再试试～')
      }
      throw new MiHoYoError(`绝区零抽卡接口返回异常（${rc} ${msg}）`)
    }
    if (!j || Number(j.retcode) !== 0) throw new MiHoYoError('绝区零抽卡接口连不上，稍后再试试～')
    const data = j.data && typeof j.data === 'object' && !Array.isArray(j.data) ? j.data : {}
    const list = Array.isArray(data.list) ? data.list : []
    if (!list.length) {
      complete = true
      break
    }
    for (const raw of list) {
      const rec = cleanZzzRecord(raw)
      if (rec) records.push(rec)
    }
    if (list.length < 20) {
      complete = true
      break
    }
    const lastId = String(list[list.length - 1]?.id ?? '')
    if (!lastId) {
      complete = true
      break
    }
    endId = lastId
    if (page < maxPages && delayMs) await sleep(delayMs)
  }
  return { records, complete }
}

async function readCache (ctx, key) {
  try {
    return await ctx.storage.get(key)
  } catch {
    return null
  }
}

async function fetchZzzPoolWithCache (ctx, binding, userId, session, gid, options) {
  const fresh = await fetchZzzPool(ctx, session, gid, options)
  const key = gachaCacheKey(userId, session.uid, gid)
  const merged = mergeZzzRecords(await readCache(ctx, key), fresh.records)
  await ctx.storage.set(key, { records: merged, updatedAt: new Date().toISOString() })
  return zzzComputePoolStats(merged, fresh.complete, gid)
}

/** 总览：六频段（独家/音擎/邦布/常驻/独家重映/音擎回响）。 */
export async function loadZzzGachaOverview (ctx, binding, userId, options = {}) {
  const session = await createZzzSession(ctx, binding)
  const pools = []
  for (const p of ZZZ_POOLS) {
    pools.push(await fetchZzzPoolWithCache(ctx, binding, userId, session, p.gid, options))
  }
  const total = pools.reduce((sum, p) => sum + p.total, 0)
  const sTotal = pools.reduce((sum, p) => sum + p.sCount, 0)
  return {
    kind: 'zzz-overview',
    uid: session.uid,
    nickname: session.nickname,
    generatedAt: options.generatedAt || new Date().toISOString(),
    pools,
    summary: {
      total,
      sTotal,
      avg: sTotal ? total / sTotal : null,
      rate: total ? sTotal / total * 100 : null,
      seenPools: pools.length,
    },
  }
}

/** 单频段：指定 gid 的 S 级记录、间隔、均抽与当前垫抽。 */
export async function loadZzzGachaPool (ctx, binding, userId, gid, options = {}) {
  const session = await createZzzSession(ctx, binding)
  return {
    kind: 'zzz-pool',
    uid: session.uid,
    nickname: session.nickname,
    generatedAt: options.generatedAt || new Date().toISOString(),
    pool: await fetchZzzPoolWithCache(ctx, binding, userId, session, gid, options),
  }
}
