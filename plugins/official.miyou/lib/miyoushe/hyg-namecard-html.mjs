import fs from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { pluginAssetRoot } from '../../../../src/asset-roots.mjs'
import { screenshotHtml } from './html-shot.mjs'
import { esc, imageUri, selectArt, artStyle } from './namecard-html.mjs'

const HERE = path.dirname(fileURLToPath(import.meta.url))
const ASSETS = pluginAssetRoot('official.miyoushe', path.join(HERE, '..', '..', 'assets', 'miyoushe'))
const pad2 = (n) => String(n).padStart(2, '0')

function fmtTs (value, withYear = true) {
  if (value === null || value === undefined || value === '') return '—'
  const ms = Number(value) * 1000
  if (!Number.isFinite(ms)) return '—'
  const dt = new Date(ms + 8 * 3600 * 1000)
  const y = dt.getUTCFullYear(); const m = dt.getUTCMonth() + 1; const d = dt.getUTCDate()
  const h = dt.getUTCHours(); const mi = dt.getUTCMinutes()
  return `${withYear ? `${y}-${pad2(m)}-${pad2(d)} ` : ''}${pad2(h)}:${pad2(mi)}`
}

export async function renderHygNamecardHtml (info, options = {}) {
  if (!info?.basic || !info?.index) throw new Error('缺少星布谷地名片数据')
  const role = info.role || {}
  const basic = info.basic || {}
  const index = info.index || {}
  const npc = info.npc || {}
  const card = info.card || {}
  const stats = info.cardStats || {}
  const nickname = String(basic.nickname || role.nickname || '星布谷地种星人')
  const uid = String(role.game_uid || info.uid || '')
  const galaxyRaw = String(basic.galaxy_name || role.galaxy_name || '').trim()
  const galaxyDisp = galaxyRaw && !galaxyRaw.endsWith('星系') ? `${galaxyRaw}星系` : galaxyRaw
  const regionName = String(card.region_name || role.region_name || '露卡之心')
  let level = card.level !== null && card.level !== undefined && card.level !== '' ? card.level : (basic.planet_tree_level ?? role.planet_tree_level ?? 0)
  level = Number.isFinite(Number(level)) ? Number(level) : 0
  const loginDays = basic.cumulative_login_days || stats['入住天数'] || 0
  const treeLevel = basic.planet_tree_level || role.planet_tree_level || 0
  const npcList = index.npc_list || npc.nap_list || []
  const neighborCnt = npcList.length
  const codex = index.codex || {}
  const total = codex.total_progress || {}
  const cur = Number(total.cur) || 0
  const tot = Number(total.total) || 0
  const percentF = Number(total.percent ?? (tot ? (cur * 100) / tot : 0))
  const codexScore = String(codex.codex_score ?? '0')
  const houseScore = String(stats['房屋评分'] ?? stats['房屋评分'] ?? card.data?.find?.(x => x.name === '房屋评分')?.value ?? '—')
  const achRaw = index.achievement?.most_recent_score
  const achDisp = achRaw !== null && achRaw !== undefined && achRaw !== '' ? `${achRaw} 分` : '—'
  const regRaw = role.register_time || basic.register_time
  const lastRaw = role.last_login_time || basic.last_login_time
  const onlineRaw = role.is_online ?? basic.is_online
  const onlineDisp = onlineRaw === null || onlineRaw === undefined ? '—' : ([true, 1, '1', 'true', 'True'].includes(onlineRaw) ? '在线' : '离线')
  const onlineTag = onlineRaw === null || onlineRaw === undefined ? '在线状态 —' : (onlineDisp === '在线' ? '当前在线' : '当前离线')
  const avatarUri = await imageUri(String(basic.avatar || role.avatar || ''))
  const metricHtml = [
    ['入住天数', String(loginDays), '天', ''],
    ['露卡树', String(treeLevel), '级', ''],
    ['入住友邻', String(neighborCnt), '位', ''],
    ['万象收藏', percentF.toFixed(1), '%', `${cur}/${tot}`],
  ].map(([k, v, u, sub]) => `<div class="metric"><div class="k">${k}</div><div class="v">${esc(v)} <small>${u}</small></div>${sub ? `<div class="s">${esc(sub)}</div>` : ''}</div>`).join('')
  const narrParts = [`万象收藏值 <b>${esc(codexScore)}</b>`, `房屋评分 <b>${esc(houseScore)}</b>`]
  if (galaxyDisp) narrParts.push(`当前星系 <b>${esc(galaxyDisp)}</b>`)
  narrParts.push(`图鉴进度 <b>${cur}/${tot}</b>`)
  const head = '<h1><span class="fish">🐟</span><span class="tt">星布谷地名片</span><span class="fish">🐟</span></h1>'
  const hero = `<div class="sec hero"><div class="hero-ava">${avatarUri ? `<img src="${avatarUri}" alt="">` : ''}</div><div class="hero-txt"><div class="hero-name">${esc(nickname)}</div><div class="hero-sub">UID ${esc(uid)} · ${esc(regionName)} · Lv.${esc(level)} · 露卡树 ${esc(treeLevel)} 级</div><div class="hero-tags"><span class="htag">入住第 ${esc(loginDays)} 天</span><span class="htag">最近登录 ${esc(fmtTs(lastRaw, false))}</span><span class="htag">${esc(onlineTag)}</span></div></div></div>`
  const overview = `<div class="ov"><div class="ttl"><span class="bar"></span>种星人总览</div><div class="metrics">${metricHtml}</div><div class="narr">${narrParts.join(' · ')}</div></div>`
  const profile = `<div class="sec"><div class="ttl"><span class="bar"></span>种星人档案</div><div class="meta-grid"><div class="meta"><div class="k">注册时间</div><div class="v">${esc(fmtTs(regRaw))}</div></div><div class="meta"><div class="k">成就分</div><div class="v">${esc(achDisp)}</div></div></div></div>`
  await Promise.all(npcList.map(async it => { it._iconUri = await imageUri(String(it.icon || '')) }))
  const npcsHtml = npcList.map(it => {
    const nm = String(it.name_mi18n || it.name || '神秘友邻')
    return `<div class="npc"><div class="npc-ava">${it._iconUri ? `<img src="${it._iconUri}" alt="">` : ''}</div><div class="npc-txt"><div class="npc-name">${esc(nm)}</div><div class="npc-lv">好感 <b>Lv.${esc(it.favor_level)}</b></div></div></div>`
  }).join('') || '<div class="npc-none">还没有遇见友邻～</div>'
  const npcSec = `<div class="sec"><div class="ttl"><span class="bar"></span>友邻</div><div class="npc-grid">${npcsHtml}</div></div>`
  const rows = (codex.list || []).map(it => {
    const c = Number(it.cur) || 0
    const t = Number(it.total) || 0
    const pct = t ? Math.max(2, Math.min(100, (c * 100) / t)) : 2
    return `<div class="cx-row"><div class="cx-name">${esc(it.name || '-')}</div><div class="cx-bar"><div class="cx-fill" style="width:${pct.toFixed(1)}%"></div></div><div class="cx-val"><b>${c}</b>/${t}</div></div>`
  }).join('')
  const codexSec = `<div class="sec"><div class="ttl"><span class="bar"></span>万象收藏<span class="right">${cur}/${tot} · ${percentF.toFixed(1)}%</span></div><div class="codex">${rows}</div></div>`
  const content = `${head}${hero}${overview}${profile}${npcSec}${codexSec}<div class="note">数据来自米游社 · 星布谷地种星人名片</div><div class="footer">Created By 小鱼 ｜ ${new Date().toLocaleString('zh-CN', { hour12: false })}</div>`
  let indexArt = []
  try { indexArt = JSON.parse(await fs.readFile(path.join(ASSETS, 'card-art', 'index.json'), 'utf8')) } catch {}
  const art = selectArt(indexArt, options.art)
  let template = await fs.readFile(path.join(ASSETS, 'templates', 'hyg-namecard.html'), 'utf8')
  template = template.replace('__FONT__', pathToFileURL(path.join(ASSETS, 'ZCOOLKuaiLe.ttf')).href)
    .replace('__CONTENT__', content)
    .replace('__ART_STYLE__', artStyle(art))
  return screenshotHtml(template, { width: 600, scale: 2, baseDir: ASSETS })
}
