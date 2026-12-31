import { getGameCalendar, setHttpFetch } from './calendar/game-calendar.mjs'
import { renderCalendarCard } from './calendar/render.mjs'
import { renderCalendarCardHtml } from './calendar/render-html.mjs'

const RULES = [
  { id: 'gs', names: ['原神', 'genshin', 'ys'] },
  { id: 'sr', names: ['崩铁', '星铁', '星穹铁道', '崩坏星穹铁道', '崩坏：星穹铁道', 'sr'] },
  { id: 'zzz', names: ['绝区零', 'zzz'] },
  { id: 'xbgd', names: ['星布谷地', '星谷', '谷地', 'xbgd'] },
]

function resolveGame (input) {
  const s = String(input || '').trim().toLowerCase()
  if (!s) return null
  for (const rule of RULES) {
    if (rule.id === s) return rule.id
    if (rule.names.some((n) => n === s || s.includes(n))) return rule.id
  }
  return null
}

const TIPS = '要带游戏名才会生成卡片哦：~日历 原神 / 崩铁 / 绝区零 / 星布谷地'

// 自用版习惯写法：~原神日历、~崩铁日历 等，和 ~日历 原神 等价
const GAME_COMMANDS = [
  { name: '原神日历', game: 'gs', label: '原神' },
  { name: '崩铁日历', game: 'sr', label: '崩坏：星穹铁道' },
  { name: '星铁日历', game: 'sr', label: '崩坏：星穹铁道' },
  { name: '绝区零日历', game: 'zzz', label: '绝区零' },
  { name: '星布谷地日历', game: 'xbgd', label: '星布谷地' },
]

export default {
  async setup (ctx) {
    setHttpFetch((url, init) => ctx.fetch(url, init))

    async function replyCalendar (game) {
      if (!game) return TIPS
      let data
      try {
        data = await getGameCalendar(game)
      } catch (err) {
        ctx.logger.warn('日历接口暂时连不上:', err?.message || err)
        return '日历接口暂时连不上了，过一会儿再试试吧～'
      }
      let png
      try {
        png = await renderCalendarCardHtml(data, game)
      } catch (err) {
        ctx.logger.warn('HTML 日历卡失败，改用旧版：', err?.message || err)
        png = renderCalendarCard(data)
      }
      const stamp = String(data.nowText || '').slice(0, 10).replace(/-/g, '')
      return {
        text: `${data.name}日历生成好啦～`,
        image: { filename: `calendar-${game}-${stamp}.png`, buffer: png, contentType: 'image/png' },
      }
    }

    ctx.command('日历', {
      aliases: ['calendar'],
      description: '看看游戏活动、卡池与深渊日历',
      usage: '~日历 原神|崩铁|绝区零|星布谷地',
      async handler (message, args) {
        return replyCalendar(resolveGame(args))
      },
    })

    for (const item of GAME_COMMANDS) {
      ctx.command(item.name, {
        description: `查看${item.label}活动、卡池与深渊日历`,
        usage: `~${item.name}`,
        async handler () {
          return replyCalendar(item.game)
        },
      },
      )
    }
  },
}
