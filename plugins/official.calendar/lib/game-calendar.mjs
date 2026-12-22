// 游戏日历 · 原神 / 崩坏：星穹铁道 / 绝区零 / 星布谷地
// 游戏日历 · 原神 / 崩坏：星穹铁道 / 绝区零 / 星布谷地
// 数据来自米哈游官方公告接口；解析思路参考 MIT 协议的 yoimiya-kokomi/miao-plugin（Calendar.js / CalendarSr.js）。
// 零依赖，Node 22+；网络请求由插件宿主的 ctx.fetch 注入，以遵守 network:http 权限。

let httpFetch = (...args) => fetch(...args)
export function setHttpFetch (fn) { httpFetch = fn }

const SH = 8 * 3600 * 1000
const DAY = 24 * 3600 * 1000
const CACHE_MS = 10 * 60 * 1000
const PERMANENT = '2099-01-01 00:00:00'
const UA = 'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/122 Mobile Safari/537.36'

const GAMES = {
  gs: {
    id: 'gs',
    name: '原神',
    listUrl: 'https://hk4e-api.mihoyo.com/common/hk4e_cn/announcement/api/getAnnList?game=hk4e&game_biz=hk4e_cn&lang=zh-cn&bundle_id=hk4e_cn&platform=pc&region=cn_gf01&level=55&uid=100000000',
    detailUrl: 'https://hk4e-api.mihoyo.com/common/hk4e_cn/announcement/api/getAnnContent?game=hk4e&game_biz=hk4e_cn&lang=zh-cn&bundle_id=hk4e_cn&platform=pc&region=cn_gf01&level=55&uid=100000000',
    ignoreIds: [495, 1263, 423, 422, 762],
    ignoreReg: /(内容专题页|版本更新说明|版本更新维护预告|调研|防沉迷|米游社|专项意见|更新修复与优化|问卷调查|版本更新通知|更新时间说明|预下载功能|周边限时|周边上新|角色演示|创作者激励计划|纪念站|社区内容展示页|每日签到|有奖活动|公平运营声明|声明|FAQ|创作赛)/,
    sr: false,
    categories: [
      { key: 'character', label: '角色祈愿' },
      { key: 'weapon', label: '武器祈愿' },
      { key: 'event', label: '活动' },
      { key: 'pass', label: '纪行' },
      { key: 'newAbyss', label: '幻想真境剧诗' },
      { key: 'abyss', label: '深境螺旋' },
      { key: 'permanent', label: '常驻内容' }
    ]
  },
  sr: {
    id: 'sr',
    name: '崩坏：星穹铁道',
    listUrl: 'https://hkrpg-api.mihoyo.com/common/hkrpg_cn/announcement/api/getAnnList?game=hkrpg&game_biz=hkrpg_cn&lang=zh-cn&auth_appid=announcement&authkey_ver=1&bundle_id=hkrpg_cn&channel_id=1&level=65&platform=pc&region=prod_gf_cn&sdk_presentation_style=fullscreen&sdk_screen_transparent=true&sign_type=2&uid=100000000',
    detailUrl: 'https://hkrpg-api-static.mihoyo.com/common/hkrpg_cn/announcement/api/getAnnContent?game=hkrpg&game_biz=hkrpg_cn&lang=zh-cn&bundle_id=hkrpg_cn&platform=pc&region=prod_gf_cn&level=65&channel_id=1',
    ignoreIds: [257, 194, 203, 183, 187, 185, 171, 1195],
    ignoreReg: /(更新概览|游戏优化|优化说明|内容专题页|专题展示页|版本更新说明|版本更新维护预告|版本更新通知|更新时间说明|版本商店上新|版本新增关卡|商店上新|新增关卡|循星归程|调研|防沉迷|米游社|专项意见|更新修复与优化|问卷调查|预下载功能|周边限时|周边上新|角色演示|角色PV|版本PV|动画短片|bilibili|激励计划|调整说明|攻略征集|测试招募|主题绘画征集|绘画征集|有奖问卷|问卷|跃迁记录统计|声明|社媒聚合页|社区专属工具|项目组)/,
    sr: true,
    categories: [
      { key: 'character', label: '角色跃迁' },
      { key: 'weapon', label: '光锥跃迁' },
      { key: 'event', label: '活动' },
      { key: 'pass', label: '无名勋礼' },
      { key: 'abyss-1', label: '混沌回忆' },
      { key: 'abyss-2', label: '虚构叙事' },
      { key: 'abyss-3', label: '末日幻影' },
      { key: 'abyss-4', label: '异相仲裁' },
      { key: 'permanent', label: '常驻内容' }
    ]
  },
  zzz: {
    id: 'zzz',
    name: '绝区零',
    listUrl: 'https://announcement-api.mihoyo.com/common/nap_cn/announcement/api/getAnnList?game=nap&game_biz=nap_cn&lang=zh-cn&bundle_id=nap_cn&channel_id=1&level=70&platform=pc&region=prod_gf_cn&uid=12345678',
    detailUrl: 'https://announcement-static.mihoyo.com/common/nap_cn/announcement/api/getAnnContent?game=nap&game_biz=nap_cn&lang=zh-cn&bundle_id=nap_cn&platform=pc&region=prod_gf_cn&level=70&channel_id=1',
    ignoreIds: [238, 239, 242, 307, 532],
    ignoreReg: /(版本更新|更新公告|已知问题|游戏优化|优化说明|问题说明|处理方案|修改说明|战绩更新|新品情报|商城|防沉迷|公平运营|绳网认证|专属工具|FAQ|谨防诈骗|声明|公示|测试|养成指南|签到福利|绘画征集|活动日历|预约活动|云·绝区零|新剧情|问题修复|攻略征集|丽都殊荣|更新说明)/,
    useListTimes: true,
    categories: [
      { key: 'character', label: '频段 / 调频' },
      { key: 'event', label: '活动' },
      { key: 'pass', label: '丽都城募' },
      { key: 'permanent', label: '常驻内容' }
    ]
  },
  xbgd: {
    id: 'xbgd',
    name: '星布谷地',
    listUrl: 'https://hyg-api.mihoyo.com/common/hyg_cn/announcement/api/getAnnList?game=hyg&game_biz=hyg_cn&lang=zh-cn&bundle_id=hyg_cn&platform=pc&region=prod_gf_cn&level=55&uid=100000000',
    detailUrl: 'https://hyg-api.mihoyo.com/common/hyg_cn/announcement/api/getAnnContent?game=hyg&game_biz=hyg_cn&lang=zh-cn&bundle_id=hyg_cn&platform=pc&region=prod_gf_cn&level=55',
    ignoreIds: [],
    ignoreReg: /(外挂|违规|已知问题|常见问题|友好公约|公平运营|内容创作|创作者|周边|设备推荐|防沉迷|优化说明|声明|问卷|测试|社区创作|盖楼|米游社|签到)/,
    useListTimes: true,
    categories: [
      { key: 'event', label: '活动' },
      { key: 'pass', label: '旅行季卡' },
      { key: 'permanent', label: '常驻内容' }
    ]
  }
}

const cache = new Map()
const pending = new Map()

function nowMs () { return Date.now() }

function cstParts (ms) {
  const d = new Date(ms + SH)
  return { y: d.getUTCFullYear(), m: d.getUTCMonth() + 1, d: d.getUTCDate(), hh: d.getUTCHours(), mm: d.getUTCMinutes(), ss: d.getUTCSeconds(), wd: d.getUTCDay() }
}
function cstMs (y, m, d, hh = 0, mm = 0, ss = 0) { return Date.UTC(y, m - 1, d, hh, mm, ss) - SH }
function startOfDayCst (ms) { const p = cstParts(ms); return cstMs(p.y, p.m, p.d) }
function pad2 (n) { return String(n).padStart(2, '0') }
function fmtDate (ms) { const p = cstParts(ms); return `${pad2(p.m)}-${pad2(p.d)} ${pad2(p.hh)}:${pad2(p.mm)}` }
function fmtDateOnly (ms) { const p = cstParts(ms); return `${p.y}-${pad2(p.m)}-${pad2(p.d)}` }
function fmtDateTime (ms) { const p = cstParts(ms); return `${fmtDateOnly(ms)} ${pad2(p.hh)}:${pad2(p.mm)}:${pad2(p.ss)}` }

// 把 "2026/12/23 10:00" / "2026-12-23 10:00:00" / "2027/01/05 17:59" 解析成 CST 毫秒
function parseDate (s) {
  if (!s) return null
  const m = /(\d{4})[\/\-](\d{1,2})[\/\-](\d{1,2})(?:[ T](\d{1,2}):(\d{2})(?::(\d{2}))?)?/.exec(String(s))
  if (!m) return null
  const y = Number(m[1]); const mo = Number(m[2]); const d = Number(m[3])
  if (mo < 1 || mo > 12 || d < 1 || d > 31) return null
  return cstMs(y, mo, d, Number(m[4] || 0), Number(m[5] || 0), Number(m[6] || 0))
}

function cleanHtml (html, sr) {
  let s = String(html || '')
  if (sr) {
    s = s.replace(/<h1[^>]*>/gi, '※').replace(/<\/h1>/gi, '※')
  }
  s = s.replace(/<[^>]+>/g, ' ')
  s = s.replace(/&lt;/gi, '<').replace(/&gt;/gi, '>').replace(/&nbsp;|&#160;/gi, ' ').replace(/&amp;/gi, '&').replace(/&quot;/gi, '"').replace(/&#39;/gi, "'")
  // 解码后可能还残留 <t class="t_gl"> 这类标签
  s = s.replace(/<[^>]+>/g, ' ')
  return s.replace(/\s+/g, ' ').trim()
}

function cleanTitle (raw) {
  return String(raw || '')
    .replace(/<[^>]*>/g, ' ')
    .replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"').replace(/&#39;/g, "'")
    .replace(/&nbsp;|&#160;/g, ' ')
    .replace(/\s+/g, ' ').trim()
}

function findDates (text) {
  return [...String(text || '').matchAll(/\d{4}[\/\-]\d{1,2}[\/\-]\d{1,2}(?:\s+\d{1,2}:\d{2}(?::\d{2})?)?/g)].map(m => m[0])
}

function parseDetailTimes (detailList, game) {
  const timeMap = {}
  const versionTime = {}
  const list = Array.isArray(detailList) ? detailList : []

  // 1) 先找每个版本的实际上线时间（版本更新说明 / 预告里的更新时间）
  for (const ds of list) {
    const title = String(ds.title || '')
    let v = game.sr ? /(\d\.\d)版本\S*更新(概览|说明|维护预告)/.exec(title) : /(\d\.\d|「[^」]+」)版本更新(通知|说明|维护预告)/.exec(title)
    if (!v || !v[1]) continue
    const c = cleanHtml(ds.content, game.sr)
    let t = null
    const m = /(?:更新时间)\s*(?:〓|※)?\s*([^〓※]{6,120})/.exec(c)
    if (m) {
      const dt = findDates(m[1])
      if (dt.length) t = dt[0]
    }
    if (!t) {
      const m2 = /(?:将于|预计于)\s*(\d{4}[\/\-]\d{1,2}[\/\-]\d{1,2}\s+\d{1,2}:\d{2}(?::\d{2})?)\s*(?:进行|开启|开始)/.exec(c)
      if (m2) t = m2[1]
    }
    if (t) {
      // 维护公告写的开服时间多为 06:00，云崽按 11:00 处理
      t = t.replace('06:00', '11:00')
      returnVersionSet(versionTime, v[1], t)
    }
  }
  function returnVersionSet (map, key, val) {
    if (!map[key] || /06:00/.test(map[key])) map[key] = val
  }

  // 2) 再解析每个公告正文里的活动/祈愿时间
  for (const ds of list) {
    const title = String(ds.title || '')
    if (!title || game.ignoreReg.test(title)) continue
    const id = ds.ann_id
    let c = cleanHtml(ds.content, game.sr)
    let body = ''
    if (game.sr) {
      const m = /(?:活动时间|活动跃迁|开放时间|开启时间|折扣时间|上架时间)\s*※\s*([^※]+)/.exec(c)
      if (!m) continue
      body = m[1].trim()
    } else {
      const m = /(?:活动时间|祈愿介绍|任务开放时间|冒险助力礼包|折扣时间|获取奖励时限|上架时间)\s*〓\s*([^〓]+)/.exec(c)
      if (!m) continue
      body = m[1].trim()
    }
    if (!body) continue

    const img = ds.img || ''
    let start = null
    let end = null
    const verAfter = /(\d\.\d|「[^」]+」)版本更新(?:完成)?后/.exec(body)
    const verDuring = /(\d\.\d|「[^」]+」)版本期间持续开放/.exec(body)
    if (verDuring) {
      const vTime = versionTime[verDuring[1]]
      if (!vTime) continue
      start = parseDate(vTime)
      if (!start) continue
      // 版本持续期间按 42 天算
      end = start + 42 * DAY
    } else if (verAfter) {
      const vTime = versionTime[verAfter[1]]
      if (!vTime) continue
      start = parseDate(vTime)
      if (!start) continue
      const dates = findDates(body)
      if (/永久开放/.test(body) && dates.length === 0) {
        end = parseDate(PERMANENT)
      } else {
        // 取版本更新后最近的一个日期作为结束时间
        const dts = dates.map(parseDate).filter(Boolean)
        const after = dts.find(x => x > start)
        const endMs = after || dts[dts.length - 1] || null
        if (!endMs) continue
        end = endMs
      }
    } else {
      const range = /(\d{4}[\/\-]\d{1,2}[\/\-]\d{1,2}\s+\d{1,2}:\d{2}(?::\d{2})?)\s*(?:~|-|至|到|—)\s*(\d{4}[\/\-]\d{1,2}[\/\-]\d{1,2}\s+\d{1,2}:\d{2}(?::\d{2})?)/.exec(body)
      if (range) {
        start = parseDate(range[1]); end = parseDate(range[2])
      } else {
        const dts = findDates(body).map(parseDate).filter(Boolean)
        if (dts.length >= 2) { start = dts[0]; end = dts[1] } else if (dts.length === 1 && /永久开放/.test(body)) { start = dts[0]; end = parseDate(PERMANENT) }
      }
    }
    if (!start || !end || end <= start) continue
    timeMap[id] = { start, end, img }
  }
  return { timeMap, versionTime }
}

function humanRemaining (ms) {
  if (ms <= 0) return '已结束'
  const mins = Math.round(ms / 60000)
  if (mins < 60) return `${Math.max(1, mins)} 分钟后`
  const hours = Math.floor(mins / 60)
  if (hours < 24) return `${hours} 小时后`
  const days = Math.floor(hours / 24)
  const remH = hours % 24
  return remH ? `${days} 天 ${remH} 小时后` : `${days} 天后`
}

async function fetchJson (url, timeoutMs = 15000) {
  const r = await httpFetch(url, { headers: { 'user-agent': UA, 'accept': 'application/json,text/plain,*/*', 'referer': 'https://ys.mihoyo.com/' }, signal: AbortSignal.timeout(timeoutMs) })
  if (!r.ok) throw new Error('HTTP ' + r.status)
  const j = await r.json()
  if (j && typeof j.retcode === 'number' && j.retcode !== 0) throw new Error(j.message || ('retcode ' + j.retcode))
  return j
}

function addGsAbyss (now, startTime, endTime) {
  const out = []
  const p = cstParts(now)
  const mk = (y, m, d, hh, mm, ss) => cstMs(y, m, d, hh, mm, ss)
  // 当前月和下个月
  const curFirst = mk(p.y, p.m, 1, 4, 0, 0)
  const nextFirst = mk(p.y + (p.m === 12 ? 1 : 0), p.m === 12 ? 1 : p.m + 1, 1, 4, 0, 0)
  const prevFirst = mk(p.m === 1 ? p.y - 1 : p.y, p.m === 1 ? 12 : p.m - 1, 1, 4, 0, 0)
  const curSixteen = mk(p.y, p.m, 16, 4, 0, 0)
  const nextSixteen = mk(p.y + (p.m === 12 ? 1 : 0), p.m === 12 ? 1 : p.m + 1, 16, 4, 0, 0)
  const prevSixteen = mk(p.m === 1 ? p.y - 1 : p.y, p.m === 1 ? 12 : p.m - 1, 16, 4, 0, 0)
  const list = [
    { title: '「幻想真境剧诗」', type: 'newAbyss', start: prevFirst, end: curFirst },
    { title: '「幻想真境剧诗」', type: 'newAbyss', start: curFirst, end: nextFirst },
    { title: '「深境螺旋」', type: 'abyss', start: prevSixteen, end: curSixteen },
    { title: '「深境螺旋」', type: 'abyss', start: curSixteen, end: nextSixteen }
  ]
  for (const it of list) {
    if ((it.start <= now && now <= it.end) || (it.start >= startTime && it.start <= endTime) || (it.start <= endTime && it.end >= startTime)) out.push(it)
  }
  return dedupeAbyss(out, now, startTime, endTime)
}

function dedupeAbyss (list, now, startTime, endTime) {
  const seen = new Set()
  return list.filter(it => {
    if (it.end < now) return false
    const k = it.type + '|' + it.start + '|' + it.end
    if (seen.has(k)) return false
    seen.add(k)
    return (it.start <= now && now <= it.end) || (it.start <= endTime && it.end >= startTime)
  })
}

function addSrAbyss (now, startTime, endTime, versionStart, versionEnd) {
  const out = []
  const ref = now - 4 * 3600 * 1000
  const p = cstParts(ref)
  const wd = (p.wd + 6) % 7 // 周一=0
  const monday = cstMs(p.y, p.m, p.d, 4, 0, 0) - wd * DAY
  const bases = [
    { title: '「混沌回忆」', type: 'abyss-1', base: parseDate('2026-11-02 04:00:00') },
    { title: '「虚构叙事」', type: 'abyss-2', base: parseDate('2026-10-19 04:00:00') },
    { title: '「末日幻影」', type: 'abyss-3', base: parseDate('2026-10-05 04:00:00') }
  ]
  for (const it of bases) {
    let diff = ((monday - it.base) / DAY) % 42
    diff = ((Math.round(diff) % 42) + 42) % 42
    const s = monday - diff * DAY
    out.push({ title: it.title, type: it.type, start: s, end: s + 42 * DAY })
  }
  if (versionStart && versionEnd) {
    const p1 = cstParts(versionStart); const p2 = cstParts(versionEnd)
    const vs = cstMs(p1.y, p1.m, p1.d, 11, 0, 0)
    const ve = cstMs(p2.y, p2.m, p2.d, 3, 59, 0)
    if (versionStart && versionEnd) out.push({ title: '「异相仲裁」', type: 'abyss-4', start: vs, end: ve })
  }
  return dedupeAbyss(out, now, startTime, endTime)
}

function itemStatus (it, now) {
  const ongoing = it.startMs <= now && it.endMs >= now
  const upcoming = it.startMs > now
  const ended = it.endMs < now
  const permanent = it.endMs - it.startMs > 180 * DAY
  let label = ''
  if (permanent) label = ongoing ? '常驻开放' : upcoming ? '即将开放' : '已结束'
  else if (ongoing) label = `${fmtDate(it.endMs)} 结束 · ${humanRemaining(it.endMs - now)}`
  else if (upcoming) label = `${fmtDate(it.startMs)} 开始 · ${humanRemaining(it.startMs - now)}`
  else label = '已结束'
  return { ongoing, upcoming, ended, permanent, label }
}

function buildGame (game, listData, detailData, now, startTime, endTime) {
  const detailList = [...(detailData?.data?.list || []), ...(detailData?.data?.pic_list || [])]
  const { timeMap, versionTime } = game.useListTimes ? { timeMap: {}, versionTime: {} } : parseDetailTimes(detailList, game)
  const rawItems = []
  const mkItem = (ds, cat) => {
    const title = cleanTitle(ds.title)
    if (!title) return
    if (game.ignoreIds.includes(Number(ds.ann_id))) return
    if (game.ignoreReg.test(title)) return
    const detail = timeMap[ds.ann_id] || {}
    let start = detail.start || parseDate(ds.start_time)
    let end = detail.end || parseDate(ds.end_time)
    if (!start || !end || end <= start) return
    // 永久内容统一截到 2099
    if (end - start > 2 * 365 * DAY) end = parseDate(PERMANENT)
    const permanent = end - start > 180 * DAY
    const item = {
      id: Number(ds.ann_id) || 0,
      title,
      type: cat,
      banner: ds.banner || ds.img || detail.img || '',
      tagIcon: ds.tag_icon || '',
      startMs: start,
      endMs: end,
      permanent
    }
    Object.assign(item, itemStatus(item, now))
    rawItems.push(item)
  }

  if (game.id === 'gs') {
    const groups = listData?.data?.list || []
    for (const ds of (groups[0]?.list || [])) {
      const t = String(ds.title || '')
      if (/概率UP/.test(t)) {
        const isWeapon = /(单手剑|双手剑|长柄武器|弓|法器)·/.test(t)
        const isCollection = /集录/.test(t)
        mkItem(ds, isWeapon ? 'weapon' : isCollection ? 'event' : 'character')
      } else if (/纪行/.test(t)) mkItem(ds, 'pass')
      else mkItem(ds, 'event')
    }
    for (const ds of (groups[1]?.list || [])) {
      const t = String(ds.title || '')
      if (/概率UP/.test(t)) {
        const isWeapon = /(单手剑|双手剑|长柄武器|弓|法器)·/.test(t)
        mkItem(ds, isWeapon ? 'weapon' : 'character')
      } else if (/纪行/.test(t)) mkItem(ds, 'pass')
      else mkItem(ds, 'event')
    }
    for (const ds of (groups[2]?.list || [])) {
      const t = String(ds.title || '')
      if (/赛季|千星创作赛/.test(t)) mkItem(ds, 'event')
    }
    for (const ab of addGsAbyss(now, startTime, endTime)) {
      const it = { id: 0, title: ab.title, type: ab.type, banner: '', tagIcon: '', startMs: ab.start, endMs: ab.end, permanent: false }
      Object.assign(it, itemStatus(it, now))
      rawItems.push(it)
    }
  } else if (game.id === 'sr') {
    const groups = listData?.data?.list || []
    const all = [...(groups[0]?.list || [])]
    const pics = listData?.data?.pic_list || []
    for (const pg of pics) for (const tl of (pg.type_list || [])) all.push(...(tl.list || []))
    for (const ds of all) {
      const t = String(ds.title || '')
      if (/流光定影/.test(t)) mkItem(ds, 'weapon')
      else if (/活动跃迁/.test(t)) mkItem(ds, 'character')
      else if (/无名勋礼/.test(t)) mkItem(ds, 'pass')
      else if (t) mkItem(ds, 'event')
    }
    // 版本更新说明：用于异相仲裁周期
    let vItem = null
    for (const ds of (groups[0]?.list || [])) if (/版本更新(概览|说明)/.test(String(ds.title || ''))) vItem = ds
    const vs = vItem ? parseDate(vItem.start_time) : null
    const ve = vItem ? parseDate(vItem.end_time) : null
    for (const ab of addSrAbyss(now, startTime, endTime, vs, ve)) {
      const it = { id: 0, title: ab.title, type: ab.type, banner: '', tagIcon: '', startMs: ab.start, endMs: ab.end, permanent: false }
      Object.assign(it, itemStatus(it, now))
      rawItems.push(it)
    }
  } else if (game.id === 'zzz') {
    const all = [...(listData?.data?.list?.[0]?.list || [])]
    for (const pg of (listData?.data?.pic_list || [])) {
      for (const tl of (pg.type_list || [])) all.push(...(tl.list || []))
    }
    for (const ds of all) {
      const t = cleanTitle(ds.title)
      if (!t) continue
      let cat = 'event'
      if (/丽都城募|城募|纪行/.test(t)) cat = 'pass'
      else if (/频段|调频|音擎|卓越搭档/.test(t)) cat = 'character'
      mkItem(ds, cat)
    }
  } else if (game.id === 'xbgd') {
    // 星布谷地公告第一组是游戏/运营公告，第二组才是活动公告
    const groups = listData?.data?.list || []
    const all = [...(groups[1]?.list || [])]
    for (const ds of all) {
      const t = cleanTitle(ds.title)
      if (!t) continue
      const cat = /季卡|通行证/.test(t) ? 'pass' : 'event'
      mkItem(ds, cat)
    }
  }

  // 永久内容移到 permanent 分类
  for (const it of rawItems) if (it.permanent && it.type !== 'permanent') it.type = 'permanent'

  // 按分类生成轨道
  const totalRange = endTime - startTime
  const categories = []
  for (const cat of game.categories) {
    const items = rawItems.filter(it => it.type === cat.key)
    if (!items.length) continue
    // 按时间重叠分 lane（贪心）
    const sorted = [...items].sort((a, b) => a.startMs - b.startMs || b.endMs - a.endMs)
    const laneEnds = []
    for (const it of sorted) {
      let lane = laneEnds.findIndex(e => e <= it.startMs)
      if (lane < 0) { lane = laneEnds.length; laneEnds.push(it.endMs) } else laneEnds[lane] = it.endMs
      it.lane = lane
    }
    const bars = sorted
      .filter(it => it.startMs <= endTime && it.endMs >= startTime)
      .map(it => {
        const s = Math.max(it.startMs, startTime)
        const e = Math.min(it.endMs, endTime)
        const left = Math.max(0, Math.min(100, (s - startTime) / totalRange * 100))
        const width = Math.max(0.4, Math.min(100, (e - s) / totalRange * 100))
        return {
          id: it.id, title: it.title, type: it.type,
          startMs: it.startMs, endMs: it.endMs,
          start: fmtDate(it.startMs), end: fmtDate(it.endMs),
          label: it.label, ongoing: it.ongoing, upcoming: it.upcoming,
          left, width, lane: it.lane,
          banner: it.banner || '', tagIcon: it.tagIcon || ''
        }
      })
    categories.push({ key: cat.key, label: cat.label, lanes: laneEnds.length, items: bars })
  }

  // 去重后的摘要
  const ongoing = rawItems.filter(it => it.ongoing && !it.permanent).sort((a, b) => a.endMs - b.endMs)
  const endingSoon = ongoing.filter(it => it.endMs <= now + 3 * DAY)
  const upcoming = rawItems.filter(it => it.upcoming && !it.permanent).sort((a, b) => a.startMs - b.startMs)
  const dedupe = (arr) => {
    const m = new Map()
    for (const it of arr) {
      const k = it.title + '|' + it.startMs + '|' + it.endMs
      if (!m.has(k)) m.set(k, it)
    }
    return [...m.values()]
  }
  const slim = (it) => ({
    id: it.id, title: it.title, type: it.type,
    startMs: it.startMs, endMs: it.endMs, start: fmtDate(it.startMs), end: fmtDate(it.endMs),
    label: it.label, ongoing: it.ongoing, upcoming: it.upcoming, banner: it.banner || ''
  })

  const today = startOfDayCst(now)
  const days = []
  for (let i = 0; i < 13; i++) {
    const ms = today + (i - 6) * DAY
    const p = cstParts(ms)
    days.push({
      date: fmtDateOnly(ms),
      ms,
      month: p.m,
      day: p.d,
      weekday: p.wd,
      wdText: '日一二三四五六'[p.wd],
      isToday: ms === today,
      isWeekend: p.wd === 0 || p.wd === 6
    })
  }
  // 月份分组（用于表头）
  const months = []
  for (const d of days) {
    let g = months.find(x => x.month === d.month)
    if (!g) { g = { month: d.month, count: 0 }; months.push(g) }
    g.count++
  }

  return {
    game: game.id,
    name: game.name,
    now,
    nowMs: now,
    nowText: fmtDateTime(now),
    startMs: startTime,
    endMs: endTime,
    startText: fmtDateTime(startTime),
    endText: fmtDateTime(endTime),
    nowPct: Math.max(0, Math.min(100, (now - startTime) / totalRange * 100)),
    days,
    months,
    categories,
    summary: {
      ongoing: dedupe(ongoing).map(slim).slice(0, 12),
      endingSoon: dedupe(endingSoon).map(slim).slice(0, 8),
      upcoming: dedupe(upcoming).map(slim).slice(0, 10)
    },
    updatedAt: now
  }
}

async function fetchGame (game, now = nowMs()) {
  const [listData, detailData] = await Promise.all([
    fetchJson(game.listUrl), game.useListTimes ? Promise.resolve(null) : fetchJson(game.detailUrl)
  ])
  const today = startOfDayCst(now)
  const startTime = today - 6 * DAY
  const endTime = today + 6 * DAY + DAY - 1
  return buildGame(game, listData, detailData, now, startTime, endTime)
}

export async function getGameCalendar (gameId, opts = {}) {
  const game = GAMES[gameId]
  if (!game) throw new Error('不支持的游戏：' + gameId)
  const force = !!opts.force
  const now = opts.now || nowMs()
  const c = cache.get(gameId)
  if (!force && c && (now - c.at) < CACHE_MS) return { ...c.data, cached: true, cacheAgeSec: Math.round((now - c.at) / 1000) }
  if (pending.has(gameId)) return pending.get(gameId)
  const p = (async () => {
    try {
      const data = await fetchGame(game, now)
      cache.set(gameId, { at: now, data })
      return { ...data, cached: false, cacheAgeSec: 0 }
    } catch (err) {
      if (c) return { ...c.data, cached: true, stale: true, cacheAgeSec: Math.round((now - c.at) / 1000), warning: '接口暂时连不上，先显示上次的数据：' + (err.message || err) }
      throw err
    } finally {
      pending.delete(gameId)
    }
  })()
  pending.set(gameId, p)
  return p
}

export const GAME_META = Object.fromEntries(Object.values(GAMES).map(g => [g.id, { id: g.id, name: g.name }]))

// 直接 node console/game-calendar.mjs gs 可自测输出
if (process.argv[1] && process.argv[1].endsWith('game-calendar.mjs')) {
  const id = process.argv[2] || 'gs'
  getGameCalendar(id, { force: true }).then(d => {
    console.log('==', d.name, 'now', d.nowText, 'days', d.days.length, '==')
    for (const c of d.categories) {
      console.log('\n[' + c.label + '] lanes=' + c.lanes)
      for (const it of c.items) console.log(' ', it.start, '~', it.end, '|', it.type, '|', it.title)
    }
    console.log('\nsummary ongoing', d.summary.ongoing.length, 'endingSoon', d.summary.endingSoon.length, 'upcoming', d.summary.upcoming.length)
  }).catch(e => { console.error('ERR', e); process.exit(1) })
}
