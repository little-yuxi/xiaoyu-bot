import test from 'node:test'
import assert from 'node:assert/strict'
import plugin, { bindingKey } from '../plugins/official.miyou/lib/miyoushe.mjs'
import {
  loadHsrEndgame,
  normalizeHsrEndgamePeriod,
  hasHsrEndgameData,
  hsrEndgameNoDataText,
  HSR_ENDGAME_API,
  HSR_ENDGAME_MODES,
} from '../plugins/official.miyou/lib/miyoushe/hsr-endgame.mjs'
import { buildHsrEndgameView, renderHsrEndgame } from '../plugins/official.miyou/lib/miyoushe/hsr-endgame-render.mjs'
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

function makeBinding (overrides = {}) {
  return {
    uid: '123456789',
    nickname: '和纱',
    region: 'cn_gf01',
    ck: 'stuid=9001; stoken=secret-token; ltoken=secret-lt; mid=8001',
    deviceId: 'xxxxxxxx-xxxx-4xxx-8xxx-xxxxxxxxxxxx',
    boundAt: '2026-12-24T00:00:00.000Z',
    ...overrides,
  }
}

function t (year, month, day, hour = 0, minute = 0) {
  return { year, month, day, hour, minute }
}

function avatar (id, level = 80) {
  return { id, level, rarity: 5, icon: 'https://example.invalid/icon.png' }
}

function node (avatars, time, extra = {}) {
  return { avatars, challenge_time: time, ...extra }
}

function chaosData (overrides = {}) {
  return {
    has_data: true,
    max_floor: '漆黑残响其十二',
    star_num: 36,
    battle_num: 3,
    groups: [
      { status: 'Running', name_mi18n: '漆黑残响', begin_time: t(2026, 12, 14, 4), end_time: t(2027, 1, 25, 4) },
      { status: 'End', name_mi18n: '物竞天择', begin_time: t(2026, 10, 27, 4), end_time: t(2026, 12, 14, 4) },
    ],
    all_floor_detail: [{
      name: '漆黑残响其十二星启模式',
      round_num: 7,
      star_num: 4,
      node_1: node([avatar(1407), avatar(1415)], t(2026, 12, 16, 19, 17)),
      node_2: node([avatar(1415), avatar(1506)], t(2026, 12, 16, 19, 22)),
      node_3: node([avatar(1506), avatar(1407)], t(2026, 12, 16, 19, 25)),
    }],
    ...overrides,
  }
}

function storyData (overrides = {}) {
  return {
    has_data: true,
    max_floor: '取象为文其四',
    star_num: 12,
    battle_num: 3,
    groups: [
      { status: 'Running', name_mi18n: '虚事成理', begin_time: t(2026, 11, 30, 4), end_time: t(2027, 1, 11, 4) },
      { status: 'End', name_mi18n: '取象为文', begin_time: t(2026, 10, 19, 4), end_time: t(2026, 11, 30, 4) },
    ],
    all_floor_detail: [{
      name: '取象为文其四星启模式',
      round_num: 8,
      star_num: 4,
      node_1: node([avatar(1415), avatar(1407)], t(2026, 10, 19, 8, 15), { score: '35080', buff: '赋格' }),
      node_2: node([avatar(1407), avatar(1506)], t(2026, 10, 19, 8, 25), { score: '40000', buff: '笑韵' }),
      node_3: node([avatar(1506), avatar(1415)], t(2026, 10, 19, 8, 30), { score: '40000', buff: '赋格' }),
    }],
    ...overrides,
  }
}

function bossData (overrides = {}) {
  return {
    has_data: true,
    max_floor: '领航冥茫·难度04',
    battle_num: 2,
    groups: [{
      status: 'Running',
      name_mi18n: '领航冥茫',
      begin_time: t(2026, 11, 16, 4),
      end_time: t(2026, 12, 28, 4),
      upper_boss: { name_mi18n: '含辛茹苦的列车长' },
      lower_boss: { name_mi18n: '枯茎朽骨的引路人' },
      tierce_boss: { name_mi18n: '芒寒色正的银骑士' },
    }],
    all_floor_detail: [{
      name: '领航冥茫·难度04星启模式',
      star_num: 4,
      node_1: node([avatar(1506), avatar(1407)], t(2026, 11, 16, 7, 47), { score: '3882', buff: '魔法时间' }),
      node_2: node([avatar(1407), avatar(1415)], t(2026, 11, 16, 7, 53), { score: '3769', buff: '攻无不克' }),
      node_3: node([avatar(1415), avatar(1506)], t(2026, 11, 16, 7, 59), { score: '3549', buff: '膏腴之地' }),
    }],
    ...overrides,
  }
}

function peakCurrentRecord (overrides = {}) {
  return {
    group: { status: 'End', name_mi18n: '喜笑与悲泣', begin_time: t(2026, 12, 23, 4), end_time: t(2027, 2, 1, 4) },
    boss_info: { name_mi18n: '贪欢的神颅' },
    boss_record: {
      has_challenge_record: true,
      hard_mode: true,
      round_num: 2,
      challenge_time: t(2026, 12, 24, 1, 10),
      buff: { name_mi18n: '捧腹大笑' },
      avatars: [avatar(1506), avatar(1502)],
      challenge_peak_rank_icon_type: 'ChallengePeakRankIconTypeUltra',
    },
    mob_stars: 9,
    mob_infos: [
      { maze_id: 1201, name: '骑士（一）', monster_name: '「星核猎手」萨姆' },
      { maze_id: 1202, name: '骑士（二）', monster_name: '银枝' },
      { maze_id: 1203, name: '骑士（三）', monster_name: '昔在、今在、永在' },
    ],
    mob_records: [
      { maze_id: 1201, round_num: 2, star_num: 3, challenge_time: t(2026, 12, 24, 1, 5), avatars: [avatar(1415)] },
      { maze_id: 1202, round_num: 0, star_num: 3, challenge_time: t(2026, 12, 24, 1, 15), avatars: [avatar(1503)] },
      { maze_id: 1203, round_num: 1, star_num: 3, challenge_time: t(2026, 12, 24, 1, 20), avatars: [avatar(1407)] },
    ],
    ...overrides,
  }
}

function peakPrevRecord (overrides = {}) {
  return {
    group: { status: 'End', name_mi18n: '隐藏关卡', begin_time: t(2026, 11, 11, 4), end_time: t(2026, 12, 23, 4) },
    boss_info: { name_mi18n: '万色返空主，归寂' },
    boss_record: {
      has_challenge_record: true,
      hard_mode: true,
      round_num: 3,
      challenge_time: t(2026, 12, 20, 20, 30),
      buff: { name_mi18n: '背水一战' },
      avatars: [avatar(8007), avatar(1503)],
      challenge_peak_rank_icon_type: 'ChallengePeakRankIconTypeGold',
    },
    battle_num: 2,
    mob_stars: 0,
    mob_infos: [],
    mob_records: [],
    ...overrides,
  }
}

function peakData (brief = { total_battle_num: 1, mob_stars: 9, challenge_peak_rank_icon_type: 'ChallengePeakRankIconTypeUltra' }) {
  return {
    challenge_peak_records: [peakCurrentRecord(), peakPrevRecord()],
    challenge_peak_best_record_brief: brief,
  }
}

function endgameFetch ({ fpRetcode = 0, respond = null } = {}) {
  const calls = []
  const o = { uid: '123456789', nickname: '旅行者', region: 'cn_gf01' }
  const fetchImpl = async (url, init = {}) => {
    const u = new URL(String(url))
    calls.push({ url: u, init })
    const path = u.pathname
    if (path === '/account/ma-cn-session/app/exchange') {
      const body = JSON.parse(init.body)
      return jsonResponse({ retcode: 0, message: 'OK', data: { token: { token: body.dst_token_type === 2 ? 'ltoken-x' : 'cookie-x' } } })
    }
    if (path === '/device-fp/api/getFp') {
      if (fpRetcode) return jsonResponse({ retcode: fpRetcode, message: 'bad fp' })
      return jsonResponse({ retcode: 0, message: 'OK', data: { device_fp: 'fp-123' } })
    }
    if (path === '/binding/api/getUserGameRolesByCookie') {
      return jsonResponse({
        retcode: 0,
        message: 'OK',
        data: { list: [{ game_biz: 'hkrpg_cn', game_uid: '150403095', nickname: '情话', region: 'prod_gf_cn', level: 70, is_chosen: true }] },
      })
    }
    if (path.startsWith('/game_record/app/hkrpg/api/')) {
      if (respond) {
        const custom = respond({ path, query: u.searchParams, init, calls })
        if (custom !== undefined) return jsonResponse(custom)
      }
      const endpoint = path.split('/').pop()
      if (endpoint === 'challenge') return jsonResponse({ retcode: 0, message: 'OK', data: chaosData() })
      if (endpoint === 'challenge_story') return jsonResponse({ retcode: 0, message: 'OK', data: storyData() })
      if (endpoint === 'challenge_boss') return jsonResponse({ retcode: 0, message: 'OK', data: bossData() })
      if (endpoint === 'challenge_peak') {
        const isPrev = u.searchParams.get('schedule_type') === 'History'
        return jsonResponse({ retcode: 0, message: 'OK', data: isPrev ? peakData(null) : peakData() })
      }
    }
    throw new Error('unexpected fetch: ' + path)
  }
  return { fetchImpl, calls, o }
}

function pngSize (buf) {
  assert.equal(buf.length > 8, true)
  assert.equal(buf.subarray(0, 8).toString('hex'), '89504e470d0a1a0a')
  return { width: buf.readUInt32BE(16), height: buf.readUInt32BE(20) }
}

function info (mode, period, data, overrides = {}) {
  return {
    kind: 'hsr-endgame',
    mode,
    period,
    uid: '150403095',
    region: 'prod_gf_cn',
    target: false,
    nickname: '情话',
    level: 70,
    data,
    generatedAt: '2026-12-24T14:00:00.000Z',
    ...overrides,
  }
}

test('崩铁终局查询：四模式端点、周期、FP/DS、只用自己的绑定', async () => {
  assert.equal(normalizeHsrEndgamePeriod(''), 'current')
  assert.equal(normalizeHsrEndgamePeriod('本期'), 'current')
  assert.equal(normalizeHsrEndgamePeriod('上期'), 'prev')
  assert.equal(normalizeHsrEndgamePeriod('History'), 'prev')
  assert.equal(normalizeHsrEndgamePeriod('下期'), null)
  assert.equal(HSR_ENDGAME_MODES.chaos.endpoint, 'challenge')
  assert.equal(HSR_ENDGAME_MODES.story.schedule.prev, 'Last')
  assert.equal(HSR_ENDGAME_MODES.peak.schedule.current, 'CurrentBest')

  const mock = endgameFetch()
  const state = createCtx(mock.fetchImpl)
  state.store.set(bindingKey('40001'), makeBinding())
  await plugin.setup(state.ctx)
  try {
    const binding = await state.ctx.storage.get(bindingKey('40001'))
    const chaos = await loadHsrEndgame(state.ctx, binding, { mode: 'chaos', period: 'current' })
    assert.equal(chaos.uid, '150403095')
    assert.equal(chaos.region, 'prod_gf_cn')
    assert.equal(chaos.nickname, '情话')
    assert.equal(chaos.level, 70)
    assert.equal(chaos.target, false)
    assert.equal(chaos.period, 'current')
    assert.equal(chaos.data.max_floor, '漆黑残响其十二')

    const story = await loadHsrEndgame(state.ctx, binding, { mode: 'story', period: 'prev' })
    assert.equal(story.period, 'prev')
    assert.equal(story.nickname, '情话')
    const boss = await loadHsrEndgame(state.ctx, binding, { mode: 'boss' })
    assert.equal(boss.period, 'current')
    assert.equal(boss.nickname, '情话')
    const peak = await loadHsrEndgame(state.ctx, binding, { mode: 'peak' })
    assert.equal(peak.uid, '150403095')

    const roleCall = mock.calls.find((c) => c.url.pathname === '/binding/api/getUserGameRolesByCookie')
    assert.ok(roleCall)
    assert.equal(roleCall.url.searchParams.get('game_biz'), 'hkrpg_cn')
    assert.equal(roleCall.init.headers['x-rpc-signgame'], 'hkrpg')
    const gameCalls = mock.calls.filter((c) => c.url.pathname.startsWith('/game_record/app/hkrpg/api/'))
    assert.deepEqual(gameCalls.map((c) => [c.url.pathname.split('/').pop(), c.url.searchParams.get('role_id'), c.url.searchParams.get('schedule_type'), c.url.searchParams.get('server')]), [
      ['challenge', '150403095', '1', 'prod_gf_cn'],
      ['challenge_story', '150403095', 'Last', 'prod_gf_cn'],
      ['challenge_boss', '150403095', 'Current', 'prod_gf_cn'],
      ['challenge_peak', '150403095', 'CurrentBest', 'prod_gf_cn'],
    ])
    for (const c of gameCalls) {
      assert.equal(c.init.headers['x-rpc-client_type'], '5')
      assert.equal(c.init.headers['x-rpc-device_fp'], 'fp-123')
      assert.equal(c.init.headers['x-rpc-csm_source'], 'myself')
      assert.match(c.init.headers.DS, /^\d+,\d+,[0-9a-f]{32}$/)
      assert.match(c.init.headers.Cookie, /stoken=secret-token/)
      assert.match(c.init.headers.Cookie, /ltoken=ltoken-x/)
    }
    assert.ok(gameCalls.every((c) => c.url.origin + c.url.pathname === HSR_ENDGAME_API + c.url.pathname.split('/').pop()))
  } finally {
    await plugin.dispose()
  }
})

test('崩铁终局查询：指定 UID 只试公开区服、不调角色列表；隐私与参数错误', async () => {
  const seenRegions = []
  const mock = endgameFetch({
    respond: ({ path, query }) => {
      if (path.endsWith('/challenge') && query.get('role_id') === '123456789') {
        seenRegions.push(query.get('server'))
        if (query.get('server') === 'prod_qd_cn') {
          return { retcode: 0, message: 'OK', data: { ...chaosData(), role: { nickname: '公开开拓者', level: 66 } } }
        }
        return { retcode: -100, message: '请先登录' }
      }
    },
  })
  const state = createCtx(mock.fetchImpl)
  await plugin.setup(state.ctx)
  try {
    const binding = makeBinding()
    const result = await loadHsrEndgame(state.ctx, binding, { mode: 'chaos', period: 'current', targetUid: '123456789' })
    assert.equal(result.target, true)
    assert.equal(result.uid, '123456789')
    assert.equal(result.region, 'prod_qd_cn')
    assert.equal(result.nickname, '公开开拓者')
    assert.equal(result.level, 66)
    assert.deepEqual(seenRegions, ['prod_gf_cn', 'prod_qd_cn'])
    assert.equal(mock.calls.some((c) => c.url.pathname === '/binding/api/getUserGameRolesByCookie'), false)

    await assert.rejects(
      () => loadHsrEndgame(state.ctx, binding, { mode: 'chaos', period: 'current', targetUid: '12345' }),
      (err) => err instanceof MiHoYoError && /应该是 9 位数字/.test(err.message),
    )
    await assert.rejects(
      () => loadHsrEndgame(state.ctx, binding, { mode: 'nope' }),
      (err) => err instanceof MiHoYoError && /不认识的崩铁终局玩法/.test(err.message),
    )
    await assert.rejects(
      () => loadHsrEndgame(state.ctx, binding, { mode: 'chaos', period: 'next' }),
      (err) => err instanceof MiHoYoError && /只分本期和上期/.test(err.message),
    )
    await assert.rejects(
      () => loadHsrEndgame(state.ctx, null, { mode: 'chaos' }),
      (err) => err instanceof MiHoYoError && /还没绑定米游社账号/.test(err.message),
    )

    const mockPrivate = endgameFetch({
      respond: ({ path }) => {
        if (path.endsWith('/challenge')) return { retcode: 10102, message: '未公开' }
      },
    })
    const state2 = createCtx(mockPrivate.fetchImpl)
    await assert.rejects(
      () => loadHsrEndgame(state2.ctx, makeBinding(), { mode: 'chaos', targetUid: '123456789' }),
      (err) => err instanceof MiHoYoError && /没查到 UID 123456789 的公开混沌回忆战绩哦～ 可能 UID 写错了、区服不对，或者对方没有公开战绩～/.test(err.message),
    )
  } finally {
    await plugin.dispose()
  }
})

test('崩铁终局查询：错误码、FP 失败、网络错误和无记录文案', async () => {
  async function expectError (mockOptions, pattern, opts = { mode: 'chaos', period: 'current' }) {
    const mock = endgameFetch(mockOptions)
    const state = createCtx(mock.fetchImpl)
    await assert.rejects(
      () => loadHsrEndgame(state.ctx, makeBinding(), opts),
      (err) => err instanceof MiHoYoError && pattern.test(err.message),
    )
  }
  await expectError({ respond: () => ({ retcode: 1034, message: '需要验证' }) }, /人机验证.*（1034）/)
  await expectError({ respond: () => ({ retcode: -100, message: '请先登录' }) }, /登录态过期了/)
  await expectError({ respond: () => ({ retcode: 5003, message: '异常' }) }, /账号异常/)
  await expectError({ respond: () => ({ retcode: 10102, message: '未公开' }) }, /数据没有公开/)
  await expectError({ respond: () => ({ retcode: 9999, message: 'boom' }) }, /混沌回忆没查成（9999：boom）/)
  await expectError({ respond: () => ({ retcode: 0, message: 'OK', data: { has_data: false, all_floor_detail: [] } }) }, /本期还没有混沌回忆的记录，先去挑战一下吧～/)
  await expectError({ fpRetcode: 1 }, /米游社设备校验没通过/)
  await expectError({ respond: () => { throw new Error('network down') } }, /米游社混沌回忆接口没连上/)
  await expectError(
    { respond: () => ({ retcode: 0, message: 'OK', data: { challenge_peak_records: [peakCurrentRecord()], challenge_peak_best_record_brief: null } }) },
    /上期还没有异相仲裁的记录，先去挑战一下吧～/,
    { mode: 'peak', period: 'prev' },
  )

  assert.equal(hsrEndgameNoDataText('story', 'prev'), '上期还没有虚构叙事的记录，先去挑战一下吧～')
  assert.equal(hasHsrEndgameData('chaos', 'current', chaosData()), true)
  assert.equal(hasHsrEndgameData('chaos', 'current', { has_data: false, all_floor_detail: [] }), false)
  assert.equal(hasHsrEndgameData('peak', 'prev', { challenge_peak_records: [peakCurrentRecord()] }), false)
  assert.equal(hasHsrEndgameData('peak', 'current', peakData()), true)
})

test('崩铁终局视图：混沌/虚构/末日/异相与空状态', () => {
  const chaos = buildHsrEndgameView(info('chaos', 'current', chaosData()))
  assert.equal(chaos.empty, false)
  assert.equal(chaos.title, '崩铁混沌回忆')
  assert.equal(chaos.modeLabel, '混沌回忆')
  assert.equal(chaos.overviewTitle, '混沌小总览')
  assert.equal(chaos.periodLabel, '本期 · 漆黑残响')
  assert.equal(chaos.extra, '活动时间 12-14 ～ 01-25')
  assert.deepEqual(chaos.metrics.map((m) => [m.label, m.value, m.unit]), [
    ['总轮次', '7', '轮'], ['最高层', '其十二', ''], ['战斗次数', '3', '次'],
  ])
  assert.equal(chaos.floorName, '漆黑残响其十二星启模式')
  assert.equal(chaos.floorStars, 4)
  assert.equal(chaos.floorStarMax, 4)
  assert.equal(chaos.sections[0].title, '最高层阵容')
  assert.deepEqual(chaos.sections[0].cards.map((c) => c.title), ['节点1', '节点2', '节点3'])
  assert.equal(chaos.sections[0].cards[0].subtitle, '12-16 19:17')
  assert.deepEqual(chaos.sections[0].cards[0].avatars.map((a) => a.name), ['遐蝶', '昔涟'])
  assert.equal(chaos.sections[0].cards[0].buff, '')
  assert.equal(chaos.sections[0].cards[0].score, null)

  const starData = chaosData()
  starData.all_floor_detail[0].node_1 = node([avatar(1511)], t(2026, 12, 16, 19, 17))
  const starView = buildHsrEndgameView(info('chaos', 'current', starData))
  assert.equal(starView.sections[0].cards[0].avatars[0].name, '星神＊阿哈')

  const story = buildHsrEndgameView(info('story', 'prev', storyData()))
  assert.equal(story.title, '崩铁虚构叙事')
  assert.equal(story.periodLabel, '上期 · 取象为文')
  assert.equal(story.extra, '活动时间 10-19 ～ 11-30')
  assert.deepEqual(story.metrics.map((m) => [m.label, m.value]), [['总轮次', '8'], ['最高层', '其四'], ['战斗次数', '3']])
  assert.equal(story.sections[0].title, '最高层舞台')
  assert.equal(story.sections[0].cards[0].score, 35080)
  assert.equal(story.sections[0].cards[0].buff, '赋格')
  assert.equal(story.sections[0].cards[1].buff, '笑韵')

  const boss = buildHsrEndgameView(info('boss', 'current', bossData()))
  assert.equal(boss.title, '崩铁末日幻影')
  assert.equal(boss.periodLabel, '本期 · 领航冥茫')
  assert.deepEqual(boss.metrics.map((m) => [m.label, m.value, m.unit]), [
    ['最高难度', '难度4', ''], ['战斗次数', '2', '次'], ['总得分', '11,200', '分'],
  ])
  assert.equal(boss.sections[0].title, '首领战况')
  assert.deepEqual(boss.sections[0].cards.map((c) => c.title), ['含辛茹苦的列车长', '枯茎朽骨的引路人', '芒寒色正的银骑士'])
  assert.equal(boss.sections[0].cards[0].score, 3882)
  assert.equal(boss.sections[0].cards[2].buff, '膏腴之地')

  const peak = buildHsrEndgameView(info('peak', 'current', peakData()))
  assert.equal(peak.title, '崩铁异相仲裁')
  assert.equal(peak.overviewTitle, '异相小总览')
  assert.equal(peak.periodLabel, '本期 · 贪欢的神颅')
  assert.equal(peak.extra, '喜笑与悲泣 · 12-23 ～ 02-01')
  assert.equal(peak.modeBanner, '绝境王棋')
  assert.equal(peak.rankText, '王棋头像框 · 彩框 · Ultra')
  assert.deepEqual(peak.metrics.map((m) => [m.label, m.value, m.unit]), [
    ['王棋结果', '已通关', ''], ['王棋轮次', '2', '轮'], ['骑士星数', '9/9', ''], ['战斗次数', '1', '次'],
  ])
  assert.deepEqual(peak.sections.map((s) => s.title), ['王棋挑战', '骑士挑战'])
  assert.equal(peak.sections[0].cards[0].title, '贪欢的神颅')
  assert.equal(peak.sections[0].cards[0].buff, '捧腹大笑')
  assert.match(peak.sections[0].cards[0].subtitle, /绝境王棋 · 2轮/)
  assert.deepEqual(peak.sections[0].cards[0].avatars.map((a) => a.name), ['银狼LV.999', '爻光'])
  assert.equal(peak.sections[1].cards[0].title, '骑士（一）')
  assert.match(peak.sections[1].cards[0].subtitle, /「星核猎手」萨姆 · 2轮/)
  assert.equal(peak.sections[1].cards[0].stars, 3)

  const peakPrev = buildHsrEndgameView(info('peak', 'prev', peakData(null)))
  assert.equal(peakPrev.periodLabel, '上期 · 万色返空主，归寂')
  assert.equal(peakPrev.extra, '隐藏关卡 · 11-11 ～ 12-23')
  assert.equal(peakPrev.metrics.find((m) => m.label === '战斗次数').value, '3')
  assert.equal(peakPrev.sections[0].cards[0].buff, '背水一战')
  assert.match(peakPrev.sections[0].cards[0].subtitle, /3轮/)
  assert.equal(peakPrev.sections[0].cards[0].avatars[0].name, '穹·记忆')

  const empty = buildHsrEndgameView(info('chaos', 'current', { has_data: false, all_floor_detail: [] }))
  assert.equal(empty.empty, true)
  assert.equal(empty.emptyMessage, '本期还没有混沌回忆的记录，先去挑战一下吧～')
})

test('崩铁终局渲染：纯 Node PNG、四模式与空卡片', () => {
  const cases = [
    ['chaos', 'current', chaosData()],
    ['story', 'prev', storyData()],
    ['boss', 'current', bossData()],
    ['peak', 'current', peakData()],
    ['peak', 'prev', peakData(null)],
  ]
  for (const [mode, period, data] of cases) {
    const png = renderHsrEndgame(info(mode, period, data))
    const size = pngSize(png)
    assert.equal(size.width, 1200)
    assert.equal(size.height > 900 && size.height < 3000, true)
    assert.equal(png.length > 10000, true)
  }
  const again = renderHsrEndgame(info('peak', 'current', peakData()))
  assert.deepEqual(again, renderHsrEndgame(info('peak', 'current', peakData())))
  const emptyPng = renderHsrEndgame(info('chaos', 'current', { has_data: false, all_floor_detail: [] }))
  const emptySize = pngSize(emptyPng)
  assert.equal(emptySize.width, 1200)
  assert.equal(emptySize.height < 900, true)
})

test('插件指令：崩铁四终局命令、别名、周期、UID、文件名和参数错误', async () => {
  const mock = endgameFetch()
  const state = createCtx(mock.fetchImpl)
  await plugin.setup(state.ctx)
  try {
    assert.deepEqual([...state.commands.keys()], [
      '扫码绑定', '解除绑定', '签到', '自动签到', '体力提醒', '体力', '原神名片', '原神', '原神深渊', '原神剧诗', '原神幽境',
      '崩铁混沌', '崩铁虚构', '崩铁末日', '崩铁异相', '原神抽卡记录', '崩铁抽卡记录', '星铁抽卡记录',
      '绝区零抽卡记录', '杏鲍菇名片', '星布谷地名片', '崩铁名片', '星铁名片', '绳匠', '绝区零深渊', '绝区零危局', '绝区零拟境', '绝区零爬塔', '绝区零临界推演', '绝区零启幕编演', '绝区零枯萎苗圃', '绝区零迷失之地', '绝区零迷宫诡域',
    ])
    assert.deepEqual(state.commands.get('崩铁混沌').aliases, ['混沌', '崩铁混沌回忆', '混沌回忆', '星铁混沌'])
    assert.deepEqual(state.commands.get('崩铁虚构').aliases, ['虚构', '崩铁虚构叙事', '虚构叙事', '星铁虚构'])
    assert.deepEqual(state.commands.get('崩铁末日').aliases, ['末日', '崩铁末日幻影', '末日幻影', '星铁末日'])
    assert.deepEqual(state.commands.get('崩铁异相').aliases, ['异相', '崩铁仲裁', '仲裁', '崩铁异相仲裁', '异相仲裁', '星铁异相'])
    state.store.set(bindingKey('40001'), makeBinding())
    const message = { userId: '40001', chatId: '40001', groupId: null, text: '~崩铁混沌' }

    await state.commands.get('崩铁混沌').handler({ ...message }, '')
    assert.equal(state.replies.at(-1).text, '小鱼去翻翻混沌回忆战绩，稍等一下～')
    assert.equal(state.images.at(-1).image.filename, '崩铁混沌.png')
    assert.equal(pngSize(state.images.at(-1).image.buffer).width, 1200)

    await state.commands.get('崩铁虚构').handler({ ...message, text: '~崩铁虚构 上期' }, '上期')
    assert.equal(state.replies.at(-1).text, '小鱼去翻翻上期虚构叙事战绩，稍等一下～')
    assert.equal(state.images.at(-1).image.filename, '崩铁虚构-上期.png')
    const storyCall = mock.calls.filter((c) => c.url.pathname === '/game_record/app/hkrpg/api/challenge_story').at(-1)
    assert.equal(storyCall.url.searchParams.get('schedule_type'), 'Last')
    assert.equal(storyCall.url.searchParams.get('role_id'), '150403095')

    await state.commands.get('崩铁末日').handler({ ...message, text: '~崩铁末日 123456789' }, '123456789')
    assert.equal(state.replies.at(-1).text, '小鱼去翻翻 UID 123456789 的末日幻影战绩，稍等一下～')
    assert.equal(state.images.at(-1).image.filename, '崩铁末日-123456789.png')
    const bossCall = mock.calls.filter((c) => c.url.pathname === '/game_record/app/hkrpg/api/challenge_boss').at(-1)
    assert.equal(bossCall.url.searchParams.get('role_id'), '123456789')
    assert.equal(bossCall.url.searchParams.get('schedule_type'), 'Current')

    await state.commands.get('崩铁异相').handler({ ...message, text: '~崩铁异相 历史' }, '历史')
    assert.equal(state.replies.at(-1).text, '小鱼去翻翻上期异相仲裁战绩，稍等一下～')
    assert.equal(state.images.at(-1).image.filename, '崩铁异相-上期.png')
    const peakCall = mock.calls.filter((c) => c.url.pathname === '/game_record/app/hkrpg/api/challenge_peak').at(-1)
    assert.equal(peakCall.url.searchParams.get('schedule_type'), 'History')

    const beforeImages = state.images.length
    await state.commands.get('崩铁混沌').handler({ ...message, text: '~崩铁混沌 下期' }, '下期')
    assert.equal(state.replies.at(-1).text, '混沌回忆记录只分本期和上期，还能带 9 位 UID 查公开战绩哦～ 可以发：~崩铁混沌 [上期] [UID]')
    assert.equal(state.images.length, beforeImages)

    await state.commands.get('崩铁虚构').handler({ ...message, text: '~崩铁虚构 123' }, '123')
    assert.equal(state.replies.at(-1).text, 'UID 好像写得不对哦～ 应该是 9 位数字～')
    assert.equal(state.images.length, beforeImages)
  } finally {
    await plugin.dispose()
  }
})
