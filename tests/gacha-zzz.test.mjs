import test from 'node:test'
import assert from 'node:assert/strict'
import plugin, { bindingKey } from '../plugins/official.miyou/lib/miyoushe.mjs'
import {
  resolveZzzPoolArg,
  mergeZzzRecords,
  zzzComputePoolStats,
  createZzzSession,
  fetchZzzPool,
  loadZzzGachaOverview,
  loadZzzGachaPool,
  ZZZ_POOLS,
} from '../plugins/official.miyou/lib/miyoushe/gacha-zzz.mjs'
import { MiHoYoError } from '../plugins/official.miyou/lib/miyoushe/mihoyo.mjs'
import { gachaCacheKey } from '../plugins/official.miyou/lib/miyoushe/gacha.mjs'
import { renderZzzGachaCard } from '../plugins/official.miyou/lib/miyoushe/gacha-render.mjs'

function jsonResponse (data) {
  return { ok: true, json: async () => data }
}

function zrec (id, name, rank, time, gid = '2001', itemType = '代理人') {
  return { id, name, item_type: itemType, rank_type: String(rank), time, gacha_type: gid }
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

const PRIVATE = { userId: '40001', chatId: '40001', groupId: null, text: '~绝区零抽卡记录' }

function makeBinding () {
  return {
    uid: '20001',
    nickname: '绳匠',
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

function zzzFetch ({ roles, authRetcode = 0, authMessage = '登录失效' } = {}) {
  const calls = []
  const roleList = roles ?? [
    { game_biz: 'nap_cn', game_uid: '20001', nickname: '小号', region: 'prod_gf_cn', is_chosen: false },
    { game_biz: 'nap_cn', game_uid: '20002', nickname: '绳匠', region: 'prod_gf_cn', is_chosen: true },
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
      assert.equal(u.searchParams.get('game_biz'), 'nap_cn')
      return jsonResponse({ retcode: 0, message: 'OK', data: { list: roleList } })
    }
    if (path === '/binding/api/genAuthKey') {
      if (authRetcode) return jsonResponse({ retcode: authRetcode, message: authMessage })
      return jsonResponse({ retcode: 0, message: 'OK', data: { authkey: 'zzz-key' } })
    }
    if (path === '/common/gacha_record/api/getGachaLog') {
      const gid = u.searchParams.get('gacha_type')
      if (gid === '2001') {
        return jsonResponse({
          retcode: 0,
          message: 'OK',
          data: {
            list: [
              { id: '4', name: '雅', item_type: '代理人', rank_type: '4', time: '2026-01-03 10:00:00', gacha_type: '2001' },
              { id: '3', name: '安比', item_type: '代理人', rank_type: '2', time: '2026-01-02 10:00:00', gacha_type: '2001' },
              { id: '2', name: '仪玄', item_type: '代理人', rank_type: '4', time: '2026-01-01 10:00:00', gacha_type: '2001' },
            ],
          },
        })
      }
      if (gid === '3001') {
        return jsonResponse({
          retcode: 0,
          message: 'OK',
          data: {
            list: [
              { id: 'w1', name: '霰落星殿', item_type: '音擎', rank_type: '2', time: '2026-01-02 10:00:00', gacha_type: '3001' },
            ],
          },
        })
      }
      return jsonResponse({ retcode: 0, message: 'OK', data: { list: [] } })
    }
    throw new Error('unexpected fetch: ' + path)
  }
  return { fetchImpl, calls }
}

test('绝区零卡池别名与记录合并', () => {
  assert.equal(resolveZzzPoolArg('独家'), '2001')
  assert.equal(resolveZzzPoolArg('角色池'), '2001')
  assert.equal(resolveZzzPoolArg('音擎'), '3001')
  assert.equal(resolveZzzPoolArg('邦布'), '5001')
  assert.equal(resolveZzzPoolArg('常驻'), '1001')
  assert.equal(resolveZzzPoolArg('重映'), '12001')
  assert.equal(resolveZzzPoolArg('回响'), '13001')
  assert.equal(resolveZzzPoolArg('不存在'), null)
  assert.equal(ZZZ_POOLS.length, 6)

  const old = [zrec('1', '雅', 4, '2026-01-01 10:00:00'), zrec('2', '安比', 2, '2026-01-01 09:00:00')]
  const fresh = [zrec('3', '仪玄', 4, '2026-01-02 10:00:00'), zrec('1', '雅', 4, '2026-01-01 10:00:00')]
  const merged = mergeZzzRecords(old, fresh)
  assert.deepEqual(merged.map((r) => r.id), ['3', '1', '2'])
  assert.equal(merged.find((r) => r.id === '1').name, '雅')
})

test('绝区零统计：S 间隔、垫抽、均抽与未读完标记', () => {
  const records = [
    zrec('4', 'B', 2, '2026-01-04 00:00:00'),
    zrec('3', 'S1', 4, '2026-01-03 00:00:00'),
    zrec('2', 'C', 2, '2026-01-02 00:00:00'),
    zrec('1', 'D', 2, '2026-01-01 00:00:00'),
    zrec('0', 'S2', 4, '2025-12-31 00:00:00'),
  ]
  const p = zzzComputePoolStats(records, true, '2001')
  assert.equal(p.name, '独家频段')
  assert.equal(p.sCount, 2)
  assert.equal(p.pity, 1)
  assert.equal(p.total, 5)
  assert.equal(p.avg, 2)
  assert.equal(p.complete, true)
  assert.deepEqual(p.hist.map((h) => [h.name, h.pulls, h.exact]), [['S1', 3, true], ['S2', 1, true]])

  const partial = zzzComputePoolStats([zrec('3', 'S1', 4, '2026-01-03 00:00:00'), zrec('2', 'C', 2, '2026-01-02 00:00:00')], false, '3001')
  assert.equal(partial.complete, false)
  assert.equal(partial.pityDisp, '0')
  assert.equal(partial.avg, null)
  const noS = zzzComputePoolStats([zrec('2', 'C', 2, '2026-01-02 00:00:00'), zrec('1', 'D', 2, '2026-01-01 00:00:00')], false, '5001')
  assert.equal(noS.sCount, 0)
  assert.equal(noS.pityDisp, '2+')
  assert.equal(noS.avg, null)
})

test('绝区零 fetch：分页、参数顺序、base 映射与接口报错', async () => {
  const calls = []
  const fetchImpl = async (url) => {
    const u = new URL(String(url))
    calls.push(u)
    const gid = u.searchParams.get('gacha_type')
    if (gid === '13001') return jsonResponse({ retcode: 0, message: 'OK', data: { list: [] } })
    const page = u.searchParams.get('page')
    const list = page === '1'
      ? Array.from({ length: 20 }, (_, i) => zrec(`p-${i + 1}`, `音擎${i + 1}`, 2, `2026-01-01 10:${String(i).padStart(2, '0')}:00`, gid, '音擎'))
      : [zrec('p-21', '音擎21', 2, '2026-01-01 09:00:00', gid, '音擎'), zrec('p-22', '音擎22', 2, '2026-01-01 08:00:00', gid, '音擎')]
    return jsonResponse({ retcode: 0, message: 'OK', data: { list } })
  }
  const state = createCtx(fetchImpl)
  const session = { region: 'prod_gf_cn', authkey: 'auth-1' }
  const result = await fetchZzzPool(state.ctx, session, '12001', { delayMs: 0, retryDelayMs: 0 })
  assert.equal(result.complete, true)
  assert.equal(result.records.length, 22)
  assert.equal(calls.length, 2)
  assert.deepEqual([...calls[0].searchParams.keys()], [
    'authkey_ver', 'sign_type', 'auth_appid', 'init_log_gacha_type', 'init_log_gacha_base_type',
    'gacha_id', 'timestamp', 'lang', 'device_type', 'plat_type', 'region', 'authkey',
    'game_biz', 'gacha_type', 'real_gacha_type', 'page', 'size', 'end_id',
  ])
  assert.equal(calls[0].searchParams.get('init_log_gacha_type'), '12001')
  assert.equal(calls[0].searchParams.get('init_log_gacha_base_type'), '102')
  assert.equal(calls[0].searchParams.get('real_gacha_type'), '102')
  assert.equal(calls[0].searchParams.get('game_biz'), 'nap_cn')
  assert.equal(calls[0].searchParams.get('region'), 'prod_gf_cn')
  assert.equal(calls[0].searchParams.get('authkey'), 'auth-1')
  assert.equal(calls[0].searchParams.get('gacha_id'), '2c1f5692fdfbb733a08733f9eb69d32aed1d37')
  assert.equal(calls[0].searchParams.get('page'), '1')
  assert.equal(calls[0].searchParams.get('end_id'), '0')
  assert.equal(calls[1].searchParams.get('page'), '2')
  assert.equal(calls[1].searchParams.get('end_id'), 'p-20')

  const empty = await fetchZzzPool(state.ctx, session, '13001', { delayMs: 0, retryDelayMs: 0 })
  assert.equal(empty.complete, true)
  assert.equal(calls[2].searchParams.get('init_log_gacha_base_type'), '103')
  assert.equal(calls[2].searchParams.get('real_gacha_type'), '103')

  const bad = createCtx(async () => jsonResponse({ retcode: -999, message: 'bad' }))
  await assert.rejects(() => fetchZzzPool(bad.ctx, session, '2001', { delayMs: 0, retryDelayMs: 0 }), /绝区零抽卡接口返回异常/)
  const net = createCtx(async () => { throw new Error('offline') })
  await assert.rejects(() => fetchZzzPool(net.ctx, session, '2001', { delayMs: 0, retryDelayMs: 0 }), /绝区零抽卡接口连不上/)
})

test('绝区零会话、选角色、authkey、缓存与总览/单池', async () => {
  const mock = zzzFetch()
  const state = createCtx(mock.fetchImpl)
  const binding = makeBinding()
  const now = '2026-12-24T12:00:00.000Z'
  const overview = await loadZzzGachaOverview(state.ctx, binding, 'u-1', { delayMs: 0, retryDelayMs: 0, generatedAt: now })
  assert.equal(overview.kind, 'zzz-overview')
  assert.equal(overview.uid, '20002')
  assert.equal(overview.nickname, '绳匠')
  assert.deepEqual(overview.pools.map((p) => p.gid), ['2001', '3001', '5001', '1001', '12001', '13001'])
  assert.equal(overview.pools[0].total, 3)
  assert.equal(overview.pools[0].sCount, 2)
  assert.equal(overview.pools[0].avg, 1.5)
  assert.equal(overview.pools[1].total, 1)
  assert.equal(overview.pools[1].sCount, 0)
  assert.deepEqual(overview.summary, { total: 4, sTotal: 2, avg: 2, rate: 50, seenPools: 6 })
  assert.equal(state.store.get(gachaCacheKey('u-1', '20002', '2001')).records.length, 3)
  assert.equal(state.store.get(gachaCacheKey('u-1', '20002', '3001')).records.length, 1)

  const authCall = mock.calls.find((c) => c.url.pathname === '/binding/api/genAuthKey')
  assert.deepEqual(JSON.parse(authCall.init.body), {
    auth_appid: 'webview_gacha',
    game_biz: 'nap_cn',
    game_uid: '20002',
    region: 'prod_gf_cn',
  })
  assert.match(authCall.init.headers.DS, /^\d+,\d+,[0-9a-f]{32}$/)
  assert.match(authCall.init.headers.Cookie, /ltoken_v2=ltoken-x/)
  assert.match(authCall.init.headers.Cookie, /cookie_token_v2=cookie-x/)
  const firstGacha = mock.calls.find((c) => c.url.pathname === '/common/gacha_record/api/getGachaLog')
  assert.equal(firstGacha.url.searchParams.get('authkey'), 'zzz-key')

  const detail = await loadZzzGachaPool(state.ctx, binding, 'u-1', '2001', { delayMs: 0, retryDelayMs: 0 })
  assert.equal(detail.kind, 'zzz-pool')
  assert.equal(detail.pool.gid, '2001')
  assert.equal(detail.pool.name, '独家频段')
  assert.equal(detail.pool.records.length, 3)
})

test('绝区零会话错误：无角色、登录失效、频繁与未绑定', async () => {
  const binding = makeBinding()
  const noRoles = createCtx(zzzFetch({ roles: [] }).fetchImpl)
  await assert.rejects(() => createZzzSession(noRoles.ctx, binding), /没找到绝区零角色/)

  const expired = createCtx(zzzFetch({ authRetcode: -100 }).fetchImpl)
  await assert.rejects(
    () => createZzzSession(expired.ctx, binding),
    (err) => err instanceof MiHoYoError && err.fatal === true && /登录态过期/.test(err.message),
  )
  const rate = createCtx(zzzFetch({ authRetcode: -110, authMessage: '请求太频繁' }).fetchImpl)
  await assert.rejects(() => createZzzSession(rate.ctx, binding), /喘口气/)
  await assert.rejects(() => createZzzSession(noRoles.ctx, null), /还没绑定米游社账号/)
})

test('渲染：绝区零总览与单频段都是 1200px PNG', () => {
  const now = '2026-12-24T12:00:00.000Z'
  const records = [
    zrec('4', '雅', 4, '2026-01-03 10:00:00'),
    zrec('3', '安比', 2, '2026-01-02 10:00:00'),
    zrec('2', '仪玄', 4, '2026-01-01 10:00:00'),
  ]
  const p2001 = zzzComputePoolStats(records, true, '2001')
  const empty = (gid) => zzzComputePoolStats([], true, gid)
  const pools = [p2001, empty('3001'), empty('5001'), empty('1001'), empty('12001'), empty('13001')]
  const overview = {
    kind: 'zzz-overview',
    uid: '20002',
    nickname: '绳匠',
    generatedAt: now,
    pools,
    summary: { total: 3, sTotal: 2, avg: 1.5, rate: 66.666, seenPools: 6 },
  }
  const overviewPng = renderZzzGachaCard(overview)
  const os = pngSize(overviewPng)
  assert.equal(os.width, 1200)
  assert.ok(os.height > 1000)
  assert.ok(overviewPng.length > 10000)

  const poolPng = renderZzzGachaCard({ kind: 'zzz-pool', uid: '20002', nickname: '绳匠', generatedAt: now, pool: p2001 })
  const ps = pngSize(poolPng)
  assert.equal(ps.width, 1200)
  assert.ok(ps.height > 600)
  assert.ok(ps.height < os.height)
  assert.ok(poolPng.length > 10000)
  assert.notEqual(overviewPng.toString('base64').slice(0, 300), poolPng.toString('base64').slice(0, 300))
  assert.throws(() => renderZzzGachaCard(null), /缺少绝区零抽卡数据/)
})

test('插件指令：绝区零抽卡记录总览/单频段/未知频段', async () => {
  const mock = zzzFetch()
  const state = createCtx(mock.fetchImpl)
  await plugin.setup(state.ctx)
  try {
    assert.deepEqual([...state.commands.keys()], [
      '扫码绑定', '解除绑定', '签到', '自动签到', '体力提醒', '体力', '原神名片', '原神', '原神深渊', '原神剧诗', '原神幽境', '崩铁混沌', '崩铁虚构', '崩铁末日', '崩铁异相', '原神抽卡记录', '崩铁抽卡记录', '星铁抽卡记录', '绝区零抽卡记录', '杏鲍菇名片', '星布谷地名片', '崩铁名片', '星铁名片', '绳匠', '绝区零深渊', '绝区零危局', '绝区零拟境', '绝区零爬塔', '绝区零临界推演', '绝区零启幕编演', '绝区零枯萎苗圃', '绝区零迷失之地', '绝区零迷宫诡域',
    ])
    state.store.set(bindingKey('40001'), makeBinding())

    await state.commands.get('绝区零抽卡记录').handler({ ...PRIVATE, text: '~绝区零抽卡记录' }, '')
    assert.equal(state.replies.at(-1).text, '小鱼去翻翻绝区零抽卡记录，稍等一下～')
    assert.equal(state.images.at(-1).image.filename, '绝区零抽卡记录.png')
    assert.equal(pngSize(state.images.at(-1).image.buffer).width, 1200)
    assert.match(state.images.at(-1).image.contentType, /image\/png/)

    await state.commands.get('绝区零抽卡记录').handler({ ...PRIVATE, text: '~绝区零抽卡记录 音擎' }, '音擎')
    assert.equal(state.replies.at(-1).text, '小鱼去翻翻绝区零抽卡记录，稍等一下～')
    assert.equal(state.images.at(-1).image.filename, '绝区零抽卡记录.png')

    const beforeImages = state.images.length
    await state.commands.get('绝区零抽卡记录').handler({ ...PRIVATE, text: '~绝区零抽卡记录 不存在' }, '不存在')
    assert.match(state.replies.at(-1).text, /不认识这个卡池/)
    assert.equal(state.images.length, beforeImages)
  } finally {
    await plugin.dispose()
  }
})
