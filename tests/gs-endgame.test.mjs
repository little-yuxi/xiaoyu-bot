import test from 'node:test'
import assert from 'node:assert/strict'
import plugin, { bindingKey } from '../plugins/official.miyou/lib/miyoushe.mjs'
import {
  loadGsEndgame,
  normalizeGsEndgamePeriod,
  GS_ENDGAME_API,
  GS_ENDGAME_FP_URL,
} from '../plugins/official.miyou/lib/miyoushe/gs-endgame.mjs'
import { buildGsEndgameView, renderGsEndgame } from '../plugins/official.miyou/lib/miyoushe/gs-endgame-render.mjs'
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

const MEDALS = [1, 1, 1, 1, 1, 1, 0, 0, 1, 1, 0, 0]

function theaterRound (overrides = {}) {
  return {
    round_id: 1,
    is_tarot: false,
    is_get_medal: true,
    finish_time: 1797679382,
    avatars: [
      { avatar_id: 10000096, level: 90, avatar_type: 2 },
      { avatar_id: 10000060, level: 90, avatar_type: 1 },
    ],
    buffs: [{ name: '蒸发祝福', level: 2 }, { name: '火晶祝福', level: 0 }],
    splendour_buff: { summary: { total_level: 4 }, buffs: [{ name: '蒸发祝福', level: 2 }] },
    enemies: [{ name: '建造特化型机关·芒' }, { name: '机关·侦察记录型·芒' }],
    choice_cards: [{ name: '伙伴·邂逅多多' }, { name: '惊喜·敏锐选择' }],
    ...overrides,
  }
}

function theaterItem (overrides = {}) {
  const rounds = [
    theaterRound(),
    theaterRound({
      round_id: 2,
      is_tarot: true,
      tarot_serial_no: 1,
      is_get_medal: false,
      finish_time: 0,
      avatars: [],
      buffs: [],
      splendour_buff: {},
      enemies: [],
      choice_cards: [],
    }),
  ]
  return {
    schedule: { start_date_time: { year: 2026, month: 12 }, end_date_time: { year: 2027, month: 1 } },
    stat: {
      difficulty_id: 5,
      max_round_id: 10,
      get_medal_round_list: MEDALS,
      coin_num: 1180,
      avatar_bonus_num: 1,
      rent_cnt: 5,
      tarot_finished_cnt: 0,
    },
    detail: {
      detail_stat: { difficulty_id: 5, max_round_id: 10, tarot_finished_cnt: 0 },
      fight_statisic: { total_use_time: 796 },
      rounds_data: rounds,
    },
    has_detail_data: true,
    ...overrides,
  }
}

function theaterData () {
  return {
    data: [
      theaterItem(),
      theaterItem({ has_detail_data: false, detail: { rounds_data: [] }, schedule: { start_date_time: { year: 2026, month: 11 } } }),
    ],
    is_unlock: true,
    links: {},
    tarot_card_state: {},
  }
}

function sagaItem (overrides = {}) {
  return {
    schedule: {
      name: '鲸波之役',
      start_date_time: { year: 2026, month: 11, day: 11, hour: 10, minute: 0 },
      end_date_time: { year: 2026, month: 12, day: 15, hour: 3, minute: 59 },
    },
    single: {
      has_data: true,
      best: { difficulty: 3, second: 88, icon: 'UI_LeyLineChallenge_Medal_3' },
      challenge: [
        {
          name: '浪涛锚定者·常形',
          second: 24,
          monster: { name: '浪涛锚定者·常形', level: 90 },
          best_avatar: [
            { avatar_id: 10000099, dps: '98250' },
            { avatar_id: 10000099, dps: '1489173' },
          ],
          teams: [{ name: '艾梅莉埃' }],
        },
        {
          name: '',
          second: 39,
          monster: { name: '铁甲熔火帝皇·常形', level: 90 },
          best_avatar: [{ avatar_id: 10000052, dps: '0' }],
          teams: [],
        },
      ],
    },
    mp: { has_data: false, best: {}, challenge: [] },
    ...overrides,
  }
}

function sagaData () {
  return {
    data: [
      {
        schedule: {
          name: '霜锋之役',
          start_date_time: { year: 2027, month: 1, day: 5, hour: 10, minute: 0 },
          end_date_time: { year: 2027, month: 2, day: 1, hour: 3, minute: 59 },
        },
        single: { has_data: false, best: {}, challenge: [] },
        mp: { has_data: false, best: {}, challenge: [] },
      },
      sagaItem(),
    ],
    is_unlock: true,
    links: {},
  }
}

function endgameFetch ({ fpRetcode = 0, theater = null, saga = null } = {}) {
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
    if (u.pathname === '/game_record/app/genshin/api/role_combat') {
      if (theater) return theater(u)
      return jsonResponse({ retcode: 0, message: 'OK', data: theaterData() })
    }
    if (u.pathname === '/game_record/app/genshin/api/hard_challenge') {
      if (saga) return saga(u)
      return jsonResponse({ retcode: 0, message: 'OK', data: sagaData() })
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

test('原神剧诗/幽境查询：FP、DS、参数与只用自己的绑定', async () => {
  assert.equal(normalizeGsEndgamePeriod(''), 'current')
  assert.equal(normalizeGsEndgamePeriod('本期'), 'current')
  assert.equal(normalizeGsEndgamePeriod('当前'), 'current')
  assert.equal(normalizeGsEndgamePeriod('上期'), 'prev')
  assert.equal(normalizeGsEndgamePeriod('历史'), 'prev')
  assert.equal(normalizeGsEndgamePeriod('2'), 'prev')
  assert.equal(normalizeGsEndgamePeriod('下期'), null)

  const mock = endgameFetch()
  const state = createCtx(mock.fetchImpl)
  const now = '2026-12-24T14:00:00.000Z'
  const theater = await loadGsEndgame(state.ctx, makeBinding(), { kind: 'theater', period: 'current', generatedAt: now })
  assert.equal(theater.kind, 'gs-endgame')
  assert.equal(theater.mode, 'theater')
  assert.equal(theater.uid, '123456789')
  assert.equal(theater.nickname, '和纱')
  assert.equal(theater.region, 'cn_gf01')
  assert.equal(theater.period, 'current')
  assert.equal(theater.generatedAt, now)
  assert.equal(theater.data.data.length, 2)

  const fpCall = mock.calls.find((c) => c.url.pathname === '/device-fp/api/getFp')
  assert.equal(fpCall.url.href, GS_ENDGAME_FP_URL)
  assert.match(fpCall.init.headers.DS, /^\d+,\d+,[0-9a-f]{32}$/)
  assert.match(fpCall.init.headers.Cookie, /ltoken_v2=ltoken-x/)
  assert.equal(JSON.parse(fpCall.init.body).app_name, 'bbs_cn')

  const theaterCall = mock.calls.find((c) => c.url.pathname === '/game_record/app/genshin/api/role_combat')
  assert.equal(theaterCall.url.href, `${GS_ENDGAME_API}role_combat?need_detail=true&role_id=123456789&server=cn_gf01`)
  assert.match(theaterCall.init.headers.DS, /^\d+,\d+,[0-9a-f]{32}$/)
  assert.equal(theaterCall.init.headers['x-rpc-device_fp'], 'fp-123')
  assert.equal(theaterCall.init.headers['x-rpc-csm_source'], 'myself')
  assert.match(theaterCall.init.headers.Referer, /act\.mihoyo\.com/)

  const sagaMock = endgameFetch()
  const sagaState = createCtx(sagaMock.fetchImpl)
  const saga = await loadGsEndgame(sagaState.ctx, makeBinding({ region: 'cn_qd01' }), { kind: 'saga', period: '上期' })
  assert.equal(saga.mode, 'saga')
  assert.equal(saga.period, 'prev')
  const sagaCall = sagaMock.calls.find((c) => c.url.pathname === '/game_record/app/genshin/api/hard_challenge')
  assert.equal(sagaCall.url.href, `${GS_ENDGAME_API}hard_challenge?role_id=123456789&server=cn_qd01`)
  assert.equal(sagaCall.url.searchParams.has('need_detail'), false)
  assert.match(sagaCall.init.headers.DS, /^\d+,\d+,[0-9a-f]{32}$/)

  await assert.rejects(
    loadGsEndgame(state.ctx, makeBinding(), { kind: 'theater', period: '下期' }),
    /只分本期和上期/,
  )
})

test('原神剧诗/幽境查询：错误码与网络错误分别给出清楚提示', async () => {
  const cases = [
    [{ retcode: 1034, message: 'captcha' }, /剧诗接口要人机验证/],
    [{ retcode: 10035, message: 'captcha' }, /剧诗接口要人机验证/],
    [{ retcode: -100, message: 'invalid' }, /登录态过期/],
    [{ retcode: 5003, message: 'risk' }, /账号异常.*暂时查不到剧诗/],
    [{ retcode: 10102, message: 'private' }, /剧诗数据没有公开/],
    [{ retcode: 9999, message: 'boom' }, /剧诗没查成（9999：boom）/],
    [{ retcode: 0, data: { data: null } }, /剧诗接口返回的数据看不懂/],
  ]
  for (const [payload, expected] of cases) {
    const mock = endgameFetch({ theater: async () => jsonResponse(payload) })
    const state = createCtx(mock.fetchImpl)
    await assert.rejects(loadGsEndgame(state.ctx, makeBinding(), { kind: 'theater' }), (err) => {
      assert.equal(err instanceof MiHoYoError, true)
      assert.match(err.message, expected)
      return true
    })
  }
  const sagaMock = endgameFetch({ saga: async () => jsonResponse({ retcode: 10102, message: 'private' }) })
  const sagaState = createCtx(sagaMock.fetchImpl)
  await assert.rejects(loadGsEndgame(sagaState.ctx, makeBinding(), { kind: 'saga' }), /幽境数据没有公开/)

  const fpMock = endgameFetch({ fpRetcode: 500 })
  const fpState = createCtx(fpMock.fetchImpl)
  await assert.rejects(loadGsEndgame(fpState.ctx, makeBinding(), { kind: 'theater' }), /设备校验没通过/)

  const netMock = endgameFetch({ theater: async () => { throw new Error('offline') } })
  const netState = createCtx(netMock.fetchImpl)
  await assert.rejects(loadGsEndgame(netState.ctx, makeBinding(), { kind: 'theater' }), /米游社剧诗接口没连上/)
})

test('原神剧诗视图：星章、最佳记录、演出记录、圣牌与空状态', () => {
  const info = {
    kind: 'gs-endgame',
    mode: 'theater',
    uid: '123456789',
    nickname: '和纱',
    region: 'cn_gf01',
    period: 'current',
    generatedAt: '2026-12-24T14:00:00.000Z',
    data: theaterData(),
  }
  const view = buildGsEndgameView(info)
  assert.equal(view.empty, false)
  assert.equal(view.periodLabel, '本期 · 2026年12月 · 月谕模式')
  assert.deepEqual(view.metrics, [
    { label: '星章', value: '8/12', unit: '', sub: '已获得' },
    { label: '最佳记录', value: '第10幕', unit: '', sub: '月谕模式' },
    { label: '圣牌', value: '0', unit: '', sub: '已通过' },
    { label: '幻剧之花', value: '1180', unit: '', sub: '本期消耗' },
  ])
  assert.equal(view.extra, '总耗时 796秒 · 场外声援 1次 · 助演 5次')
  assert.equal(view.rounds.length, 2)
  assert.deepEqual(view.rounds[0], {
    roundId: '1',
    isTarot: false,
    title: '第1幕',
    gotMedal: true,
    finishAt: '12-19 19:23',
    avatars: [
      { id: '10000096', name: '阿蕾奇诺', level: '90', type: 2, tag: '试用' },
      { id: '10000060', name: '夜兰', level: '90', type: 1, tag: '' },
    ],
    buffLevel: 4,
    buffs: [{ name: '蒸发祝福', level: 2 }],
    enemies: ['建造特化型机关·芒', '机关·侦察记录型·芒'],
    choices: ['伙伴·邂逅多多', '惊喜·敏锐选择'],
  })
  assert.equal(view.rounds[1].title, '圣牌挑战 I')
  assert.equal(view.rounds[1].gotMedal, false)
  assert.equal(view.rounds[1].finishAt, '')

  const prevEmpty = buildGsEndgameView({ ...info, period: 'prev' })
  assert.equal(prevEmpty.empty, true)
  assert.equal(prevEmpty.emptyMessage, '上期没有幻想真境剧诗记录～')

  const currentEmpty = buildGsEndgameView({
    ...info,
    data: { data: [theaterItem({ has_detail_data: false, detail: { rounds_data: [] } }), theaterItem({ has_detail_data: false, detail: { rounds_data: [] } })] },
  })
  assert.equal(currentEmpty.empty, true)
  assert.match(currentEmpty.emptyMessage, /这一期还没有幻想真境剧诗记录/)

  const unknown = buildGsEndgameView({
    ...info,
    data: {
      data: [
        theaterItem({
          schedule: {},
          stat: { difficulty_id: 99, get_medal_round_list: [], coin_num: 0 },
          detail: {
            detail_stat: { difficulty_id: 99, max_round_id: 0, tarot_finished_cnt: 0 },
            rounds_data: [theaterRound({ finish_time: 0, avatars: [{ avatar_id: 999, level: 0, avatar_type: 1 }], buffs: [], splendour_buff: {} })],
          },
        }),
        theaterItem({ has_detail_data: false, detail: { rounds_data: [] } }),
      ],
    },
  })
  assert.equal(unknown.periodLabel, '本期 · 未知模式')
  assert.equal(unknown.rounds[0].avatars[0].name, '角色 999')
  assert.equal(unknown.metrics[0].value, '0/1')
  assert.equal(unknown.rounds[0].finishAt, '')
})

test('原神幽境视图：单/组队、强敌、角色与已得伤害及未开启提示', () => {
  const info = {
    kind: 'gs-endgame',
    mode: 'saga',
    uid: '123456789',
    nickname: '和纱',
    region: 'cn_gf01',
    period: 'prev',
    generatedAt: '2026-12-24T14:00:00.000Z',
    data: sagaData(),
  }
  const view = buildGsEndgameView(info)
  assert.equal(view.empty, false)
  assert.equal(view.periodLabel, '上期 · 鲸波之役')
  assert.equal(view.extra, '活动时间 11-11 ～ 12-15')
  assert.deepEqual(view.metrics, [
    { label: '单人难度', value: 'N3', unit: '', sub: '已挑战' },
    { label: '单人用时', value: '88', unit: '秒', sub: '单人挑战' },
    { label: '组队难度', value: '—', unit: '', sub: '未挑战' },
    { label: '组队用时', value: '—', unit: '', sub: '未挑战' },
  ])
  assert.deepEqual(view.modes.map((m) => [m.key, m.label, m.hasData]), [
    ['single', '单人挑战', true],
    ['mp', '组队挑战', false],
  ])
  assert.equal(view.modes[0].bestLabel, 'N3 · 88秒')
  assert.equal(view.modes[0].challenges.length, 2)
  assert.deepEqual(view.modes[0].challenges[0], {
    name: '浪涛锚定者·常形',
    level: '90',
    second: 24,
    records: [
      { label: '最强一击', name: '艾梅莉埃', dps: '9.8w' },
      { label: '最高总伤害', name: '艾梅莉埃', dps: '148.9w' },
    ],
    teams: ['艾梅莉埃'],
  })
  assert.equal(view.modes[0].challenges[1].name, '铁甲熔火帝皇·常形')
  assert.equal(view.modes[0].challenges[1].records[0].dps, '0')

  const currentEmpty = buildGsEndgameView({ ...info, period: 'current', data: sagaData() })
  assert.equal(currentEmpty.empty, true)
  assert.equal(currentEmpty.emptyMessage, '本期「霜锋之役」还没开启哦～ 1月5日 10:00 开始，开启后再来看看吧～')

  const openedEmpty = buildGsEndgameView({ ...info, period: 'current', generatedAt: '2027-01-06T00:00:00.000Z' })
  assert.equal(openedEmpty.empty, true)
  assert.equal(openedEmpty.emptyMessage, '这一期还没有幽境危战记录，等挑战之后再来看看吧～')

  const prevEmpty = buildGsEndgameView({
    ...info,
    period: 'prev',
    data: { data: [sagaData().data[0], { ...sagaItem(), single: { has_data: false, best: {}, challenge: [] } }] },
  })
  assert.equal(prevEmpty.empty, true)
  assert.equal(prevEmpty.emptyMessage, '上期没有幽境危战挑战记录～')

  const missing = buildGsEndgameView({ ...info, data: { data: [] } })
  assert.equal(missing.empty, true)
  assert.equal(missing.emptyMessage, '没有查到幽境危战的数据，稍后再试试吧～')
})

test('原神剧诗/幽境渲染：纯 Node PNG、期数切换与空数据卡片', () => {
  const base = {
    kind: 'gs-endgame',
    uid: '123456789',
    nickname: '和纱',
    region: 'cn_gf01',
    generatedAt: '2026-12-24T14:00:00.000Z',
  }
  const theater = renderGsEndgame({ ...base, mode: 'theater', period: 'current', data: theaterData() })
  const ts = pngSize(theater)
  assert.equal(ts.width, 1200)
  assert.equal(ts.height > 1000, true)
  assert.deepEqual(renderGsEndgame({ ...base, mode: 'theater', period: 'current', data: theaterData() }), theater)

  const theaterEmpty = renderGsEndgame({ ...base, mode: 'theater', period: 'prev', data: theaterData() })
  const tes = pngSize(theaterEmpty)
  assert.equal(tes.width, 1200)
  assert.equal(tes.height > 500, true)

  const saga = renderGsEndgame({ ...base, mode: 'saga', period: 'prev', data: sagaData() })
  const ss = pngSize(saga)
  assert.equal(ss.width, 1200)
  assert.equal(ss.height > 1000, true)
  assert.deepEqual(renderGsEndgame({ ...base, mode: 'saga', period: 'prev', data: sagaData() }), saga)

  const sagaEmpty = renderGsEndgame({ ...base, mode: 'saga', period: 'current', data: sagaData() })
  const ses = pngSize(sagaEmpty)
  assert.equal(ses.width, 1200)
  assert.equal(ses.height > 500, true)
})

test('插件指令：原神剧诗/幽境与别名、本期上期、文件名和参数错误', async () => {
  const mock = endgameFetch()
  const state = createCtx(mock.fetchImpl)
  await plugin.setup(state.ctx)
  try {
    assert.deepEqual([...state.commands.keys()], [
      '扫码绑定', '解除绑定', '签到', '自动签到', '体力提醒', '体力', '原神名片', '原神', '原神深渊', '原神剧诗', '原神幽境', '崩铁混沌', '崩铁虚构', '崩铁末日', '崩铁异相',
      '原神抽卡记录', '崩铁抽卡记录', '星铁抽卡记录', '绝区零抽卡记录', '杏鲍菇名片', '星布谷地名片', '崩铁名片', '星铁名片', '绳匠', '绝区零深渊', '绝区零危局', '绝区零拟境', '绝区零爬塔', '绝区零临界推演', '绝区零启幕编演', '绝区零枯萎苗圃', '绝区零迷失之地', '绝区零迷宫诡域',
    ])
    assert.deepEqual(state.commands.get('原神剧诗').aliases, ['剧诗'])
    assert.deepEqual(state.commands.get('原神幽境').aliases, ['幽境'])
    state.store.set(bindingKey('40001'), makeBinding())
    const message = { userId: '40001', chatId: '40001', groupId: null, text: '~原神剧诗' }

    await state.commands.get('原神剧诗').handler({ ...message }, '')
    assert.equal(state.replies.at(-1).text, '小鱼去翻翻幻想真境剧诗战绩，稍等一下～')
    assert.equal(state.images.at(-1).image.filename, '原神剧诗.png')
    assert.equal(pngSize(state.images.at(-1).image.buffer).width, 1200)

    await state.commands.get('原神剧诗').handler({ ...message, text: '~剧诗 上期' }, '上期')
    assert.equal(state.replies.at(-1).text, '小鱼去翻翻上期幻想真境剧诗战绩，稍等一下～')
    assert.equal(state.images.at(-1).image.filename, '原神剧诗-上期.png')

    await state.commands.get('原神幽境').handler({ ...message, text: '~原神幽境 历史' }, '历史')
    assert.equal(state.replies.at(-1).text, '小鱼去翻翻上期幽境危战战绩，稍等一下～')
    assert.equal(state.images.at(-1).image.filename, '原神幽境-上期.png')
    const lastCall = mock.calls.filter((c) => c.url.pathname === '/game_record/app/genshin/api/hard_challenge').at(-1)
    assert.equal(lastCall.url.searchParams.get('role_id'), '123456789')
    assert.equal(lastCall.url.searchParams.get('server'), 'cn_gf01')

    const beforeImages = state.images.length
    await state.commands.get('原神剧诗').handler({ ...message, text: '~原神剧诗 下期' }, '下期')
    assert.equal(state.replies.at(-1).text, '剧诗记录只分本期和上期哦，可以发：~原神剧诗 / ~原神剧诗 上期')
    assert.equal(state.images.length, beforeImages)

    await state.commands.get('原神幽境').handler({ ...message, text: '~原神幽境 下期' }, '下期')
    assert.equal(state.replies.at(-1).text, '幽境记录只分本期和上期哦，可以发：~原神幽境 / ~原神幽境 上期')
    assert.equal(state.images.length, beforeImages)
  } finally {
    await plugin.dispose()
  }
})
