import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { pluginAssetRoot } from '../../../src/asset-roots.mjs'

const ROOT = path.dirname(fileURLToPath(import.meta.url))
const CARD_ROOT = pluginAssetRoot('official.guide', path.join(ROOT, '..', 'assets', 'guide', 'cards'))
const PACK_LABELS = { gs: '原神', sr: '崩坏：星穹铁道', zzz: '绝区零' }

function loadCards () {
  try {
    const manifest = JSON.parse(fs.readFileSync(path.join(CARD_ROOT, 'manifest.json'), 'utf8'))
    return Array.isArray(manifest?.cards) ? manifest.cards : []
  } catch {
    return []
  }
}

function missingPackNotice (game) {
  const label = PACK_LABELS[game] || ''
  const which = label ? `「${label}」的` : '游戏'
  return `${which}素材包还没下载～可以在控制台「插件」页的对应游戏分类里下载，或者主人私聊发 ~下载 ${label || '游戏名'}，装好后再查攻略～`
}

const GAME_NAMES = new Map([
  ['原神', 'gs'], ['genshin', 'gs'], ['ys', 'gs'],
  ['崩铁', 'sr'], ['星铁', 'sr'], ['星穹铁道', 'sr'], ['崩坏：星穹铁道', 'sr'], ['崩坏星穹铁道', 'sr'], ['sr', 'sr'],
  ['绝区零', 'zzz'], ['zzz', 'zzz'],
])
const GAME_COMMAND = { gs: '原神攻略', sr: '崩铁攻略', zzz: '绝区零攻略' }
const GAME_LABEL = { gs: '原神', sr: '崩铁', zzz: '绝区零' }
const GAME_EXAMPLE = { gs: '女皇', sr: '艾莲', zzz: '艾莲' }
const LEGACY_COMMANDS = new Set([
  '攻略', '角色攻略', '原神攻略', 'ys攻略', '崩铁攻略', '星铁攻略',
  '星穹铁道攻略', '绝区零攻略', 'zzz攻略',
])
const SUFFIX_GAME_NAMES = ['崩坏：星穹铁道', '崩坏星穹铁道', '星穹铁道', '原神', '崩铁', '星铁', '绝区零']
const SUFFIX_GAME_RE = new RegExp(`^(${SUFFIX_GAME_NAMES.join('|')})\\s*([\\s\\S]+)$`)

const clean = (value) => String(value ?? '').trim().replace(/\s+/g, ' ')
const cards = loadCards().map((card) => ({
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
  if (game) return `用法：~${GAME_LABEL[game]}角色名攻略（比如 ~${GAME_LABEL[game]}${GAME_EXAMPLE[game]}攻略）`
  return [
    '用法：~角色名攻略，或者 ~原神角色名攻略',
    '三个游戏都能用：~原神女皇攻略 / ~崩铁艾莲攻略 / ~绝区零艾莲攻略',
    '重名时会列出可选游戏，比如 ~艾莲攻略',
  ].join('\n')
}

function ambiguousText (query, matches) {
  const unique = uniq(matches)
  const games = new Set(unique.map((card) => card.game))
  const head = games.size > 1
    ? `「${query}」在多个游戏里都有攻略卡哦～`
    : `「${query}」有好几个形态/角色哦～`
  const lines = unique.map((card) => `· ${card.gameLabel}·${card.name}：~${card.gameLabel}${card.name}攻略`)
  return [head, ...lines].join('\n')
}

function bodyAfterPrefix (text) {
  const trimmed = clean(text)
  const prefix = ['~', '～', '/', '！', '!'].find((p) => trimmed.startsWith(p))
  if (!prefix) return null
  return trimmed.slice(prefix.length).trim()
}

function parseSuffix (text) {
  const body = bodyAfterPrefix(text)
  if (!body) return null
  const first = body.match(/^(\S+)/)?.[1]?.toLowerCase()
  if (first && LEGACY_COMMANDS.has(first)) return null
  const match = /^([\s\S]+?)\s*(?:攻略|指南)\s*$/.exec(body)
  if (!match) return null
  let query = match[1].trim()
  let game = null
  const compact = SUFFIX_GAME_RE.exec(query)
  if (compact) {
    game = GAME_NAMES.get(compact[1].toLowerCase())
    query = compact[2].trim()
  } else {
    const parts = query.split(' ')
    const found = GAME_NAMES.get(parts[0].toLowerCase())
    if (found) {
      game = found
      parts.shift()
      query = parts.join(' ').trim()
    }
  }
  return { game, query }
}

function handle (ctx, message, forcedGame, args) {
  const { game, query } = parseQuery(args, forcedGame)
  if (!query) return usage(game)
  if (!cards.length) return missingPackNotice(game)
  if (game && !cards.some((card) => card.game === game)) return missingPackNotice(game)
  const matches = lookup(query, game)
  if (!matches.length) {
    return `还没有找到「${query}」的攻略卡～\n可以试试 ~原神女皇攻略，或者来仓库提 Issue 说说想看谁。`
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
    usage: forcedGame ? `~${GAME_LABEL[forcedGame]}角色名攻略` : '~角色名攻略 / ~原神角色名攻略',
    async handler (message, args) {
      return handle(ctx, message, forcedGame, args)
    },
  })
}

export default {
  async setup (ctx) {
    // 新写法：~角色名攻略 / ~原神角色名攻略（支持全部三个游戏）
    ctx.on('message', async (message) => {
      const parsed = parseSuffix(message?.text)
      if (!parsed) return
      const result = handle(ctx, message, parsed.game, parsed.query)
      if (typeof result === 'string') {
        if (result.trim()) await ctx.reply(message, result)
        return
      }
      if (result && typeof result.text === 'string' && result.text.trim()) {
        await ctx.reply(message, result.text)
      }
      if (result?.image) await ctx.sendImage(message, result.image)
    })
    // 旧写法兼容：~攻略 角色名 / ~原神攻略 角色名
    register(ctx, '攻略', null, '查看角色攻略卡（推荐新写法 ~角色名攻略）', ['角色攻略'])
    register(ctx, '原神攻略', 'gs', '查看原神角色攻略卡（推荐新写法 ~原神角色名攻略）', ['ys攻略'])
    register(ctx, '崩铁攻略', 'sr', '查看崩坏：星穹铁道角色攻略卡（推荐新写法 ~崩铁角色名攻略）', ['星铁攻略', '星穹铁道攻略'])
    register(ctx, '绝区零攻略', 'zzz', '查看绝区零角色攻略卡（推荐新写法 ~绝区零角色名攻略）', ['zzz攻略'])
  },
}
