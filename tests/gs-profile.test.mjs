import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import plugin from '../plugins/official.miyou/lib/miyoushe.mjs'
import {
  loadGsProfile,
  parseGsProfileRequest,
  resolveGsCharacterName,
  GS_PROFILE_API,
  GS_PROFILE_FP_URL,
} from '../plugins/official.miyou/lib/miyoushe/gs-profile.mjs'
import { buildGsProfileView, renderGsProfileHtml } from '../plugins/official.miyou/lib/miyoushe/gs-profile-html.mjs'

function jsonResponse (data, extra = {}) {
  return { ok: true, json: async () => data, ...extra }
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

const PRIVATE = { userId: '40001', chatId: '40001', groupId: null, text: '~甘雨' }

function makeBinding (overrides = {}) {
  return {
    uid: '197924318',
    nickname: '和纱',
    region: 'cn_gf01',
    ck: 'stuid=9001; stoken=secret-token; ltoken=secret-lt; mid=8001',
    deviceId: 'xxxxxxxx-xxxx-4xxx-8xxx-xxxxxxxxxxxx',
    boundAt: '2026-12-24T00:00:00.000Z',
    ...overrides,
  }
}

function sampleChar () {
  return {
    id: 10000037,
    base: {
      name: '甘雨', element: 'Cryo', level: 90, fetter: 10,
      actived_constellation_num: 6, image: '', icon: '',
    },
    selected_properties: [
      { property_type: 2000, final: '16940' },
      { property_type: 2001, final: '2469' },
      { property_type: 2002, final: '764' },
      { property_type: 28, final: '117' },
      { property_type: 20, final: '70.7%' },
      { property_type: 22, final: '223.7%' },
      { property_type: 23, final: '106.5%' },
      { property_type: 45, final: '0.0%' },
    ],
    skills: [
      { skill_type: 1, level: 10, icon: '' },
      { skill_type: 1, level: 13, icon: '' },
      { skill_type: 1, level: 13, icon: '' },
    ],
    constellations: [],
    weapon: {
      name: '阿莫斯之弓', type_name: '弓', rarity: 5, level: 90, affix_level: 5,
      icon: '', main_property: { property_type: 2, final: '608' },
      sub_property: { property_type: 20, final: '49.6%' },
    },
    relics: [],
  }
}

function sampleProfile () {
  return {
    kind: 'gs-profile', uid: '197924318', region: 'cn_gf01', target: false, qq: '',
    nickname: '和纱', name: '甘雨', element: 'Cryo', elementCn: '冰',
    char: sampleChar(), generatedAt: '2026-12-24T12:00:00.000Z',
  }
}

function gsFetch (options = {}) {
  const calls = []
  const fetchImpl = async (url, init = {}) => {
    const u = new URL(String(url))
    calls.push({ url: u, init })
    if (u.pathname === '/account/ma-cn-session/app/exchange') {
      const body = JSON.parse(init.body)
      return jsonResponse({ retcode: 0, message: 'OK', data: { token: { token: body.dst_token_type === 2 ? 'ltoken-x' : 'cookie-x' } } })
    }
    if (u.pathname === '/device-fp/api/getFp') {
      if (options.fpFail) return jsonResponse({ retcode: 1, message: 'fp failed' })
      return jsonResponse(
        { retcode: 0, message: 'OK', data: { device_fp: 'fp-123' } },
        { headers: { getSetCookie: () => ['aliyungf_tc=fp-cookie; Path=/'] } },
      )
    }
    if (u.pathname === '/game_record/app/genshin/api/character/list') {
      return options.list ? options.list(u, init, calls) : jsonResponse({ retcode: 0, message: 'OK', data: { list: [{ id: 10000037, name: '甘雨', element: 'Cryo' }] } })
    }
    if (u.pathname === '/game_record/app/genshin/api/character/detail') {
      return options.detail ? options.detail(u, init, calls) : jsonResponse({ retcode: 0, message: 'OK', data: { list: [sampleChar()] } })
    }
    throw new Error('unexpected fetch: ' + u.pathname)
  }
  return { fetchImpl, calls }
}

function findChrome () {
  const exists = (p) => {
    try { return Boolean(p) && fs.statSync(p).isFile() } catch { return false }
  }
  const candidates = [
    process.env.CHROME_PATH,
    process.env.CHROME_BIN,
    '/root/.cache/ms-playwright/chromium-1255/chrome-linux-arm64/chrome',
  ].filter(Boolean)
  // ms-playwright 缓存里的 Chromium：兼容 x64/arm64 与 Linux/macOS/Windows
  for (const base of [
    process.env.PLAYWRIGHT_BROWSERS_PATH,
    `${os.homedir()}/.cache/ms-playwright`,
    `${os.homedir()}/Library/Caches/ms-playwright`,
    process.env.LOCALAPPDATA && `${process.env.LOCALAPPDATA}/ms-playwright`,
  ].filter(Boolean)) {
    let names = []
    try { names = fs.readdirSync(base) } catch { continue }
    for (const name of names.sort().reverse()) {
      if (!name.startsWith('chromium-')) continue
      let subs = []
      try { subs = fs.readdirSync(`${base}/${name}`) } catch { continue }
      for (const sub of subs) {
        const dir = `${base}/${name}/${sub}`
        candidates.push(
          `${dir}/chrome`,
          `${dir}/chrome.exe`,
          `${dir}/Chromium.app/Contents/MacOS/Chromium`,
          `${dir}/Google Chrome for Testing.app/Contents/MacOS/Google Chrome for Testing`,
        )
      }
    }
  }
  // PATH 里的常见 chrome/chromium 命令
  const names = process.platform === 'win32'
    ? ['chrome.exe', 'chromium.exe', 'msedge.exe']
    : ['google-chrome', 'google-chrome-stable', 'chromium', 'chromium-browser', 'chrome']
  for (const dir of (process.env.PATH || process.env.Path || '').split(process.platform === 'win32' ? ';' : ':')) {
    for (const name of names) candidates.push(`${dir}/${name}`)
  }
  candidates.push(
    '/usr/bin/chromium',
    '/usr/bin/chromium-browser',
    '/usr/bin/google-chrome',
    '/usr/bin/google-chrome-stable',
    '/usr/local/bin/chromium',
    '/snap/bin/chromium',
    '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
    '/Applications/Chromium.app/Contents/MacOS/Chromium',
  )
  return candidates.find(exists) || ''
}
const chrome = findChrome()

test('角色面板指令解析：只有原神角色名会响应，带 8-12 位 UID 可指定目标', () => {
  assert.equal(resolveGsCharacterName('甘雨'), '甘雨')
  assert.deepEqual(parseGsProfileRequest('~甘雨'), { game: 'gs', name: '甘雨', targetUid: '' })
  assert.deepEqual(parseGsProfileRequest('～甘雨197924318'), { game: 'gs', name: '甘雨', targetUid: '197924318' })
  assert.equal(parseGsProfileRequest('~崩铁名片'), null)
  assert.equal(parseGsProfileRequest('~甘雨123'), null)
  assert.equal(parseGsProfileRequest('hello'), null)
})

test('角色面板查询：FP/DS/Cookie、角色列表、详情与 UID 跨区服', async () => {
  const mock = gsFetch()
  const state = createCtx(mock.fetchImpl)
  const profile = await loadGsProfile(state.ctx, makeBinding(), {
    name: '甘雨', userId: '40001', nickname: '和纱', generatedAt: '2026-12-24T12:00:00.000Z',
  })
  assert.equal(profile.kind, 'gs-profile')
  assert.equal(profile.uid, '197924318')
  assert.equal(profile.name, '甘雨')
  assert.equal(profile.qq, '40001')
  assert.equal(profile.nickname, '和纱')
  assert.equal(profile.char.base.name, '甘雨')

  const fpCall = mock.calls.find((c) => c.url.pathname === '/device-fp/api/getFp')
  assert.equal(fpCall.url.href, GS_PROFILE_FP_URL)
  assert.match(fpCall.init.headers.DS, /^\d+,\d{6},[0-9a-f]{32}$/)
  assert.match(fpCall.init.headers.Cookie, /ltoken_v2=ltoken-x/)
  const fpBody = JSON.parse(fpCall.init.body)
  assert.equal(fpBody.app_name, 'bbs_cn')
  assert.match(fpBody.device_id, /^YZ-[0-9A-F]{5}$/)
  assert.equal(fpBody.platform, '1')

  const listCall = mock.calls.find((c) => c.url.pathname.endsWith('/character/list'))
  assert.equal(listCall.url.href, GS_PROFILE_API + 'character/list')
  assert.deepEqual(JSON.parse(listCall.init.body), { role_id: '197924318', server: 'cn_gf01' })
  assert.match(listCall.init.headers.DS, /^\d+,\d{6},[0-9a-f]{32}$/)
  assert.match(listCall.init.headers.Cookie, /aliyungf_tc=fp-cookie/)
  assert.equal(listCall.init.headers['x-rpc-device_fp'], 'fp-123')
  assert.equal(listCall.init.headers['x-rpc-csm_source'], 'myself')
  const detailCall = mock.calls.find((c) => c.url.pathname.endsWith('/character/detail'))
  assert.deepEqual(JSON.parse(detailCall.init.body), { role_id: '197924318', server: 'cn_gf01', character_ids: [10000037] })

  const seen = []
  const fallback = gsFetch({
    list: async (u, init) => {
      const body = JSON.parse(init.body)
      seen.push(body.server)
      if (body.server === 'cn_qd01') return jsonResponse({ retcode: 0, message: 'OK', data: { list: [] } })
      return jsonResponse({ retcode: 0, message: 'OK', data: { list: [{ id: 10000037, name: '甘雨' }] } })
    },
  })
  const fstate = createCtx(fallback.fetchImpl)
  const target = await loadGsProfile(fstate.ctx, makeBinding({ region: 'cn_qd01' }), { name: '甘雨', targetUid: '197924318' })
  assert.equal(target.target, true)
  assert.equal(target.region, 'cn_gf01')
  assert.deepEqual(seen, ['cn_qd01', 'cn_gf01'])
  assert.equal(fallback.calls.filter((c) => c.url.pathname === '/device-fp/api/getFp').length, 1)
})

test('角色面板错误：未绑定、UID、验证码、登录失效、查找与网络异常', async () => {
  const ok = createCtx(gsFetch().fetchImpl)
  await assert.rejects(() => loadGsProfile(ok.ctx, null, { name: '甘雨' }), /还没绑定米游社账号/)
  await assert.rejects(() => loadGsProfile(ok.ctx, makeBinding(), {}), /要查哪个角色/)
  await assert.rejects(() => loadGsProfile(ok.ctx, makeBinding(), { name: '甘雨', targetUid: '123' }), /UID 好像写得不对/)

  const captcha = createCtx(gsFetch({ list: async () => jsonResponse({ retcode: 1034, message: '验证码' }) }).fetchImpl)
  await assert.rejects(() => loadGsProfile(captcha.ctx, makeBinding(), { name: '甘雨' }), /人机验证/)

  const invalid = createCtx(gsFetch({ list: async () => jsonResponse({ retcode: -100, message: '登录失效' }) }).fetchImpl)
  await assert.rejects(() => loadGsProfile(invalid.ctx, makeBinding(), { name: '甘雨' }), /米游社面板接口报错/)

  const noList = createCtx(gsFetch({ list: async () => jsonResponse({ retcode: 0, message: 'OK', data: { list: [{ id: 1, name: '琴' }] } }) }).fetchImpl)
  await assert.rejects(() => loadGsProfile(noList.ctx, makeBinding(), { name: '甘雨' }), /没找到角色「甘雨」/)
  await assert.rejects(() => loadGsProfile(noList.ctx, makeBinding(), { name: '甘雨', targetUid: '197924318' }), /没在 UID 197924318 的公开角色里找到「甘雨」/)

  const emptyTarget = createCtx(gsFetch({ list: async () => jsonResponse({ retcode: 1034, message: '验证码' }) }).fetchImpl)
  await assert.rejects(() => loadGsProfile(emptyTarget.ctx, makeBinding(), { name: '甘雨', targetUid: '197924318' }), /人机验证/)

  const noTargetList = createCtx(gsFetch({ list: async () => jsonResponse({ retcode: 0, message: 'OK', data: { list: [] } }) }).fetchImpl)
  await assert.rejects(() => loadGsProfile(noTargetList.ctx, makeBinding(), { name: '甘雨', targetUid: '197924318' }), /没查到 UID 197924318 的公开角色面板/)

  const noDetail = createCtx(gsFetch({ detail: async () => jsonResponse({ retcode: 0, message: 'OK', data: { list: [] } }) }).fetchImpl)
  await assert.rejects(() => loadGsProfile(noDetail.ctx, makeBinding(), { name: '甘雨' }), /没拿到这个角色的详情/)
  await assert.rejects(() => loadGsProfile(noDetail.ctx, makeBinding(), { name: '甘雨', targetUid: '197924318' }), /没查到 UID 197924318 的「甘雨」详情/)

  const fpFail = createCtx(gsFetch({ fpFail: true }).fetchImpl)
  await assert.rejects(() => loadGsProfile(fpFail.ctx, makeBinding(), { name: '甘雨' }), /设备校验没通过/)

  const net = createCtx(async (url) => {
    if (String(url).includes('/exchange')) return jsonResponse({ retcode: 0, data: { token: { token: 'x' } } })
    throw new Error('network down')
  })
  await assert.rejects(() => loadGsProfile(net.ctx, makeBinding(), { name: '甘雨' }), /设备校验没连上/)
})

test('角色面板渲染：视图、原神 HTML 模板出图与监听接线', async () => {
  const profile = sampleProfile()
  const view = await buildGsProfileView(profile)
  assert.equal(view.cname, '甘雨')
  assert.equal(view.baseLevel, 90)
  assert.equal(view.consLabel, '六命')
  assert.equal(view.weaponAtts[0], '基础攻击 608')
  assert.equal(view.stats.find((s) => s.label === '生命值').num, '16940')
  assert.equal(view.stats.find((s) => s.label === '暴击率').num, '70.7')
  assert.equal(view.passive.title, '矢志不忘')
  assert.match(view.passive.text, /普通攻击与重击造成的伤害提升24%/)

  const state = createCtx(gsFetch().fetchImpl)
  let registered = 0
  plugin.setup(state.ctx)
  registered = state.commands.size
  assert.ok(registered >= 20)
  const listeners = state.events.get('message') || []
  assert.ok(listeners.length >= 1)
  const handler = async (message) => { for (const fn of listeners) await fn(message) }
  state.store.set('binding:40001', makeBinding({ uid: '197924318' }))
  await handler({ ...PRIVATE, text: '~甘雨' })
  assert.match(state.replies[0].text, /去翻翻甘雨的角色面板/)

  if (chrome) {
    const state2 = createCtx(gsFetch().fetchImpl)
    plugin.setup(state2.ctx)
    const listeners2 = state2.events.get('message') || []
    const listener2 = async (message) => { for (const fn of listeners2) await fn(message) }
    state2.store.set('binding:40001', makeBinding({ uid: '197924318' }))
    await listener2({ ...PRIVATE, text: '~甘雨' })
    const image = state2.images.at(-1)
    assert.ok(image, '应发送角色面板图片')
    assert.equal(image.image.contentType, 'image/png')
    const buf = image.image.buffer
    assert.equal(buf.subarray(0, 8).toString('hex'), '89504e470d0a1a0a')
    assert.equal(buf.readUInt32BE(16), 1200)
    assert.ok(buf.readUInt32BE(20) > 500)
    assert.match(image.image.filename, /^原神面板-甘雨\.png$/)
  } else {
    const png = await renderGsProfileHtml(profile)
    assert.equal(png.readUInt32BE(16), 1200)
  }
})
