import test from 'node:test'
import assert from 'node:assert/strict'
import plugin, { bindingKey } from '../plugins/official.miyou/lib/miyoushe.mjs'
import {
  computePoolStats,
  resolvePoolArg,
  mergeGachaRecords,
  isStandardItem,
  fetchGachaPool,
  loadGachaOverview,
  loadGachaPool,
  gachaCacheKey,
} from '../plugins/official.miyou/lib/miyoushe/gacha.mjs'
import { MiHoYoError } from '../plugins/official.miyou/lib/miyoushe/mihoyo.mjs'
import { renderGachaCard } from '../plugins/official.miyou/lib/miyoushe/gacha-render.mjs'

function rec (id, name, rank, time, gid = '301', item_type = rank === '5' ? '角色' : '武器') {
  return { id, name, item_type, rank_type: String(rank), time, gacha_type: gid }
}

function jsonResponse (data) {
  return { ok: true, json: async () => data }
}

function pngSize (buf) {
  assert.equal(buf.subarray(0, 8).toString('hex'), '89504e470d0a1a0a')
  return { width: buf.readUInt32BE(16), height: buf.readUInt32BE(20) }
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

const PRIVATE = { userId: '40001', chatId: '40001', groupId: null, text: '~原神抽卡记录' }

function makeBinding (uid = '10001') {
  return {
    uid,
    nickname: '抽卡测试',
    region: 'cn_gf01',
    ck: 'stuid=9001; stoken=secret-token; ltoken=secret-lt; mid=8001',
    deviceId: 'device-1',
    boundAt: '2026-12-24T00:00:00.000Z',
  }
}

function gachaFetch ({ failAuth = false } = {}) {
  const calls = []
  const fetchImpl = async (url, init = {}) => {
    const u = new URL(String(url))
    calls.push({ url: u, init })
    if (u.pathname === '/binding/api/genAuthKey') {
      if (failAuth) return jsonResponse({ retcode: -100, message: '登录失效，请重新登录' })
      return jsonResponse({ retcode: 0, message: 'OK', data: { authkey: 'authkey-1' } })
    }
    if (u.pathname === '/gacha_info/api/getGachaLog') {
      const gid = u.searchParams.get('gacha_type')
      let list = []
      if (u.searchParams.get('page') === '1') {
        if (gid === '301') list = [rec('a1', '芙宁娜', 5, '2026-01-03 10:00:00', '301', '角色'), rec('a2', '行秋', 4, '2026-01-02 10:00:00', '301', '角色')]
        else if (gid === '302') list = [rec('b1', '雾切之回光', 5, '2026-01-03 10:00:00', '302', '武器'), rec('b2', '匣里灭辰', 4, '2026-01-02 10:00:00', '302', '武器')]
        else if (gid === '200') list = [rec('c1', '迪卢克', 5, '2026-01-03 10:00:00', '200', '角色'), rec('c2', '班尼特', 4, '2026-01-02 10:00:00', '200', '角色')]
      }
      return jsonResponse({ retcode: 0, message: 'OK', data: { list } })
    }
    throw new Error('unexpected fetch: ' + u.pathname)
  }
  return { fetchImpl, calls }
}

test('卡池别名与标准物品判定', () => {
  assert.equal(resolvePoolArg('角色'), '301')
  assert.equal(resolvePoolArg(' 武器池 '), '302')
  assert.equal(resolvePoolArg('常驻祈愿'), '200')
  assert.equal(resolvePoolArg('新手'), '100')
  assert.equal(resolvePoolArg('集录'), '500')
  assert.equal(resolvePoolArg('不存在'), null)
  assert.equal(isStandardItem('301', '迪卢克'), true)
  assert.equal(isStandardItem('301', '芙宁娜'), false)
  assert.equal(isStandardItem('302', '天空之翼'), true)
  assert.equal(isStandardItem('302', '雾切之回光'), false)
  assert.equal(isStandardItem('200', '迪卢克'), false)
})

test('统计：不歪/歪、历史抽数、平均每金与未读完标记', () => {
  const records = [
    rec('r1', '芙宁娜', 5, '2026-01-05 10:00:00'),
    rec('r2', '行秋', 4, '2026-01-05 09:00:00', '301', '角色'),
    rec('r3', '那维莱特', 5, '2026-01-04 10:00:00'),
    rec('r4', '迪卢克', 5, '2026-01-03 10:00:00'),
    rec('r5', '班尼特', 4, '2026-01-03 09:00:00', '301', '角色'),
    rec('r6', '玛薇卡', 5, '2026-01-02 10:00:00'),
    rec('r7', '香菱', 4, '2026-01-02 09:00:00', '301', '角色'),
  ]
  const p = computePoolStats(records, true, '301')
  assert.equal(p.total, 7)
  assert.equal(p.fiveCount, 4)
  assert.equal(p.fourCount, 3)
  assert.equal(p.complete, true)
  assert.equal(p.pity, 0)
  assert.equal(p.pityDisp, '0')
  assert.deepEqual(p.hist.map((h) => h.pulls), [2, 1, 2, 2])
  assert.deepEqual(p.hist.map((h) => h.exact), [true, true, true, true])
  assert.deepEqual(p.hist.map((h) => h.off), [false, false, true, false])
  assert.equal(p.wins, 2)
  assert.equal(p.losses, 1)
  assert.equal(p.avg, 1.75)
  assert.equal(p.totalToFive, 7)
  assert.equal(p.upCount, 3)
  assert.equal(p.perUp, 7 / 3)

  const partial = computePoolStats(records, false, '301')
  assert.equal(partial.complete, false)
  assert.equal(partial.hist.at(-1).exact, false)
  assert.equal(partial.avg, 5 / 3)
  assert.equal(partial.totalToFive, 5)
  assert.equal(partial.upCount, 2)
  assert.equal(partial.perUp, 2.5)
  assert.equal(partial.pityDisp, '0')

  // 没出过金且记录没读完时垫抽显示 7+
  const noGold = computePoolStats(Array.from({ length: 6 }, (_, i) => rec('n' + i, '行秋', 4, '2026-01-01 00:00:00', '200', '角色')), false, '200')
  assert.equal(noGold.fiveCount, 0)
  assert.equal(noGold.pityDisp, '6+')
  assert.equal(noGold.avg, null)
  assert.equal(noGold.perUp, null)
})

test('合并缓存：同 id 覆盖、按时间倒序、去重', () => {
  const old = [
    rec('1', '旧记录', 4, '2026-01-01 10:00:00'),
    rec('2', '旧二', 3, '2026-01-03 10:00:00'),
  ]
  const fresh = [
    rec('2', '新二', 5, '2026-01-03 10:00:00'),
    rec('3', '新三', 4, '2026-01-03 10:00:00'),
  ]
  const merged = mergeGachaRecords(old, fresh)
  assert.deepEqual(merged.map((r) => r.id), ['3', '2', '1'])
  assert.equal(merged[1].name, '新二')
  assert.equal(merged[1].rank_type, '5')
})

test('fetchGachaPool：全页拉取、限流重试、参数顺序与耗尽报错', async () => {
  const calls = []
  let firstCall = true
  const ctx = {
    async fetch (url) {
      calls.push(String(url))
      const u = new URL(String(url))
      if (firstCall) {
        firstCall = false
        return jsonResponse({ retcode: -110, message: '请求过于频繁' })
      }
      const page = u.searchParams.get('page')
      if (page === '1') {
        const list = Array.from({ length: 20 }, (_, i) => rec('L' + (i + 1), '物品' + i, 3, '2026-01-01 00:00:00'))
        return jsonResponse({ retcode: 0, message: 'OK', data: { list } })
      }
      return jsonResponse({
        retcode: 0,
        message: 'OK',
        data: { list: Array.from({ length: 5 }, (_, i) => rec('L' + (21 + i), '物品' + (20 + i), 3, '2025-12-31 00:00:00')) },
      })
    },
  }
  const binding = makeBinding()
  const result = await fetchGachaPool(ctx, 'authkey-1', binding, '301', { delayMs: 0, retryDelayMs: 0, maxAttempts: 3 })
  assert.equal(result.complete, true)
  assert.equal(result.records.length, 25)
  assert.equal(calls.length, 3)
  const first = new URL(calls[0])
  assert.equal(first.searchParams.get('gacha_type'), '301')
  assert.equal(first.searchParams.get('authkey'), 'authkey-1')
  assert.equal(first.searchParams.get('region'), 'cn_gf01')
  assert.equal(first.searchParams.get('size'), '20')
  assert.equal(first.searchParams.get('page'), '1')
  assert.equal(first.searchParams.get('end_id'), '0')
  assert.deepEqual([...first.searchParams.keys()], ['authkey_ver', 'lang', 'gacha_type', 'page', 'size', 'end_id', 'authkey', 'region'])
  const second = new URL(calls[1])
  assert.equal(second.searchParams.get('page'), '1')
  const third = new URL(calls[2])
  assert.equal(third.searchParams.get('page'), '2')
  assert.equal(third.searchParams.get('end_id'), 'L20')

  const always = { async fetch () { return jsonResponse({ retcode: -110, message: '请求过于频繁' }) } }
  await assert.rejects(
    () => fetchGachaPool(always, 'ak', binding, '301', { delayMs: 0, retryDelayMs: 0, maxAttempts: 2 }),
    /喘口气/,
  )
  const bad = { async fetch () { return jsonResponse({ retcode: -999, message: '未知错误' }) } }
  await assert.rejects(
    () => fetchGachaPool(bad, 'ak', binding, '301', { delayMs: 0, retryDelayMs: 0, maxAttempts: 2 }),
    /抽卡接口出错/,
  )
})

test('loadGachaOverview / loadGachaPool：取 authkey、写缓存、汇总与登录失效', async () => {
  const mock = gachaFetch()
  const state = createCtx(mock.fetchImpl)
  const binding = makeBinding()
  const overview = await loadGachaOverview(state.ctx, binding, 'u-1', { delayMs: 0, retryDelayMs: 0 })
  assert.equal(overview.kind, 'overview')
  assert.equal(overview.uid, '10001')
  assert.equal(overview.nickname, '抽卡测试')
  assert.equal(overview.pools.length, 5)
  assert.deepEqual(overview.pools.map((p) => p.gid), ['301', '302', '200', '100', '500'])
  assert.deepEqual(overview.summary, { total: 6, fiveTotal: 3, avg: 2, wins: 1, losses: 0, den: 1, seenPools: 5 })
  assert.ok(state.store.get(gachaCacheKey('u-1', '10001', '301')))
  assert.equal(state.store.get(gachaCacheKey('u-1', '10001', '301')).records.length, 2)
  const authCall = mock.calls.find((c) => c.url.pathname === '/binding/api/genAuthKey')
  assert.equal(authCall.init.method, 'POST')
  assert.match(authCall.init.headers.DS, /^[A-Za-z0-9]+,[A-Za-z0-9]{6},[0-9a-f]{32}$/)
  assert.equal(authCall.init.headers.Cookie, binding.ck)
  assert.equal(JSON.parse(authCall.init.body).game_uid, '10001')
  assert.equal(JSON.parse(authCall.init.body).auth_appid, 'webview_gacha')

  const detail = await loadGachaPool(state.ctx, binding, 'u-1', '200', { delayMs: 0, retryDelayMs: 0 })
  assert.equal(detail.kind, 'pool')
  assert.equal(detail.pool.gid, '200')
  assert.equal(detail.pool.total, 2)
  assert.equal(detail.pool.fiveCount, 1)
  assert.equal(detail.pool.avg, 2)

  const failState = createCtx(gachaFetch({ failAuth: true }).fetchImpl)
  await assert.rejects(
    () => loadGachaOverview(failState.ctx, binding, 'u-1', { delayMs: 0, retryDelayMs: 0 }),
    (err) => err instanceof MiHoYoError && err.fatal === true && /登录态过期/.test(err.message),
  )
  await assert.rejects(() => loadGachaOverview(failState.ctx, null, 'u-1'), /还没绑定米游社账号/)
})

test('渲染：总览、单池详情和无记录卡都是 1200px PNG', () => {
  const binding = makeBinding()
  const pools = [
    ['301', '角色活动祈愿'],
    ['302', '武器活动祈愿'],
    ['200', '常驻祈愿'],
    ['100', '新手祈愿'],
    ['500', '集录祈愿'],
  ].map(([gid, name]) => {
    const records = gid === '500'
      ? []
      : gid === '301'
        ? [
            rec('1', '芙宁娜', 5, '2026-01-05 10:00:00'),
            rec('2', '行秋', 4, '2026-01-04 10:00:00', '301', '角色'),
            rec('3', '迪卢克', 5, '2026-01-03 10:00:00'),
            rec('4', '班尼特', 4, '2026-01-02 10:00:00', '301', '角色'),
          ]
        : [rec(gid + '1', gid === '302' ? '雾切之回光' : '迪卢克', 5, '2026-01-03 10:00:00', gid, gid === '302' ? '武器' : '角色')]
    return { gid, name, ...computePoolStats(records, true, gid) }
  })
  const overview = {
    kind: 'overview',
    uid: '10001',
    nickname: '抽卡测试',
    generatedAt: '2026-12-24T11:30:00+08:00',
    pools,
    summary: { total: 7, fiveTotal: 4, avg: 2, wins: 1, losses: 1, den: 2, seenPools: 5 },
  }
  const overviewPng = renderGachaCard(overview)
  const overviewSize = pngSize(overviewPng)
  assert.equal(overviewSize.width, 1200)
  assert.ok(overviewSize.height > 800)
  assert.ok(overviewPng.length > 10000)

  const detailPng = renderGachaCard({
    kind: 'pool',
    uid: '10001',
    nickname: '抽卡测试',
    generatedAt: '2026-12-24T11:30:00+08:00',
    pool: pools[0],
  })
  const detailSize = pngSize(detailPng)
  assert.equal(detailSize.width, 1200)
  assert.ok(detailSize.height > 900)
  assert.ok(detailPng.length > 10000)
  assert.notEqual(detailPng.toString('base64').slice(0, 500), overviewPng.toString('base64').slice(0, 500))

  const emptyPng = renderGachaCard({
    kind: 'pool',
    uid: '10001',
    nickname: '抽卡测试',
    generatedAt: '2026-12-24T11:30:00+08:00',
    pool: pools[4],
  })
  const emptySize = pngSize(emptyPng)
  assert.equal(emptySize.width, 1200)
  assert.ok(emptySize.height < 900)
})

test('插件指令：原神抽卡记录总览/单池/未知池/未绑定与忙碌锁', async () => {
  const mock = gachaFetch()
  const state = createCtx(mock.fetchImpl)
  await plugin.setup(state.ctx)
  try {
    assert.deepEqual([...state.commands.keys()], ['扫码绑定', '解除绑定', '签到', '自动签到', '体力提醒', '体力', '原神名片', '原神', '原神深渊', '原神剧诗', '原神幽境', '崩铁混沌', '崩铁虚构', '崩铁末日', '崩铁异相', '原神抽卡记录', '崩铁抽卡记录', '星铁抽卡记录', '绝区零抽卡记录', '杏鲍菇名片', '星布谷地名片', '崩铁名片', '星铁名片', '绳匠', '绝区零深渊', '绝区零危局', '绝区零拟境', '绝区零爬塔', '绝区零临界推演', '绝区零启幕编演', '绝区零枯萎苗圃', '绝区零迷失之地', '绝区零迷宫诡域'])
    state.store.set(bindingKey('40001'), makeBinding())

    await state.commands.get('原神抽卡记录').handler({ ...PRIVATE, text: '~原神抽卡记录' }, '')
    assert.equal(state.replies.at(-1).text, '小鱼去翻翻你的抽卡记录，稍等一下～')
    assert.equal(state.images.length, 1)
    assert.equal(state.images[0].image.filename, '原神抽卡记录.png')
    assert.equal(state.images[0].image.contentType, 'image/png')
    assert.equal(pngSize(state.images[0].image.buffer).width, 1200)
    assert.equal(state.replies.filter((r) => /抽卡记录/.test(r.text)).length, 1)

    await state.commands.get('原神抽卡记录').handler({ ...PRIVATE, text: '~原神抽卡记录 角色' }, '角色')
    assert.equal(state.images.length, 2)
    assert.equal(state.images[1].image.filename, '原神抽卡记录.png')
    assert.equal(state.replies.at(-1).text, '小鱼去翻翻你的抽卡记录，稍等一下～')
    for (const reply of state.replies) {
      assert.ok(!/secret-token|secret-lt|stuid=|stoken=|ltoken=/.test(reply.text))
    }

    const before = state.replies.length
    await state.commands.get('原神抽卡记录').handler({ ...PRIVATE, text: '~原神抽卡记录 不存在' }, '不存在')
    assert.equal(state.images.length, 2)
    assert.match(state.replies.at(-1).text, /不认识这个卡池哦/)
    assert.equal(state.replies.length, before + 1)
  } finally {
    await plugin.dispose()
  }

  const unbound = createCtx(async (url) => {
    const u = new URL(String(url))
    if (u.pathname === '/account/ma-cn-passport/app/createQRLogin') {
      return jsonResponse({ retcode: 0, data: { url: 'https://user.mihoyou.com/qr?ticket=abc', ticket: 'abc' } })
    }
    throw new Error('unexpected fetch: ' + u.pathname)
  })
  await plugin.setup(unbound.ctx)
  try {
    await unbound.commands.get('原神抽卡记录').handler({ ...PRIVATE, userId: '40002', text: '~原神抽卡记录' }, '')
    assert.match(unbound.replies[0].text, /还没有绑定米游社 Cookie/)
    assert.equal(unbound.images.length, 1)
    assert.equal(unbound.images[0].image.filename, 'miyoushe-qr.png')
  } finally {
    await plugin.dispose()
  }

  let release
  const gate = new Promise((resolve) => { release = resolve })
  const busy = createCtx(async (url) => {
    const u = new URL(String(url))
    if (u.pathname === '/binding/api/genAuthKey') {
      await gate
      return jsonResponse({ retcode: 0, data: { authkey: 'ak' } })
    }
    if (u.pathname === '/gacha_info/api/getGachaLog') return jsonResponse({ retcode: 0, data: { list: [] } })
    throw new Error('unexpected fetch: ' + u.pathname)
  })
  await plugin.setup(busy.ctx)
  try {
    busy.store.set(bindingKey('40003'), makeBinding())
    const first = busy.commands.get('原神抽卡记录').handler({ ...PRIVATE, userId: '40003', text: '~原神抽卡记录' }, '')
    await new Promise((resolve) => setTimeout(resolve, 10))
    await busy.commands.get('原神抽卡记录').handler({ ...PRIVATE, userId: '40003', text: '~原神抽卡记录' }, '')
    assert.match(busy.replies.at(-1).text, /还在翻抽卡记录/)
    release()
    await first
    assert.equal(busy.images.length, 1)
    assert.match(busy.replies.at(-1).text, /还在翻抽卡记录/)
  } finally {
    await plugin.dispose()
  }
})

test('解除绑定会清掉该用户的抽卡缓存，不影响其他用户', async () => {
  const state = createCtx(gachaFetch().fetchImpl)
  await plugin.setup(state.ctx)
  try {
    state.store.set(bindingKey('40004'), makeBinding())
    state.store.set(gachaCacheKey('40004', '10001', '301'), { records: [], updatedAt: 'x' })
    state.store.set(gachaCacheKey('40005', '10001', '301'), { records: [], updatedAt: 'x' })
    await state.commands.get('解除绑定').handler({ ...PRIVATE, userId: '40004', text: '~解除绑定' }, '')
    assert.match(state.replies.at(-1).text, /已解绑/)
    assert.equal(state.store.has(bindingKey('40004')), false)
    assert.equal(state.store.has(gachaCacheKey('40004', '10001', '301')), false)
    assert.equal(state.store.has(gachaCacheKey('40005', '10001', '301')), true)
  } finally {
    await plugin.dispose()
  }
})
