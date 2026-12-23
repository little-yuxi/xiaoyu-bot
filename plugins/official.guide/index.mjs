import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = path.dirname(fileURLToPath(import.meta.url))
const CARD_ROOT = path.join(ROOT, 'assets', 'cards')
const MANIFEST = JSON.parse(fs.readFileSync(path.join(CARD_ROOT, 'manifest.json'), 'utf8'))

const GAME_NAMES = new Map([
  ['原神', 'gs'], ['genshin', 'gs'], ['ys', 'gs'],
  ['崩铁', 'sr'], ['星铁', 'sr'], ['星穹铁道', 'sr'], ['崩坏：星穹铁道', 'sr'], ['崩坏星穹铁道', 'sr'], ['sr', 'sr'],
  ['绝区零', 'zzz'], ['zzz', 'zzz'],
])
const GAME_COMMAND = { gs: '原神攻略', sr: '崩铁攻略', zzz: '绝区零攻略' }
const GAME_LABEL = { gs: '原神', sr: '崩铁', zzz: '绝区零' }

const clean = (value) => String(value ?? '').trim().replace(/\s+/g, ' ')
const cards = MANIFEST.cards.map((card) => ({
  ...card,
  nameLower: card.name.toLowerCase(),
  titleLower: (card.title || '').toLowerCase(),
  aliasesLower: new Set((card.aliases || []).map((a) => String(a).toLowerCase())),
}))

function uniq (list) {
  return [...new Map(list.map((card) => [card.file, card])).values()]
}

function lookup (query, forcedGame) {
  const q = query.toLowerCase()
  if (!q) return []
  const pool = forcedGame ? cards.filter((card) => card.game === forcedGame) : cards
  const byName = pool.filter((card) => card.nameLower === q || card.titleLower === q)
  if (byName.length) return uniq(byName)
  const byAlias = pool.filter((card) => card.aliasesLower.has(q))
  if (byAlias.length) return uniq(byAlias)
  // “开拓者”“旅行者”这类统称可以列出同名前缀的多个形态
  if (q.length >= 2) {
    const byPrefix = pool.filter((card) => card.nameLower.startsWith(q))
    if (byPrefix.length) return uniq(byPrefix)
  }
  return []
}

function parseQuery (args, forcedGame) {
  const raw = clean(args)
  if (!raw) return { game: forcedGame, query: '' }
  const parts = raw.split(' ')
  let game = forcedGame
  for (let i = 0; i < parts.length; i += 1) {
    const found = GAME_NAMES.get(parts[i].toLowerCase())
    if (found) {
      game = found
      parts.splice(i, 1)
      break
    }
  }
  return { game, query: parts.join(' ') }
}

function usage (game) {
  if (game) return `用法：~${GAME_COMMAND[game]} 角色名（比如 ~${GAME_COMMAND[game]} 女皇）`
  return [
    '用法：~攻略 女皇',
    '也可以带游戏名：~攻略 原神 女皇',
    '或者用单独指令：~原神攻略 女皇 / ~崩铁攻略 艾莲 / ~绝区零攻略 艾莲',
  ].join('\n')
}

function ambiguousText (query, matches) {
  const unique = uniq(matches)
  const games = new Set(unique.map((card) => card.game))
  const head = games.size > 1
    ? `「${query}」在多个游戏里都有攻略卡哦～`
    : `「${query}」有好几个形态/角色哦～`
  const lines = unique.map((card) => `· ${card.gameLabel}·${card.name}：~${GAME_COMMAND[card.game]} ${card.name}`)
  return [head, ...lines].join('\n')
}

function handle (ctx, message, forcedGame, args) {
  const { game, query } = parseQuery(args, forcedGame)
  if (!query) return usage(game)
  const matches = lookup(query, game)
  if (!matches.length) {
    return `还没有找到「${query}」的攻略卡～\n可以试试 ~攻略 原神 女皇，或者来仓库提 Issue 说说想看谁。`
  }
  if (matches.length > 1) return ambiguousText(query, matches)
  const card = matches[0]
  const fullPath = path.resolve(CARD_ROOT, card.file)
  if (!fullPath.startsWith(path.resolve(CARD_ROOT) + path.sep)) {
    ctx.logger.warn('攻略卡路径不合法:', card.file)
    return '这张攻略卡暂时找不到，过一会儿再试试吧～'
  }
  try {
    const buffer = fs.readFileSync(fullPath)
    return {
      text: `${card.gameLabel}「${card.name}」的攻略来啦～`,
      image: {
        filename: `${card.gameLabel}-${card.name}-攻略卡.webp`,
        buffer,
        contentType: 'image/webp',
      },
    }
  } catch (err) {
    ctx.logger.warn('攻略卡读取失败:', err?.message || err)
    return '这张攻略卡暂时找不到，过一会儿再试试吧～'
  }
}

function register (ctx, name, forcedGame, description, aliases = []) {
  ctx.command(name, {
    aliases,
    description,
    usage: forcedGame ? `~${name} 角色名` : '~攻略 角色名 / ~攻略 原神 角色名',
    async handler (message, args) {
      return handle(ctx, message, forcedGame, args)
    },
  })
}

export default {
  async setup (ctx) {
    register(ctx, '攻略', null, '查看角色攻略卡（原神 / 崩铁 / 绝区零）', ['角色攻略'])
    register(ctx, '原神攻略', 'gs', '查看原神角色攻略卡', ['ys攻略'])
    register(ctx, '崩铁攻略', 'sr', '查看崩坏：星穹铁道角色攻略卡', ['星铁攻略', '星穹铁道攻略'])
    register(ctx, '绝区零攻略', 'zzz', '查看绝区零角色攻略卡', ['zzz攻略'])
  },
}
