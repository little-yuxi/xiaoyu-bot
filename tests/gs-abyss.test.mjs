import test from 'node:test'
import assert from 'node:assert/strict'
import plugin, { bindingKey } from '../plugins/official.miyou/lib/miyoushe.mjs'
import {
  loadGsAbyss,
  normalizeAbyssSchedule,
  GS_ABYSS_API,
  GS_ABYSS_FP_URL,
} from '../plugins/official.miyou/lib/miyoushe/gs-abyss.mjs'
import { buildGsAbyssView, renderGsAbyss } from '../plugins/official.miyou/lib/miyoushe/gs-abyss-render.mjs'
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

function sampleAbyss (overrides = {}) {
  return {
    schedule_id: 's1',
    start_time: 1797364800,
    end_time: 1800043199,
    total_star: 36,
    max_floor: '12-3',
    total_battle_times: 13,
    total_win_times: 10,
    damage_rank: [{ avatar_id: 10000052, value: 44156 }],
    defeat_rank: [{ avatar_id: 10000052, value: 27 }],
    take_damage_rank: { some: { avatar_id: 10000052, value: 39999 } },
    normal_skill_rank: [{ avatar_id: 10000060, value: 92 }],
    energy_skill_rank: [{ avatar_id: 10000106, value: 20 }],
    reveal_rank: [{ avatar_id: 10000106, value: 10 }],
    floors: [
      { index: 11, star: 9, max_star: 9, levels: [] },
      {
        index: 12,
        star: 9,
        max_star: 9,
        levels: [
          {
            index: 1,
            star: 3,
            max_star: 3,
            battles: [
              { index: 2, avatars: [{ id: 10000032, level: 90 }, { id: 10000060, level: 90 }] },
              { index: 1, avatars: [{ id: 10000131, level: 90 }, { id: 10000103, level: 90 }] },
            ],
          },
          {
            index: 2,
            star: 3,
            max_star: 3,
            battles: [{ index: 1, avatars: [{ id: 10000047, level: 90 }] }],
          },
        ],
      },
    ],
    ...overrides,
  }
}

function abyssFetch ({
  fpRetcode = 0,
  abyss = null,
  authFailure = false,
} = {}) {
  const calls = []
  const fetchImpl = async (url, init = {}) => {
    const u = new URL(String(url))
    calls.push({ url: u, init })
    if (u.pathname === '/account/ma-cn-session/app/exchange') {
      if (authFailure) throw new Error('auth down')
      const body = JSON.parse(init.body)
      return jsonResponse({ retcode: 0, message: 'OK', data: { token: { token: body.dst_token_type === 2 ? 'ltoken-x' : 'cookie-x' } } })
    }
    if (u.pathname === '/device-fp/api/getFp') {
      if (fpRetcode) return jsonResponse({ retcode: fpRetcode, message: 'bad fp' })
      return jsonResponse({ retcode: 0, message: 'OK', data: { device_fp: 'fp-123' } })
    }
    if (u.pathname === '/game_record/app/genshin/api/spiralAbyss') {
      if (abyss) return abyss(u)
      return jsonResponse({ retcode: 0, message: 'OK', data: sampleAbyss() })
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

test('原神深渊查询：FP、DS、本期/上期参数与只用自己的绑定', async () => {
  assert.equal(normalizeAbyssSchedule('上期'), 'prev')
  assert.equal(normalizeAbyssSchedule('历史'), 'prev')
  assert.equal(normalizeAbyssSchedule('2'), 'prev')
  assert.equal(normalizeAbyssSchedule('本期'), 'current')
  assert.equal(normalizeAbyssSchedule(''), 'current')

  const mock = abyssFetch()
  const state = createCtx(mock.fetchImpl)
  const now = '2026-12-24T14:00:00.000Z'
  const info = await loadGsAbyss(state.ctx, makeBinding(), { generatedAt: now })
  assert.equal(info.kind, 'gs-abyss')
  assert.equal(info.uid, '123456789')
  assert.equal(info.nickname, '和纱')
  assert.equal(info.region, 'cn_gf01')
  assert.equal(info.scheduleType, 'current')
  assert.equal(info.generatedAt, now)
  assert.equal(info.data.total_star, 36)

  const fpCall = mock.calls.find((c) => c.url.pathname === '/device-fp/api/getFp')
  assert.equal(fpCall.url.href, GS_ABYSS_FP_URL)
  assert.match(fpCall.init.headers.DS, /^\d+,\d+,[0-9a-f]{32}$/)
  assert.match(fpCall.init.headers.Cookie, /ltoken_v2=ltoken-x/)
  assert.equal(JSON.parse(fpCall.init.body).app_name, 'bbs_cn')

  const abyssCall = mock.calls.find((c) => c.url.pathname === '/game_record/app/genshin/api/spiralAbyss')
  assert.equal(abyssCall.url.href, `${GS_ABYSS_API}?role_id=123456789&schedule_type=1&server=cn_gf01`)
  assert.match(abyssCall.init.headers.DS, /^\d+,\d+,[0-9a-f]{32}$/)
  assert.equal(abyssCall.init.headers['x-rpc-device_fp'], 'fp-123')
  assert.equal(abyssCall.init.headers['x-rpc-csm_source'], 'myself')
  assert.match(abyssCall.init.headers.Referer, /act\.mihoyo\.com/)

  const prevMock = abyssFetch()
  const prevState = createCtx(prevMock.fetchImpl)
  const prev = await loadGsAbyss(prevState.ctx, makeBinding({ region: 'cn_qd01' }), { scheduleType: 'prev' })
  assert.equal(prev.scheduleType, 'prev')
  const prevCall = prevMock.calls.find((c) => c.url.pathname === '/game_record/app/genshin/api/spiralAbyss')
  assert.equal(prevCall.url.searchParams.get('schedule_type'), '2')
  assert.equal(prevCall.url.searchParams.get('server'), 'cn_qd01')
})

test('原神深渊查询：错误码与网络错误分别给出清楚提示', async () => {
  const cases = [
    [{ retcode: 1034, message: 'captcha' }, /人机验证/],
    [{ retcode: 10035, message: 'captcha' }, /人机验证/],
    [{ retcode: -100, message: 'invalid' }, /登录态过期/],
    [{ retcode: 5003, message: 'risk' }, /账号异常/],
    [{ retcode: 10102, message: 'private' }, /没有公开/],
    [{ retcode: 9999, message: 'boom' }, /深渊战绩没查成（9999：boom）/],
  ]
  for (const [payload, expected] of cases) {
    const mock = abyssFetch({ abyss: async () => jsonResponse(payload) })
    const state = createCtx(mock.fetchImpl)
    await assert.rejects(loadGsAbyss(state.ctx, makeBinding()), (err) => {
      assert.equal(err instanceof MiHoYoError, true)
      assert.match(err.message, expected)
      return true
    })
  }
  const fpMock = abyssFetch({ fpRetcode: 500 })
  const fpState = createCtx(fpMock.fetchImpl)
  await assert.rejects(loadGsAbyss(fpState.ctx, makeBinding()), /设备校验没通过/)

  const netMock = abyssFetch({ abyss: async () => { throw new Error('offline') } })
  const netState = createCtx(netMock.fetchImpl)
  await assert.rejects(loadGsAbyss(netState.ctx, makeBinding()), /深渊战绩接口没连上/)
})

test('原神深渊视图：期数、胜率、排名、第12层上下半与空战绩', () => {
  const info = {
    kind: 'gs-abyss',
    uid: '123456789',
    nickname: '和纱',
    region: 'cn_gf01',
    scheduleType: 'current',
    generatedAt: '2026-12-24T14:00:00.000Z',
    data: sampleAbyss(),
  }
  const view = buildGsAbyssView(info)
  assert.equal(view.periodLabel, '本期 · 2026年12月期')
  assert.equal(view.winRate, '76.9%')
  assert.deepEqual(view.metrics, [
    { label: '渊星', value: '36', unit: '星' },
    { label: '最深抵达', value: '12-3', unit: '' },
    { label: '战斗次数', value: '13', unit: '次' },
    { label: '获胜次数', value: '10', unit: '次' },
  ])
  assert.deepEqual(view.records.map((r) => [r.label, r.value, r.character]), [
    ['最强一击', '4.4w', '雷电将军'],
    ['最多击破', '27次', '雷电将军'],
    ['承受伤害', '4.0w', '雷电将军'],
    ['元素战技', '92次', '夜兰'],
    ['元素爆发', '20次', '玛薇卡'],
    ['出战最多', '10次', '玛薇卡'],
  ])
  assert.equal(view.floor.index, '12')
  assert.equal(view.floor.star, 9)
  assert.equal(view.floor.maxStar, 9)
  assert.equal(view.floor.levels.length, 2)
  assert.equal(view.floor.levels[0].sides[0].label, '上半')
  assert.deepEqual(view.floor.levels[0].sides[0].avatars.map((a) => a.name), ['尼可', '希诺宁'])
  assert.equal(view.floor.levels[0].sides[1].label, '下半')
  assert.deepEqual(view.floor.levels[0].sides[1].avatars.map((a) => a.name), ['班尼特', '夜兰'])
  assert.equal(view.floor.levels[1].sides[1].avatars.length, 0)

  const empty = buildGsAbyssView({ ...info, data: { total_battle_times: 0, total_win_times: 0, max_floor: '', floors: [] } })
  assert.equal(empty.winRate, '—')
  assert.deepEqual(empty.records, [])
  assert.equal(empty.floor, null)
  assert.match(empty.emptyFloor.title, /本期还没有第12层/)

  const prevEmpty = buildGsAbyssView({ ...info, scheduleType: 'prev', data: { total_battle_times: 1, total_win_times: 0, floors: [] } })
  assert.match(prevEmpty.periodLabel, /^上期/)
  assert.match(prevEmpty.emptyFloor.title, /上期没有第12层/)

  const unknown = buildGsAbyssView({
    ...info,
    data: sampleAbyss({
      start_time: 0,
      damage_rank: [{ avatar_id: 999, value: 800 }],
      floors: [{ index: 12, star: 0, max_star: 9, levels: [] }],
    }),
  })
  assert.equal(unknown.periodLabel, '本期')
  assert.equal(unknown.records[0].character, '角色 999')
  assert.equal(unknown.records[0].value, '800')
  assert.equal(unknown.floor, null)
  assert.match(unknown.emptyFloor.title, /第12层暂时没有战斗明细/)
})

test('原神深渊渲染：纯 Node PNG 与空数据卡片', () => {
  const info = {
    kind: 'gs-abyss',
    uid: '123456789',
    nickname: '和纱',
    region: 'cn_gf01',
    scheduleType: 'current',
    generatedAt: '2026-12-24T14:00:00.000Z',
    data: sampleAbyss(),
  }
  const png = renderGsAbyss(info)
  const size = pngSize(png)
  assert.equal(size.width, 1200)
  assert.equal(size.height > 1000, true)
  assert.deepEqual(renderGsAbyss(info), png)

  const emptyPng = renderGsAbyss({
    ...info,
    data: { total_star: 0, total_battle_times: 0, total_win_times: 0, floors: [] },
  })
  const emptySize = pngSize(emptyPng)
  assert.equal(emptySize.width, 1200)
  assert.equal(emptySize.height > 600, true)
})

test('插件指令：原神深渊/深渊别名、本期上期与参数错误', async () => {
  const mock = abyssFetch()
  const state = createCtx(mock.fetchImpl)
  await plugin.setup(state.ctx)
  try {
    assert.deepEqual([...state.commands.keys()], [
      '扫码绑定', '解除绑定', '签到', '自动签到', '体力提醒', '体力', '原神名片', '原神', '原神深渊', '原神剧诗', '原神幽境', '崩铁混沌', '崩铁虚构', '崩铁末日', '崩铁异相', '原神抽卡记录', '崩铁抽卡记录', '星铁抽卡记录', '绝区零抽卡记录', '杏鲍菇名片', '星布谷地名片', '崩铁名片', '星铁名片', '绳匠', '绝区零深渊', '绝区零危局', '绝区零拟境', '绝区零爬塔', '绝区零临界推演', '绝区零启幕编演', '绝区零枯萎苗圃', '绝区零迷失之地', '绝区零迷宫诡域',
    ])
    assert.deepEqual(state.commands.get('原神深渊').aliases, ['深渊'])
    state.store.set(bindingKey('40001'), makeBinding())
    const message = { userId: '40001', chatId: '40001', groupId: null, text: '~原神深渊' }

    await state.commands.get('原神深渊').handler({ ...message }, '')
    assert.equal(state.replies.at(-1).text, '小鱼去翻翻深渊战绩，稍等一下～')
    assert.equal(state.images.at(-1).image.filename, '原神深渊.png')
    assert.equal(pngSize(state.images.at(-1).image.buffer).width, 1200)

    await state.commands.get('原神深渊').handler({ ...message, text: '~深渊 上期' }, '上期')
    assert.equal(state.replies.at(-1).text, '小鱼去翻翻上期深渊战绩，稍等一下～')
    assert.equal(state.images.at(-1).image.filename, '原神深渊-上期.png')
    const lastCall = mock.calls.filter((c) => c.url.pathname === '/game_record/app/genshin/api/spiralAbyss').at(-1)
    assert.equal(lastCall.url.searchParams.get('schedule_type'), '2')

    const beforeImages = state.images.length
    await state.commands.get('原神深渊').handler({ ...message, text: '~原神深渊 下期' }, '下期')
    assert.equal(state.replies.at(-1).text, '深渊记录只分本期和上期哦，可以发：~原神深渊 / ~原神深渊 上期')
    assert.equal(state.images.length, beforeImages)
  } finally {
    await plugin.dispose()
  }
})
