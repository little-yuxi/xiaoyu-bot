import test from 'node:test'
import assert from 'node:assert/strict'
import plugin, { normalizeGroups, runOnce } from '../plugins/official.bili-dynamic/index.mjs'
import { parseDynamic, isLotteryDynamic } from '../plugins/official.bili-dynamic/lib/feed.mjs'
import { buildDynamicCardHtml } from '../plugins/official.bili-dynamic/lib/render.mjs'

function opusItem(id, title, desc, pics = [], pubTime = '2026-12-30 12:00:00') {
  return {
    id_str: id,
    type: 'DYNAMIC_TYPE_DRAW',
    modules: {
      module_author: { pub_time: pubTime },
      module_dynamic: {
        major: {
          opus: {
            title,
            summary: { text: desc },
            pics: pics.map((url) => ({ url })),
          },
        },
      },
    },
  }
}

function makeCtx({ getItems = () => [] } = {}) {
  const state = new Map()
  const sent = { images: [], replies: [], jobs: [], pages: [], routes: [] }
  const ctx = {
    storage: {
      async get(key) {
        return state.has(key) ? JSON.parse(JSON.stringify(state.get(key))) : undefined
      },
      async set(key, value) {
        state.set(key, JSON.parse(JSON.stringify(value)))
      },
      async delete(key) {
        state.delete(key)
      },
    },
    logger: { info() {}, warn() {}, error() {}, debug() {} },
    async fetch(url) {
      if (url.includes('/x/web-interface/nav')) {
        return new Response(JSON.stringify({
          code: -101,
          data: {
            wbi_img: {
              img_url: 'https://i0.hdslb.com/bfs/wbi/7cd084941338484aae1ad9425b84077c.png',
              sub_url: 'https://i0.hdslb.com/bfs/wbi/4932caff0ff746eab6f01bf08b70ac45.png',
            },
          },
        }), { status: 200, headers: { 'content-type': 'application/json' } })
      }
      if (url.includes('/feed/space')) {
        return new Response(JSON.stringify({ code: 0, data: { items: getItems() } }), {
          status: 200, headers: { 'content-type': 'application/json' },
        })
      }
      throw new Error(`unexpected fetch: ${url}`)
    },
    async sendImage(target, image) { sent.images.push({ target, image }) },
    async reply(target, text) { sent.replies.push({ target, text }) },
    job(name, options) { sent.jobs.push({ name, options }); return `official.bili-dynamic:${name}` },
    web: {
      page(p) { sent.pages.push(p) },
      route(method, pattern, handler) { sent.routes.push({ method, pattern, handler }) },
    },
  }
  return { ctx, state, sent }
}

function settingsFor(group = '385038444') {
  return {
    cookie: 'SESSDATA=abc; bili_jct=def',
    accounts: {
      '401742377': { enabled: true, groups: [group] },
      '1340190821': { enabled: false, groups: [] },
      '1636034895': { enabled: false, groups: [] },
      '3546622923377024': { enabled: false, groups: [] },
    },
  }
}

test('parseDynamic 提取标题、摘要、日期、链接和图片', () => {
  const dyn = parseDynamic('原神', opusItem(
    '1287575362976350213',
    '《原神》新版本上线',
    '#原神# 旅行者好呀，这里有一封来自老朋友的信',
    ['https://i0.hdslb.com/bfs/new_dyn/a.jpg', 'https://i0.hdslb.com/bfs/new_dyn/b.jpg'],
  ))
  assert.equal(dyn.game, '原神')
  assert.equal(dyn.title, '《原神》新版本上线')
  assert.equal(dyn.summary, '旅行者好呀，这里有一封来自老朋友的信')
  assert.equal(dyn.date, '12-30')
  assert.equal(dyn.url, 'https://t.bilibili.com/1287575362976350213')
  assert.deepEqual(dyn.images, [
    'https://i0.hdslb.com/bfs/new_dyn/a.jpg',
    'https://i0.hdslb.com/bfs/new_dyn/b.jpg',
  ])
})

test('抽奖 / 中奖类动态被过滤', () => {
  assert.equal(isLotteryDynamic({ title: '互动抽奖', summary: '关注并转发' }), true)
  assert.equal(isLotteryDynamic({ title: '《原神》开发者座谈会', summary: '恭喜 @旅行者 获得奖励' }), true)
  assert.equal(isLotteryDynamic({ title: '《原神》新版本上线', summary: '版本前瞻特别节目' }), false)
})

test('normalizeGroups 只保留 5-15 位数字群号并去重', () => {
  assert.deepEqual(normalizeGroups('385038444 385038444, 123 abc 1234567890123456'), ['385038444'])
  assert.deepEqual(normalizeGroups(['873415867', '520470522;392226975']), ['873415867'])
  assert.equal(normalizeGroups(new Array(15).fill(0).map((_, i) => String(100000 + i)).join(' ')).length, 10)
})

test('卡片 HTML：单条多图、多条缩略图、无图不留空', () => {
  const single = buildDynamicCardHtml({
    game: '原神',
    sub: '本鱼蹲到新动态啦～',
    tip: '有新动态本鱼就报～',
    dateText: '2026-12-30 22:00 星期三',
    items: [{
      title: '新版本上线',
      summary: '摘要',
      date: '12-30',
      imgPaths: ['/tmp/bili-a.jpg', '/tmp/bili-b.jpg'],
      more: '+9',
    }],
  })
  assert.match(single, /<h1><span style="font-size:\d+px">原神 · 动态速报<\/span><\/h1>/)
  assert.match(single, /<div class="imgs">/)
  assert.match(single, /<span class="badge more">\+9<\/span>/)
  assert.match(single, /<span class="badge long">长图<\/span>/)
  assert.equal((single.match(/<img src="file:\/\//g) || []).length, 2)
  assert.match(single, /2026-12-30 22:00 星期三/)

  const multi = buildDynamicCardHtml({
    game: '崩坏：星穹铁道',
    items: [
      { title: '动态一', summary: '一', date: '12-30', imgPaths: ['/tmp/bili-c.jpg'], more: '+3' },
      { title: '动态二', summary: '二', date: '12-29', imgPaths: [], more: '' },
    ],
  })
  assert.match(multi, /<div class="item hasimg">/)
  assert.match(multi, /<div class="ph thumb">/)
  assert.match(multi, /<span class="badge more">\+3<\/span>/)
  assert.equal((multi.match(/<div class="item(?: hasimg)?">/g) || []).length, 2)

  const noPic = buildDynamicCardHtml({
    game: '星布谷地',
    items: [{ title: '纯文字动态', summary: '没有图', date: '12-30', imgPaths: [], more: '' }],
  })
  assert.doesNotMatch(noPic, /class="imgs/)
  assert.doesNotMatch(noPic, /badge more/)
})

test('setup 注册定时任务、设置页与路由', async () => {
  const { ctx, sent } = makeCtx()
  await plugin.setup(ctx)
  assert.equal(sent.jobs.length, 1)
  assert.equal(sent.jobs[0].name, 'watch')
  assert.equal(sent.jobs[0].options.intervalMs, 60000)
  assert.equal(sent.pages[0].slug, 'settings')
  assert.equal(sent.pages[0].nav, 'more')
  assert.match(sent.pages[0].html, /B 站动态推送/)
  const routes = sent.routes.map((r) => `${r.method} ${r.pattern}`)
  assert.deepEqual(routes, ['GET /settings', 'POST /settings', 'POST /test-cookie', 'POST /run'])

  const getSettings = sent.routes[0].handler
  const postSettings = sent.routes[1].handler
  const testCookie = sent.routes[2].handler
  const before = await getSettings()
  assert.equal(before.cookieSet, false)
  assert.equal(before.accounts.length, 4)
  const saved = await postSettings({
    body: {
      cookie: 'SESSDATA=abc; bili_jct=def',
      accounts: [{ uid: '401742377', enabled: true, groups: '385038444, 123' }],
    },
  })
  assert.equal(saved.cookieSet, true)
  const after = await getSettings()
  assert.deepEqual(after.accounts[0].groups, ['385038444'])
  const tested = await testCookie()
  assert.equal(tested.valid, true)
  assert.match(tested.message, /Cookie 有效/)
})

test('runOnce：首次只记录不补发，新动态过滤抽奖后发链接', async () => {
  const first = opusItem('1001', '旧动态', '旧的', ['https://i0.hdslb.com/bfs/a.jpg'])
  const { ctx, state, sent } = makeCtx({ getItems: () => [first] })
  state.set('settings', settingsFor())

  const seeded = await runOnce(ctx)
  assert.equal(seeded.results[0].seeded, true)
  assert.equal(sent.replies.length, 0)
  assert.deepEqual(state.get('seen')['401742377'], ['1001'])

  const lottery = opusItem('1003', '互动抽奖', '关注转发抽奖', ['https://i0.hdslb.com/bfs/c.jpg'])
  const fresh = opusItem('1004', '新动态', '新内容', ['https://i0.hdslb.com/bfs/d.jpg'])
  const { ctx: ctx2, state: state2, sent: sent2 } = makeCtx({ getItems: () => [lottery, fresh, first] })
  state2.set('settings', settingsFor())
  state2.set('seen', { '401742377': ['1001'] })
  process.env.XIAOYU_DISABLE_HTML_CARD = '1'
  try {
    const result = await runOnce(ctx2)
    assert.equal(result.results[0].pushed, 1)
    assert.equal(result.results[0].filtered, 1)
    assert.equal(sent2.replies.length, 1)
    assert.equal(sent2.replies[0].target.groupId, '385038444')
    assert.match(sent2.replies[0].text, /直达链接：https:\/\/t\.bilibili\.com\/1004/)
    assert.equal(sent2.images.length, 0)
    assert.deepEqual(state2.get('seen')['401742377'], ['1003', '1004', '1001'])
  } finally {
    delete process.env.XIAOYU_DISABLE_HTML_CARD
  }
})

test('runOnce：没配置 Cookie 时给出提示且不发消息', async () => {
  const { ctx, sent } = makeCtx()
  const result = await runOnce(ctx)
  assert.match(result.error, /Cookie/)
  assert.equal(sent.replies.length, 0)
})
