import crypto from 'node:crypto'

export const DEFAULT_ACCOUNTS = [
  { uid: '401742377', name: '原神' },
  { uid: '1340190821', name: '崩坏：星穹铁道' },
  { uid: '1636034895', name: '绝区零' },
  { uid: '3546622923377024', name: '星布谷地' },
]

const UA_LIST = [
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/152.0.0.0 Safari/537.36',
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/152.0.0.0 Safari/537.36 Edg/152.0.0.0',
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:156.0) Gecko/20100101 Firefox/156.0',
]
const MIX = [
  46, 47, 18, 2, 53, 8, 23, 32, 15, 50, 10, 31, 58, 3, 45, 35,
  27, 43, 5, 49, 33, 9, 42, 19, 29, 28, 14, 39, 12, 38, 41, 13,
  37, 48, 7, 16, 24, 55, 40, 61, 26, 17, 0, 1, 60, 51, 30, 4,
  22, 25, 54, 21, 56, 59, 6, 63, 57, 62, 11, 36, 20, 34, 44, 52,
]

// 抽奖公告、中奖名单、中奖转发一律不推送
export const LOTTERY_RE = /(互动抽奖|转发抽奖|抽奖|中奖|开奖|中奖名单|获奖名单|恭喜\s*[@＠])/

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))
const bjDate = () => new Date().toLocaleDateString('sv-SE', { timeZone: 'Asia/Shanghai' })

export function normalizeCookie(value) {
  let s = String(value || '').trim()
  s = s.replace(/^cookie\s*:\s*/i, '')
  return s.replace(/\r?\n/g, ' ').trim()
}

function baseHeaders(extra = {}) {
  return {
    'User-Agent': UA_LIST[Math.floor(Math.random() * UA_LIST.length)],
    Accept: '*/*',
    'Accept-Language': 'zh-CN,en-US;q=0.5',
    Origin: 'https://space.bilibili.com',
    Referer: 'https://space.bilibili.com/',
    'Sec-Fetch-Dest': 'empty',
    'Sec-Fetch-Mode': 'cors',
    'Sec-Fetch-Site': 'same-site',
    ...extra,
  }
}

async function getJson(ctx, url, { method = 'GET', headers = {} } = {}) {
  const res = await ctx.fetch(url, { method, headers: baseHeaders(headers) })
  const text = await res.text()
  if (!res.ok) throw new Error(`HTTP ${res.status}`)
  try {
    return JSON.parse(text)
  } catch {
    throw new Error('B 站返回了无法解析的内容')
  }
}

async function getWbiKeys(ctx) {
  const cached = (await ctx.storage.get('wbi')) || {}
  if (cached.date === bjDate() && cached.img && cached.sub) return cached
  const nav = await getJson(ctx, 'https://api.bilibili.com/x/web-interface/nav', {
    headers: { Referer: 'https://www.bilibili.com/' },
  })
  const img = String(nav?.data?.wbi_img?.img_url || '').split('/').pop().split('.')[0]
  const sub = String(nav?.data?.wbi_img?.sub_url || '').split('/').pop().split('.')[0]
  if (!img || !sub) throw new Error('拿不到 B 站 wbi key')
  const fresh = { img, sub, date: bjDate() }
  await ctx.storage.set('wbi', fresh)
  return fresh
}

export async function clearWbi(ctx) {
  try {
    await ctx.storage.delete('wbi')
  } catch {}
}

async function wbiSign(ctx, params) {
  const key = await getWbiKeys(ctx)
  const raw = key.img + key.sub
  const mix = MIX.map((i) => raw[i] || '').join('').slice(0, 32)
  const p = { ...params, wts: Math.floor(Date.now() / 1000) }
  const query = Object.keys(p).sort()
    .map((k) => `${encodeURIComponent(k)}=${encodeURIComponent(p[k])}`).join('&')
  const wrid = crypto.createHash('md5').update(query + mix).digest('hex')
  return `${query}&w_rid=${wrid}`
}

function feedParams(uid) {
  return {
    offset: '',
    host_mid: uid,
    timezone_offset: -480,
    platform: 'web',
    features: 'itemOpusStyle,listOnlyfans,opusBigCover,onlyfansVote,decorationCard,forwardListHidden,ugcDelete,onlyfansQaCard',
    web_location: '333.999',
    'x-bili-device-req-json': JSON.stringify({ platform: 'web', device: 'pc' }),
    'x-bili-web-req-json': JSON.stringify({ spm_id: '333.999' }),
    dm_img_list: '[]',
    dm_img_str: 'V2ViR0wgMS',
    dm_cover_img_str: 'QU5HTEUgKEludGVsLCBJbnRlbChSKSBIRCBHcmFwaGljcyBEaXJlY3QzRDExIHZzXzVfMCBwc181XzApLCBvciBzaW1pbGFyR29vZ2xlIEluYy4gKEludGVsKQ',
    dm_img_inter: '{ds:[],wh:[0,0,0],of:[0,0,0]}',
  }
}

export async function fetchFeed(ctx, uid, cookie) {
  const q = await wbiSign(ctx, feedParams(uid))
  return getJson(
    ctx,
    `https://api.bilibili.com/x/polymer/web-dynamic/v1/feed/space?${q}`,
    {
      headers: {
        Cookie: normalizeCookie(cookie),
        Referer: `https://space.bilibili.com/${uid}/dynamic`,
      },
    },
  )
}

export async function fetchFeedWithRetry(ctx, uid, cookie, { attempts = 2 } = {}) {
  let lastError = null
  for (let i = 0; i < attempts; i++) {
    try {
      const json = await fetchFeed(ctx, uid, cookie)
      if (json?.code === 0) return json
      lastError = new Error(`B 站接口返回 code ${json?.code ?? '未知'}${json?.message ? `：${json.message}` : ''}`)
      if (json?.code === -403 || json?.code === -352) await clearWbi(ctx)
    } catch (err) {
      lastError = err
    }
    if (i < attempts - 1) await sleep(2000 + Math.floor(Math.random() * 2000))
  }
  throw lastError || new Error('获取 B 站动态失败')
}

// 一条动态 → 卡片要用的字段
export function parseDynamic(name, item) {
  const mod = item?.modules || {}
  const author = mod.module_author || {}
  const dyn = mod.module_dynamic || {}
  const major = dyn.major || {}
  let title = ''
  let desc = ''
  let url = `https://t.bilibili.com/${item.id_str}`
  if (item.type === 'DYNAMIC_TYPE_AV') {
    title = major.archive?.title || ''
    desc = major.archive?.desc || ''
    if (major.archive?.bvid) url = `https://www.bilibili.com/video/${major.archive.bvid}`
  } else if (major.opus) {
    title = major.opus.title || ''
    desc = major.opus.summary?.text || ''
  } else if (major.draw) {
    desc = major.draw?.desc?.text || ''
  } else if (dyn.desc) {
    title = dyn.desc.title || ''
    desc = dyn.desc.text || ''
  }
  const clean = (t) => String(t || '').replace(/#[^#\s]{1,20}#/g, '').replace(/\s+/g, ' ').trim()
  let summary = clean(desc)
  if (!summary) summary = clean(title) || '新动态发布'
  let finalTitle = clean(title) || summary.slice(0, 20)
  if (summary.length > 220) summary = summary.slice(0, 218) + '…'
  if (finalTitle.length > 40) finalTitle = finalTitle.slice(0, 40)
  let date = ''
  const pub = String(author.pub_time || '')
  const full = pub.match(/(\d{4})[-/.月](\d{1,2})[-/.月](\d{1,2})/)
  const md = pub.match(/(?:^|\D)(\d{1,2})[-/月](\d{1,2})/)
  if (full) date = `${full[2].padStart(2, '0')}-${full[3].padStart(2, '0')}`
  else if (md) date = `${md[1].padStart(2, '0')}-${md[2].padStart(2, '0')}`
  else if (author.pub_ts) {
    const d = new Date(Number(author.pub_ts) * 1000)
    date = `${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
  }
  const images = []
  const pushImg = (u) => {
    if (typeof u === 'string' && /^https?:\/\//.test(u) && !images.includes(u)) images.push(u)
  }
  for (const p of (major.opus?.pics || [])) pushImg(p?.url)
  if (!images.length) for (const p of (major.draw?.items || [])) pushImg(p?.src)
  if (!images.length) {
    pushImg(major.archive?.cover)
    pushImg(major.pgc?.cover)
    pushImg(major.live?.cover)
  }
  if (!images.length) for (const c of (major.article?.covers || [])) pushImg(c)
  if (!images.length && item?.orig) {
    const om = item.orig?.modules?.module_dynamic?.major || {}
    for (const p of (om.opus?.pics || [])) pushImg(p?.url)
    if (!images.length) for (const p of (om.draw?.items || [])) pushImg(p?.src)
    if (!images.length) pushImg(om.archive?.cover)
  }
  return { game: name, title: finalTitle, summary, date, url, images }
}

export function isLotteryDynamic(d) {
  const text = `${d?.title || ''} ${d?.summary || ''}`
  return LOTTERY_RE.test(text)
}
