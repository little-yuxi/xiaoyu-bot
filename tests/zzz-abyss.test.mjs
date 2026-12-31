import test from 'node:test'
import assert from 'node:assert/strict'
import plugin, { bindingKey } from '../plugins/official.miyou/lib/miyoushe.mjs'
import {
  loadZzzAbyss,
  normalizeZzzAbyssPeriod,
  hasZzzAbyssData,
  zzzAbyssNoDataText,
  ZZZ_ABYSS_API,
  ZZZ_ABYSS_ENDPOINT,
  ZZZ_ABYSS_FP_URL,
} from '../plugins/official.miyou/lib/miyoushe/zzz-abyss.mjs'
import { buildZzzAbyssView, renderZzzAbyss } from '../plugins/official.miyou/lib/miyoushe/zzz-abyss-render.mjs'
import { MiHoYoError } from '../plugins/official.miyou/lib/miyoushe/mihoyo.mjs'

function jsonResponse (data) {
  return { ok: true, json: async () => data }
}

function createCtx (fetchImpl) {
  const commands = new Map()
  const events = new Map()
  const replies = []
  const images = []
  const store = new Map()
  const ctx = {
    config: { pollIntervalMs: 100000, pollMax: 1, qrTtlMs: 5000, qrPixelSize: 240 },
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
      async delete (k) { store.delete(k) },
      async keys () { return [...store.keys()] },
    },
    fetch: fetchImpl,
    logger: { info () {}, warn () {}, error () {}, debug () {} },
  }
  return { ctx, commands, events, replies, images, store }
}

function permissiveCtx (mock) {
  return createCtx(mock.fetchImpl)
}

function makeBinding (overrides = {}) {
  return {
    uid: '123456789',
    nickname: '绳匠',
    region: 'prod_gf_cn',
    ck: 'stuid=9001; stoken=secret-token; ltoken=secret-lt; mid=8001',
    deviceId: 'xxxxxxxx-xxxx-4xxx-8xxx-xxxxxxxxxxxx',
    boundAt: '2026-12-24T00:00:00.000Z',
    ...overrides,
  }
}

function sampleRole (overrides = {}) {
  return {
    game_biz: 'nap_cn',
    game_uid: '123456789',
    nickname: '绳匠',
    region: 'prod_gf_cn',
    level: 55,
    is_chosen: true,
    ...overrides,
  }
}

function tm (month, day, hour = 4, minute = 0) {
  return { year: 2026, month, day, hour, minute, second: 0 }
}

function avatar (id, level = 60, rarity = 'S') {
  return { id, level, rarity, element_type: 2, rank: 0, role_square_url: 'https://example.invalid/a.png' }
}

function sampleAbyssData (overrides = {}) {
  return {
    hadal_ver: 'v2',
    nick_name: '绝区零玩家',
    ...overrides,
    hadal_info_v2: {
      zone_id: 1,
      hadal_begin_time: tm(12, 11),
      hadal_end_time: tm(12, 25, 3, 59),
      pass_fifth_floor: true,
      brief: { cur_period_zone_layer_count: 5, score: 100915, rank_percent: 6013, rating: 'S+', max_score: 150000 },
      fitfh_layer_detail: {
        layer_challenge_info_list: [1, 2, 3].map((i) => ({
          layer_id: i,
          rating: 'S',
          score: i === 1 ? 33363 : 40002,
          max_score: 50000,
          challenge_time: tm(12, 11, 17, 39 + i),
          buffer: { title: '熔锋焚骨' },
          avatar_list: [avatar(101), avatar(102), avatar(103)],
          buddy: { id: 201, level: 60, rarity: 'A' },
        })),
      },
      fourth_layer_detail: {
        rating: 'S',
        challenge_time: tm(12, 11, 17, 39),
        buffer: { title: '熔锋焚骨' },
        layer_challenge_info_list: [1, 2].map((i) => ({
          layer_id: i,
          rating: 'S',
          challenge_time: tm(12, 11, 17, 39),
          avatar_list: [avatar(101), avatar(102), avatar(103)],
          buddy: { id: 201, level: 60, rarity: 'A' },
        })),
      },
      ...(overrides.hadal_info_v2 || {}),
    },
  }
}

function zzzAbyssFetch ({
  roles = [sampleRole()],
  data = sampleAbyssData(),
  retcode = 0,
  message = 'OK',
  fpRetcode = 0,
} = {}) {
  const calls = []
  const fetchImpl = async (url, init = {}) => {
    const u = new URL(String(url))
    calls.push({ url: u, init })
    if (u.pathname === '/account/ma-cn-session/app/exchange') {
      return jsonResponse({ retcode: 0, message: 'OK', data: { token: { token: 'cookie-x' } } })
    }
    if (u.pathname === '/binding/api/getUserGameRolesByCookie') {
      return jsonResponse({ retcode: 0, message: 'OK', data: { list: roles } })
    }
    if (u.pathname === '/device-fp/api/getFp') {
      if (fpRetcode) return jsonResponse({ retcode: fpRetcode, message: 'bad fp' })
      return jsonResponse({ retcode: 0, message: 'OK', data: { device_fp: 'fp-123' } })
    }
    if (u.pathname.endsWith(`/api/zzz/${ZZZ_ABYSS_ENDPOINT}`)) {
      if (retcode) return jsonResponse({ retcode, message })
      return jsonResponse({ retcode: 0, message: 'OK', data })
    }
    throw new Error('unexpected fetch: ' + u.pathname)
  }
  return { fetchImpl, calls }
}

function pngSize (buf) {
  assert.equal(buf.length > 8, true)
  assert.equal(buf.subarray(0, 8).toString('hex'), '89504e470d0a1a0a')
  return { width: buf.readUInt32BE(16), height: buf.readUInt32BE(20) }
}

const PRIVATE = { userId: '40001', chatId: '40001', groupId: null, text: '~绝区零深渊' }

test('式舆防卫战参数：周期别名与数据判断', () => {
  assert.equal(normalizeZzzAbyssPeriod(''), 'current')
  assert.equal(normalizeZzzAbyssPeriod('本期'), 'current')
  assert.equal(normalizeZzzAbyssPeriod('1'), 'current')
  assert.equal(normalizeZzzAbyssPeriod('上期'), 'prev')
  assert.equal(normalizeZzzAbyssPeriod('历史'), 'prev')
  assert.equal(normalizeZzzAbyssPeriod('2'), 'prev')
  assert.equal(normalizeZzzAbyssPeriod('乱写'), null)
  assert.equal(zzzAbyssNoDataText('prev'), '上期还没有式舆防卫战记录')
  assert.equal(hasZzzAbyssData({ hadal_info_v2: {} }), false)
  assert.equal(hasZzzAbyssData({ hadal_info_v2: { brief: { score: 1 } } }), true)
  assert.equal(hasZzzAbyssData({ hadal_info_v2: { fourth_layer_detail: { layer_challenge_info_list: [{}] } } }), true)
  assert.equal(hasZzzAbyssData(null), false)
})

test('式舆防卫战查询：只用自己的绑定，带齐 FP、DS 与 schedule_type', async () => {
  const mock = zzzAbyssFetch()
  const state = permissiveCtx(mock)
  const now = '2026-12-24T15:00:00.000Z'
  const info = await loadZzzAbyss(state.ctx, makeBinding(), { generatedAt: now })
  assert.equal(info.kind, 'zzz-abyss')
  assert.equal(info.uid, '123456789')
  assert.equal(info.target, false)
  assert.equal(info.period, 'current')
  assert.equal(info.scheduleType, 1)
  assert.equal(info.nickname, '绳匠')
  assert.equal(info.level, 55)
  assert.equal(info.data.hadal_info_v2.brief.score, 100915)
  assert.equal(info.generatedAt, now)

  assert.equal(mock.calls.filter((c) => c.url.href === ZZZ_ABYSS_FP_URL).length, 1)
  const fpCall = mock.calls.find((c) => c.url.href === ZZZ_ABYSS_FP_URL)
  assert.match(fpCall.init.headers.DS, /^\d+,\d+,[0-9a-f]{32}$/)
  assert.equal(JSON.parse(fpCall.init.body).device_id, 'XXXXXXXX-XXXX-4XXX-8XXX-XXXXXXXXXXXX')

  const roleCall = mock.calls.find((c) => c.url.pathname === '/binding/api/getUserGameRolesByCookie')
  assert.equal(roleCall.url.searchParams.get('game_biz'), 'nap_cn')
  assert.equal(roleCall.init.headers['x-rpc-signgame'], 'nap')

  const hadalCall = mock.calls.find((c) => c.url.pathname.endsWith(`/api/zzz/${ZZZ_ABYSS_ENDPOINT}`))
  assert.equal(hadalCall.url.href, `${ZZZ_ABYSS_API}${ZZZ_ABYSS_ENDPOINT}?lang=zh-cn&role_id=123456789&server=prod_gf_cn&schedule_type=1`)
  assert.match(hadalCall.init.headers.DS, /^\d+,\d+,[0-9a-f]{32}$/)
  assert.equal(hadalCall.init.headers['x-rpc-device_fp'], 'fp-123')
  assert.equal(hadalCall.init.headers.Cookie.includes('ltoken_v2=cookie-x'), true)
})

test('式舆防卫战查询：上期与指定 UID 走公开接口，不借 Cookie、不调角色列表', async () => {
  const mock = zzzAbyssFetch({ data: sampleAbyssData({ nick_name: '公开绳匠' }) })
  const state = permissiveCtx(mock)
  const info = await loadZzzAbyss(state.ctx, makeBinding(), { period: '上期', targetUid: '987654321' })
  assert.equal(info.target, true)
  assert.equal(info.uid, '987654321')
  assert.equal(info.region, 'prod_gf_cn')
  assert.equal(info.nickname, '公开绳匠')
  assert.equal(info.level, null)
  assert.equal(info.period, 'prev')
  assert.equal(info.scheduleType, 2)
  assert.equal(mock.calls.some((c) => c.url.pathname === '/binding/api/getUserGameRolesByCookie'), false)
  const hadalCall = mock.calls.find((c) => c.url.pathname.endsWith(`/api/zzz/${ZZZ_ABYSS_ENDPOINT}`))
  assert.equal(hadalCall.url.searchParams.get('role_id'), '987654321')
  assert.equal(hadalCall.url.searchParams.get('server'), 'prod_gf_cn')
  assert.equal(hadalCall.url.searchParams.get('schedule_type'), '2')
})

test('式舆防卫战查询：参数、验证码、登录态、角色、未公开、旧版与网络错误', async () => {
  const ok = permissiveCtx(zzzAbyssFetch())
  await assert.rejects(() => loadZzzAbyss(ok.ctx, null), /还没绑定米游社账号/)
  await assert.rejects(() => loadZzzAbyss(ok.ctx, makeBinding(), { period: '随便' }), /只分本期和上期/)
  await assert.rejects(() => loadZzzAbyss(ok.ctx, makeBinding(), { targetUid: '123' }), /8-12 位数字/)

  const captcha = permissiveCtx(zzzAbyssFetch({ retcode: 1034, message: '需要验证码' }))
  await assert.rejects(() => loadZzzAbyss(captcha.ctx, makeBinding()), /人机验证/)
  const invalid = permissiveCtx(zzzAbyssFetch({ retcode: -100, message: '登录失效' }))
  await assert.rejects(() => loadZzzAbyss(invalid.ctx, makeBinding()), (err) => err instanceof MiHoYoError && /登录态过期/.test(err.message))

  const noRole = permissiveCtx(zzzAbyssFetch({ roles: [] }))
  await assert.rejects(() => loadZzzAbyss(noRole.ctx, makeBinding()), /没找到绝区零角色/)
  const targetNoRole = permissiveCtx(zzzAbyssFetch({ retcode: 10110, message: 'not found' }))
  await assert.rejects(() => loadZzzAbyss(targetNoRole.ctx, makeBinding(), { targetUid: '987654321' }), /没查到 UID 987654321 的绝区零式舆防卫战记录/)
  const ownPrivate = permissiveCtx(zzzAbyssFetch({ retcode: 10102, message: '未公开' }))
  await assert.rejects(() => loadZzzAbyss(ownPrivate.ctx, makeBinding()), /没有公开/)
  const targetPrivate = permissiveCtx(zzzAbyssFetch({ retcode: -501000, message: '未公开' }))
  await assert.rejects(() => loadZzzAbyss(targetPrivate.ctx, makeBinding(), { targetUid: '987654321' }), /UID 987654321 的绝区零式舆防卫战战绩没有公开/)
  const other = permissiveCtx(zzzAbyssFetch({ retcode: 9999, message: 'boom' }))
  await assert.rejects(() => loadZzzAbyss(other.ctx, makeBinding()), /接口报错了/)
  const oldVer = permissiveCtx(zzzAbyssFetch({ data: { hadal_ver: 'v1' } }))
  await assert.rejects(() => loadZzzAbyss(oldVer.ctx, makeBinding()), /还没更新成新版/)

  const fpFail = permissiveCtx(zzzAbyssFetch({ fpRetcode: -1 }))
  await assert.rejects(() => loadZzzAbyss(fpFail.ctx, makeBinding()), /设备校验没通过/)

  const network = createCtx(async (url) => {
    const path = new URL(String(url)).pathname
    if (path === '/account/ma-cn-session/app/exchange') return jsonResponse({ retcode: 0, data: { token: { token: 'x' } } })
    if (path === '/binding/api/getUserGameRolesByCookie') return jsonResponse({ retcode: 0, data: { list: [sampleRole()] } })
    if (path === '/device-fp/api/getFp') return jsonResponse({ retcode: 0, data: { device_fp: 'fp-123' } })
    throw new Error('network down')
  })
  await assert.rejects(() => loadZzzAbyss(network.ctx, makeBinding()), /绝区零深渊接口没连上/)
})

test('式舆防卫战视图：总览、第五防线房间、第四防线阵容与 PNG', () => {
  const info = {
    uid: '123456789',
    nickname: '绳匠',
    region: 'prod_gf_cn',
    level: 55,
    target: false,
    period: 'current',
    data: sampleAbyssData(),
    generatedAt: '2026-12-24T15:00:00.000Z',
  }
  const view = buildZzzAbyssView(info)
  assert.equal(view.empty, false)
  assert.equal(view.title, '绝区零式舆防卫战')
  assert.equal(view.periodText, '2026.12.11 04:00 – 2026.12.25 03:59 · 本期')
  assert.deepEqual(view.overview, {
    rating: 'S+',
    score: 100915,
    maxScore: 150000,
    rankPercent: 6013,
    pct: (100915 / 150000) * 100,
    passFifth: true,
    stateText: '已通关第五防线',
    layerCount: 2,
  })
  assert.deepEqual(view.layers.map((l) => l.label), ['第五防线', '第四防线'])
  const fifth = view.layers[0]
  assert.equal(fifth.kind, 'fifth')
  assert.equal(fifth.rooms.length, 3)
  assert.equal(fifth.rooms[0].rating, 'S')
  assert.equal(fifth.rooms[0].score, 33363)
  assert.equal(fifth.rooms[0].buffer, '熔锋焚骨')
  assert.equal(fifth.rooms[0].team, '代理人1（Lv.60） · 代理人2（Lv.60） · 代理人3（Lv.60） · 邦布 Lv.60')
  const fourth = view.layers[1]
  assert.equal(fourth.kind, 'layer')
  assert.equal(fourth.lineups.length, 2)
  assert.equal(fourth.buffer, '熔锋焚骨')

  const png = renderZzzAbyss(info)
  const size = pngSize(png)
  assert.equal(size.width, 1200)
  assert.equal(size.height > 1000, true)
  assert.equal(png.length > 5000, true)
  assert.throws(() => renderZzzAbyss(null), /缺少绝区零式舆防卫战数据/)

  const empty = buildZzzAbyssView({ uid: '123456789', period: 'prev', data: {} })
  assert.equal(empty.empty, true)
  assert.equal(empty.emptyMessage, '上期还没有式舆防卫战记录')
  assert.equal(empty.overview, null)
  assert.deepEqual(empty.layers, [])
  const emptyPng = renderZzzAbyss({ uid: '123456789', period: 'prev', data: {} })
  assert.equal(pngSize(emptyPng).width, 1200)
})

test('插件接入：绝区零深渊命令与参数回复', async () => {
  const mock = zzzAbyssFetch()
  const state = createCtx(mock.fetchImpl)
  await plugin.setup(state.ctx)
  try {
    assert.equal(state.commands.has('绝区零深渊'), true)
    assert.deepEqual(state.commands.get('绝区零深渊').aliases, ['绝区零式舆', '绝区零防卫战', '绝区零式舆防卫战', '式舆', '防卫战', '式舆防卫战', '绝深渊'])
    state.store.set(bindingKey('40001'), makeBinding())

    await state.commands.get('绝区零深渊').handler({ ...PRIVATE, text: '~绝区零深渊' }, '')
    assert.equal(state.replies.at(-1).text, '小鱼去翻翻绝区零式舆防卫战战绩，稍等一下～')
    assert.equal(state.images.at(-1).image.filename, '绝区零深渊.png')
    assert.equal(state.images.at(-1).image.contentType, 'image/png')
    assert.equal(pngSize(state.images.at(-1).image.buffer).width, 1200)

    await state.commands.get('绝区零深渊').handler({ ...PRIVATE, text: '~绝区零深渊 上期' }, '上期')
    assert.equal(state.replies.at(-1).text, '小鱼去翻翻上期绝区零式舆防卫战战绩，稍等一下～')
    assert.equal(state.images.at(-1).image.filename, '绝区零深渊-上期.png')

    await state.commands.get('绝区零深渊').handler({ ...PRIVATE, text: '~绝区零深渊 上期 987654321' }, '上期 987654321')
    assert.equal(state.replies.at(-1).text, '小鱼去翻翻 UID 987654321 的绝区零式舆防卫战战绩，稍等一下～')
    assert.equal(state.images.at(-1).image.filename, '绝区零深渊-987654321.png')

    await state.commands.get('绝区零深渊').handler({ ...PRIVATE, text: '~绝区零深渊 乱写' }, '乱写')
    assert.match(state.replies.at(-1).text, /只分本期和上期/)
    await state.commands.get('绝区零深渊').handler({ ...PRIVATE, text: '~绝区零深渊 12' }, '12')
    assert.match(state.replies.at(-1).text, /8-12 位数字/)
  } finally {
    await plugin.dispose()
  }
})
