import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import plugin, { bindingKey } from '../plugins/official.miyou/lib/miyoushe.mjs'
import {
  loadZzzEndgame,
  normalizeZzzEndgamePeriod,
  hasZzzEndgameData,
  zzzEndgameNoDataText,
  ZZZ_ENDGAME_API,
} from '../plugins/official.miyou/lib/miyoushe/zzz-endgame.mjs'
import { buildZzzEndgameContent } from '../plugins/official.miyou/lib/miyoushe/zzz-endgame-html.mjs'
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

const PRIVATE = { userId: '40001', chatId: '40001', groupId: null, text: '~绝区零危局' }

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

function sampleAvatar (overrides = {}) {
  return {
    role_square_url: '',
    level: 60,
    rarity: 'S',
    rank: 0,
    ...overrides,
  }
}

function sampleDeadly () {
  return {
    nick_name: '绝区零玩家',
    avatar_icon: '',
    start_time: tm(12, 2),
    end_time: tm(12, 18, 3, 59),
    total_score: 73663,
    total_max_score: 195000,
    total_star: 9,
    rank_percent: 6213,
    list: [{
      score: 22806,
      star: 3,
      total_star: 3,
      challenge_time: tm(12, 3, 23, 19),
      buffer: [{ name: '冰火' }],
      boss: [{ name: '新生之结', icon: '' }],
      avatar_list: [sampleAvatar()],
      buddy: null,
    }],
    hard_list: [],
    has_hard: false,
  }
}

function sampleHolo () {
  return {
    start_time: tm(10, 21, 4),
    end_time: tm(11, 4, 3, 59),
    unlock: true,
    list: [
      {
        star: 3,
        rank: 9164,
        challenge_time: tm(10, 25, 12, 30),
        avatar_list: [sampleAvatar()],
        boss: { name: '赫由托', icon: '', medal: { is_no_injured: true, medal_icon: '' } },
      },
      {
        star: 3,
        rank: 1234,
        challenge_time: tm(10, 25, 12, 40),
        avatar_list: [sampleAvatar()],
        boss: { name: '焰狱行刑', icon: '', medal: { is_no_injured: false, medal_icon: '' } },
      },
      {
        star: 0,
        rank: 0,
        challenge_time: null,
        avatar_list: [],
        boss: { name: '牲鬼·凶魁愚者', icon: '' },
      },
    ],
  }
}

function sampleTower () {
  return {
    climbing_tower_s1: {
      layer_info: { climbing_tower_layer: 100, total_score: 0, medal_icon: '' },
      mvp_info: { floor_mvp_num: 20, rank_percent: 1234 },
      display_avatar_rank_list: [{ name: '照', icon: '', score: 8480 }],
    },
    climbing_tower_s2: {
      layer_info: { climbing_tower_layer: 100, total_score: 6475081, medal_icon: '' },
      mvp_info: { floor_mvp_num: 46, rank_percent: 2834 },
      display_avatar_rank_list: [{ name: '千夏', icon: '', score: 6009 }],
    },
  }
}

function endgameFetch ({
  roles = [sampleRole()],
  mode = 'deadly',
  data = sampleDeadly(),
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
    if (u.pathname.startsWith('/event/game_record_zzz/api/zzz/')) {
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

function findChrome () {
  if (process.env.CHROME_BIN) return process.env.CHROME_BIN
  try {
    const base = path.join(os.homedir(), '.cache', 'ms-playwright')
    for (const name of fs.readdirSync(base).sort().reverse()) {
      if (!name.startsWith('chromium-')) continue
      for (const sub of fs.readdirSync(path.join(base, name))) {
        const bin = path.join(base, name, sub, 'chrome')
        if (fs.existsSync(bin)) return bin
      }
    }
  } catch {}
  for (const name of ['chromium', 'chromium-browser', 'google-chrome', 'google-chrome-stable']) {
    for (const dir of String(process.env.PATH || '').split(path.delimiter)) {
      if (dir && fs.existsSync(path.join(dir, name))) return path.join(dir, name)
    }
  }
  return null
}

const chrome = findChrome()

test('绝区零终局参数：周期别名、模式与数据判断', () => {
  assert.equal(normalizeZzzEndgamePeriod(''), 'current')
  assert.equal(normalizeZzzEndgamePeriod('本期'), 'current')
  assert.equal(normalizeZzzEndgamePeriod('1'), 'current')
  assert.equal(normalizeZzzEndgamePeriod('上期'), 'prev')
  assert.equal(normalizeZzzEndgamePeriod('历史'), 'prev')
  assert.equal(normalizeZzzEndgamePeriod('2'), 'prev')
  assert.equal(normalizeZzzEndgamePeriod('乱写'), null)
  assert.equal(zzzEndgameNoDataText('deadly'), '本期还没有危局强袭战记录')
  assert.equal(zzzEndgameNoDataText('holo', 'prev'), '上期还没有拟境湮灭战记录')
  assert.equal(zzzEndgameNoDataText('tower'), '还没有拟真鏖战试炼记录')

  assert.equal(hasZzzEndgameData('deadly', { list: [], hard_list: [] }), false)
  assert.equal(hasZzzEndgameData('deadly', { list: [{ score: 1 }] }), true)
  assert.equal(hasZzzEndgameData('deadly', { hard_list: [{ score: 1 }] }), true)
  assert.equal(hasZzzEndgameData('holo', { unlock: false, list: [{ challenge_time: tm(1, 1) }] }), false)
  assert.equal(hasZzzEndgameData('holo', { unlock: true, list: [{ challenge_time: null, avatar_list: [] }] }), false)
  assert.equal(hasZzzEndgameData('holo', { unlock: true, list: [{ challenge_time: tm(1, 1) }] }), true)
  assert.equal(hasZzzEndgameData('tower', {}), false)
  assert.equal(hasZzzEndgameData('tower', { climbing_tower_s1: { layer_info: {} } }), false)
  assert.equal(hasZzzEndgameData('tower', { climbing_tower_s1: { layer_info: { climbing_tower_layer: 1 } } }), true)
  assert.equal(hasZzzEndgameData('deadly', null), false)
})

test('绝区零终局查询：自己绑定、三模式参数与错误', async () => {
  const own = endgameFetch()
  const state = createCtx(own.fetchImpl)
  const card = await loadZzzEndgame(state.ctx, makeBinding(), { mode: 'deadly', generatedAt: '2026-12-24T18:00:00.000Z' })
  assert.equal(card.kind, 'zzz-endgame')
  assert.equal(card.mode, 'deadly')
  assert.equal(card.label, '危局强袭战')
  assert.equal(card.uid, '123456789')
  assert.equal(card.region, 'prod_gf_cn')
  assert.equal(card.nickname, '绳匠')
  assert.equal(card.level, 55)
  assert.equal(card.scheduleType, 1)
  assert.equal(card.empty, false)
  const q = own.calls.find((c) => c.url.pathname.endsWith('/hadal_mem_detail_v2')).url.searchParams
  assert.equal(q.get('uid'), '123456789')
  assert.equal(q.get('region'), 'prod_gf_cn')
  assert.equal(q.get('schedule_type'), '1')
  assert.equal(q.get('lang'), 'zh-cn')
  const apiCall = own.calls.find((c) => c.url.pathname.endsWith('/hadal_mem_detail_v2'))
  assert.equal(apiCall.url.origin + apiCall.url.pathname, ZZZ_ENDGAME_API + 'hadal_mem_detail_v2')
  assert.ok(apiCall.init.headers.DS)
  assert.equal(apiCall.init.headers['x-rpc-device_fp'], 'fp-123')
  assert.equal(own.calls.some((c) => c.url.pathname === '/binding/api/getUserGameRolesByCookie'), true)

  const previous = endgameFetch({ mode: 'holo', data: sampleHolo() })
  const statePrev = createCtx(previous.fetchImpl)
  const prevCard = await loadZzzEndgame(statePrev.ctx, makeBinding(), { mode: 'holo', period: 'prev' })
  assert.equal(prevCard.period, 'prev')
  assert.equal(prevCard.scheduleType, 2)
  const prevQ = previous.calls.find((c) => c.url.pathname.endsWith('/holo_boss_detail')).url.searchParams
  assert.equal(prevQ.get('schedule_type'), '2')

  const tower = endgameFetch({ mode: 'tower', data: sampleTower() })
  const stateTower = createCtx(tower.fetchImpl)
  const towerCard = await loadZzzEndgame(stateTower.ctx, makeBinding(), { mode: 'tower', period: '上期' })
  assert.equal(towerCard.period, 'current')
  assert.equal(towerCard.scheduleType, null)
  const towerQ = tower.calls.find((c) => c.url.pathname.endsWith('/climbing_tower_detail')).url.searchParams
  assert.equal(towerQ.get('schedule_type'), null)
  assert.equal(towerCard.empty, false)

  await assert.rejects(() => loadZzzEndgame(state.ctx, null), /还没绑定米游社账号/)
  await assert.rejects(() => loadZzzEndgame(state.ctx, makeBinding(), { mode: 'unknown' }), /不认识的绝区零终局玩法/)
  await assert.rejects(() => loadZzzEndgame(state.ctx, makeBinding(), { mode: 'deadly', period: '随便' }), /只分本期和上期/)
  await assert.rejects(() => loadZzzEndgame(state.ctx, makeBinding(), { mode: 'deadly', targetUid: '123' }), /8-12 位数字/)
})

test('绝区零终局：指定 UID 只用官服与 Cookie，不调角色列表', async () => {
  const mock = endgameFetch({ mode: 'holo', data: sampleHolo() })
  const state = createCtx(mock.fetchImpl)
  const info = await loadZzzEndgame(state.ctx, makeBinding(), { mode: 'holo', period: 'history', targetUid: '987654321' })
  assert.equal(info.target, true)
  assert.equal(info.uid, '987654321')
  assert.equal(info.region, 'prod_gf_cn')
  assert.equal(info.level, null)
  assert.equal(info.scheduleType, 2)
  const q = mock.calls.find((c) => c.url.pathname.endsWith('/holo_boss_detail')).url.searchParams
  assert.equal(q.get('uid'), '987654321')
  assert.equal(q.get('region'), 'prod_gf_cn')
  assert.equal(q.get('schedule_type'), '2')
  assert.equal(mock.calls.some((c) => c.url.pathname === '/binding/api/getUserGameRolesByCookie'), false)
  assert.equal(mock.calls.some((c) => c.url.pathname === '/account/ma-cn-session/app/exchange'), true)

  const tower = endgameFetch({ mode: 'tower', data: sampleTower() })
  const towerState = createCtx(tower.fetchImpl)
  const towerInfo = await loadZzzEndgame(towerState.ctx, makeBinding(), { mode: 'tower', targetUid: '987654321' })
  assert.equal(towerInfo.period, 'current')
  assert.equal(towerInfo.scheduleType, null)
  const tq = tower.calls.find((c) => c.url.pathname.endsWith('/climbing_tower_detail')).url.searchParams
  assert.equal(tq.get('uid'), '987654321')
  assert.equal(tq.get('schedule_type'), null)

  const captcha = createCtx(endgameFetch({ retcode: 1034, message: '验证码' }).fetchImpl)
  await assert.rejects(() => loadZzzEndgame(captcha.ctx, makeBinding(), { mode: 'deadly' }), /人机验证/)
  const expired = createCtx(endgameFetch({ retcode: -100, message: '登录失效' }).fetchImpl)
  await assert.rejects(() => loadZzzEndgame(expired.ctx, makeBinding(), { mode: 'deadly' }), /登录态过期/)
  const noRole = createCtx(endgameFetch({ roles: [] }).fetchImpl)
  await assert.rejects(() => loadZzzEndgame(noRole.ctx, makeBinding(), { mode: 'deadly' }), /没找到绝区零角色/)
  const targetMissing = createCtx(endgameFetch({ retcode: 10110 }).fetchImpl)
  await assert.rejects(() => loadZzzEndgame(targetMissing.ctx, makeBinding(), { mode: 'deadly', targetUid: '987654321' }), /没查到 UID 987654321 的绝区零危局强袭战记录/)
  const ownPrivate = createCtx(endgameFetch({ retcode: 10102, message: '未公开' }).fetchImpl)
  await assert.rejects(() => loadZzzEndgame(ownPrivate.ctx, makeBinding(), { mode: 'deadly' }), /没有公开/)
  const targetPrivate = createCtx(endgameFetch({ retcode: -501000, message: '未公开' }).fetchImpl)
  await assert.rejects(() => loadZzzEndgame(targetPrivate.ctx, makeBinding(), { mode: 'deadly', targetUid: '987654321' }), /UID 987654321 的绝区零危局强袭战战绩没有公开/)
  const other = createCtx(endgameFetch({ retcode: 9999, message: 'boom' }).fetchImpl)
  await assert.rejects(() => loadZzzEndgame(other.ctx, makeBinding(), { mode: 'deadly' }), /接口返回异常/)
  const fpFail = createCtx(endgameFetch({ fpRetcode: -1 }).fetchImpl)
  await assert.rejects(() => loadZzzEndgame(fpFail.ctx, makeBinding(), { mode: 'deadly' }), /设备校验没通过/)
  const network = createCtx(async (url) => {
    const p = new URL(String(url)).pathname
    if (p === '/account/ma-cn-session/app/exchange') return jsonResponse({ retcode: 0, data: { token: { token: 'x' } } })
    if (p === '/binding/api/getUserGameRolesByCookie') return jsonResponse({ retcode: 0, data: { list: [sampleRole()] } })
    if (p === '/device-fp/api/getFp') return jsonResponse({ retcode: 0, data: { device_fp: 'fp' } })
    throw new Error('network down')
  })
  await assert.rejects(() => loadZzzEndgame(network.ctx, makeBinding(), { mode: 'deadly' }), /绝区零危局强袭战接口没连上/)
})

test('绝区零终局 HTML 正文：三模式内容与空态', () => {
  const base = { uid: '123456789', region: 'prod_gf_cn', target: false, nickname: '和纱', generatedAt: '2026-12-24T18:00:00.000Z' }
  const opt = { urlFor: () => '', now: '2026-12-24 18:00' }

  const deadly = buildZzzEndgameContent({ ...base, mode: 'deadly', period: 'current', empty: false, data: sampleDeadly() }, opt)
  assert.match(deadly, /危局强袭战/)
  assert.match(deadly, /和纱/)
  assert.match(deadly, /UID 123456789 · 官服/)
  assert.match(deadly, /73,663/)
  assert.match(deadly, /前 62\.13%/)
  assert.match(deadly, /总星数 9★/)
  assert.match(deadly, /共 1 位首领/)
  assert.match(deadly, /新生之结/)
  assert.match(deadly, /增益：冰火/)
  assert.match(deadly, /22,806/)
  assert.match(deadly, /Created By 小鱼 ｜ 2026-12-24 18:00/)

  const holo = buildZzzEndgameContent({ ...base, mode: 'holo', period: 'current', empty: false, data: sampleHolo() }, opt)
  assert.match(holo, /拟境湮灭战/)
  assert.match(holo, /2<small>\/3<\/small>/)
  assert.match(holo, /总星数 6★/)
  assert.match(holo, /最佳排名 前 12\.34%/)
  assert.match(holo, /无伤/)
  assert.match(holo, /未挑战/)
  assert.match(holo, /用时 30:00/)

  const tower = buildZzzEndgameContent({ ...base, mode: 'tower', period: 'current', empty: false, data: sampleTower() }, opt)
  assert.match(tower, /拟真鏖战试炼/)
  assert.match(tower, /常驻玩法/)
  assert.match(tower, /S1 赛季战绩/)
  assert.match(tower, /层数 <b>100<\/b>/)
  assert.match(tower, /总积分 <b>6,475,081<\/b>/)
  assert.match(tower, /MVP <b>46<\/b>/)
  assert.match(tower, /排名 <b>前 28\.34%<\/b>/)
  assert.match(tower, /千夏/)

  const empty = buildZzzEndgameContent({ ...base, mode: 'deadly', period: 'prev', empty: true, data: {} }, opt)
  assert.match(empty, /本期还没有危局强袭战记录/)
})

test('绝区零终局：插件三命令、别名、回复与文件命名', { skip: chrome ? false : '本机没有可用的 Chromium' }, async () => {
  const mock = endgameFetch({ mode: 'deadly', data: sampleDeadly() })
  const state = createCtx(mock.fetchImpl)
  await plugin.setup(state.ctx)
  try {
    assert.equal(state.commands.has('绝区零危局'), true)
    assert.equal(state.commands.has('绝区零拟境'), true)
    assert.equal(state.commands.has('绝区零爬塔'), true)
    assert.deepEqual(state.commands.get('绝区零危局').aliases, ['绝区零强袭', '绝区零强袭战', '绝区零危局强袭战', '危局', '危局强袭战', '强袭'])
    assert.deepEqual(state.commands.get('绝区零拟境').aliases, ['绝区零湮灭', '绝区零拟境湮灭战', '拟境', '拟境湮灭战', '湮灭'])
    assert.deepEqual(state.commands.get('绝区零爬塔').aliases, ['绝区零鏖战', '绝区零拟真鏖战试炼', '拟真鏖战试炼', '爬塔', '鏖战'])
    state.store.set(bindingKey('40001'), makeBinding())

    await state.commands.get('绝区零危局').handler({ ...PRIVATE, text: '~绝区零危局' }, '')
    assert.equal(state.replies.at(-1).text, '小鱼去翻翻绝区零危局强袭战战绩，稍等一下～')
    assert.equal(state.images.at(-1).image.filename, '绝区零危局.png')
    assert.equal(state.images.at(-1).image.contentType, 'image/png')
    assert.equal(pngSize(state.images.at(-1).image.buffer).width, 1200)

    await state.commands.get('绝区零危局').handler({ ...PRIVATE, text: '~绝区零危局 上期 987654321' }, '上期 987654321')
    assert.equal(state.replies.at(-1).text, '小鱼去翻翻 UID 987654321 的绝区零危局强袭战战绩，稍等一下～')
    assert.equal(state.images.at(-1).image.filename, '绝区零危局-987654321.png')

    await state.commands.get('绝区零危局').handler({ ...PRIVATE, text: '~绝区零危局 乱写' }, '乱写')
    assert.match(state.replies.at(-1).text, /只分本期和上期/)
    await state.commands.get('绝区零危局').handler({ ...PRIVATE, text: '~绝区零危局 12' }, '12')
    assert.match(state.replies.at(-1).text, /8-12 位数字/)

    await state.commands.get('绝区零爬塔').handler({ ...PRIVATE, text: '~绝区零爬塔 上期' }, '上期')
    assert.match(state.replies.at(-1).text, /绝区零拟真鏖战试炼战绩/)
    assert.equal(state.images.at(-1).image.filename, '绝区零爬塔.png')

  } finally {
    await plugin.dispose()
  }
})
