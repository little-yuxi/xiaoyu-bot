import crypto from 'node:crypto'
import {
  createQrLogin,
  queryQrLogin,
  queryRoles,
  normCookie,
  makeAuthCookie,
  signAccount,
} from './miyoushe/mihoyo.mjs'
import { renderQrPng } from './miyoushe/qr.mjs'
import { renderGachaCard, renderSrGachaCard, renderZzzGachaCard } from './miyoushe/gacha-render.mjs'
import { resolvePoolArg, loadGachaOverview, loadGachaPool } from './miyoushe/gacha.mjs'
import { resolveSrPoolArg, loadSrGachaOverview, loadSrGachaPool } from './miyoushe/gacha-sr.mjs'
import { resolveZzzPoolArg, loadZzzGachaOverview, loadZzzGachaPool } from './miyoushe/gacha-zzz.mjs'
import { loadGsNamecard } from './miyoushe/namecard.mjs'
import { renderGsNamecard } from './miyoushe/namecard-render.mjs'
import { renderGsNamecardHtml } from './miyoushe/namecard-html.mjs'
import { loadHygNamecard } from './miyoushe/hyg-namecard.mjs'
import { renderHygNamecard } from './miyoushe/hyg-namecard-render.mjs'
import { renderHygNamecardHtml } from './miyoushe/hyg-namecard-html.mjs'
import { loadHsrNamecard } from './miyoushe/hsr-namecard.mjs'
import { renderHsrNamecard } from './miyoushe/hsr-namecard-render.mjs'
import { renderHsrNamecardHtml } from './miyoushe/hsr-namecard-html.mjs'
import { loadZzzNamecard } from './miyoushe/zzz-namecard.mjs'
import { renderZzzNamecard } from './miyoushe/zzz-namecard-render.mjs'
import { renderZzzNamecardHtml } from './miyoushe/zzz-namecard-html.mjs'
import { loadGsAbyss } from './miyoushe/gs-abyss.mjs'
import { renderGsAbyss, buildGsAbyssView } from './miyoushe/gs-abyss-render.mjs'
import { loadGsEndgame, normalizeGsEndgamePeriod } from './miyoushe/gs-endgame.mjs'
import { renderGsEndgame, buildGsEndgameView } from './miyoushe/gs-endgame-render.mjs'
import { loadHsrEndgame, normalizeHsrEndgamePeriod, HSR_ENDGAME_MODES } from './miyoushe/hsr-endgame.mjs'
import { renderHsrEndgame, buildHsrEndgameView } from './miyoushe/hsr-endgame-render.mjs'
import { loadZzzAbyss, normalizeZzzAbyssPeriod } from './miyoushe/zzz-abyss.mjs'
import { renderZzzAbyss, buildZzzAbyssView } from './miyoushe/zzz-abyss-render.mjs'
import { loadZzzEndgame, normalizeZzzEndgamePeriod, ZZZ_ENDGAME_MODES } from './miyoushe/zzz-endgame.mjs'
import { renderZzzEndgameHtml } from './miyoushe/zzz-endgame-html.mjs'
import { loadZzzMore, normalizeZzzMorePeriod, ZZZ_MORE_MODES } from './miyoushe/zzz-more.mjs'
import { renderZzzMoreHtml } from './miyoushe/zzz-more-html.mjs'
import { loadGsProfile, parseGsProfileRequest } from './miyoushe/gs-profile.mjs'
import { renderGsProfileHtml } from './miyoushe/gs-profile-html.mjs'
import { loadSrProfile, parseSrProfileRequest } from './miyoushe/sr-profile.mjs'
import { renderSrProfileHtml } from './miyoushe/sr-profile-html.mjs'
import { loadZzzProfile, parseZzzProfileRequest } from './miyoushe/zzz-profile.mjs'
import { renderZzzProfileHtml } from './miyoushe/zzz-profile-html.mjs'
import { renderEndgameHtml } from './miyoushe/endgame-html.mjs'
import { renderGachaHtml } from './miyoushe/gacha-html.mjs'
import { loadStamina, formatDuration, isLoginErrorText, shanghaiDate, STAMINA_ALERT_SECONDS } from './miyoushe/note.mjs'
import { buildStaminaView, renderStaminaCard, staminaText } from './miyoushe/stamina-html.mjs'
import { parseSignLines, buildSignView, renderSignCard } from './miyoushe/sign-html.mjs'
import { cookiesPageHtml } from './miyoushe/cookies-page.mjs'

const BINDING_PREFIX = 'binding:'
const renderGsNamecardCard = async (card) => {
  try {
    return await renderGsNamecardHtml(card)
  } catch {
    return renderGsNamecard(card)
  }
}
const renderHsrNamecardCard = async (card) => {
  try {
    return await renderHsrNamecardHtml(card)
  } catch {
    return renderHsrNamecard(card)
  }
}
const renderZzzNamecardCard = async (card) => {
  try {
    return await renderZzzNamecardHtml(card)
  } catch {
    return renderZzzNamecard(card)
  }
}
const renderHygNamecardCard = async (card) => {
  try {
    return await renderHygNamecardHtml(card)
  } catch {
    return renderHygNamecard(card)
  }
}
const renderWithEndgameHtml = async (card, buildView, fallback) => {
  try {
    return await renderEndgameHtml(card, buildView(card))
  } catch {
    return fallback(card)
  }
}
const renderGachaCardWithHtml = async (card, game, fallback) => {
  try {
    return await renderGachaHtml(card, { game })
  } catch {
    return fallback(card)
  }
}
const renderZzzEndgameCard = async (card) => renderZzzEndgameHtml(card)
const activeControllers = new Set()
const DEFAULTS = { pollIntervalMs: 3000, pollMax: 102, qrTtlMs: 300000, qrPixelSize: 720 }
const FEATURE_PREFIX = 'feature:'
const AUTO_SIGN_POLL_MS = 10 * 60 * 1000
const STAMINA_POLL_MS = 30 * 60 * 1000

export function bindingKey (userId) {
  return BINDING_PREFIX + String(userId)
}

export function featureKey (userId) {
  return FEATURE_PREFIX + String(userId)
}

function privateMessage (message) {
  return !message?.groupId
}

function cookieLike (text) {
  return /(?:stoken|ltoken)[a-z0-9_]*\s*[=:]/i.test(String(text || '')) && String(text || '').includes('=')
}

function bareText (text) {
  return String(text || '').trim().replace(/^[^\p{L}\p{N}]+/u, '')
}

function errorText (err, fallback) {
  const msg = String(err?.message || '').trim()
  return msg && msg.length <= 180 ? msg : fallback
}

function configOf (ctx) {
  const c = { ...DEFAULTS, ...(ctx?.config || {}) }
  return {
    pollIntervalMs: Math.max(1, Number.isFinite(Number(c.pollIntervalMs)) ? Number(c.pollIntervalMs) : DEFAULTS.pollIntervalMs),
    pollMax: Math.max(1, Number.isFinite(Number(c.pollMax)) ? Math.floor(Number(c.pollMax)) : DEFAULTS.pollMax),
    qrTtlMs: Math.max(1000, Number.isFinite(Number(c.qrTtlMs)) ? Number(c.qrTtlMs) : DEFAULTS.qrTtlMs),
    qrPixelSize: Math.max(160, Math.min(1600, Number.isFinite(Number(c.qrPixelSize)) ? Number(c.qrPixelSize) : DEFAULTS.qrPixelSize)),
  }
}

function bindSuccessText (role, isPrivate) {
  if (isPrivate) {
    return `绑定成功啦～ 原神角色：${role.nickname || '旅行者'}（UID ${role.uid}）\nCookie 只保存在小鱼这里，不会在群里发出来，也不会写进日志哦。`
  }
  return '绑定成功啦～ 米游社账号已经绑定到这个 QQ 啦。\nCookie 只保存在小鱼这里，不在群里发出来哦～'
}

export default {
  async setup (ctx) {
    const cfg = configOf(ctx)
    const sessions = new Map()
    const signing = new Set()
    const gachaing = new Set()
    const profiling = new Set()
    const staminaing = new Set()

    const argOnOff = (args) => {
      const s = String(args || '').trim().toLowerCase()
      if (['开', '开启', '打开', '启用', 'on', 'enable', '1'].includes(s)) return true
      if (['关', '关闭', '停用', '关掉', 'off', 'disable', '0'].includes(s)) return false
      return null
    }

    const featureOf = async (userId) => (await ctx.storage.get(featureKey(userId))) || {}

    const patchFeature = async (userId, patch) => {
      const next = { ...(await featureOf(userId)), ...patch, updatedAt: new Date().toISOString() }
      await ctx.storage.set(featureKey(userId), next)
      return next
    }

    const checkKey = (userId) => `cookie-check:${String(userId)}`
    const alertKey = (userId) => `stamina-alert:${String(userId)}`
    const noticeKey = (userId) => `stamina-notice:${String(userId)}`
    const signDayKey = (userId) => `auto-sign-day:${String(userId)}`

    const setCheck = async (userId, ok, message) => {
      try {
        await ctx.storage.set(checkKey(userId), { at: new Date().toISOString(), ok: Boolean(ok), message: String(message || '') })
      } catch {}
    }

    const clearNoteCaches = async (userId) => {
      for (const key of [`cache:full-cookie:${userId}`, `cache:roles:${userId}`, checkKey(userId), alertKey(userId), noticeKey(userId), signDayKey(userId)]) {
        try { await ctx.storage.delete(key) } catch {}
      }
    }

    const recordNoteCheck = async (userId, games) => {
      const ok = games.some((g) => g.ok)
      const loginErr = games.some((g) => !g.ok && !g.skip && isLoginErrorText(g.error))
      if (ok) await setCheck(userId, true, '体力查询正常')
      else if (loginErr) await setCheck(userId, false, '登录态过期了，要重新绑定')
    }

    const cancelSession = (userId) => {
      const s = sessions.get(String(userId))
      if (!s) return
      s.cancel()
      sessions.delete(String(userId))
    }

    const clearGachaCache = async (userId) => {
      const prefix = `gacha:v1:${encodeURIComponent(String(userId))}:`
      const keys = await ctx.storage.keys()
      for (const key of keys) {
        if (String(key).startsWith(prefix)) ctx.storage.delete(key)
      }
    }

    const persistBinding = async (userId, rawCookie, meta = {}) => {
      const parsed = normCookie(rawCookie)
      if (!parsed.raw || !parsed.parts || !Object.keys(parsed.parts).length) {
        throw new Error('没看到有效的 Cookie，请把米游社登录后的完整 Cookie 复制过来再试～')
      }
      const auth = makeAuthCookie(parsed.parts)
      const role = await queryRoles(ctx, parsed.raw)
      const old = await ctx.storage.get(bindingKey(userId))
      const binding = {
        uid: role.uid,
        nickname: role.nickname,
        region: role.region,
        ck: auth.cookie,
        deviceId: crypto.randomUUID(),
        boundAt: new Date().toISOString(),
        qqName: String(meta.qqName || old?.qqName || '').trim(),
      }
      await clearGachaCache(userId)
      await clearNoteCaches(userId)
      await ctx.storage.set(bindingKey(userId), binding)
      return { ...role, binding }
    }

    const bindAndReply = async (message, rawCookie) => {
      const userId = String(message.userId || '')
      try {
        const role = await persistBinding(userId, rawCookie, { qqName: message?.nickname })
        await ctx.reply(message, bindSuccessText(role, privateMessage(message)))
      } catch (err) {
        await ctx.reply(message, errorText(err, 'Cookie 无效或过期啦，重新获取完整 Cookie 再私聊发给小鱼～'))
      }
    }

    const startQr = async (message, intro) => {
      const userId = String(message.userId || '')
      if (!userId) return
      if (sessions.has(userId)) {
        await ctx.reply(message, '刚才的二维码还在等着扫呢～ 扫那张就行；也可以把完整 Cookie（含 stoken）私聊发给小鱼，收到会自动绑定。')
        return
      }
      let qr
      try {
        qr = await createQrLogin(ctx)
      } catch (err) {
        await ctx.reply(message, errorText(err, '二维码没生成出来，稍后再试试～'))
        return
      }
      let png
      try {
        png = renderQrPng(qr.url, { size: cfg.qrPixelSize })
      } catch {
        await ctx.reply(message, '二维码图片没画出来，稍后再试试～')
        return
      }
      const text = intro || (privateMessage(message)
        ? '可以扫这张二维码绑定，也可以把米游社登录后的完整 Cookie（要含 stoken）直接发在这里～ 两种方式都可以；Cookie 只保存在小鱼这里，不在群里发哦。'
        : '二维码只给发指令的本人扫哦～ 也可以在私聊里把完整 Cookie（含 stoken）发给小鱼，收到会自动绑定～')
      await ctx.reply(message, text)
      await ctx.sendImage(message, { filename: 'miyoushe-qr.png', buffer: png.buffer, contentType: 'image/png' })
      startPoll(message, qr)
    }

    const startPoll = (message, qr) => {
      const userId = String(message.userId || '')
      if (sessions.has(userId)) return
      const session = {
        cancelled: false,
        finished: false,
        chatId: message.chatId,
        timer: null,
        wake: null,
        cancel () {
          if (this.cancelled) return
          this.cancelled = true
          if (this.wake) this.wake()
        },
        sleep (ms) {
          return new Promise((resolve) => {
            this.wake = () => { clearTimeout(this.timer); this.timer = null; this.wake = null; resolve() }
            this.timer = setTimeout(() => { this.timer = null; this.wake = null; resolve() }, ms)
          })
        },
      }
      sessions.set(userId, session)
      activeControllers.add(session)
      const startedAt = Date.now()
      const { pollIntervalMs, pollMax, qrTtlMs } = cfg
      const expiredText = '二维码过期啦～ 重新发一次「~扫码绑定」就行；也可以把完整 Cookie（含 stoken）私聊发给小鱼，收到会自动绑定。'

      const loop = async () => {
        let scanned = false
        let errors = 0
        try {
          for (let i = 0; i < pollMax; i++) {
            await session.sleep(pollIntervalMs)
            if (session.cancelled) return
            if (Date.now() - startedAt > qrTtlMs) {
              await ctx.reply(message, expiredText)
              return
            }
            let result
            try {
              result = await queryQrLogin(ctx, qr)
            } catch (err) {
              if (err?.fatal) {
                await ctx.reply(message, errorText(err, '扫码绑定出了点小状况，稍后再试试～'))
                return
              }
              errors++
              if (errors >= 3) {
                await ctx.reply(message, errorText(err, '扫码绑定出了点小状况，稍后再试试～'))
                return
              }
              continue
            }
            if (session.cancelled) return
            if (result.status === 'expired') {
              await ctx.reply(message, expiredText)
              return
            }
            if (result.status === 'scanned') {
              if (!scanned) {
                scanned = true
                await ctx.reply(message, '扫到啦～ 在手机上点一下「确认登录」就好')
              }
              continue
            }
            if (result.status === 'confirmed') {
              try {
                const role = await persistBinding(userId, result.cookie, { qqName: message?.nickname })
                await ctx.reply(message, bindSuccessText(role, privateMessage(message)))
              } catch (err) {
                await ctx.reply(message, errorText(err, '扫码绑定没成功，稍后再试试～'))
              }
              return
            }
          }
          await ctx.reply(message, expiredText)
        } finally {
          session.finished = true
          if (sessions.get(userId) === session) sessions.delete(userId)
          activeControllers.delete(session)
        }
      }
      void loop()
    }

    const sendSignCard = async (message, text, owner) => {
      try {
        const rows = parseSignLines(text)
        if (!rows.length) return
        const png = await renderSignCard(buildSignView({ owner, rows }))
        await ctx.sendImage(message, { filename: '签到便笺.png', buffer: png, contentType: 'image/png' })
      } catch {}
    }

    ctx.on('message', async (message) => {
      const text = String(message?.text || '').trim()
      if (!text || !cookieLike(text)) return
      const bare = bareText(text)
      if (/^(?:扫码绑定|解除绑定|签到)(?:\s|$)/.test(bare)) return
      if (!privateMessage(message)) {
        await ctx.reply(message, 'Cookie 不要发在群里哦！快撤回，然后私聊发给小鱼～')
        return
      }
      cancelSession(message.userId)
      await bindAndReply(message, text)
    })

    const gsNamecard = async (message, targetRaw) => {
      const userId = String(message.userId || '')
      if (!userId) return
      const target = String(targetRaw || '').trim().split(/\s+/)[0] || ''
      if (target && !/^\d{9}$/.test(target)) {
        await ctx.reply(message, 'UID 好像写得不对哦～ 应该是 9 位数字～')
        return
      }
      if (gachaing.has(userId)) {
        await ctx.reply(message, '小鱼还在查米游社数据呢，等这轮弄完啦～')
        return
      }
      gachaing.add(userId)
      try {
        const binding = await ctx.storage.get(bindingKey(userId))
        if (!binding || !binding.ck || !binding.uid) {
          await startQr(message, '诶嘿～ 你还没有绑定米游社 Cookie 呢，先扫一下这张二维码绑定吧（只给本人扫哦）～ 也可以把完整 Cookie（含 stoken）私聊发给小鱼，收到会自动绑定～')
          return
        }
        await ctx.reply(message, target ? `小鱼去看看 UID ${target} 的原神名片，稍等一下～` : '小鱼去找找你的原神旅人名片，稍等一下～')
        const card = await loadGsNamecard(ctx, binding, { targetUid: target || undefined, generatedAt: new Date().toISOString() })
        const png = await renderGsNamecardCard(card)
        await ctx.sendImage(message, {
          filename: target ? `原神名片-${target}.png` : '原神名片.png',
          buffer: png,
          contentType: 'image/png',
        })
      } catch (err) {
        await ctx.reply(message, errorText(err, '原神名片没查成，稍后再试试～'))
      } finally {
        gachaing.delete(userId)
      }
    }

    ctx.on('message', async (message) => {
      const bare = bareText(message?.text).trim()
      const m = /^原神(?:名片|卡片)?(\d{9})$/.exec(bare)
      if (!m) return
      await gsNamecard(message, m[1])
    })

    const gsAbyss = async (message, argRaw) => {
      const userId = String(message.userId || '')
      if (!userId) return
      const arg = String(argRaw || '').trim().split(/\s+/)[0] || ''
      let period = 'current'
      if (arg) {
        const v = arg.toLowerCase()
        if (v === '本期' || v === '当前' || v === 'current' || v === '1') period = 'current'
        else if (v === '上期' || v === '历史' || v === 'prev' || v === 'previous' || v === 'history' || v === '2') period = 'prev'
        else {
          await ctx.reply(message, '深渊记录只分本期和上期哦，可以发：~原神深渊 / ~原神深渊 上期')
          return
        }
      }
      if (gachaing.has(userId)) {
        await ctx.reply(message, '还在翻上一条深渊战绩，等小鱼一下下～')
        return
      }
      gachaing.add(userId)
      try {
        const binding = await ctx.storage.get(bindingKey(userId))
        if (!binding || !binding.ck || !binding.uid) {
          await startQr(message, '诶嘿～ 你还没有绑定米游社 Cookie 呢，先扫一下这张二维码绑定吧（只给本人扫哦）～ 也可以把完整 Cookie（含 stoken）私聊发给小鱼，收到会自动绑定～')
          return
        }
        await ctx.reply(message, period === 'prev' ? '小鱼去翻翻上期深渊战绩，稍等一下～' : '小鱼去翻翻深渊战绩，稍等一下～')
        const card = await loadGsAbyss(ctx, binding, { scheduleType: period, generatedAt: new Date().toISOString() })
        const png = await renderWithEndgameHtml(card, buildGsAbyssView, renderGsAbyss)
        await ctx.sendImage(message, {
          filename: period === 'prev' ? '原神深渊-上期.png' : '原神深渊.png',
          buffer: png,
          contentType: 'image/png',
        })
      } catch (err) {
        await ctx.reply(message, errorText(err, '深渊战绩没查成，稍后再试试～'))
      } finally {
        gachaing.delete(userId)
      }
    }

    const gsEndgameHandler = (mode) => async (message, argRaw) => {
      const userId = String(message.userId || '')
      if (!userId) return
      const isTheater = mode === 'theater'
      const commandName = isTheater ? '剧诗' : '幽境'
      const arg = String(argRaw || '').trim().split(/\s+/)[0] || ''
      const period = normalizeGsEndgamePeriod(arg)
      if (!period) {
        await ctx.reply(message, `${commandName}记录只分本期和上期哦，可以发：~原神${commandName} / ~原神${commandName} 上期`)
        return
      }
      if (gachaing.has(userId)) {
        await ctx.reply(message, '还在翻上一条终局战绩，等小鱼一下下～')
        return
      }
      gachaing.add(userId)
      try {
        const binding = await ctx.storage.get(bindingKey(userId))
        if (!binding || !binding.ck || !binding.uid) {
          await startQr(message, '诶嘿～ 你还没有绑定米游社 Cookie 呢，先扫一下这张二维码绑定吧（只给本人扫哦）～ 也可以把完整 Cookie（含 stoken）私聊发给小鱼，收到会自动绑定～')
          return
        }
        const label = isTheater ? '幻想真境剧诗' : '幽境危战'
        await ctx.reply(message, period === 'prev'
          ? `小鱼去翻翻上期${label}战绩，稍等一下～`
          : `小鱼去翻翻${label}战绩，稍等一下～`)
        const card = await loadGsEndgame(ctx, binding, { kind: mode, period, generatedAt: new Date().toISOString() })
        const png = await renderWithEndgameHtml(card, buildGsEndgameView, renderGsEndgame)
        await ctx.sendImage(message, {
          filename: `原神${commandName}${period === 'prev' ? '-上期' : ''}.png`,
          buffer: png,
          contentType: 'image/png',
        })
      } catch (err) {
        await ctx.reply(message, errorText(err, isTheater ? '剧诗战绩没查成，稍后再试试～' : '幽境战绩没查成，稍后再试试～'))
      } finally {
        gachaing.delete(userId)
      }
    }

    const hsrEndgameHandler = (mode) => async (message, argRaw) => {
      const userId = String(message.userId || '')
      if (!userId) return
      const spec = HSR_ENDGAME_MODES[mode]
      const label = spec.label
      const shortName = { chaos: '混沌', story: '虚构', boss: '末日', peak: '异相' }[mode]
      const tokens = String(argRaw || '').trim().split(/\s+/).filter(Boolean)
      let period = 'current'
      let target = ''
      let seenPeriod = false
      let invalid = false
      for (const token of tokens) {
        if (/^\d+$/.test(token)) {
          if (target) invalid = true
          else target = token
          continue
        }
        const p = normalizeHsrEndgamePeriod(token)
        if (p && !seenPeriod) {
          period = p
          seenPeriod = true
        } else {
          invalid = true
        }
      }
      if (target && !/^\d{9}$/.test(target)) {
        await ctx.reply(message, 'UID 好像写得不对哦～ 应该是 9 位数字～')
        return
      }
      if (invalid) {
        await ctx.reply(message, `${label}记录只分本期和上期，还能带 9 位 UID 查公开战绩哦～ 可以发：~崩铁${shortName} [上期] [UID]`)
        return
      }
      if (gachaing.has(userId)) {
        await ctx.reply(message, '还在翻上一条崩铁终局战绩，等小鱼一下下～')
        return
      }
      gachaing.add(userId)
      try {
        const binding = await ctx.storage.get(bindingKey(userId))
        if (!binding || !binding.ck || !binding.uid) {
          await startQr(message, '诶嘿～ 你还没有绑定米游社 Cookie 呢，先扫一下这张二维码绑定吧（只给本人扫哦）～ 也可以把完整 Cookie（含 stoken）私聊发给小鱼，收到会自动绑定～')
          return
        }
        await ctx.reply(message, target
          ? `小鱼去翻翻 UID ${target} 的${label}战绩，稍等一下～`
          : period === 'prev'
            ? `小鱼去翻翻上期${label}战绩，稍等一下～`
            : `小鱼去翻翻${label}战绩，稍等一下～`)
        const card = await loadHsrEndgame(ctx, binding, { mode, period, targetUid: target || undefined, generatedAt: new Date().toISOString() })
        const png = await renderWithEndgameHtml(card, buildHsrEndgameView, renderHsrEndgame)
        const filename = target
          ? `崩铁${shortName}-${target}.png`
          : period === 'prev' ? `崩铁${shortName}-上期.png` : `崩铁${shortName}.png`
        await ctx.sendImage(message, { filename, buffer: png, contentType: 'image/png' })
      } catch (err) {
        await ctx.reply(message, errorText(err, `${label}战绩没查成，稍后再试试～`))
      } finally {
        gachaing.delete(userId)
      }
    }

    const hygNamecard = async (message, targetRaw) => {
      const userId = String(message.userId || '')
      if (!userId) return
      const target = String(targetRaw || '').trim().split(/\s+/)[0] || ''
      if (target && !/^\d{9}$/.test(target)) {
        await ctx.reply(message, 'UID 好像写得不对哦～ 应该是 9 位数字～')
        return
      }
      if (gachaing.has(userId)) {
        await ctx.reply(message, '小鱼还在查米游社数据呢，等这轮弄完啦～')
        return
      }
      gachaing.add(userId)
      try {
        const binding = await ctx.storage.get(bindingKey(userId))
        if (!binding || !binding.ck || !binding.uid) {
          await startQr(message, '诶嘿～ 你还没有绑定米游社 Cookie 呢，先扫一下这张二维码绑定吧（只给本人扫哦）～ 也可以把完整 Cookie（含 stoken）私聊发给小鱼，收到会自动绑定～')
          return
        }
        await ctx.reply(message, target ? `小鱼去翻翻 UID ${target} 的星布谷地名片，稍等一下～` : '小鱼去找找你的星布谷地名片，稍等一下～')
        const card = await loadHygNamecard(ctx, binding, { targetUid: target || undefined, generatedAt: new Date().toISOString() })
        const png = await renderHygNamecardCard(card)
        await ctx.sendImage(message, {
          filename: target ? `星布谷地名片-${target}.png` : '星布谷地名片.png',
          buffer: png,
          contentType: 'image/png',
        })
      } catch (err) {
        await ctx.reply(message, errorText(err, '星布谷地名片没查成，稍后再试试～'))
      } finally {
        gachaing.delete(userId)
      }
    }

    ctx.on('message', async (message) => {
      const bare = bareText(message?.text).trim()
      const m = /^(?:杏鲍菇|星布谷地)(?:名片|卡片)?(\d{9})$/.exec(bare)
      if (!m) return
      await hygNamecard(message, m[1])
    })

    const hsrNamecard = async (message, targetRaw) => {
      const userId = String(message.userId || '')
      if (!userId) return
      const target = String(targetRaw || '').trim().split(/\s+/)[0] || ''
      if (target && !/^\d{9}$/.test(target)) {
        await ctx.reply(message, 'UID 好像写得不对哦～ 应该是 9 位数字～')
        return
      }
      if (gachaing.has(userId)) {
        await ctx.reply(message, '小鱼还在查米游社数据呢，等这轮弄完啦～')
        return
      }
      gachaing.add(userId)
      try {
        const binding = await ctx.storage.get(bindingKey(userId))
        if (!binding || !binding.ck || !binding.uid) {
          await startQr(message, '诶嘿～ 你还没有绑定米游社 Cookie 呢，先扫一下这张二维码绑定吧（只给本人扫哦）～ 也可以把完整 Cookie（含 stoken）私聊发给小鱼，收到会自动绑定～')
          return
        }
        await ctx.reply(message, target ? `小鱼去看看 UID ${target} 的崩铁名片，稍等一下～` : '小鱼去找找你的崩铁开拓者名片，稍等一下～')
        const card = await loadHsrNamecard(ctx, binding, { targetUid: target || undefined, generatedAt: new Date().toISOString() })
        const png = await renderHsrNamecardCard(card)
        await ctx.sendImage(message, {
          filename: target ? `崩铁名片-${target}.png` : '崩铁名片.png',
          buffer: png,
          contentType: 'image/png',
        })
      } catch (err) {
        await ctx.reply(message, errorText(err, '崩铁名片没查成，稍后再试试～'))
      } finally {
        gachaing.delete(userId)
      }
    }

    const zzzNamecard = async (message, targetRaw) => {
      const userId = String(message.userId || '')
      if (!userId) return
      const target = String(targetRaw || '').trim().split(/\s+/)[0] || ''
      if (target && !/^\d{8,12}$/.test(target)) {
        await ctx.reply(message, 'UID 好像写得不对哦～ 应该是 8-12 位数字～')
        return
      }
      if (gachaing.has(userId)) {
        await ctx.reply(message, '小鱼还在查米游社数据呢，等这轮弄完啦～')
        return
      }
      gachaing.add(userId)
      try {
        const binding = await ctx.storage.get(bindingKey(userId))
        if (!binding || !binding.ck || !binding.uid) {
          await startQr(message, '诶嘿～ 你还没有绑定米游社 Cookie 呢，先扫一下这张二维码绑定吧（只给本人扫哦）～ 也可以把完整 Cookie（含 stoken）私聊发给小鱼，收到会自动绑定～')
          return
        }
        await ctx.reply(message, target ? `小鱼去看看 UID ${target} 的绳匠名片，稍等一下～` : '小鱼去找找你的绝区零绳匠名片，稍等一下～')
        const card = await loadZzzNamecard(ctx, binding, { targetUid: target || undefined, generatedAt: new Date().toISOString() })
        const png = await renderZzzNamecardCard(card)
        await ctx.sendImage(message, {
          filename: target ? `绳匠名片-${target}.png` : '绳匠名片.png',
          buffer: png,
          contentType: 'image/png',
        })
      } catch (err) {
        await ctx.reply(message, errorText(err, '绳匠名片没查成，稍后再试试～'))
      } finally {
        gachaing.delete(userId)
      }
    }

    const zzzAbyssHandler = async (message, argRaw) => {
      const userId = String(message.userId || '')
      if (!userId) return
      const tokens = String(argRaw || '').trim().split(/\s+/).filter(Boolean)
      let period = 'current'
      let target = ''
      let seenPeriod = false
      let invalid = false
      for (const token of tokens) {
        if (/^\d+$/.test(token)) {
          if (target) invalid = true
          else target = token
          continue
        }
        const p = normalizeZzzAbyssPeriod(token)
        if (p && !seenPeriod) {
          period = p
          seenPeriod = true
        } else {
          invalid = true
        }
      }
      if (target && !/^\d{8,12}$/.test(target)) {
        await ctx.reply(message, 'UID 好像写得不对哦～ 应该是 8-12 位数字～')
        return
      }
      if (invalid) {
        await ctx.reply(message, '绝区零深渊战绩只分本期和上期，还能带 8-12 位 UID 查公开战绩哦～ 可以发：~绝区零深渊 [上期] [UID]')
        return
      }
      if (gachaing.has(userId)) {
        await ctx.reply(message, '还在翻上一条绝区零深渊战绩，等小鱼一下下～')
        return
      }
      gachaing.add(userId)
      try {
        const binding = await ctx.storage.get(bindingKey(userId))
        if (!binding || !binding.ck || !binding.uid) {
          await startQr(message, '诶嘿～ 你还没有绑定米游社 Cookie 呢，先扫一下这张二维码绑定吧（只给本人扫哦）～ 也可以把完整 Cookie（含 stoken）私聊发给小鱼，收到会自动绑定～')
          return
        }
        await ctx.reply(message, target
          ? `小鱼去翻翻 UID ${target} 的绝区零式舆防卫战战绩，稍等一下～`
          : period === 'prev'
            ? '小鱼去翻翻上期绝区零式舆防卫战战绩，稍等一下～'
            : '小鱼去翻翻绝区零式舆防卫战战绩，稍等一下～')
        const card = await loadZzzAbyss(ctx, binding, {
          period,
          targetUid: target || undefined,
          generatedAt: new Date().toISOString(),
        })
        const png = await renderWithEndgameHtml(card, buildZzzAbyssView, renderZzzAbyss)
        const filename = target
          ? `绝区零深渊-${target}.png`
          : period === 'prev' ? '绝区零深渊-上期.png' : '绝区零深渊.png'
        await ctx.sendImage(message, { filename, buffer: png, contentType: 'image/png' })
      } catch (err) {
        await ctx.reply(message, errorText(err, '绝区零深渊战绩没查成，稍后再试试～'))
      } finally {
        gachaing.delete(userId)
      }
    }

    const zzzEndgameHandler = (mode) => async (message, argRaw) => {
      const def = ZZZ_ENDGAME_MODES[mode]
      const userId = String(message.userId || '')
      if (!userId || !def) return
      const tokens = String(argRaw || '').trim().split(/\s+/).filter(Boolean)
      let period = 'current'
      let target = ''
      let seenPeriod = false
      let invalid = false
      for (const token of tokens) {
        if (/^\d+$/.test(token)) {
          if (target) invalid = true
          else target = token
          continue
        }
        const p = normalizeZzzEndgamePeriod(token)
        if (p && !seenPeriod) {
          if (mode !== 'tower') period = p
          seenPeriod = true
        } else {
          invalid = true
        }
      }
      if (target && !/^\d{8,12}$/.test(target)) {
        await ctx.reply(message, 'UID 好像写得不对哦～ 应该是 8-12 位数字～')
        return
      }
      if (invalid) {
        await ctx.reply(message, mode === 'tower'
          ? `绝区零${def.label}是常驻玩法，还能带 8-12 位 UID 查公开战绩哦～ 可以发：~绝区零爬塔 [UID]`
          : `绝区零${def.label}战绩只分本期和上期，还能带 8-12 位 UID 查公开战绩哦～ 可以发：~绝区零${def.short} [上期] [UID]`)
        return
      }
      if (gachaing.has(userId)) {
        await ctx.reply(message, `还在翻上一条绝区零${def.label}战绩，等小鱼一下下～`)
        return
      }
      gachaing.add(userId)
      try {
        const binding = await ctx.storage.get(bindingKey(userId))
        if (!binding || !binding.ck || !binding.uid) {
          await startQr(message, '诶嘿～ 你还没有绑定米游社 Cookie 呢，先扫一下这张二维码绑定吧（只给本人扫哦）～ 也可以把完整 Cookie（含 stoken）私聊发给小鱼，收到会自动绑定～')
          return
        }
        await ctx.reply(message, target
          ? `小鱼去翻翻 UID ${target} 的绝区零${def.label}战绩，稍等一下～`
          : period === 'prev'
            ? `小鱼去翻翻上期绝区零${def.label}战绩，稍等一下～`
            : `小鱼去翻翻绝区零${def.label}战绩，稍等一下～`)
        const card = await loadZzzEndgame(ctx, binding, {
          mode,
          period,
          targetUid: target || undefined,
          generatedAt: new Date().toISOString(),
        })
        const png = await renderZzzEndgameCard(card)
        const filename = target
          ? `绝区零${def.short}-${target}.png`
          : (mode !== 'tower' && period === 'prev')
              ? `绝区零${def.short}-上期.png`
              : `绝区零${def.short}.png`
        await ctx.sendImage(message, { filename, buffer: png, contentType: 'image/png' })
      } catch (err) {
        await ctx.reply(message, errorText(err, `绝区零${def.label}战绩没查成，稍后再试试～`))
      } finally {
        gachaing.delete(userId)
      }
    }

    const zzzMoreHandler = (mode) => async (message, argRaw) => {
      const def = ZZZ_MORE_MODES[mode]
      const userId = String(message.userId || '')
      if (!userId || !def) return
      const tokens = String(argRaw || '').trim().split(/\s+/).filter(Boolean)
      let period = 'current'
      let target = ''
      let seenPeriod = false
      let invalid = false
      for (const token of tokens) {
        if (/^\d+$/.test(token)) {
          if (target) invalid = true
          else target = token
          continue
        }
        const p = normalizeZzzMorePeriod(token)
        if (p && !seenPeriod) {
          if (def.periodic) period = p
          seenPeriod = true
        } else {
          invalid = true
        }
      }
      if (target && !/^\d{8,12}$/.test(target)) {
        await ctx.reply(message, 'UID 好像写得不对哦～ 应该是 8-12 位数字～')
        return
      }
      if (invalid) {
        await ctx.reply(message, def.periodic
          ? `绝区零${def.label}战绩只分本期和上期，还能带 8-12 位 UID 查公开战绩哦～ 可以发：~绝区零${def.short} [上期] [UID]`
          : `绝区零${def.label}是常驻玩法，还能带 8-12 位 UID 查公开战绩哦～ 可以发：~绝区零${def.short} [UID]`)
        return
      }
      if (gachaing.has(userId)) {
        await ctx.reply(message, `还在翻上一条绝区零${def.label}战绩，等小鱼一下下～`)
        return
      }
      gachaing.add(userId)
      try {
        const binding = await ctx.storage.get(bindingKey(userId))
        if (!binding || !binding.ck || !binding.uid) {
          await startQr(message, '诶嘿～ 你还没有绑定米游社 Cookie 呢，先扫一下这张二维码绑定吧（只给本人扫哦）～ 也可以把完整 Cookie（含 stoken）私聊发给小鱼，收到会自动绑定～')
          return
        }
        await ctx.reply(message, target
          ? `小鱼去翻翻 UID ${target} 的绝区零${def.label}战绩，稍等一下～`
          : (def.periodic && period === 'prev')
            ? `小鱼去翻翻上期绝区零${def.label}战绩，稍等一下～`
            : `小鱼去翻翻绝区零${def.label}战绩，稍等一下～`)
        const card = await loadZzzMore(ctx, binding, {
          mode,
          period,
          targetUid: target || undefined,
          generatedAt: new Date().toISOString(),
        })
        const png = await renderZzzMoreHtml(card)
        const filename = target
          ? `绝区零${def.short}-${target}.png`
          : (def.periodic && period === 'prev')
              ? `绝区零${def.short}-上期.png`
              : `绝区零${def.short}.png`
        await ctx.sendImage(message, { filename, buffer: png, contentType: 'image/png' })
      } catch (err) {
        await ctx.reply(message, errorText(err, `绝区零${def.label}战绩没查成，稍后再试试～`))
      } finally {
        gachaing.delete(userId)
      }
    }

    ctx.on('message', async (message) => {
      const bare = bareText(message?.text).trim()
      const m = /^(?:崩铁|星铁)(?:名片|卡片)?(\d{9})$/.exec(bare)
      if (!m) return
      await hsrNamecard(message, m[1])
    })

    ctx.on('message', async (message) => {
      const bare = bareText(message?.text).trim()
      const m = /^绳匠(?:名片|卡片|资料|面板)?(\d{8,12})$/.exec(bare)
      if (!m) return
      await zzzNamecard(message, m[1])
    })

    const gsProfile = async (message, req) => {
      const userId = String(message.userId || '')
      if (!userId) return
      if (profiling.has(userId)) {
        await ctx.reply(message, '小鱼还在看上一个角色面板呢，等这轮弄完啦～')
        return
      }
      profiling.add(userId)
      try {
        const binding = await ctx.storage.get(bindingKey(userId))
        if (!binding || !binding.ck || !binding.uid) {
          await startQr(message, '诶嘿～ 你还没有绑定米游社 Cookie 呢，先扫一下这张二维码绑定吧（只给本人扫哦）～ 也可以把完整 Cookie（含 stoken）私聊发给小鱼，收到会自动绑定～')
          return
        }
        await ctx.reply(message, req.targetUid
          ? `小鱼去看看 UID ${req.targetUid} 的${req.name}面板，稍等一下～`
          : `小鱼去翻翻${req.name}的角色面板，稍等一下～`)
        const card = await loadGsProfile(ctx, binding, {
          name: req.name,
          targetUid: req.targetUid || undefined,
          userId,
          nickname: message.nickname || '',
          generatedAt: new Date().toISOString(),
        })
        const png = await renderGsProfileHtml(card)
        const filename = req.targetUid ? `原神面板-${req.targetUid}-${card.name}.png` : `原神面板-${card.name}.png`
        await ctx.sendImage(message, { filename, buffer: png, contentType: 'image/png' })
      } catch (err) {
        await ctx.reply(message, errorText(err, '原神角色面板没查成，稍后再试试～'))
      } finally {
        profiling.delete(userId)
      }
    }

    ctx.on('message', async (message) => {
      const req = parseGsProfileRequest(message?.text)
      if (!req) return
      await gsProfile(message, req)
    })

    const srProfile = async (message, req) => {
      const userId = String(message.userId || '')
      if (!userId) return
      if (profiling.has(userId)) {
        await ctx.reply(message, '小鱼还在看上一个角色面板呢，等这轮弄完啦～')
        return
      }
      profiling.add(userId)
      try {
        const binding = await ctx.storage.get(bindingKey(userId))
        if (!binding || !binding.ck || !binding.uid) {
          await startQr(message, '诶嘿～ 你还没有绑定米游社 Cookie 呢，先扫一下这张二维码绑定吧（只给本人扫哦）～ 也可以把完整 Cookie（含 stoken）私聊发给小鱼，收到会自动绑定～')
          return
        }
        await ctx.reply(message, req.targetUid
          ? `小鱼去看看 UID ${req.targetUid} 的${req.name}角色面板，稍等一下～`
          : `小鱼去翻翻${req.name}的角色面板，稍等一下～`)
        const card = await loadSrProfile(ctx, binding, {
          name: req.name,
          targetUid: req.targetUid || undefined,
          userId,
          nickname: message.nickname || '',
          generatedAt: new Date().toISOString(),
        })
        const png = await renderSrProfileHtml(card)
        const filename = req.targetUid ? `崩铁面板-${req.targetUid}-${card.name}.png` : `崩铁面板-${card.name}.png`
        await ctx.sendImage(message, { filename, buffer: png, contentType: 'image/png' })
      } catch (err) {
        await ctx.reply(message, errorText(err, '崩铁角色面板没查成，稍后再试试～'))
      } finally {
        profiling.delete(userId)
      }
    }

    ctx.on('message', async (message) => {
      const req = parseSrProfileRequest(message?.text)
      if (!req) return
      await srProfile(message, req)
    })

    const zzzProfile = async (message, req) => {
      const userId = String(message.userId || '')
      if (!userId) return
      if (profiling.has(userId)) {
        await ctx.reply(message, '小鱼还在看上一个角色面板呢，等这轮弄完啦～')
        return
      }
      profiling.add(userId)
      try {
        const binding = await ctx.storage.get(bindingKey(userId))
        if (!binding || !binding.ck) {
          await startQr(message, '诶嘿～ 你还没有绑定米游社 Cookie 呢，先扫一下这张二维码绑定吧（只给本人扫哦）～ 也可以把完整 Cookie（含 stoken）私聊发给小鱼，收到会自动绑定～')
          return
        }
        await ctx.reply(message, req.targetUid
          ? `小鱼去看看 UID ${req.targetUid} 的${req.name}角色面板，稍等一下～`
          : `小鱼去翻翻${req.name}的角色面板，稍等一下～`)
        const card = await loadZzzProfile(ctx, binding, {
          name: req.name,
          targetUid: req.targetUid || undefined,
          userId,
          nickname: message.nickname || '',
          generatedAt: new Date().toISOString(),
        })
        const png = await renderZzzProfileHtml(card)
        const filename = req.targetUid ? `绝区零面板-${req.targetUid}-${card.name}.png` : `绝区零面板-${card.name}.png`
        await ctx.sendImage(message, { filename, buffer: png, contentType: 'image/png' })
      } catch (err) {
        await ctx.reply(message, errorText(err, '绝区零角色面板没查成，稍后再试试～'))
      } finally {
        profiling.delete(userId)
      }
    }

    ctx.on('message', async (message) => {
      const req = parseZzzProfileRequest(message?.text)
      if (!req) return
      await zzzProfile(message, req)
    })

    ctx.command('扫码绑定', {
      description: '扫码绑定米游社账号（也可私聊发完整 Cookie）',
      usage: '~扫码绑定',
      handler: async (message, args) => {
        const userId = String(message.userId || '')
        if (cookieLike(args)) {
          if (!privateMessage(message)) {
            await ctx.reply(message, 'Cookie 不要发在群里哦！快撤回，然后私聊发给小鱼～')
            return
          }
          cancelSession(userId)
          await bindAndReply(message, args)
          return
        }
        await startQr(message)
      },
    })

    ctx.command('解除绑定', {
      description: '解除已绑定的米游社账号',
      usage: '~解除绑定',
      handler: async (message) => {
        const userId = String(message.userId || '')
        cancelSession(userId)
        const existed = await ctx.storage.get(bindingKey(userId))
        if (!existed) {
          await ctx.reply(message, '你还没有绑定 Cookie 哦～')
          return
        }
        await ctx.storage.delete(bindingKey(userId))
        await clearGachaCache(userId)
        await clearNoteCaches(userId)
        await ctx.storage.delete(featureKey(userId))
        await ctx.reply(message, '已解绑你的米游社 Cookie，签到等查询就不会再用它啦。')
      },
    })

    ctx.command('签到', {
      description: '米游社每日签到（原神 + 星布谷地 + 崩铁）',
      usage: '~签到',
      handler: async (message) => {
        const userId = String(message.userId || '')
        if (!userId) return
        if (signing.has(userId)) {
          await ctx.reply(message, '小鱼正在签到呢，等这一轮弄完啦～')
          return
        }
        signing.add(userId)
        try {
          const binding = await ctx.storage.get(bindingKey(userId))
          if (!binding || !binding.ck || !binding.uid) {
            await startQr(message, '诶嘿～ 你还没有绑定米游社 Cookie 呢，扫一下这张二维码绑定吧（只给本人扫哦）～ 也可以把完整 Cookie（含 stoken）私聊发给小鱼，收到会自动绑定～')
            return
          }
          await ctx.reply(message, '小鱼去米游社签到啦，稍等一下～')
          const text = await signAccount(ctx, binding)
          await ctx.reply(message, '米游社签到结果：\n' + text)
          await sendSignCard(message, text, message.nickname || binding.qqName || '')
        } catch (err) {
          await ctx.reply(message, errorText(err, '签到没成功，稍后再试试～'))
        } finally {
          signing.delete(userId)
        }
      },
    })

    ctx.command('自动签到', {
      description: '米游社每日自动签到（默认关闭，签完在群里@你）',
      usage: '~自动签到 开/关',
      handler: async (message, args) => {
        const userId = String(message.userId || '')
        if (!userId) return
        const want = argOnOff(args)
        const feature = await featureOf(userId)
        const current = Boolean(feature?.autoSign?.enabled)
        if (want === null) {
          const where = current && feature?.autoSign?.groupId ? `（发到群 ${feature.autoSign.groupId}）` : ''
          await ctx.reply(message, `自动签到现在是「${current ? '开' : '关'}」${where}～ 发「~自动签到 开」或「~自动签到 关」来切换。`)
          return
        }
        if (!want) {
          await patchFeature(userId, { autoSign: { ...(feature?.autoSign || {}), enabled: false, disabledAt: new Date().toISOString() } })
          await ctx.reply(message, '自动签到关掉啦～')
          return
        }
        const binding = await ctx.storage.get(bindingKey(userId))
        if (!binding || !binding.ck) {
          await ctx.reply(message, '你还没绑定米游社呢，先发「~扫码绑定」绑定，再来开自动签到～')
          return
        }
        if (!message?.groupId) {
          await ctx.reply(message, '自动签到要在群里开哦～ 到群里发「~自动签到 开」，签到结果小鱼会在群里@你。')
          return
        }
        await patchFeature(userId, { autoSign: { ...(feature?.autoSign || {}), enabled: true, groupId: String(message.groupId), enabledAt: new Date().toISOString() } })
        await ctx.reply(message, '自动签到开启啦～ 每天签完小鱼会在群里@你报结果，今天也会先帮你签一次。')
      },
    })

    ctx.command('体力提醒', {
      description: '体力快回满时在群里@你（默认关闭，全天提醒）',
      usage: '~体力提醒 开/关',
      handler: async (message, args) => {
        const userId = String(message.userId || '')
        if (!userId) return
        const want = argOnOff(args)
        const feature = await featureOf(userId)
        const current = Boolean(feature?.stamina?.enabled)
        if (want === null) {
          const where = current && feature?.stamina?.groupId ? `（发到群 ${feature.stamina.groupId}）` : ''
          await ctx.reply(message, `体力提醒现在是「${current ? '开' : '关'}」${where}～ 发「~体力提醒 开」或「~体力提醒 关」来切换。`)
          return
        }
        if (!want) {
          await patchFeature(userId, { stamina: { ...(feature?.stamina || {}), enabled: false, disabledAt: new Date().toISOString() } })
          await ctx.reply(message, '体力提醒关掉啦～')
          return
        }
        const binding = await ctx.storage.get(bindingKey(userId))
        if (!binding || !binding.ck) {
          await ctx.reply(message, '你还没绑定米游社呢，先发「~扫码绑定」绑定，再来开体力提醒～')
          return
        }
        if (!message?.groupId) {
          await ctx.reply(message, '体力提醒要在群里开哦～ 到群里发「~体力提醒 开」。')
          return
        }
        await patchFeature(userId, { stamina: { ...(feature?.stamina || {}), enabled: true, groupId: String(message.groupId), enabledAt: new Date().toISOString() } })
        await ctx.reply(message, '体力提醒开启啦～ 快回满（剩半小时左右）时小鱼会在群里@你，全天都会提醒哦。')
      },
    })

    ctx.command('体力', {
      description: '查看原神 / 崩铁 / 绝区零的体力与回满时间',
      usage: '~体力',
      handler: async (message) => {
        const userId = String(message.userId || '')
        if (!userId) return
        if (staminaing.has(userId)) {
          await ctx.reply(message, '小鱼还在看上一份体力呢，等一下下～')
          return
        }
        staminaing.add(userId)
        try {
          const binding = await ctx.storage.get(bindingKey(userId))
          if (!binding || !binding.ck) {
            await startQr(message, '诶嘿～ 你还没有绑定米游社 Cookie 呢，扫一下这张二维码绑定吧（只给本人扫哦）～ 也可以把完整 Cookie（含 stoken）私聊发给小鱼，收到会自动绑定～')
            return
          }
          await ctx.reply(message, '小鱼去看看体力，稍等一下～')
          const games = await loadStamina(ctx, userId, binding)
          await recordNoteCheck(userId, games)
          const view = buildStaminaView({ owner: message.nickname || binding.qqName || '', games })
          try {
            const png = await renderStaminaCard(view)
            await ctx.sendImage(message, { filename: '体力便笺.png', buffer: png, contentType: 'image/png' })
          } catch {
            await ctx.reply(message, staminaText(view))
          }
        } catch (err) {
          await ctx.reply(message, errorText(err, '体力没查到，稍后再试试～'))
        } finally {
          staminaing.delete(userId)
        }
      },
    })

    ctx.command('原神名片', {
      description: '查询原神旅人名片（默认查绑定角色，可带 9 位 UID 查公开战绩）',
      usage: '~原神名片 [UID]',
      aliases: ['原神卡片'],
      handler: (message, args) => gsNamecard(message, args),
    })
    ctx.command('原神', {
      description: '查询原神旅人名片（可带 9 位 UID 查公开战绩）',
      usage: '~原神 [UID]',
      handler: (message, args) => gsNamecard(message, args),
    })
    ctx.command('原神深渊', {
      description: '查询原神深境螺旋战绩（默认本期，可带上期或历史）',
      usage: '~原神深渊 [上期]',
      aliases: ['深渊'],
      handler: (message, args) => gsAbyss(message, args),
    })
    ctx.command('原神剧诗', {
      description: '查询原神幻想真境剧诗战绩（默认本期，可带上期或历史）',
      usage: '~原神剧诗 [上期]',
      aliases: ['剧诗'],
      handler: gsEndgameHandler('theater'),
    })
    ctx.command('原神幽境', {
      description: '查询原神幽境危战战绩（默认本期，可带上期或历史）',
      usage: '~原神幽境 [上期]',
      aliases: ['幽境'],
      handler: gsEndgameHandler('saga'),
    })
    ctx.command('崩铁混沌', {
      description: '查询崩铁混沌回忆战绩（默认本期，可带上期和 9 位 UID 查公开战绩；别名 ~混沌）',
      usage: '~崩铁混沌 [上期] [UID]',
      aliases: ['混沌', '崩铁混沌回忆', '混沌回忆', '星铁混沌'],
      handler: hsrEndgameHandler('chaos'),
    })
    ctx.command('崩铁虚构', {
      description: '查询崩铁虚构叙事战绩（默认本期，可带上期和 9 位 UID 查公开战绩；别名 ~虚构）',
      usage: '~崩铁虚构 [上期] [UID]',
      aliases: ['虚构', '崩铁虚构叙事', '虚构叙事', '星铁虚构'],
      handler: hsrEndgameHandler('story'),
    })
    ctx.command('崩铁末日', {
      description: '查询崩铁末日幻影战绩（默认本期，可带上期和 9 位 UID 查公开战绩；别名 ~末日）',
      usage: '~崩铁末日 [上期] [UID]',
      aliases: ['末日', '崩铁末日幻影', '末日幻影', '星铁末日'],
      handler: hsrEndgameHandler('boss'),
    })
    ctx.command('崩铁异相', {
      description: '查询崩铁异相仲裁战绩（默认本期，可带上期和 9 位 UID 查公开战绩；别名 ~异相/~崩铁仲裁/~仲裁）',
      usage: '~崩铁异相 [上期] [UID]',
      aliases: ['异相', '崩铁仲裁', '仲裁', '崩铁异相仲裁', '异相仲裁', '星铁异相'],
      handler: hsrEndgameHandler('peak'),
    })

    ctx.command('原神抽卡记录', {
      description: '查询原神抽卡记录总览或单个祈愿池',
      usage: '~原神抽卡记录 [角色/武器/常驻/新手/集录]',
      handler: async (message, args) => {
        const userId = String(message.userId || '')
        if (!userId) return
        if (gachaing.has(userId)) {
          await ctx.reply(message, '小鱼还在翻抽卡记录呢，等这轮弄完啦～')
          return
        }
        gachaing.add(userId)
        try {
          const binding = await ctx.storage.get(bindingKey(userId))
          if (!binding || !binding.ck || !binding.uid) {
            await startQr(message, '诶嘿～ 你还没有绑定米游社 Cookie 呢，先扫一下这张二维码绑定吧（只给本人扫哦）～ 也可以把完整 Cookie（含 stoken）私聊发给小鱼，收到会自动绑定～')
            return
          }
          const arg = String(args || '').trim().split(/\s+/)[0] || ''
          let gid = null
          if (arg) {
            gid = resolvePoolArg(arg)
            if (!gid) {
              await ctx.reply(message, '不认识这个卡池哦～ 可以发：~原神抽卡记录 角色 / 武器 / 常驻 / 新手 / 集录')
              return
            }
          }
          await ctx.reply(message, '小鱼去翻翻你的抽卡记录，稍等一下～')
          const card = gid
            ? await loadGachaPool(ctx, binding, userId, gid, { delayMs: 250 })
            : await loadGachaOverview(ctx, binding, userId, { delayMs: 250 })
          const png = await renderGachaCardWithHtml(card, 'gs', renderGachaCard)
          await ctx.sendImage(message, { filename: '原神抽卡记录.png', buffer: png, contentType: 'image/png' })
        } catch (err) {
          await ctx.reply(message, errorText(err, '抽卡记录没翻出来，稍后再试试～'))
        } finally {
          gachaing.delete(userId)
        }
      },
    })

    const srGachaHandler = async (message, args) => {
        const userId = String(message.userId || '')
        if (!userId) return
        if (gachaing.has(userId)) {
          await ctx.reply(message, '小鱼还在翻抽卡记录呢，等这轮弄完啦～')
          return
        }
        gachaing.add(userId)
        try {
          const binding = await ctx.storage.get(bindingKey(userId))
          if (!binding || !binding.ck || !binding.uid) {
            await startQr(message, '诶嘿～ 你还没有绑定米游社 Cookie 呢，先扫一下这张二维码绑定吧（只给本人扫哦）～ 也可以把完整 Cookie（含 stoken）私聊发给小鱼，收到会自动绑定～')
            return
          }
          const arg = String(args || '').trim().split(/\s+/)[0] || ''
          let gid = null
          if (arg) {
            gid = resolveSrPoolArg(arg)
            if (!gid) {
              await ctx.reply(message, '不认识这个卡池哦～ 可以发：~崩铁抽卡记录 角色 / 光锥 / 常驻 / 新手 / 联动角色 / 联动光锥')
              return
            }
          }
          await ctx.reply(message, '小鱼去翻翻崩铁抽卡记录，稍等一下～')
          const card = gid
            ? await loadSrGachaPool(ctx, binding, userId, gid, { delayMs: 250 })
            : await loadSrGachaOverview(ctx, binding, userId, { delayMs: 250 })
          const png = await renderGachaCardWithHtml(card, 'sr', renderSrGachaCard)
          await ctx.sendImage(message, { filename: '崩铁抽卡记录.png', buffer: png, contentType: 'image/png' })
        } catch (err) {
          await ctx.reply(message, errorText(err, '崩铁抽卡记录没查成，稍后再试试～'))
        } finally {
          gachaing.delete(userId)
        }
      }
    ctx.command('崩铁抽卡记录', {
      description: '查询崩坏：星穹铁道抽卡记录总览或单个跃迁池',
      usage: '~崩铁抽卡记录 [角色/光锥/常驻/新手/联动角色/联动光锥]',
      handler: srGachaHandler,
    })
    ctx.command('星铁抽卡记录', {
      description: '查询崩坏：星穹铁道抽卡记录（崩铁抽卡记录别名）',
      usage: '~星铁抽卡记录 [角色/光锥/常驻/新手/联动角色/联动光锥]',
      handler: srGachaHandler,
    })

    const zzzGachaHandler = async (message, args) => {
      const userId = String(message.userId || '')
      if (!userId) return
      if (gachaing.has(userId)) {
        await ctx.reply(message, '小鱼还在翻抽卡记录呢，等这轮弄完啦～')
        return
      }
      gachaing.add(userId)
      try {
        const binding = await ctx.storage.get(bindingKey(userId))
        if (!binding || !binding.ck || !binding.uid) {
          await startQr(message, '诶嘿～ 你还没有绑定米游社 Cookie 呢，先扫一下这张二维码绑定吧（只给本人扫哦）～ 也可以把完整 Cookie（含 stoken）私聊发给小鱼，收到会自动绑定～')
          return
        }
        const arg = String(args || '').trim().split(/\s+/)[0] || ''
        let gid = null
        if (arg) {
          gid = resolveZzzPoolArg(arg)
          if (!gid) {
            await ctx.reply(message, '不认识这个卡池哦～ 可以发：~绝区零抽卡记录 独家 / 音擎 / 邦布 / 常驻 / 重映 / 回响')
            return
          }
        }
        await ctx.reply(message, '小鱼去翻翻绝区零抽卡记录，稍等一下～')
        const card = gid
          ? await loadZzzGachaPool(ctx, binding, userId, gid, { delayMs: 250 })
          : await loadZzzGachaOverview(ctx, binding, userId, { delayMs: 250 })
        const png = await renderGachaCardWithHtml(card, 'zzz', renderZzzGachaCard)
        await ctx.sendImage(message, { filename: '绝区零抽卡记录.png', buffer: png, contentType: 'image/png' })
      } catch (err) {
        await ctx.reply(message, errorText(err, '绝区零抽卡记录没查成，稍后再试试～'))
      } finally {
        gachaing.delete(userId)
      }
    }
    ctx.command('绝区零抽卡记录', {
      description: '查询绝区零抽卡记录总览或单个频段',
      usage: '~绝区零抽卡记录 [独家/音擎/邦布/常驻/重映/回响]',
      handler: zzzGachaHandler,
    })
    ctx.command('杏鲍菇名片', {
      description: '查询星布谷地种星人名片（默认查绑定角色，可带 9 位 UID 查公开名片）',
      usage: '~杏鲍菇名片 [UID]',
      aliases: ['杏鲍菇卡片'],
      handler: (message, args) => hygNamecard(message, args),
    })
    ctx.command('星布谷地名片', {
      description: '查询星布谷地种星人名片（可带 9 位 UID 查公开名片）',
      usage: '~星布谷地名片 [UID]',
      aliases: ['星布谷地卡片'],
      handler: (message, args) => hygNamecard(message, args),
    })
    ctx.command('崩铁名片', {
      description: '查询崩铁开拓者名片（默认查绑定角色，可带 9 位 UID 查公开名片）',
      usage: '~崩铁名片 [UID]',
      aliases: ['崩铁卡片'],
      handler: (message, args) => hsrNamecard(message, args),
    })
    ctx.command('星铁名片', {
      description: '查询崩铁开拓者名片（可带 9 位 UID 查公开名片）',
      usage: '~星铁名片 [UID]',
      aliases: ['星铁卡片'],
      handler: (message, args) => hsrNamecard(message, args),
    })
    ctx.command('绳匠', {
      description: '查询绝区零绳匠名片（默认查绑定角色，可带 8-12 位 UID 查公开资料）',
      usage: '~绳匠 [UID]',
      aliases: ['绳匠名片', '绳匠卡片', '绳匠资料', '绳匠面板'],
      handler: (message, args) => zzzNamecard(message, args),
    })
    ctx.command('绝区零深渊', {
      description: '查询绝区零式舆防卫战战绩（默认本期，可带上期或历史，也可带 8-12 位 UID 查公开战绩）',
      usage: '~绝区零深渊 [上期] [UID]',
      aliases: ['绝区零式舆', '绝区零防卫战', '绝区零式舆防卫战', '式舆', '防卫战', '式舆防卫战', '绝深渊'],
      handler: (message, args) => zzzAbyssHandler(message, args),
    })
    ctx.command('绝区零危局', {
      description: '查询绝区零危局强袭战战绩（默认本期，可带上期或历史，也可带 8-12 位 UID 查公开战绩）',
      usage: '~绝区零危局 [上期] [UID]',
      aliases: ['绝区零强袭', '绝区零强袭战', '绝区零危局强袭战', '危局', '危局强袭战', '强袭'],
      handler: (message, args) => zzzEndgameHandler('deadly')(message, args),
    })
    ctx.command('绝区零拟境', {
      description: '查询绝区零拟境湮灭战战绩（默认本期，可带上期或历史，也可带 8-12 位 UID 查公开战绩）',
      usage: '~绝区零拟境 [上期] [UID]',
      aliases: ['绝区零湮灭', '绝区零拟境湮灭战', '拟境', '拟境湮灭战', '湮灭'],
      handler: (message, args) => zzzEndgameHandler('holo')(message, args),
    })
    ctx.command('绝区零爬塔', {
      description: '查询绝区零拟真鏖战试炼战绩（常驻玩法，可带 8-12 位 UID 查公开战绩）',
      usage: '~绝区零爬塔 [UID]',
      aliases: ['绝区零鏖战', '绝区零拟真鏖战试炼', '拟真鏖战试炼', '爬塔', '鏖战'],
      handler: (message, args) => zzzEndgameHandler('tower')(message, args),
    })
    ctx.command('绝区零临界推演', {
      description: '查询绝区零临界推演战绩（默认本期，可带上期或历史，也可带 8-12 位 UID 查公开战绩）',
      usage: '~绝区零临界推演 [上期] [UID]',
      aliases: ['绝区零临界', '临界推演', '临界', '推演'],
      handler: (message, args) => zzzMoreHandler('front')(message, args),
    })
    ctx.command('绝区零启幕编演', {
      description: '查询绝区零启幕编演战绩（默认本期，可带上期或历史，也可带 8-12 位 UID 查公开战绩）',
      usage: '~绝区零启幕编演 [上期] [UID]',
      aliases: ['绝区零启幕', '启幕编演', '启幕', '编演'],
      handler: (message, args) => zzzMoreHandler('front2')(message, args),
    })
    ctx.command('绝区零枯萎苗圃', {
      description: '查询绝区零枯萎苗圃战绩（常驻玩法，可带 8-12 位 UID 查公开战绩）',
      usage: '~绝区零枯萎苗圃 [UID]',
      aliases: ['绝区零枯萎', '枯萎苗圃', '枯萎', '苗圃'],
      handler: (message, args) => zzzMoreHandler('nursery')(message, args),
    })
    ctx.command('绝区零迷失之地', {
      description: '查询绝区零迷失之地战绩（常驻玩法，可带 8-12 位 UID 查公开战绩）',
      usage: '~绝区零迷失之地 [UID]',
      aliases: ['绝区零迷失', '迷失之地', '迷失'],
      handler: (message, args) => zzzMoreHandler('lost')(message, args),
    })
    ctx.command('绝区零迷宫诡域', {
      description: '查询绝区零迷宫诡域战绩（常驻玩法，可带 8-12 位 UID 查公开战绩）',
      usage: '~绝区零迷宫诡域 [UID]',
      aliases: ['绝区零迷宫', '迷宫诡域', '迷宫'],
      handler: (message, args) => zzzMoreHandler('maze')(message, args),
    })

    const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))

    const autoSignOne = async (userId, feature) => {
      const groupId = String(feature?.autoSign?.groupId || '')
      if (!groupId) return
      const target = { groupId, chatId: groupId, userId }
      let text = ''
      let binding = null
      try {
        binding = await ctx.storage.get(bindingKey(userId))
        if (!binding || !binding.ck) text = '米游社还没绑定呢，先发「~扫码绑定」绑定一下吧～'
        else text = await signAccount(ctx, binding)
      } catch (err) {
        text = '❌ ' + errorText(err, '签到没成功，稍后再试试～')
      }
      if (!text) return
      try {
        await ctx.reply(target, `[CQ:at,qq=${userId}] 米游社自动签到结果：\n${text}`)
        await sendSignCard(target, text, binding?.qqName || binding?.nickname || '')
      } catch (err) {
        ctx.logger?.warn?.('自动签到通知发送失败：' + (err?.message || err))
      }
    }

    const autoSignTick = async () => {
      let keys = []
      try { keys = await ctx.storage.keys() } catch { return }
      const today = shanghaiDate()
      for (const key of keys) {
        if (!String(key).startsWith(FEATURE_PREFIX)) continue
        const userId = String(key).slice(FEATURE_PREFIX.length)
        let feature
        try { feature = await ctx.storage.get(key) } catch { continue }
        if (!feature?.autoSign?.enabled || !feature.autoSign.groupId) continue
        try {
          const done = await ctx.storage.get(signDayKey(userId))
          if (done === today) continue
          await ctx.storage.set(signDayKey(userId), today)
        } catch { continue }
        await autoSignOne(userId, feature)
        await sleep(1200)
      }
    }

    const notifyStaminaProblem = async (userId, target, text) => {
      const today = shanghaiDate()
      try {
        const last = await ctx.storage.get(noticeKey(userId))
        if (last === today) return
        await ctx.storage.set(noticeKey(userId), today)
      } catch {}
      try {
        await ctx.reply(target, `[CQ:at,qq=${userId}] ⚠️ ${text}`)
      } catch {}
    }

    const staminaOne = async (userId, feature) => {
      const groupId = String(feature?.stamina?.groupId || '')
      if (!groupId) return
      const target = { groupId, chatId: groupId, userId }
      let binding
      try { binding = await ctx.storage.get(bindingKey(userId)) } catch { return }
      if (!binding || !binding.ck) {
        await notifyStaminaProblem(userId, target, '体力提醒查不到你绑定的米游社 Cookie 啦，先发「~扫码绑定」重新绑定一下吧～')
        return
      }
      let games = []
      try {
        games = await loadStamina(ctx, userId, binding)
      } catch (err) {
        await notifyStaminaProblem(userId, target, errorText(err, '体力查询没成功，稍后再试试～'))
        return
      }
      await recordNoteCheck(userId, games)
      let alertState = {}
      try { alertState = (await ctx.storage.get(alertKey(userId))) || {} } catch {}
      const fresh = []
      for (const g of games) {
        if (g.ok) {
          const secs = Number(g.recoverSeconds) || 0
          if (secs <= STAMINA_ALERT_SECONDS) {
            if (!alertState[g.id]) {
              alertState[g.id] = new Date().toISOString()
              fresh.push(g)
            }
          } else if (alertState[g.id]) {
            delete alertState[g.id]
          }
        } else if (!g.skip && isLoginErrorText(g.error)) {
          await notifyStaminaProblem(userId, target, '体力查询发现登录态过期了，重新发一次「~扫码绑定」绑定吧～')
        }
      }
      try { await ctx.storage.set(alertKey(userId), alertState) } catch {}
      if (!fresh.length) return
      const hits = fresh.map((g) => {
        const secs = Number(g.recoverSeconds) || 0
        return `${g.name}：${g.current}/${g.max} ${g.unit}，${secs <= 0 ? '已经满啦，快清一下～' : `${formatDuration(secs)}后回满`}`
      }).join('\n')
      try {
        await ctx.reply(target, `[CQ:at,qq=${userId}] ⏰ 体力要满啦～\n${hits}`)
        const view = buildStaminaView({ owner: binding.qqName || binding.nickname || '', games })
        const png = await renderStaminaCard(view)
        await ctx.sendImage(target, { filename: '体力便笺.png', buffer: png, contentType: 'image/png' })
      } catch {}
    }

    const staminaTick = async () => {
      let keys = []
      try { keys = await ctx.storage.keys() } catch { return }
      for (const key of keys) {
        if (!String(key).startsWith(FEATURE_PREFIX)) continue
        const userId = String(key).slice(FEATURE_PREFIX.length)
        let feature
        try { feature = await ctx.storage.get(key) } catch { continue }
        if (!feature?.stamina?.enabled || !feature.stamina.groupId) continue
        try { await staminaOne(userId, feature) } catch {}
        await sleep(1200)
      }
    }

    if (typeof ctx.job === 'function') {
      try {
        ctx.job('autoSign', { intervalMs: AUTO_SIGN_POLL_MS, handler: autoSignTick, runOnStart: true })
        ctx.job('staminaRemind', { intervalMs: STAMINA_POLL_MS, handler: staminaTick, runOnStart: true })
      } catch (err) {
        ctx.logger?.warn?.('定时任务注册失败：' + (err?.message || err))
      }
    }

    if (ctx.web && typeof ctx.web.page === 'function' && typeof ctx.web.route === 'function') {
      try {
        ctx.web.page({ slug: 'cookies', title: 'Cookie 管理', nav: 'more', html: cookiesPageHtml() })
        ctx.web.route('GET', '/cookies', async () => {
          const keys = await ctx.storage.keys()
          const items = []
          for (const key of keys) {
            if (!String(key).startsWith(BINDING_PREFIX)) continue
            const userId = String(key).slice(BINDING_PREFIX.length)
            let b
            try { b = await ctx.storage.get(key) } catch { continue }
            if (!b) continue
            let feature = {}
            try { feature = (await ctx.storage.get(featureKey(userId))) || {} } catch {}
            let check = null
            try { check = await ctx.storage.get(checkKey(userId)) } catch {}
            const boundMs = Date.parse(b.boundAt || '')
            const days = Number.isFinite(boundMs) ? Math.max(0, Math.floor((Date.now() - boundMs) / 86400000)) : null
            items.push({
              userId,
              qqName: b.qqName || '',
              nickname: b.nickname || '',
              uid: b.uid || '',
              region: b.region || '',
              boundAt: b.boundAt || '',
              days,
              check: check ? { at: check.at, ok: Boolean(check.ok), message: check.message || '' } : null,
              autoSign: Boolean(feature?.autoSign?.enabled),
              stamina: Boolean(feature?.stamina?.enabled),
              autoSignGroup: feature?.autoSign?.groupId || '',
              staminaGroup: feature?.stamina?.groupId || '',
            })
          }
          items.sort((a, b) => String(a.userId).localeCompare(String(b.userId), 'zh'))
          return { total: items.length, items }
        })
        ctx.web.route('DELETE', '/cookies/:userId', async ({ params }) => {
          const userId = String(params?.userId || '')
          if (!userId) return { status: 400, body: { ok: false, error: '缺少 userId' } }
          const existed = await ctx.storage.get(bindingKey(userId))
          if (!existed) return { status: 404, body: { ok: false, error: '没有这个绑定' } }
          cancelSession(userId)
          await ctx.storage.delete(bindingKey(userId))
          await clearGachaCache(userId)
          await clearNoteCaches(userId)
          await ctx.storage.delete(featureKey(userId))
          return { ok: true, userId }
        })
        ctx.web.route('POST', '/cookies/:userId/check', async ({ params }) => {
          const userId = String(params?.userId || '')
          if (!userId) return { status: 400, body: { ok: false, error: '缺少 userId' } }
          const b = await ctx.storage.get(bindingKey(userId))
          if (!b || !b.ck) return { status: 404, body: { ok: false, error: '没有这个绑定' } }
          let result
          try {
            const games = await loadStamina(ctx, userId, b)
            const ok = games.some((g) => g.ok)
            const loginErr = games.some((g) => !g.ok && !g.skip && isLoginErrorText(g.error))
            const otherErr = games.find((g) => !g.ok && !g.skip && !isLoginErrorText(g.error))
            result = ok
              ? { at: new Date().toISOString(), ok: true, message: '体力查询正常' }
              : { at: new Date().toISOString(), ok: false, message: loginErr ? '登录态过期了，要重新绑定' : (otherErr?.error || '查询失败') }
          } catch (err) {
            result = { at: new Date().toISOString(), ok: false, message: errorText(err, 'Cookie 可能过期了') }
          }
          await setCheck(userId, result.ok, result.message)
          return result
        })
      } catch (err) {
        ctx.logger?.warn?.('Cookie 管理页注册失败：' + (err?.message || err))
      }
    }
  },

  async dispose () {
    for (const s of activeControllers) s.cancel()
    activeControllers.clear()
  },
}
