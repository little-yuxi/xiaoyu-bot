import { formatHotCount, renderHotCard } from './lib/render.mjs'
import { renderHotCardHtml } from './lib/render-html.mjs'

const UA = 'Mozilla/5.0 (Linux; Android 13; SM-G991B) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0 Mobile Safari/537.36'

function timeText (now = new Date()) {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat('zh-CN', {
      timeZone: 'Asia/Shanghai',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    }).formatToParts(now).filter((p) => p.type !== 'literal').map((p) => [p.type, p.value]),
  )
  return {
    dateText: `${parts.year}年${parts.month}月${parts.day}日`,
    stampText: `${parts.month}月${parts.day}日 ${parts.hour}:${parts.minute}`,
  }
}

async function fetchJson (ctx, url, referer) {
  const res = await ctx.fetch(url, {
    headers: {
      'User-Agent': UA,
      Referer: referer,
      'Accept-Language': 'zh-CN,zh;q=0.9',
    },
  })
  if (!res?.ok) throw new Error(`HTTP ${res?.status || 'error'}`)
  return res.json()
}

export async function getBilibiliHot (ctx) {
  let lastErr = ''
  for (const url of [
    'https://api.bilibili.com/x/web-interface/popular?ps=20&pn=1',
    'https://api.bilibili.com/x/web-interface/ranking/v2?rid=0&type=all',
  ]) {
    try {
      const d = await fetchJson(ctx, url, 'https://www.bilibili.com/')
      if (d?.code !== 0) throw new Error(`code ${d?.code ?? 'unknown'}`)
      const rows = ((d?.data?.list) || [])
        .filter((x) => x && x.title)
        .slice(0, 10)
        .map((x, i) => {
          const view = formatHotCount(x?.stat?.view)
          return { rank: i + 1, title: String(x.title), hot: view ? `${view}播放` : '' }
        })
      if (rows.length) return { items: rows }
      lastErr = '无数据'
    } catch (err) {
      lastErr = err?.name === 'TimeoutError' ? '超时' : (err?.message || 'error')
    }
  }
  ctx.logger.warn(`B站热榜暂不可用: ${lastErr}`)
  return { error: true, items: [{ title: `B站暂时拉不到（${lastErr || '无数据'}）`, error: true }] }
}

export async function getZhihuHot (ctx) {
  try {
    const d = await fetchJson(ctx, 'https://api.zhihu.com/topstory/hot-lists/total?limit=20', 'https://www.zhihu.com/')
    const rows = (d?.data || [])
      .map((x) => ({ title: x?.target?.title }))
      .filter((x) => x.title)
      .slice(0, 10)
      .map((x, i) => ({ rank: i + 1, title: String(x.title) }))
    if (!rows.length) throw new Error('无数据')
    return { items: rows }
  } catch (err) {
    const msg = err?.name === 'TimeoutError' ? '超时' : (err?.message || 'error')
    ctx.logger.warn(`知乎热榜暂不可用: ${msg}`)
    return { error: true, items: [{ title: `知乎暂时拉不到（${msg}）`, error: true }] }
  }
}

export default {
  async setup (ctx) {
    ctx.command('热搜', {
      description: '今日热榜（B站 + 知乎）',
      usage: '~热搜',
      async handler (message) {
        const [bili, zhihu] = await Promise.all([getBilibiliHot(ctx), getZhihuHot(ctx)])
        const { dateText, stampText } = timeText(new Date())
        let biliPng
        let zhihuPng
        try {
          // 两张卡互不依赖，并行出图；常驻浏览器会在内部排队并复用
          ;[biliPng, zhihuPng] = await Promise.all([
            renderHotCardHtml({ source: 'bilibili', title: 'B站热搜', badge: '综合热门', items: bili.items, dateText, stampText }),
            renderHotCardHtml({ source: 'zhihu', title: '知乎热搜', badge: '实时热榜', items: zhihu.items, dateText, stampText }),
          ])
        } catch (err) {
          ctx.logger?.warn?.(`HTML 热搜卡失败，改用旧版：${err?.message || err}`)
          biliPng = renderHotCard({ source: 'bilibili', title: 'B站热搜', badge: '综合热门', items: bili.items, dateText, stampText })
          zhihuPng = renderHotCard({ source: 'zhihu', title: '知乎热搜', badge: '实时热榜', items: zhihu.items, dateText, stampText })
        }
        await ctx.sendImage(message, { filename: 'hot-bili.png', buffer: biliPng, contentType: 'image/png' })
        await ctx.sendImage(message, { filename: 'hot-zhihu.png', buffer: zhihuPng, contentType: 'image/png' })
      },
    })
  },
}
