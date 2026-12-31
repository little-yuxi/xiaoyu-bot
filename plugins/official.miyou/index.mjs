// 米游小管家：把米游社 / 游戏日历 / 游戏图鉴 / 角色攻略合并为一个插件。
// 四块功能各自保留原有实现，由这里统一 setup / dispose。
import miyoushe from './lib/miyoushe.mjs'
import calendar from './lib/calendar.mjs'
import catalog from './lib/catalog.mjs'
import guide from './lib/guide.mjs'

const MEMBERS = [miyoushe, calendar, catalog, guide]
let stopFns = []

export default {
  async setup (ctx) {
    const stops = []
    for (const member of MEMBERS) {
      const stop = await member.setup(ctx)
      if (typeof stop === 'function') stops.push(stop)
    }
    stopFns = stops
  },

  async dispose () {
    for (const stop of stopFns.splice(0).reverse()) {
      try { await stop() } catch {}
    }
    for (const member of [...MEMBERS].reverse()) {
      try { await member.dispose?.() } catch {}
    }
  },
}
