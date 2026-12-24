import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = path.dirname(fileURLToPath(import.meta.url))
const ASSETS = path.join(ROOT, 'assets')

const CATALOGS = {
  weapon: {
    dir: 'gs-weapons',
    title: '原神武器',
    noun: '武器',
    usage: '用法：~武器 雾切，或者直接发 ~雾切 / ~天空弓',
    notFound: (q) => `没有找到叫「${q}」的原神武器～试试完整名字或外号，比如 ~雾切、~天空弓。`,
    missing: '这张武器图鉴卡暂时找不到，过一会儿再试试吧～',
  },
  artifact: {
    dir: 'gs-artifacts',
    title: '原神圣遗物',
    noun: '圣遗物',
    usage: '用法：~圣遗物 绝缘，或者直接发 ~绝缘 / ~翠绿之影',
    notFound: (q) => `没有找到叫「${q}」的原神圣遗物套装～试试完整名字或简称，比如 ~绝缘、~翠绿之影。`,
    missing: '这张圣遗物图鉴卡暂时找不到，过一会儿再试试吧～',
  },
  food: {
    dir: 'gs-foods',
    title: '原神料理',
    noun: '料理',
    usage: '用法：~料理 仙跳墙，或者直接发 ~仙跳墙 / ~蒙德往事（可加 美味的/普通的/奇怪的 前缀）',
    notFound: (q) => `没有找到叫「${q}」的原神料理～试试完整名字，比如 ~仙跳墙、~蒙德往事，也可以加 美味的/普通的/奇怪的 前缀。`,
    missing: '这张料理图鉴卡暂时找不到，过一会儿再试试吧～',
  },
}

function loadManifest (catalog) {
  try {
    return JSON.parse(fs.readFileSync(path.join(ASSETS, catalog.dir, 'manifest.json'), 'utf8'))
  } catch (err) {
    return { cards: [] }
  }
}

for (const [key, catalog] of Object.entries(CATALOGS)) {
  catalog.key = key
  catalog.root = path.resolve(ASSETS, catalog.dir)
  catalog.cards = loadManifest(catalog).cards || []
}

// 这两个外号同时是角色别称，自用逻辑里角色优先；只允许通过 ~武器 猎人 显式查询。
const DIRECT_BLOCKLIST = new Set(['猎人', '嘟嘟可'])
// 「少女」「长夜」同时是原神/崩铁角色别称，自用直出里角色面板优先；显式 ~圣遗物 少女 仍可查。
const ARTIFACT_DIRECT_BLOCKLIST = new Set(['少女', '长夜'])

const clean = (value) => String(value ?? '').trim().replace(/\s+/g, ' ')
const normalize = (value) => clean(value).toLowerCase()

const weaponLookup = new Map() // 全部别名，可显式查询与重名提示
const weaponDirect = new Map() // 直出：长度 ≥2 且不与角色别称冲突
const artifactLookup = new Map() // 全部别名，可显式查询
const artifactDirect = new Map() // 直出：排除与角色别称冲突的简称
const foodDirect = new Map()

function putList (map, key, card) {
  const list = map.get(key) || []
  if (!list.some((item) => item.id === card.id && item.file === card.file)) list.push(card)
  map.set(key, list)
}

function putFirst (map, key, card) {
  if (!map.has(key)) map.set(key, card)
}

for (const card of CATALOGS.weapon.cards) {
  const keys = new Set([card.name, ...(card.aliases || [])].map(normalize).filter(Boolean))
  for (const key of keys) {
    putList(weaponLookup, key, card)
    if (key.length >= 2 && !DIRECT_BLOCKLIST.has(key)) putList(weaponDirect, key, card)
  }
}

for (const card of CATALOGS.artifact.cards) {
  const keys = new Set([card.name, ...(card.aliases || [])].map(normalize).filter(Boolean))
  for (const key of keys) {
    if (key.length >= 2) {
      putFirst(artifactLookup, key, card)
      if (!ARTIFACT_DIRECT_BLOCKLIST.has(key)) putFirst(artifactDirect, key, card)
    }
  }
}

for (const card of CATALOGS.food.cards) {
  const keys = new Set([card.name, ...(card.aliases || [])].map(normalize).filter(Boolean))
  for (const key of keys) {
    if (key.length >= 2) putFirst(foodDirect, key, card)
  }
}

function findWeapons (query) {
  return weaponLookup.get(normalize(query)) || []
}

function bodyAfterPrefix (text) {
  const matched = /^\s*[~～/！!]\s*([\s\S]+?)\s*$/.exec(String(text ?? ''))
  return matched ? matched[1] : null
}

function resolveDirect (text) {
  const body = bodyAfterPrefix(text)
  if (!body) return null
  const key = normalize(body)
  const artifact = artifactDirect.get(key)
  if (artifact) return { catalog: CATALOGS.artifact, cards: [artifact], body }
  const weapons = weaponDirect.get(key)
  if (weapons?.length) return { catalog: CATALOGS.weapon, cards: weapons, body }
  const food = foodDirect.get(key)
  if (food) return { catalog: CATALOGS.food, cards: [food], body }
  return null
}

function ambiguousWeaponText (query, cards) {
  const names = cards.map((card) => card.name)
  return `有 ${names.length} 把武器都叫「${clean(query)}」：${names.slice(0, 6).join('、')}，说完整点嘛～`
}

function imageResult (ctx, card, query, catalog) {
  const cards = catalog.cards
  const current = cards.find((item) => item.file === card.file) || card
  const fullPath = path.resolve(catalog.root, current.file)
  if (!fullPath.startsWith(catalog.root + path.sep) || !fs.existsSync(fullPath)) {
    ctx.logger.warn(`${catalog.title}图鉴卡路径不合法:`, current.file)
    return catalog.missing
  }
  try {
    const buffer = fs.readFileSync(fullPath)
    return {
      text: `${catalog.title}「${current.name}」来啦～`,
      image: {
        filename: `${catalog.title}-${String(current.name).replace(/[\\/:*?"<>|]/g, '_')}.webp`,
        buffer,
        contentType: 'image/webp',
      },
    }
  } catch (err) {
    ctx.logger.warn(`${catalog.title}图鉴卡读取失败:`, err?.message || err)
    return catalog.missing
  }
}

function explicitResult (ctx, catalog, query, finder) {
  const q = clean(query)
  if (!q) return catalog.usage
  const cards = finder(q)
  if (!cards.length) return catalog.notFound(q)
  if (catalog.key === 'weapon' && cards.length > 1) return ambiguousWeaponText(q, cards)
  return imageResult(ctx, cards[0], q, catalog)
}

function artifactFor (query) {
  const card = artifactLookup.get(normalize(query))
  return card ? [card] : []
}

function foodFor (query) {
  const card = foodDirect.get(normalize(query))
  return card ? [card] : []
}

async function sendResult (ctx, message, result) {
  if (typeof result === 'string') {
    if (result.trim()) await ctx.reply(message, result)
    return
  }
  if (result?.text) await ctx.reply(message, result.text)
  if (result?.image) await ctx.sendImage(message, result.image)
}

function register (ctx, name, aliases, description, usage, catalog, finder) {
  ctx.command(name, {
    aliases,
    description,
    usage,
    async handler (message, args) {
      return explicitResult(ctx, catalog, args, finder)
    },
  })
}

export default {
  async setup (ctx) {
    // 自用直出写法：~雾切、~绝缘、~仙跳墙、~普通仙跳墙 等。
    // 自用解析顺序是 圣遗物 → 武器 → 料理；角色/攻略指令在宿主侧优先，两个武器外号撞角色别称不做直出。
    ctx.on('message', async (message) => {
      const direct = resolveDirect(message?.text)
      if (!direct) return
      if (direct.catalog.key === 'weapon' && direct.cards.length > 1) {
        await ctx.reply(message, ambiguousWeaponText(direct.body, direct.cards))
        return
      }
      await sendResult(ctx, message, imageResult(ctx, direct.cards[0], direct.body, direct.catalog))
    })

    register(ctx, '武器', ['武器图鉴'], '查看原神武器图鉴卡（支持名称/外号直出）', '~武器 雾切', CATALOGS.weapon, findWeapons)
    register(ctx, '原神武器', ['原神武器图鉴'], '查看原神武器图鉴卡', '~原神武器 雾切', CATALOGS.weapon, findWeapons)
    register(ctx, '圣遗物', ['圣遗物图鉴', '套装', '套装图鉴'], '查看原神圣遗物套装图鉴卡（支持名称/简称直出）', '~圣遗物 绝缘', CATALOGS.artifact, artifactFor)
    register(ctx, '原神圣遗物', ['原神圣遗物图鉴', '原神套装', '原神套装图鉴'], '查看原神圣遗物套装图鉴卡', '~原神圣遗物 绝缘', CATALOGS.artifact, artifactFor)
    register(ctx, '料理', ['料理图鉴'], '查看原神料理图鉴卡（支持名称与 美味的/普通的/奇怪的 前缀）', '~料理 仙跳墙', CATALOGS.food, foodFor)
    register(ctx, '原神料理', ['原神料理图鉴'], '查看原神料理图鉴卡', '~原神料理 仙跳墙', CATALOGS.food, foodFor)
  },
}
