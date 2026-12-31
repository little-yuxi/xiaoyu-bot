import fs from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { pluginAssetRoot } from '../../../../src/asset-roots.mjs'
import { screenshotHtml } from './html-shot.mjs'
import { esc, fmtInt, imageUri, selectArt, artStyle } from './namecard-html.mjs'

const HERE = path.dirname(fileURLToPath(import.meta.url))
const ASSETS = pluginAssetRoot('official.miyoushe', path.join(HERE, '..', '..', 'assets', 'miyoushe'))

function collectIcons (info) {
  const icons = new Map()
  const seen = new Set()
  const keys = ['role_square_url', 'avatar_icon', 'image', 'icon', 'group_icon_path', 'hollow_icon_path']
  const visit = (node) => {
    if (!node || typeof node !== 'object' || seen.has(node)) return
    seen.add(node)
    if (Array.isArray(node)) { for (const item of node) visit(item); return }
    if (node.id !== undefined || node.avatar_id !== undefined) {
      const url = keys.map(k => node[k]).find(v => typeof v === 'string' && /^https?:\/\//.test(v))
      if (url) {
        if (node.id !== undefined) icons.set(String(node.id), url)
        if (node.avatar_id !== undefined) icons.set(String(node.avatar_id), url)
      }
    }
    for (const value of Object.values(node)) if (value && typeof value === 'object') visit(value)
  }
  visit(info)
  return icons
}

function badge (text, tone = 'blue') {
  if (!text) return ''
  return `<span class="badge ${tone}">${esc(text)}</span>`
}

function ratingTone (rating) {
  const t = String(rating || '')
  if (/^S/.test(t)) return 'gold'
  if (/^A/.test(t)) return 'purple'
  if (/^B/.test(t)) return 'blue'
  return 'green'
}

function heroHtml ({ nickname, uid, level, sub, tags }) {
  const line = [`UID ${esc(uid)}`]
  if (level !== null && level !== undefined && level !== '') line.push(`Lv.${esc(level)}`)
  if (sub) line.push(...(Array.isArray(sub) ? sub : [sub]).filter(Boolean).map(esc))
  const tagHtml = (tags || []).filter(Boolean).map(t => typeof t === 'string' ? `<span class="htag">${esc(t)}</span>` : t).join('')
  return `<div class="hero sec hero"><div class="hero-txt"><div class="hero-name">${esc(nickname || '玩家')}</div><div class="hero-sub">${line.join(' · ')}</div>${tagHtml ? `<div class="hero-tags">${tagHtml}</div>` : ''}</div></div>`
}

function metricsHtml (metrics) {
  if (!Array.isArray(metrics) || !metrics.length) return ''
  return `<div class="metrics" style="grid-template-columns:repeat(${Math.min(4, metrics.length)},minmax(0,1fr))">` + metrics.map(m => {
    const unit = m.unit ? `<small>${esc(m.unit)}</small>` : ''
    return `<div class="metric"><div class="k">${esc(m.label)}</div><div class="v">${esc(m.value ?? '—')}${unit ? ' ' + unit : ''}</div>${m.sub ? `<div class="s">${esc(m.sub)}</div>` : ''}</div>`
  }).join('') + '</div>'
}

function metaRow (items) {
  const html = (items || []).filter(Boolean).map(x => `<span>${x}</span>`).join('')
  return html ? `<div class="meta-row">${html}</div>` : ''
}

function avatarsHtml (avatars, iconMap, iconUris, opts = {}) {
  const list = Array.isArray(avatars) ? avatars : []
  if (!list.length) return ''
  return `<div class="avas">` + list.map(a => {
    const id = String(a.id ?? a.avatar_id ?? '')
    const name = String(a.name || a.name_mi18n || '角色')
    const uri = iconUris.get(id) || ''
    const lv = a.level !== null && a.level !== undefined && a.level !== '' ? `Lv.${a.level}` : ''
    const tag = a.tag ? `<span class="tag">${esc(a.tag)}</span>` : ''
    return `<div class="ava${opts.full ? ' ava-full' : ''}"><div class="ava-ico">${uri ? `<img src="${uri}" alt="">` : ''}</div><div class="ava-txt"><div class="ava-name">${esc(name)}${tag}</div>${lv ? `<div class="ava-lv">${esc(lv)}</div>` : ''}</div></div>`
  }).join('') + '</div>'
}

function hsrSections (view, iconMap, iconUris) {
  const sections = Array.isArray(view.sections) ? view.sections : []
  return sections.map((sec, si) => {
    let right = ''
    if (si === 0 && view.floorName) right = `${view.floorName}${view.floorStars !== null && view.floorStars !== undefined ? ` ${view.floorStars}/${view.floorStarMax} 星` : ''}`
    const cards = (sec.cards || []).map(card => {
      let right = ''
      if (card.score !== null && card.score !== undefined) right = `得分 ${fmtInt(card.score)}`
      else if (card.stars !== null && card.stars !== undefined) right = `${card.stars}/${card.starMax ?? 3} 星`
      const avs = avatarsHtml(card.avatars, iconMap, iconUris, { full: true })
      const buff = card.buff ? `<div class="node-buff">祝福 · ${esc(card.buff)}</div>` : ''
      return `<div class="node"><div class="node-top"><div class="node-title">${esc(card.title || '节点')}</div>${right ? `<div class="node-right">${esc(right)}</div>` : ''}</div>${card.subtitle ? `<div class="node-sub">${esc(card.subtitle)}</div>` : ''}${buff}${avs ? `<div class="ava-label">队伍</div>${avs}` : ''}</div>`
    }).join('')
    return `<div class="sec"><div class="ttl"><span class="bar"></span>${esc(sec.title || '阵容')}${right ? `<span class="right">${esc(right)}</span>` : ''}</div><div class="cards">${cards || '<div class="empty">暂无阵容记录～</div>'}</div></div>`
  }).join('')
}

function gsAbyssSections (view, iconMap, iconUris) {
  let html = ''
  if (view.records?.length) {
    const rec = view.records.map(r => `<div class="node"><div class="node-top"><div class="node-title">${esc(r.label)}</div><div class="node-right">${esc(r.value)}</div></div>${r.character ? `<div class="node-sub">${esc(r.character)}</div>` : ''}</div>`).join('')
    html += `<div class="sec"><div class="ttl"><span class="bar"></span>最佳记录</div><div class="cards two">${rec}</div></div>`
  }
  if (view.floor) {
    const levels = (view.floor.levels || []).map(lv => {
      const right = `${lv.star}/${lv.maxStar} 星`
      const sides = (lv.sides || []).map(side => {
        const avs = side.avatars || []
        const text = avs.map(a => `${a.name}${a.level ? ` Lv.${a.level}` : ''}`).join(' · ') || '暂无队伍记录'
        const icons = avs.length ? avatarsHtml(avs, iconMap, iconUris, { full: true }) : ''
        return `<div class="team-sec"><span class="lbl">${esc(side.label)}</span>${icons || `<div class="team-line">${esc(text)}</div>`}</div>`
      }).join('')
      return `<div class="node"><div class="node-top"><div class="node-title">第${esc(lv.index)}间</div><div class="node-right">${esc(right)}</div></div>${sides}</div>`
    }).join('')
    html += `<div class="sec"><div class="ttl"><span class="bar"></span>第12层明细</div><div class="cards">${levels}</div></div>`
  } else if (view.emptyFloor) {
    html += `<div class="sec"><div class="ttl"><span class="bar"></span>第12层明细</div><div class="empty"><b>${esc(view.emptyFloor.title)}</b><br>${esc(view.emptyFloor.hint)}</div></div>`
  }
  return html
}

function gsTheaterSections (view, iconMap, iconUris) {
  const rounds = Array.isArray(view.rounds) ? view.rounds : []
  const cards = rounds.map(rd => {
    const buffs = (rd.buffs || []).map(b => `<span class="buff">${esc(b.name)} Lv.${esc(b.level)}</span>`).join('')
    const metas = []
    if (rd.buffLevel || buffs) metas.push(`祝福 Lv.${esc(rd.buffLevel)}`)
    if (rd.enemies?.length) metas.push(`敌人 ${esc(rd.enemies.join(' / '))}`)
    if (rd.choices?.length) metas.push(`收获 ${esc(rd.choices.join(' / '))}`)
    const right = rd.finishAt || ''
    return `<div class="node"><div class="node-top"><div class="node-title">${esc(rd.title)}${rd.gotMedal ? ' 🏅' : ''}${rd.isTarot ? ' <span class="htag">圣牌</span>' : ''}</div>${right ? `<div class="node-right">${esc(right)}</div>` : ''}</div>${avatarsHtml(rd.avatars, iconMap, iconUris, { full: true })}${buffs ? `<div class="buffs">${buffs}</div>` : ''}${metas.length ? `<div class="node-buff">${metas.join(' · ')}</div>` : ''}</div>`
  }).join('')
  return `<div class="sec"><div class="ttl"><span class="bar"></span>演出记录<span class="right">共 ${rounds.length} 幕</span></div><div class="cards two">${cards || '<div class="empty">还没有演出记录～</div>'}</div></div>`
}

function gsSagaSections (view) {
  const modes = Array.isArray(view.modes) ? view.modes : []
  const cards = modes.map(mode => {
    if (!mode.hasData) return `<div class="node"><div class="node-top"><div class="node-title">${esc(mode.label)}</div><div class="node-right">未挑战</div></div><div class="node-sub">还没打这个模式哦～</div></div>`
    const challenges = (mode.challenges || []).map(ch => {
      const records = (ch.records || []).map(r => `<div class="record">${esc(r.label)} · <b>${esc(r.name)}</b> ${esc(r.dps)}</div>`).join('')
      const teams = ch.teams?.length ? `<div class="meta-row">${ch.teams.map(t => `<span>${esc(t)}</span>`).join('')}</div>` : ''
      return `<div class="team-sec"><div class="node-top"><div class="node-title">${esc(ch.name)}${ch.level ? ` Lv.${esc(ch.level)}` : ''}</div><div class="node-right">${ch.second !== null && ch.second !== undefined ? `${esc(ch.second)} 秒` : ''}</div></div>${records}${teams}</div>`
    }).join('')
    return `<div class="node"><div class="node-top"><div class="node-title">${esc(mode.label)}</div><div class="node-right">${esc(mode.bestLabel || '')}</div></div>${challenges || '<div class="node-sub">暂无挑战记录～</div>'}</div>`
  }).join('')
  return `<div class="sec"><div class="ttl"><span class="bar"></span>挑战详情</div><div class="cards">${cards || '<div class="empty">还没有挑战记录～</div>'}</div></div>`
}

function zzzAbyssSections (view) {
  const layers = Array.isArray(view.layers) ? view.layers : []
  const cards = layers.map(layer => {
    if (layer.kind === 'fifth') {
      const rooms = (layer.rooms || []).map(room => {
        const right = [room.rating ? badge(room.rating, ratingTone(room.rating)) : '', room.score !== null && room.score !== undefined ? `得分 ${fmtInt(room.score)}` : ''].filter(Boolean).join(' ')
        return `<div class="node"><div class="node-top"><div class="node-title">第${esc(room.index)}间</div><div class="node-right">${right}</div></div>${room.time ? `<div class="node-sub">${esc(room.time)}</div>` : ''}${room.team ? `<div class="ava-label">队伍</div><div class="team-line">${esc(room.team)}</div>` : ''}${room.buffer ? `<div class="node-sub">环境 · ${esc(room.buffer)}</div>` : ''}</div>`
      }).join('')
      return `<div class="sec"><div class="ttl"><span class="bar"></span>${esc(layer.label)}<span class="right">${layer.count || 0} 间</span></div><div class="cards">${rooms}</div></div>`
    }
    const lineups = (layer.lineups || []).map(l => `<div class="team-sec"><div class="node-top"><div class="node-title">第${esc(l.index)}间</div><div class="node-right">${l.rating ? badge(l.rating, ratingTone(l.rating)) : ''}${l.time ? ` ${esc(l.time)}` : ''}</div></div>${l.team ? `<div class="team-line">${esc(l.team)}</div>` : ''}</div>`).join('')
    return `<div class="sec"><div class="ttl"><span class="bar"></span>${esc(layer.label)}<span class="right">${layer.rating ? badge(layer.rating, ratingTone(layer.rating)) : ''}${layer.time ? ` · ${esc(layer.time)}` : ''}</span></div>${layer.buffer ? `<div class="node-sub">环境 · ${esc(layer.buffer)}</div>` : ''}<div class="team-sec">${lineups}</div></div>`
  }).join('')
  return cards
}

function titleFor (view, options) {
  if (options.title) return options.title
  if (view.title) return view.title
  if (view.mode === 'theater') return '幻想真境剧诗战绩'
  if (view.mode === 'saga') return '幽境危战战绩'
  return '原神深境螺旋战绩'
}

export async function renderEndgameHtml (info, view, options = {}) {
  const iconMap = collectIcons(info)
  const iconIds = [...new Set(iconMap.keys())]
  const iconUris = new Map()
  await Promise.all(iconIds.map(async id => { const uri = await imageUri(iconMap.get(id)); if (uri) iconUris.set(id, uri) }))
  const title = titleFor(view, options)
  const empty = Boolean(view.empty)
  let body = ''
  if (!empty) {
    let tags = []
    let sub = []
    if (view.kind === 'hsr-endgame') {
      if (view.target) tags.push('指定 UID')
      if (view.modeBanner) tags.push(view.modeBanner)
      if (view.rankText) tags.push(view.rankText)
      if (view.floorName) tags.push(`${view.floorName} ${view.floorStars ?? '—'}/${view.floorStarMax ?? 3} 星`)
      sub.push(view.periodWord || view.period || '')
    } else if (view.kind === 'zzz-abyss') {
      if (view.target) tags.push('指定 UID')
      if (view.regionName) sub.push(view.regionName)
      if (view.periodText) sub.push(view.periodText)
    } else {
      if (view.periodLabel) sub.push(view.periodLabel)
      if (view.dateRange) sub.push(view.dateRange)
      if (view.modeName) tags.push(`${view.modeName}模式`)
      if (view.scheduleType) tags.push(view.scheduleType === 'prev' ? '上期' : '本期')
    }
    body += heroHtml({ nickname: view.nickname, uid: view.uid, level: view.level, sub, tags })
    if (view.kind === 'zzz-abyss' && view.overview) {
      const ov = view.overview
      const metrics = [
        { label: '评级', value: ov.rating || '—' },
        { label: '得分', value: ov.score === null ? '—' : fmtInt(ov.score), unit: ov.maxScore ? `/ ${fmtInt(ov.maxScore)}` : '' },
        { label: '排名', value: ov.rankPercent ? `前 ${(ov.rankPercent / 100).toFixed(2)}%` : '—' },
        { label: '状态', value: ov.stateText || '—', sub: `${ov.layerCount || 0} 层` },
      ]
      body += `<div class="sec"><div class="ttl"><span class="bar"></span>${esc(title.replace('绝区零', ''))}总览<span class="right">${esc(view.periodText || '')}</span></div>${metricsHtml(metrics)}</div>`
    } else if (view.metrics?.length) {
      let extra = ''
      if (view.mode === 'theater') extra = view.extra || ''
      else if (view.mode === 'saga') extra = view.extra || ''
      else if (view.kind === 'hsr-endgame') extra = [view.extra, view.modeBanner, view.rankText].filter(Boolean).join(' · ')
      body += `<div class="sec"><div class="ttl"><span class="bar"></span>${esc(view.overviewTitle || '战绩总览')}</div>${metricsHtml(view.metrics)}${extra ? `<div class="narr">${esc(extra)}</div>` : ''}</div>`
    }
    if (view.kind === 'hsr-endgame') {
      if (view.rankText && view.rankText.includes('Ultra')) body += `<div class="narr">${esc(view.rankText)}</div>`
      body += hsrSections(view, iconMap, iconUris)
    } else if (view.kind === 'zzz-abyss') {
      body += zzzAbyssSections(view)
    } else if (view.mode === 'theater') {
      body += gsTheaterSections(view, iconMap, iconUris)
    } else if (view.mode === 'saga') {
      body += gsSagaSections(view)
    } else {
      body += gsAbyssSections(view, iconMap, iconUris)
    }
    if (view.winRate) body += `<div class="sec"><div class="ttl"><span class="bar"></span>胜率</div><div class="narr">胜率 <b>${esc(view.winRate)}</b>（获胜 ${esc(view.metrics?.[3]?.value ?? '—')} 次 / 战斗 ${esc(view.metrics?.[2]?.value ?? '—')} 次）</div></div>`
  }
  if (empty) {
    body += heroHtml({ nickname: view.nickname, uid: view.uid, level: view.level, sub: view.periodText || view.periodLabel || '' })
    body += `<div class="sec"><div class="ttl"><span class="bar"></span>${esc(title)}</div><div class="empty">${esc(view.emptyMessage || '暂时没有记录～')}</div></div>`
  }
  const content = `<h1><span class="fish">🐟</span><span class="tt">${esc(title)}</span><span class="fish">🐟</span></h1>${body}<div class="note">数据来自米游社 · ${esc(title)}</div><div class="footer">Created By 小鱼 ｜ ${new Date().toLocaleString('zh-CN', { hour12: false })}</div>`
  let artIndex = []
  try { artIndex = JSON.parse(await fs.readFile(path.join(ASSETS, 'card-art', 'index.json'), 'utf8')) } catch {}
  const art = selectArt(artIndex, options.art)
  let template = await fs.readFile(path.join(ASSETS, 'templates', 'endgame-generic.html'), 'utf8')
  template = template.replace('__FONT__', pathToFileURL(path.join(ASSETS, 'ZCOOLKuaiLe.ttf')).href)
    .replace('__CONTENT__', content)
    .replace('__ART_STYLE__', artStyle(art))
  return screenshotHtml(template, { width: 600, scale: 2, baseDir: ASSETS })
}
