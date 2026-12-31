import test from 'node:test'
import assert from 'node:assert/strict'
import plugin, { bindingKey, featureKey } from '../plugins/official.miyou/lib/miyoushe.mjs'
import { loadStamina, parseStaminaNote, shanghaiDate } from '../plugins/official.miyou/lib/miyoushe/note.mjs'
import { parseSignLines, buildSignView, signHtml } from '../plugins/official.miyou/lib/miyoushe/sign-html.mjs'
import { buildStaminaView, staminaText } from '../plugins/official.miyou/lib/miyoushe/stamina-html.mjs'
import { makeAuthCookie, normCookie } from '../plugins/official.miyou/lib/miyoushe/mihoyo.mjs'

function jsonResponse (data) {
  return { ok: true, json: async () => data }
}

function makeCtx (fetchImpl, config = {}) {
  const state = {
    commands: new Map(),
    replies: [],
    images: [],
    store: new Map(),
    jobs: new Map(),
    pages: [],
    routes: [],
  }
  const ctx = {
    config: { pollIntervalMs: 1, pollMax: 1, qrTtlMs: 5000, qrPixelSize: 240, ...config },
    command (name, def) { state.commands.set(name, { name, ...def }) },
    on () {},
    async reply (message, text) { state.replies.push({ message, text: String(text) }) },
    async sendImage (message, image) { state.images.push({ message, image }) },
    storage: {
      async get (k) { return state.store.get(k) },
      async set (k, v) { state.store.set(k, v) },
      async delete (k) { state.store.delete(k) },
      async keys () { return [...state.store.keys()] },
    },
    fetch: fetchImpl,
    logger: { warn () {}, error () {}, info () {}, debug () {} },
    job (name, options) { state.jobs.set(name, options); return name },
    web: {
      page (page) { state.pages.push(page); return () => {} },
      route (method, path, handler) { state.routes.push({ method, path, handler }); return () => {} },
    },
  }
  return { ctx, state }
}

const PRIVATE = { userId: '30001', chatId: '30001', groupId: null, nickname: '小测试' }
const GROUP = { userId: '30001', chatId: 'g-1', groupId: 'g-1', nickname: '小测试' }

function makeBinding () {
  const cookie = makeAuthCookie(normCookie('stuid=10001; stoken=st-token; ltoken=lt-token; mid=mid-1').parts).cookie
  return {
    uid: '10001',
    nickname: '旅人',
    region: 'cn_gf01',
    ck: cookie,
    deviceId: 'dev-1',
    boundAt: new Date().toISOString(),
    qqName: '小测试',
  }
}

function staminaFetch ({ gsRetcode = 0 } = {}) {
  const calls = []
  const fetchImpl = async (url, init = {}) => {
    const u = String(url)
    calls.push({ url: u, init })
    if (u.includes('/account/ma-cn-session/app/exchange')) {
      const body = JSON.parse(init.body)
      return jsonResponse({ retcode: 0, message: 'OK', data: { token: { token: body.dst_token_type === 2 ? 'lt' : 'ct' } } })
    }
    if (u.includes('getUserGameRolesByCookie')) {
      if (u.includes('game_biz=hkrpg_cn')) {
        return jsonResponse({ retcode: 0, data: { list: [{ game_uid: '10002', region: 'prod_gf_cn', nickname: '星穹旅人', is_chosen: true }] } })
      }
      if (u.includes('game_biz=nap_cn')) {
        return jsonResponse({ retcode: 0, data: { list: [{ game_uid: '10003', region: 'prod_gf_cn', nickname: '绳匠', is_chosen: true }] } })
      }
      return jsonResponse({ retcode: 0, data: { list: [] } })
    }
    if (u.includes('/genshin/api/dailyNote')) {
      if (gsRetcode !== 0) return jsonResponse({ retcode: gsRetcode, message: 'Cookie失效', data: null })
      return jsonResponse({ retcode: 0, data: { current_resin: 160, max_resin: 200, resin_recovery_time: '1200' } })
    }
    if (u.includes('/hkrpg/api/note')) {
      return jsonResponse({ retcode: 0, data: { current_stamina: 200, max_stamina: 240, stamina_recover_time: 900 } })
    }
    if (u.includes('/zzz/note')) {
      return jsonResponse({ retcode: 0, data: { energy: { progress: { current: 238, max: 240 }, restore: 600 } } })
    }
    if (u.includes('/event/luna/hk4e/info')) {
      return jsonResponse({ retcode: 0, data: { is_sign: false, total_sign_day: 5 } })
    }
    if (u.includes('/event/luna/hk4e/sign')) {
      return jsonResponse({ retcode: 0, data: { success: 1 } })
    }
    throw new Error(`unexpected fetch: ${u}`)
  }
  return { fetchImpl, calls }
}

test('parseStaminaNote 解析原神 / 崩铁 / 绝区零字段', () => {
  assert.deepEqual(parseStaminaNote('gs', { current_resin: '160', max_resin: 200, resin_recovery_time: '1200' }), { current: 160, max: 200, recoverSeconds: 1200 })
  assert.deepEqual(parseStaminaNote('hsr', { current_stamina: 200, max_stamina: 240, stamina_recover_time: 900 }), { current: 200, max: 240, recoverSeconds: 900 })
  assert.deepEqual(parseStaminaNote('zzz', { energy: { progress: { current: 238, max: 240 }, restore: 600 } }), { current: 238, max: 240, recoverSeconds: 600 })
  assert.deepEqual(parseStaminaNote('hsr', null), { current: 0, max: 0, recoverSeconds: 0 })
})

test('loadStamina 查三个游戏：带 DS、崩铁/绝区零角色缓存、绝区零加 game_biz', async () => {
  const { fetchImpl, calls } = staminaFetch()
  const { ctx, state } = makeCtx(fetchImpl)
  const games = await loadStamina(ctx, '30001', makeBinding())
  assert.deepEqual(games.map((g) => [g.id, g.ok, g.current, g.max, g.recoverSeconds]), [
    ['gs', true, 160, 200, 1200],
    ['hsr', true, 200, 240, 900],
    ['zzz', true, 238, 240, 600],
  ])
  const gsCall = calls.find((c) => c.url.includes('/genshin/api/dailyNote'))
  assert.match(gsCall.url, /role_id=10001&server=cn_gf01/)
  assert.ok(gsCall.init.headers.DS)
  const zzzCall = calls.find((c) => c.url.includes('/zzz/note'))
  assert.equal(zzzCall.init.headers['x-rpc-game_biz'], 'nap_cn')
  assert.equal(zzzCall.init.headers['x-rpc-signgame'], 'zzz')
  assert.match(zzzCall.url, /role_id=10003&server=prod_gf_cn/)
  // 第二次命中缓存，不再请求换票 / 角色列表
  const before = calls.length
  await loadStamina(ctx, '30001', makeBinding())
  assert.equal(calls.filter((c) => c.url.includes('/exchange')).length, 2)
  assert.ok(calls.length > before)
  assert.equal(state.store.has('cache:full-cookie:30001'), true)
})

test('loadStamina 把登录失效映射成可读错误', async () => {
  const { fetchImpl } = staminaFetch({ gsRetcode: 10001 })
  const { ctx } = makeCtx(fetchImpl)
  const games = await loadStamina(ctx, '30001', makeBinding())
  assert.equal(games[0].ok, false)
  assert.match(games[0].error, /登录态过期/)
  assert.equal(games[1].ok, true)
})

test('自动签到 / 体力提醒：默认关闭、群内才能开、开关落库', async () => {
  const { fetchImpl } = staminaFetch()
  const { ctx, state } = makeCtx(fetchImpl)
  await plugin.setup(ctx)
  assert.equal(state.jobs.size, 2)
  assert.ok(state.jobs.has('autoSign'))
  assert.ok(state.jobs.has('staminaRemind'))
  state.store.set(bindingKey('30001'), makeBinding())

  await state.commands.get('自动签到').handler({ ...GROUP, text: '~自动签到' }, '')
  assert.match(state.replies.at(-1).text, /现在是「关」/)

  await state.commands.get('自动签到').handler({ ...PRIVATE, text: '~自动签到 开' }, '开')
  assert.match(state.replies.at(-1).text, /要在群里/)
  assert.equal(state.store.get(featureKey('30001')), undefined)

  await state.commands.get('自动签到').handler({ ...GROUP, text: '~自动签到 开' }, '开')
  assert.match(state.replies.at(-1).text, /开启啦/)
  assert.equal(state.store.get(featureKey('30001')).autoSign.enabled, true)
  assert.equal(state.store.get(featureKey('30001')).autoSign.groupId, 'g-1')

  await state.commands.get('自动签到').handler({ ...GROUP, text: '~自动签到 关' }, '关')
  assert.equal(state.store.get(featureKey('30001')).autoSign.enabled, false)

  // 未绑定不能开
  await state.commands.get('体力提醒').handler({ ...GROUP, userId: '30002', text: '~体力提醒 开' }, '开')
  assert.match(state.replies.at(-1).text, /还没绑定/)

  await state.commands.get('体力提醒').handler({ ...GROUP, text: '~体力提醒 开' }, '开')
  assert.equal(state.store.get(featureKey('30001')).stamina.enabled, true)
  assert.equal(state.store.get(featureKey('30001')).stamina.groupId, 'g-1')
})

test('体力命令：出体力便笺图片；解析与文案函数', async () => {
  const { fetchImpl } = staminaFetch()
  const { ctx, state } = makeCtx(fetchImpl)
  await plugin.setup(ctx)
  state.store.set(bindingKey('30001'), makeBinding())
  await state.commands.get('体力').handler({ ...GROUP, text: '~体力' }, '')
  assert.equal(state.images.at(-1).image.filename, '体力便笺.png')
  assert.equal(state.images.at(-1).image.contentType, 'image/png')
  const view = buildStaminaView({ owner: '小测试', games: [
    { id: 'gs', name: '原神', unit: '树脂', ok: true, current: 200, max: 200, recoverSeconds: 0 },
    { id: 'hsr', name: '崩铁', unit: '开拓力', ok: false, skip: true },
    { id: 'zzz', name: '绝区零', unit: '电量', ok: false, error: '查询失败' },
  ] })
  assert.equal(view.rows[0].tone, 'full')
  assert.equal(view.rows[1].tone, 'skip')
  assert.equal(view.rows[2].tone, 'bad')
  assert.match(staminaText(view), /原神：200\/200 树脂，已经满啦/)
})

test('签到便笺解析：成功 / 已签 / 跳过 / 失败', () => {
  const rows = parseSignLines('原神：签到成功 ✅（本月累计 6 天）\n星布谷地：没有找到角色，跳过啦\n崩铁：今天已经签到过啦（本月累计 9 天）｜开拓者：星穹旅人\n绝区零：❌ 登录态过期了')
  assert.deepEqual(rows.map((r) => r.tone), ['good', 'skip', 'done', 'bad'])
  assert.deepEqual(rows.map((r) => r.label), ['成功', '跳过', '已签', '失败'])
  assert.match(signHtml(buildSignView({ owner: '小测试', rows })), /签到便笺/)
})

test('自动签到定时任务：群里 @ 本人、发签到便笺，同一天不重复签', async () => {
  const { fetchImpl } = staminaFetch()
  const { ctx, state } = makeCtx(fetchImpl)
  await plugin.setup(ctx)
  state.store.set(bindingKey('30001'), makeBinding())
  state.store.set(featureKey('30001'), { autoSign: { enabled: true, groupId: 'g-1' } })
  const tick = state.jobs.get('autoSign').handler
  await tick()
  assert.equal(state.replies.length, 1)
  assert.equal(state.replies[0].message.groupId, 'g-1')
  assert.match(state.replies[0].text, /^\[CQ:at,qq=30001\] 米游社自动签到结果：\n原神：签到成功 ✅（本月累计 6 天）/)
  assert.equal(state.images.at(-1).image.filename, '签到便笺.png')
  assert.equal(state.store.get('auto-sign-day:30001'), shanghaiDate())
  await tick()
  assert.equal(state.replies.length, 1)
})

test('体力溢出提醒：剩半小时内才 @，发一次后不重复；溢出状态跟体力走', async () => {
  const { fetchImpl } = staminaFetch()
  const { ctx, state } = makeCtx(fetchImpl)
  await plugin.setup(ctx)
  state.store.set(bindingKey('30001'), makeBinding())
  state.store.set(featureKey('30001'), { stamina: { enabled: true, groupId: 'g-1' } })
  const tick = state.jobs.get('staminaRemind').handler
  await tick()
  assert.equal(state.replies.length, 1)
  assert.equal(state.replies[0].message.groupId, 'g-1')
  assert.match(state.replies[0].text, /^\[CQ:at,qq=30001\] ⏰ 体力要满啦～\n原神：160\/200 树脂，20 分钟后回满\n崩铁：200\/240 开拓力，15 分钟后回满\n绝区零：238\/240 电量，10 分钟后回满/)
  assert.equal(state.images.at(-1).image.filename, '体力便笺.png')
  const alerts = state.store.get('stamina-alert:30001')
  assert.ok(alerts.gs && alerts.hsr && alerts.zzz)
  await tick()
  assert.equal(state.replies.length, 1)
})

test('Cookie 管理页与 API：列表 / 检测 / 删除', async () => {
  const { fetchImpl } = staminaFetch()
  const { ctx, state } = makeCtx(fetchImpl)
  await plugin.setup(ctx)
  assert.equal(state.pages.length, 1)
  assert.equal(state.pages[0].slug, 'cookies')
  assert.deepEqual(state.routes.map((r) => `${r.method} ${r.path}`), ['GET /cookies', 'DELETE /cookies/:userId', 'POST /cookies/:userId/check'])
  state.store.set(bindingKey('30001'), makeBinding())
  state.store.set(featureKey('30001'), { autoSign: { enabled: true, groupId: 'g-1' }, stamina: { enabled: false } })

  const getRoute = state.routes.find((r) => r.method === 'GET')
  const listed = await getRoute.handler({ method: 'GET', path: '/cookies', params: {}, query: {}, body: null, headers: {} })
  assert.equal(listed.total, 1)
  assert.equal(listed.items[0].userId, '30001')
  assert.equal(listed.items[0].qqName, '小测试')
  assert.equal(listed.items[0].autoSign, true)
  assert.equal(listed.items[0].autoSignGroup, 'g-1')
  assert.equal(listed.items[0].stamina, false)
  assert.equal(listed.items[0].days, 0)

  const checkRoute = state.routes.find((r) => r.method === 'POST')
  const checked = await checkRoute.handler({ method: 'POST', params: { userId: '30001' } })
  assert.equal(checked.ok, true)
  assert.match(checked.message, /体力查询正常/)
  assert.equal(state.store.get('cookie-check:30001').ok, true)

  const delRoute = state.routes.find((r) => r.method === 'DELETE')
  const deleted = await delRoute.handler({ method: 'DELETE', params: { userId: '30001' } })
  assert.equal(deleted.ok, true)
  assert.equal(state.store.has(bindingKey('30001')), false)
  assert.equal(state.store.has(featureKey('30001')), false)
})
