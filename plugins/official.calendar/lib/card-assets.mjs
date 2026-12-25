// 小鱼卡片公共底图与字体（仓库根 assets/）。
// 找不到共享素材时返回空样式，卡片退回模板自带的蓝色渐变底。
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

const HERE = path.dirname(fileURLToPath(import.meta.url))
export const SHARED_ASSETS = path.resolve(HERE, '..', '..', '..', 'assets')

export function assetUri (name) {
  return pathToFileURL(path.join(SHARED_ASSETS, name)).href
}

export function loadArtIndex () {
  try {
    const list = JSON.parse(fs.readFileSync(path.join(SHARED_ASSETS, 'card-art', 'index.json'), 'utf8'))
    return Array.isArray(list) ? list : []
  } catch {
    return []
  }
}

export function pickArt (name) {
  const index = loadArtIndex()
  if (!index.length) return null
  const wanted = name || process.env.XIAOYU_CARD_ART || ''
  if (wanted) {
    const hit = index.find((x) => x.name === wanted)
    if (hit) return hit
  }
  return index[Math.floor(Math.random() * index.length)]
}

export function artCss (art) {
  if (!art) return ''
  const image = assetUri(`card-art/${art.file}`)
  return `<style>
.frame{background-image:url("${image}")!important;background-size:cover!important;background-position:center 30%!important;background-repeat:no-repeat!important}
.frame::before{content:"";position:absolute;inset:0;border-radius:inherit;pointer-events:none;z-index:1;background:linear-gradient(180deg,${art.veil}c2 0%,${art.veil}96 42%,${art.veil}5c 66%,${art.band}e6 100%)!important}
h1,.ttl{color:${art.deep}!important;-webkit-text-stroke-color:${art.deep}!important}
.sub,.quote{color:${art.deep}!important;-webkit-text-stroke-color:${art.deep}!important}
.desc,.meta,.small{color:#4d6d9c!important}
.card,.item,.msg,.tips,.checkbar{background-color:rgba(255,255,255,.20)!important}
.tip{background-color:rgba(255,255,255,.20)!important}
</style>`
}
