// 小鱼卡片 · 统一插件菜单卡（HTML 模板 + 无头 Chromium 截图）
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { screenshotHtml } from './html-shot.mjs';
import { SHARED_ASSETS, artCss, assetUri, pickArt } from './card-art.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
export const MENU_CARD_WIDTH = 760;
let templateCache = null;

function esc(value) {
  return String(value ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

function nowText(date = new Date()) {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat('zh-CN', {
      timeZone: 'Asia/Shanghai',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).formatToParts(date).filter((p) => p.type !== 'literal').map((p) => [p.type, p.value]),
  );
  return `${parts.year}-${parts.month}-${parts.day}`;
}

function cmdClass(command) {
  let width = 0;
  for (const ch of String(command)) width += ch.charCodeAt(0) > 127 ? 1 : 0.55;
  if (width >= 14) return 'cmd long';
  if (width >= 10) return 'cmd mid';
  return 'cmd';
}

function normalizeSections(sections) {
  if (!Array.isArray(sections)) return [];
  return sections.map((section) => {
    const raw = section && typeof section === 'object' ? section : {};
    const items = (Array.isArray(raw.items) ? raw.items : [])
      .map((item) => {
        if (typeof item === 'string') return { cmd: item };
        return item && typeof item === 'object' ? item : null;
      })
      .filter((item) => item && (item.cmd || item.desc))
      .map((item) => ({
        cmd: String(item.cmd ?? '').trim(),
        desc: String(item.desc ?? '').trim(),
      }));
    return {
      title: String(raw.title ?? raw.name ?? '').trim(),
      items,
    };
  }).filter((section) => section.items.length > 0);
}

function getTemplate() {
  if (!templateCache) templateCache = fs.readFileSync(path.join(HERE, 'menu-card.html'), 'utf8');
  return templateCache;
}

export function buildMenuCardHtml({
  title = '小鱼菜单',
  subtitle = '',
  quote = '',
  sections = [],
  hints = [],
  note = '',
  footer,
  now = new Date(),
  art = undefined,
  columns = 2,
} = {}) {
  const normalized = normalizeSections(sections);
  const cols = Math.min(4, Math.max(1, Number.parseInt(columns, 10) || 2));
  const parts = [
    `<h1><span class="fish">🐟</span><span class="tt">${esc(title)}</span><span class="fish">🐟</span></h1>`,
  ];
  if (subtitle) parts.push(`<div class="sub">${esc(subtitle)}</div>`);
  if (quote) parts.push(`<div class="quote">${esc(quote)}</div>`);
  for (const section of normalized) {
    parts.push(`<div class="sec"><div class="cat-head"><span class="bar"></span><span class="cat-name">${esc(section.title)}</span></div>`);
    parts.push(`<div class="grid" style="grid-template-columns:repeat(${cols},1fr)">`);
    for (const item of section.items) {
      const cmd = item.cmd ? `<div class="${cmdClass(item.cmd)}">${esc(item.cmd)}</div>` : '';
      const desc = item.desc ? `<div class="ds">${esc(item.desc)}</div>` : '';
      parts.push(`<div class="ci">${cmd}${desc}</div>`);
    }
    parts.push('</div></div>');
  }
  const hintList = (Array.isArray(hints) ? hints : hints ? [hints] : []).filter(Boolean);
  for (const hint of hintList) parts.push(`<div class="hint">${esc(hint)}</div>`);
  if (note) parts.push(`<div class="note">${esc(note)}</div>`);
  if (footer !== false) {
    const text = footer === undefined ? `Created By 小鱼 ｜ ${esc(nowText(now))}` : esc(footer);
    parts.push(`<div class="footer">${text}</div>`);
  }
  const content = parts.join('');

  let artStyle = '';
  try {
    const chosen = art === undefined ? pickArt() : art;
    artStyle = artCss(chosen);
  } catch {
    artStyle = '';
  }
  const fanfanPath = path.join(SHARED_ASSETS, 'fanfan-emoji.js');
  const fanfan = fs.existsSync(fanfanPath) ? `<script src="${assetUri('fanfan-emoji.js')}"></script>` : '';

  return getTemplate()
    .replaceAll('__WIDTH__', String(MENU_CARD_WIDTH))
    .replaceAll('__FONT__', assetUri('ZCOOLKuaiLe.ttf'))
    .replaceAll('__CONTENT__', content)
    .replaceAll('__ART_CSS__', artStyle)
    .replaceAll('__FANFAN__', fanfan);
}

function outputName(name) {
  const base = String(name || 'xiaoyu-menu.png').trim().replace(/[\\/:*?"<>|]/g, '-') || 'xiaoyu-menu.png';
  return /\.png$/i.test(base) ? base : `${base}.png`;
}

export async function renderMenuCard(options = {}) {
  const html = buildMenuCardHtml(options);
  const buffer = await screenshotHtml(html, { width: MENU_CARD_WIDTH, scale: 2 });
  return {
    filename: outputName(options.filename),
    buffer,
    contentType: 'image/png',
  };
}
