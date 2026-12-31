import test from 'node:test'
import assert from 'node:assert/strict'
import plugin, { bindingKey } from '../plugins/official.miyou/lib/miyoushe.mjs'
import {
  loadGsNamecard,
  GS_NAMECARD_API,
  GS_NAMECARD_FP_URL,
} from '../plugins/official.miyou/lib/miyoushe/namecard.mjs'
import { renderGsNamecard, buildGsNamecardView } from '../plugins/official.miyou/lib/miyoushe/namecard-render.mjs'
import { bodyFont } from '../plugins/official.miyou/lib/miyoushe/gacha-render.mjs'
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

const PRIVATE = { userId: '40001', chatId: '40001', groupId: null, text: '~原神名片' }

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

function sampleData () {
  return {
    role: { game_uid: '123456789', nickname: '旅行者', region: 'cn_gf01', level: 60 },
    stats: {
      active_day_number: 600,
      achievement_number: 880,
      avatar_number: 70,
      full_fetter_avatar_num: 12,
      way_point_number: 310,
      domain_number: 50,
      spiral_abyss: '12-3',
      role_combat: { has_data: true, max_round_id: 8 },
      hard_challenge: { has_data: true, difficulty: 5 },
      precious_chest_number: 100,
      luxurious_chest_number: 20,
      exquisite_chest_number: 300,
      common_chest_number: 1000,
      magic_chest_number: 5,
    },
    world_explorations: [
      { name: '蒙德', exploration_percentage: 1000 },
      { name: '沉玉谷·上谷', exploration_percentage: 855 },
    ],
    avatars: [
      { name: '芙宁娜', level: 90, rarity: 5, actived_constellation_num: 2, fetter: 10, is_chosen: true },
      { name: '魈', level: 90, rarity: 5, actived_constellation_num: 0, fetter: 10, is_chosen: false },
    ],
    homes: [{ name: '尘歌壶', level: 10 }],
  }
}

function gsFetch ({
  fpRetcode = 0,
  index = null,
} = {}) {
  const calls = []
  const fetchImpl = async (url, init = {}) => {
    const u = new URL(String(url))
    calls.push({ url: u, init })
    if (u.pathname === '/account/ma-cn-session/app/exchange') {
      const body = JSON.parse(init.body)
      return jsonResponse({ retcode: 0, message: 'OK', data: { token: { token: body.dst_token_type === 2 ? 'ltoken-x' : 'cookie-x' } } })
    }
    if (u.pathname === '/device-fp/api/getFp') {
      if (fpRetcode) return jsonResponse({ retcode: fpRetcode, message: 'bad fp' })
      return jsonResponse({ retcode: 0, message: 'OK', data: { device_fp: 'fp-123' } })
    }
    if (u.pathname === '/game_record/app/genshin/api/index') {
      if (index) return index(u, calls)
      return jsonResponse({ retcode: 0, message: 'OK', data: sampleData() })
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

test('原神名片查询：FP、DS、绑定角色与指定 UID 多区服尝试', async () => {
  const mock = gsFetch()
  const state = createCtx(mock.fetchImpl)
  const now = '2026-12-24T12:00:00.000Z'
  const own = await loadGsNamecard(state.ctx, makeBinding(), { generatedAt: now })
  assert.equal(own.kind, 'gs-namecard')
  assert.equal(own.uid, '123456789')
  assert.equal(own.region, 'cn_gf01')
  assert.equal(own.target, false)
  assert.equal(own.generatedAt, now)
  assert.equal(own.data.role.nickname, '旅行者')
  assert.equal(mock.calls.filter((c) => c.url.pathname === '/device-fp/api/getFp').length, 1)
  const fpCall = mock.calls.find((c) => c.url.pathname === '/device-fp/api/getFp')
  assert.equal(fpCall.url.href, GS_NAMECARD_FP_URL)
  assert.match(fpCall.init.headers.DS, /^\d+,\d+,[0-9a-f]{32}$/)
  assert.match(fpCall.init.headers.Cookie, /ltoken_v2=ltoken-x/)
  const fpBody = JSON.parse(fpCall.init.body)
  assert.equal(fpBody.app_name, 'bbs_cn')
  assert.equal(fpBody.device_id, 'XXXXXXXX-XXXX-4XXX-8XXX-XXXXXXXXXXXX')
  const indexCalls = mock.calls.filter((c) => c.url.pathname === '/game_record/app/genshin/api/index')
  assert.equal(indexCalls.length, 1)
  assert.equal(indexCalls[0].url.href, `${GS_NAMECARD_API}index?role_id=123456789&server=cn_gf01`)
  assert.match(indexCalls[0].init.headers.DS, /^\d+,\d+,[0-9a-f]{32}$/)
  assert.equal(indexCalls[0].init.headers['x-rpc-device_fp'], 'fp-123')
  assert.equal(indexCalls[0].init.headers['x-rpc-csm_source'], 'myself')

  const seen = []
  const fallback = gsFetch({
    index: async (u) => {
      const server = u.searchParams.get('server')
      seen.push(server)
      if (server === 'cn_gf01') return jsonResponse({ retcode: 0, message: 'OK', data: sampleData() })
      return jsonResponse({ retcode: 10102, message: '数据未公开' })
    },
  })
  const fstate = createCtx(fallback.fetchImpl)
  const target = await loadGsNamecard(fstate.ctx, makeBinding({ region: 'cn_qd01' }), { targetUid: '123456789' })
  assert.equal(target.target, true)
  assert.equal(target.region, 'cn_gf01')
  assert.deepEqual(seen, ['cn_qd01', 'cn_gf01'])
  assert.equal(fallback.calls.filter((c) => c.url.pathname === '/device-fp/api/getFp').length, 1)
})

test('原神名片错误：未绑定、UID 格式、人机验证、未公开、登录失效与网络', async () => {
  const ok = createCtx(gsFetch().fetchImpl)
  await assert.rejects(() => loadGsNamecard(ok.ctx, null), /还没绑定米游社账号/)
  await assert.rejects(() => loadGsNamecard(ok.ctx, makeBinding(), { targetUid: '123' }), /UID 好像写得不对/)

  const captcha = createCtx(gsFetch({ index: async () => jsonResponse({ retcode: 1034, message: '验证码' }) }).fetchImpl)
  await assert.rejects(() => loadGsNamecard(captcha.ctx, makeBinding()), /人机验证/)

  const privateOwn = createCtx(gsFetch({ index: async () => jsonResponse({ retcode: -501000, message: '数据未公开' }) }).fetchImpl)
  await assert.rejects(() => loadGsNamecard(privateOwn.ctx, makeBinding()), /原神战绩数据没有公开/)

  const invalid = createCtx(gsFetch({ index: async () => jsonResponse({ retcode: -100, message: '登录失效' }) }).fetchImpl)
  await assert.rejects(
    () => loadGsNamecard(invalid.ctx, makeBinding()),
    (err) => err instanceof MiHoYoError && /登录态过期/.test(err.message),
  )

  const targetPrivate = createCtx(gsFetch({ index: async () => jsonResponse({ retcode: 10102, message: '数据未公开' }) }).fetchImpl)
  await assert.rejects(() => loadGsNamecard(targetPrivate.ctx, makeBinding(), { targetUid: '123456789' }), /没有公开哦/)

  const fpBad = createCtx(gsFetch({ fpRetcode: 500 }).fetchImpl)
  await assert.rejects(() => loadGsNamecard(fpBad.ctx, makeBinding()), /设备校验没通过/)
  const offline = createCtx(async () => { throw new Error('offline') })
  await assert.rejects(() => loadGsNamecard(offline.ctx, makeBinding()), /连不上/)
})

test('渲染：原神旅人名片 1200px PNG 与字段兜底', async () => {
  const info = await loadGsNamecard(createCtx(gsFetch().fetchImpl).ctx, makeBinding(), { generatedAt: '2026-12-24T12:00:00.000Z' })
  const png = renderGsNamecard(info)
  const size = pngSize(png)
  assert.equal(size.width, 1200)
  assert.ok(size.height > 1000)
  assert.ok(png.length > 5000)
  assert.throws(() => renderGsNamecard(null), /缺少原神名片数据/)
  assert.equal(bodyFont().index.has('菈'), true)
  assert.equal(bodyFont().index.has('?'), true)

  const view = buildGsNamecardView({ data: {} })
  assert.equal(view.uid, '')
  assert.equal(view.nickname, '旅行者')
  assert.equal(view.regionName, '天空岛')
  assert.deepEqual(view.characters, [])
  assert.deepEqual(view.explorations, [])
  const empty = renderGsNamecard({ data: {} })
  assert.equal(pngSize(empty).width, 1200)
})

test('插件指令：原神名片、原神与粘连 UID 消息', async () => {
  const mock = gsFetch()
  const state = createCtx(mock.fetchImpl)
  await plugin.setup(state.ctx)
  try {
    assert.deepEqual([...state.commands.keys()], [
      '扫码绑定', '解除绑定', '签到', '自动签到', '体力提醒', '体力', '原神名片', '原神', '原神深渊', '原神剧诗', '原神幽境', '崩铁混沌', '崩铁虚构', '崩铁末日', '崩铁异相', '原神抽卡记录', '崩铁抽卡记录', '星铁抽卡记录', '绝区零抽卡记录', '杏鲍菇名片', '星布谷地名片', '崩铁名片', '星铁名片', '绳匠', '绝区零深渊', '绝区零危局', '绝区零拟境', '绝区零爬塔', '绝区零临界推演', '绝区零启幕编演', '绝区零枯萎苗圃', '绝区零迷失之地', '绝区零迷宫诡域',
    ])
    state.store.set(bindingKey('40001'), makeBinding())

    await state.commands.get('原神名片').handler({ ...PRIVATE, text: '~原神名片' }, '')
    assert.equal(state.images.at(-1).image.filename, '原神名片.png')
    assert.equal(pngSize(state.images.at(-1).image.buffer).width, 1200)
    assert.match(state.images.at(-1).image.contentType, /image\/png/)

    await state.commands.get('原神').handler({ ...PRIVATE, text: '~原神 123456789' }, '123456789')
    assert.equal(state.replies.at(-1).text, '小鱼去看看 UID 123456789 的原神名片，稍等一下～')
    assert.equal(state.images.at(-1).image.filename, '原神名片-123456789.png')

    const before = state.images.length
    await state.commands.get('原神名片').handler({ ...PRIVATE, text: '~原神名片 12' }, '12')
    assert.match(state.replies.at(-1).text, /9 位数字/)
    assert.equal(state.images.length, before)

    const handlers = state.events.get('message')
    for (const h of handlers) await h({ ...PRIVATE, text: '~原神123456789' })
    assert.equal(state.images.at(-1).image.filename, '原神名片-123456789.png')
  } finally {
    await plugin.dispose()
  }
})
