import test from 'node:test'
import assert from 'node:assert/strict'
import plugin, { bindingKey } from '../plugins/official.miyou/lib/miyoushe.mjs'
import {
  resolveSrPoolArg,
  isSrLimitedPool,
  mergeSrRecords,
  srComputePoolStats,
  createSrSession,
  fetchSrPool,
  loadSrGachaOverview,
  loadSrGachaPool,
} from '../plugins/official.miyou/lib/miyoushe/gacha-sr.mjs'
import { MiHoYoError } from '../plugins/official.miyou/lib/miyoushe/mihoyo.mjs'
import { gachaCacheKey } from '../plugins/official.miyou/lib/miyoushe/gacha.mjs'
import { renderSrGachaCard } from '../plugins/official.miyou/lib/miyoushe/gacha-render.mjs'

function jsonResponse (data) {
  return { ok: true, json: async () => data }
}

function rec (id, name, isUp, pulls, itemType = '角色') {
  return { name, item_type: itemType, icon_url: '', is_up: isUp, pulls, id }
}

function createCtx (fetchImpl, config = {}) {
  const commands = new Map()
  const events = new Map()
  const replies = []
  const images = []
  const store = new Map()
  const ctx = {
    config: { pollIntervalMs: 100000, pollMax: 1, qrTtlMs: 5000, qrPixelSize: 240, ...config },
    command (name, def) { commands.set(name, { name, ...def }) },
    on (event, handler) {
      const list = events.get(event) || []
      list.push(handler)
      events.set(event, list)
    },
    async reply (message, text) { replies.push({ message, text: String(text) }) },
    async sendImage (message, image) { images.push({ message, image }) },
    storage: {
      async get (k) { return store.get(k) },
      async set (k, v) { store.set(k, v) },
      update (k, fn, fallback) {
        const next = fn(store.has(k) ? store.get(k) : fallback)
        if (next === undefined) store.delete(k)
        else store.set(k, next)
        return next
      },
      async delete (k) { store.delete(k) },
      async keys () { return [...store.keys()] },
    },
    fetch: fetchImpl,
    logger: { info () {}, warn () {}, error () {}, debug () {} },
  }
  return { ctx, commands, events, replies, images, store }
}

const PRIVATE = { userId: '40001', chatId: '40001', groupId: null, text: '~崩铁抽卡记录' }

function makeBinding (uid = '10001') {
  return {
    uid,
    nickname: '开拓者',
    region: 'prod_gf_cn',
    ck: 'stuid=9001; stoken=secret-token; ltoken=secret-lt; mid=8001',
    deviceId: 'device-1',
    boundAt: '2026-12-24T00:00:00.000Z',
  }
}

function pngSize (buf) {
  assert.equal(buf.subarray(0, 8).toString('hex'), '89504e470d0a1a0a')
  return { width: buf.readUInt32BE(16), height: buf.readUInt32BE(20) }
}

function srListResponse (u) {
  const gid = u.searchParams.get('gacha_type')
  const maxId = u.searchParams.get('max_id')
  if (gid === '11') {
    if (maxId === 'P2') {
      return jsonResponse({
        retcode: 0,
        message: 'OK',
        data: {
          list: [
            { item: { name: '知更鸟', item_type: '角色', icon: 'c' }, is_up: true, gacha_count: '30', id: '3' },
            { gacha_count: '15' },
          ],
          has_more: false,
        },
      })
    }
    return jsonResponse({
      retcode: 0,
      message: 'OK',
      data: {
        list: [
          { item: { name: '流萤', item_type: '角色', icon: 'a' }, is_up: true, gacha_count: '40', id: '1' },
          { item: { name: '杰帕德', item_type: '角色', icon: 'b' }, is_up: false, gacha_count: '20', id: '2' },
        ],
        has_more: true,
        version_id: 'v1',
        next_max_id: 'P2',
      },
    })
  }
  if (gid === '12') {
    return jsonResponse({
      retcode: 0,
      message: 'OK',
      data: {
        list: [{ item: { name: '梦应归于何处', item_type: '光锥', icon: 'w' }, is_up: true, gacha_count: '5', id: 'w1' }],
        has_more: false,
      },
    })
  }
  return jsonResponse({ retcode: 0, message: 'OK', data: { list: [], has_more: false } })
}

function srFetch ({ roles, badgeRetcode = 0, poolRetcode = 0 } = {}) {
  const calls = []
  const roleList = roles ?? [
    { game_biz: 'hkrpg_cn', game_uid: '10001', nickname: '开拓者', region: 'prod_gf_cn', is_chosen: true },
    { game_biz: 'hkrpg_cn', game_uid: '10002', nickname: '小号', region: 'prod_gf_cn', is_chosen: false },
  ]
  const fetchImpl = async (url, init = {}) => {
    const u = new URL(String(url))
    calls.push({ url: u, init })
    const path = u.pathname
    if (path === '/account/ma-cn-session/app/exchange') {
      const body = JSON.parse(init.body)
      return jsonResponse({ retcode: 0, message: 'OK', data: { token: { token: body.dst_token_type === 2 ? 'ltoken-x' : 'cookie-x' } } })
    }
    if (path === '/binding/api/getUserGameRolesByCookie') {
      assert.equal(u.searchParams.get('game_biz'), 'hkrpg_cn')
      return jsonResponse({ retcode: 0, message: 'OK', data: { list: roleList } })
    }
    if (path === '/common/badge/v1/login/account') {
      if (badgeRetcode) return jsonResponse({ retcode: badgeRetcode, message: '登录失效' })
      return {
        ...jsonResponse({ retcode: 0, message: 'OK', data: {} }),
        headers: {
          getSetCookie: () => [
            'e_hkrpg_token=mock-badge-token; Path=/',
            'aliyungf_tc=mock-ali; Path=/',
          ],
        },
      }
    }
    if (path === '/event/rpg_gacha_record/five_star_list') {
      if (poolRetcode) return jsonResponse({ retcode: poolRetcode, message: '抽卡接口错误' })
      return srListResponse(u)
    }
    if (path === '/account/ma-cn-passport/app/createQRLogin') {
      return jsonResponse({ retcode: 0, message: 'OK', data: { url: 'https://user.mihoyou.com/qr?ticket=abc', ticket: 'abc' } })
    }
    throw new Error('unexpected fetch: ' + path)
  }
  return { fetchImpl, calls }
}

test('崩铁卡池别名与有限池判定', () => {
  assert.equal(resolveSrPoolArg('角色'), '11')
  assert.equal(resolveSrPoolArg('角色池'), '11')
  assert.equal(resolveSrPoolArg('光锥'), '12')
  assert.equal(resolveSrPoolArg('武器活动'), '12')
  assert.equal(resolveSrPoolArg('常驻'), '1')
  assert.equal(resolveSrPoolArg('新手跃迁'), '2')
  assert.equal(resolveSrPoolArg('联动'), '21')
  assert.equal(resolveSrPoolArg('联动武器'), '22')
  assert.equal(resolveSrPoolArg('不存在'), null)
  assert.equal(isSrLimitedPool('11'), true)
  assert.equal(isSrLimitedPool('12'), true)
  assert.equal(isSrLimitedPool('21'), true)
  assert.equal(isSrLimitedPool('1'), false)
  assert.equal(isSrLimitedPool('2'), false)
})

test('崩铁合并缓存保持新到旧顺序，统计按 11 池倒序算不歪', () => {
  const old = [rec('1', '流萤', true, 75), rec('2', '杰帕德', false, 80), rec('9', '旧记录', true, 10)]
  const fresh = [rec('3', '知更鸟', true, 40), rec('1', '流萤', true, 75)]
  const merged = mergeSrRecords(old, fresh)
  assert.deepEqual(merged.map((r) => r.id), ['3', '1', '2', '9'])
  assert.equal(merged[1].pulls, 75)

  const records = [rec('1', '流萤', true, 40), rec('2', '杰帕德', false, 20), rec('3', '知更鸟', true, 30)]
  const p = srComputePoolStats(records, 15, '11', false)
  assert.equal(p.gid, '11')
  assert.equal(p.fiveCount, 3)
  assert.equal(p.total, 105)
  assert.equal(p.avg, 35)
  assert.equal(p.wins, 1)
  assert.equal(p.losses, 1)
  assert.equal(p.complete, false)
  assert.equal(p.records.length, 3)
  const w = srComputePoolStats([rec('w1', '梦应归于何处', true, 5, '光锥')], 0, '12')
  assert.equal(w.wins, 0)
  assert.equal(w.losses, 0)
  assert.equal(w.total, 5)
  assert.equal(w.complete, true)
})

test('崩铁 fetchSrPool：分页、垫抽、参数顺序与报错', async () => {
  const mock = srFetch()
  const state = createCtx(mock.fetchImpl)
  const session = { uid: '10001', region: 'prod_gf_cn', deviceId: 'device-1' }
  const result = await fetchSrPool(state.ctx, session, '11', { delayMs: 0 })
  assert.equal(result.complete, true)
  assert.equal(result.pity, 15)
  assert.deepEqual(result.records.map((r) => r.name), ['流萤', '杰帕德', '知更鸟'])
  const calls = mock.calls.filter((c) => c.url.pathname === '/event/rpg_gacha_record/five_star_list')
  assert.equal(calls.length, 2)
  assert.deepEqual([...calls[0].url.searchParams.keys()], ['badge_region', 'badge_uid', 'game_biz', 'region', 'uid', 'gacha_type'])
  assert.equal(calls[0].url.searchParams.get('badge_region'), 'prod_gf_cn')
  assert.equal(calls[0].url.searchParams.get('badge_uid'), '10001')
  assert.equal(calls[0].url.searchParams.get('game_biz'), 'hkrpg_cn')
  assert.equal(calls[1].url.searchParams.get('version_id'), 'v1')
  assert.equal(calls[1].url.searchParams.get('max_id'), 'P2')
  assert.equal(calls[0].init.headers['x-rpc-jump_source'], 'wechatmp')

  const bad = createCtx(async () => jsonResponse({ retcode: -999, message: 'bad' }))
  await assert.rejects(() => fetchSrPool(bad.ctx, session, '11', { delayMs: 0 }), /星铁抽卡接口返回异常/)
  const net = createCtx(async () => { throw new Error('offline') })
  await assert.rejects(() => fetchSrPool(net.ctx, session, '11', { delayMs: 0 }), /星铁抽卡接口连不上/)
})

test('崩铁会话、徽章登录、总览汇总与缓存', async () => {
  const mock = srFetch()
  const state = createCtx(mock.fetchImpl)
  const binding = makeBinding()
  const overview = await loadSrGachaOverview(state.ctx, binding, 'u-1', { delayMs: 0 })
  assert.equal(overview.kind, 'sr-overview')
  assert.equal(overview.uid, '10001')
  assert.equal(overview.nickname, '开拓者')
  assert.deepEqual(overview.pools.map((p) => p.gid), ['11', '12', '1', '2', '21', '22'])
  assert.equal(overview.pools[0].fiveCount, 3)
  assert.equal(overview.pools[0].total, 105)
  assert.equal(overview.pools[0].pity, 15)
  assert.equal(overview.pools[0].complete, true)
  assert.deepEqual(overview.summary, { total: 110, fiveTotal: 4, avg: 27.5, wins: 1, losses: 1, den: 2, seenPools: 6 })
  assert.equal(state.store.get(gachaCacheKey('u-1', '10001', '11')).records.length, 3)
  assert.equal(state.store.get(gachaCacheKey('u-1', '10001', '12')).records.length, 1)

  const exchangeCalls = mock.calls.filter((c) => c.url.pathname === '/account/ma-cn-session/app/exchange')
  assert.equal(exchangeCalls.length, 2)
  assert.deepEqual(exchangeCalls.map((c) => JSON.parse(c.init.body).dst_token_type).sort(), [2, 4])
  assert.match(exchangeCalls[0].url.href, /^https:\/\/passport-api\.mihoyo\.com\//)
  const badge = mock.calls.find((c) => c.url.pathname === '/common/badge/v1/login/account')
  assert.deepEqual(JSON.parse(badge.init.body), { uid: '10001', region: 'prod_gf_cn', game_biz: 'hkrpg_cn', lang: 'zh-cn' })
  assert.match(badge.init.headers.Cookie, /ltoken_v2=ltoken-x/)
  assert.match(badge.init.headers.Cookie, /cookie_token_v2=cookie-x/)
  const firstGacha = mock.calls.find((c) => c.url.pathname === '/event/rpg_gacha_record/five_star_list')
  assert.match(firstGacha.init.headers.Cookie, /e_hkrpg_token=mock-badge-token/)
  assert.match(firstGacha.init.headers.Cookie, /aliyungf_tc=mock-ali/)

  const detail = await loadSrGachaPool(state.ctx, binding, 'u-1', '12', { delayMs: 0 })
  assert.equal(detail.kind, 'sr-pool')
  assert.equal(detail.pool.gid, '12')
  assert.equal(detail.pool.name, '光锥活动')
  assert.equal(detail.pool.fiveCount, 1)
  assert.equal(detail.pool.records[0].name, '梦应归于何处')
})

test('崩铁会话错误：无角色、登录失效与未绑定', async () => {
  const binding = makeBinding()
  const noRoles = createCtx(srFetch({ roles: [] }).fetchImpl)
  await assert.rejects(() => createSrSession(noRoles.ctx, binding), /没找到崩铁角色/)

  const expired = createCtx(srFetch({ badgeRetcode: -100 }).fetchImpl)
  await assert.rejects(
    () => createSrSession(expired.ctx, binding),
    (err) => err instanceof MiHoYoError && err.fatal === true && /登录态过期/.test(err.message),
  )
  await assert.rejects(() => createSrSession(expired.ctx, null), /还没绑定米游社账号/)
})

test('渲染：崩铁总览与单池都是 1200px PNG', () => {
  const now = '2026-12-24T12:00:00.000Z'
  const records = [rec('1', '流萤', true, 40), rec('2', '杰帕德', false, 20), rec('3', '知更鸟', true, 30)]
  const p11 = srComputePoolStats(records, 15, '11')
  const p12 = srComputePoolStats([rec('w1', '梦应归于何处', true, 5, '光锥')], 0, '12')
  const empty = (gid) => srComputePoolStats([], 0, gid)
  const pools = [p11, p12, empty('1'), empty('2'), empty('21'), empty('22')]
  const overview = {
    kind: 'sr-overview',
    uid: '10001',
    nickname: '开拓者',
    generatedAt: now,
    pools,
    summary: { total: 110, fiveTotal: 4, avg: 27.5, wins: 1, losses: 1, den: 2, seenPools: 6 },
  }
  const overviewPng = renderSrGachaCard(overview)
  const os = pngSize(overviewPng)
  assert.equal(os.width, 1200)
  assert.ok(os.height > 1000)
  assert.ok(overviewPng.length > 10000)

  const poolPng = renderSrGachaCard({ kind: 'sr-pool', uid: '10001', nickname: '开拓者', generatedAt: now, pool: p11 })
  const ps = pngSize(poolPng)
  assert.equal(ps.width, 1200)
  assert.ok(ps.height > 700)
  assert.ok(ps.height < os.height)
  assert.ok(poolPng.length > 10000)
  assert.notEqual(overviewPng.toString('base64').slice(0, 300), poolPng.toString('base64').slice(0, 300))
  assert.throws(() => renderSrGachaCard(null), /缺少崩铁抽卡数据/)
})

test('插件指令：崩铁抽卡记录与星铁别名、总览/单池/未知池/未绑定', async () => {
  const mock = srFetch()
  const state = createCtx(mock.fetchImpl)
  await plugin.setup(state.ctx)
  try {
    assert.deepEqual([...state.commands.keys()], ['扫码绑定', '解除绑定', '签到', '自动签到', '体力提醒', '体力', '原神名片', '原神', '原神深渊', '原神剧诗', '原神幽境', '崩铁混沌', '崩铁虚构', '崩铁末日', '崩铁异相', '原神抽卡记录', '崩铁抽卡记录', '星铁抽卡记录', '绝区零抽卡记录', '杏鲍菇名片', '星布谷地名片', '崩铁名片', '星铁名片', '绳匠', '绝区零深渊', '绝区零危局', '绝区零拟境', '绝区零爬塔', '绝区零临界推演', '绝区零启幕编演', '绝区零枯萎苗圃', '绝区零迷失之地', '绝区零迷宫诡域'])
    state.store.set(bindingKey('40001'), makeBinding())

    await state.commands.get('崩铁抽卡记录').handler({ ...PRIVATE, text: '~崩铁抽卡记录' }, '')
    assert.equal(state.replies.at(-1).text, '小鱼去翻翻崩铁抽卡记录，稍等一下～')
    assert.equal(state.images.at(-1).image.filename, '崩铁抽卡记录.png')
    assert.equal(pngSize(state.images.at(-1).image.buffer).width, 1200)
    assert.match(state.images.at(-1).image.contentType, /image\/png/)

    await state.commands.get('星铁抽卡记录').handler({ ...PRIVATE, text: '~星铁抽卡记录 光锥' }, '光锥')
    assert.equal(state.images.at(-1).image.filename, '崩铁抽卡记录.png')
    assert.equal(state.replies.at(-1).text, '小鱼去翻翻崩铁抽卡记录，稍等一下～')

    const beforeImages = state.images.length
    await state.commands.get('崩铁抽卡记录').handler({ ...PRIVATE, text: '~崩铁抽卡记录 不存在' }, '不存在')
    assert.match(state.replies.at(-1).text, /不认识这个卡池/)
    assert.equal(state.images.length, beforeImages)
  } finally {
    await plugin.dispose()
  }

  const qrMock = srFetch({ roles: [] })
  const unbound = createCtx(qrMock.fetchImpl)
  await plugin.setup(unbound.ctx)
  try {
    await unbound.commands.get('崩铁抽卡记录').handler({ ...PRIVATE, userId: '40002', text: '~崩铁抽卡记录' }, '')
    assert.match(unbound.replies[0].text, /还没有绑定米游社 Cookie/)
    assert.equal(unbound.images[0].image.filename, 'miyoushe-qr.png')
  } finally {
    await plugin.dispose()
  }
})
