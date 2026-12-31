import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import plugin, { bindingKey } from '../plugins/official.miyou/lib/miyoushe.mjs'
import {
  loadZzzMore,
  normalizeZzzMorePeriod,
  hasZzzMoreData,
  zzzMoreNoDataText,
  ZZZ_MORE_API,
} from '../plugins/official.miyou/lib/miyoushe/zzz-more.mjs'
import {
  buildZzzMoreContent,
  collectZzzMoreImages,
} from '../plugins/official.miyou/lib/miyoushe/zzz-more-html.mjs'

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

const PRIVATE = { userId: '40001', chatId: '40001', groupId: null, text: '~绝区零临界推演' }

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

function tm (month, day, hour = 4, minute = 0, second = 0) {
  return { year: 2026, month, day, hour, minute, second }
}

function zeroTm (hour = 0, minute = 24, second = 40) {
  return { year: 0, month: 0, day: 0, hour, minute, second }
}

function sampleAvatar (overrides = {}) {
  return { role_square_url: '', level: 0, rarity: 'S', rank: 0, ...overrides }
}

const SAMPLE_IMAGE = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII='

function sampleFrontData () {
  return {
    void_front_battle_detail: {
      void_front_battle_abstract_info_brief: {
        total_score: 300982,
        max_score: 481000,
        rank_percent: 2916,
        has_ending_record: true,
        ending_record_name: '结局二·真相埋于虚无',
        start_time: tm(2, 5),
        end_time: tm(3, 21, 4),
      },
      role_basic_info: { nickname: '芳华旧', icon: '' },
      boss_challenge_record: {
        boss_info: { name: '太初梦魇·「始主」', icon: '' },
        main_challenge_record: {
          name: 'LAST STAGE',
          score: 108571,
          max_score: 182000,
          star: 'S',
          score_ratio: '2.8',
          challenge_time: tm(3, 21, 18, 14),
          buffer: { name: '淬体' },
          avatar_list: [sampleAvatar()],
          buddy: { bangboo_rectangle_url: '' },
          sub_challenge_record: [{ name: '3-1', star: 'S' }],
        },
      },
      main_challenge_record_list: [{
        name: 'STAGE 02',
        score: 106789,
        max_score: 149500,
        star: 'S',
        score_ratio: '2.3',
        challenge_time: tm(3, 21, 18, 53),
        buffer: { name: '聚气' },
        avatar_list: [sampleAvatar()],
        buddy: null,
      }],
    },
  }
}

function sampleFront2Data () {
  return {
    nick_name: '芳华旧',
    avatar_icon: '',
    season_id: 301,
    has_detail_record: true,
    start_time: tm(12, 2),
    end_time: null,
    total_score: 83107,
    rank_percent: 1179,
    record_list: [{
      chapter_name: '挑战·四',
      room_name: '强攻·步入梦魇的禁地',
      score_rarity: 'S',
      score: 25032,
      challenge_time: tm(12, 12, 15, 40),
      boss_icon: '',
      team1: [sampleAvatar({ role_square_url: SAMPLE_IMAGE })],
      team2: [sampleAvatar({ role_square_url: SAMPLE_IMAGE })],
      bond_list: [{ bond_icon: SAMPLE_IMAGE, valid_avatar_num: 7 }],
    }],
  }
}

function sampleNursery () {
  return {
    data: {
      abyss_level: { cur_level: 90, max_level: 90 },
      abyss_talent: { cur_talent: 62, max_talent: 62 },
      abyss_collect: [
        { cur_collect: 328, max_collect: 328 },
        { cur_collect: 36, max_collect: 36 },
        { cur_collect: 32, max_collect: 32 },
      ],
      unlock: true,
    },
    detail: {
      abyss_throne_max: {
        max_damage: 86594756,
        quest_name: '刀耕火焚',
        time: 0,
        challenge_time: zeroTm(8, 49, 9),
        avatar_list: [sampleAvatar({ role_square_url: SAMPLE_IMAGE, damage_rate: 46 })],
        buddy_list: [{ bangboo_rectangle_url: '' }],
      },
    },
  }
}

function sampleLostData () {
  return {
    abyss_level: { cur_level: 260, max_level: 260 },
    abyss_duty: { cur_duty: 239, max_duty: 245 },
    abyss_task: { cur_task: 1000, max_task: 1000 },
    abyss_collect: Array.from({ length: 7 }, (_, i) => ({ cur_collect: i + 1, max_collect: 10 })),
    abyss_max: { has_data: true, max_name: '迷失国度·难度六', heat_count: 12, max_count: 1, best_time: 1343 },
    abyss_task_force_investigation_max: { has_data: true, max_name: '特遣调查·难度二', heat_count: 12, max_count: 1, best_time: 811 },
    special_mission: { has_data: true, heat_count: 12, high_difficulty: 1, max_count: 1, best_time: 698 },
  }
}

function sampleMaze () {
  return {
    data: {
      nick_name: '芳华旧',
      avatar_icon: '',
      collect_total_value: '240.33M',
      big_red_num: 176,
      millions_evacuations: 95,
      season_unlock: true,
      season_data: {
        cur_season_id: 5,
        season_level: 6,
        season_stage: 5,
        season_quest: { cur_quest: 18, max_quest: 30 },
        season_coin: { cur_coin: 0, max_coin: 1000 },
      },
      map_list: [{
        map_id: 102,
        map_name: '雅努斯幻境',
        leave_percent: 27,
        max_price: '2.60M',
        max_rank: 2357,
        is_show_percent: true,
      }],
      max_rank: 4697,
      is_show_percent: true,
      collection_data: {
        medal_data: { cur: 4, total: 4 },
        goods_data: { cur: 37, total: 41 },
      },
    },
    detail: {
      record_list: [{
        map_id: 102,
        map_name: '雅努斯幻境',
        difficult: 'Hell',
        start_time: tm(12, 16, 0, 15, 32),
        is_success: true,
        challenge_time: zeroTm(0, 24, 40),
        avatar_list: [sampleAvatar()],
        item_list: [
          { icon_url: SAMPLE_IMAGE, name: '调频电视', price: '200K' },
          { icon_url: SAMPLE_IMAGE, name: '猎犬遗骸', price: '200K' },
        ],
        material_total_value: 4209703,
      }],
    },
  }
}

function moreFetch ({ roles = [sampleRole()], byEndpoint = {}, retcode = 0, message = 'OK', fpRetcode = 0 } = {}) {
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
      const endpoint = u.pathname.slice(u.pathname.lastIndexOf('/') + 1)
      return jsonResponse({ retcode: 0, message: 'OK', data: byEndpoint[endpoint] ?? {} })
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

test('绝区零其余玩法：期数、模式与数据判断', () => {
  assert.equal(normalizeZzzMorePeriod(''), 'current')
  assert.equal(normalizeZzzMorePeriod('本期'), 'current')
  assert.equal(normalizeZzzMorePeriod('上期'), 'prev')
  assert.equal(normalizeZzzMorePeriod('历史'), 'prev')
  assert.equal(normalizeZzzMorePeriod('乱写'), null)
  assert.equal(zzzMoreNoDataText('front'), '本期还没有临界推演记录')
  assert.equal(zzzMoreNoDataText('maze'), '本赛季还没有迷宫诡域记录')

  assert.equal(hasZzzMoreData('front', {}), false)
  assert.equal(hasZzzMoreData('front', { void_front_battle_detail: {} }), false)
  assert.equal(hasZzzMoreData('front', sampleFrontData()), true)
  assert.equal(hasZzzMoreData('front', { void_front_battle_detail: { main_challenge_record_list: [{ name: 'S' }] } }), true)
  assert.equal(hasZzzMoreData('front2', { has_detail_record: true, record_list: [] }), false)
  assert.equal(hasZzzMoreData('front2', sampleFront2Data()), true)
  assert.equal(hasZzzMoreData('nursery', {}), false)
  assert.equal(hasZzzMoreData('nursery', { abyss_level: { cur_level: 1 } }), true)
  assert.equal(hasZzzMoreData('lost', { abyss_level: { cur_level: 1 } }), true)
  assert.equal(hasZzzMoreData('maze', {}), false)
  assert.equal(hasZzzMoreData('maze', { season_unlock: false, season_data: {}, map_list: [], detail: {} }), false)
  assert.equal(hasZzzMoreData('maze', { season_unlock: false }, { record_list: [{ map_id: 1 }] }), true)

  const urls = collectZzzMoreImages({
    data: { avatar_icon: 'https://a/avatar.png', map_list: [{ boss_icon: 'https://a/boss.png' }] },
    detail: { record_list: [{ avatar_list: [{ role_square_url: 'https://a/role.png' }], item_list: [{ icon_url: 'https://a/item.png' }] }] },
  })
  assert.deepEqual(urls.sort(), [
    'https://a/avatar.png',
    'https://a/boss.png',
    'https://a/item.png',
    'https://a/role.png',
  ])
})

test('绝区零其余玩法查询：五个模式、周期、自己/指定 UID 与错误', async () => {
  const front = moreFetch({ byEndpoint: { void_front_battle_period_detail: sampleFrontData() } })
  const frontState = createCtx(front.fetchImpl)
  const frontCard = await loadZzzMore(frontState.ctx, makeBinding(), { mode: 'front', generatedAt: '2026-12-24T18:00:00.000Z' })
  assert.equal(frontCard.kind, 'zzz-more')
  assert.equal(frontCard.mode, 'front')
  assert.equal(frontCard.uid, '123456789')
  assert.equal(frontCard.region, 'prod_gf_cn')
  assert.equal(frontCard.nickname, '绳匠')
  assert.equal(frontCard.scheduleType, 1)
  assert.equal(frontCard.empty, false)
  const fq = front.calls.find((c) => c.url.pathname.endsWith('/void_front_battle_period_detail'))
  assert.equal(fq.url.origin + fq.url.pathname, ZZZ_MORE_API + 'void_front_battle_period_detail')
  assert.equal(fq.url.searchParams.get('uid'), '123456789')
  assert.equal(fq.url.searchParams.get('region'), 'prod_gf_cn')
  assert.equal(fq.url.searchParams.get('schedule_type'), '1')
  assert.equal(fq.url.searchParams.get('lang'), 'zh-cn')
  assert.ok(fq.init.headers.DS)
  assert.equal(fq.init.headers['x-rpc-device_fp'], 'fp-123')

  const f2 = moreFetch({ byEndpoint: { void_front_battle_period_detail_v2: sampleFront2Data() } })
  const f2State = createCtx(f2.fetchImpl)
  const f2Card = await loadZzzMore(f2State.ctx, makeBinding(), { mode: 'front2', period: 'prev' })
  assert.equal(f2Card.period, 'prev')
  assert.equal(f2Card.scheduleType, 2)
  const f2q = f2.calls.find((c) => c.url.pathname.endsWith('/void_front_battle_period_detail_v2')).url.searchParams
  assert.equal(f2q.get('schedule_type'), '2')

  const nursery = moreFetch({
    byEndpoint: {
      abyss_abstract: sampleNursery().data,
      abyss_detail: sampleNursery().detail,
    },
  })
  const nurseryState = createCtx(nursery.fetchImpl)
  const nurseryCard = await loadZzzMore(nurseryState.ctx, makeBinding(), { mode: 'nursery', period: '上期' })
  assert.equal(nurseryCard.period, 'current')
  assert.equal(nurseryCard.scheduleType, null)
  assert.equal(nurseryCard.empty, false)
  const nq = nursery.calls.find((c) => c.url.pathname.endsWith('/abyss_abstract')).url.searchParams
  assert.equal(nq.get('role_id'), '123456789')
  assert.equal(nq.get('server'), 'prod_gf_cn')
  const ndq = nursery.calls.find((c) => c.url.pathname.endsWith('/abyss_detail')).url.searchParams
  assert.equal(ndq.get('type'), '3')

  const lost = moreFetch({ byEndpoint: { abysss2_abstract: sampleLostData() } })
  const lostCard = await loadZzzMore(createCtx(lost.fetchImpl).ctx, makeBinding(), { mode: 'lost' })
  assert.equal(lostCard.empty, false)
  assert.equal(lostCard.scheduleType, null)

  const maze = moreFetch({
    byEndpoint: {
      zenkov_abstract_info: sampleMaze().data,
      zenkov_detail: sampleMaze().detail,
    },
  })
  const mazeCard = await loadZzzMore(createCtx(maze.fetchImpl).ctx, makeBinding(), { mode: 'maze' })
  assert.equal(mazeCard.empty, false)
  assert.equal(mazeCard.detail.record_list.length, 1)
  assert.equal(maze.calls.filter((c) => c.url.pathname.endsWith('/zenkov_abstract_info')).length, 1)
  assert.equal(maze.calls.filter((c) => c.url.pathname.endsWith('/zenkov_detail')).length, 1)

  const targetMock = moreFetch({ byEndpoint: { void_front_battle_period_detail_v2: sampleFront2Data() } })
  const targetState = createCtx(targetMock.fetchImpl)
  const targetCard = await loadZzzMore(targetState.ctx, makeBinding(), { mode: 'front2', period: 'history', targetUid: '987654321' })
  assert.equal(targetCard.target, true)
  assert.equal(targetCard.uid, '987654321')
  assert.equal(targetCard.region, 'prod_gf_cn')
  assert.equal(targetCard.level, null)
  assert.equal(targetCard.scheduleType, 2)
  assert.equal(targetCard.nickname, '芳华旧')
  assert.equal(targetMock.calls.some((c) => c.url.pathname === '/binding/api/getUserGameRolesByCookie'), false)
  assert.equal(targetMock.calls.some((c) => c.url.pathname === '/account/ma-cn-session/app/exchange'), true)

  const state = createCtx(front.fetchImpl)
  await assert.rejects(() => loadZzzMore(state.ctx, null), /还没绑定米游社账号/)
  await assert.rejects(() => loadZzzMore(state.ctx, makeBinding(), { mode: 'unknown' }), /不认识的绝区零终局玩法/)
  await assert.rejects(() => loadZzzMore(state.ctx, makeBinding(), { mode: 'front', period: '乱写' }), /只分本期和上期/)
  await assert.rejects(() => loadZzzMore(state.ctx, makeBinding(), { mode: 'front', targetUid: '12' }), /8-12 位数字/)

  for (const [opts, re, needTarget] of [
    [{ retcode: 1034, message: '验证码' }, /人机验证/],
    [{ retcode: -100, message: '登录失效' }, /登录态过期/],
    [{ roles: [] }, /没找到绝区零角色/, false],
    [{ retcode: 10102, message: '未公开' }, /没有公开/],
    [{ retcode: -501000, message: '未公开' }, /UID 123456789 的绝区零临界推演战绩没有公开/],
    [{ retcode: 9999, message: 'boom' }, /接口返回异常/],
    [{ fpRetcode: -1 }, /设备校验没通过/],
  ]) {
    const m = moreFetch({ byEndpoint: { void_front_battle_period_detail: sampleFrontData() }, ...opts })
    await assert.rejects(
      () => loadZzzMore(createCtx(m.fetchImpl).ctx, makeBinding(), { mode: 'front', targetUid: needTarget === false ? undefined : '123456789' }),
      re,
    )
  }
  const missing = moreFetch({ retcode: 10110, message: 'no role' })
  await assert.rejects(() => loadZzzMore(createCtx(missing.fetchImpl).ctx, makeBinding(), { mode: 'front', targetUid: '123456789' }), /没查到 UID 123456789 的绝区零临界推演记录/)
  const network = createCtx(async (url) => {
    const p = new URL(String(url)).pathname
    if (p === '/account/ma-cn-session/app/exchange') return jsonResponse({ retcode: 0, data: { token: { token: 'x' } } })
    if (p === '/binding/api/getUserGameRolesByCookie') return jsonResponse({ retcode: 0, data: { list: [sampleRole()] } })
    if (p === '/device-fp/api/getFp') return jsonResponse({ retcode: 0, data: { device_fp: 'fp' } })
    throw new Error('network down')
  })
  await assert.rejects(() => loadZzzMore(network.ctx, makeBinding(), { mode: 'front' }), /绝区零临界推演接口没连上/)
})

test('绝区零其余玩法 HTML 正文：五模式、空态与缺省字段', () => {
  const base = { uid: '15783425', region: 'prod_gf_cn', target: false, nickname: '芳华旧', generatedAt: '2026-12-24T18:00:00.000Z' }
  const opt = { urlFor: () => '', now: '2026-12-24 18:00' }

  const front = buildZzzMoreContent({ ...base, mode: 'front', period: 'current', data: sampleFrontData() }, opt)
  assert.match(front, /临界推演/)
  assert.match(front, /芳华旧/)
  assert.match(front, /UID 15783425 · 官服/)
  assert.match(front, /300,982/)
  assert.match(front, /481,000 分/)
  assert.match(front, /前 29\.16%/)
  assert.match(front, /结局 · 结局二·真相埋于虚无/)
  assert.match(front, /首领挑战/)
  assert.match(front, /太初梦魇·「始主」/)
  assert.match(front, /增益 · 淬体/)
  assert.match(front, /3-1 S/)
  assert.match(front, /阶段战绩/)
  assert.match(front, /STAGE 02/)
  assert.match(front, /Created By 小鱼 ｜ 2026-12-24 18:00/)

  const front2 = buildZzzMoreContent({ ...base, mode: 'front2', period: 'current', data: sampleFront2Data() }, opt)
  assert.match(front2, /启幕编演/)
  assert.match(front2, /83,107/)
  assert.match(front2, /第 301 赛季/)
  assert.match(front2, /共 1 场挑战/)
  assert.match(front2, /挑战·四/)
  assert.match(front2, /强攻·步入梦魇的禁地/)
  assert.match(front2, /一队/)
  assert.match(front2, /二队/)
  assert.match(front2, /羁绊/)
  assert.match(front2, /×7/)

  const nursery = buildZzzMoreContent({ ...base, mode: 'nursery', period: 'current', ...sampleNursery() }, opt)
  assert.match(nursery, /枯萎苗圃/)
  assert.match(nursery, /执照与机略/)
  assert.match(nursery, /90<small>\/ 90<\/small>/)
  assert.match(nursery, /62<small>\/ 62<\/small>/)
  assert.match(nursery, /鸣徽图鉴/)
  assert.match(nursery, /328 \/ 328/)
  assert.match(nursery, /刀耕火焚/)
  assert.match(nursery, /8:49:09/)
  assert.match(nursery, /86,594,756/)
  assert.match(nursery, /46%/)

  const lost = buildZzzMoreContent({ ...base, mode: 'lost', period: 'current', data: sampleLostData() }, opt)
  assert.match(lost, /迷失之地/)
  assert.match(lost, /执照与任务/)
  assert.match(lost, /260<small>\/ 260<\/small>/)
  assert.match(lost, /239<small>\/ 245<\/small>/)
  assert.match(lost, /1,000<small>\/ 1,000<\/small>/)
  assert.match(lost, /矩阵行动/)
  assert.match(lost, /迷失国度·难度六/)
  assert.match(lost, /以太活性 12/)
  assert.match(lost, /特遣调查/)
  assert.match(lost, /特殊任务/)
  assert.match(lost, /最高热度/)

  const maze = buildZzzMoreContent({ ...base, mode: 'maze', period: 'current', ...sampleMaze() }, opt)
  assert.match(maze, /迷宫诡域/)
  assert.match(maze, /第 5 赛季/)
  assert.match(maze, /240\.33M/)
  assert.match(maze, /Z级贵重物品/)
  assert.match(maze, /176/)
  assert.match(maze, /95/)
  assert.match(maze, /地图 · 高危模式/)
  assert.match(maze, /雅努斯幻境/)
  assert.match(maze, /0\.27%/)
  assert.match(maze, /珍品图鉴/)
  assert.match(maze, /勋章墙/)
  assert.match(maze, /4<small>\/ 4<\/small>/)
  assert.match(maze, /收藏展示/)
  assert.match(maze, /37<small>\/ 41<\/small>/)
  assert.match(maze, /探索记录/)
  assert.match(maze, /共 1 条/)
  assert.match(maze, /撤离成功/)
  assert.match(maze, /高危/)
  assert.match(maze, /4,209,703/)
  assert.match(maze, /探索时长 24:40/)
  assert.match(maze, /class="items"/)

  for (const [mode, info] of [
    ['front', sampleFrontData()],
    ['front2', sampleFront2Data()],
    ['nursery', sampleNursery()],
    ['lost', { data: sampleLostData() }],
    ['maze', sampleMaze()],
  ]) {
    const c = buildZzzMoreContent({ ...base, mode, data: info.data, detail: info.detail || {} }, opt)
    assert.doesNotMatch(c, /undefined|NaN/)
  }

  const emptyFront = buildZzzMoreContent({ ...base, mode: 'front', period: 'prev', data: {} }, opt)
  assert.match(emptyFront, /本期还没有临界推演记录/)
  assert.match(emptyFront, /UID 15783425 · 常驻玩法/)
  const emptyMaze = buildZzzMoreContent({ ...base, mode: 'maze', data: {} }, opt)
  assert.match(emptyMaze, /本赛季还没有迷宫诡域记录/)
  assert.throws(() => buildZzzMoreContent({ ...base, mode: 'unknown', data: {} }, opt), /缺少绝区零玩法/)
})

test('绝区零其余玩法：插件五命令、别名、回复与文件命名', { skip: chrome ? false : '本机没有可用的 Chromium' }, async () => {
  const mock = moreFetch({
    byEndpoint: {
      void_front_battle_period_detail: sampleFrontData(),
      void_front_battle_period_detail_v2: sampleFront2Data(),
    },
  })
  const state = createCtx(mock.fetchImpl)
  await plugin.setup(state.ctx)
  try {
    const expected = ['绝区零临界推演', '绝区零启幕编演', '绝区零枯萎苗圃', '绝区零迷失之地', '绝区零迷宫诡域']
    for (const name of expected) assert.equal(state.commands.has(name), true)
    assert.deepEqual(state.commands.get('绝区零临界推演').aliases, ['绝区零临界', '临界推演', '临界', '推演'])
    assert.deepEqual(state.commands.get('绝区零启幕编演').aliases, ['绝区零启幕', '启幕编演', '启幕', '编演'])
    assert.deepEqual(state.commands.get('绝区零枯萎苗圃').aliases, ['绝区零枯萎', '枯萎苗圃', '枯萎', '苗圃'])
    assert.deepEqual(state.commands.get('绝区零迷失之地').aliases, ['绝区零迷失', '迷失之地', '迷失'])
    assert.deepEqual(state.commands.get('绝区零迷宫诡域').aliases, ['绝区零迷宫', '迷宫诡域', '迷宫'])
    state.store.set(bindingKey('40001'), makeBinding())

    await state.commands.get('绝区零临界推演').handler({ ...PRIVATE, text: '~绝区零临界推演' }, '')
    assert.equal(state.replies.at(-1).text, '小鱼去翻翻绝区零临界推演战绩，稍等一下～')
    assert.equal(state.images.at(-1).image.filename, '绝区零临界推演.png')
    assert.equal(state.images.at(-1).image.contentType, 'image/png')
    assert.equal(pngSize(state.images.at(-1).image.buffer).width, 1200)

    await state.commands.get('绝区零启幕编演').handler({ ...PRIVATE, text: '~绝区零启幕编演 上期' }, '上期')
    assert.equal(state.replies.at(-1).text, '小鱼去翻翻上期绝区零启幕编演战绩，稍等一下～')
    assert.equal(state.images.at(-1).image.filename, '绝区零启幕编演-上期.png')

    await state.commands.get('绝区零临界推演').handler({ ...PRIVATE, text: '~绝区零临界推演 乱写' }, '乱写')
    assert.match(state.replies.at(-1).text, /只分本期和上期/)
    await state.commands.get('绝区零临界推演').handler({ ...PRIVATE, text: '~绝区零临界推演 12' }, '12')
    assert.match(state.replies.at(-1).text, /8-12 位数字/)
    await state.commands.get('绝区零枯萎苗圃').handler({ ...PRIVATE, text: '~绝区零枯萎苗圃 乱写' }, '乱写')
    assert.match(state.replies.at(-1).text, /常驻玩法/)
  } finally {
    await plugin.dispose()
  }
})
