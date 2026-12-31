import test from 'node:test'
import assert from 'node:assert/strict'
import plugin, { bindingKey } from '../plugins/official.miyou/lib/miyoushe.mjs'
import {
  loadHsrNamecard,
  HSR_NAMECARD_API,
  HSR_NAMECARD_FP_URL,
} from '../plugins/official.miyou/lib/miyoushe/hsr-namecard.mjs'
import { buildHsrNamecardView, renderHsrNamecard } from '../plugins/official.miyou/lib/miyoushe/hsr-namecard-render.mjs'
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

const PRIVATE = { userId: '40001', chatId: '40001', groupId: null, text: '~崩铁名片' }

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
    game_biz: 'hkrpg_cn',
    game_uid: '123456789',
    nickname: '开拓者',
    region: 'prod_gf_cn',
    level: 70,
    is_chosen: true,
    ...overrides,
  }
}

function sampleData () {
  return {
    stats: {
      active_days: 365,
      achievement_num: 1000,
      avatar_num: 60,
      chest_num: 1234,
      season_title: '银河漫游',
    },
    avatar_list: [
      { name: '流萤', level: 80, rank: 2, rarity: 5, is_chosen: true, equip: { name: '梦应归于何处' } },
      { name: '丹恒·饮月', level: 80, rank: 1, rarity: 5, equip: { name: '比阳光更明亮的' } },
      { name: '三月七', level: 80, rank: 6, rarity: 4, equip: { name: '记忆永不落幕' } },
    ],
  }
}

function sampleEndgames () {
  return {
    chaos: {
      has_data: true,
      max_floor: '其十二',
      all_floor_detail: [{ round_num: 9 }],
    },
    story: {
      has_data: true,
      max_floor: '其四',
      all_floor_detail: [{ node_1: { score: 30000 }, node_2: { score: 30000 }, node_3: { score: 40000 } }],
    },
    boss: {
      has_data: true,
      max_floor: '难度四',
      all_floor_detail: [{ node_1: { score: 3500 }, node_2: { score: 3600 }, node_3: { score: 3700 }, round_num: 5 }],
    },
    peak: {
      challenge_peak_records: [{
        has_challenge_record: true,
        boss_info: { name_mi18n: '昔在、今在、永在' },
        boss_record: {
          has_challenge_record: true,
          hard_mode: true,
          round_num: 3,
          challenge_peak_rank_icon_type: 'ChallengePeakRankIconTypeUltra',
        },
      }],
      challenge_peak_best_record_brief: {
        challenge_peak_rank_icon_type: 'ChallengePeakRankIconTypeUltra',
      },
    },
  }
}

function hsrFetch ({
  roles = [sampleRole()],
  index = null,
  endgames = null,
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
    if (u.pathname === '/game_record/app/hkrpg/api/index') {
      if (index) return index(u, calls)
      return jsonResponse({ retcode: 0, message: 'OK', data: sampleData() })
    }
    if (u.pathname.startsWith('/game_record/app/hkrpg/api/')) {
      const key = u.pathname.split('/').at(-1)
      const name = {
        challenge: 'chaos',
        challenge_story: 'story',
        challenge_boss: 'boss',
        challenge_peak: 'peak',
      }[key]
      assert.ok(name, 'unexpected endgame endpoint: ' + key)
      const custom = endgames?.[name]
      if (typeof custom === 'function') return custom(u, calls)
      if (custom === null) return jsonResponse({ retcode: -1, message: 'not ready' })
      const data = custom ?? sampleEndgames()[name]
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

test('崩铁名片查询：绑定角色、FP、DS 与本期终局', async () => {
  const mock = hsrFetch()
  const state = createCtx(mock.fetchImpl)
  const now = '2026-12-24T13:00:00.000Z'
  const info = await loadHsrNamecard(state.ctx, makeBinding(), { generatedAt: now })
  assert.equal(info.kind, 'hsr-namecard')
  assert.equal(info.uid, '123456789')
  assert.equal(info.nickname, '开拓者')
  assert.equal(info.level, 70)
  assert.equal(info.region, 'prod_gf_cn')
  assert.equal(info.target, false)
  assert.equal(info.generatedAt, now)
  assert.equal(info.endgames.chaos.max_floor, '其十二')

  const fpCalls = mock.calls.filter((c) => c.url.pathname === '/device-fp/api/getFp')
  assert.equal(fpCalls.length, 1)
  assert.equal(fpCalls[0].url.href, HSR_NAMECARD_FP_URL)
  assert.match(fpCalls[0].init.headers.DS, /^\d+,\d+,[0-9a-f]{32}$/)
  assert.match(fpCalls[0].init.headers.Cookie, /ltoken_v2=ltoken-x/)
  const fpBody = JSON.parse(fpCalls[0].init.body)
  assert.equal(fpBody.app_name, 'bbs_cn')
  assert.equal(fpBody.device_id, 'XXXXXXXX-XXXX-4XXX-8XXX-XXXXXXXXXXXX')

  const roleCalls = mock.calls.filter((c) => c.url.pathname === '/binding/api/getUserGameRolesByCookie')
  assert.equal(roleCalls.length, 1)
  assert.equal(roleCalls[0].url.searchParams.get('game_biz'), 'hkrpg_cn')

  const indexCalls = mock.calls.filter((c) => c.url.pathname === '/game_record/app/hkrpg/api/index')
  assert.equal(indexCalls.length, 1)
  assert.equal(indexCalls[0].url.href, `${HSR_NAMECARD_API}index?role_id=123456789&server=prod_gf_cn`)
  assert.match(indexCalls[0].init.headers.DS, /^\d+,\d+,[0-9a-f]{32}$/)
  assert.equal(indexCalls[0].init.headers['x-rpc-device_fp'], 'fp-123')
  assert.equal(indexCalls[0].init.headers['x-rpc-csm_source'], 'myself')

  const endCalls = mock.calls.filter((c) => c.url.pathname.startsWith('/game_record/app/hkrpg/api/challenge'))
  assert.equal(endCalls.length, 4)
  assert.deepEqual(endCalls.map((c) => c.url.pathname.split('/').at(-1)), ['challenge', 'challenge_story', 'challenge_boss', 'challenge_peak'])
  assert.deepEqual(endCalls.map((c) => c.url.searchParams.get('schedule_type')), ['1', 'Current', 'Current', 'CurrentBest'])
  assert.equal(endCalls[0].url.searchParams.get('role_id'), '123456789')
  assert.equal(endCalls[0].url.searchParams.get('server'), 'prod_gf_cn')
})

test('崩铁名片查询：优先选中的角色，指定 UID 多区服回退且不借用绑定', async () => {
  const roles = [
    sampleRole({ game_uid: '111111111', nickname: '甲', region: 'prod_gf_cn', is_chosen: false }),
    sampleRole({ game_uid: '222222222', nickname: '乙', region: 'prod_qd_cn', level: 80, is_chosen: true }),
  ]
  const chosenMock = hsrFetch({ roles })
  const chosenState = createCtx(chosenMock.fetchImpl)
  const own = await loadHsrNamecard(chosenState.ctx, makeBinding({ uid: '111111111' }))
  assert.equal(own.uid, '222222222')
  assert.equal(own.nickname, '乙')
  assert.equal(own.region, 'prod_qd_cn')
  const ownIndex = chosenMock.calls.find((c) => c.url.pathname === '/game_record/app/hkrpg/api/index')
  assert.equal(ownIndex.url.searchParams.get('server'), 'prod_qd_cn')
  assert.equal(chosenMock.calls.filter((c) => c.url.pathname === '/game_record/app/hkrpg/api/index').length, 1)

  const seen = []
  const targetMock = hsrFetch({
    index: async (u) => {
      const server = u.searchParams.get('server')
      seen.push(server)
      if (server === 'prod_gf_cn') return jsonResponse({ retcode: 10110, message: 'not found' })
      return jsonResponse({ retcode: 0, message: 'OK', data: sampleData() })
    },
  })
  const targetState = createCtx(targetMock.fetchImpl)
  const target = await loadHsrNamecard(targetState.ctx, makeBinding(), { targetUid: '987654321', generatedAt: '2026-12-24T13:00:00.000Z' })
  assert.equal(target.target, true)
  assert.equal(target.uid, '987654321')
  assert.equal(target.nickname, '开拓者')
  assert.equal(target.level, null)
  assert.equal(target.region, 'prod_qd_cn')
  assert.deepEqual(seen, ['prod_gf_cn', 'prod_qd_cn'])
  assert.equal(targetMock.calls.some((c) => c.url.pathname === '/binding/api/getUserGameRolesByCookie'), false)
  assert.equal(targetMock.calls.filter((c) => c.url.pathname === '/device-fp/api/getFp').length, 1)
  const targetEnd = targetMock.calls.find((c) => c.url.pathname === '/game_record/app/hkrpg/api/challenge')
  assert.equal(targetEnd.url.searchParams.get('server'), 'prod_qd_cn')
})

test('崩铁名片错误：未绑定、UID、无角色、未公开、验证码、登录失效与网络', async () => {
  const ok = createCtx(hsrFetch().fetchImpl)
  await assert.rejects(() => loadHsrNamecard(ok.ctx, null), /还没绑定米游社账号/)
  await assert.rejects(() => loadHsrNamecard(ok.ctx, makeBinding(), { targetUid: '123' }), /9 位数字/)

  const noRole = createCtx(hsrFetch({ roles: [] }).fetchImpl)
  await assert.rejects(() => loadHsrNamecard(noRole.ctx, makeBinding()), /没找到崩铁角色/)

  const captcha = createCtx(hsrFetch({ index: async () => jsonResponse({ retcode: 1034, message: '验证码' }) }).fetchImpl)
  await assert.rejects(() => loadHsrNamecard(captcha.ctx, makeBinding()), /人机验证/)

  const invalid = createCtx(hsrFetch({ index: async () => jsonResponse({ retcode: -100, message: '登录失效' }) }).fetchImpl)
  await assert.rejects(() => loadHsrNamecard(invalid.ctx, makeBinding()), (err) => err instanceof MiHoYoError && /登录态过期/.test(err.message))

  const privateOwn = createCtx(hsrFetch({ index: async () => jsonResponse({ retcode: 10102, message: '数据未公开' }) }).fetchImpl)
  await assert.rejects(() => loadHsrNamecard(privateOwn.ctx, makeBinding()), /崩铁战绩数据没有公开/)

  const privateTarget = createCtx(hsrFetch({ index: async () => jsonResponse({ retcode: -501000, message: '数据未公开' }) }).fetchImpl)
  await assert.rejects(() => loadHsrNamecard(privateTarget.ctx, makeBinding(), { targetUid: '987654321' }), /UID 987654321 的崩铁战绩数据没有公开/)

  const notFound = createCtx(hsrFetch({ index: async () => jsonResponse({ retcode: 10110, message: 'not found' }) }).fetchImpl)
  await assert.rejects(() => loadHsrNamecard(notFound.ctx, makeBinding(), { targetUid: '987654321' }), /没查到 UID 987654321 的公开崩铁战绩/)

  const fpFail = createCtx(hsrFetch({ fpRetcode: -1 }).fetchImpl)
  await assert.rejects(() => loadHsrNamecard(fpFail.ctx, makeBinding()), /设备校验没通过/)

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
  await assert.rejects(() => loadHsrNamecard(network.ctx, makeBinding()), /崩铁战绩接口没连上/)

  const endgameFail = createCtx(hsrFetch({
    endgames: {
      chaos: null,
      story: () => { throw new Error('network down') },
    },
  }).fetchImpl)
  const info = await loadHsrNamecard(endgameFail.ctx, makeBinding())
  assert.equal(info.endgames.chaos, null)
  assert.equal(info.endgames.story, null)
  assert.equal(info.endgames.boss.max_floor, '难度四')
})

test('崩铁名片渲染：视图整理、终局文案、角色选择与 PNG', () => {
  const info = {
    uid: '123456789',
    nickname: '小星',
    region: 'prod_qd_cn',
    level: 70,
    target: false,
    data: sampleData(),
    endgames: sampleEndgames(),
    generatedAt: '2026-12-24T13:00:00.000Z',
  }
  const view = buildHsrNamecardView(info)
  assert.equal(view.uid, '123456789')
  assert.equal(view.nickname, '小星')
  assert.equal(view.regionName, '无名客')
  assert.equal(view.narrative, '开拓等级 70 · 赛季称号 银河漫游')
  assert.deepEqual(view.metrics.map((m) => m.value), ['365', '1,000', '60', '1,234'])
  assert.equal(view.characters.length, 1)
  assert.equal(view.characters[0].name, '流萤')
  assert.equal(view.characters[0].equip, '梦应归于何处')
  assert.equal(view.avatarCount, '60')
  assert.equal(view.endgames.length, 4)

  const tiles = Object.fromEntries(view.endgames.map((t) => [t.key, t]))
  assert.equal(tiles.chaos.label, '混沌回忆')
  assert.equal(tiles.chaos.main, '其十二')
  assert.equal(tiles.chaos.sub, '使用 9 轮')
  assert.equal(tiles.story.main, '其四')
  assert.equal(tiles.story.sub, '最终 100,000 分')
  assert.equal(tiles.boss.main, '难度四')
  assert.equal(tiles.boss.sub, '最终 10,800 分')
  assert.equal(tiles.peak.main, '绝境王棋')
  assert.equal(tiles.peak.sub, '昔在、今在、永在 · 王棋 3 轮 · 彩框')
  assert.equal(tiles.peak.off, false)

  const png = renderHsrNamecard(info)
  const size = pngSize(png)
  assert.equal(size.width, 1200)
  assert.equal(size.height > 1000, true)
  assert.equal(png.length > 5000, true)
  assert.throws(() => renderHsrNamecard(null), /缺少崩铁名片数据/)
  assert.throws(() => buildHsrNamecardView({ data: null }), /缺少崩铁名片数据/)

  const empty = buildHsrNamecardView({ uid: '111111111', data: {} })
  assert.deepEqual(empty.characters, [])
  assert.equal(empty.endgames.length, 4)
  assert.equal(empty.endgames.every((t) => t.off), true)
  assert.equal(empty.endgames[0].main, '本期暂无记录')
  assert.equal(renderHsrNamecard({ uid: '111111111', data: {} }).length > 2000, true)

  const fallbackAvatars = [
    { name: '低星', level: 80, rarity: 4, rank: 6 },
    { name: '高星低级别', level: 80, rarity: 5, rank: 1 },
    { name: '高星满级', level: 90, rarity: 5, rank: 0 },
  ]
  const fallback = buildHsrNamecardView({ data: { avatar_list: fallbackAvatars }, uid: '123456789' })
  assert.deepEqual(fallback.characters.map((c) => c.name), ['高星满级', '高星低级别', '低星'])

  const peakTiles = buildHsrNamecardView({
    data: sampleData(),
    endgames: {
      peak: {
        challenge_peak_records: [{
          has_challenge_record: false,
          boss_info: { name_mi18n: '测试王棋' },
          boss_record: { has_challenge_record: false },
        }],
      },
      chaos: { has_data: false },
    },
  }).endgames
  const peak = peakTiles.find((t) => t.key === 'peak')
  assert.equal(peak.main, '本期暂无记录')
  assert.equal(peak.sub, '测试王棋')
  assert.equal(peak.off, false)
  assert.equal(peakTiles.find((t) => t.key === 'chaos').off, true)
})

test('插件指令：崩铁名片/星铁名片与粘连 UID 监听', async () => {
  const mock = hsrFetch()
  const state = createCtx(mock.fetchImpl)
  await plugin.setup(state.ctx)
  try {
    assert.deepEqual([...state.commands.keys()], [
      '扫码绑定', '解除绑定', '签到', '自动签到', '体力提醒', '体力', '原神名片', '原神', '原神深渊', '原神剧诗', '原神幽境', '崩铁混沌', '崩铁虚构', '崩铁末日', '崩铁异相', '原神抽卡记录', '崩铁抽卡记录', '星铁抽卡记录', '绝区零抽卡记录', '杏鲍菇名片', '星布谷地名片', '崩铁名片', '星铁名片', '绳匠', '绝区零深渊', '绝区零危局', '绝区零拟境', '绝区零爬塔', '绝区零临界推演', '绝区零启幕编演', '绝区零枯萎苗圃', '绝区零迷失之地', '绝区零迷宫诡域',
    ])
    state.store.set(bindingKey('40001'), makeBinding())

    await state.commands.get('崩铁名片').handler({ ...PRIVATE, text: '~崩铁名片' }, '')
    assert.equal(state.replies.at(-1).text, '小鱼去找找你的崩铁开拓者名片，稍等一下～')
    assert.equal(state.images.at(-1).image.filename, '崩铁名片.png')
    assert.equal(state.images.at(-1).image.contentType, 'image/png')
    assert.equal(pngSize(state.images.at(-1).image.buffer).width, 1200)

    await state.commands.get('星铁名片').handler({ ...PRIVATE, text: '~星铁名片 987654321' }, '987654321')
    assert.equal(state.replies.at(-1).text, '小鱼去看看 UID 987654321 的崩铁名片，稍等一下～')
    assert.equal(state.images.at(-1).image.filename, '崩铁名片-987654321.png')

    await state.commands.get('崩铁名片').handler({ ...PRIVATE, text: '~崩铁名片 12' }, '12')
    assert.match(state.replies.at(-1).text, /9 位数字/)

    const before = state.images.length
    const listener = state.events.get('message').find((fn) => fn.toString().includes('崩铁|星铁'))
    assert.ok(listener)
    await listener({ ...PRIVATE, text: '~星铁名片987654321' })
    assert.equal(state.images.length, before + 1)
    assert.equal(state.images.at(-1).image.filename, '崩铁名片-987654321.png')
  } finally {
    await plugin.dispose()
  }
})
