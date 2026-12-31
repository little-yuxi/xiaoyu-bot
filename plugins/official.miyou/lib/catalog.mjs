import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { pluginAssetRoot } from '../../../src/asset-roots.mjs'

const ROOT = path.dirname(fileURLToPath(import.meta.url))
const ASSETS = pluginAssetRoot('official.catalog', path.join(ROOT, '..', 'assets', 'catalog'))

const PACK_LABELS = { gs: '原神', sr: '崩坏：星穹铁道', xbgd: '星布谷地' }

function missingPackNotice (game) {
  const label = PACK_LABELS[game] || game
  return `「${label}」的游戏素材包还没下载～可以在控制台「插件」页的对应游戏分类里下载，或者主人私聊发 ~下载 ${label}，装好后再查图鉴。`
}

const CATALOGS = {
  weapon: {
    dir: 'gs-weapons',
    title: '原神武器',
    noun: '武器',
    measure: '把',
    usage: '用法：~武器 雾切，或者直接发 ~雾切 / ~天空弓',
    notFound: (q) => `没有找到叫「${q}」的原神武器～试试完整名字或外号，比如 ~雾切、~天空弓。`,
    missing: '这张武器图鉴卡暂时找不到，过一会儿再试试吧～',
  },
  artifact: {
    dir: 'gs-artifacts',
    title: '原神圣遗物',
    noun: '圣遗物',
    measure: '套',
    usage: '用法：~圣遗物 绝缘，或者直接发 ~绝缘 / ~翠绿之影',
    notFound: (q) => `没有找到叫「${q}」的原神圣遗物套装～试试完整名字或简称，比如 ~绝缘、~翠绿之影。`,
    missing: '这张圣遗物图鉴卡暂时找不到，过一会儿再试试吧～',
  },
  food: {
    dir: 'gs-foods',
    title: '原神料理',
    noun: '料理',
    measure: '份',
    usage: '用法：~料理 仙跳墙，或者直接发 ~仙跳墙 / ~蒙德往事（可加 美味的/普通的/奇怪的 前缀）',
    notFound: (q) => `没有找到叫「${q}」的原神料理～试试完整名字，比如 ~仙跳墙、~蒙德往事，也可以加 美味的/普通的/奇怪的 前缀。`,
    missing: '这张料理图鉴卡暂时找不到，过一会儿再试试吧～',
  },
  gsMonster: {
    dir: 'gs-monsters',
    title: '原神怪物',
    noun: '怪物',
    measure: '个',
    usage: '用法：~怪物 若陀龙王，或者直接发 ~若陀龙王 / ~火深渊法师',
    notFound: (q) => `没有找到叫「${q}」的原神怪物～试试完整名字，比如 ~若陀龙王、~火深渊法师。`,
    missing: '这张怪物图鉴卡暂时找不到，过一会儿再试试吧～',
  },
  srWeapon: {
    dir: 'sr-weapons',
    title: '崩铁光锥',
    noun: '光锥',
    measure: '个',
    usage: '用法：~光锥 星海巡航，或者直接发 ~星海巡航 / ~星神',
    notFound: (q) => `没有找到叫「${q}」的崩铁光锥～试试完整名字或外号，比如 ~星海巡航、~星神。`,
    missing: '这张光锥图鉴卡暂时找不到，过一会儿再试试吧～',
  },
  srArtifact: {
    dir: 'sr-artifacts',
    title: '崩铁遗器',
    noun: '遗器',
    measure: '套',
    usage: '用法：~遗器 过客，或者直接发 ~过客 / ~风套',
    notFound: (q) => `没有找到叫「${q}」的崩铁遗器套装～试试完整名字或简称，比如 ~过客、~风套。`,
    missing: '这张遗器图鉴卡暂时找不到，过一会儿再试试吧～',
  },
  srMonster: {
    dir: 'sr-monsters',
    title: '崩铁怪物',
    noun: '怪物',
    measure: '个',
    usage: '用法：~崩铁怪物 银鬃近卫，或者直接发 ~银鬃近卫 / ~可可利亚',
    notFound: (q) => `没有找到叫「${q}」的崩铁怪物～试试完整名字，比如 ~银鬃近卫、~可可利亚。`,
    missing: '这张怪物图鉴卡暂时找不到，过一会儿再试试吧～',
  },
  xbgdPlant: {
    dir: 'xbgd-plants',
    title: '星布谷地植物',
    noun: '植物',
    measure: '株',
    usage: '用法：~植物 胡萝卜，或 ~星布谷地 胡萝卜',
    notFound: (q) => `没有找到叫「${q}」的星布谷地植物～试试完整名字，比如 ~植物 胡萝卜、~星布谷地 胡萝卜。`,
    missing: '这张星布谷地植物图鉴卡暂时找不到，过一会儿再试试吧～',
  },
  xbgdCreature: {
    dir: 'xbgd-creatures',
    title: '星布谷地生物',
    noun: '生物',
    measure: '只',
    usage: '用法：~生物 一眉道人鱼，或 ~星布谷地 一眉道人鱼',
    notFound: (q) => `没有找到叫「${q}」的星布谷地生物～试试完整名字，比如 ~生物 一眉道人鱼、~星布谷地 一眉道人鱼。`,
    missing: '这张星布谷地生物图鉴卡暂时找不到，过一会儿再试试吧～',
  },
  xbgdDish: {
    dir: 'xbgd-dishes',
    title: '星布谷地菜肴',
    noun: '菜肴',
    measure: '道',
    usage: '用法：~菜肴 三色果米糕，或 ~星布谷地 三色果米糕',
    notFound: (q) => `没有找到叫「${q}」的星布谷地菜肴～试试完整名字，比如 ~菜肴 三色果米糕、~星布谷地 三色果米糕。`,
    missing: '这张星布谷地菜肴图鉴卡暂时找不到，过一会儿再试试吧～',
  },
  xbgdFurniture: {
    dir: 'xbgd-furniture',
    title: '星布谷地家具',
    noun: '家具',
    measure: '件',
    usage: '用法：~家具 博古通今椅，或 ~星布谷地 博古通今椅',
    notFound: (q) => `没有找到叫「${q}」的星布谷地家具～试试完整名字，比如 ~家具 博古通今椅、~星布谷地 博古通今椅。`,
    missing: '这张星布谷地家具图鉴卡暂时找不到，过一会儿再试试吧～',
  },
  xbgdOutfit: {
    dir: 'xbgd-outfits',
    title: '星布谷地服饰',
    noun: '服饰',
    measure: '件',
    usage: '用法：~服饰 一叶龟背竹伞，或 ~星布谷地 一叶龟背竹伞',
    notFound: (q) => `没有找到叫「${q}」的星布谷地服饰～试试完整名字，比如 ~服饰 一叶龟背竹伞、~星布谷地 一叶龟背竹伞。`,
    missing: '这张星布谷地服饰图鉴卡暂时找不到，过一会儿再试试吧～',
  },
  xbgdFriend: {
    dir: 'xbgd-friends',
    title: '星布谷地友邻',
    noun: '友邻',
    measure: '位',
    usage: '用法：~友邻 云果，或 ~星布谷地 云果',
    notFound: (q) => `没有找到叫「${q}」的星布谷地友邻～试试完整名字，比如 ~友邻 云果、~星布谷地 云果。`,
    missing: '这张星布谷地友邻图鉴卡暂时找不到，过一会儿再试试吧～',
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
  catalog.game = catalog.dir.split('-')[0]
  catalog.root = path.resolve(ASSETS, catalog.dir)
  catalog.cards = loadManifest(catalog).cards || []
}

// 同时是角色别称的直出简称：自用逻辑里角色优先，直出不触发；显式图鉴命令仍可查。
const DIRECT_BLOCKLIST = new Set([
  '猎人', '嘟嘟可', // 原神武器
  '少女', '长夜', // 原神圣遗物
  '点赞', '鼹鼠党', // 崩铁光锥
  '塔利亚', '零号', '救世主', // 崩铁遗器（「少女」已在上面）
  '柴犬', // 原神怪物，同时是角色「五郎」的别称
  '史瓦罗', '布洛妮娅', '杰帕德', '流浪者', '银枝', // 崩铁怪物，同时是角色名/别称
])

const clean = (value) => String(value ?? '').trim().replace(/\s+/g, ' ')
const normalize = (value) => clean(value).toLowerCase()

const weaponLookup = new Map() // 全部别名，可显式查询与重名提示
const weaponDirect = new Map() // 直出：长度 ≥2 且不与角色别称冲突
const artifactLookup = new Map() // 全部别名，可显式查询
const artifactDirect = new Map() // 直出：按自用顺序原神圣遗物优先，保留首次遇到
const foodDirect = new Map()
const gsMonsterLookup = new Map()
const gsMonsterDirect = new Map()
const srWeaponLookup = new Map()
const srWeaponDirect = new Map()
const srArtifactLookup = new Map()
const srArtifactDirect = new Map()
const srMonsterLookup = new Map()
const srMonsterDirect = new Map()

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
    if (key.length < 2) continue
    putList(artifactLookup, key, card)
    if (!DIRECT_BLOCKLIST.has(key)) putFirst(artifactDirect, key, card)
  }
}

for (const card of CATALOGS.food.cards) {
  const keys = new Set([card.name, ...(card.aliases || [])].map(normalize).filter(Boolean))
  for (const key of keys) {
    if (key.length >= 2) putFirst(foodDirect, key, card)
  }
}

for (const card of CATALOGS.gsMonster.cards) {
  const keys = new Set([card.name, ...(card.aliases || [])].map(normalize).filter(Boolean))
  for (const key of keys) {
    putList(gsMonsterLookup, key, card)
    if (key.length >= 2 && !DIRECT_BLOCKLIST.has(key)) putList(gsMonsterDirect, key, card)
  }
}

for (const card of CATALOGS.srWeapon.cards) {
  const keys = new Set([card.name, ...(card.aliases || [])].map(normalize).filter(Boolean))
  for (const key of keys) {
    putList(srWeaponLookup, key, card)
    if (key.length >= 2 && !DIRECT_BLOCKLIST.has(key)) putList(srWeaponDirect, key, card)
  }
}

for (const card of CATALOGS.srArtifact.cards) {
  const keys = new Set([card.name, ...(card.aliases || [])].map(normalize).filter(Boolean))
  for (const key of keys) {
    if (key.length < 2) continue
    putList(srArtifactLookup, key, card)
    if (!DIRECT_BLOCKLIST.has(key)) putList(srArtifactDirect, key, card)
  }
}

for (const card of CATALOGS.srMonster.cards) {
  const keys = new Set([card.name, ...(card.aliases || [])].map(normalize).filter(Boolean))
  for (const key of keys) {
    putList(srMonsterLookup, key, card)
    if (key.length >= 2 && !DIRECT_BLOCKLIST.has(key)) putList(srMonsterDirect, key, card)
  }
}

const asArray = (map, key) => map.get(normalize(key)) || []

const normalizeXbgd = (value) => String(value ?? '').replace(/\s+/g, '').replace(/[“”"'‘’「」]/g, '').toLowerCase()
const XBGD_LABELS = {
  xbgdPlant: '植物', xbgdCreature: '生物', xbgdDish: '菜肴',
  xbgdFurniture: '家具', xbgdOutfit: '服饰', xbgdFriend: '友邻',
}
const xbgdLookup = new Map()
for (const catalogKey of Object.keys(XBGD_LABELS)) {
  const catalog = CATALOGS[catalogKey]
  for (const card of catalog.cards) {
    const keys = new Set([card.name, ...(card.aliases || [])].map(normalizeXbgd).filter(Boolean))
    for (const key of keys) {
      const list = xbgdLookup.get(key) || []
      if (!list.some((hit) => hit.catalogKey === catalogKey && hit.card.id === card.id && hit.card.file === card.file)) {
        list.push({ catalogKey, card })
      }
      xbgdLookup.set(key, list)
    }
  }
}

function findXbgdIn (catalogKey, query) {
  return (xbgdLookup.get(normalizeXbgd(query)) || [])
    .filter((hit) => hit.catalogKey === catalogKey)
    .map((hit) => hit.card)
}

function xbgdAnyResult (ctx, query) {
  const q = clean(query)
  if (!q) return '用法：~星布谷地 名称（自动匹配植物/生物/菜肴/家具/服饰/友邻），也可以 ~植物 名称、~生物 名称 等'
  if (!Object.keys(XBGD_LABELS).some((key) => CATALOGS[key].cards.length)) return missingPackNotice('xbgd')
  const prefix = /^(\S+)(?:\s+([\s\S]+))?$/.exec(q)
  const categoryAliases = {
    植物: 'xbgdPlant', 植物图鉴: 'xbgdPlant',
    生物: 'xbgdCreature', 生物图鉴: 'xbgdCreature',
    菜肴: 'xbgdDish', 菜肴图鉴: 'xbgdDish', 食物: 'xbgdDish', 食物图鉴: 'xbgdDish',
    家具: 'xbgdFurniture', 家具图鉴: 'xbgdFurniture',
    服饰: 'xbgdOutfit', 服饰图鉴: 'xbgdOutfit',
    友邻: 'xbgdFriend', 友邻图鉴: 'xbgdFriend',
  }
  const aliasKey = prefix && categoryAliases[prefix[1]]
  if (aliasKey) {
    if (!prefix[2]) return CATALOGS[aliasKey].usage
    return explicitResult(ctx, CATALOGS[aliasKey], prefix[2], (q2) => findXbgdIn(aliasKey, q2))
  }
  const hits = xbgdLookup.get(normalizeXbgd(q)) || []
  if (!hits.length) {
    return `星布谷地图鉴里没找到「${q}」哦，可以按类别找：~植物 名字、~生物 名字、~菜肴 名字、~家具 名字、~服饰 名字、~友邻 名字`
  }
  const catalogKeys = [...new Set(hits.map((hit) => hit.catalogKey))]
  if (catalogKeys.length > 1) {
    const labels = catalogKeys.map((key) => XBGD_LABELS[key]).join('、')
    return `星布谷地里叫「${q}」的有好几个：${labels}，说清楚一点嘛，比如 ~${XBGD_LABELS[catalogKeys[0]]} ${q}`
  }
  if (hits.length > 1) {
    return ambiguousText(q, hits.map((hit) => hit.card), CATALOGS[hits[0].catalogKey])
  }
  return imageResult(ctx, hits[0].card, CATALOGS[hits[0].catalogKey])
}

function findWeapons (query) {
  return asArray(weaponLookup, query)
}

function findArtifacts (query) {
  return asArray(artifactLookup, query)
}

function findFoods (query) {
  const card = foodDirect.get(normalize(query))
  return card ? [card] : []
}

function findGsMonsters (query) {
  return asArray(gsMonsterLookup, query)
}

function findSrWeapons (query) {
  return asArray(srWeaponLookup, query)
}

function findSrArtifacts (query) {
  return asArray(srArtifactLookup, query)
}

function findSrMonsters (query) {
  return asArray(srMonsterLookup, query)
}

function bodyAfterPrefix (text) {
  const matched = /^\s*[~～/！!]\s*([\s\S]+?)\s*$/.exec(String(text ?? ''))
  return matched ? matched[1] : null
}

function resolveDirect (text) {
  const body = bodyAfterPrefix(text)
  if (!body) return null
  const key = normalize(body)
  // 自用解析顺序：原神圣遗物 → 原神武器 → 料理 → 原神怪物 → 崩铁光锥 → 崩铁遗器 → 崩铁怪物。
  const artifact = artifactDirect.get(key)
  if (artifact) return { catalog: CATALOGS.artifact, cards: [artifact], body }
  const weapons = weaponDirect.get(key)
  if (weapons?.length) return { catalog: CATALOGS.weapon, cards: weapons, body }
  const food = foodDirect.get(key)
  if (food) return { catalog: CATALOGS.food, cards: [food], body }
  const gsMonsters = gsMonsterDirect.get(key)
  if (gsMonsters?.length) return { catalog: CATALOGS.gsMonster, cards: gsMonsters, body }
  const srWeapons = srWeaponDirect.get(key)
  if (srWeapons?.length) return { catalog: CATALOGS.srWeapon, cards: srWeapons, body }
  const srArtifacts = srArtifactDirect.get(key)
  if (srArtifacts?.length) return { catalog: CATALOGS.srArtifact, cards: srArtifacts, body }
  const srMonsters = srMonsterDirect.get(key)
  if (srMonsters?.length) return { catalog: CATALOGS.srMonster, cards: srMonsters, body }
  return null
}

function ambiguousText (query, cards, catalog) {
  const names = cards.map((card) => card.name)
  return `有 ${names.length} ${catalog.measure}${catalog.noun}都叫「${clean(query)}」：${names.slice(0, 6).join('、')}，说完整点嘛～`
}

function imageResult (ctx, card, catalog) {
  const current = catalog.cards.find((item) => item.file === card.file) || card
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
  if (!catalog.cards.length) return missingPackNotice(catalog.game)
  const cards = finder(q)
  if (!cards.length) return catalog.notFound(q)
  if (cards.length > 1) return ambiguousText(q, cards, catalog)
  return imageResult(ctx, cards[0], catalog)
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
    // 自用直出写法：~雾切、~绝缘、~仙跳墙、~星海巡航、~过客 等。
    // 顺序：原神圣遗物 → 原神武器 → 料理 → 崩铁光锥 → 崩铁遗器；角色别称冲突的简称不做直出。
    ctx.on('message', async (message) => {
      const direct = resolveDirect(message?.text)
      if (!direct) return
      if (direct.cards.length > 1) {
        await ctx.reply(message, ambiguousText(direct.body, direct.cards, direct.catalog))
        return
      }
      await sendResult(ctx, message, imageResult(ctx, direct.cards[0], direct.catalog))
    })

    register(ctx, '武器', ['武器图鉴'], '查看原神武器图鉴卡（支持名称/外号直出）', '~武器 雾切', CATALOGS.weapon, findWeapons)
    register(ctx, '原神武器', ['原神武器图鉴'], '查看原神武器图鉴卡', '~原神武器 雾切', CATALOGS.weapon, findWeapons)
    register(ctx, '圣遗物', ['圣遗物图鉴', '套装', '套装图鉴'], '查看原神圣遗物套装图鉴卡（支持名称/简称直出）', '~圣遗物 绝缘', CATALOGS.artifact, findArtifacts)
    register(ctx, '原神圣遗物', ['原神圣遗物图鉴', '原神套装', '原神套装图鉴'], '查看原神圣遗物套装图鉴卡', '~原神圣遗物 绝缘', CATALOGS.artifact, findArtifacts)
    register(ctx, '料理', ['料理图鉴'], '查看原神料理图鉴卡（支持名称与 美味的/普通的/奇怪的 前缀）', '~料理 仙跳墙', CATALOGS.food, findFoods)
    register(ctx, '原神料理', ['原神料理图鉴'], '查看原神料理图鉴卡', '~原神料理 仙跳墙', CATALOGS.food, findFoods)
    register(ctx, '光锥', ['光锥图鉴'], '查看崩铁光锥图鉴卡（支持名称/外号直出）', '~光锥 星海巡航', CATALOGS.srWeapon, findSrWeapons)
    register(ctx, '崩铁光锥', ['崩铁光锥图鉴', '星铁光锥', '星铁光锥图鉴', '星穹铁道光锥', '星穹铁道光锥图鉴'], '查看崩铁光锥图鉴卡', '~崩铁光锥 星海巡航', CATALOGS.srWeapon, findSrWeapons)
    register(ctx, '遗器', ['遗器图鉴', '遗器套装', '遗器套装图鉴'], '查看崩铁遗器套装图鉴卡（支持名称/简称直出）', '~遗器 过客', CATALOGS.srArtifact, findSrArtifacts)
    register(ctx, '崩铁遗器', ['崩铁遗器图鉴', '崩铁遗器套装', '崩铁遗器套装图鉴', '星铁遗器', '星铁遗器图鉴', '星铁遗器套装', '星铁遗器套装图鉴', '星穹铁道遗器', '星穹铁道遗器图鉴', '星穹铁道遗器套装', '星穹铁道遗器套装图鉴'], '查看崩铁遗器套装图鉴卡', '~崩铁遗器 过客', CATALOGS.srArtifact, findSrArtifacts)
    register(ctx, '怪物', ['怪物图鉴'], '查看原神怪物图鉴卡（支持名称直出）', '~怪物 若陀龙王', CATALOGS.gsMonster, findGsMonsters)
    register(ctx, '原神怪物', ['原神怪物图鉴'], '查看原神怪物图鉴卡', '~原神怪物 若陀龙王', CATALOGS.gsMonster, findGsMonsters)
    register(ctx, '崩铁怪物', ['崩铁怪物图鉴', '星铁怪物', '星铁怪物图鉴', '星穹铁道怪物', '星穹铁道怪物图鉴'], '查看崩铁怪物图鉴卡（支持名称直出）', '~崩铁怪物 银鬃近卫', CATALOGS.srMonster, findSrMonsters)
    register(ctx, '植物', ['植物图鉴', '星布谷地植物', '星布谷地植物图鉴', '星谷植物', '星谷植物图鉴'], '查看星布谷地植物图鉴卡', CATALOGS.xbgdPlant.usage, CATALOGS.xbgdPlant, (q) => findXbgdIn('xbgdPlant', q))
    register(ctx, '生物', ['生物图鉴', '星布谷地生物', '星布谷地生物图鉴', '星谷生物', '星谷生物图鉴'], '查看星布谷地生物图鉴卡', CATALOGS.xbgdCreature.usage, CATALOGS.xbgdCreature, (q) => findXbgdIn('xbgdCreature', q))
    register(ctx, '菜肴', ['菜肴图鉴', '星布谷地菜肴', '星布谷地菜肴图鉴', '食物', '食物图鉴', '星布谷地食物', '星布谷地食物图鉴', '星谷菜肴', '星谷菜肴图鉴', '星谷食物', '星谷食物图鉴'], '查看星布谷地菜肴图鉴卡', CATALOGS.xbgdDish.usage, CATALOGS.xbgdDish, (q) => findXbgdIn('xbgdDish', q))
    register(ctx, '家具', ['家具图鉴', '星布谷地家具', '星布谷地家具图鉴', '星谷家具', '星谷家具图鉴'], '查看星布谷地家具图鉴卡', CATALOGS.xbgdFurniture.usage, CATALOGS.xbgdFurniture, (q) => findXbgdIn('xbgdFurniture', q))
    register(ctx, '服饰', ['服饰图鉴', '星布谷地服饰', '星布谷地服饰图鉴', '星谷服饰', '星谷服饰图鉴'], '查看星布谷地服饰图鉴卡', CATALOGS.xbgdOutfit.usage, CATALOGS.xbgdOutfit, (q) => findXbgdIn('xbgdOutfit', q))
    register(ctx, '友邻', ['友邻图鉴', '星布谷地友邻', '星布谷地友邻图鉴', '星谷友邻', '星谷友邻图鉴'], '查看星布谷地友邻图鉴卡', CATALOGS.xbgdFriend.usage, CATALOGS.xbgdFriend, (q) => findXbgdIn('xbgdFriend', q))
    ctx.command('星布谷地', {
      aliases: ['星谷', '星布谷地图鉴', '星谷图鉴'],
      description: '查看星布谷地植物/生物/菜肴/家具/服饰/友邻图鉴卡（自动匹配）',
      usage: '~星布谷地 云果',
      async handler (message, args) {
        return xbgdAnyResult(ctx, args)
      },
    })
  },
}
