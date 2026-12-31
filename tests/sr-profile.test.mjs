import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import plugin from '../plugins/official.miyou/lib/miyoushe.mjs'
import {
  loadSrProfile,
  parseSrProfileRequest,
  resolveSrCharacterName,
  SR_PROFILE_API,
  SR_PROFILE_FP_URL,
} from '../plugins/official.miyou/lib/miyoushe/sr-profile.mjs'
import {
  buildSrProfileView,
  buildSrProfileContent,
  renderSrProfileHtml,
} from '../plugins/official.miyou/lib/miyoushe/sr-profile-html.mjs'

const fixture = JSON.parse(fs.readFileSync(new URL('./fixtures/sr-profile.json', import.meta.url), 'utf8'))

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

const PRIVATE = { userId: '40001', chatId: '40001', groupId: null, text: '~昔涟' }

function makeBinding (overrides = {}) {
  return {
    uid: '123456789',
    nickname: '测试',
    region: 'cn_gf01',
    ck: 'stuid=9001; stoken=secret-token; ltoken=secret-lt; mid=8001',
    deviceId: '00000000-0000-4000-8000-000000000001',
    boundAt: '2026-12-24T00:00:00.000Z',
    ...overrides,
  }
}

function sampleRole (overrides = {}) {
  return {
    game_biz: 'hkrpg_cn',
    game_uid: '153151177',
    nickname: '测试开拓者',
    region: 'prod_gf_cn',
    level: 80,
    is_chosen: true,
    ...overrides,
  }
}

function sampleInfo (overrides = {}) {
  return {
    property_info: fixture.data.property_info,
    avatar_list: [fixture.avatar],
    ...overrides,
  }
}

function srFetch ({ roles = [sampleRole()], info = null, fpRetcode = 0 } = {}) {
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
      return jsonResponse(
        { retcode: 0, message: 'OK', data: { device_fp: 'fp-123' } },
        { headers: { getSetCookie: () => ['aliyungf_tc=fp-cookie; Path=/'] } },
      )
    }
    if (u.pathname === '/game_record/app/hkrpg/api/avatar/info') {
      if (typeof info === 'function') return info(u, init, calls)
      if (info) return jsonResponse(info)
      return jsonResponse({ retcode: 0, message: 'OK', data: sampleInfo() })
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

test('崩铁角色面板指令解析：只有崩铁别名会响应，可带 8-12 位 UID', () => {
  assert.equal(resolveSrCharacterName('昔涟'), '昔涟')
  assert.deepEqual(parseSrProfileRequest('~流萤'), { game: 'sr', name: '流萤', targetUid: '' })
  assert.deepEqual(parseSrProfileRequest('～昔涟153151177'), { game: 'sr', name: '昔涟', targetUid: '153151177' })
  assert.deepEqual(parseSrProfileRequest('~流萤12345678'), { game: 'sr', name: '流萤', targetUid: '12345678' })
  assert.equal(parseSrProfileRequest('~甘雨'), null)
  assert.equal(parseSrProfileRequest('~流萤123'), null)
  assert.deepEqual(parseSrProfileRequest('~崩铁艾莲'), { game: 'sr', name: '艾莲', targetUid: '' })
  assert.deepEqual(parseSrProfileRequest('~崩铁耀嘉音153151177'), { game: 'sr', name: '耀嘉音', targetUid: '153151177' })
  assert.equal(parseSrProfileRequest('~艾莲'), null)
  assert.equal(parseSrProfileRequest('hello'), null)
})

test('崩铁角色面板查询：FP/DS/Cookie、本人角色与目标区服回退', async () => {
  const mock = srFetch()
  const state = createCtx(mock.fetchImpl)
  const profile = await loadSrProfile(state.ctx, makeBinding(), {
    name: '昔涟', userId: '40001', nickname: '和纱', generatedAt: '2026-12-24T12:00:00.000Z',
  })
  assert.equal(profile.kind, 'sr-profile')
  assert.equal(profile.uid, '153151177')
  assert.equal(profile.target, false)
  assert.equal(profile.qq, '40001')
  assert.equal(profile.nickname, '和纱')
  assert.equal(profile.name, '昔涟')
  assert.equal(profile.avatar.name, '昔涟')

  const fpCall = mock.calls.find((c) => c.url.pathname === '/device-fp/api/getFp')
  assert.equal(fpCall.url.href, SR_PROFILE_FP_URL)
  assert.match(fpCall.init.headers.DS, /^\d+,\d{6},[0-9a-f]{32}$/)
  assert.match(fpCall.init.headers.Cookie, /ltoken_v2=ltoken-x/)
  const fpBody = JSON.parse(fpCall.init.body)
  assert.equal(fpBody.app_name, 'bbs_cn')
  assert.equal(fpBody.device_id, '00000000-0000-4000-8000-000000000001'.toUpperCase())
  assert.equal(fpBody.platform, '1')

  const infoCall = mock.calls.find((c) => c.url.pathname === '/game_record/app/hkrpg/api/avatar/info')
  assert.equal(infoCall.url.origin + infoCall.url.pathname, SR_PROFILE_API + 'avatar/info')
  assert.match(infoCall.init.headers.DS, /^\d+,\d{6},[0-9a-f]{32}$/)
  assert.match(infoCall.init.headers.Cookie, /aliyungf_tc=fp-cookie/)
  assert.equal(infoCall.init.headers['x-rpc-device_fp'], 'fp-123')
  assert.equal(infoCall.init.headers['x-rpc-csm_source'], 'myself')
  assert.equal(infoCall.url.searchParams.get('role_id'), '153151177')
  assert.equal(infoCall.url.searchParams.get('server'), 'prod_gf_cn')
  assert.equal(infoCall.url.searchParams.get('need_wiki'), 'true')

  const seen = []
  const fallback = srFetch({
    roles: [sampleRole({ region: 'prod_qd_cn', is_chosen: true })],
    info: async (u) => {
      seen.push(u.searchParams.get('server'))
      if (u.searchParams.get('server') === 'prod_gf_cn') {
        return jsonResponse({ retcode: 0, message: 'OK', data: sampleInfo() })
      }
      return jsonResponse({ retcode: 10110, message: 'not found' })
    },
  })
  const fstate = createCtx(fallback.fetchImpl)
  const target = await loadSrProfile(fstate.ctx, makeBinding(), { name: '昔涟', targetUid: '153151177' })
  assert.equal(target.target, true)
  assert.equal(target.region, 'prod_gf_cn')
  assert.equal(target.qq, '')
  assert.deepEqual(seen, ['prod_qd_cn', 'prod_gf_cn'])
  assert.equal(fallback.calls.filter((c) => c.url.pathname === '/device-fp/api/getFp').length, 1)
})

test('崩铁角色面板错误：未绑定、UID、验证码、没有角色、未公开与网络异常', async () => {
  const ok = createCtx(srFetch().fetchImpl)
  await assert.rejects(() => loadSrProfile(ok.ctx, null, { name: '昔涟' }), /还没绑定米游社账号/)
  await assert.rejects(() => loadSrProfile(ok.ctx, makeBinding(), {}), /要查哪个角色/)
  await assert.rejects(() => loadSrProfile(ok.ctx, makeBinding(), { name: '昔涟', targetUid: '123' }), /UID 好像写得不对/)

  const noRole = createCtx(srFetch({ roles: [] }).fetchImpl)
  await assert.rejects(() => loadSrProfile(noRole.ctx, makeBinding(), { name: '昔涟' }), /没找到崩铁角色/)

  const captcha = createCtx(srFetch({ info: { retcode: 1034, message: '验证码' } }).fetchImpl)
  await assert.rejects(() => loadSrProfile(captcha.ctx, makeBinding(), { name: '昔涟' }), /人机验证/)

  const invalid = createCtx(srFetch({ info: { retcode: -100, message: '登录失效' } }).fetchImpl)
  await assert.rejects(() => loadSrProfile(invalid.ctx, makeBinding(), { name: '昔涟' }), /登录态过期/)

  const noAvatar = createCtx(srFetch({
    info: { retcode: 0, data: { property_info: {}, avatar_list: [{ name: '姬子' }] } },
  }).fetchImpl)
  await assert.rejects(() => loadSrProfile(noAvatar.ctx, makeBinding(), { name: '昔涟' }), /没找到崩铁角色「昔涟」/)
  await assert.rejects(() => loadSrProfile(noAvatar.ctx, makeBinding(), { name: '昔涟', targetUid: '153151177' }), /没在 UID 153151177 的公开角色里找到「昔涟」/)

  const noTarget = createCtx(srFetch({ info: { retcode: 10110, message: 'not found' } }).fetchImpl)
  await assert.rejects(() => loadSrProfile(noTarget.ctx, makeBinding(), { name: '昔涟', targetUid: '153151177' }), /没查到 UID 153151177 的公开崩铁角色面板/)

  const fpFail = createCtx(srFetch({ fpRetcode: -1 }).fetchImpl)
  await assert.rejects(() => loadSrProfile(fpFail.ctx, makeBinding(), { name: '昔涟' }), /设备校验没通过/)

  const net = createCtx(async (url) => {
    if (String(url).includes('/exchange')) return jsonResponse({ retcode: 0, data: { token: { token: 'x' } } })
    if (String(url).includes('/binding/')) return jsonResponse({ retcode: 0, data: { list: [sampleRole()] } })
    throw new Error('network down')
  })
  await assert.rejects(() => loadSrProfile(net.ctx, makeBinding(), { name: '昔涟' }), /设备校验没连上/)
})

test('崩铁角色面板视图、HTML 模板出图与消息监听接线', async () => {
  const profile = fixture
  const view = buildSrProfileView(profile)
  assert.equal(view.cname, '昔涟')
  assert.equal(view.elemKey, 'ice')
  assert.deepEqual(view.tags.map((t) => t.text), ['Lv.80', '星魂 0', '记忆', '忆灵 德谬歌'])
  assert.equal(view.stats.find((s) => s.label === '生命值').num, '4647')
  assert.equal(view.stats.find((s) => s.label === '暴击率').num, '33.3')
  assert.equal(view.weapon.name, '焚影')
  assert.equal(view.weapon.rank, 5)
  assert.equal(view.weapon.passive.title, '美化')
  assert.equal(view.artifacts.length, 6)
  assert.equal(view.scorePill.total, 225.1)
  assert.equal(view.scorePill.cls, 'SS')
  assert.deepEqual(view.sets.map((s) => [s.name, s.count]), [['再创天地的救世主', 4], ['永恒之地翁法罗斯', 2]])
  assert.equal(view.talents.length, 7)
  assert.equal(view.cons.length, 6)

  const html = buildSrProfileContent(profile, view, { splash: 's.png', face: 'f.png', qqNickname: '测试', elemIcon: 'e.webp', iconMap: {} })
  assert.match(html, /面板属性/)
  assert.match(html, /225\.1/)
  assert.match(html, /叠影5 · 美化/)
  assert.match(html, /套装效果/)

  const state = createCtx(srFetch().fetchImpl)
  plugin.setup(state.ctx)
  const listeners = state.events.get('message') || []
  state.store.set('binding:40001', makeBinding())
  for (const handler of listeners) await handler({ ...PRIVATE, text: '~昔涟' })
  assert.match(state.replies[0].text, /去翻翻昔涟的角色面板/)
  if (chrome) {
    const image = state.images.at(-1)
    assert.ok(image, '应发送崩铁角色面板图片')
    assert.equal(image.image.contentType, 'image/png')
    assert.equal(image.image.filename, '崩铁面板-昔涟.png')
    assert.equal(image.image.buffer.subarray(0, 8).toString('hex'), '89504e470d0a1a0a')
    assert.equal(image.image.buffer.readUInt32BE(16), 1200)
    assert.ok(image.image.buffer.readUInt32BE(20) > 1000)
  } else {
    const png = await renderSrProfileHtml(profile)
    assert.equal(png.readUInt32BE(16), 1200)
  }
})
