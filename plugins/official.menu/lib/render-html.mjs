// 小鱼卡片 · 指令菜单（自用版 HTML 卡片）
// 只展示当前启用插件里的公开指令；不包含任何仅主人可用的指令。
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { screenshotHtml } from './html-shot.mjs'
import { SHARED_ASSETS, artCss, assetUri, pickArt } from './card-assets.mjs'

const HERE = path.dirname(fileURLToPath(import.meta.url))
const WIDTH = 760
let templateCache = null

const CAT_ORDER = ['原神', '崩铁', '绝区零', '星布谷地', '其他']
const WIDE_CATS = new Set(['星布谷地'])
const SKIP_NAMES = new Set(['原神', '星铁名片', '星铁抽卡记录'])

const SHORT_DESC = {
  原神名片: '可带 9 位 UID 查公开名片',
  原神深渊: '深境螺旋 · 默认本期，可加上期',
  原神剧诗: '幻想真境剧诗 · 默认本期，可加上期',
  原神幽境: '幽境危战 · 默认本期，可加上期',
  原神抽卡记录: '总览 / 单个祈愿池',
  崩铁混沌: '混沌回忆 · 默认本期，可加上期',
  崩铁虚构: '虚构叙事 · 默认本期，可加上期',
  崩铁末日: '末日幻影 · 默认本期，可加上期',
  崩铁异相: '异相仲裁 · 默认本期，可加上期',
  崩铁抽卡记录: '角色 / 光锥 / 常驻 / 联动池',
  崩铁名片: '可带 9 位 UID 查公开名片',
  绳匠: '绝区零绳匠玩家资料名片',
  绝区零抽卡记录: '独家 / 音擎 / 邦布 / 常驻 / 共鸣',
  绝区零深渊: '式舆防卫战 · 默认本期，可加上期',
  绝区零危局: '危局强袭战 · 可加上期',
  绝区零拟境: '拟境湮灭战 · 可加上期',
  绝区零爬塔: '拟真鏖战试炼 · 常驻',
  绝区零临界推演: '可加上期',
  绝区零启幕编演: '可加上期',
  绝区零枯萎苗圃: '可查公开战绩',
  绝区零迷失之地: '可查公开战绩',
  绝区零迷宫诡域: '可查公开战绩',
  杏鲍菇名片: '星布谷地种星人名片',
  星布谷地名片: '星布谷地种星人名片',
  签到: '米游社每日签到（原神 + 星布谷地 + 崩铁）',
  自动签到: '每日自动签到 · 默认关，~自动签到 开/关',
  体力提醒: '体力快满时群里@你 · 默认关，~体力提醒 开/关',
  体力: '看原神 / 崩铁 / 绝区零体力与回满时间',
  扫码绑定: '扫码绑定米游社账号',
  解除绑定: '解除已绑定的米游社账号',
}

function esc (v) {
  return String(v ?? '').replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;').replaceAll("'", '&#39;')
}

function nowText (d = new Date()) {
  const parts = Object.fromEntries(new Intl.DateTimeFormat('zh-CN', {
    timeZone: 'Asia/Shanghai', year: 'numeric', month: '2-digit', day: '2-digit',
  }).formatToParts(d).filter((p) => p.type !== 'literal').map((p) => [p.type, p.value]))
  return `${parts.year}-${parts.month}-${parts.day}`
}

function gameOfMiyoushe (name) {
  if (name.startsWith('原神') || name === '原神') return '原神'
  if (name.startsWith('崩铁') || name.startsWith('星铁')) return '崩铁'
  if (name.startsWith('绝区零') || name === '绳匠') return '绝区零'
  if (name.includes('星布谷地') || name === '杏鲍菇名片') return '星布谷地'
  return '其他'
}

function cmdClass (cmd) {
  let width = 0
  for (const ch of String(cmd)) width += ch.charCodeAt(0) > 127 ? 1 : 0.55
  if (width >= 14) return 'cmd long'
  if (width >= 10) return 'cmd mid'
  return 'cmd'
}

function itemHtml (it) {
  const dev = it.dev ? ' dev' : ''
  const nm = it.name ? `<div class="nm">${esc(it.name)}</div>` : ''
  const ds = it.desc ? `<div class="ds">${esc(it.desc)}</div>` : ''
  return `<div class="ci${dev}"><div class="${cmdClass(it.cmd)}">${esc(it.cmd)}</div>${nm}${ds}</div>`
}

export function buildMenuContent ({ commands = [], plugins = [], now = new Date() } = {}) {
  const enabled = new Set((plugins || []).map((p) => p.id))
  const cats = Object.fromEntries(CAT_ORDER.map((k) => [k, []]))
  const add = (cat, item) => { if (cats[cat]) cats[cat].push(item) }
  const all = Array.isArray(commands) ? commands : []

  // 米游社指令：逐个放进对应游戏分类
  for (const c of all) {
    if (c.permission || c.disabled) continue
    if (c.pluginId !== 'official.miyoushe') continue
    if (SKIP_NAMES.has(c.name)) continue
    const cat = gameOfMiyoushe(c.name)
    add(cat, { cmd: `~${c.name}`, desc: SHORT_DESC[c.name] || c.description || '' })
  }

  // 日历插件：只为启用了插件的游戏补上常用入口
  if (enabled.has('official.calendar')) {
    const names = { 原神: '原神日历', 崩铁: '崩铁日历', 绝区零: '绝区零日历', 星布谷地: '星布谷地日历' }
    for (const [cat, name] of Object.entries(names)) {
      if (all.some((c) => c.pluginId === 'official.calendar' && c.name === name)) {
        add(cat, { cmd: `~${name}`, desc: '活动 / 卡池 / 近 7 天周历' })
      }
    }
  }

  // 攻略插件：角色名直出示例
  if (enabled.has('official.guide')) {
    add('原神', { cmd: '~女皇攻略', name: '原神角色攻略卡', desc: '也认 ~原神女皇攻略' })
    add('崩铁', { cmd: '~流萤攻略', name: '崩铁角色攻略卡', desc: '也认 ~崩铁流萤攻略' })
    add('绝区零', { cmd: '~绝区零艾莲攻略', name: '绝区零角色攻略卡', desc: '也认 ~艾莲攻略' })
  }

  // 图鉴插件：武器 / 圣遗物 / 料理 / 怪物示例
  if (enabled.has('official.catalog')) {
    add('原神', { cmd: '~雾切 / ~天空弓', name: '原神武器图鉴', desc: '直接打武器名或外号' })
    add('原神', { cmd: '~绝缘 / ~翠绿之影', name: '原神圣遗物图鉴', desc: '直接打套装名或简称' })
    add('原神', { cmd: '~仙跳墙 / ~蒙德往事', name: '原神料理图鉴', desc: '可直接打料理名' })
    add('原神', { cmd: '~若陀龙王 / ~火深渊法师', name: '原神怪物图鉴', desc: '直接打怪物名' })
    add('崩铁', { cmd: '~星海巡航 / ~蕃息', name: '崩铁光锥图鉴', desc: '直接打光锥名或外号' })
    add('崩铁', { cmd: '~过客 / ~太空封印站', name: '崩铁遗器图鉴', desc: '直接打套装名或简称' })
    add('崩铁', { cmd: '~银鬃近卫 / ~可可利亚', name: '崩铁怪物图鉴', desc: '直接打怪物名' })
    add('星布谷地', { cmd: '~星布谷地 名称', name: '星布谷地图鉴总入口', desc: '自动匹配六类，如 ~星布谷地 云果' })
    add('星布谷地', { cmd: '~植物 胡萝卜', name: '植物图鉴', desc: '生长阶段 / 获取 / 掉落' })
    add('星布谷地', { cmd: '~生物 赤红', name: '生物图鉴', desc: '陆生 / 水生 / 鱼类 / 海岸' })
    add('星布谷地', { cmd: '~菜肴 三色果米糕', name: '菜肴图鉴', desc: '食材 / 厨具 / 售价' })
    add('星布谷地', { cmd: '~家具 博古通今椅', name: '家具图鉴', desc: '直接打家具名' })
    add('星布谷地', { cmd: '~服饰 一叶龟背竹伞', name: '服饰图鉴', desc: '各类服饰与饰品' })
    add('星布谷地', { cmd: '~友邻 云果', name: '友邻图鉴', desc: '职业 / 星系 / 生日 / 获取' })
  }

  // 其他公开指令
  for (const c of all) {
    if (c.permission || c.disabled) continue
    if (c.pluginId === 'official.dice') add('其他', { cmd: '~dice 2d6', desc: '掷骰子' })
    else if (c.pluginId === 'official.gallery') add('其他', { cmd: '~gallery', desc: '从内置素材包随机抽一张图' })
    else if (c.pluginId === 'official.hotnews') add('其他', { cmd: '~热搜', desc: '今日热榜（B站 + 知乎）' })
    else if (c.pluginId === 'official.menu' && c.name === 'help') add('其他', { cmd: '~help / ~菜单', desc: '查看这张指令菜单' })
    else if (c.pluginId === 'official.menu' && c.name === '游戏包') add('其他', { cmd: '~游戏包', desc: '看游戏素材包清单与下载状态' })
    else if (c.pluginId === 'official.menu' && c.name === 'status') add('其他', { cmd: '~status', desc: '查看小鱼机器人运行状态' })
  }

  const total = CAT_ORDER.reduce((sum, k) => sum + cats[k].length, 0)
  const parts = [
    '<h1><span class="fish">🐟</span><span class="tt">小鱼指令菜单</span><span class="fish">🐟</span></h1>',
    `<div class="sub">共 ${total} 条 · 所有指令群友都能用</div>`,
    '<div class="quote">大家记不住暗号也没关系，喊一声 ~菜单 小鱼就变出来～</div>',
  ]
  const hasGame = ['official.calendar', 'official.guide', 'official.catalog', 'official.miyoushe'].some((id) => enabled.has(id))
  if (!hasGame) {
    parts.push('<div class="hint">游戏素材包还没装～发 <b>~游戏包</b> 看清单，主人私聊发 <b>~下载 原神</b>（或崩铁 / 绝区零 / 星布谷地），也可以到控制台「插件 → 游戏素材包」按游戏下载。</div>')
  }
  for (const cat of CAT_ORDER) {
    const items = cats[cat]
    if (!items.length) continue
    const wide = WIDE_CATS.has(cat) ? ' wide' : ''
    parts.push(`<div class="sec"><div class="cat-head public"><span class="bar"></span><span class="cat-name">${esc(cat)}</span></div><div class="grid${wide}">`)
    parts.push(...items.map(itemHtml))
    parts.push('</div></div>')
    if (cat === '其他' && items.some((it) => String(it.cmd).includes('扫码绑定'))) {
      parts.push('<div class="hint">没绑定？发 <b>~扫码绑定</b> 扫二维码，或把完整 Cookie 私聊发给小鱼～</div>')
    }
  }
  parts.push('<div class="note">指令会随启用的插件动态变化 · 更多玩法直接发 <b>~help</b></div>')
  parts.push(`<div class="footer">Created By 小鱼 ｜ ${esc(nowText(now))}</div>`)
  return parts.join('')
}

export async function renderMenuCardHtml ({ commands = [], plugins = [], now = new Date(), art } = {}) {
  if (!templateCache) templateCache = fs.readFileSync(path.join(HERE, 'menu-card.html'), 'utf8')
  const chosen = art || pickArt()
  const fpath = path.join(SHARED_ASSETS, 'fanfan-emoji.js')
  const fanfan = fs.existsSync(fpath) ? `<script src="${assetUri('fanfan-emoji.js')}"></script>` : ''
  const html = templateCache
    .replaceAll('__WIDTH__', String(WIDTH))
    .replaceAll('__FONT__', assetUri('ZCOOLKuaiLe.ttf'))
    .replaceAll('__CONTENT__', buildMenuContent({ commands, plugins, now }))
    .replaceAll('__ART_CSS__', artCss(chosen))
    .replaceAll('__FANFAN__', fanfan)
  return screenshotHtml(html, { width: WIDTH, scale: 2 })
}
