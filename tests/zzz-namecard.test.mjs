import test from 'node:test'
import assert from 'node:assert/strict'
import plugin, { bindingKey } from '../plugins/official.miyou/lib/miyoushe.mjs'
import {
  loadZzzNamecard,
  ZZZ_NAMECARD_API,
  ZZZ_NAMECARD_FP_URL,
} from '../plugins/official.miyou/lib/miyoushe/zzz-namecard.mjs'
import { buildZzzNamecardView, renderZzzNamecard } from '../plugins/official.miyou/lib/miyoushe/zzz-namecard-render.mjs'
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

const PRIVATE = { userId: '40001', chatId: '40001', groupId: null, text: '~绳匠' }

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

function sampleData () {
  return {
    stats: {
      active_days: 420,
      avatar_num: 35,
      buddy_num: 12,
      achievement_count: 800,
      world_level_name: '传奇绳匠',
      commemorative_coins_list: [{ num: 3 }, { num: 4 }],
      stable_zone_layer_count: 7,
      cur_period_zone_layer_count: 6,
      challenge_full_s_times: 2,
      hadal_brief: {
        hadal_brief_v2: { score: 65000, rating: 'A', rank_percent: 500, max_score: 150000 },
      },
      void_front_brief: { total_score: 12000, ending_record_name: '星海回响', rank_percent: 320 },
      void_front_brief_v2: { total_score: 8000, rank_percent: 120 },
      climbing_tower_layer: 100,
      rab_brief: { highest_score: 45000, cur_stage: 12, rank: 9999 },
    },
    game_data_show: { personal_title: '绳匠' },
    avatar_list: [
      { name_mi18n: '艾莲', level: 60, rarity: 'S', camp_name_mi18n: '维多利亚家政', is_chosen: true, rank: 6 },
      { name_mi18n: '安比', level: 50, rarity: 'A', camp_name_mi18n: '狡兔屋', is_chosen: true, rank: 6 },
      { name_mi18n: '朱鸢', level: 60, rarity: 'S', camp_name_mi18n: '刑侦特勤组', is_chosen: false, rank: 1 },
    ],
    area_collections: [
      { name: '雅努斯区', collection_progress: 45 },
      { name: '六分街', collection_progress: 80 },
    ],
  }
}

function zzzFetch ({
  roles = [sampleRole()],
  index = null,
  fpRetcode = 0,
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
    if (u.pathname === '/device-fp/api/getFp') {
      if (fpRetcode) return jsonResponse({ retcode: fpRetcode, message: 'bad fp' })
      return jsonResponse({ retcode: 0, message: 'OK', data: { device_fp: 'fp-123' } })
    }
    if (u.pathname === '/event/game_record_zzz/api/zzz/index') {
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

test('绳匠名片查询：绑定角色、FP、DS 与总览接口', async () => {
  const mock = zzzFetch()
  const state = createCtx(mock.fetchImpl)
  const now = '2026-12-24T13:00:00.000Z'
  const info = await loadZzzNamecard(state.ctx, makeBinding(), { generatedAt: now })
  assert.equal(info.kind, 'zzz-namecard')
  assert.equal(info.uid, '123456789')
  assert.equal(info.nickname, '绳匠')
  assert.equal(info.level, 55)
  assert.equal(info.region, 'prod_gf_cn')
  assert.equal(info.target, false)
  assert.equal(info.generatedAt, now)
  assert.equal(info.data.stats.avatar_num, 35)

  const fpCalls = mock.calls.filter((c) => c.url.pathname === '/device-fp/api/getFp')
  assert.equal(fpCalls.length, 1)
  assert.equal(fpCalls[0].url.href, ZZZ_NAMECARD_FP_URL)
  assert.match(fpCalls[0].init.headers.DS, /^\d+,\d+,[0-9a-f]{32}$/)
  assert.match(fpCalls[0].init.headers.Cookie, /ltoken_v2=ltoken-x/)
  const fpBody = JSON.parse(fpCalls[0].init.body)
  assert.equal(fpBody.app_name, 'bbs_cn')
  assert.equal(fpBody.device_id, 'XXXXXXXX-XXXX-4XXX-8XXX-XXXXXXXXXXXX')

  const roleCalls = mock.calls.filter((c) => c.url.pathname === '/binding/api/getUserGameRolesByCookie')
  assert.equal(roleCalls.length, 1)
  assert.equal(roleCalls[0].url.searchParams.get('game_biz'), 'nap_cn')
  assert.equal(roleCalls[0].init.headers['x-rpc-signgame'], 'nap')

  const indexCalls = mock.calls.filter((c) => c.url.pathname === '/event/game_record_zzz/api/zzz/index')
  assert.equal(indexCalls.length, 1)
  assert.equal(indexCalls[0].url.href, `${ZZZ_NAMECARD_API}index?lang=zh-cn&role_id=123456789&server=prod_gf_cn`)
  assert.match(indexCalls[0].init.headers.DS, /^\d+,\d+,[0-9a-f]{32}$/)
  assert.equal(indexCalls[0].init.headers['x-rpc-device_fp'], 'fp-123')
  assert.equal(indexCalls[0].init.headers['x-rpc-csm_source'], 'myself')
  assert.equal(indexCalls[0].init.headers.Referer, 'https://act.mihoyo.com/')
})

test('绳匠名片查询：优先选中的角色，指定 UID 不调角色接口', async () => {
  const roles = [
    sampleRole({ game_uid: '111111111', nickname: '甲', region: 'prod_gf_cn', is_chosen: false }),
    sampleRole({ game_uid: '222222222', nickname: '乙', region: 'prod_gf_cn', level: 60, is_chosen: true }),
  ]
  const chosenMock = zzzFetch({ roles })
  const chosenState = createCtx(chosenMock.fetchImpl)
  const own = await loadZzzNamecard(chosenState.ctx, makeBinding({ uid: '111111111' }))
  assert.equal(own.uid, '222222222')
  assert.equal(own.nickname, '乙')
  assert.equal(own.level, 60)

  const targetMock = zzzFetch()
  const targetState = createCtx(targetMock.fetchImpl)
  const target = await loadZzzNamecard(targetState.ctx, makeBinding(), { targetUid: '987654321', generatedAt: '2026-12-24T13:00:00.000Z' })
  assert.equal(target.target, true)
  assert.equal(target.uid, '987654321')
  assert.equal(target.nickname, '绝区零玩家')
  assert.equal(target.level, null)
  assert.equal(target.region, 'prod_gf_cn')
  assert.equal(targetMock.calls.some((c) => c.url.pathname === '/binding/api/getUserGameRolesByCookie'), false)
  const targetIndex = targetMock.calls.filter((c) => c.url.pathname === '/event/game_record_zzz/api/zzz/index')
  assert.equal(targetIndex.length, 1)
  assert.equal(targetIndex[0].url.searchParams.get('role_id'), '987654321')
  assert.equal(targetIndex[0].url.searchParams.get('server'), 'prod_gf_cn')
})

test('绳匠名片错误：未绑定、UID、无角色、未公开、验证码、登录失效与网络', async () => {
  const ok = createCtx(zzzFetch().fetchImpl)
  await assert.rejects(() => loadZzzNamecard(ok.ctx, null), /还没绑定米游社账号/)
  await assert.rejects(() => loadZzzNamecard(ok.ctx, makeBinding(), { targetUid: '123' }), /8-12 位数字/)

  const noRole = createCtx(zzzFetch({ roles: [] }).fetchImpl)
  await assert.rejects(() => loadZzzNamecard(noRole.ctx, makeBinding()), /没找到绝区零角色/)

  const captcha = createCtx(zzzFetch({ index: async () => jsonResponse({ retcode: 1034, message: '验证码' }) }).fetchImpl)
  await assert.rejects(() => loadZzzNamecard(captcha.ctx, makeBinding()), /人机验证/)

  const invalid = createCtx(zzzFetch({ index: async () => jsonResponse({ retcode: -100, message: '登录失效' }) }).fetchImpl)
  await assert.rejects(() => loadZzzNamecard(invalid.ctx, makeBinding()), (err) => err instanceof MiHoYoError && /登录态过期/.test(err.message))

  const privateOwn = createCtx(zzzFetch({ index: async () => jsonResponse({ retcode: 10102, message: '数据未公开' }) }).fetchImpl)
  await assert.rejects(() => loadZzzNamecard(privateOwn.ctx, makeBinding()), /绝区零资料没有公开/)

  const privateTarget = createCtx(zzzFetch({ index: async () => jsonResponse({ retcode: -501000, message: '数据未公开' }) }).fetchImpl)
  await assert.rejects(() => loadZzzNamecard(privateTarget.ctx, makeBinding(), { targetUid: '987654321' }), /UID 987654321 的绝区零资料没有公开/)

  const notFound = createCtx(zzzFetch({ index: async () => jsonResponse({ retcode: 10110, message: 'not found' }) }).fetchImpl)
  await assert.rejects(() => loadZzzNamecard(notFound.ctx, makeBinding(), { targetUid: '987654321' }), /没查到 UID 987654321 的公开绝区零资料/)

  const fpFail = createCtx(zzzFetch({ fpRetcode: -1 }).fetchImpl)
  await assert.rejects(() => loadZzzNamecard(fpFail.ctx, makeBinding()), /设备校验没通过/)

  const network = createCtx(async (url) => {
    const path = new URL(String(url)).pathname
    if (path === '/account/ma-cn-session/app/exchange') {
      return jsonResponse({ retcode: 0, message: 'OK', data: { token: { token: 'x' } } })
    }
    if (path === '/binding/api/getUserGameRolesByCookie') {
      return jsonResponse({ retcode: 0, data: { list: [sampleRole()] } })
    }
    if (path === '/device-fp/api/getFp') return jsonResponse({ retcode: 0, data: { device_fp: 'fp-123' } })
    throw new Error('network down')
  })
  await assert.rejects(() => loadZzzNamecard(network.ctx, makeBinding()), /绝区零面板接口没连上/)
})

test('绳匠名片渲染：视图整理、玩法文案、角色选择与 PNG', () => {
  const info = {
    uid: '123456789',
    nickname: '小绳匠',
    region: 'prod_gf_cn',
    level: 55,
    target: false,
    data: sampleData(),
    generatedAt: '2026-12-24T13:00:00.000Z',
  }
  const view = buildZzzNamecardView(info)
  assert.equal(view.uid, '123456789')
  assert.equal(view.nickname, '小绳匠')
  assert.equal(view.identity, '绳匠等级 Lv.55 · 绳匠头衔 传奇绳匠 · 个人称号「绳匠」 · 调查协会纪念币 7 枚')
  assert.deepEqual(view.metrics.map((m) => m.value), ['420', '35', '12', '800'])
  assert.deepEqual(view.metrics.map((m) => m.unit), ['天', '位', '只', '个'])
  assert.equal(view.characters.length, 2)
  assert.equal(view.characters[0].name, '艾莲')
  assert.equal(view.characters[0].level, '60')
  assert.equal(view.characters[0].rarity, 'S')
  assert.equal(view.characters[0].camp, '维多利亚家政')
  assert.equal(view.avatarCount, '35')
  assert.deepEqual(view.areas.map((a) => a.name), ['六分街', '雅努斯区'])
  assert.equal(view.areaTotal, 2)
  assert.equal(view.endgames.length, 6)

  const tiles = Object.fromEntries(view.endgames.map((t) => [t.key, t]))
  assert.equal(tiles.defense.label, '式舆防卫战')
  assert.equal(tiles.defense.main, '稳定区 7 层')
  assert.equal(tiles.defense.sub, '本期 6 层 · 满星 2 次')
  assert.equal(tiles.hadal.main, '65,000 分')
  assert.equal(tiles.hadal.sub, 'A 评级 · 前 5.00% · 满分 150,000 分')
  assert.equal(tiles.frontier.main, '12,000 分')
  assert.equal(tiles.frontier.sub, '结局「星海回响」 · 前 3.20%')
  assert.equal(tiles.frontier2.main, '8,000 分')
  assert.equal(tiles.frontier2.sub, '前 1.20%')
  assert.equal(tiles.tower.main, '第 100 层')
  assert.equal(tiles.tower.sub, '百层试炼已通关')
  assert.equal(tiles.rab.main, '45,000 分')
  assert.equal(tiles.rab.sub, '第 12 阶段')
  assert.equal(tiles.rab.off, false)

  const png = renderZzzNamecard(info)
  const size = pngSize(png)
  assert.equal(size.width, 1200)
  assert.equal(size.height > 1000, true)
  assert.equal(png.length > 5000, true)
  assert.throws(() => renderZzzNamecard(null), /缺少绝区零名片数据/)
  assert.throws(() => buildZzzNamecardView({ data: null }), /缺少绝区零名片数据/)

  const empty = buildZzzNamecardView({ uid: '111111111', data: {} })
  assert.deepEqual(empty.characters, [])
  assert.deepEqual(empty.areas, [])
  assert.equal(empty.avatarCount, '')
  assert.equal(empty.endgames.length, 6)
  assert.equal(empty.endgames.every((t) => t.off), true)
  assert.equal(empty.endgames.every((t) => t.main === '本期暂无记录'), true)
  assert.equal(renderZzzNamecard({ uid: '111111111', data: {} }).length > 2000, true)

  const fallbackAvatars = [
    { name_mi18n: '低星', level: 60, rarity: 'A', rank: 6 },
    { name_mi18n: '高星低级别', level: 50, rarity: 'S', rank: 6 },
    { name_mi18n: '高星满级', level: 60, rarity: 'S', rank: 0 },
  ]
  const fallback = buildZzzNamecardView({ data: { avatar_list: fallbackAvatars }, uid: '123456789' })
  assert.deepEqual(fallback.characters.map((c) => c.name), ['高星满级', '高星低级别', '低星'])

  const names = Array.from({ length: 12 }, (_, i) => ({ name_mi18n: `代理人${i}`, level: 60 - i, rarity: i < 6 ? 'S' : 'A' }))
  const capped = buildZzzNamecardView({ data: { avatar_list: names }, uid: '123456789' })
  assert.equal(capped.characters.length, 8)
})

test('插件指令：绳匠与粘连 UID 监听', async () => {
  const mock = zzzFetch()
  const state = createCtx(mock.fetchImpl)
  await plugin.setup(state.ctx)
  try {
    assert.deepEqual([...state.commands.keys()], [
      '扫码绑定', '解除绑定', '签到', '自动签到', '体力提醒', '体力', '原神名片', '原神', '原神深渊', '原神剧诗', '原神幽境', '崩铁混沌', '崩铁虚构', '崩铁末日', '崩铁异相', '原神抽卡记录', '崩铁抽卡记录', '星铁抽卡记录', '绝区零抽卡记录', '杏鲍菇名片', '星布谷地名片', '崩铁名片', '星铁名片', '绳匠', '绝区零深渊', '绝区零危局', '绝区零拟境', '绝区零爬塔', '绝区零临界推演', '绝区零启幕编演', '绝区零枯萎苗圃', '绝区零迷失之地', '绝区零迷宫诡域',
    ])
    assert.deepEqual(state.commands.get('绳匠').aliases, ['绳匠名片', '绳匠卡片', '绳匠资料', '绳匠面板'])
    state.store.set(bindingKey('40001'), makeBinding())

    await state.commands.get('绳匠').handler({ ...PRIVATE, text: '~绳匠' }, '')
    assert.equal(state.replies.at(-1).text, '小鱼去找找你的绝区零绳匠名片，稍等一下～')
    assert.equal(state.images.at(-1).image.filename, '绳匠名片.png')
    assert.equal(state.images.at(-1).image.contentType, 'image/png')
    assert.equal(pngSize(state.images.at(-1).image.buffer).width, 1200)

    await state.commands.get('绳匠').handler({ ...PRIVATE, text: '~绳匠 987654321' }, '987654321')
    assert.equal(state.replies.at(-1).text, '小鱼去看看 UID 987654321 的绳匠名片，稍等一下～')
    assert.equal(state.images.at(-1).image.filename, '绳匠名片-987654321.png')

    await state.commands.get('绳匠').handler({ ...PRIVATE, text: '~绳匠 12' }, '12')
    assert.match(state.replies.at(-1).text, /8-12 位数字/)

    const before = state.images.length
    const listener = state.events.get('message').find((fn) => fn.toString().includes('绳匠(?:名片|卡片|资料|面板)?'))
    assert.ok(listener)
    await listener({ ...PRIVATE, text: '~绳匠名片12345678' })
    assert.equal(state.images.length, before + 1)
    assert.equal(state.images.at(-1).image.filename, '绳匠名片-12345678.png')
  } finally {
    await plugin.dispose()
  }
})
