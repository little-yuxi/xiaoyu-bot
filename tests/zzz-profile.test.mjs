import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import plugin from '../plugins/official.miyou/lib/miyoushe.mjs'
import {
  loadZzzProfile,
  parseZzzProfileRequest,
  resolveZzzCharacterName,
  ZZZ_PROFILE_API,
  ZZZ_PROFILE_FP_URL,
} from '../plugins/official.miyou/lib/miyoushe/zzz-profile.mjs'
import {
  buildZzzProfileView,
  buildZzzProfileContent,
  renderZzzProfileHtml,
} from '../plugins/official.miyou/lib/miyoushe/zzz-profile-html.mjs'

const fixture = JSON.parse(fs.readFileSync(new URL('./fixtures/zzz-profile.json', import.meta.url), 'utf8'))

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

const PRIVATE = { userId: '40001', chatId: '40001', groupId: null, text: '~艾莲' }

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
    game_biz: 'nap_cn',
    game_uid: '10000002',
    nickname: '测试绳匠',
    region: 'prod_gf_cn',
    level: 51,
    is_chosen: true,
    ...overrides,
  }
}

function sampleBasic () {
  return {
    avatar_list: [{
      id: String(fixture.avatar.id),
      name_mi18n: fixture.avatar.name_mi18n,
      full_name_mi18n: fixture.avatar.full_name_mi18n,
      rarity: fixture.avatar.rarity,
      level: fixture.avatar.level,
      rank: fixture.avatar.rank,
      role_square_url: fixture.avatar.role_square_url,
      group_icon_path: fixture.avatar.group_icon_path,
    }],
  }
}

function zzzProfileFetch ({ roles = [sampleRole()], basic = null, info = null, fpRetcode = 0 } = {}) {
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
    if (u.pathname === '/event/game_record_zzz/api/zzz/avatar/basic') {
      if (typeof basic === 'function') return basic(u, init, calls)
      if (basic) return jsonResponse(basic)
      return jsonResponse({ retcode: 0, message: 'OK', data: sampleBasic() })
    }
    if (u.pathname === '/event/game_record_zzz/api/zzz/avatar/info') {
      if (typeof info === 'function') return info(u, init, calls)
      if (info) return jsonResponse(info)
      return jsonResponse({ retcode: 0, message: 'OK', data: { avatar_list: [fixture.avatar] } })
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

test('绝区零角色面板指令解析：只有绝区零别名会响应，可带 8-12 位 UID', () => {
  assert.equal(resolveZzzCharacterName('艾莲'), '艾莲')
  assert.equal(resolveZzzCharacterName('绝艾莲'), '艾莲')
  assert.deepEqual(parseZzzProfileRequest('~艾莲'), { game: 'zzz', name: '艾莲', targetUid: '' })
  assert.deepEqual(parseZzzProfileRequest('～绝猫又10000002'), { game: 'zzz', name: '猫又', targetUid: '10000002' })
  assert.deepEqual(parseZzzProfileRequest('~绝猫又12345678'), { game: 'zzz', name: '猫又', targetUid: '12345678' })
  assert.equal(parseZzzProfileRequest('~甘雨'), null)
  assert.equal(parseZzzProfileRequest('~艾莲123'), null)
  assert.equal(parseZzzProfileRequest('hello'), null)
})

test('绝区零角色面板查询：FP/DS/Cookie、本人角色与指定 UID', async () => {
  const mock = zzzProfileFetch()
  const state = createCtx(mock.fetchImpl)
  const profile = await loadZzzProfile(state.ctx, makeBinding(), {
    name: '艾莲', userId: '40001', nickname: '测试', generatedAt: '2026-12-24T12:00:00.000Z',
  })
  assert.equal(profile.kind, 'zzz-profile')
  assert.equal(profile.uid, '10000002')
  assert.equal(profile.region, 'prod_gf_cn')
  assert.equal(profile.target, false)
  assert.equal(profile.qq, '40001')
  assert.equal(profile.nickname, '测试')
  assert.equal(profile.level, 51)
  assert.equal(profile.name, '艾莲')
  assert.equal(profile.avatar.full_name_mi18n, '艾莲·乔')
  assert.equal(profile.avatar.weapon.name, '深海访客')

  const fpCall = mock.calls.find((c) => c.url.pathname === '/device-fp/api/getFp')
  assert.equal(fpCall.url.href, ZZZ_PROFILE_FP_URL)
  assert.match(fpCall.init.headers.DS, /^\d+,\d{6},[0-9a-f]{32}$/)
  assert.match(fpCall.init.headers.Cookie, /ltoken_v2=ltoken-x/)
  const fpBody = JSON.parse(fpCall.init.body)
  assert.equal(fpBody.app_name, 'bbs_cn')
  assert.equal(fpBody.device_id, '00000000-0000-4000-8000-000000000001'.toUpperCase())
  assert.equal(fpBody.platform, '1')

  const basicCall = mock.calls.find((c) => c.url.pathname === '/event/game_record_zzz/api/zzz/avatar/basic')
  assert.equal(basicCall.url.origin + basicCall.url.pathname, ZZZ_PROFILE_API + 'avatar/basic')
  assert.match(basicCall.init.headers.DS, /^\d+,\d{6},[0-9a-f]{32}$/)
  assert.match(basicCall.init.headers.Cookie, /aliyungf_tc=fp-cookie/)
  assert.equal(basicCall.init.headers['x-rpc-device_fp'], 'fp-123')
  assert.equal(basicCall.init.headers['x-rpc-csm_source'], 'myself')
  assert.equal(basicCall.url.searchParams.get('role_id'), '10000002')
  assert.equal(basicCall.url.searchParams.get('server'), 'prod_gf_cn')

  const infoCall = mock.calls.find((c) => c.url.pathname === '/event/game_record_zzz/api/zzz/avatar/info')
  assert.equal(infoCall.url.searchParams.get('role_id'), '10000002')
  assert.equal(infoCall.url.searchParams.get('server'), 'prod_gf_cn')
  assert.deepEqual(infoCall.url.searchParams.getAll('id_list[]'), [String(fixture.avatar.id)])
  assert.equal(infoCall.url.searchParams.get('need_wiki'), 'false')

  const seen = []
  const targetMock = zzzProfileFetch({
    basic: (u) => { seen.push(u.searchParams.get('role_id')); return jsonResponse({ retcode: 0, data: sampleBasic() }) },
    info: (u) => { seen.push(u.searchParams.get('role_id')); return jsonResponse({ retcode: 0, data: { avatar_list: [fixture.avatar] } }) },
  })
  const targetState = createCtx(targetMock.fetchImpl)
  const target = await loadZzzProfile(targetState.ctx, makeBinding(), {
    name: '艾莲', targetUid: '10000002',
  })
  assert.equal(target.target, true)
  assert.equal(target.uid, '10000002')
  assert.equal(target.region, 'prod_gf_cn')
  assert.equal(target.qq, '')
  assert.equal(target.nickname, '')
  assert.equal(target.level, 0)
  assert.deepEqual(seen, ['10000002', '10000002'])
})

test('绝区零角色面板错误：未绑定、UID、验证码、没有角色、未公开与网络异常', async () => {
  const ok = createCtx(zzzProfileFetch().fetchImpl)
  await assert.rejects(() => loadZzzProfile(ok.ctx, null, { name: '艾莲' }), /还没绑定米游社账号/)
  await assert.rejects(() => loadZzzProfile(ok.ctx, makeBinding(), {}), /要查哪个绝区零角色/)
  await assert.rejects(() => loadZzzProfile(ok.ctx, makeBinding(), { name: '艾莲', targetUid: '123' }), /UID 好像写得不对/)

  const noRole = createCtx(zzzProfileFetch({ roles: [] }).fetchImpl)
  await assert.rejects(() => loadZzzProfile(noRole.ctx, makeBinding(), { name: '艾莲' }), /没找到绝区零角色/)

  const noAvatar = createCtx(zzzProfileFetch({ basic: { retcode: 0, data: { avatar_list: [{ name_mi18n: '安比' }] } } }).fetchImpl)
  await assert.rejects(() => loadZzzProfile(noAvatar.ctx, makeBinding(), { name: '艾莲' }), /没找到绝区零角色「艾莲」/)
  await assert.rejects(() => loadZzzProfile(noAvatar.ctx, makeBinding(), { name: '艾莲', targetUid: '10000002' }), /没在 UID 10000002 的公开角色里找到「艾莲」/)

  const noTarget = createCtx(zzzProfileFetch({ basic: { retcode: 10110, message: 'not found' } }).fetchImpl)
  await assert.rejects(() => loadZzzProfile(noTarget.ctx, makeBinding(), { name: '艾莲', targetUid: '10000002' }), /没查到 UID 10000002 的公开绝区零角色列表/)

  const noDetail = createCtx(zzzProfileFetch({ info: { retcode: 10110, message: 'not found' } }).fetchImpl)
  await assert.rejects(() => loadZzzProfile(noDetail.ctx, makeBinding(), { name: '艾莲', targetUid: '10000002' }), /没查到 UID 10000002 的「艾莲」详情/)

  const captcha = createCtx(zzzProfileFetch({ info: { retcode: 1034, message: '验证码' } }).fetchImpl)
  await assert.rejects(() => loadZzzProfile(captcha.ctx, makeBinding(), { name: '艾莲' }), /人机验证/)

  const invalid = createCtx(zzzProfileFetch({ info: { retcode: -100, message: '登录失效' } }).fetchImpl)
  await assert.rejects(() => loadZzzProfile(invalid.ctx, makeBinding(), { name: '艾莲' }), /登录态过期/)

  const fpFail = createCtx(zzzProfileFetch({ fpRetcode: -1 }).fetchImpl)
  await assert.rejects(() => loadZzzProfile(fpFail.ctx, makeBinding(), { name: '艾莲' }), /设备校验没通过/)

  const net = createCtx(async (url, init) => {
    const path = new URL(String(url)).pathname
    if (path === '/account/ma-cn-session/app/exchange') return jsonResponse({ retcode: 0, data: { token: { token: 'x' } } })
    if (path === '/binding/api/getUserGameRolesByCookie') return jsonResponse({ retcode: 0, data: { list: [sampleRole()] } })
    if (path === '/device-fp/api/getFp') return jsonResponse({ retcode: 0, data: { device_fp: 'fp-123' } })
    throw new Error('network down')
  })
  await assert.rejects(() => loadZzzProfile(net.ctx, makeBinding(), { name: '艾莲' }), /绝区零面板接口没连上/)
})

test('绝区零角色面板视图、HTML 模板出图与消息监听接线', async () => {
  const profile = fixture
  const view = buildZzzProfileView(profile)
  assert.equal(view.cname, '艾莲')
  assert.equal(view.fullName, '艾莲·乔')
  assert.equal(view.elemName, '冰')
  assert.equal(view.prof, '强攻')
  assert.equal(view.rarity, 'S')
  assert.equal(view.rank, 0)
  assert.equal(view.level, 51)
  assert.equal(view.ruleName, '主C·双爆')
  assert.equal(view.stats.find((s) => s.label === '生命值').value, '9592')
  assert.equal(view.stats.find((s) => s.label === '暴击率').value, '52.0%')
  assert.equal(view.weapon.name, '深海访客')
  assert.equal(view.weapon.star, 1)
  assert.equal(view.weapon.rarity, 'S')
  assert.equal(view.skills.length, 6)
  assert.deepEqual(view.skills.map((s) => s.label), ['普攻', '特殊', '闪避', '连携', '核心', '支援'])
  assert.equal(view.discs.length, 6)
  assert.equal(view.discs[0].pos, 1)
  assert.equal(view.discs[0].rarityClass, 's')
  assert.equal(view.discs[0].grade, 'S')
  assert.ok(Math.abs(view.totalScore - 62.7) < 0.01)
  assert.equal(view.overallGrade, 'C')
  assert.deepEqual(view.sets.map((s) => [s.name, s.count]), [['极地重金属', 4], ['啄木鸟电音', 2]])
  assert.equal(view.usefulStats, 13)
  assert.equal(view.effectiveStats, 9.63)
  assert.equal(view.pips.length, 6)
  assert.ok(view.discs.every((d) => d.subs.length <= 4))

  const html = buildZzzProfileContent(profile, view, { artUri: '', weaponUri: '' })
  assert.match(html, /驱动盘信息/)
  assert.match(html, /62\.70/)
  assert.match(html, /极地重金属 ×4/)
  assert.match(html, /规则：<b>主C·双爆<\/b>/)
  assert.match(html, /Created By 小鱼/)

  if (chrome) {
    const png = await renderZzzProfileHtml(profile, { artUri: '', weaponImage: '' })
    assert.equal(png.subarray(0, 8).toString('hex'), '89504e470d0a1a0a')
    assert.equal(png.readUInt32BE(16), 1200)
    assert.ok(png.readUInt32BE(20) > 1000)

    const mock = zzzProfileFetch()
    const state = createCtx(mock.fetchImpl)
    plugin.setup(state.ctx)
    state.store.set('binding:40001', makeBinding())
    const oldFetch = globalThis.fetch
    const pixel = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAFgwJ/l9JH3QAAAABJRU5ErkJggg==', 'base64')
    globalThis.fetch = async (url, init) => {
      if (String(url).startsWith('http://127.0.0.1')) return oldFetch(url, init)
      return { ok: true, headers: { get: () => 'image/png' }, arrayBuffer: async () => pixel }
    }
    try {
      for (const handler of state.events.get('message') || []) await handler({ ...PRIVATE, text: '~艾莲' })
    } finally {
      globalThis.fetch = oldFetch
    }
    assert.match(state.replies[0].text, /去翻翻艾莲的角色面板/)
    const image = state.images.at(-1)
    assert.ok(image, '应发送绝区零角色面板图片')
    assert.equal(image.image.contentType, 'image/png')
    assert.equal(image.image.filename, '绝区零面板-艾莲.png')
    assert.equal(image.image.buffer.readUInt32BE(16), 1200)
  } else {
    const png = await renderZzzProfileHtml(profile, { artUri: '', weaponImage: '' })
    assert.equal(png.readUInt32BE(16), 1200)
  }
})

test('绝区零角色面板特性与副属性映射：锋御、燎源、流明', () => {
  const wan = { ...fixture, avatar: { ...fixture.avatar, element_type: 201, sub_element_type: 5, avatar_profession: 7 } }
  const wanView = buildZzzProfileView(wan)
  assert.equal(wanView.elemName, '燎源')
  assert.equal(wanView.elemColor, '#FF5522')
  assert.equal(wanView.elemIcon, 'Fire')
  assert.equal(wanView.prof, '锋御')
  const wanHtml = buildZzzProfileContent(wan, wanView, { artUri: '', weaponUri: '' })
  assert.match(wanHtml, /艾莲 · 锋御/)

  const rem = { ...fixture, avatar: { ...fixture.avatar, element_type: 300, sub_element_type: 0, avatar_profession: 3 } }
  const remView = buildZzzProfileView(rem)
  assert.equal(remView.elemName, '流明')
  assert.equal(remView.elemColor, '#FDB4E7')
  assert.equal(remView.elemIcon, 'Lumiflux')
  assert.equal(remView.prof, '异常')
})
