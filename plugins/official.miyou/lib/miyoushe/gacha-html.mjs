import fs from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { pluginAssetRoot } from '../../../../src/asset-roots.mjs'
import { screenshotHtml } from './html-shot.mjs'
import { esc, fmtInt, imageUri, selectArt, artStyle } from './namecard-html.mjs'

const HERE = path.dirname(fileURLToPath(import.meta.url))
const ASSETS = pluginAssetRoot('official.miyoushe', path.join(HERE, '..', '..', 'assets', 'miyoushe'))

const GAMES = {
  gs: {
    title: '原神抽卡记录',
    badge: '原神抽卡记录',
    main: ['301', '302', '200'],
    mainOrder: ['301', '302', '200'],
    icons: { 301: '✨', 302: '⚔️', 200: '🌟', 100: '🌱', 500: '📜' },
  },
  sr: {
    title: '崩铁抽卡记录',
    badge: '崩铁抽卡记录',
    main: ['11', '12', '1'],
    mainOrder: ['11', '12', '1'],
    icons: { 11: '✨', 12: '🗡️', 1: '🌟', 2: '🌱', 21: '🤝', 22: '🎴' },
  },
  zzz: {
    title: '绝区零抽卡记录',
    badge: '绝区零抽卡记录',
    main: ['2001', '3001', '5001', '1001'],
    mainOrder: ['2001', '3001', '5001', '1001', '12001', '13001'],
    icons: { 2001: '🎯', 3001: '🔧', 5001: '🐰', 1001: '🎲', 12001: '🔁', 13001: '🎐' },
  },
}

function summaryMetrics (game, summary = {}) {
  const total = summary.total ?? 0
  const five = game === 'zzz' ? (summary.sTotal ?? 0) : (summary.fiveTotal ?? 0)
  const avg = summary.avg ?? null
  let rate = '—'
  let sub = '暂无角色池记录'
  let fiveLabel = '出了五星'
  let avgLabel = '平均每金'
  let firstSub = `已读 ${summary.seenPools ?? 0} 个池子`
  if (game === 'zzz') {
    fiveLabel = '出了S信号'
    avgLabel = '平均每S'
    rate = summary.rate === null || summary.rate === undefined ? '—' : `${Number(summary.rate).toFixed(1)}%`
    sub = 'S 数 / 总抽数'
  } else if (game === 'sr') {
    firstSub = '小程序数据'
  } else {
    const wins = Number(summary.wins || 0)
    const losses = Number(summary.losses || 0)
    const den = Number(summary.den ?? wins + losses)
    rate = den ? `${((wins / den) * 100).toFixed(1)}%` : '—'
    sub = den ? `${wins}胜${losses}歪` : '暂无角色池记录'
  }
  const list = [
    { k: '一共抽了', v: fmtInt(total), u: '抽', s: firstSub },
    { k: fiveLabel, v: fmtInt(five), u: '个', s: game === 'zzz' ? 'S 级记录' : '金色小星星' },
    { k: avgLabel, v: avg === null || avg === undefined ? '—' : Number(avg).toFixed(1), u: avg === null || avg === undefined ? '' : '抽', s: '所有池子平均' },
  ]
  if (game !== 'sr') list.push({ k: game === 'zzz' ? 'S 出率' : '小保底不歪', v: rate, u: '', s: sub })
  return list.map(m => `<div class="metric"><div class="k">${esc(m.k)}</div><div class="v">${esc(m.v)}${m.u ? ` <small>${esc(m.u)}</small>` : ''}</div><div class="s">${esc(m.s)}</div></div>`).join('')
}

function fiveOf (game, pool) {
  const gid = String(pool.gid)
  if (game === 'gs') {
    const limited = gid === '301' || gid === '302'
    return (pool.hist || []).map(h => ({
      name: h.name,
      pulls: h.pulls,
      exact: h.exact,
      off: limited && Boolean(h.off),
      up: limited && !h.off,
      asset: `${gid === '302' || String(h.itemType || '').includes('武器') ? 'weap' : 'char'}:${h.name}`,
      icon: '',
    }))
  }
  if (game === 'sr') {
    const limited = ['11', '12', '21', '22'].includes(gid)
    return (pool.records || []).filter(r => r && r.name && (r.pulls !== undefined || r.is_up !== undefined)).map(r => ({
      name: r.name,
      pulls: r.pulls,
      exact: true,
      off: limited && r.is_up === false,
      up: limited && r.is_up === true,
      icon: r.icon_url || '',
    }))
  }
  const hist = Array.isArray(pool.hist) ? pool.hist : []
  if (hist.length) {
    return hist.map(h => ({ name: h.name, pulls: h.pulls, exact: h.exact, off: false, up: false, itemType: h.item_type || '', icon: h.icon_url || '' }))
  }
  return (pool.records || []).filter(r => String(r?.rank_type) === 'S').map(r => ({
    name: r.name, pulls: undefined, exact: true, off: false, up: false, icon: r.icon_url || '',
  }))
}

function poolHtml (game, pool, iconUris, localUris) {
  const meta = GAMES[game]
  const gid = String(pool.gid)
  const name = String(pool.name || gid)
  const icon = meta.icons[gid] || '✨'
  const total = Number(pool.total ?? pool.records?.length ?? 0)
  const items = fiveOf(game, pool)
  const five = game === 'zzz' ? Number(pool.sCount ?? items.length ?? 0) : Number(pool.fiveCount ?? items.length ?? 0)
  const pity = pool.pityDisp ?? pool.pity ?? '—'
  const desc = []
  const isChar = String(pool.gid) === (game === 'gs' ? '301' : game === 'sr' ? '11' : '2001')
  if (game !== 'zzz' && isChar && pool.wins !== undefined && pool.losses !== undefined) {
    const den = Number(pool.wins) + Number(pool.losses)
    if (den) desc.push(`小保底不歪 <b>${((Number(pool.wins) / den) * 100).toFixed(1)}%</b>（${pool.wins}胜${pool.losses}歪）`)
    else desc.push('角色池还没有歪过记录～')
  }
  if (pool.avg !== null && pool.avg !== undefined) desc.push(`${game === 'zzz' ? '平均每个S' : '平均每金'} <b>${Number(pool.avg).toFixed(1)}</b> 抽`)
  if (pool.complete === false && game !== 'sr') desc.push('记录还没翻完，统计可能不全～')
  const tiles = [`<div class="tile pity"><div class="ava">🐟</div><div class="tn">当前垫抽</div><div class="tp">已垫 ${esc(pity)} 抽</div></div>`]
  for (const it of items) {
    const uri = it.icon ? (iconUris.get(it.icon) || '') : (it.asset ? (localUris.get(it.asset) || '') : '')
    const zzzEmoji = game === 'zzz' ? ({ 代理人: '👤', 音擎: '⚙️', 邦布: '🐰' }[it.itemType] || String(it.name || '金').slice(0, 1)) : String(it.name || '金').slice(0, 1)
    const inner = uri ? `<img src="${uri}" alt="">` : `<span${game === 'zzz' ? ' style="font-size:19px"' : ''}>${esc(zzzEmoji)}</span>`
    const badge = game === 'zzz' ? 'S' : (it.off ? '歪' : (it.up ? 'UP' : ''))
    const badgeCls = game !== 'zzz' && it.off ? 'offbadge' : 'upbadge'
    const pull = it.pulls === undefined || it.pulls === null ? '' : `${it.pulls}${it.exact === false ? '+' : ''}`
    tiles.push(`<div class="tile${it.off ? ' off' : ''}${it.up && game !== 'zzz' ? ' up' : ''}">${badge ? `<div class="${badgeCls}">${badge}</div>` : ''}<div class="ava"><div class="ava-in">${inner}</div></div><div class="tn">${esc(it.name || '未知')}</div>${pull !== '' ? `<div class="tp">${esc(pull)} 抽</div>` : ''}</div>`)
  }
  const fiveWord = game === 'zzz' ? '个S' : '金'
  return `<div class="pool-card"><div class="phead"><span class="pbadge g${esc(gid)}">${icon} ${esc(name)}</span><div class="pmeta">共 <b>${fmtInt(total)}</b> 抽 · <b>${fmtInt(five)}</b> ${fiveWord} · 已垫 <b>${esc(pity)}</b> 抽</div></div>${desc.length ? `<div class="pdesc">${desc.join(' · ')}</div>` : ''}${total || items.length ? `<div class="tiles">${tiles.join('')}</div>` : '<div class="empty"><div class="big">🐟 还没抽过这个池子</div>等小鱼来翻的时候，这里还会空空的～</div>'}${items.length === 0 && total > 0 ? `<div class="empty">${game === 'zzz' ? '还没见到 S 级信号，小鱼继续帮你攒运气～' : '还没出过金光，小鱼继续帮你攒运气～'}</div>` : ''}</div>`
}

export async function renderGachaHtml (data, options = {}) {
  const kind = String(data.kind || '')
  const game = options.game || data.game || (kind.startsWith('zzz-') ? 'zzz' : kind.startsWith('sr-') ? 'sr' : 'gs')
  const meta = GAMES[game]
  if (!meta) throw new Error('未知抽卡记录类型')
  const isOverview = Array.isArray(data.pools)
  const pools = isOverview ? data.pools : [data.pool].filter(Boolean)
  const iconUrls = [...new Set(pools.flatMap(p => fiveOf(game, p).map(x => x.icon).filter(Boolean)))]
  const iconUris = new Map()
  await Promise.all(iconUrls.map(async u => { const uri = await imageUri(u); if (uri) iconUris.set(u, uri) }))
  const localKeys = [...new Set(pools.flatMap(p => fiveOf(game, p).map(x => x.asset).filter(Boolean)))]
  const localUris = new Map()
  if (localKeys.length) {
    let idx = {}
    try { idx = JSON.parse(await fs.readFile(path.join(ASSETS, 'gacha-icons', 'gs', 'index.json'), 'utf8')) } catch {}
    await Promise.all(localKeys.map(async key => {
      const rel = idx[key]
      if (!rel) return
      try {
        const buf = await fs.readFile(path.join(ASSETS, 'gacha-icons', 'gs', rel))
        localUris.set(key, `data:${rel.endsWith('.webp') ? 'image/webp' : 'image/png'};base64,${buf.toString('base64')}`)
      } catch {}
    }))
  }
  const uid = String(data.uid || '')
  const nickname = String(data.nickname || '')
  const head = `<h1><span class="fish">🐟</span>${esc(options.title || meta.title)}<span class="fish">🐟</span></h1><div class="acct"><span class="pill">UID ${esc(uid)}</span><span class="pill">${esc(nickname || '旅行者')}</span></div>`
  let content = head
  if (isOverview) {
    const metrics = summaryMetrics(game, data.summary)
    content += `<div class="ov"><div class="ttl">✨ 抽卡小总览</div><div class="metrics">${metrics}</div></div>`
    const shown = []
    for (const gid of meta.mainOrder) {
      const p = pools.find(x => String(x.gid) === gid)
      if (!p) continue
      if (!meta.main.includes(gid)) {
        const five = Number(p.sCount ?? p.fiveCount ?? 0)
        const extra = game === 'gs'
          ? five > 0
          : game === 'sr'
            ? (five > 0 || Number(p.pity || 0) > 0)
            : (Number(p.total ?? 0) > 0 || five > 0)
        if (!extra) continue
      }
      shown.push(p)
    }
    for (const p of shown) content += poolHtml(game, p, iconUris, localUris)
  } else if (pools[0]) {
    content += poolHtml(game, pools[0], iconUris, localUris)
  }
  const notes = {
    gs: '米游社只保留最近 1 年的抽卡记录，更早的小鱼会帮你存着哦',
    sr: '星铁官方小程序只给五星记录和当前垫抽，没有每抽明细哦',
    zzz: '米游社只保留最近 1 年的抽卡记录，更早的小鱼会帮你存着；发「~绝区零抽卡记录 独家/音擎/邦布/常驻」看详细记录',
  }
  const now = new Date().toLocaleString('sv-SE', { timeZone: 'Asia/Shanghai', hour12: false })
  content += `<div class="note">${esc(notes[game])}</div><div class="footer">Created By 小鱼 ｜ ${esc(now)}</div>`
  let artIndex = []
  try { artIndex = JSON.parse(await fs.readFile(path.join(ASSETS, 'card-art', 'index.json'), 'utf8')) } catch {}
  const art = selectArt(artIndex, options.art)
  let template = await fs.readFile(path.join(ASSETS, 'templates', 'gacha-generic.html'), 'utf8')
  template = template.replace('__FONT__', pathToFileURL(path.join(ASSETS, 'ZCOOLKuaiLe.ttf')).href)
    .replace('__CONTENT__', content)
    .replace('__ART_STYLE__', artStyle(art))
  return screenshotHtml(template, { width: 600, scale: 2, baseDir: ASSETS })
}
