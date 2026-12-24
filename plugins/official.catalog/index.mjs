import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = path.dirname(fileURLToPath(import.meta.url))
const CARD_ROOT = path.join(ROOT, 'assets', 'gs-weapons')
const MANIFEST = JSON.parse(fs.readFileSync(path.join(CARD_ROOT, 'manifest.json'), 'utf8'))

// 这两个别称同时是角色别称，自用逻辑里角色优先；只允许通过 ~武器 猎人 显式查询。
const DIRECT_BLOCKLIST = new Set(['猎人', '嘟嘟可'])

const clean = (value) => String(value ?? '').trim().replace(/\s+/g, ' ')
const normalize = (value) => clean(value).toLowerCase()

const lookupMap = new Map()
const directMap = new Map()

function put (map, key, card) {
  const list = map.get(key) || []
  if (!list.some((item) => item.id === card.id)) list.push(card)
  map.set(key, list)
}

for (const card of MANIFEST.cards || []) {
  const keys = new Set([card.name, ...(card.aliases || [])].map(normalize).filter(Boolean))
  for (const key of keys) {
    put(lookupMap, key, card)
    if (key.length >= 2 && !DIRECT_BLOCKLIST.has(key)) put(directMap, key, card)
  }
}

function findWeapons (query) {
  return lookupMap.get(normalize(query)) || []
}

function findDirect (text) {
  const body = bodyAfterPrefix(text)
  if (!body) return null
  return directMap.get(normalize(body)) || null
}

function bodyAfterPrefix (text) {
  const matched = /^\s*[~～/！!]\s*([\s\S]+?)\s*$/.exec(String(text ?? ''))
  return matched ? matched[1] : null
}

function ambiguousText (query, cards) {
  const names = cards.map((card) => card.name)
  return `有 ${names.length} 把武器都叫「${clean(query)}」：${names.slice(0, 6).join('、')}，说完整点嘛～`
}

function imageResult (ctx, message, card) {
  const fullPath = path.resolve(CARD_ROOT, card.file)
  if (!fullPath.startsWith(path.resolve(CARD_ROOT) + path.sep)) {
    ctx.logger.warn('图鉴卡路径不合法:', card.file)
    return '这张武器图鉴卡暂时找不到，过一会儿再试试吧～'
  }
  try {
    const buffer = fs.readFileSync(fullPath)
    return {
      text: `原神武器「${card.name}」来啦～`,
      image: {
        filename: `原神武器-${String(card.name).replace(/[\\/:*?"<>|]/g, '_')}.webp`,
        buffer,
        contentType: 'image/webp',
      },
    }
  } catch (err) {
    ctx.logger.warn('武器图鉴卡读取失败:', err?.message || err)
    return '这张武器图鉴卡暂时找不到，过一会儿再试试吧～'
  }
}

function resultFor (ctx, message, query) {
  const q = clean(query)
  if (!q) return '用法：~武器 雾切，或者直接发 ~雾切 / ~天空弓'
  const cards = findWeapons(q)
  if (!cards.length) return `没有找到叫「${q}」的原神武器～试试完整名字或外号，比如 ~雾切、~天空弓。`
  if (cards.length > 1) return ambiguousText(q, cards)
  return imageResult(ctx, message, cards[0])
}

async function sendResult (ctx, message, result) {
  if (typeof result === 'string') {
    if (result.trim()) await ctx.reply(message, result)
    return
  }
  if (result?.text) await ctx.reply(message, result.text)
  if (result?.image) await ctx.sendImage(message, result.image)
}

function register (ctx, name, aliases, description, usage) {
  ctx.command(name, {
    aliases,
    description,
    usage,
    async handler (message, args) {
      return resultFor(ctx, message, args)
    },
  })
}

export default {
  async setup (ctx) {
    // 自用直出写法：~雾切、~天空弓、~狼末 等。角色/攻略指令优先，两个撞角色别称不做直出。
    ctx.on('message', async (message) => {
      const cards = findDirect(message?.text)
      if (!cards) return
      if (cards.length > 1) {
        await ctx.reply(message, ambiguousText(clean(bodyAfterPrefix(message?.text)), cards))
        return
      }
      await sendResult(ctx, message, imageResult(ctx, message, cards[0]))
    })

    register(ctx, '武器', ['武器图鉴'], '查看原神武器图鉴卡（支持名称/外号直出）', '~武器 雾切')
    register(ctx, '原神武器', ['原神武器图鉴'], '查看原神武器图鉴卡', '~原神武器 雾切')
  },
}
