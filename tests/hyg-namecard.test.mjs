import test from 'node:test'
import assert from 'node:assert/strict'
import plugin, { bindingKey } from '../plugins/official.miyou/lib/miyoushe.mjs'
import { loadHygNamecard, HYG_API, HYG_RECORD_API, HYG_SALT } from '../plugins/official.miyou/lib/miyoushe/hyg-namecard.mjs'
import { buildHygNamecardView, renderHygNamecard } from '../plugins/official.miyou/lib/miyoushe/hyg-namecard-render.mjs'
import { MiHoYoError } from '../plugins/official.miyou/lib/miyoushe/mihoyo.mjs'

function jsonResponse (data) {
  return { ok: true, json: async () => data }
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
      async delete (k) { store.delete(k) },
      async keys () { return [...store.keys()] },
    },
    fetch: fetchImpl,
    logger: { info () {}, warn () {}, error () {}, debug () {} },
  }
  return { ctx, commands, events, replies, images, store }
}

const PRIVATE = { userId: '40001', chatId: '40001', groupId: null, text: '~杏鲍菇名片' }

function makeBinding (overrides = {}) {
  return {
    uid: '123456789',
    nickname: '旅行者',
    region: 'cn_gf01',
    ck: 'stuid=9001; stoken=secret-token; ltoken=secret-lt; mid=8001',
    deviceId: 'xxxxxxxx-xxxx-4xxx-8xxx-xxxxxxxxxxxx',
    boundAt: '2026-12-24T00:00:00.000Z',
    ...overrides,
  }
}

function sampleRole () {
  return {
    game_biz: 'hyg_cn',
    game_uid: '123456789',
    nickname: '种星人',
    region: 'prod_gf_cn',
    level: 42,
    planet_tree_level: 7,
    register_time: 1700000000,
    last_login_time: 1766500000,
    is_online: 1,
  }
}

function sampleBasic () {
  return {
    nickname: '阿星',
    galaxy_name: '露卡',
    cumulative_login_days: 123,
    planet_tree_level: 8,
    register_time: 1700000000,
    last_login_time: 1766500000,
    is_online: 1,
  }
}

function sampleIndex () {
  return {
    npc_list: [{ name_mi18n: '小芽', name: '小芽', favor_level: 3 }],
    codex: {
      total_progress: { cur: 50, total: 100, percent: 50 },
      codex_score: 1200,
      list: [{ name: '星植', cur: 25, total: 50 }],
    },
    achievement: { most_recent_score: 560 },
  }
}

function sampleCard () {
  return {
    game_id: 10,
    game_role_id: '123456789',
    region_name: '露卡之心',
    level: 45,
    data: [
      { name: '入住天数', value: '130' },
      { name: '房屋评分', value: '9000' },
    ],
  }
}

function hygFetch ({
  roles = [sampleRole()],
  index = null,
  basic = sampleBasic(),
  npc = null,
  card = sampleCard(),
} = {}) {
  const calls = []
  const fetchImpl = async (url, init = {}) => {
    const u = new URL(String(url))
    calls.push({ url: u, init })
    if (u.pathname === '/account/ma-cn-session/app/exchange') {
      const body = JSON.parse(init.body)
      return jsonResponse({ retcode: 0, message: 'OK', data: { token: { token: body.dst_token_type === 2 ? 'ltoken-x' : 'cookie-x' } } })
    }
    if (u.pathname === '/binding/api/getUserGameRolesByCookie') {
      return jsonResponse({ retcode: 0, message: 'OK', data: { list: roles } })
    }
    if (u.pathname === '/event/game_record_hyg/api/hyg/index') {
      if (index) return index(u, calls)
      return jsonResponse({ retcode: 0, message: 'OK', data: sampleIndex() })
    }
    if (u.pathname === '/event/game_record_hyg/api/hyg/role/basicInfo') {
      return jsonResponse({ retcode: 0, message: 'OK', data: basic })
    }
    if (u.pathname === '/event/game_record_hyg/api/hyg/npc/basic') {
      return jsonResponse({ retcode: 0, message: 'OK', data: npc })
    }
    if (u.pathname === '/game_record/app/card/wapi/getGameRecordCard') {
      return jsonResponse({ retcode: 0, message: 'OK', data: { list: Array.isArray(card) ? card : [card] } })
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

test('星布谷地名片：绑定角色查询、Cookie 换票与字段整理', async () => {
  const mock = hygFetch()
  const state = createCtx(mock.fetchImpl)
  const now = '2026-12-24T13:00:00.000Z'
  const info = await loadHygNamecard(state.ctx, makeBinding(), { generatedAt: now })
  assert.equal(info.kind, 'hyg-namecard')
  assert.equal(info.uid, '123456789')
  assert.equal(info.region, 'prod_gf_cn')
  assert.equal(info.target, false)
  assert.equal(info.generatedAt, now)
  assert.deepEqual(info.cardStats, { 入住天数: '130', 房屋评分: '9000' })

  const view = buildHygNamecardView(info)
  assert.equal(view.nickname, '阿星')
  assert.equal(view.regionName, '露卡之心')
  assert.equal(view.galaxy, '露卡星系')
  assert.equal(view.level, '45')
  assert.equal(view.npcs[0].name, '小芽')
  assert.equal(view.codex.percent, 50)
  assert.equal(view.codex.rows[0].pct, 50)
  assert.equal(view.profile.find((it) => it.label === '房屋评分').value, '9000')
  assert.equal(view.profile.find((it) => it.label === '在线状态').value, '在线')
  assert.equal(view.profile.find((it) => it.label === '注册时间').value, '2023-11-15 06:13')

  const indexCall = mock.calls.find((c) => c.url.pathname === '/event/game_record_hyg/api/hyg/index')
  assert.equal(indexCall.url.origin, HYG_API)
  assert.equal(indexCall.url.searchParams.get('uid'), '123456789')
  assert.equal(indexCall.url.searchParams.get('region'), 'prod_gf_cn')
  assert.equal(indexCall.init.headers.Cookie.includes('ltoken=ltoken-x'), true)
  assert.equal(indexCall.init.headers.Cookie.includes('cookie_token=cookie-x'), true)
  assert.match(indexCall.init.headers.DS, /^\d{10},\d{6},[0-9a-f]{32}$/)
  assert.equal(indexCall.init.headers['x-rpc-app_version'], '2.118.1')
  assert.equal(indexCall.init.headers['x-rpc-csm_source'], 'myself')
  assert.equal(mock.calls.some((c) => c.url.pathname === '/binding/api/getUserGameRolesByCookie' && c.url.searchParams.get('game_biz') === 'hyg_cn'), true)
})

test('星布谷地名片：指定 UID 多区服尝试与公开数据校验', async () => {
  let indexCalls = 0
  const mock = hygFetch({
    basic: {},
    card: [],
    index: (u) => {
      indexCalls++
      if (u.searchParams.get('region') === 'prod_gf_cn') return jsonResponse({ retcode: 500, message: 'bad server' })
      return jsonResponse({ retcode: 0, message: 'OK', data: { codex: { list: [] } } })
    },
  })
  const state = createCtx(mock.fetchImpl)
  const info = await loadHygNamecard(state.ctx, makeBinding(), { targetUid: '987654321', generatedAt: '2026-12-24T13:00:00.000Z' })
  assert.equal(info.target, true)
  assert.equal(info.uid, '987654321')
  assert.equal(info.region, 'prod_qd_cn')
  assert.equal(info.role.nickname, '星布谷地种星人')
  assert.equal(info.role.region_name, '未知区服')
  assert.deepEqual(info.card, {})
  assert.deepEqual(info.cardStats, {})
  assert.equal(indexCalls, 2)
  assert.equal(mock.calls.some((c) => c.url.pathname === '/binding/api/getUserGameRolesByCookie'), false)

  const privateMock = hygFetch({
    index: () => jsonResponse({ retcode: -501000, message: '用户数据未公开' }),
  })
  const privateState = createCtx(privateMock.fetchImpl)
  await assert.rejects(() => loadHygNamecard(privateState.ctx, makeBinding(), { targetUid: '987654321' }), /没有公开/)
})

test('星布谷地名片：错误提示与边界', async () => {
  const state = createCtx(hygFetch().fetchImpl)
  await assert.rejects(() => loadHygNamecard(state.ctx, makeBinding(), { targetUid: '123' }), /9 位数字/)
  await assert.rejects(() => loadHygNamecard(state.ctx, {}, {}), /还没绑定米游社账号/)

  const noRole = createCtx(hygFetch({ roles: [] }).fetchImpl)
  await assert.rejects(() => loadHygNamecard(noRole.ctx, makeBinding()), /还没有星布谷地角色/)

  const unbound = createCtx(hygFetch({ index: () => jsonResponse({ retcode: 10110, message: '未绑定角色' }) }).fetchImpl)
  await assert.rejects(() => loadHygNamecard(unbound.ctx, makeBinding(), { targetUid: '987654321' }), /没有绑定星布谷地角色/)

  assert.equal(HYG_RECORD_API, 'https://api-takumi-record.mihoyo.com')
  assert.equal(HYG_SALT, 'xV8v4Qu54lUKrEYFZkJhB8cuOh9Asafs')
  assert.throws(() => buildHygNamecardView(null), /缺少星布谷地名片数据/)

  const emptyView = buildHygNamecardView({
    uid: '111111111',
    role: { game_uid: '111111111', nickname: '种星人' },
    index: {},
    basic: {},
    npc: {},
    card: {},
    cardStats: {},
  })
  assert.equal(emptyView.npcs.length, 0)
  assert.equal(emptyView.codex.rows.length, 0)
  assert.equal(emptyView.metrics[0].value, '0')
})

test('星布谷地名片渲染：纯文字 PNG 与空状态', () => {
  const state = createCtx(hygFetch().fetchImpl)
  return loadHygNamecard(state.ctx, makeBinding(), { generatedAt: '2026-12-24T13:00:00.000Z' }).then((info) => {
    const png = renderHygNamecard(info)
    const size = pngSize(png)
    assert.equal(size.width, 1200)
    assert.equal(size.height > 1000, true)
    const empty = renderHygNamecard({
      uid: '111111111',
      region: 'prod_gf_cn',
      role: { game_uid: '111111111', nickname: '种星人' },
      index: {},
      basic: {},
      npc: {},
      card: {},
      cardStats: {},
      generatedAt: '2026-12-24T13:00:00.000Z',
    })
    assert.equal(pngSize(empty).width, 1200)
  })
})

test('插件指令：杏鲍菇名片/星布谷地名片与粘连 UID 监听', async () => {
  const mock = hygFetch()
  const state = createCtx(mock.fetchImpl)
  await plugin.setup(state.ctx)
  assert.deepEqual([...state.commands.keys()], [
    '扫码绑定', '解除绑定', '签到', '自动签到', '体力提醒', '体力',
      '原神名片', '原神', '原神深渊', '原神剧诗', '原神幽境', '崩铁混沌', '崩铁虚构', '崩铁末日', '崩铁异相', '原神抽卡记录',
    '崩铁抽卡记录', '星铁抽卡记录', '绝区零抽卡记录', '杏鲍菇名片', '星布谷地名片', '崩铁名片', '星铁名片', '绳匠', '绝区零深渊', '绝区零危局', '绝区零拟境', '绝区零爬塔', '绝区零临界推演', '绝区零启幕编演', '绝区零枯萎苗圃', '绝区零迷失之地', '绝区零迷宫诡域',
  ])
  await state.store.set(bindingKey('40001'), makeBinding())

  await state.commands.get('杏鲍菇名片').handler({ ...PRIVATE, text: '~杏鲍菇名片' }, '')
  assert.equal(state.replies.at(-1).text, '小鱼去找找你的星布谷地名片，稍等一下～')
  assert.equal(state.images.at(-1).image.filename, '星布谷地名片.png')
  assert.equal(state.images.at(-1).image.contentType, 'image/png')

  await state.commands.get('星布谷地名片').handler({ ...PRIVATE, text: '~星布谷地名片 123456789' }, '123456789')
  assert.equal(state.replies.at(-1).text, '小鱼去翻翻 UID 123456789 的星布谷地名片，稍等一下～')
  assert.equal(state.images.at(-1).image.filename, '星布谷地名片-123456789.png')

  await state.commands.get('杏鲍菇名片').handler({ ...PRIVATE, text: '~杏鲍菇名片 123' }, '123')
  assert.match(state.replies.at(-1).text, /9 位数字/)

  const before = state.images.length
  const listener = state.events.get('message').find((fn) => fn.toString().includes('杏鲍菇'))
  await listener({ ...PRIVATE, text: '~星布谷地名片123456789' })
  assert.equal(state.images.length, before + 1)
  assert.equal(state.images.at(-1).image.filename, '星布谷地名片-123456789.png')
})
