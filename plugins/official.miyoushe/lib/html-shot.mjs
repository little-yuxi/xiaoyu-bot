// 小鱼卡片 · 无头 Chromium 截图（常驻复用 + 崩溃回收 + 结果缓存）
// 通过 --remote-debugging-pipe 直连 Chromium，不依赖任何 npm 包。
import { spawn } from 'node:child_process'
import fsSync from 'node:fs'
import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import crypto from 'node:crypto'
import { fileURLToPath } from 'node:url'
import { setTimeout as sleep } from 'node:timers/promises'

export const CHROMIUM_MISSING_HINT = '请部署者在运行机器人的设备上安装 Chromium 或 Chrome（Linux 可装系统 chromium，或运行 npx playwright install chromium；也可设置 CHROME_BIN 指向浏览器路径），装好后重启再试。'

export function findChrome () {
  if (process.env.CHROME_BIN) return process.env.CHROME_BIN
  const exists = (p) => Boolean(p && fsSync.existsSync(p))

  try {
    const base = path.join(os.homedir(), '.cache', 'ms-playwright')
    for (const name of fsSync.readdirSync(base).sort().reverse()) {
      if (!name.startsWith('chromium-')) continue
      const dir = path.join(base, name)
      for (const sub of fsSync.readdirSync(dir)) {
        const subDir = path.join(dir, sub)
        for (const rel of [
          ['chrome'], ['chrome.exe'],
          ['Chromium.app', 'Contents', 'MacOS', 'Chromium'],
          ['Google Chrome for Testing.app', 'Contents', 'MacOS', 'Google Chrome for Testing'],
        ]) {
          const bin = path.join(subDir, ...rel)
          if (exists(bin)) return bin
        }
      }
    }
  } catch {}

  const candidates = []
  if (process.platform === 'win32') {
    const roots = [
      process.env.PROGRAMFILES, process.env['PROGRAMFILES(X86)'], process.env['ProgramFiles(x86)'],
      process.env.LOCALAPPDATA,
    ].filter(Boolean)
    for (const root of roots) {
      candidates.push(
        path.join(root, 'Google', 'Chrome', 'Application', 'chrome.exe'),
        path.join(root, 'Microsoft', 'Edge', 'Application', 'msedge.exe'),
        path.join(root, 'Chromium', 'Application', 'chrome.exe'),
      )
    }
  } else if (process.platform === 'darwin') {
    candidates.push(
      '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
      '/Applications/Chromium.app/Contents/MacOS/Chromium',
      '/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge',
      path.join(os.homedir(), 'Applications/Google Chrome.app/Contents/MacOS/Google Chrome'),
      path.join(os.homedir(), 'Applications/Chromium.app/Contents/MacOS/Chromium'),
      path.join(os.homedir(), 'Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge'),
    )
  } else {
    candidates.push(
      '/usr/bin/chromium', '/usr/bin/chromium-browser', '/usr/bin/google-chrome', '/usr/bin/google-chrome-stable',
      '/usr/local/bin/chromium', '/usr/local/bin/google-chrome', '/snap/bin/chromium',
      '/usr/bin/microsoft-edge', '/usr/bin/microsoft-edge-stable',
    )
  }
  const names = process.platform === 'win32'
    ? ['chrome.exe', 'msedge.exe', 'chromium.exe']
    : ['chromium', 'chromium-browser', 'google-chrome', 'google-chrome-stable', 'microsoft-edge', 'microsoft-edge-stable']
  for (const dir of (process.env.PATH || '').split(path.delimiter)) {
    for (const name of names) candidates.push(path.join(dir, name))
  }
  for (const bin of candidates) if (exists(bin)) return bin
  return 'chromium'
}

function envNumber (name, fallback) {
  const v = Number(process.env[name])
  return Number.isFinite(v) && v >= 0 ? v : fallback
}

const DEBUG = Boolean(process.env.XIAOYU_DEBUG)
const dbg = (...a) => { if (DEBUG) console.error('[shot]', ...a) }

const IDLE_MS = envNumber('XIAOYU_SHOT_IDLE_MS', 120000)
const MAX_CONCURRENCY = Math.max(1, Math.floor(envNumber('XIAOYU_SHOT_MAX_CONCURRENCY', 3)))
const CACHE_MAX_ENTRIES = Math.floor(envNumber('XIAOYU_HTML_CACHE_MAX_ENTRIES', 24))
const CACHE_MAX_BYTES = Math.floor(envNumber('XIAOYU_HTML_CACHE_MAX_MB', 64) * 1024 * 1024)
const CACHE_ENABLED = CACHE_MAX_ENTRIES > 0 && CACHE_MAX_BYTES > 0

// 四个官方插件各带一份本文件，但同一进程里共享同一个运行实例（一个常驻 Chromium、一份缓存）。
function createRuntime () {
const stats = {
  cacheHits: 0,
  cacheMisses: 0,
  browserStarts: 0,
  browserCrashes: 0,
  retries: 0,
  renders: 0,
}

const cache = new Map() // key -> Buffer（Map 插入顺序即 LRU 顺序）
let cacheBytes = 0

// 外部本地资源（图片、CSS、字体、脚本等）的变更指纹：
// 只看修改时间和大小，不读文件内容；只处理本地引用，跳过 http/data/blob 等。
// CSS 里通过 url()/@import 引用的资源会递归检查。
function localResourceFingerprint (html, baseDir) {
  const records = []
  const seen = new Set()
  const MAX_DEPTH = 4
  const MAX_CSS_BYTES = 1024 * 1024

  const decodeRaw = (raw) => {
    let s = String(raw || '').trim()
    if ((s.startsWith('"') && s.endsWith('"')) || (s.startsWith("'") && s.endsWith("'"))) s = s.slice(1, -1)
    return s.replace(/&amp;/gi, '&')
  }

  const resolveLocal = (raw, base) => {
    let s = decodeRaw(raw)
    if (!s || s.startsWith('#')) return null
    if (/^(?:https?:|data:|blob:|about:|javascript:|mailto:|tel:|\/\/)/i.test(s)) return null
    const cut = s.search(/[?#]/)
    if (cut >= 0) s = s.slice(0, cut)
    if (!s) return null
    try { s = decodeURIComponent(s) } catch {}
    if (/^file:\/\//i.test(s)) {
      try { return path.normalize(fileURLToPath(s)) } catch { return null }
    }
    if (/^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(s)) return null
    if (path.isAbsolute(s)) return path.normalize(s)
    if (!base) return null
    return path.normalize(path.resolve(base, s))
  }

  let scanCss
  const addResource = (raw, base, depth) => {
    const fp = resolveLocal(raw, base)
    if (!fp || seen.has(fp)) return
    seen.add(fp)
    let info = 'missing'
    try {
      const st = fsSync.statSync(fp)
      info = `${st.mtimeMs}:${st.size}`
    } catch {}
    records.push(`${fp}\0${info}`)
    if (depth < MAX_DEPTH && /\.css$/i.test(fp)) {
      try {
        const st = fsSync.statSync(fp)
        if (st.isFile() && st.size <= MAX_CSS_BYTES) {
          const css = fsSync.readFileSync(fp, 'utf8')
          scanCss(css, path.dirname(fp), depth + 1)
        }
      } catch {}
    }
  }

  scanCss = (css, base, depth) => {
    let m
    const urlRe = /url\(\s*(?:"([^"]*)"|'([^']*)'|([^)'"\s]+))\s*\)/gi
    while ((m = urlRe.exec(css))) addResource(m[1] ?? m[2] ?? m[3], base, depth)
    const importRe = /@import\s+(?:url\(\s*)?["']([^"']+)["']/gi
    while ((m = importRe.exec(css))) addResource(m[1], base, depth)
  }

  if (!html || typeof html !== 'string') return ''
  const tagRe = /<(?:link|script|img|source|video|audio|iframe|embed|object|image)\b[^>]*>/gi
  let m
  while ((m = tagRe.exec(html))) {
    const tag = m[0]
    const tagName = tag.slice(1).split(/[\s>]/)[0].toLowerCase()
    const attr = (name) => {
      const re = new RegExp(`\\b${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)'|([^\\s>]+))`, 'i')
      const r = re.exec(tag)
      return r ? (r[1] ?? r[2] ?? r[3]) : null
    }
    if (tagName === 'link') {
      const href = attr('href')
      if (href) addResource(href, baseDir, 0)
    } else if (tagName === 'script') {
      const src = attr('src')
      if (src) addResource(src, baseDir, 0)
    } else if (tagName === 'image') {
      const href = attr('href') || attr('xlink:href')
      if (href) addResource(href, baseDir, 0)
    } else {
      const src = attr('src')
      if (src) addResource(src, baseDir, 0)
      if (tagName === 'video') {
        const poster = attr('poster')
        if (poster) addResource(poster, baseDir, 0)
      }
    }
  }
  const styleRe = /<style\b[^>]*>([\s\S]*?)<\/style>/gi
  while ((m = styleRe.exec(html))) scanCss(m[1], baseDir, 0)
  const styleAttrRe = /\bstyle\s*=\s*(?:"([^"]*)"|'([^']*)')/gi
  while ((m = styleAttrRe.exec(html))) scanCss(m[1] ?? m[2], baseDir, 0)
  return records.join('\n')
}

function cacheKey (html, { width, scale, baseDir }) {
  const resourceKey = localResourceFingerprint(html, baseDir)
  return crypto.createHash('sha256')
    .update(`${width}\0${scale}\0${baseDir || ''}\0${html}\0${resourceKey}`)
    .digest('hex')
}

function cacheGet (key) {
  if (!CACHE_ENABLED) return null
  const hit = cache.get(key)
  if (!hit) return null
  cache.delete(key)
  cache.set(key, hit)
  stats.cacheHits++
  return Buffer.from(hit)
}

function cacheSet (key, buf) {
  if (!CACHE_ENABLED || buf.length > CACHE_MAX_BYTES) return
  if (cache.has(key)) {
    cacheBytes -= cache.get(key).length
    cache.delete(key)
  }
  cache.set(key, Buffer.from(buf))
  cacheBytes += buf.length
  while (cache.size > CACHE_MAX_ENTRIES || cacheBytes > CACHE_MAX_BYTES) {
    const oldest = cache.keys().next().value
    const old = cache.get(oldest)
    cache.delete(oldest)
    cacheBytes -= old.length
  }
}

// ---------- 并发闸门 ----------
let active = 0
const waiters = []

function acquireSlot (timeoutMs) {
  if (active < MAX_CONCURRENCY) {
    active++
    return Promise.resolve(makeRelease())
  }
  return new Promise((resolve, reject) => {
    let settled = false
    const waiter = {
      grant () {
        if (settled) return
        settled = true
        clearTimeout(timer)
        active++
        resolve(makeRelease())
      },
    }
    const timer = setTimeout(() => {
      if (settled) return
      settled = true
      const i = waiters.indexOf(waiter)
      if (i >= 0) waiters.splice(i, 1)
      reject(new Error('截图任务排队超时'))
    }, timeoutMs)
    timer.unref?.()
    waiters.push(waiter)
  })
}

function makeRelease () {
  let released = false
  return () => {
    if (released) return
    released = true
    active--
    const next = waiters.shift()
    if (next) next.grant()
    if (active === 0) {
      if (waiters.length === 0) unrefBrowser(current)
      scheduleIdle()
    }
  }
}

// ---------- 常驻浏览器 ----------
let current = null
let starting = null
let idleTimer = null
let exitHookInstalled = false

function refHandles (browser, on) {
  if (!browser) return
  const fn = on ? 'ref' : 'unref'
  try { browser.child?.[fn]?.() } catch {}
  for (const fd of [3, 4]) {
    try { browser.child?.stdio?.[fd]?.[fn]?.() } catch {}
  }
  try { browser.child?.stderr?.[fn]?.() } catch {}
}

function unrefBrowser (browser) {
  if (!browser) return
  refHandles(browser, false)
}

function installExitHook () {
  if (exitHookInstalled) return
  exitHookInstalled = true
  process.once('exit', () => {
    const b = current
    if (!b) return
    try {
      if (process.platform !== 'win32' && b.child?.pid) process.kill(-b.child.pid, 'SIGKILL')
    } catch {}
    try { b.child?.kill('SIGKILL') } catch {}
    try { fsSync.rmSync(b.tmp, { recursive: true, force: true }) } catch {}
  })
}

function killChild (child) {
  if (!child || child.exitCode !== null || child.signalCode) return
  try {
    if (process.platform !== 'win32' && child.pid) process.kill(-child.pid, 'SIGKILL')
  } catch {}
  try { child.kill('SIGKILL') } catch {}
}

function clearIdle () {
  if (idleTimer) {
    clearTimeout(idleTimer)
    idleTimer = null
  }
}

function scheduleIdle () {
  clearIdle()
  if (!current || active > 0 || waiters.length || IDLE_MS <= 0) return
  idleTimer = setTimeout(() => {
    idleTimer = null
    if (current && active === 0 && waiters.length === 0) {
      dbg('idle recycle')
      destroyBrowser(current, 'idle').catch(() => {})
    }
  }, IDLE_MS)
  idleTimer.unref?.()
}

function destroyBrowser (browser, reason = 'close') {
  if (!browser) return Promise.resolve()
  if (browser.destroyPromise) return browser.destroyPromise
  browser.destroyPromise = (async () => {
    browser.closing = true
    if (current === browser) {
      current = null
      clearIdle()
    }
    try { browser.cdp?.close(new Error(`浏览器已回收（${reason}）`)) } catch {}
    killChild(browser.child)
    await sleep(20).catch(() => {})
    try { browser.child?.stderr?.destroy?.() } catch {}
    await fs.rm(browser.tmp, { recursive: true, force: true, maxRetries: 2 }).catch(() => {})
    try { browser.child?.removeAllListeners?.('exit') } catch {}
    try { browser.child?.removeAllListeners?.('error') } catch {}
  })()
  return browser.destroyPromise
}

// ---------- CDP over pipe ----------
function connectPipe (child) {
  const toChild = child.stdio[3]
  const fromChild = child.stdio[4]
  let seq = 0
  let buf = ''
  let closed = false
  const pending = new Map()
  const closeHandlers = []

  function close (err) {
    if (closed) return
    closed = true
    client.closed = true
    const error = err || new Error('浏览器连接已关闭')
    for (const [id, p] of pending) {
      pending.delete(id)
      clearTimeout(p.timer)
      p.reject(error)
    }
    try { fromChild.destroy() } catch {}
    try { toChild.destroy() } catch {}
    for (const fn of closeHandlers.splice(0)) {
      try { fn() } catch {}
    }
  }

  const client = {
    closed: false,
    close,
    onClose (fn) { if (closed) fn(); else closeHandlers.push(fn) },
    send (method, params = {}, sessionId, timeoutMs = 15000) {
      if (closed) return Promise.reject(new Error('浏览器连接已关闭'))
      const id = ++seq
      return new Promise((resolve, reject) => {
        const timer = setTimeout(() => {
          if (pending.delete(id)) reject(new Error(`Chromium ${method} 超时`))
        }, timeoutMs)
        timer.unref?.()
        pending.set(id, {
          method,
          timer,
          resolve: (v) => { clearTimeout(timer); resolve(v) },
          reject: (e) => { clearTimeout(timer); reject(e) },
        })
        try {
          toChild.write(JSON.stringify({ id, method, params, ...(sessionId ? { sessionId } : {}) }) + '\0')
        } catch (err) {
          pending.delete(id)
          clearTimeout(timer)
          reject(err)
        }
      })
    },
  }

  fromChild.setEncoding('utf8')
  fromChild.on('data', (chunk) => {
    buf += chunk
    let idx
    while ((idx = buf.indexOf('\0')) >= 0) {
      const raw = buf.slice(0, idx)
      buf = buf.slice(idx + 1)
      if (!raw) continue
      let msg
      try { msg = JSON.parse(raw) } catch { continue }
      if (!msg.id || !pending.has(msg.id)) continue
      const p = pending.get(msg.id)
      pending.delete(msg.id)
      clearTimeout(p.timer)
      if (msg.error) {
        const err = new Error(`${p.method}: ${msg.error.message || 'CDP error'}`)
        err.cdpCode = msg.error.code
        p.reject(err)
      } else {
        p.resolve(msg.result || {})
      }
    }
  })
  const onGone = () => close(new Error('浏览器连接已断开'))
  fromChild.on('end', onGone)
  fromChild.on('close', onGone)
  fromChild.on('error', onGone)
  toChild.on('error', onGone)
  toChild.on('close', onGone)
  return client
}

async function launchBrowser (timeoutMs) {
  const tmp = await fs.mkdtemp(path.join(os.tmpdir(), 'xiaoyu-shot-browser-'))
  const profile = path.join(tmp, 'profile')
  await fs.mkdir(profile, { recursive: true })
  const bin = findChrome()
  let realBin = bin
  try { realBin = fsSync.realpathSync(bin) } catch {}
  const headlessShell = realBin.includes('headless-shell')
  const args = [
    ...(headlessShell ? [] : ['--headless=new']),
    '--no-sandbox', '--disable-gpu', '--disable-dev-shm-usage',
    '--remote-debugging-pipe',
    '--no-first-run', '--no-default-browser-check',
    '--disable-extensions', '--disable-component-update',
    '--disable-background-networking', '--disable-sync',
    '--disable-default-apps', '--disable-translate',
    '--disable-features=Translate,BackForwardCache,AcceptCHFrame,MediaRouter,OptimizationHints',
    '--disable-background-timer-throttling', '--disable-backgrounding-occluded-windows',
    '--disable-renderer-backgrounding', '--hide-scrollbars', '--mute-audio',
    '--disable-breakpad', '--metrics-recording-only', '--password-store=basic',
    '--window-size=1200,1200',
    `--user-data-dir=${profile}`,
    'about:blank',
  ]
  if (process.env.HTTPS_PROXY) args.push(`--proxy-server=${process.env.HTTPS_PROXY}`)

  let child
  try {
    child = spawn(bin, args, {
      stdio: ['ignore', 'ignore', 'pipe', 'pipe', 'pipe'],
      detached: process.platform !== 'win32',
    })
  } catch (err) {
    await fs.rm(tmp, { recursive: true, force: true }).catch(() => {})
    const e = new Error(`浏览器启动失败 (${err?.message || err})`)
    e.launchFailure = true
    throw e
  }
  installExitHook()
  let stderr = ''
  child.stderr?.setEncoding?.('utf8')
  child.stderr?.on('data', (d) => { stderr = (stderr + d).slice(-4000) })
  child.stderr?.on('error', () => {})
  const cdp = connectPipe(child)
  const browser = {
    child,
    cdp,
    tmp,
    profile,
    bin,
    exited: false,
    closing: false,
    launchError: null,
    destroyPromise: null,
    stderr: () => stderr,
  }
  child.on('exit', (code, signal) => {
    browser.exited = true
    browser.exitInfo = `${code ?? signal ?? 'unknown'}`
    cdp.close(new Error(`Chromium 退出 (${browser.exitInfo})`))
    if (!browser.closing) {
      stats.browserCrashes++
      dbg('browser crash', browser.exitInfo)
    }
    if (current === browser) {
      current = null
      clearIdle()
    }
    try {
      if (process.platform !== 'win32' && child.pid) process.kill(-child.pid, 'SIGKILL')
    } catch {}
    try { fsSync.rmSync(tmp, { recursive: true, force: true }) } catch {}
  })
  child.on('error', (err) => {
    browser.launchError = err
    browser.exited = true
    cdp.close(new Error(`浏览器启动失败 (${err?.code || err?.message || err})`))
    if (current === browser) {
      current = null
      clearIdle()
    }
    try {
      if (process.platform !== 'win32' && child.pid) process.kill(-child.pid, 'SIGKILL')
    } catch {}
    try { fsSync.rmSync(tmp, { recursive: true, force: true }) } catch {}
  })

  try {
    await cdp.send('Browser.getVersion', {}, null, Math.max(500, timeoutMs))
    stats.browserStarts++
    dbg('browser started', child.pid, bin)
    return browser
  } catch (err) {
    const e = new Error(
      browser.launchError?.code === 'ENOENT'
        ? `找不到可用的 Chromium（${bin}）。${CHROMIUM_MISSING_HINT}`
        : `浏览器启动失败 (${stderr.trim().split('\n').slice(-1)[0] || err?.message || err})`,
    )
    e.launchFailure = true
    await destroyBrowser(browser, 'launch-fail')
    throw e
  }
}

async function ensureBrowser (timeoutMs) {
  if (current && !current.closing && !current.exited && !current.cdp.closed) {
    clearIdle()
    refHandles(current, true)
    return current
  }
  if (starting) {
    const b = await starting
    clearIdle()
    refHandles(b, true)
    return b
  }
  if (current) {
    const stale = current
    await destroyBrowser(stale, 'stale')
  }
  starting = launchBrowser(timeoutMs).then((b) => {
    if (current && current !== b) destroyBrowser(current, 'replaced').catch(() => {})
    current = b
    return b
  }).finally(() => { starting = null })
  const b = await starting
  refHandles(b, true)
  return b
}

const PAGE_EVAL = `(async()=>{
  try{await document.fonts.ready}catch{}
  try{await Promise.all([...document.images].map(x=>x.complete?Promise.resolve():new Promise(r=>{x.onload=x.onerror=()=>r()}))) }catch{}
  const f=document.querySelector('.frame');
  const height=f?Math.ceil(f.getBoundingClientRect().bottom+window.scrollY):Math.ceil(Math.max(document.body?.scrollHeight||0,document.documentElement?.scrollHeight||0,200));
  const pending=[...document.images].filter(x=>!x.complete).length;
  return JSON.stringify({state:document.readyState,height,pending});
})()`

async function captureWithBrowser (browser, htmlFile, width, scale, timeoutMs) {
  const deadline = Date.now() + Math.max(500, timeoutMs)
  const send = (method, params = {}, sessionId) => {
    const left = deadline - Date.now()
    if (left <= 0) return Promise.reject(new Error(`Chromium ${method} 超时`))
    return browser.cdp.send(method, params, sessionId, left)
  }
  const { targetId } = await send('Target.createTarget', { url: 'about:blank' })
  try {
    const { sessionId } = await send('Target.attachToTarget', { targetId, flatten: true })
    const sess = (method, params) => send(method, params, sessionId)
    await sess('Page.enable')
    await sess('Runtime.enable')
    try { await sess('Emulation.setDefaultBackgroundColorOverride', { color: { r: 0, g: 0, b: 0, a: 0 } }) } catch {}
    await sess('Emulation.setDeviceMetricsOverride', { width, height: 1200, deviceScaleFactor: 1, mobile: false })
    await sess('Page.navigate', { url: `file://${htmlFile}` })

    let height = 0
    const pageDeadline = Math.min(deadline, Date.now() + 15000)
    for (let i = 0; Date.now() < pageDeadline; i++) {
      await sleep(i === 0 ? 20 : 35)
      if (Date.now() >= pageDeadline) break
      const res = await sess('Runtime.evaluate', { expression: PAGE_EVAL, awaitPromise: true, returnByValue: true })
      let state = null
      try { state = JSON.parse(res?.result?.value) } catch {}
      if (!state) continue
      height = Number(state.height) || 0
      if (state.state === 'complete' && height >= 100 && !state.pending) break
    }
    if (height < 100) {
      const err = new Error('卡片内容没有渲染出来')
      err.nonRetryable = true
      throw err
    }
    // 字体和图片就绪后让浏览器完成一次绘制即可，不再固定等 150ms
    await sleep(50)
    const params = { format: 'png', fromSurface: true, captureBeyondViewport: true, clip: { x: 0, y: 0, width, height, scale } }
    let shot
    try {
      shot = await sess('Page.captureScreenshot', { ...params, optimizeForSpeed: true })
    } catch (err) {
      if (/optimizeForSpeed|Invalid parameters|not supported/i.test(String(err?.message))) {
        shot = await sess('Page.captureScreenshot', params)
      } else {
        throw err
      }
    }
    if (!shot?.data) throw new Error('Chromium 没有返回截图数据')
    return Buffer.from(shot.data, 'base64')
  } finally {
    try { await send('Target.closeTarget', { targetId }) } catch {}
  }
}

/**
 * 用无头 Chromium 把 HTML 卡面按 2x 截成透明 PNG。
 * 常驻复用一个浏览器实例；崩溃、断连或超时会自动回收并重试一次。
 * 相同内容命中内存 LRU 缓存时直接返回上次的 PNG。
 */
async function screenshotHtml (html, { width = 600, scale = 2, baseDir, timeoutMs = 45000 } = {}) {
  if (process.env.XIAOYU_DISABLE_HTML_CARD === '1') throw new Error('HTML 渲染已关闭')
  let doc = html
  if (!doc.includes('<meta charset') && !doc.includes('<meta http-equiv')) {
    doc = doc.replace(/^<!DOCTYPE html>/i, '<!DOCTYPE html><meta charset="utf-8">')
  }
  const key = cacheKey(doc, { width, scale, baseDir })
  const cached = cacheGet(key)
  if (cached) {
    dbg('cache hit')
    return cached
  }
  stats.cacheMisses++
  const release = await acquireSlot(timeoutMs)
  let tmp
  try {
    tmp = await fs.mkdtemp(path.join(os.tmpdir(), 'xiaoyu-shot-'))
    const htmlFile = path.join(tmp, 'card.html')
    await fs.writeFile(htmlFile, doc, 'utf8')
    let lastErr
    for (let attempt = 0; attempt < 2; attempt++) {
      let browser = null
      try {
        if (attempt > 0) stats.retries++
        browser = await ensureBrowser(timeoutMs)
        clearIdle()
        const png = await captureWithBrowser(browser, htmlFile, width, scale, timeoutMs)
        stats.renders++
        cacheSet(key, png)
        dbg('rendered', png.length, 'bytes')
        return png
      } catch (err) {
        lastErr = err
        const retryable = !err?.nonRetryable && !err?.launchFailure
        if (retryable && browser) await destroyBrowser(browser, 'error')
        if (!retryable) break
      }
    }
    throw lastErr
  } finally {
    await fs.rm(tmp, { recursive: true, force: true }).catch(() => {})
    release()
  }
}

function getShotStats () {
  return {
    ...stats,
    browserPid: current?.child?.pid || null,
    browserRunning: Boolean(current && !current.exited && !current.closing),
    browserCrashes: stats.browserCrashes,
    cacheEntries: cache.size,
    cacheBytes,
    active,
    queued: waiters.length,
    maxConcurrency: MAX_CONCURRENCY,
    idleMs: IDLE_MS,
  }
}

async function shutdownShot () {
  clearIdle()
  if (starting) {
    try { await starting } catch {}
  }
  if (current) await destroyBrowser(current, 'shutdown')
}

return { screenshotHtml, getShotStats, shutdownShot }
}

const RUNTIME_KEY = Symbol.for('xiaoyu-bot.html-shot.runtime.v2')
let runtime
try { runtime = globalThis[RUNTIME_KEY] } catch {}
if (!runtime) {
  runtime = createRuntime()
  try { globalThis[RUNTIME_KEY] = runtime } catch {}
}

export const screenshotHtml = runtime.screenshotHtml
export const getShotStats = runtime.getShotStats
export const shutdownShot = runtime.shutdownShot
