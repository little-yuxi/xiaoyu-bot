import { spawn } from 'node:child_process'
import fsSync from 'node:fs'
import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import crypto from 'node:crypto'
import { pathToFileURL } from 'node:url'

function findChrome () {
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

function connect (url) {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(url)
    const pending = new Map()
    let seq = 0
    ws.addEventListener('open', () => resolve({
      send (method, params = {}, sessionId) {
        const id = ++seq
        return new Promise((res, rej) => {
          pending.set(id, { res, rej, method })
          ws.send(JSON.stringify({ id, method, params, ...(sessionId ? { sessionId } : {}) }))
        })
      },
      close: () => ws.close(),
    }))
    ws.addEventListener('message', (ev) => {
      let msg
      try { msg = JSON.parse(String(ev.data)) } catch { return }
      if (msg.id && pending.has(msg.id)) {
        const p = pending.get(msg.id)
        pending.delete(msg.id)
        if (msg.error) p.rej(new Error(`${p.method}: ${msg.error.message || 'CDP error'}`))
        else p.res(msg.result)
      }
    })
    ws.addEventListener('error', () => reject(new Error('浏览器调试连接没连上')))
  })
}

/**
 * 用无头 Chromium 把 HTML 卡面按 2x 截成透明 PNG。
 * 不依赖任何 npm 包；需要宿主安装 chromium / google-chrome。
 */
export async function screenshotHtml (html, { width = 600, scale = 2, baseDir, timeoutMs = 45000 } = {}) {
  const dbg = (...a) => { if (process.env.XIAOYU_DEBUG) console.error('[shot]', ...a) }
  if (process.env.XIAOYU_DISABLE_HTML_CARD === '1') throw new Error('HTML 渲染已关闭')
  const tmp = await fs.mkdtemp(path.join(os.tmpdir(), 'xiaoyu-shot-'))
  const htmlFile = path.join(tmp, 'card.html')
  const profile = path.join(tmp, 'profile')
  await fs.mkdir(profile, { recursive: true })
  try {
    let doc = html
    if (!doc.includes('<meta charset') && !doc.includes('<meta http-equiv')) doc = doc.replace(/^<!DOCTYPE html>/i, '<!DOCTYPE html><meta charset="utf-8">')
    await fs.writeFile(htmlFile, doc, 'utf8')
    const bin = findChrome()
    let realBin = bin
    try { realBin = fsSync.realpathSync(bin) } catch {}
    const headlessShell = realBin.includes('headless-shell')
    const args = [
      ...(headlessShell ? [] : ['--headless=new']),
      '--no-sandbox', '--disable-gpu', '--disable-dev-shm-usage',
      '--remote-debugging-port=0', `--user-data-dir=${profile}`,
      `--window-size=${width},1200`,
      'about:blank',
    ]
    if (process.env.HTTPS_PROXY) args.push(`--proxy-server=${process.env.HTTPS_PROXY}`)
    const child = spawn(bin, args, { stdio: ['ignore', 'ignore', 'pipe'] })
    let stderr = ''
    const wsUrl = await new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error(`浏览器没有响应（${stderr.slice(-200)}）`)), timeoutMs)
      child.stderr.on('data', (buf) => {
        stderr += String(buf)
        const m = /DevTools listening on (ws:\/\/\S+)/.exec(stderr)
        if (m) { clearTimeout(timer); resolve(m[1]) }
      })
      child.on('exit', (code) => { clearTimeout(timer); reject(new Error(`浏览器启动失败 (${code})`)) })
    })
    dbg('browser ws', wsUrl)
    let pageCdp
    try {
      const port = new URL(wsUrl).port
      let pageInfo
      for (let i = 0; i < 50 && !pageInfo; i++) {
        try {
          const list = await (await fetch(`http://127.0.0.1:${port}/json/list`)).json()
          pageInfo = list.find(t => t.type === 'page' && t.webSocketDebuggerUrl)
        } catch {}
        if (!pageInfo) await new Promise(r => setTimeout(r, 100))
      }
      if (!pageInfo) throw new Error('浏览器没有可用的页面')
      pageCdp = await connect(pageInfo.webSocketDebuggerUrl)
      dbg('page connected')
      const send = (method, params) => pageCdp.send(method, params)
      await send('Page.enable')
      await send('Runtime.enable')
      try { await send('Emulation.setDefaultBackgroundColorOverride', { color: { r: 0, g: 0, b: 0, a: 0 } }) } catch {}
      dbg('enabled')
      dbg('navigate', htmlFile)
      const nav = await send('Page.navigate', { url: `file://${htmlFile}` })
      dbg('navigated', JSON.stringify(nav))
      // 等字体与卡片内图片都就绪，再由页面自己报告高度
      let height = 0
      for (let i = 0; i < 120; i++) {
        await new Promise(r => setTimeout(r, 100))
        const res = await send('Runtime.evaluate', {
          expression: `(async()=>{try{await document.fonts.ready}catch{};try{await Promise.all([...document.images].map(x=>x.complete?Promise.resolve():new Promise(r=>{x.onload=x.onerror=()=>r()})))}catch{};const f=document.querySelector('.frame');if(f){const r=f.getBoundingClientRect();return Math.ceil(r.bottom+window.scrollY)}return Math.ceil(Math.max(document.body.scrollHeight||0,document.documentElement.scrollHeight||0,200))})()`,
          awaitPromise: true,
          returnByValue: true,
        })
        const state = await send('Runtime.evaluate', { expression: `document.readyState`, returnByValue: true })
        height = Number(res?.result?.value) || 0
        if (i < 2) dbg('wait', i, height, state?.result?.value, JSON.stringify(res).slice(0, 300))
        if (state?.result?.value === 'complete' && height >= 200) {
          const imgs = await send('Runtime.evaluate', {
            expression: `[...document.images].filter(x=>!x.complete).length`,
            returnByValue: true,
          })
          if (!Number(imgs?.result?.value)) break
        }
      }
      if (height < 100) throw new Error('卡片内容没有渲染出来')
      await new Promise(r => setTimeout(r, 150))
      const shot = await send('Page.captureScreenshot', {
        format: 'png', fromSurface: true, captureBeyondViewport: true,
        clip: { x: 0, y: 0, width, height, scale },
      })
      dbg('shot done')
      return Buffer.from(shot.data, 'base64')
    } finally {
      pageCdp?.close()
      child.kill('SIGKILL')
    }
  } finally {
    await fs.rm(tmp, { recursive: true, force: true }).catch(() => {})
  }
}
