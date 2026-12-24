import {
  buildFullCookie,
  genDs,
  normCookie,
  signErrText,
  MiHoYoError,
} from './mihoyo.mjs'

export const HYG_API = 'https://api-takumi.mihoyo.com'
export const HYG_RECORD_API = 'https://api-takumi-record.mihoyo.com'
export const HYG_SALT = 'xV8v4Qu54lUKrEYFZkJhB8cuOh9Asafs'

const UA = 'Mozilla/5.0 (Linux; Android 13; XQ-BC52 Build/61.2.A.0.472A; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/111.0.5563.116 Mobile Safari/537.36 miHoYoBBS/2.118.1'
const INVALID_CODES = new Set([-100, 10001, 10103])
const REGION_NAMES = { prod_gf_cn: '露卡之心', prod_qd_cn: '未知区服' }

function headers (cookie, deviceId, query) {
  return {
    Cookie: cookie,
    DS: genDs(HYG_SALT, { query }),
    'x-rpc-app_version': '2.118.1',
    'x-rpc-sys_version': '13',
    'x-rpc-client_type': '2',
    'x-rpc-channel': 'mihoyo',
    'User-Agent': UA,
    Referer: 'https://act.mihoyo.com/',
    Origin: 'https://act.mihoyo.com',
    'x-rpc-device_id': deviceId,
    'x-rpc-device_name': 'Sony XQ-BC52',
    'x-rpc-device_model': 'XQ-BC52',
    'x-rpc-csm_source': 'myself',
  }
}

async function fetchObject (ctx, url, cookie, deviceId, query, networkMsg, parseMsg) {
  let res
  try {
    res = await ctx.fetch(url, { headers: headers(cookie, deviceId, query) })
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

function pickMysUid (binding) {
  let parts = {}
  try {
    parts = normCookie(binding?.ck || '').parts || {}
  } catch {
    parts = {}
  }
  for (const key of ['ltuid', 'ltuid_v2', 'account_id', 'account_id_v2', 'stuid']) {
    if (parts[key]) return String(parts[key])
  }
  return ''
}

async function queryHygRoles (ctx, cookie, deviceId) {
  const query = 'game_biz=hyg_cn'
  const j = await fetchObject(
    ctx,
    `${HYG_API}/binding/api/getUserGameRolesByCookie?${query}`,
    cookie,
    deviceId,
    query,
    '米游社连不上，稍后再试试～',
    '米游社返回的数据看不懂，稍后再试试～',
  )
  const ret = Number(j.retcode)
  if (ret !== 0) {
    if (INVALID_CODES.has(ret)) throw new MiHoYoError(signErrText(j))
    throw new MiHoYoError(`米游社返回异常（${ret} ${String(j.message || '')}）`)
  }
  const list = Array.isArray(j?.data?.list) ? j.data.list : []
  return list.filter((r) => r?.game_biz === 'hyg_cn' && r?.game_uid)
}

async function fetchOptionalData (ctx, path, cookie, deviceId, query) {
  try {
    const j = await fetchObject(
      ctx,
      `${HYG_API}${path}?${query}`,
      cookie,
      deviceId,
      query,
      '米游社连不上，稍后再试试～',
      '米游社返回的数据看不懂，稍后再试试～',
    )
    return Number(j.retcode) === 0 && j.data && typeof j.data === 'object' ? j.data : null
  } catch {
    return null
  }
}

async function fetchHygPublic (ctx, cookie, deviceId, uid) {
  let isPrivate = false
  let privateMsg = ''
  let unbound = false
  for (const region of ['prod_gf_cn', 'prod_qd_cn']) {
    const query = `uid=${uid}&region=${region}`
    let j
    try {
      j = await fetchObject(
        ctx,
        `${HYG_API}/event/game_record_hyg/api/hyg/index?${query}`,
        cookie,
        deviceId,
        query,
        '米游社连不上，稍后再试试～',
        '米游社返回的数据看不懂，稍后再试试～',
      )
    } catch {
      continue
    }
    const ret = Number(j.retcode)
    const msg = String(j.message || '')
    if (ret !== 0) {
      if (ret === -501000 || msg.includes('未公开')) {
        isPrivate = true
        privateMsg = msg
      } else if (ret === 10110) {
        unbound = true
      }
      continue
    }
    const index = j.data && typeof j.data === 'object' ? j.data : {}
    const basic = await fetchOptionalData(ctx, '/event/game_record_hyg/api/hyg/role/basicInfo', cookie, deviceId, query) || {}
    const npc = await fetchOptionalData(ctx, '/event/game_record_hyg/api/hyg/npc/basic', cookie, deviceId, query) || {}
    if (Object.keys(basic).length || (Array.isArray(index.npc_list) && index.npc_list.length) || (index.codex && Object.keys(index.codex).length)) {
      return { index, basic, npc, region }
    }
  }
  if (isPrivate) {
    throw new MiHoYoError(`UID ${uid} 的星布谷地数据没有公开哦～ 米游社返回「${privateMsg || '用户数据未公开'}」，让对方在米游社/星布谷地里把种星人名片数据设为公开后再查就行～`)
  }
  if (unbound) throw new MiHoYoError(`UID ${uid} 没有绑定星布谷地角色哦～ 检查一下是不是填成了别的游戏的 UID～`)
  throw new MiHoYoError(`没查到 UID ${uid} 的公开星布谷地名片哦～ 可能对方没有公开名片、UID 写错了，或者没有这个角色～`)
}

/**
 * 查询星布谷地种星人名片。只使用调用者自己的绑定 Cookie，不借用其他用户的绑定。
 */
export async function loadHygNamecard (ctx, binding, options = {}) {
  if (!binding?.ck) throw new MiHoYoError('还没绑定米游社账号呢，先发「~扫码绑定」绑定吧～')
  const target = options.targetUid !== undefined && options.targetUid !== null && String(options.targetUid).trim() !== ''
  const targetUid = target ? String(options.targetUid).trim() : ''
  if (target && !/^\d{9}$/.test(targetUid)) throw new MiHoYoError('UID 好像写得不对哦～ 应该是 9 位数字～')
  const { cookie, deviceId } = await buildFullCookie(ctx, binding)
  const generatedAt = options.generatedAt || new Date().toISOString()

  if (target) {
    const result = await fetchHygPublic(ctx, cookie, deviceId, targetUid)
    const regionName = REGION_NAMES[result.region] || '未知区服'
    return {
      kind: 'hyg-namecard',
      target: true,
      uid: targetUid,
      region: result.region,
      role: {
        game_uid: targetUid,
        nickname: result.basic?.nickname || '星布谷地种星人',
        region: result.region,
        region_name: regionName,
      },
      index: result.index,
      basic: result.basic,
      npc: result.npc,
      card: {},
      cardStats: {},
      generatedAt,
    }
  }

  const roles = await queryHygRoles(ctx, cookie, deviceId)
  if (!roles.length) throw new MiHoYoError('这个 Cookie 下面还没有星布谷地角色哦～ 先去米游社绑定星布谷地角色再试～')
  const role = roles[0]
  const uid = String(role.game_uid || '')
  const region = String(role.region || 'prod_gf_cn')
  const query = `uid=${uid}&region=${region}`
  const indexJ = await fetchObject(
    ctx,
    `${HYG_API}/event/game_record_hyg/api/hyg/index?${query}`,
    cookie,
    deviceId,
    query,
    '米游社连不上，稍后再试试～',
    '米游社返回的数据看不懂，稍后再试试～',
  )
  if (Number(indexJ.retcode) !== 0) {
    throw new MiHoYoError(`星布谷地数据查询失败（${indexJ.retcode} ${String(indexJ.message || '')}）`)
  }
  const index = indexJ.data && typeof indexJ.data === 'object' ? indexJ.data : {}
  const basic = await fetchOptionalData(ctx, '/event/game_record_hyg/api/hyg/role/basicInfo', cookie, deviceId, query) || {}
  const npc = await fetchOptionalData(ctx, '/event/game_record_hyg/api/hyg/npc/basic', cookie, deviceId, query) || {}

  let card = {}
  const mysUid = pickMysUid(binding)
  if (mysUid) {
    const cq = `uid=${mysUid}`
    try {
      const cj = await fetchObject(
        ctx,
        `${HYG_RECORD_API}/game_record/app/card/wapi/getGameRecordCard?${cq}`,
        cookie,
        deviceId,
        cq,
        '米游社连不上，稍后再试试～',
        '米游社返回的数据看不懂，稍后再试试～',
      )
      const list = Array.isArray(cj?.data?.list) ? cj.data.list : []
      const found = list.find((it) => String(it?.game_id) === '10' && String(it?.game_role_id) === uid)
      if (found) card = found
    } catch {
      card = {}
    }
  }
  const cardStats = {}
  for (const item of Array.isArray(card.data) ? card.data : []) {
    if (item && typeof item === 'object' && item.name) cardStats[String(item.name)] = String(item.value ?? '')
  }

  return {
    kind: 'hyg-namecard',
    target: false,
    uid,
    region,
    role,
    index,
    basic,
    npc,
    card,
    cardStats,
    generatedAt,
  }
}
